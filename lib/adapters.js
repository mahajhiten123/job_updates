// Fetchers: each returns an array of raw jobs
//   { id, title, location, url, meta?, desc?, posted?, locationNoisy? }
// Known applicant-tracking systems use their public JSON endpoints.
// Everything else ("generic") is opened in a background tab, rendered, and its links are scraped.

import { fetchWithTimeout, sleep } from './util.js';
import { linkedinJobs } from './linkedin.js';
import { adzuna, jooble } from './boards.js';

const enc = encodeURIComponent;
const getJson = async (url, opts) => (await fetchWithTimeout(url, opts)).json();

/** Guess the source type from a careers-page URL. */
export function detectSource(input) {
  let u;
  try {
    u = new URL(input);
  } catch {
    return { type: 'generic', source: input };
  }
  const h = u.hostname.toLowerCase();
  const parts = u.pathname.split('/').filter(Boolean);

  if (/(^|\.)greenhouse\.io$/.test(h)) {
    const slug = u.searchParams.get('for') || (parts[0] !== 'embed' ? parts[0] : '');
    if (slug) return { type: 'greenhouse', source: slug };
  }
  if (h === 'jobs.lever.co' && parts[0]) return { type: 'lever', source: parts[0] };
  if (h === 'jobs.ashbyhq.com' && parts[0]) return { type: 'ashby', source: parts[0] };
  if ((h === 'careers.smartrecruiters.com' || h === 'jobs.smartrecruiters.com') && parts[0])
    return { type: 'smartrecruiters', source: parts[0] };
  const w = h.match(/^([^.]+)\.(wd\d+)\.myworkdayjobs\.com$/);
  if (w) {
    const site = parts.find((p) => !/^[a-z]{2}-[A-Za-z]{2}$/.test(p));
    if (site) return { type: 'workday', source: `${w[1]}/${w[2]}/${site}` };
  }
  if (h.endsWith('amazon.jobs')) return { type: 'amazon', source: '' };
  if (h.endsWith('atlassian.com') && u.pathname.includes('careers')) return { type: 'atlassian', source: '' };
  return { type: 'generic', source: input };
}

// ---------- API-backed sources ----------

async function greenhouse(c) {
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${enc(c.source)}/jobs`);
  return (data.jobs || []).map((j) => ({
    id: String(j.id),
    title: j.title,
    location: j.location?.name || '',
    url: j.absolute_url,
    posted: j.updated_at,
  }));
}

async function lever(c) {
  const data = await getJson(`https://api.lever.co/v0/postings/${enc(c.source)}?mode=json`);
  return (data || []).map((j) => ({
    id: j.id,
    title: j.text,
    location: [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean).join(', '),
    meta: [j.categories?.commitment, j.categories?.team].filter(Boolean).join(' '),
    desc: j.descriptionPlain || '',
    url: j.hostedUrl,
    posted: j.createdAt,
  }));
}

async function ashby(c) {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${enc(c.source)}`);
  return (data.jobs || []).map((j) => ({
    id: j.id,
    title: j.title,
    location: [j.location, ...(j.secondaryLocations || []).map((s) => s.location)].filter(Boolean).join(', '),
    meta: [j.employmentType, j.department, j.team].filter(Boolean).join(' '),
    desc: j.descriptionPlain || '',
    url: j.jobUrl || `https://jobs.ashbyhq.com/${c.source}/${j.id}`,
    posted: j.publishedAt,
  }));
}

async function smartrecruiters(c) {
  const out = [];
  for (let offset = 0; offset < 400; offset += 100) {
    const data = await getJson(
      `https://api.smartrecruiters.com/v1/companies/${enc(c.source)}/postings?country=in&limit=100&offset=${offset}`
    );
    const items = data.content || [];
    for (const j of items) {
      out.push({
        id: j.id,
        title: j.name,
        location: [j.location?.city, j.location?.region, j.location?.country].filter(Boolean).join(', ') || 'India',
        meta: [j.typeOfEmployment?.label, j.department?.label].filter(Boolean).join(' '),
        url: `https://jobs.smartrecruiters.com/${c.source}/${j.id}`,
        posted: j.releasedDate,
      });
    }
    if (items.length < 100) break;
  }
  return out;
}

/** Find the "India" value inside a Workday facets tree: returns the facet name and id to filter on. */
export function findIndiaFacet(facets, parent) {
  for (const f of facets || []) {
    if (f.descriptor === 'India' && f.id && parent) return { param: parent, id: f.id };
    const hit = findIndiaFacet(f.values, f.facetParameter || parent);
    if (hit) return hit;
  }
  return null;
}

async function workday(c) {
  const [tenant, wd, site] = (c.source || '').split('/');
  if (!tenant || !wd || !site) throw new Error('Workday source must look like tenant/wd5/siteName');
  const host = `${tenant}.${wd}.myworkdayjobs.com`;
  const api = `https://${host}/wday/cxs/${tenant}/${site}/jobs`;
  // Workday often shows "2 Locations", which hides the country. Filter to India server-side instead.
  let appliedFacets = {};
  let india = false;
  try {
    const probe = await getJson(api, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: 'software engineer' }),
    });
    const f = findIndiaFacet(probe.facets);
    if (f) {
      appliedFacets = { [f.param]: [f.id] };
      india = true;
    }
  } catch {
    /* fall back to unfiltered search below */
  }
  const queries = ['software engineer', 'intern', 'graduate', 'data scientist', 'machine learning', 'applied scientist', 'AI engineer'];
  const seen = new Map();
  for (const q of queries) {
    for (let offset = 0; offset < 100; offset += 20) {
      const data = await getJson(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ appliedFacets, limit: 20, offset, searchText: q }),
      });
      const posts = data.jobPostings || [];
      for (const p of posts) {
        const id = p.bulletFields?.[0] || p.externalPath;
        if (!seen.has(id))
          seen.set(id, {
            id,
            title: p.title,
            location: india ? `${p.locationsText || ''}, India` : p.locationsText || '',
            ref: p.externalPath,
            url: `https://${host}/en-US/${site}${p.externalPath}`,
            posted: p.postedOn,
          });
      }
      if (posts.length < 20) break;
    }
  }
  return [...seen.values()];
}

async function amazon() {
  const queries = [
    'software development engineer',
    'SDE intern',
    'applied scientist intern',
    'data scientist',
    'machine learning engineer',
    'university graduate',
  ];
  const seen = new Map();
  for (const q of queries) {
    const data = await getJson(
      `https://www.amazon.jobs/en/search.json?base_query=${enc(q)}&loc_query=India&country=IND&result_limit=100&sort=recent&offset=0`
    );
    for (const j of data.jobs || []) {
      const id = j.id_icims || j.id;
      if (!seen.has(id))
        seen.set(id, {
          id: String(id),
          title: j.title,
          location: j.normalized_location || j.location || '',
          meta: j.job_category || '',
          desc: `${j.basic_qualifications || ''} ${j.description_short || ''}`.replace(/<[^>]+>/g, ' '),
          url: `https://www.amazon.jobs${j.job_path}`,
          posted: j.posting_date,
        });
    }
  }
  return [...seen.values()];
}

async function atlassian() {
  const data = await getJson('https://www.atlassian.com/endpoint/careers/listings');
  return (Array.isArray(data) ? data : data.jobs || []).map((j) => ({
    id: String(j.id),
    title: j.title,
    location: Array.isArray(j.locations) ? j.locations.join(', ') : j.location || '',
    meta: [j.category, j.type].filter(Boolean).join(' '),
    url: j.applyUrl || j.portalJobPost?.portalUrl || `https://www.atlassian.com/company/careers/details/${j.id}`,
  }));
}

// ---------- generic: render the page in a background tab and scrape links ----------

function waitForTab(tabId, timeout = 35000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      reject(new Error('Page load timed out'));
    }, timeout);
    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

// Runs inside the page. Must be self-contained.
async function pageScraper() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 4; i++) {
    window.scrollTo(0, document.body.scrollHeight);
    await wait(700);
  }
  window.scrollTo(0, 0);
  const seen = new Set();
  const out = [];
  document.querySelectorAll('a[href]').forEach((a) => {
    const href = a.href;
    if (!/^https?:/.test(href)) return;
    const title = (a.innerText || a.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
    if (title.length < 6 || title.length > 160) return;
    const card = a.closest('li,article,tr,[class*="job"],[class*="card"],[role="listitem"]') || a.parentElement;
    const context = (card ? card.innerText : '').replace(/\s+/g, ' ').slice(0, 300);
    const key = href + '|' + title;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ title, url: href, context });
  });
  return out;
}

async function generic(c) {
  const url = c.source || c.careers;
  if (!url) throw new Error('No URL to scan');
  const tab = await chrome.tabs.create({ url, active: false });
  try {
    await waitForTab(tab.id);
    await sleep(c.waitMs || 5000);
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pageScraper });
    const items = res?.result || [];
    return items.map((it) => ({
      id: it.url,
      title: it.title,
      location: it.context,
      url: it.url,
      locationNoisy: true,
      trustLocation: !!c.indiaUrl,
    }));
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

const FETCHERS = { greenhouse, lever, ashby, smartrecruiters, workday, amazon, atlassian, generic, adzuna, jooble, linkedin: linkedinJobs };

export async function fetchJobs(c, settings = {}) {
  const f = FETCHERS[c.type];
  if (!f) throw new Error(`Unknown source type "${c.type}"`);
  return f(c, settings);
}

const stripHtml = (h) =>
  String(h || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|li|div|br|h\d)>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Full description text for one job, used to read "0-1 years" / "5+ years" when the title has no level.
 * Only for sources with a reliable detail API; others return '' (page text is too noisy to trust).
 */
export async function fetchDetail(c, job) {
  if (c.type === 'greenhouse') {
    const d = await getJson(`https://boards-api.greenhouse.io/v1/boards/${enc(c.source)}/jobs/${enc(job.id)}`);
    return stripHtml(d.content);
  }
  if (c.type === 'workday' && job.ref) {
    const [t, wd, site] = c.source.split('/');
    const d = await getJson(`https://${t}.${wd}.myworkdayjobs.com/wday/cxs/${t}/${site}${job.ref}`, {
      headers: { Accept: 'application/json' },
    });
    return stripHtml(d.jobPostingInfo?.jobDescription);
  }
  if (c.type === 'smartrecruiters') {
    const d = await getJson(`https://api.smartrecruiters.com/v1/companies/${enc(c.source)}/postings/${enc(job.id)}`);
    return stripHtml(Object.values(d.jobAd?.sections || {}).map((s) => s.text).join(' '));
  }
  return '';
}

export const SOURCE_TYPES = [
  ['generic', 'Page scan (any site)'],
  ['greenhouse', 'Greenhouse'],
  ['lever', 'Lever'],
  ['ashby', 'Ashby'],
  ['workday', 'Workday'],
  ['smartrecruiters', 'SmartRecruiters'],
  ['amazon', 'Amazon.jobs'],
  ['atlassian', 'Atlassian'],
  ['adzuna', 'Adzuna (job board API)'],
  ['jooble', 'Jooble (job board API)'],
];
