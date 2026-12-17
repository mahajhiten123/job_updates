// Offline tests for the pure logic. Run: node tests/run.mjs
import assert from 'node:assert/strict';
import { classify } from '../lib/filters.js';
import { parseLinkedInCards, matchesCompany, linkedInKeyword } from '../lib/linkedin.js';
import { dedupeAcrossSources } from '../lib/dedupe.js';
import { findIndiaFacet } from '../lib/adapters.js';
import { buildDigest } from '../lib/notify.js';

let n = 0;
const t = (name, fn) => (fn(), console.log('ok -', name), n++);

t('India-only: confirmed India passes, foreign and unknown are dropped', () => {
  assert.ok(classify({ title: 'Software Engineer I', location: 'Bengaluru, Karnataka, India' }, { indiaOnly: true }));
  assert.equal(classify({ title: 'Software Engineer I', location: 'Seattle, WA' }, { indiaOnly: true }), null);
  assert.equal(classify({ title: 'Software Engineer I', location: '2 Locations' }, { indiaOnly: true }), null);
  assert.equal(classify({ title: 'Software Engineer I', location: '' }, { indiaOnly: true }), null);
  assert.equal(classify({ title: 'Software Engineer I', location: 'Remote' }, { indiaOnly: true }), null);
});
t('indiaOnly=false keeps unknown location with a Location? tag (old behaviour)', () => {
  const r = classify({ title: 'Software Engineer I', location: '' }, { indiaOnly: false });
  assert.ok(r && r.tags.includes('Location?'));
});
t('trustLocation (India-filtered URL) rescues unlabelled cards but not foreign ones', () => {
  assert.ok(classify({ title: 'SDE Intern', location: 'Apply now', locationNoisy: true, trustLocation: true }, { indiaOnly: true }));
  assert.equal(classify({ title: 'SDE Intern', location: 'London, United Kingdom', locationNoisy: true, trustLocation: true }, { indiaOnly: true }), null);
});
t('seniors and non-entry titles are still filtered', () => {
  assert.equal(classify({ title: 'Senior Software Engineer', location: 'Pune, India' }, { indiaOnly: true }), null);
  assert.ok(classify({ title: 'Machine Learning Intern', location: 'Hyderabad, India' }, { indiaOnly: true }));
});

const SAMPLE = `
<li><div class="base-card relative w-full base-card--link base-search-card job-search-card" data-entity-urn="urn:li:jobPosting:4012345678">
<a class="base-card__full-link absolute top-0 right-0 bottom-0 left-0 p-0 z-[2]" href="https://in.linkedin.com/jobs/view/software-engineer-i-at-adobe-4012345678?position=1&amp;pageNum=0">
<span class="sr-only">Software Engineer I</span></a>
<div class="base-search-card__info"><h3 class="base-search-card__title">Software Engineer I</h3>
<h4 class="base-search-card__subtitle"><a class="hidden-nested-link" href="https://www.linkedin.com/company/adobe">Adobe</a></h4>
<div class="base-search-card__metadata"><span class="job-search-card__location">Bengaluru, Karnataka, India</span>
<time class="job-search-card__listdate" datetime="2026-12-15">2 days ago</time></div></div></div></li>
<li><div class="base-card" data-entity-urn="urn:li:jobPosting:4099999999"><h3 class="base-search-card__title"> Data &amp; AI Intern </h3>
<h4 class="base-search-card__subtitle"><a>Adobe Systems India</a></h4><span class="job-search-card__location">Noida, Uttar Pradesh, India</span></div></li>
<li><div class="base-card" data-entity-urn="urn:li:jobPosting:4088888888"><h3 class="base-search-card__title">Recruiter</h3>
<h4 class="base-search-card__subtitle"><a>Some Staffing Firm</a></h4><span class="job-search-card__location">Delhi, India</span></div></li>`;
t('LinkedIn card parsing', () => {
  const c = parseLinkedInCards(SAMPLE);
  assert.equal(c.length, 3);
  assert.deepEqual(c[0], { id: '4012345678', title: 'Software Engineer I', company: 'Adobe', location: 'Bengaluru, Karnataka, India', posted: '2026-12-15' });
  assert.equal(c[1].title, 'Data & AI Intern');
});
t('LinkedIn company matching is fuzzy but not loose', () => {
  assert.ok(matchesCompany('Adobe Systems India', 'Adobe'));
  assert.ok(matchesCompany('Samsung R&D Institute India', 'Samsung R&D'));
  assert.ok(!matchesCompany('Some Staffing Firm', 'Adobe'));
  assert.ok(!matchesCompany('', 'Adobe'));
  assert.equal(linkedInKeyword({ name: 'Adobe (University)' }), 'Adobe');
  assert.equal(linkedInKeyword({ name: 'JioHotstar', linkedin: 'JioStar' }), 'JioStar');
});

t('cross-source dedupe prefers career site > board > LinkedIn, keeps same-source siblings', () => {
  const mk = (source, company, title, key) => ({ source, company, title, key });
  const out = dedupeAcrossSources([
    mk('linkedin', 'Adobe', 'Software Engineer I', 'li1'),
    mk('career', 'Adobe', 'Software Engineer I', 'c1'),
    mk('career', 'Adobe', 'Software Engineer I', 'c2'), // other city, same source: kept
    mk('board', 'Adobe', 'Software Engineer I', 'b1'),
    mk('linkedin', 'Adobe', 'Data Intern', 'li2'),
  ]);
  assert.deepEqual(out.map((j) => j.key).sort(), ['c1', 'c2', 'li2']);
});

t('Workday India facet is found in nested facets', () => {
  const facets = [
    { facetParameter: 'locationMainGroup', values: [{ facetParameter: 'locationCountry', values: [{ descriptor: 'USA', id: 'a', count: 5 }, { descriptor: 'India', id: 'b', count: 9 }] }] },
  ];
  assert.deepEqual(findIndiaFacet(facets), { param: 'locationCountry', id: 'b' });
  assert.equal(findIndiaFacet([{ facetParameter: 'x', values: [{ descriptor: 'USA', id: 'a' }] }]), null);
  assert.equal(findIndiaFacet(undefined), null);
});

t('digest is chunk-labelled and carries source tags', () => {
  const jobs = [{ company: 'Adobe', title: 'SWE I', location: 'Pune, India', url: 'https://x', tags: ['Full-time', 'LinkedIn'], score: 5 }];
  const d = buildDigest(jobs, { part: '2/3' });
  assert.match(d.subject, /\(part 2\/3\)/);
  assert.match(d.html, /LinkedIn/);
});

// boards with a mocked fetch
globalThis.fetch = async (url, opts) => {
  const body = url.includes('adzuna')
    ? { results: [{ id: 1, title: '<strong>Software</strong> Engineer Fresher', company: { display_name: 'Acme' }, location: { display_name: 'Pune, Maharashtra', area: ['India', 'Maharashtra', 'Pune'] }, description: 'Freshers welcome', redirect_url: 'https://az/1', created: '2026-12-16' }] }
    : { jobs: [{ id: 7, title: 'SDE Intern', company: 'Beta', location: 'Bengaluru', snippet: '0-1 years', link: 'https://jb/7', updated: '2026-12-16' }] };
  return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
};
const { adzuna, jooble } = await import('../lib/boards.js');
const az = await adzuna({}, { adzunaAppId: 'i', adzunaAppKey: 'k' });
const jb = await jooble({}, { joobleKey: 'k' });
t('Adzuna/Jooble map to raw jobs; location confirms India', () => {
  assert.equal(az.length, 1);
  assert.equal(az[0].title, 'Software Engineer Fresher');
  assert.equal(az[0].company, 'Acme');
  assert.ok(classify(az[0], { indiaOnly: true }));
  assert.ok(classify(jb[0], { indiaOnly: true }));
});
await assert.rejects(adzuna({}, {}), /Adzuna/);
await assert.rejects(jooble({}, {}), /Jooble/);
console.log(`\n${n + 2} checks passed`);
