// LinkedIn public "guest" job search, used per company.
//
// This reads the same logged-out HTML fragment LinkedIn's own public job pages load. It never sends your
// cookies (credentials: 'omit'), never logs in, makes one request per company and waits between requests.
// LinkedIn's terms of service restrict automated access, and it may answer 429 / 999 when it thinks a client
// is a bot. When that happens the scan stops asking LinkedIn for the rest of the run and carries on with
// everything else. Turn the whole thing off in Options > "Also check LinkedIn".

import { fetchWithTimeout } from './util.js';

const enc = encodeURIComponent;

export const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/[^a-z0-9]+/g, '');

const text = (s) =>
  String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Keyword sent to LinkedIn for a company: "Adobe (University)" -> "Adobe", or the row's `linkedin` override. */
export function linkedInKeyword(c) {
  const k = typeof c.linkedin === 'string' && c.linkedin.trim() ? c.linkedin : c.name;
  return String(k).replace(/\(.*?\)/g, '').trim();
}

/** Parse the HTML fragment returned by the guest search endpoint into plain cards. */
export function parseLinkedInCards(html) {
  const out = [];
  for (const chunk of String(html || '').split(/<li[\s>]/).slice(1)) {
    const id = (chunk.match(/urn:li:jobPosting:(\d+)/) || chunk.match(/\/jobs\/view\/[^"?]*?-?(\d{6,})/) || [])[1];
    if (!id) continue;
    const title = text((chunk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1]);
    const company = text((chunk.match(/<h4[^>]*>([\s\S]*?)<\/h4>/) || [])[1]);
    const location = text((chunk.match(/job-search-card__location[^>]*>([\s\S]*?)<\/span>/) || [])[1]);
    const posted = (chunk.match(/<time[^>]*datetime="([^"]+)"/) || [])[1] || null;
    if (title) out.push({ id, title, company, location, posted });
  }
  return out;
}

/** Keep only cards whose employer is the company we searched for (the keyword search is fuzzy). */
export function matchesCompany(cardCompany, keyword) {
  const a = norm(cardCompany);
  const b = norm(keyword);
  if (a.length < 3 || b.length < 3) return false;
  return a.includes(b) || b.includes(a);
}

export async function linkedinJobs(c) {
  const kw = linkedInKeyword(c);
  // f_E=1,2 = Internship + Entry level. f_TPR=r2592000 = last 30 days. sortBy=DD = most recent first.
  const url =
    'https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search' +
    `?keywords=${enc(kw)}&location=India&f_E=1%2C2&f_TPR=r2592000&sortBy=DD&start=0`;
  const r = await fetchWithTimeout(url, { credentials: 'omit', headers: { Accept: 'text/html' } });
  const cards = parseLinkedInCards(await r.text());
  return cards
    .filter((x) => matchesCompany(x.company, kw))
    .map((x) => ({
      id: `li${x.id}`,
      title: x.title,
      location: x.location,
      url: `https://www.linkedin.com/jobs/view/${x.id}`,
      posted: x.posted,
    }));
}
