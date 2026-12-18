/** @jest-environment node */
import { syncSourceAnalyticsToSheets } from "./source-analytics";
import {
  getAnalyticsDataClient,
  getGoogleSheetsConfig,
  getSheetsClient,
} from "./google";

jest.mock("./google", () => ({
  getGoogleSheetsConfig: jest.fn(),
  getAnalyticsDataClient: jest.fn(),
  getSheetsClient: jest.fn(),
  sheetRange: (name: string, range: string) => `'${name}'!${range}`,
}));

const tab = "(서브)랜딩페이지 데이터 현황";
const get = jest.fn();
const batchGet = jest.fn();
const batchUpdate = jest.fn();
const grow = jest.fn();
const runReport = jest.fn();
const header = [
  "날짜",
  "유입경로",
  "페이지 랜딩 수",
  "페이지 랜딩 유저",
  "이벤트 클릭수",
  "경기도유입자수\n(사업대상자)",
  "평균 체류시간(초)",
  "평균 스크롤 깊이(%)",
];
const raw = { title: "raw", sheetId: 0, gridProperties: { columnCount: 32 } };
const sub = { title: tab, sheetId: 2, gridProperties: { rowCount: 1000 } };
const main = { title: "랜딩페이지 데이터 현황", sheetId: 1 };
function metadata(
  tabs: {
    title: string;
    sheetId: number;
    gridProperties?: { rowCount?: number; columnCount?: number };
  }[],
) {
  get.mockResolvedValue({
    data: { sheets: tabs.map((properties) => ({ properties })) },
  });
}

type Rows = (string | number)[][];
function mockRows(rows: Rows, times: Rows = [], sources: Rows = []) {
  batchGet.mockResolvedValue({
    data: {
      valueRanges: [
        { values: rows },
        { values: times },
        { values: [["유입경로"], ...sources] },
      ],
    },
  });
}

function report(dimensions: string[], metrics: number[]) {
  return {
    dimensionValues: dimensions.map((value) => ({ value })),
    metricValues: metrics.map((n) => ({ value: String(n) })),
  };
}

const original = { ...process.env };
beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers().setSystemTime(new Date("2026-12-18T08:00:00Z"));
  process.env.GA_PROPERTY_ID = "123";
  process.env.GA_PAGE_PATH = "/";
  process.env.GOOGLE_SHEETS_ANALYTICS_SHEET_GID = "1";
  process.env.GOOGLE_SHEETS_SOURCE_ANALYTICS_SHEET_GID = "2";
  jest.mocked(getGoogleSheetsConfig).mockReturnValue({
    spreadsheetId: "sheet",
    sheetName: "raw",
    serviceAccountEmail: "",
    privateKey: "",
  });
  jest.mocked(getSheetsClient).mockReturnValue({
    spreadsheets: { get, batchUpdate: grow, values: { batchGet, batchUpdate } },
  } as unknown as ReturnType<typeof getSheetsClient>);
  jest.mocked(getAnalyticsDataClient).mockReturnValue({
    properties: { runReport },
  } as unknown as ReturnType<typeof getAnalyticsDataClient>);
  metadata([main, sub, raw]);
  mockRows([header]);
  runReport.mockResolvedValue({ data: { rows: [] } });
});
afterEach(() => {
  jest.useRealTimers();
  process.env = { ...original };
});

it("recounts KST dates by source, preserves examples and older data, and reuses rows on reruns", async () => {
  const existing = [
    header,
    [1, "ㅁ"],
    ["2026. 12. 15", "blind_modal", 90],
    ["2026. 12. 17", "blind_modal", 123],
    ["2026. 12. 17", "blind_banner", 30],
  ];
  const times = [
    ["2026-12-15T14:59:59Z"],
    ["2026-12-16T15:00:00Z"],
    [],
    ["2026-12-17T14:59:59Z"],
    ["2026-12-17T15:00:00Z"],
    ["2026-12-17T16:00:00Z"],
  ];
  const labels = [
    ["blind_modal"],
    ["blind_modal"],
    [],
    ["blind_modal"],
    ["blind_dm"],
  ];
  mockRows(existing, times, labels);
  const modal = "/?source=blind_modal";
  const alt = "/?extra=x&source=blind_modal";
  const banner = "/?source=blind_banner";
  const date = "20261217";
  const click = "main_page_button_click";
  const scroll = "main_page_scroll_depth";
  runReport.mockImplementation(async ({ requestBody }) => {
    expect(requestBody.dateRanges).toEqual([
      { startDate: "2026-12-16", endDate: "2026-12-18" },
    ]);
    if (requestBody.dimensions.length === 1) {
      expect(requestBody.dimensionFilter.filter.inListFilter.values).toEqual([
        modal,
        alt,
      ]);
      return { data: { rows: [report([date], [15, 9, 39, 5])] } };
    }
    if (requestBody.dimensions.length === 3) {
      return {
        data: {
          rows: [
            report([date, modal, click], [2, 0]),
            report([date, alt, click], [1, 0]),
            report([date, modal, scroll], [3, 180]),
            report([date, alt, scroll], [1, 10]),
          ],
        },
      };
    }
    return {
      data: {
        rows: [
          report([date, modal], [10, 8, 20, 3]),
          report([date, alt], [5, 3, 19, 2]),
          report([date, banner], [11, 8, 0, 0]),
          report(["20261218", "/?blind_outlink=true"], [7, 6, 0, 0]),
        ],
      },
    };
  });
  expect(await syncSourceAnalyticsToSheets()).toBe(4);
  expect(batchGet.mock.calls[0][0].ranges).toEqual([
    `'${tab}'!A2:H`,
    "'raw'!A4:A",
    "'raw'!AF3:AF",
  ]);
  const writes = batchUpdate.mock.calls[0][0].requestBody.data;
  expect(writes).toContainEqual({
    range: `'${tab}'!A5:H5`,
    values: [["2026. 12. 17", "blind_modal", 15, 9, 3, 2, 7.8, 47.5]],
  });
  expect(writes).toContainEqual({
    range: `'${tab}'!A6:H6`,
    values: [["2026. 12. 17", "blind_banner", 11, 8, null, 0, null, null]],
  });
  expect(writes.map((w: { values: Rows }) => w.values[0])).toEqual(
    expect.arrayContaining([
      ["2026. 12. 18", "blind_dm", 0, 0, 0, 1, "", ""],
      ["2026. 12. 18", "미지정", 7, 6, 0, 1, "", ""],
    ]),
  );
  const nextRows = [...existing];
  for (const write of writes) {
    expect(write.range.startsWith(`'${tab}'!`)).toBe(true);
    const row = Number(write.range.match(/!A(\d+)/)[1]);
    expect(row).toBeGreaterThanOrEqual(5);
    nextRows[row - 2] = write.values[0];
  }
  mockRows(nextRows, times, labels);
  expect(await syncSourceAnalyticsToSheets()).toBe(4);
  // Sheets leaves a null cell unchanged. Compare the actual cells after the retry.
  for (const write of batchUpdate.mock.calls[1][0].requestBody.data) {
    const row = Number(write.range.match(/!A(\d+)/)[1]);
    const saved = nextRows[row - 2];
    expect(
      write.values[0].map((v: unknown, i: number) => v ?? saved[i]),
    ).toEqual(saved);
  }
});

it("handles a legacy 31-column raw tab and adds space only on the source tab", async () => {
  metadata([
    main,
    { ...sub, gridProperties: { rowCount: 3 } },
    { ...raw, gridProperties: { columnCount: 31 } },
  ]);
  mockRows([header, [1, "ㅁ"]], [["2026-12-17T00:00:00Z"]]);
  expect(await syncSourceAnalyticsToSheets()).toBe(1);
  expect(batchGet.mock.calls[0][0].ranges).toHaveLength(2);
  expect(grow.mock.calls[0][0].requestBody.requests).toEqual([
    { appendDimension: { sheetId: 2, dimension: "ROWS", length: 1 } },
  ]);
  expect(batchUpdate.mock.calls[0][0].requestBody.data).toEqual([
    {
      range: `'${tab}'!A4:H4`,
      values: [["2026. 12. 17", "미지정", 0, 0, 0, 1, "", ""]],
    },
  ]);
});

it("skips unconfigured sync and prevents writing to the main or application tab", async () => {
  delete process.env.GOOGLE_SHEETS_SOURCE_ANALYTICS_SHEET_GID;
  expect(await syncSourceAnalyticsToSheets()).toBeNull();
  for (const target of ["0", "1", "99"]) {
    process.env.GOOGLE_SHEETS_SOURCE_ANALYTICS_SHEET_GID = target;
    await expect(syncSourceAnalyticsToSheets()).rejects.toThrow(
      "configuration",
    );
  }
  expect(batchUpdate).not.toHaveBeenCalled();
});

it("never writes incomplete or failed GA results as zeros", async () => {
  mockRows([header, ["2026. 12. 17", "blind_dm", 11]]);
  runReport.mockResolvedValueOnce({ data: { rows: [], rowCount: 2 } });
  await expect(syncSourceAnalyticsToSheets()).rejects.toThrow("Incomplete");
  runReport.mockRejectedValueOnce(new Error("GA failure"));
  await expect(syncSourceAnalyticsToSheets()).rejects.toThrow("GA failure");
  expect(batchUpdate).not.toHaveBeenCalled();
});

it("does not overwrite a source if GA omits its grouped report", async () => {
  runReport.mockResolvedValueOnce({
    data: {
      rows: [
        report(["20261217", "/?source=blind_dm"], [2, 2, 0, 0]),
        report(["20261217", "/?source=blind_dm&ref=2"], [1, 1, 0, 0]),
      ],
    },
  });
  await expect(syncSourceAnalyticsToSheets()).rejects.toThrow("Incomplete");
  expect(batchUpdate).not.toHaveBeenCalled();
});

it("preserves GA cells when both reports are empty but updates successful applications", async () => {
  mockRows(
    [header, ["2026. 12. 17", " BLIND_Modal ", 387, 317, 18, 1, 7.4, 13.2]],
    [["2026-12-17T00:00:00Z"], ["2026-12-17T01:00:00Z"]],
    [["blind_modal"], ["blind_modal"]],
  );
  expect(await syncSourceAnalyticsToSheets()).toBe(1);
  expect(batchUpdate.mock.calls[0][0].requestBody.data).toEqual([
    {
      range: `'${tab}'!A3:H3`,
      values: [
        ["2026. 12. 17", "blind_modal", null, null, null, 2, null, null],
      ],
    },
  ]);
});

it("preserves only missing metrics and writes confirmed zero counts", async () => {
  mockRows([
    header,
    ["2026. 12. 17", "blind_banner", 100, 70, 10, 0, 6, 15],
    ["2026. 12. 17", "blind_dm", 22, 18, 1, 0, 8, 13],
  ]);
  runReport
    .mockResolvedValueOnce({
      data: {
        rows: [report(["20261217", "/?source=blind_banner"], [120, 81, 36, 4])],
      },
    })
    .mockResolvedValueOnce({
      data: {
        rows: [
          report(
            ["20261217", "/?source=blind_dm", "main_page_button_click"],
            [0, 0],
          ),
        ],
      },
    });
  await syncSourceAnalyticsToSheets();
  expect(batchUpdate.mock.calls[0][0].requestBody.data).toEqual([
    {
      range: `'${tab}'!A3:H3`,
      values: [["2026. 12. 17", "blind_banner", 120, 81, null, 0, 9, null]],
    },
    {
      range: `'${tab}'!A4:H4`,
      values: [["2026. 12. 17", "blind_dm", null, null, 0, 0, null, null]],
    },
  ]);
});

it("rejects malformed metrics rather than interpreting missing cells as zeros", async () => {
  runReport.mockResolvedValueOnce({
    data: { rows: [report(["20261217", "/?source=blind_dm"], [7, 6])] },
  });
  await expect(syncSourceAnalyticsToSheets()).rejects.toThrow("Missing GA4");
  expect(batchUpdate).not.toHaveBeenCalled();
});

it.each([0, 1, 2, 3, 4, 5, 6, 7])(
  "blocks every write when sub-tab header %i changes",
  async (index) => {
    const shifted = [...header];
    shifted.splice(index, 0, "관리자 메모");
    mockRows([shifted.slice(0, 8), ["2026. 12. 17", "blind_dm", 32]]);
    await expect(syncSourceAnalyticsToSheets()).rejects.toThrow("layout");
    expect(grow).not.toHaveBeenCalled();
    expect(batchUpdate).not.toHaveBeenCalled();
    expect(runReport).not.toHaveBeenCalled();
  },
);

it("does not interpret unrelated AF data as a source", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    batchGet.mockResolvedValueOnce({
      data: {
        valueRanges: [
          { values: [header] },
          { values: [["2026-12-17T00:00:00Z"]] },
          { values: [["담당"], ["personal_name"]] },
        ],
      },
    });
    await syncSourceAnalyticsToSheets();
    expect(batchUpdate.mock.calls[0][0].requestBody.data[0].values[0]).toEqual([
      "2026. 12. 17",
      "미지정",
      0,
      0,
      0,
      1,
      "",
      "",
    ]);
    expect(warn).toHaveBeenCalled();
  } finally {
    warn.mockRestore();
  }
});

it("preserves attributed applications when the raw source column disappears", async () => {
  metadata([main, sub, { ...raw, gridProperties: { columnCount: 31 } }]);
  batchGet.mockResolvedValueOnce({
    data: {
      valueRanges: [
        { values: [header, ["2026. 12. 17", "blind_dm", 100, 91, 8, 3]] },
        { values: [["2026-12-17T00:00:00Z"]] },
      ],
    },
  });
  await expect(syncSourceAnalyticsToSheets()).rejects.toThrow(
    "Missing raw source",
  );
  expect(grow).not.toHaveBeenCalled();
  expect(batchUpdate).not.toHaveBeenCalled();
});
