import { DEFAULT_COMPANIES } from './lib/companies.js';
import { fetchJobs, fetchDetail } from './lib/adapters.js';
import { classify, summarizeDesc } from './lib/filters.js';
import { buildDigest, sendEmail } from './lib/notify.js';
import { loadAll, save } from './lib/storage.js';
import { pool, uid } from './lib/util.js';

const ALARM = 'job-radar-scan';
let running = false;

async function schedule() {
  const { settings } = await loadAll();
  await chrome.alarms.clear(ALARM);
  chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: Math.max(1, Number(settings.intervalHours) || 6) * 60 });
}

chrome.runtime.onInstalled.addListener(async () => {
  const d = await chrome.storage.local.get('companies');
  if (!d.companies) {
    await save({ companies: DEFAULT_COMPANIES });
  } else {
    // On update, add any newly shipped default companies without touching the user's edits.
    const have = new Set(d.companies.map((c) => c.name.toLowerCase()));
    const add = DEFAULT_COMPANIES.filter((c) => !have.has(c.name.toLowerCase())).map((c) => ({ ...c, id: uid() }));
    if (add.length) await save({ companies: [...d.companies, ...add] });
  }
  await schedule();
});
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === ALARM) runScan();
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const handlers = {
    'scan-now': () => runScan(),
    reschedule: async () => {
      await schedule();
      return { ok: true };
    },
    'test-source': () => testSource(msg.company),
    'test-email': async () => {
      const { settings } = await loadAll();
      try {
        await sendEmail(settings, {
          subject: 'Job Radar: test email',
          html: '<p>Your Job Radar email relay works. You will get digests here when new openings are found.</p>',
          text: 'Your Job Radar email relay works.',
        });
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
  };
  const h = handlers[msg?.type];
  if (!h) return false;
  Promise.resolve(h()).then(reply, (e) => reply({ ok: false, error: e.message }));
  return true;
});

// Classify a job; if the title has no level, read the description (cached) to look for "0-1 years" / "5+ years".
async function classifyWithDetail(c, r, settings, descCache, budget) {
  let cl = classify(r, settings);
  if (!cl || cl.levelClear || r.desc) return cl;
  const key = `${c.id}|${r.id || r.url}`;
  let d = descCache[key];
  if (d === undefined && budget.left > 0) {
    budget.left--;
    try {
      d = summarizeDesc(await fetchDetail(c, r));
      descCache[key] = d;
    } catch {
      d = undefined; // not cached, retried next scan
    }
  }
  return d ? classify({ ...r, desc: d }, settings) : cl;
}

async function testSource(c) {
  try {
    const { settings } = await loadAll();
    const raw = await fetchJobs(c);
    const budget = { left: 15 };
    const cache = {};
    const matched = [];
    for (const r of raw) {
      const cl = await classifyWithDetail(c, r, settings, cache, budget);
      if (cl) matched.push({ r, cl });
    }
    matched.sort((a, b) => b.cl.score - a.cl.score);
    return { ok: true, fetched: raw.length, matched: matched.length, sample: matched.slice(0, 5).map((x) => x.r.title) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function runScan() {
  if (running) return { ok: false, error: 'A scan is already running' };
  running = true;
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
  try {
    const st = await loadAll();
    const now = Date.now();
    const targets = st.companies.filter((c) => c.enabled);
    const found = [];
    const descCache = { ...st.descCache };
    const budget = { left: 150 }; // description lookups per scan
    const status = { ...st.status };
    const failed = new Set();
    let done = 0;
    await save({ progress: { done: 0, total: targets.length, startedAt: now } });

    await pool(targets, 4, async (c) => {
      try {
        const raw = await fetchJobs(c);
        let matched = 0;
        for (const r of raw) {
          const cl = await classifyWithDetail(c, r, st.settings, descCache, budget);
          if (!cl) continue;
          matched++;
          found.push({
            key: `${c.id}|${r.id || r.url}`,
            companyId: c.id,
            company: c.name,
            title: r.title.replace(/\s+/g, ' ').trim(),
            location: (r.location || '').replace(/\s+/g, ' ').trim().slice(0, 120),
            url: r.url,
            posted: r.posted || null,
            ...cl,
          });
        }
        status[c.id] = { ok: true, lastRun: Date.now(), fetched: raw.length, matched };
      } catch (e) {
        failed.add(c.id);
        status[c.id] = { ok: false, lastRun: Date.now(), error: e.message || String(e) };
      }
      done++;
      await save({ progress: { done, total: targets.length, startedAt: now } });
    });

    // Current job set = what we found now + last known jobs of sources that errored this run.
    const jobs = {};
    for (const j of found) jobs[j.key] = { ...j, firstSeen: st.seen[j.key] || now };
    for (const [k, j] of Object.entries(st.jobs)) if (failed.has(j.companyId) && !jobs[k]) jobs[k] = j;

    const firstRun = !st.initialised;
    const newJobs = found.filter((j) => !st.seen[j.key]);
    const toSend = firstRun && st.settings.firstRunSendAll ? found : newJobs;

    const seen = { ...st.seen };
    let emailError = null;
    let emailed = false;

    const canEmail = !!st.settings.emailRelayUrl;
    if (toSend.length && canEmail) {
      try {
        const referrals = st.companies.filter((c) => c.referral && c.enabled);
        await sendEmail(st.settings, buildDigest(toSend, { referrals, firstRun }));
        emailed = true;
      } catch (e) {
        emailError = e.message;
      }
    }
    // If the email failed, leave those jobs unseen so the next scan retries them.
    const holdBack = new Set(emailError ? toSend.map((j) => j.key) : []);
    for (const j of found) if (!holdBack.has(j.key)) seen[j.key] = seen[j.key] || now;

    if (toSend.length && st.settings.desktopNotify) {
      const names = [...new Set(toSend.map((j) => j.company))];
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: `${toSend.length} new opening${toSend.length === 1 ? '' : 's'} (${names.length} compan${names.length === 1 ? 'y' : 'ies'})`,
        message: names.slice(0, 6).join(', ') + (names.length > 6 ? '...' : ''),
      });
    }
    if (newJobs.length) {
      chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
      chrome.action.setBadgeText({ text: String(Math.min(newJobs.length, 999)) });
    }

    const prunedCache = Object.fromEntries(Object.entries(descCache).filter(([k]) => jobs[k]));
    await save({
      descCache: prunedCache,
      jobs,
      seen,
      status,
      initialised: true,
      lastScan: Date.now(),
      lastEmail: emailed
        ? { at: Date.now(), count: toSend.length }
        : emailError
        ? { at: Date.now(), error: emailError }
        : st.lastEmail,
      progress: null,
    });
    return { ok: true, found: found.length, new: newJobs.length, emailed, emailError, failed: failed.size };
  } catch (e) {
    await save({ progress: null });
    return { ok: false, error: e.message };
  } finally {
    clearInterval(keepAlive);
    running = false;
  }
}
