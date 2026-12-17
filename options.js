import { loadAll, save } from './lib/storage.js';
import { DEFAULT_COMPANIES, DEFAULT_SETTINGS } from './lib/companies.js';
import { detectSource, SOURCE_TYPES } from './lib/adapters.js';
import { esc, pool, uid } from './lib/util.js';

const $ = (id) => document.getElementById(id);
let settings;
let companies;
let status;
let savedTimer;

const SETTING_FIELDS = ['emailRelayUrl', 'emailSecret', 'intervalHours', 'strictness', 'adzunaAppId', 'adzunaAppKey', 'joobleKey'];
const SETTING_CHECKS = ['desktopNotify', 'firstRunSendAll', 'indiaOnly', 'linkedin'];

function flashSaved() {
  $('saved').textContent = 'Saved';
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => ($('saved').textContent = ''), 1400);
}

async function persist(rescheduleToo = false) {
  await save({ settings, companies });
  if (rescheduleToo) chrome.runtime.sendMessage({ type: 'reschedule' });
  flashSaved();
}

function bindSettings() {
  for (const k of SETTING_FIELDS) {
    $(k).value = settings[k];
    $(k).addEventListener('change', () => {
      settings[k] = k === 'intervalHours' ? Number($(k).value) : $(k).value.trim();
      persist(k === 'intervalHours');
    });
  }
  for (const k of SETTING_CHECKS) {
    $(k).checked = !!settings[k];
    $(k).addEventListener('change', () => {
      settings[k] = $(k).checked;
      persist();
    });
  }
}

function statText(c) {
  const s = status[c.id];
  const li = status[`${c.id}-li`];
  const liText = li
    ? li.ok
      ? ` <span class="result ok" title="LinkedIn">LI: ${li.matched}</span>`
      : ` <span class="result bad" title="LinkedIn: ${esc(li.error)}">LI: err</span>`
    : '';
  if (!s) return '<span class="result">not scanned yet</span>' + liText;
  if (!s.ok) return `<span class="result bad" title="${esc(s.error)}">${esc(s.error).slice(0, 40)}</span>` + liText;
  return `<span class="result ${s.fetched ? 'ok' : 'bad'}">${s.fetched} fetched, ${s.matched} matched</span>` + liText;
}

function renderTable() {
  const tbody = $('table').querySelector('tbody');
  tbody.innerHTML = '';
  for (const c of companies) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="checkbox" data-k="enabled" ${c.enabled ? 'checked' : ''}></td>
      <td class="name"><input data-k="name" value="${esc(c.name)}"></td>
      <td class="url"><input data-k="careers" value="${esc(c.careers)}"></td>
      <td class="type"><select data-k="type">${SOURCE_TYPES.map(([v, l]) => `<option value="${v}" ${c.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td class="src"><input data-k="source" value="${esc(c.source || '')}" placeholder="${['workday'].includes(c.type) ? 'tenant/wd5/site' : c.type === 'generic' ? 'URL to scan' : 'slug'}"></td>
      <td><input type="checkbox" data-k="referral" ${c.referral ? 'checked' : ''}></td>
      <td><input type="checkbox" data-k="indiaUrl" ${c.indiaUrl ? 'checked' : ''}></td>
      <td class="stat" data-stat>${statText(c)}</td>
      <td><button data-act="test">Test</button> <button data-act="del" title="Remove">&times;</button></td>`;
    tr.addEventListener('change', (e) => onRowChange(c, tr, e));
    tr.addEventListener('click', (e) => onRowClick(c, tr, e));
    tbody.appendChild(tr);
  }
}

function onRowChange(c, tr, e) {
  const k = e.target.dataset.k;
  if (!k) return;
  const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value.trim();
  c[k] = val;
  if (k === 'careers') {
    const d = detectSource(val);
    c.type = d.type;
    c.source = d.source;
    renderTable();
  } else if (k === 'type' && c.type === 'generic' && !c.source) {
    c.source = c.careers;
    renderTable();
  }
  persist();
}

async function testCompany(c, tr) {
  const cell = tr.querySelector('[data-stat]');
  cell.innerHTML = '<span class="result">testing...</span>';
  const r = await chrome.runtime.sendMessage({ type: 'test-source', company: c });
  if (!r.ok) {
    cell.innerHTML = `<span class="result bad" title="${esc(r.error)}">${esc(r.error).slice(0, 40)}</span>`;
  } else {
    cell.innerHTML = `<span class="result ${r.fetched ? 'ok' : 'bad'}" title="${esc(r.sample.join('\n'))}">${r.fetched} fetched, ${r.matched} matched</span>`;
  }
  return r;
}

function onRowClick(c, tr, e) {
  const act = e.target.dataset.act;
  if (act === 'test') testCompany(c, tr);
  if (act === 'del') {
    companies = companies.filter((x) => x.id !== c.id);
    renderTable();
    persist();
  }
}

function bindActions() {
  $('add').addEventListener('click', () => {
    const name = $('newName').value.trim();
    const url = $('newUrl').value.trim();
    if (!name || !url) return;
    const d = detectSource(url);
    companies.push({ id: uid(), name, careers: url, enabled: true, referral: false, note: '', ...d });
    $('newName').value = '';
    $('newUrl').value = '';
    renderTable();
    persist();
  });

  $('testEmail').addEventListener('click', async () => {
    const out = $('testEmailResult');
    out.className = 'result';
    out.textContent = 'sending...';
    const r = await chrome.runtime.sendMessage({ type: 'test-email' });
    out.className = 'result ' + (r.ok ? 'ok' : 'bad');
    out.textContent = r.ok ? `Sent to ${r.to || 'your inbox'} - check it (and spam)` : r.error;
  });

  $('testAll').addEventListener('click', async () => {
    const rows = [...$('table').querySelectorAll('tbody tr')];
    const out = $('testAllResult');
    let done = 0;
    let bad = 0;
    out.textContent = `0/${rows.length}`;
    await pool(rows, 3, async (tr, i) => {
      const c = companies[i];
      if (!c.enabled) return;
      const r = await testCompany(c, tr);
      if (!r.ok || !r.fetched) bad++;
      out.textContent = `${++done}/${rows.length}`;
    });
    out.textContent = `Done - ${bad} need attention`;
  });

  $('export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ settings, companies }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'job-radar-settings.json';
    a.click();
  });

  $('import').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (Array.isArray(d.companies)) companies = d.companies;
      if (d.settings) settings = { ...DEFAULT_SETTINGS, ...d.settings };
      await persist(true);
      location.reload();
    } catch {
      alert('That file is not valid Job Radar settings JSON.');
    }
  });

  $('reset').addEventListener('click', async () => {
    if (!confirm('Replace your company list with the defaults?')) return;
    companies = structuredClone(DEFAULT_COMPANIES);
    await persist();
    renderTable();
  });

  $('clearSeen').addEventListener('click', async () => {
    if (!confirm('Forget all seen jobs? The next scan will treat everything as new.')) return;
    await save({ seen: {}, initialised: false });
    flashSaved();
  });
}

(async () => {
  const st = await loadAll();
  settings = st.settings;
  companies = st.companies;
  status = st.status;
  bindSettings();
  renderTable();
  bindActions();
})();
