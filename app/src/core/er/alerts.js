// تنبيهات حالة الاستقبال: مساعدة مش أوامر. الأرقام من قواعد ER_RULES وتتعدل/تتقفل من إعدادات الاستقبال.
// كل تنبيه: {id, level: bad|warn|info|ok, title, en, msg, ref}. البيانات الناقصة = لا تنبيه.
import { erRulesMap, erSpecialty } from './catalog.js';
import { caseData, dextroseOn, insulinOn, nextGlucose, resolutionNow } from './case.js';
import { diffMin, durAr, hhmm } from './time.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const LEVEL = { bad: 0, warn: 1, info: 2, ok: 3 };
const f1 = (x) => String(Math.round(x * 10) / 10);

export function caseAlerts(s, caseId, now) {
  const cd = caseData(s, caseId);
  if (!cd || !cd.open) return [];
  const rules = erRulesMap(s);
  const out = [];
  const on = (id) => {
    const r = rules.get(id);
    return r && r.enabled ? r : null;
  };
  const add = (r, msg, level = r.level) => out.push({ id: r.id, level, title: r.title, en: r.en || r.title, msg, ref: r.ref });
  const L = cd.latest;
  const ins = insulinOn(cd, now);
  let r;

  // البوتاسيوم
  if ((r = on('k-low')) && L.k && L.k.v < r.params.k) add(r, `K ${f1(L.k.v)} (${hhmm(L.k.at, now)}) — ${ins ? 'أجّل/وقّف الإنسولين لحد ما K يبقى ≥ ' + r.params.k + ' وعوّض البوتاسيوم' : 'عوّض البوتاسيوم قبل ما تبدأ الإنسولين'}`);
  if ((r = on('k-high')) && L.k && L.k.v > r.params.k) add(r, `K ${f1(L.k.v)} (${hhmm(L.k.at, now)}) — لو العينة hemolyzed كرّرها، واعمل ECG`);

  // السكر
  const G = L.glu;
  const low = on('glu-low');
  if (low && G && (G.lo || (isNum(G.v) && G.v < low.params.glu))) add(low, `السكر ${G.lo ? 'LO' : G.v} (${hhmm(G.at, now)}) — عالج الهبوط${ins ? ' وراجع الإنسولين' : ''}`);
  if ((r = on('glu-dextrose')) && G && isNum(G.v) && G.v < r.params.glu && (!low || G.v >= low.params.glu) && ins && cd.hyper && !dextroseOn(cd, now)) {
    add(r, `السكر ${G.v} ولسه على إنسولين — ضيف dextrose (5–10%) وكمّل الإنسولين لحد ما الحموضة تتحسن`);
  }
  if ((r = on('glu-fast')) && cd.rate && cd.rate.perH > r.params.rate && cd.hyper) add(r, `نازل ${Math.round(cd.rate.perH)} mg/dL في الساعة (من ${cd.rate.from.v} لـ ${cd.rate.to.v} في ${durAr(cd.rate.minutes)}) — فكّر تقلّل المعدل`);
  if ((r = on('glu-slow')) && cd.rate && cd.ivRunning && cd.rate.perH < r.params.rate && isNum(cd.rate.to.v) && cd.rate.to.v > r.params.above) {
    add(r, `${cd.rate.perH < 0 ? 'طالع' : 'نازل'} ${Math.abs(Math.round(cd.rate.perH))} mg/dL بس في الساعة — راجع المحاليل والمعدل والخط`);
  }

  // التحسن والتحويل لـ SC
  if ((r = on('resolved')) && cd.dka) {
    const res = resolutionNow(cd, r.params);
    if (res?.resolved) add(r, `${cd.ivRunning ? 'ابدأ SC (basal + bolus) وكمّل الـ IV ساعة–ساعتين overlap بعد الـ basal' : 'الحالة اتحسنت — راجع الـ SC'}`, 'ok');
    else if (res?.partial) add(r, 'الحموضة اتحسنت — قيس الكيتونات (BHB) قبل التحويل لـ SC', 'info');
  }

  // مؤشرات الشدة (JBDS)
  if ((r = on('severe')) && cd.dka) {
    const p = r.params;
    const list = [];
    if (L.bhb && L.bhb.v > p.bhb) list.push(`BHB ${f1(L.bhb.v)}`);
    if (L.hco3 && L.hco3.v < p.hco3) list.push(`HCO3 ${f1(L.hco3.v)}`);
    if (L.ph && L.ph.v < p.ph) list.push(`pH ${L.ph.v}`);
    if (L.k && L.k.v < p.k) list.push(`K ${f1(L.k.v)}`);
    if (L.gcs && L.gcs.v < p.gcs) list.push(`GCS ${L.gcs.v}`);
    if (L.spo2 && L.spo2.v < p.spo2) list.push(`SpO2 ${L.spo2.v}%`);
    if (L.sbp && L.sbp.v < p.sbp) list.push(`SBP ${L.sbp.v}`);
    if (L.pulse && (L.pulse.v > p.hrHi || L.pulse.v < p.hrLo)) list.push(`Pulse ${L.pulse.v}`);
    if (L.ag && L.ag.v > p.ag) list.push(`AG ${Math.round(L.ag.v)}`);
    if (list.length) add(r, `${list.join('، ')} — فكّر في الرعاية/HDU`);
  }

  // قياس متأخر
  if ((r = on('glu-due'))) {
    const n = nextGlucose(cd, now);
    if (n && n.late > r.params.grace) add(r, `كان المفروض ${hhmm(n.due, now)} — متأخر ${durAr(n.late)} (${n.mode === 'iv' ? 'IV: كل ' : n.mode === 'im' ? 'IM: كل ' : 'كل '}${durAr(n.every)})`);
  }
  // عروض مستنية رد
  if ((r = on('consult-wait'))) {
    for (const k of cd.consults) {
      if (k.replied || !k.notifiedAt) continue;
      const w = diffMin(k.notifiedAt, now);
      if (w > r.params.min) add(r, `${erSpecialty(s, k.spec)?.ar || k.spec}: اتبلغ ${hhmm(k.notifiedAt, now)} ومستني من ${durAr(w)}`);
    }
  }
  return out.sort((a, b) => LEVEL[a.level] - LEVEL[b.level]);
}
