import { esc } from './util.js';

function groupByCompany(jobs) {
  const by = new Map();
  for (const j of jobs) {
    if (!by.has(j.company)) by.set(j.company, []);
    by.get(j.company).push(j);
  }
  return [...by.entries()]
    .map(([name, list]) => ({ name, list: list.sort((a, b) => b.score - a.score), best: Math.max(...list.map((x) => x.score)) }))
    .sort((a, b) => b.best - a.best || a.name.localeCompare(b.name));
}

export function buildDigest(jobs, { referrals = [], firstRun = false, part = '' } = {}) {
  const groups = groupByCompany(jobs);
  const names = groups.slice(0, 4).map((g) => g.name).join(', ') + (groups.length > 4 ? ` +${groups.length - 4} more` : '');
  const subject = `Job Radar: ${jobs.length} ${firstRun ? 'matching' : 'new'} opening${jobs.length === 1 ? '' : 's'} - ${names}${part ? ` (part ${part})` : ''}`;

  const badge = (t) =>
    `<span style="display:inline-block;background:#eef2ff;color:#3730a3;border-radius:4px;padding:1px 6px;font-size:11px;margin-right:4px">${esc(t)}</span>`;

  let html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:720px;color:#111">`;
  html += `<h2 style="margin:0 0 4px">${jobs.length} ${firstRun ? 'matching' : 'new'} opening${jobs.length === 1 ? '' : 's'} across ${groups.length} compan${groups.length === 1 ? 'y' : 'ies'}</h2>`;
  html += `<p style="color:#555;margin:0 0 16px">Entry-level / intern roles in India only. Best matches first.${part ? ` Part ${part}.` : ''}</p>`;
  let text = `${subject}\n\n`;

  for (const g of groups) {
    html += `<h3 style="margin:18px 0 6px;border-bottom:1px solid #ddd;padding-bottom:4px">${esc(g.name)}</h3><table style="width:100%;border-collapse:collapse">`;
    text += `== ${g.name} ==\n`;
    for (const j of g.list) {
      html += `<tr><td style="padding:5px 0;vertical-align:top"><a href="${esc(j.url)}" style="color:#1a56db;text-decoration:none;font-weight:600">${esc(j.title)}</a><br>` +
        `<span style="color:#666;font-size:12px">${esc((j.location || '').slice(0, 90))}</span> ${j.tags.map(badge).join('')}</td></tr>`;
      text += `- ${j.title} [${j.tags.join(', ')}]\n  ${j.url}\n`;
    }
    html += `</table>`;
    text += `\n`;
  }

  if (referrals.length) {
    html += `<h3 style="margin:22px 0 6px">Referral-first companies</h3><p style="color:#555;margin:0 0 6px">These rarely post publicly - reach out to employees:</p><ul>`;
    text += `Referral-first companies:\n`;
    for (const r of referrals) {
      html += `<li><a href="${esc(r.careers)}">${esc(r.name)}</a>${r.note ? ` - ${esc(r.note)}` : ''}</li>`;
      text += `- ${r.name}: ${r.careers}\n`;
    }
    html += `</ul>`;
  }
  html += `<p style="color:#999;font-size:11px;margin-top:24px">Sent by your Job Radar Chrome extension. Always confirm eligibility on the company page.</p></div>`;
  return { subject, html, text };
}

export async function sendEmail(settings, mail) {
  if (!settings.emailRelayUrl) throw new Error('Email relay URL is not set (Options > Email alerts)');
  const r = await fetch(settings.emailRelayUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: settings.emailSecret, subject: mail.subject, html: mail.html, text: mail.text }),
  });
  const body = await r.text();
  let j;
  try {
    j = JSON.parse(body);
  } catch {
    throw new Error('Relay did not return JSON - redeploy the Apps Script with access set to "Anyone"');
  }
  if (!j.ok) throw new Error(j.error || 'Relay refused the request');
  return j;
}
