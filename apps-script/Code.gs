/**
 * Job Radar email relay.
 *
 * Deploy: Extensions > Apps Script (from script.google.com) > paste this file >
 * set SECRET below > Deploy > New deployment > type "Web app" >
 * Execute as: Me | Who has access: Anyone > Deploy > copy the /exec URL
 * into the extension's Options page.
 *
 * Mail is only ever sent to RECIPIENT below (fixed in this script, never taken from
 * the request), and only when the request carries the right SECRET.
 */
const SECRET = 'CHANGE_ME_TO_A_LONG_RANDOM_STRING';
const RECIPIENT = 'mahajan.hiten360@gmail.com';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (!SECRET || SECRET === 'CHANGE_ME_TO_A_LONG_RANDOM_STRING') return out_({ ok: false, error: 'Set SECRET in Code.gs first' });
    if (data.secret !== SECRET) return out_({ ok: false, error: 'Wrong secret' });

    const to = RECIPIENT;
    MailApp.sendEmail({
      to: to,
      subject: String(data.subject || 'Job Radar').slice(0, 200),
      body: String(data.text || ''),
      htmlBody: String(data.html || ''),
      name: 'Job Radar',
    });
    return out_({ ok: true, to: to });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

function doGet() {
  return out_({ ok: true, info: 'Job Radar relay is running. The extension talks to this URL with POST.' });
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
