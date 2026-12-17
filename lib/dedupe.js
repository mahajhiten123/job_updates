import { norm } from './linkedin.js';

const RANK = { career: 0, board: 1, linkedin: 2 };

/**
 * The same opening often shows up on the company's career site, on a job board and on LinkedIn.
 * Keep the one from the most direct source (career site > board > LinkedIn) and drop the others.
 * Two postings from the SAME source with the same title (e.g. one per city) are both kept.
 */
export function dedupeAcrossSources(jobs) {
  const owner = new Map();
  const out = [];
  for (const j of [...jobs].sort((a, b) => RANK[a.source] - RANK[b.source])) {
    const k = `${norm(j.company)}|${norm(j.title)}`;
    const o = owner.get(k);
    if (o && o !== j.source) continue;
    owner.set(k, j.source);
    out.push(j);
  }
  return out;
}
