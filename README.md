This is a [Next.js](https://nextjs.org) project for a PHQ-9 survey flow.

## Getting Started

Install dependencies and run the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Google Sheets Storage

Survey responses from `/apply` are saved through `POST /api/survey-results`, then appended to Google Sheets. The PHQ-9 post-survey at `/post` asks for a nickname, contact number and session count before the questions, and saves responses through `POST /api/post-survey-results` to the fixed `post-raw` sheet tab.

### 1. Create and share a sheet

1. Create a Google Sheet.
2. Create a Google Cloud service account and enable the Google Sheets API.
3. Share the sheet with the service account email as an editor.
4. Copy the spreadsheet ID from the sheet URL.

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in the values.

Recommended for servers and deployment platforms:

```bash
GOOGLE_SERVICE_ACCOUNT_JSON_BASE64=base64_encoded_service_account_json
GOOGLE_SHEETS_SPREADSHEET_ID=your_spreadsheet_id
GOOGLE_SHEETS_SHEET_NAME=Sheet1
```

Local fallback if you want to keep separate fields:

```bash
GOOGLE_SERVICE_ACCOUNT_EMAIL=your-service-account@project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_SHEETS_SPREADSHEET_ID=your_spreadsheet_id
GOOGLE_SHEETS_SHEET_NAME=Sheet1
```

`GOOGLE_SERVICE_ACCOUNT_JSON_BASE64` is the safest option in production because it avoids PEM line-break parsing issues.

### 3. Saved columns

The API writes these columns automatically:

- `접수일`
- `개인정보수집동의`
- `닉네임`
- `연락처`
- `지역`
- `문항1` to `문항9`
- `총점`
- `위험단계`

If the target sheet is empty, the header row is created automatically on row 3, and data starts from row 4.

The `post-raw` tab uses row 1 for its header. Starting at row 2, columns A–N store the test date, nickname, contact number, nine answers, total score and result band. Column O (`진행시기`) stores `4회기 후`, `6회기 후`, `8회기 후`, `15회기 후` or `20회기 후`. Columns P–Q store the score change and pre-survey result band. Each contact can submit once per session count.

## GA4 Analytics Sync

The main page can show recent GA4 traffic metrics. GA collects page views in the browser, and `GET` or `POST /api/analytics/sync-ga` syncs GA4 aggregate data into Google Sheets.

### 1. Configure GA4

1. Use the Firebase-linked GA4 property `527817023`.
2. Set `NEXT_PUBLIC_GA_MEASUREMENT_ID` to the Firebase web stream measurement ID `G-K7092CYHWZ`.
3. Enable the Google Analytics Data API in the same Google Cloud project used by the service account.
4. Add the service account email as a GA property viewer.

### 2. Configure sync environment variables

```bash
GA_PROPERTY_ID=527817023
GA_PAGE_PATH=/
GOOGLE_SHEETS_ANALYTICS_SHEET_GID=1695159350
GOOGLE_SHEETS_SOURCE_ANALYTICS_SHEET_GID=1495484310
GOOGLE_SHEETS_ANALYTICS_SHEET_NAME=
ANALYTICS_SYNC_SECRET=long_random_secret
```

Each hourly sync refreshes today and the two preceding KST dates. On the main tab (`랜딩페이지 데이터 현황`) the date in A identifies a row starting at row 3. New dates are appended. E retains the existing spreadsheet formula.

- A: `날짜` (`yyyy. m. d`)
- B: `일간 '/' 라우트 뷰 수`
- C: `유니크 유저 수` (`totalUsers`)
- D: `/페이지 내 버튼 클릭수`
- F and G contain engagement seconds per engaged session and mean scroll depth.

### Source breakdown

Use links such as `https://sib.dallem.com/?source=blind_modal` or `/?source=blind_banner`. Use one channel label per link. Labels are case-insensitive, start with an English letter, and can contain letters, digits, underscores and hyphens up to 50 characters. Missing, repeated or invalid values are grouped as `미지정`. Use only channel names, never personal identifiers.

The server renders `/apply?source=…` in the initial landing HTML so the label survives early clicks and blocked referrers. The page queues CTA clicks before React loads. Click and scroll events use the current URL, including changes to the query on the same page.

Successful submissions append the source to `raw!AF` alongside the original A–AE data. If AF is in use for another purpose or cannot be prepared, the API logs a warning and saves A–AE once. The hourly job counts saved applications by KST submission date in F, including repeat applications and those without GA events. Entries without a source count as `미지정`. The existing main E formula compares UTC date text, so totals can differ around midnight.

Set `GOOGLE_SHEETS_SOURCE_ANALYTICS_SHEET_GID` to the separate tab's gid (production `1495484310`, `(서브)랜딩페이지 데이터 현황`). Leaving it unset skips this additional sync. Keep both header rows. The job checks every header in A2–H2 before writing. A–H are date, source, views, unique users, CTA clicks, completed applications, average engagement seconds and average scroll percentage. The job updates rows by date and source and appends new combinations. If GA returns no rows for a metric, the job preserves its existing cells and still recalculates F from `raw`. A visitor using two different sources can count in both.

Source attribution uses the landing URL in GA4's `pagePathPlusQueryString`. No GA custom dimension or extra scheduler is required. Existing untagged links, including UTM-only links, remain unassigned in this breakdown. The main tab sync finishes first. If `raw!AF3` loses its `유입경로` header after applications have been attributed in the three-day window, the sub-tab sync stops to protect those counts. A sub-tab error fails the scheduler request so it can be retried without duplicating rows.

### 3. Trigger the sync

Call the endpoint from Cloud Scheduler after deployment:

```bash
curl -X POST \
  -H "x-analytics-sync-secret: $ANALYTICS_SYNC_SECRET" \
  https://your-domain.example/api/analytics/sync-ga
```

Example Cloud Scheduler job:

```bash
gcloud scheduler jobs create http sync-ga-to-sheets \
  --location=asia-east1 \
  --schedule="0 * * * *" \
  --time-zone="Asia/Seoul" \
  --uri="https://dallem-sib--dallem-sib.asia-east1.hosted.app/api/analytics/sync-ga" \
  --http-method=POST \
  --headers="x-analytics-sync-secret=$ANALYTICS_SYNC_SECRET"
```

Hourly is enough for "today so far" style reporting. Daily is enough if the main page should only show completed daily totals.

## Scripts

- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run lint`
