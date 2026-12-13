// ورقة الـ VBG: قراية نص «مسح النص / Live Text» من ورقة جهاز الغازات (GEM Premier 3000 وأمثاله) + حسابات الحموضة.
// القراية متسامحة مع أخطاء الـ OCR (O بدل 0، مسافات، علامات +/−)، وأي قيمة مش أكيدة تتعلّم «راجعها»:
// الطبيب بيراجع ويعدّل قبل الحفظ. النص الخام لا يُخزَّن (ممكن يكون فيه اسم المريض).
import { VBG_FIELDS } from '../../config/catalog/er.js';

const F = new Map(VBG_FIELDS.map((f) => [f.k, f]));
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// ترتيب الفحص مهم: الأطول/الأدق الأول (Ca++(7.4) قبل Ca++، HCO3std قبل HCO3، BE(B)/BEecf قبل أي BE).
const LABELS = [
  ['ica74', /^i?ca\s*\+?\s*\+?\s*\(\s*7\s*[.,]?\s*4\s*\)/i],
  ['ica', /^(i\s*ca|ca\s*\+\s*\+?|ca\s*2\s*\+|ca\s*\+\+)/i],
  ['hco3std', /^hc[o0]\s*3?\s*[-−–]?\s*(std|st\s*d|s)\b/i],
  ['hco3', /^hc[o0]\s*3\s*[-−–]?/i],
  ['tco2', /^tc[o0]\s*[2z]/i],
  ['beecf', /^be\s*[(]?\s*ecf\s*[)]?/i],
  ['beb', /^be\s*\(?\s*[b8]\s*\)?(?![a-z])/i],
  ['pco2', /^p\s*c\s*[o0]\s*[2z]/i],
  ['po2', /^p\s*[o0]\s*[2z]/i],
  ['ph', /^p\s*h(?![a-z])/i],
  ['na', /^na\s*[+*]?(?![a-z])/i],
  ['k', /^k\s*[+*]?(?![a-z])/i],
  ['glu', /^gl[uv]\w*/i],
  ['lac', /^lac\w*/i],
  ['hct', /^hct/i],
  ['so2', /^s\s*[o0]\s*[2z]\s*c?/i],
  ['thb', /^t\s*hb\s*c?/i],
  ['cl', /^cl\s*[-−–]?(?![a-z])/i],
];
// قيم بتوصل بعلامة سالب فعلاً (الباقي: الشرطة بعد الاسم جزء منه).
const SIGNED = new Set(['beecf', 'beb']);
// قيم مصححة على حرارة المريض (pH(T)) — نفضّل قيم 37°م.
const TEMP_CORR = /^\w+\s*\(\s*t\s*\)/i;

const NUM_RE = /(^|[^\d.])([-−–]\s*)?(\d+(?:[.,]\d+)?)/;

function normText(text) {
  return String(text || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫]/g, '.')
    .replace(/[‎‏‪-‮⁦-⁩]/g, '')
    .replace(/\r/g, '');
}

// تصليح أخطاء الـ OCR جوه الرقم: 7.3O → 7.30، l/I جنب رقم → 1، 7 .33 → 7.33.
function fixDigits(s) {
  return s
    .replace(/(\d)\s*[.,]\s*(\d)/g, '$1.$2')
    .replace(/(?<=[\d.])[oO]|[oO](?=[\d.])/g, '0')
    .replace(/(?<=\d)[lI|]|[lI|](?=[\d.]\d)/g, '1');
}

function firstNumber(rest, signed) {
  const m = fixDigits(rest).match(NUM_RE);
  if (!m) return null;
  let v = Number(m[3].replace(',', '.'));
  if (!Number.isFinite(v)) return null;
  if (signed && m[2]) v = -v;
  return v;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const validYMD = (y, m, d) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return new Date(iso + 'T00:00:00Z').toISOString().slice(0, 10) === iso ? iso : null;
};
const dayDiff = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

// التاريخ: DD/MM/YYYY أو MM/DD/YYYY (الأقرب لتاريخ اليوم لو الاتنين ممكنين) أو 13 Dec 2026 / Dec 13 2026.
export function parseSlipDate(text, today) {
  let m = text.match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})(?!\d)/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const dm = validYMD(y, b, a);
    const md = validYMD(y, a, b);
    if (dm && md && dm !== md) return today && dayDiff(md, today) < dayDiff(dm, today) ? md : dm;
    return dm || md || null;
  }
  m = text.match(/(\d{1,2})\s*[-\s]\s*([a-z]{3})[a-z]*\s*[-\s,]\s*(\d{4})/i);
  if (m && MONTHS[m[2].toLowerCase()]) return validYMD(Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1]));
  m = text.match(/([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/i);
  if (m && MONTHS[m[1].toLowerCase()]) return validYMD(Number(m[3]), MONTHS[m[1].toLowerCase()], Number(m[2]));
  return null;
}
export function parseSlipTime(text) {
  const m = text.match(/(?<![\d.])([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*:\s*[0-5]\d)?(?:\s*([ap])\.?\s*m\b)?/i);
  if (!m) return null;
  let hh = Number(m[1]);
  if (m[3]) {
    const pm = m[3].toLowerCase() === 'p';
    if (pm && hh < 12) hh += 12;
    if (!pm && hh === 12) hh = 0;
  }
  return `${pad(hh)}:${m[2]}`;
}

function labelOf(line) {
  const t = line.trim();
  for (const [k, re] of LABELS) {
    const m = t.match(re);
    if (m) return { k, rest: t.slice(m[0].length), temp: TEMP_CORR.test(t) };
  }
  return null;
}

// قراية نص الورقة ← { values, suspect: {k: سبب}, date, time, sample, mode, notes }.
//   mode: 'lines' (اسم ورقم في نفس السطر) | 'columns' (الأسامي لوحدها والأرقام لوحدها) | 'position' (أرقام بس بالترتيب) | null
export function parseVbgText(text, { today = null } = {}) {
  const raw = normText(text);
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const values = {};
  const suspect = {};
  const notes = [];
  const pendingLabels = [];
  const loneNumbers = [];
  let mode = null;
  const put = (k, v, why = null) => {
    if (!isNum(v) || values[k] !== undefined) return;
    values[k] = v;
    if (why) suspect[k] = why;
  };

  for (const line of lines) {
    const lab = labelOf(line);
    if (lab) {
      if (lab.temp) continue;
      let v = firstNumber(lab.rest, SIGNED.has(lab.k));
      if (v === null) {
        pendingLabels.push(lab.k);
        continue;
      }
      const unit = lab.rest.toLowerCase();
      if (lab.k === 'glu' && /mmol/.test(unit)) {
        v = Math.round(v * 18.016);
        put('glu', v, 'اتحول من mmol/L');
        continue;
      }
      if (lab.k === 'lac' && /mg/.test(unit)) {
        v = Math.round((v / 9.008) * 10) / 10;
        put('lac', v, 'اتحول من mg/dL');
        continue;
      }
      if (lab.k === 'thb' && /g\s*\/\s*l\b/.test(unit) && v > 30) v = Math.round(v) / 10;
      put(lab.k, v);
      if (!mode) mode = 'lines';
      continue;
    }
    // سطر رقم لوحده (ممكن معاه وحدة): لوضع الأعمدة/الترتيب
    const only = fixDigits(line).match(/^([-−–]?\s*\d+(?:[.,]\d+)?)\s*(mmhg|mmol\/?l|mg\/?dl|g\/?dl|%|kpa)?$/i);
    if (only) loneNumbers.push(Number(only[1].replace(/[−–]/, '-').replace(/\s/g, '').replace(',', '.')));
  }

  // وضع الأعمدة: أسامي من غير أرقام + أرقام لوحدها بنفس العدد تقريباً
  if (pendingLabels.length && loneNumbers.length) {
    const n = Math.min(pendingLabels.length, loneNumbers.length);
    for (let i = 0; i < n; i++) {
      const k = pendingLabels[i];
      let v = loneNumbers[i];
      if (!SIGNED.has(k)) v = Math.abs(v);
      put(k, v, 'اتقرت من عمود منفصل');
    }
    if (pendingLabels.length !== loneNumbers.length) notes.push('عدد الأسامي غير عدد الأرقام — راجع كل القيم');
    mode = mode || 'columns';
  } else if (!Object.keys(values).length && (loneNumbers.length === 9 || loneNumbers.length === 17)) {
    // أرقام بس: بترتيب الورقة (9 مقاسة، أو 9 + 8 محسوبة)
    const order = VBG_FIELDS.filter((f) => f.sec !== 'x').map((f) => f.k);
    loneNumbers.forEach((v, i) => put(order[i], SIGNED.has(order[i]) ? v : Math.abs(v), 'اتقرت بالترتيب'));
    mode = 'position';
    notes.push('مفيش أسامي — القيم اتوزعت بترتيب الورقة');
  }

  // المعقول: برّه الحدود = تتشال؛ قريب من الحدود = راجعها
  for (const [k, v] of Object.entries(values)) {
    const f = F.get(k);
    if (v < f.lo || v > f.hi) {
      delete values[k];
      delete suspect[k];
      notes.push(`${f.label}: ${v} مش معقول — اتشالت`);
      continue;
    }
    if ((f.warnLo !== undefined && v < f.warnLo) || (f.warnHi !== undefined && v > f.warnHi)) suspect[k] = suspect[k] || 'قيمة غير معتادة';
  }
  // اتساق HCO3 مع pH و pCO2 (Henderson–Hasselbalch)
  const hh = hco3FromHH(values.ph, values.pco2);
  if (hh !== null && isNum(values.hco3) && Math.abs(hh - values.hco3) > Math.max(2, hh * 0.15)) {
    for (const k of ['ph', 'pco2', 'hco3']) suspect[k] = suspect[k] || `مش متسقة (HCO3 المحسوب ${Math.round(hh * 10) / 10})`;
  }

  const date = parseSlipDate(raw, today);
  const time = parseSlipTime(raw.replace(/(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})/g, ' '));
  const sample = /venous|\bven\b/i.test(raw) ? 'venous' : /arterial|\bart\b/i.test(raw) ? 'arterial' : /capillary|\bcap\b/i.test(raw) ? 'capillary' : null;
  return { values, suspect, date, time, sample, mode: Object.keys(values).length ? mode : null, notes };
}

// ---------- الحسابات ----------
// HCO3 من pH و pCO2: 0.0307 × pCO2 × 10^(pH − 6.1)
export function hco3FromHH(ph, pco2) {
  if (!isNum(ph) || !isNum(pco2) || pco2 <= 0) return null;
  return 0.0307 * pco2 * 10 ** (ph - 6.1);
}
// Na المصحح للسكر (Katz: +1.6 لكل 100 mg/dL فوق 100).
export const correctedNa = (na, glu) => (isNum(na) && isNum(glu) ? na + (1.6 * Math.max(0, glu - 100)) / 100 : null);
// الأسمولية الفعالة = 2×Na + السكر/18 (mOsm/kg).
export const effOsm = (na, glu) => (isNum(na) && isNum(glu) ? 2 * na + glu / 18 : null);
// Anion gap = Na − (Cl + HCO3) — محتاج Cl من المعمل (مش في ورقة GEM 3000).
export const anionGap = (na, cl, hco3) => (isNum(na) && isNum(cl) && isNum(hco3) ? na - (cl + hco3) : null);

// كل المشتقات لقيم VBG واحدة.
export function vbgDerived(v = {}) {
  const hco3 = isNum(v.hco3) ? v.hco3 : hco3FromHH(v.ph, v.pco2);
  return {
    hco3,
    hco3Calc: !isNum(v.hco3) && hco3 !== null,
    ag: anionGap(v.na, v.cl, hco3),
    naCorr: v.glu > 100 ? correctedNa(v.na, v.glu) : null,
    osm: effOsm(v.na, v.glu),
  };
}

// ---------- التصنيف (ADA/EASD/JBDS/AACE/DTS 2024) ----------
// DKA: سكر ≥ 200 أو مريض سكر معروف + BHB ≥ 3 أو كيتونات بول ≥ ++ + pH < 7.3 و/أو HCO3 < 18.
// الشدة: خفيفة pH 7.25–7.30 / HCO3 15–18، متوسطة 7.00–7.24 / 10–<15، شديدة < 7.00 / < 10.
// HHS: سكر ≥ 600 + أسمولية فعالة > 300 + من غير كيتونات مهمة (BHB < 3، بول < ++) + pH ≥ 7.3 و HCO3 ≥ 15.
// Euglycemic DKA: DKA والسكر < 250.
export function classifyCrisis({ glu = null, ph = null, hco3 = null, bhb = null, urine = null, knownDm = false, osm = null } = {}) {
  const has = (x) => isNum(x);
  const ketoPos = (has(bhb) && bhb >= 3) || (has(urine) && urine >= 2);
  const ketoNeg = (has(bhb) && bhb < 3) || (!has(bhb) && has(urine) && urine < 2);
  const diab = (has(glu) && glu >= 200) || knownDm;
  const acid = (has(ph) && ph < 7.3) || (has(hco3) && hco3 < 18);
  const noAcid = (!has(ph) || ph >= 7.3) && (!has(hco3) || hco3 >= 15) && (has(ph) || has(hco3));
  const missing = [];
  if (!has(glu) && !knownDm) missing.push('glu');
  if (!has(bhb) && !has(urine)) missing.push('ketones');
  if (!has(ph) && !has(hco3)) missing.push('ph');
  const dka = diab && ketoPos && acid ? true : (has(ph) || has(hco3)) && !acid ? false : has(bhb) && bhb < 3 && (!has(urine) || urine < 2) ? false : null;
  let severity = null;
  if (dka) {
    const sPh = has(ph) ? (ph < 7.0 ? 3 : ph < 7.25 ? 2 : 1) : 0;
    const sHco3 = has(hco3) ? (hco3 < 10 ? 3 : hco3 < 15 ? 2 : 1) : 0;
    severity = ['', 'mild', 'moderate', 'severe'][Math.max(sPh, sHco3)] || null;
  }
  const hhsCore = has(glu) && glu >= 600 && has(osm) && osm > 300;
  const hhs = hhsCore && !dka && ketoNeg && noAcid ? true : hhsCore && dka ? false : has(glu) && glu < 600 ? false : null;
  return {
    dka,
    severity,
    hhs,
    mixed: !!(dka && hhsCore),
    euglycemic: !!(dka && has(glu) && glu < 250),
    missing,
  };
}

// تحسن الـ DKA (2024): BHB < 0.6 و (pH ≥ 7.3 أو HCO3 ≥ 18). acid = جزء الحموضة لوحده.
export function dkaResolution({ ph = null, hco3 = null, bhb = null, urine = null } = {}, p = { ph: 7.3, hco3: 18, bhb: 0.6 }) {
  const acid = (isNum(ph) && ph >= p.ph) || (isNum(hco3) && hco3 >= p.hco3);
  const acidKnown = isNum(ph) || isNum(hco3);
  const ket = isNum(bhb) ? bhb < p.bhb : isNum(urine) ? urine <= 0.5 : null;
  return { acid: acidKnown ? acid : null, ketones: ket, resolved: acid && ket === true, partial: acid && ket === null };
}

export const SEVERITY_AR = { mild: 'خفيفة', moderate: 'متوسطة', severe: 'شديدة' };
export const SEVERITY_EN = { mild: 'mild', moderate: 'moderate', severe: 'severe' };
