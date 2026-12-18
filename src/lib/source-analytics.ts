import {
  averageOrNull,
  createPagePathFilter,
  formatSheetDate,
  getAnalyticsConfig,
  getDateFromRow,
  getKstSyncDates,
  MAIN_PAGE_BUTTON_CLICK_EVENT_NAME,
  MAIN_PAGE_SCROLL_DEPTH_EVENT_NAME,
  normalizeDateCell,
  PAGE_METRICS,
  runPageReport,
} from "./analytics";
import {
  getAnalyticsDataClient,
  getGoogleSheetsConfig,
  getSheetsClient,
  sheetRange,
} from "./google";
import {
  normalizeSource,
  sourceFromSearch,
  UNTAGGED_SOURCE,
} from "./landing-source";
import { getKoreaDateString } from "./preferred-schedule";

const SOURCE_HEADERS = [
  "날짜",
  "유입경로",
  "페이지 랜딩 수",
  "페이지 랜딩 유저",
  "이벤트 클릭수",
  "경기도유입자수\n(사업대상자)",
  "평균 체류시간(초)",
  "평균 스크롤 깊이(%)",
];

type SourceDay = {
  date: string;
  source: string;
  views?: number;
  users?: number;
  clicks?: number;
  submissions: number;
  engagementSeconds?: number | null;
  depth: number;
  scrolls: number;
};

// GA가 보낸 0과 누락을 구분한다. 누락된 셀은 기존 시트에서 갱신하지 않는다.
function metric(
  row: { metricValues?: { value?: string | null }[] },
  index: number,
) {
  const value = row.metricValues?.[index]?.value;
  if (value == null || !value.trim() || !Number.isFinite(Number(value))) {
    throw new Error("Missing GA4 source metric");
  }
  return Number(value);
}

function key(date: string, source: string) {
  return `${date}:${source}`;
}

function sourceForPath(path: string) {
  const separator = path.indexOf("?");
  if (separator < 0) return UNTAGGED_SOURCE;
  return sourceFromSearch(new URLSearchParams(path.slice(separator + 1)));
}

type Config = NonNullable<ReturnType<typeof getAnalyticsConfig>>;
type Analytics = NonNullable<ReturnType<typeof getAnalyticsDataClient>>;

async function readTraffic(
  client: Analytics,
  config: Config,
  dates: string[],
  getDay: (date: string, source: string) => SourceDay,
) {
  const dateRanges = [
    { startDate: dates[0], endDate: dates[dates.length - 1] },
  ];
  const common = {
    dateRanges,
    dimensions: [{ name: "date" }, { name: "pagePathPlusQueryString" }],
    dimensionFilter: createPagePathFilter(config.pagePath),
    limit: "100000",
  };
  const [pages, events] = await Promise.all([
    client.properties.runReport({
      property: config.propertyName,
      requestBody: {
        ...common,
        metrics: PAGE_METRICS,
      },
    }),
    client.properties.runReport({
      property: config.propertyName,
      requestBody: {
        ...common,
        dimensions: [...common.dimensions, { name: "eventName" }],
        metrics: [{ name: "eventCount" }, { name: "eventValue" }],
        dimensionFilter: {
          andGroup: {
            expressions: [
              common.dimensionFilter,
              {
                filter: {
                  fieldName: "eventName",
                  inListFilter: {
                    values: [
                      MAIN_PAGE_BUTTON_CLICK_EVENT_NAME,
                      MAIN_PAGE_SCROLL_DEPTH_EVENT_NAME,
                    ],
                  },
                },
              },
            ],
          },
        },
      },
    }),
  ]);

  for (const { data } of [pages, events]) {
    if (
      data.metadata?.dataLossFromOtherRow ||
      (data.rowCount ?? 0) > (data.rows?.length ?? 0)
    ) {
      throw new Error("Incomplete GA4 source report");
    }
  }

  const pathsBySource = new Map<string, Set<string>>();
  const pageRows = new Map<string, NonNullable<typeof pages.data.rows>>();
  function setMetrics(
    day: SourceDay,
    row: NonNullable<typeof pages.data.rows>[number],
  ) {
    day.views = metric(row, 0);
    day.users = metric(row, 1);
    day.engagementSeconds = averageOrNull(metric(row, 2), metric(row, 3));
  }
  for (const row of pages.data.rows ?? []) {
    const date = getDateFromRow(row);
    const path = row.dimensionValues?.[1]?.value;
    if (!date || !dates.includes(date) || !path) continue;
    const source = sourceForPath(path);
    const paths = pathsBySource.get(source) ?? new Set<string>();
    paths.add(path);
    pathsBySource.set(source, paths);
    const rows = pageRows.get(source) ?? [];
    rows.push(row);
    pageRows.set(source, rows);
  }

  // 같은 source에 여러 URL이 있는 경우 고유 사용자와 세션을 더하면 중복된다.
  // 쿼리 순서, 광고 부가 파라미터 등이 다른 URL을 묶어서 GA에 다시 요청한다.
  for (const [source, paths] of pathsBySource) {
    let rows = pageRows.get(source) ?? [];
    if (paths.size > 1) {
      const { data } = await runPageReport(client, config, dateRanges, [
        ...paths,
      ]);
      const expectedDates = new Set(rows.map(getDateFromRow));
      rows = data.rows ?? [];
      for (const row of rows) expectedDates.delete(getDateFromRow(row));
      if (expectedDates.size || data.metadata?.dataLossFromOtherRow) {
        throw new Error("Incomplete GA4 grouped source report");
      }
    }
    for (const row of rows) {
      const date = getDateFromRow(row);
      if (date && dates.includes(date)) setMetrics(getDay(date, source), row);
    }
  }

  for (const row of events.data.rows ?? []) {
    const date = getDateFromRow(row);
    const path = row.dimensionValues?.[1]?.value;
    const event = row.dimensionValues?.[2]?.value;
    if (!date || !dates.includes(date) || !path) continue;
    const day = getDay(date, sourceForPath(path));
    if (event === MAIN_PAGE_BUTTON_CLICK_EVENT_NAME) {
      day.clicks = (day.clicks ?? 0) + metric(row, 0);
    }
    if (event === MAIN_PAGE_SCROLL_DEPTH_EVENT_NAME) {
      day.scrolls += metric(row, 0);
      day.depth += metric(row, 1);
    }
  }
}

export async function syncSourceAnalyticsToSheets() {
  const target = process.env.GOOGLE_SHEETS_SOURCE_ANALYTICS_SHEET_GID?.trim();
  if (!target) return null;

  const config = getAnalyticsConfig();
  const raw = getGoogleSheetsConfig();
  const sheets = getSheetsClient();
  const client = getAnalyticsDataClient();
  if (!config || !raw || !sheets || !client)
    throw new Error("Missing source analytics configuration");

  const spreadsheetId = config.spreadsheetId;
  const { data: metadata } = await sheets.spreadsheets.get({
    spreadsheetId,
    fields:
      "sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))",
  });
  const tabs = metadata.sheets?.map((sheet) => sheet.properties);
  const sub = tabs?.find((tab) => tab?.sheetId === Number(target));
  const applications = tabs?.find((tab) => tab?.title === raw.sheetName);
  if (
    !applications ||
    !sub?.title ||
    sub.sheetId === config.sheetGid ||
    sub.title === raw.sheetName ||
    sub.title === config.sheetName
  ) {
    throw new Error("Invalid source analytics sheet configuration");
  }
  const subTitle = sub.title;
  const subRange = (range: string) => sheetRange(subTitle, range);
  // 최초 신청 전에는 AF열이 없을 수 있다. 민감한 응답 내용은 조회하지 않는다.
  const hasSourceColumn = (applications.gridProperties?.columnCount ?? 0) >= 32;
  const { data } = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: [
      subRange("A2:H"),
      sheetRange(raw.sheetName, "A4:A"),
      ...(hasSourceColumn ? [sheetRange(raw.sheetName, "AF3:AF")] : []),
    ],
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const [table, timestamps, sources] = data.valueRanges ?? [];
  const [headers, ...existing] = table?.values ?? [];
  if (
    SOURCE_HEADERS.some((expected, index) => {
      const value = headers?.[index];
      return (
        typeof value !== "string" ||
        value.trim().replace(/\s+/g, " ") !== expected.replace(/\s+/g, " ")
      );
    }) ||
    !timestamps ||
    (hasSourceColumn && !sources)
  ) {
    throw new Error("Unexpected source analytics sheet layout");
  }
  const sourceRows =
    sources?.values?.[0]?.[0] === "유입경로" ? sources.values : undefined;
  if (hasSourceColumn && !sourceRows) {
    console.warn("Missing raw source header. Ignoring AF values.");
  }

  const dates = getKstSyncDates();
  const days = new Map<string, SourceDay>();
  function getDay(date: string, source: string) {
    const id = key(date, source);
    const day = days.get(id) ?? {
      date,
      source,
      submissions: 0,
      depth: 0,
      scrolls: 0,
    };
    days.set(id, day);
    return day;
  }

  const rowNumbers = new Map<string, number>();
  existing.forEach((row, index) => {
    const [cell, label] = row;
    const date = normalizeDateCell(cell ?? "");
    if (!date || !dates.includes(date) || !label) return;
    const source = normalizeSource(label);
    if (source === UNTAGGED_SOURCE && label !== UNTAGGED_SOURCE) return;
    // AF가 삭제되거나 이름이 바뀐 뒤 이미 분류된 신청까지 미지정으로 옮기지 않는다.
    if (!sourceRows && source !== UNTAGGED_SOURCE && Number(row[5]) > 0) {
      throw new Error("Missing raw source column for attributed applications");
    }
    const id = key(date, source);
    if (rowNumbers.has(id)) throw new Error("Duplicate source analytics row");
    rowNumbers.set(id, index + 3);
    getDay(date, source);
  });

  // 접수에 성공한 행만 접수일(KST) 기준으로 센다. AF3은 헤더, A4와 AF4부터 같은 행이다.
  timestamps.values?.forEach(([value], index) => {
    if (typeof value !== "string" || !value.includes("T")) return;
    const timestamp = new Date(value);
    if (!Number.isFinite(timestamp.getTime())) return;
    const date = getKoreaDateString(timestamp);
    if (dates.includes(date)) {
      const source = normalizeSource(sourceRows?.[index + 1]?.[0]);
      getDay(date, source).submissions++;
    }
  });
  await readTraffic(client, config, dates, getDay);

  let nextRow = 3 + existing.length;
  const writes = [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, day]) => {
      const existingRow = rowNumbers.get(id);
      const row = existingRow ?? nextRow++;
      // Sheets values.batchUpdate skips null cells. Preserve each missing GA metric
      // independently while still recounting saved applications from raw.
      const absentCount = existingRow ? null : 0;
      const absentAverage = existingRow ? null : "";
      return {
        range: subRange(`A${row}:H${row}`),
        values: [
          [
            formatSheetDate(day.date),
            day.source,
            day.views ?? absentCount,
            day.users ?? absentCount,
            day.clicks ?? absentCount,
            day.submissions,
            day.engagementSeconds ?? absentAverage,
            averageOrNull(day.depth, day.scrolls) ?? absentAverage,
          ],
        ],
      };
    });
  if (!writes.length) return 0;

  const extraRows = nextRow - 1 - (sub.gridProperties?.rowCount ?? 0);
  if (extraRows > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            appendDimension: {
              sheetId: sub.sheetId,
              dimension: "ROWS",
              length: extraRows,
            },
          },
        ],
      },
    });
  }
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "RAW", data: writes },
  });
  return writes.length;
}
