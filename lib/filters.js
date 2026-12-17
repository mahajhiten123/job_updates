// Decides whether a raw job is an entry-level, India-based role you care about.
// Pure functions only (no chrome.* calls) so they can be unit-tested in Node.

const INDIA =
  /\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|navi mumbai|thane|delhi|new delhi|gurgaon|gurugram|noida|greater noida|chennai|kolkata|ahmedabad|jaipur|kochi|cochin|trivandrum|thiruvananthapuram|indore|chandigarh|coimbatore|mysuru|mysore|bhubaneswar|nagpur|vadodara|lucknow|ncr)\b/i;

const FOREIGN =
  /\b(united states|usa|u\.s\.|london|united kingdom|uk|singapore|canada|toronto|vancouver|germany|berlin|munich|dublin|ireland|sydney|australia|tokyo|japan|paris|france|amsterdam|netherlands|seattle|san francisco|san jose|new york|austin|boston|chicago|atlanta|china|beijing|shanghai|israel|tel aviv|poland|warsaw|brazil|mexico|dubai|uae|taiwan|korea|seoul|vietnam|philippines|manila)\b/i;

const TECH =
  /(software|\bsde\b|\bswe\b|sdet|developer|engineer|engineering|machine learning|\bml\b|\bai\b|data scien|applied scien|research|\bnlp\b|\bllm\b|gen ?ai|generative|backend|back-end|frontend|front-end|full[- ]?stack|mobile|android|\bios\b|platform|devops|\bsre\b|\bmts\b|member of technical staff|analytics|data analyst)/i;

const NON_ENG =
  /\b(sales|marketing|recruit\w*|human resources|\bhr\b|accountant|accounts|finance|legal|counsel|customer (success|support|service)|support specialist|designer|product manager|program manager|project manager|content|writer|social media|business development|operations manager)\b/i;

const INTERN = /\b(intern|interns|internship|trainee|apprentice)\b/i;

const ENTRY =
  /(\bsde[\s-]*(1|i)\b|software (development )?engineer[\s,-]*(1|i)\b|\bengineer[\s,-]*(1|i)\b|\b(associate|junior|jr\.?|graduate|grad)\b|new[\s-]?(college[\s-]?)?grad|college[\s-]?grad|\bncg\b|university|early[\s-]?career|campus|fresher|entry[\s-]?level|data scientist[\s,-]*(1|i)\b|applied scientist[\s,-]*(1|i)\b|\b(mts|member of technical staff)[\s,-]*(1|i)\b|ml engineer[\s,-]*(1|i)\b)/i;

const SENIOR =
  /\b(senior|sr\.?|staff|principal|lead|manager|head of|head|director|architect|vp|distinguished|fellow)\b|\b(software (development )?engineer|sde|engineer|scientist|data scientist|applied scientist|mts)[\s,-]*(ii|iii|iv|v|2|3|4|5)\b|\blevel\s*[2-9]\b/i;

const EXP = /(\d{1,2})\s*\+?\s*(?:-|to|–)?\s*\d{0,2}\s*\+?\s*(?:years?|yrs?)[^.]{0,60}?experience/i;
const EXP_TITLE = /(\d{1,2})\s*\+?\s*(?:-|to|–)?\s*\d{0,2}\s*\+?\s*(?:years?|yrs?)\b/i;

// "0-1 years", "0 to 2 years", "freshers", "up to 1 year" in the title or description.
const ZERO_ONE =
  /\b0\s*(?:-|–|to)\s*[12]\s*\+?\s*(?:years?|yrs?)\b|\bfreshers?\b|\bup to 1 year\b|\bless than 1 year\b|\b0\+?\s*years?\b/i;

const EXP_SENTENCE =
  /(\d{1,2}\s*\+?\s*(?:-|–|to)?\s*\d{0,2}\s*\+?\s*(?:years?|yrs?)|\bfreshers?\b|new grad|recent graduate|entry[\s-]?level)/i;

/** Shrink a long job description to the sentences that talk about experience. */
export function summarizeDesc(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\s{2,}|•|·/)
    .filter((s) => EXP_SENTENCE.test(s))
    .join(' ')
    .slice(0, 800);
}

const SIX_MONTH =
  /\b(6|six)[\s-]*months?\b|\bjan(uary)?\s*(-|–|to)\s*jun(e)?\b|\bjanuary\b.*\bjune\b/i;

export function classify(job, settings = {}) {
  const title = (job.title || '').replace(/\s+/g, ' ').trim();
  if (!title) return null;
  const meta = job.meta || '';
  const desc = job.desc || '';
  const hay = `${title} ${meta}`;

  if (!TECH.test(title)) return null;
  if (NON_ENG.test(title)) return null;

  const intern = INTERN.test(hay);
  if (!intern && SENIOR.test(title)) return null;
  if (intern && /\b(senior|principal|staff|lead|manager|director)\b/i.test(title)) return null;

  if (!intern) {
    const te = EXP_TITLE.exec(title);
    if (te && Number(te[1]) >= 2) return null;
    const de = EXP.exec(desc);
    if (de && Number(de[1]) >= 2) return null;
  }

  // Graduation / season years in the title: keep only 2027 (your batch).
  const years = [...title.matchAll(/\b(20[2-3]\d)\b/g)].map((m) => m[1]);
  if (years.length && !years.includes('2027') && /(graduat|batch|class of|pass-?out|intern|new grad|campus|university|summer|winter)/i.test(hay)) {
    return null;
  }

  // Location
  const loc = job.location || '';
  let locState;
  if (INDIA.test(loc) || INDIA.test(title)) locState = 'india';
  else if (!loc.trim() || /^\d+\s+locations?$/i.test(loc.trim())) locState = 'unknown';
  else if (job.locationNoisy) locState = FOREIGN.test(loc) ? 'other' : 'unknown';
  else locState = 'other';
  // The source URL is already filtered to India (Options > "India URL"), so unlabelled cards are trusted.
  if (locState === 'unknown' && job.trustLocation) locState = 'india';
  if (locState === 'other') return null;
  // India-only mode (default): a job whose location cannot be confirmed as India is not shown.
  if (locState === 'unknown' && settings.indiaOnly !== false) return null;

  const zeroOne = !intern && ZERO_ONE.test(`${title} ${meta} ${desc}`);
  const entry = ENTRY.test(title) || zeroOne;
  const levelClear = intern || entry;
  if (settings.strictness === 'strict' && !levelClear) return null;

  const full = `${title} ${meta} ${desc}`;
  const is2027 = /\b2027\b/.test(full);
  const sixMonth = intern && SIX_MONTH.test(full);

  const tags = [intern ? 'Intern' : 'Full-time'];
  if (is2027) tags.push('2027');
  if (sixMonth) tags.push('6-month');
  if (zeroOne) tags.push('0-1 yr');
  if (!levelClear) tags.push('Level?');
  if (locState === 'unknown') tags.push('Location?');

  const score =
    (entry ? 3 : 0) + (zeroOne ? 1 : 0) + (intern ? 2 : 0) + (is2027 ? 3 : 0) + (sixMonth ? 1 : 0) + (locState === 'india' ? 2 : 0);

  return { type: intern ? 'intern' : 'fulltime', levelClear, locState, is2027, sixMonth, tags, score };
}
