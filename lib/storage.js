import { DEFAULT_COMPANIES, DEFAULT_SETTINGS } from './companies.js';

const KEYS = ['settings', 'companies', 'seen', 'jobs', 'status', 'initialised', 'lastScan', 'lastViewed', 'lastEmail', 'progress', 'descCache'];

export async function loadAll() {
  const d = await chrome.storage.local.get(KEYS);
  return {
    settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
    companies: d.companies || DEFAULT_COMPANIES,
    seen: d.seen || {},
    jobs: d.jobs || {},
    status: d.status || {},
    initialised: !!d.initialised,
    lastScan: d.lastScan || 0,
    lastViewed: d.lastViewed || 0,
    lastEmail: d.lastEmail || null,
    progress: d.progress || null,
    descCache: d.descCache || {},
  };
}

export const save = (patch) => chrome.storage.local.set(patch);
