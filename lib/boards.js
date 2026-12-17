// Job-board aggregators with real APIs (free keys). Each returns raw jobs with `company` set,
// because a board lists many employers.

import { fetchWithTimeout } from './util.js';

const enc = encodeURIComponent;
const getJson = async (url, opts) => (await fetchWithTimeout(url, opts)).json();
const plain = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const QUERIES = [
  'software engineer fresher',
  'software developer intern',
  'graduate engineer trainee',
  'SDE 1',
  'data scientist entry level',
  'machine learning engineer fresher',
  'AI engineer intern',
];

/** Adzuna India. Free key: https://developer.adzuna.com/ */
export async function adzuna(_c, settings = {}) {
  const { adzunaAppId: id, adzunaAppKey: key } = settings;
  if (!id || !key) throw new Error('Add your Adzuna app id and key in Options (free at developer.adzuna.com)');
  const seen = new Map();
  for (const q of QUERIES) {
    const data = await getJson(
      `https://api.adzuna.com/v1/api/jobs/in/search/1?app_id=${enc(id)}&app_key=${enc(key)}` +
        `&results_per_page=50&what=${enc(q)}&where=India&max_days_old=14&sort_by=date&content-type=application/json`
    );
    for (const j of data.results || []) {
      if (seen.has(j.id)) continue;
      const area = (j.location?.area || []).filter((a) => a !== 'India');
      seen.set(j.id, {
        id: `az${j.id}`,
        title: plain(j.title),
        company: j.company?.display_name || '',
        // every result is from the India index; make that explicit so the India filter can confirm it
        location: [j.location?.display_name, ...area, 'India'].filter(Boolean).join(', '),
        desc: plain(j.description),
        url: j.redirect_url,
        posted: j.created,
      });
    }
  }
  return [...seen.values()];
}

/** Jooble India. Free key: https://jooble.org/api/about */
export async function jooble(_c, settings = {}) {
  const key = settings.joobleKey;
  if (!key) throw new Error('Add your Jooble API key in Options (free at jooble.org/api/about)');
  const seen = new Map();
  for (const q of QUERIES) {
    const data = await getJson(`https://jooble.org/api/${enc(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: q, location: 'India', page: 1 }),
    });
    for (const j of data.jobs || []) {
      const id = String(j.id || j.link);
      if (seen.has(id)) continue;
      seen.set(id, {
        id: `jb${id}`,
        title: plain(j.title),
        company: j.company || '',
        location: j.location || '',
        desc: plain(j.snippet),
        url: j.link,
        posted: j.updated,
      });
    }
  }
  return [...seen.values()];
}
