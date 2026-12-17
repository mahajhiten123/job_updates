# Job Radar India (Chrome extension)

Watches ~48 company career pages (now including NVIDIA and Texas Instruments) for entry-level roles in India and emails you a digest when something new appears.

Targets: SDE-1, SDE intern, MLE intern, Applied Scientist intern, Data Scientist-1, AI Engineer intern, university / new-grad / early-career roles (0-1 yrs, 2027 batch). Seniors (II/III, Sr, Staff, Lead...), 2+ years of experience, non-tech roles, non-India locations and other batch years (2025/2026/2028) are filtered out.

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

Gmail limit for consumer accounts is about 100 recipients per day; this sends one digest per scan, so you are nowhere near it.

## 3. Tune your company list

Open **Options > Companies** and press **Test all**.

- **Greenhouse / Lever / Ashby / Workday / SmartRecruiters / Amazon / Atlassian** read the company's public JSON, which is fast and reliable.
- **Page scan** opens the careers page in a background tab, scrolls, and collects job links. Paste a search URL already filtered to India / entry level / early careers, because the scraper does not click filters or pagination.
- Anything showing an error or `0 fetched` has a wrong guess in the starter list. Paste the company's real careers URL into its row and the type is auto-detected.
- Tick **Ref** for referral-first companies (Zomato, Zepto are pre-ticked). They show up under the popup's Referral tab and at the bottom of every digest as a reminder to ping employees.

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
- `apps-script/Code.gs` email relay
