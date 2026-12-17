import { DEFAULT_COMPANIES } from './lib/companies.js';
import { fetchJobs, fetchDetail } from './lib/adapters.js';
import { classify, summarizeDesc } from './lib/filters.js';
import { buildDigest, sendEmail } from './lib/notify.js';
import { loadAll, save } from './lib/storage.js';
import { pool, uid, sleep } from './lib/util.js';
import { linkedInKeyword, norm } from './lib/linkedin.js';
import { dedupeAcrossSources } from './lib/dedupe.js';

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
        const res = await sendEmail(settings, {
          subject: 'Job Radar: test email',
          html: '<p>Your Job Radar email relay works. You will get digests here when new openings are found.</p>',
          text: 'Your Job Radar email relay works.',
        });
        return { ok: true, to: res.to };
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
  // Only these sources have a description API worth calling (see fetchDetail).
  if (!['greenhouse', 'workday', 'smartrecruiters'].includes(c.type)) return cl;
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
    const raw = await fetchJobs(c, settings);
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

    // One LinkedIn lookup per distinct company (job boards and duplicate keywords are skipped).
    const liSeen = new Set();
    const liTargets =
      st.settings.linkedin === false
        ? []
        : targets
            .filter((c) => !c.board && c.linkedin !== false)
            .filter((c) => {
              const k = norm(linkedInKeyword(c));
              if (liSeen.has(k)) return false;
              liSeen.add(k);
              return true;
            })
            .map((c) => ({ id: `${c.id}-li`, name: c.name, type: 'linkedin', source: '', linkedin: c.linkedin }));

    const total = targets.length + liTargets.length;
    const found = [];
    const descCache = { ...st.descCache };
    const budget = { left: 150 }; // description lookups per scan
    const status = { ...st.status };
    const failed = new Set();
    let done = 0;
    await save({ progress: { done: 0, total, startedAt: now } });

    // Classify raw jobs from one source and collect the keepers. `kind` is career | board | linkedin.
    const addJobs = async (c, raw, kind) => {
      let matched = 0;
      for (const r of raw) {
        const cl = await classifyWithDetail(c, r, st.settings, descCache, budget);
        if (!cl) continue;
        matched++;
        found.push({
          key: `${c.id}|${r.id || r.url}`,
          companyId: c.id,
          company: (r.company || c.name).replace(/\s+/g, ' ').trim(),
          title: r.title.replace(/\s+/g, ' ').trim(),
          location: (r.location || '').replace(/\s+/g, ' ').trim().slice(0, 120),
          url: r.url,
          posted: r.posted || null,
          source: kind,
          ...cl,
          tags: kind === 'career' ? cl.tags : [...cl.tags, kind === 'linkedin' ? 'LinkedIn' : 'Board'],
        });
      }
      return matched;
    };

    // 1) company career sites and job boards
    await pool(targets, 4, async (c) => {
      try {
        const raw = await fetchJobs(c, st.settings);
        const matched = await addJobs(c, raw, c.board ? 'board' : 'career');
        status[c.id] = { ok: true, lastRun: Date.now(), fetched: raw.length, matched };
      } catch (e) {
        failed.add(c.id);
        status[c.id] = { ok: false, lastRun: Date.now(), error: e.message || String(e) };
      }
      done++;
      await save({ progress: { done, total, startedAt: now } });
    });

    // 2) LinkedIn, one company at a time with a pause. Stops for this run if LinkedIn starts refusing us.
    let liBlocked = false;
    for (const li of liTargets) {
      if (liBlocked) {
        failed.add(li.id);
        status[li.id] = { ok: false, lastRun: Date.now(), error: 'LinkedIn rate-limited this run' };
      } else {
        try {
          const raw = await fetchJobs(li, st.settings);
          const matched = await addJobs(li, raw, 'linkedin');
          status[li.id] = { ok: true, lastRun: Date.now(), fetched: raw.length, matched };
        } catch (e) {
          failed.add(li.id);
          status[li.id] = { ok: false, lastRun: Date.now(), error: e.message || String(e) };
          if (/429|999|403/.test(e.message)) liBlocked = true;
        }
        await sleep(2000 + Math.random() * 1500);
      }
      done++;
      await save({ progress: { done, total, startedAt: now } });
    }

    // The same opening can appear on the career site, a board and LinkedIn: keep the most direct one.
    const kept = dedupeAcrossSources(found);
    found.length = 0;
    found.push(...kept);

    // Current job set = what we found now + last known jobs of sources that errored this run.
    const jobs = {};
    for (const j of found) jobs[j.key] = { ...j, firstSeen: st.seen[j.key] || now };
    for (const [k, j] of Object.entries(st.jobs)) if (failed.has(j.companyId) && !jobs[k]) jobs[k] = j;

    const firstRun = !st.initialised;
    const newJobs = found.filter((j) => !st.seen[j.key]);
    const toSend = firstRun && st.settings.firstRunSendAll ? found : newJobs;

    const seen = { ...st.seen };
    let emailError = null;
    const sentKeys = new Set();

    const canEmail = !!st.settings.emailRelayUrl;
    if (toSend.length && canEmail) {
      try {
        const referrals = st.companies.filter((c) => c.referral && c.enabled && !c.board);
        // Keep each email small enough for Apps Script / Gmail: best matches first, 60 openings per email.
        const ordered = [...toSend].sort((a, b) => b.score - a.score);
        const parts = [];
        for (let i = 0; i < ordered.length; i += 60) parts.push(ordered.slice(i, i + 60));
        for (const [i, part] of parts.entries()) {
          await sendEmail(
            st.settings,
            buildDigest(part, {
              referrals: i === parts.length - 1 ? referrals : [],
              firstRun,
              part: parts.length > 1 ? `${i + 1}/${parts.length}` : '',
            })
          );
          part.forEach((j) => sentKeys.add(j.key));
        }
      } catch (e) {
        emailError = e.message;
      }
    }
    const emailed = sentKeys.size > 0;
    // If an email failed, leave the openings that were not sent unseen so the next scan retries them.
    const holdBack = new Set(emailError ? toSend.filter((j) => !sentKeys.has(j.key)).map((j) => j.key) : []);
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
        ? { at: Date.now(), count: sentKeys.size }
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
