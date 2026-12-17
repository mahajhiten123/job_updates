import { loadAll, save } from './lib/storage.js';
import { esc, timeAgo } from './lib/util.js';

const $ = (id) => document.getElementById(id);
let state;
let prevViewed = 0;
let filter = 'all';
let query = '';

const FILTERS = [
  ['all', 'All'],
  ['new', 'New'],
  ['fulltime', 'Full-time'],
  ['intern', 'Intern'],
  ['2027', '2027'],
  ['referral', 'Referral'],
];

async function init() {
  state = await loadAll();
  prevViewed = state.lastViewed;
  chrome.action.setBadgeText({ text: '' });
  await save({ lastViewed: Date.now() });
  render();
}

function matchesFilter(j) {
  if (filter === 'new') return j.firstSeen > prevViewed;
  if (filter === 'fulltime') return j.type === 'fulltime';
  if (filter === 'intern') return j.type === 'intern';
  if (filter === '2027') return j.is2027;
  return true;
}

function render() {
  const { jobs, companies, status, lastScan, progress, lastEmail, settings } = state;
  const all = Object.values(jobs);
  const newCount = all.filter((j) => j.firstSeen > prevViewed).length;

  $('meta').textContent = `${all.length} matching - ${newCount} new since last visit - scanned ${timeAgo(lastScan)}`;
  $('scan').disabled = !!progress;
  $('scan').textContent = progress ? `Scanning ${progress.done}/${progress.total}` : 'Scan now';
  $('progress').hidden = !progress;
  if (progress) $('progress').firstElementChild.style.width = `${(progress.done / Math.max(1, progress.total)) * 100}%`;

  $('chips').innerHTML = FILTERS.map(
    ([k, label]) => `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${label}</button>`
  ).join('');

  const main = $('list');
  if (filter === 'referral') {
    const refs = companies.filter((c) => c.referral);
    main.innerHTML = refs.length
      ? refs
          .map(
            (c) => `<div class="co"><h2>${esc(c.name)}</h2><div class="job"><a href="${esc(c.careers)}" target="_blank">Careers page</a>
            <div class="sub">${esc(c.note || 'Referral-first hiring')}</div></div></div>`
          )
          .join('')
      : '<div class="empty">No referral-first companies marked. Tick "Referral" in Options.</div>';
  } else {
    const q = query.toLowerCase();
    const list = all.filter(matchesFilter).filter((j) => !q || `${j.company} ${j.title} ${j.location}`.toLowerCase().includes(q));
    if (!list.length) {
      main.innerHTML = `<div class="empty">${
        lastScan ? 'Nothing matches this filter.' : 'No scan yet - press "Scan now" (first scan takes a couple of minutes).'
      }</div>`;
    } else {
      const by = new Map();
      for (const j of list) (by.get(j.company) || by.set(j.company, []).get(j.company)).push(j);
      const groups = [...by.entries()]
        .map(([name, items]) => ({ name, items: items.sort((a, b) => b.score - a.score), best: Math.max(...items.map((i) => i.score)) }))
        .sort((a, b) => b.best - a.best || a.name.localeCompare(b.name));
      main.innerHTML = groups
        .map(
          (g) => `<section class="co"><h2>${esc(g.name)} <small>${g.items.length}</small></h2>${g.items
            .map(
              (j) => `<div class="job"><a href="${esc(j.url)}" target="_blank" rel="noreferrer">${esc(j.title)}</a>
              <div class="sub">${esc(j.location.slice(0, 70))}</div>
              <div>${j.firstSeen > prevViewed ? '<span class="tag new">NEW</span>' : ''}${j.tags
                .map((t) => `<span class="tag ${t === '2027' ? 'hot' : ''}">${esc(t)}</span>`)
                .join('')}</div></div>`
            )
            .join('')}</section>`
        )
        .join('');
    }
  }

  const failed = companies.filter((c) => c.enabled && status[c.id] && !status[c.id].ok);
  const empty = companies.filter((c) => c.enabled && status[c.id]?.ok && status[c.id].fetched === 0);
  let foot = '';
  if (lastEmail?.error) foot += `<div class="err">Last email failed: ${esc(lastEmail.error)}</div>`;
  else if (lastEmail?.at) foot += `<div>Last email: ${lastEmail.count} opening(s), ${timeAgo(lastEmail.at)}</div>`;
  else if (!settings.emailRelayUrl) foot += `<div class="err">Email not set up yet - open Options.</div>`;
  if (failed.length || empty.length) {
    foot += `<details><summary>${failed.length} failed, ${empty.length} returned nothing - fix in Options</summary><ul>${failed
      .map((c) => `<li>${esc(c.name)}: <span class="err">${esc(status[c.id].error)}</span></li>`)
      .join('')}${empty.map((c) => `<li>${esc(c.name)}: 0 links found (page may need a filtered URL)</li>`).join('')}</ul></details>`;
  }
  $('foot').innerHTML = foot;
}

document.addEventListener('click', (e) => {
  const f = e.target.closest('[data-f]');
  if (f) {
    filter = f.dataset.f;
    render();
  }
});
$('q').addEventListener('input', (e) => {
  query = e.target.value;
  render();
});
$('opts').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('scan').addEventListener('click', () => {
  $('scan').disabled = true;
  chrome.runtime.sendMessage({ type: 'scan-now' });
});
chrome.storage.onChanged.addListener(async () => {
  const fresh = await loadAll();
  state = { ...fresh };
  render();
});

init();
