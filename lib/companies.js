// Starter list. ATS-backed entries (Greenhouse/Lever/Workday/etc.) are best-effort guesses of the
// company's board slug - use "Test all" in Options and fix any that show an error or 0 fetched
// by pasting the company's real careers URL (the extension auto-detects the ATS from it).
// "generic" entries scan the rendered page, so paste a URL already filtered to India / entry level.

const g = (name, careers, extra = {}) => ({ name, careers, type: 'generic', source: careers, ...extra });
// Job boards: not one employer, so no LinkedIn lookup, and the URLs are already India-specific.
const b = (name, careers, extra = {}) => ({ name, careers, type: 'generic', source: careers, board: true, indiaUrl: true, ...extra });

export const DEFAULT_COMPANIES = [
  g('Cisco', 'https://careers.cisco.com/global/en/search-results'),
  g('Visa', 'https://corporate.visa.com/en/jobs/'),
  { name: 'Stripe', careers: 'https://stripe.com/jobs/search', type: 'greenhouse', source: 'stripe' },
  g('Goldman Sachs', 'https://higher.gs.com/results'),
  g('Flipkart', 'https://www.flipkartcareers.com/#!/joblist'),
  { name: 'Amazon', careers: 'https://www.amazon.jobs/en/search?loc_query=India', type: 'amazon', source: '' },
  g('CRED', 'https://careers.cred.club/'),
  { name: 'InMobi', careers: 'https://www.inmobi.com/company/careers', type: 'greenhouse', source: 'inmobi' },
  g('IBM', 'https://www.ibm.com/careers/search?field_keyword_05[0]=India&field_keyword_18[0]=Entry%20Level'),
  g('IBM Research & Software', 'https://research.ibm.com/careers'),
  g('Dream11', 'https://dreamsports.group/careers/'),
  g('Meesho', 'https://www.meesho.io/jobs'),
  g('Swiggy', 'https://careers.swiggy.com/'),
  { name: 'Wayfair', careers: 'https://www.aboutwayfair.com/careers/jobs', type: 'greenhouse', source: 'wayfair' },
  g('Slice', 'https://sliceit.com/careers'),
  g('NoBroker', 'https://www.nobroker.in/careers'),
  g('Housing.com', 'https://housing.com/careers'),
  { name: 'Razorpay', careers: 'https://razorpay.com/jobs/', type: 'greenhouse', source: 'razorpaysoftwareprivatelimited' },
  g('Juspay', 'https://juspay.in/careers'),
  { name: 'Walmart', careers: 'https://careers.walmart.com/', type: 'workday', source: 'walmart/wd5/WalmartExternal' },
  g('ixigo', 'https://www.ixigo.com/careers'),
  g('Zomato', 'https://www.zomato.com/careers', { referral: true, note: 'Hires mostly via internal referrals - ping employees on LinkedIn.' }),
  g('Zepto', 'https://www.zeptonow.com/careers', { referral: true, note: 'Hires mostly via internal referrals - ping employees on LinkedIn.' }),
  g('Sarvam AI', 'https://www.sarvam.ai/careers'),
  { name: 'Qualcomm', careers: 'https://careers.qualcomm.com/careers', type: 'workday', source: 'qualcomm/wd5/External' },
  { name: 'Atlassian', careers: 'https://www.atlassian.com/company/careers/all-jobs', type: 'atlassian', source: '' },
  g('Intuit', 'https://jobs.intuit.com/search-jobs/India'),
  { name: 'Adobe', careers: 'https://careers.adobe.com/us/en/search-results', type: 'workday', source: 'adobe/wd5/external_experienced' },
  g('Adobe (University)', 'https://careers.adobe.com/us/en/university'),
  { name: 'Samsung R&D', careers: 'https://sec.wd3.myworkdayjobs.com/Samsung_Careers', type: 'workday', source: 'sec/wd3/Samsung_Careers' },
  g('BNY', 'https://bny.eightfold.ai/careers'),
  g('Policybazaar', 'https://www.policybazaar.com/careers/'),
  g('Urban Company', 'https://careers.urbancompany.com/'),
  { name: 'Glean', careers: 'https://www.glean.com/careers', type: 'greenhouse', source: 'gleanwork' },
  g('EatClub', 'https://eatclub.in/careers'),
  g('Cleartrip', 'https://www.cleartrip.com/careers'),
  g('Ola', 'https://www.olacabs.com/careers'),
  g('Pocket FM', 'https://pocketfm.com/careers'),
  g('Navi', 'https://navi.com/careers'),
  g('Spinny', 'https://www.spinny.com/careers'),
  g('Cars24', 'https://www.cars24.com/careers/'),
  g('JioHotstar', 'https://careers.jiostar.com/'),
  { name: 'Databricks', careers: 'https://www.databricks.com/company/careers', type: 'greenhouse', source: 'databricks' },
  g('HiLabs', 'https://www.hilabs.com/careers'),
  g('Tekion', 'https://tekion.com/careers'),
  g('Media.net', 'https://www.media.net/careers'),
  { name: 'NVIDIA', careers: 'https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite', type: 'workday', source: 'nvidia/wd5/NVIDIAExternalCareerSite' },
  g('Texas Instruments', 'https://careers.ti.com/'),
  // More career sites (best-effort URLs: run "Test all" in Options and fix any that show an error or 0 fetched)
  g('Google', 'https://www.google.com/about/careers/applications/jobs/results/?location=India&target_level=EARLY&target_level=INTERN_AND_APPRENTICE'),
  g('Microsoft', 'https://jobs.careers.microsoft.com/global/en/search?lc=India&exp=Students%20and%20graduates&l=en_us&pg=1&pgSz=20&o=Relevance'),
  { name: 'Salesforce', careers: 'https://careers.salesforce.com/en/jobs/', type: 'workday', source: 'salesforce/wd12/External_Career_Site' },
  // Job boards (any employer)
  { name: 'Adzuna India', careers: 'https://www.adzuna.in/', type: 'adzuna', source: '', board: true },
  { name: 'Jooble India', careers: 'https://in.jooble.org/', type: 'jooble', source: '', board: true },
  b('Internshala', 'https://internshala.com/internships/computer-science-internship/'),
  b('Naukri', 'https://www.naukri.com/software-engineer-fresher-jobs-in-india'),
  b('Foundit', 'https://www.foundit.in/srp/results?query=software+engineer+fresher&locations=india'),
  b('Indeed India', 'https://in.indeed.com/jobs?q=software+engineer+fresher&l=India&fromage=7&sort=date'),
].map((c, i) => ({ id: `c${i + 1}`, enabled: true, referral: false, note: '', board: false, indiaUrl: false, ...c }));

export const DEFAULT_SETTINGS = {
  emailRelayUrl: '',
  emailSecret: '',
  desktopNotify: true,
  intervalHours: 6,
  strictness: 'broad', // 'broad' keeps un-levelled titles (flagged "Level?"); 'strict' needs an explicit entry-level marker
  firstRunSendAll: true,
  indiaOnly: true, // hide jobs whose location cannot be confirmed as India
  linkedin: true, // also look up each company on LinkedIn (public guest search)
  adzunaAppId: '',
  adzunaAppKey: '',
  joobleKey: '',
};
