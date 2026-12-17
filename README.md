# Job Radar India (Chrome extension)

Watches ~50 company career pages, job boards and LinkedIn for entry-level roles in **India only** and emails a digest to mahajan.hiten360@gmail.com when something new appears.

**Sources**
- Company career sites (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Amazon, Atlassian, plus page scans).
- Job boards: Adzuna India and Jooble India (free API keys, set in Options), plus Internshala, Naukri, Foundit and Indeed India as page scans.
- LinkedIn: for every company in the list, one logged-out public search (India, internship + entry level, last 30 days). See the LinkedIn note below.
- The same opening found on several sources is emailed once (career site wins over board, board over LinkedIn).

Targets: SDE-1, SDE intern, MLE intern, Applied Scientist intern, Data Scientist-1, AI Engineer intern, university / new-grad / early-career roles (0-1 yrs, 2027 batch). Seniors (II/III, Sr, Staff, Lead...), 2+ years of experience, non-tech roles, non-India locations and other batch years (2025/2026/2028) are filtered out. **India-only is on by default**: a job whose location cannot be confirmed as India is hidden (untick it in Options > Where to look to see those too, tagged `Location?`). Workday sources are asked for India server-side. For page-scan rows whose URL is already filtered to India, tick **India URL** so cards without location text are trusted.

## 1. Install the extension

1. Unzip the folder.
2. Open `chrome://extensions`, switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `job-radar-extension` folder.
4. Pin the extension (puzzle icon > pin).

## 2. Set up email (3 minutes, one time)

Chrome extensions cannot send mail themselves, so digests go through a tiny Google Apps Script in your own account. It only ever emails the account that owns the script.

1. Go to https://script.google.com > **New project**.
2. Replace the contents with `apps-script/Code.gs`.
3. Change `SECRET` to any long random string.
4. **Deploy > New deployment > Web app**. Execute as **Me**, access **Anyone**. Authorize when asked.
5. Copy the `/exec` URL.
6. In the extension: right-click icon > **Options**. Paste the URL and the same secret, then press **Send test email**.

The recipient is fixed in `Code.gs` (`RECIPIENT = 'mahajan.hiten360@gmail.com'`), never read from the request, so a leaked URL cannot be used to mail anyone else. Mail is sent from whichever Google account deploys the script. Large digests are split into emails of 60 openings ("part 1/3").

Gmail limit for consumer accounts is about 100 recipients per day; this sends one digest per scan, so you are nowhere near it.

## 3. Tune your company list

Open **Options > Companies** and press **Test all**.

- **Greenhouse / Lever / Ashby / Workday / SmartRecruiters / Amazon / Atlassian** read the company's public JSON, which is fast and reliable.
- **Page scan** opens the careers page in a background tab, scrolls, and collects job links. Paste a search URL already filtered to India / entry level / early careers, because the scraper does not click filters or pagination.
- Anything showing an error or `0 fetched` has a wrong guess in the starter list. Paste the company's real careers URL into its row and the type is auto-detected.
- Tick **Ref** for referral-first companies (Zomato, Zepto are pre-ticked). They show up under the popup's Referral tab and at the bottom of every digest as a reminder to ping employees.

## Job boards and LinkedIn

- **Adzuna**: create a free app at developer.adzuna.com and paste the app id and key in Options. **Jooble**: free key at jooble.org/api/about. Without keys those two rows show an error and are skipped.
- **Naukri / Foundit / Indeed / Internshala** are page scans of public search pages. Some of them block automated browsing or load results lazily, so run **Test all** and disable what returns 0.
- **LinkedIn** uses LinkedIn's public logged-out job search, never your login or cookies, one request per company with a pause between them. LinkedIn's terms restrict automated access and it may answer 429/999; when it does, the scan skips LinkedIn for the rest of that run. Untick *Also check LinkedIn* in Options to switch it off. Results are matched to the company by name, so a company whose LinkedIn name differs (e.g. JioHotstar vs JioStar) needs a `linkedin` override on its row in the exported settings JSON.

## How alerts work

- A scan runs every 6 hours by default (change it in Options) and only while Chrome is open. Press **Scan now** in the popup any time.
- The first scan emails everything currently open that matches; later scans email only openings not seen before.
- If an email fails to send, those openings are retried on the next scan rather than lost.
- Tags: `Intern`, `Full-time`, `2027`, `6-month` (Jan-June style), `Level?` (title has no level, so check the description), `Location?` (page scan could not confirm India).
- **Strict** mode in Options keeps only titles with an explicit entry marker (SDE I, new grad, intern...). **Broad** also keeps plain titles like "Software Engineer" and flags them `Level?`.

## 0-1 year roles and system software titles

- Titles like "System Software Engineer", "Systems Software Engineer" and "New College Grad" are matched.
- When a title has no level (a `Level?` role), the extension reads the job description on Greenhouse, Workday and SmartRecruiters sources (NVIDIA is Workday). "0-1 years", "freshers" and "up to 1 year" promote it to an entry-level match tagged `0-1 yr`; "3+ years of experience" drops it. Lever, Ashby and Amazon already include description text. Results are cached, and at most 150 lookups run per scan.
- Texas Instruments is a page-scan source: paste its India / university-graduate search URL into the row for best results.

## Known limits

- Page scan cannot see jobs behind logins, in iframes, or loaded only after clicking "next page".
- Titles alone decide level for most sources; only Lever and Amazon expose enough text to catch "3+ years experience".
- Sites change; if a source goes quiet, re-test it in Options.

## Files

- `background.js` scheduler, scan, dedupe, email, notifications
- `lib/adapters.js` per-ATS fetchers and page scanner
- `lib/filters.js` entry-level + India rules
- `lib/companies.js` starter company list
- `popup.*` results view, `options.*` settings
- `lib/linkedin.js` LinkedIn guest-search adapter, `lib/boards.js` Adzuna + Jooble, `lib/dedupe.js` cross-source dedupe
- `apps-script/Code.gs` email relay
- `tests/run.mjs` offline tests (`npm test`)
