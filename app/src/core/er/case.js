// بيانات حالة الاستقبال المشتقة من السجل: سلاسل القيم، الخط الزمني للإنسولين والمحاليل،
// المتابعة (معاد قياس السكر الجاي)، الأوقات المهمة (مقترحة ومؤكدة)، التصنيف بالمعايير، والدخلات السابقة.
// كل حاجة هنا للقراءة فقط ومحسوبة من القيود.
import { ER_DX, ER_MILESTONES, URINE_KETONES } from '../../config/catalog/er.js';
import { erFluid, erSettings, memoEr } from './catalog.js';
import { caseConsults, caseEntries, erCase, erPatient, patientCases } from './data.js';
import { fluidRate, ivRate } from './insulin.js';
import { addMin, atOf, diffMin } from './time.js';
import { classifyCrisis, dkaResolution, vbgDerived } from './vbg.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const DXK = new Map(ER_DX.map((d) => [d.id, d]));
const DKA_DX = new Set(['dka', 'mixed', 'edka']);
export const urineNum = (u) => URINE_KETONES.find((x) => x.v === u)?.n ?? null;

export const caseKinds = (c) => new Set((c?.dx || []).map((d) => DXK.get(d)?.kind).filter(Boolean));
export const isDkaCase = (c) => (c?.dx || []).some((d) => DKA_DX.has(d));
export const isHyperCase = (c) => caseKinds(c).has('hyper');
export const isHypoCase = (c) => caseKinds(c).has('hypo');

function dexOf(s, e) {
  const f = e.fluid ? erFluid(s, e.fluid) : null;
  if (f) return !!f.dex;
  return /gluc|dex|\bd\s?(5|10|25|50)\b/i.test(e.name || '');
}

export const caseData = (s, caseId) => memoEr(s, `case:${caseId}`, () => buildCase(s, caseId));

function buildCase(s, caseId) {
  const c = erCase(s, caseId);
  if (!c) return null;
  const p = erPatient(s, c.patientId);
  const st = erSettings(s);
  const df = c.df || st.df;
  const weight = isNum(c.weight) ? c.weight : null;
  const entries = caseEntries(s, caseId);

  // ----- السكر (شرائط + معمل + VBG) -----
  const glucose = [];
  const vbgs = [];
  const ketones = [];
  const vitals = [];
  if (c.vitals && Object.values(c.vitals).some(isNum)) vitals.push({ at: c.arrival, v: c.vitals, arrival: true });
  if (c.vitals && isNum(c.vitals.rbs)) glucose.push({ at: c.triage?.time ? `${c.arrival.slice(0, 10)}T${c.triage.time}` : c.arrival, v: c.vitals.rbs, src: 'triage' });
  for (const e of entries) {
    const at = atOf(e);
    if (e.kind === 'er.glucose') glucose.push({ at, v: e.hi || e.lo ? null : e.v, hi: !!e.hi, lo: !!e.lo, src: e.src || 'strip', e });
    else if (e.kind === 'er.vbg') {
      vbgs.push({ at, v: e.v, d: vbgDerived(e.v), e });
      if (isNum(e.v.glu)) glucose.push({ at, v: e.v.glu, src: 'vbg', e });
    } else if (e.kind === 'er.ketones') ketones.push({ at, bhb: isNum(e.bhb) ? e.bhb : null, urine: e.urine || null, un: urineNum(e.urine), e });
    else if (e.kind === 'er.vitals') vitals.push({ at, v: e.v, e });
  }
  glucose.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  // آخر قيمة لكل مفتاح في الـ VBG (مع وقتها)
  const lastVbg = (k) => {
    for (let i = vbgs.length - 1; i >= 0; i--) {
      const x = vbgs[i];
      const v = k === 'hco3' ? x.d.hco3 : isNum(x.v[k]) ? x.v[k] : k === 'ag' ? x.d.ag : null;
      if (isNum(v)) return { v, at: x.at };
    }
    return null;
  };
  const lastVital = (k) => {
    for (let i = vitals.length - 1; i >= 0; i--) if (isNum(vitals[i].v[k])) return { v: vitals[i].v[k], at: vitals[i].at };
    return null;
  };
  const lastKet = ketones.length ? ketones[ketones.length - 1] : null;
  const lastBhb = [...ketones].reverse().find((k) => isNum(k.bhb)) || null;
  const lastGlu = glucose.length ? glucose[glucose.length - 1] : null;

  // معدل نزول السكر: آخر قراءة رقمية مقابل أقرب قراءة قبلها بـ 30 دقيقة على الأقل (موجب = نازل)
  let rate = null;
  const num = glucose.filter((g) => isNum(g.v));
  if (num.length >= 2) {
    const last = num[num.length - 1];
    for (let i = num.length - 2; i >= 0; i--) {
      const dt = diffMin(num[i].at, last.at);
      if (dt >= 30) {
        rate = { perH: ((num[i].v - last.v) / dt) * 60, from: num[i], to: last, minutes: dt };
        break;
      }
    }
  }

  // ----- الإنسولين -----
  const segments = []; // IV: {from, to, e, r}
  const doses = []; // IM/SC/IV bolus
  let iv = null;
  for (const e of entries) {
    if (e.kind !== 'er.insulin') continue;
    const at = atOf(e);
    if (e.route === 'iv') {
      if (iv) iv.to = at;
      iv = { from: at, to: null, e, r: ivRate(e, { weight, df }) };
      segments.push(iv);
    } else if (e.route === 'stop') {
      if (iv) iv.to = at;
      iv = null;
    } else doses.push({ at, e, route: e.route, dose: e.dose, type: e.type || null });
  }
  const ivRunning = iv;

  // ----- المحاليل -----
  const fluids = entries
    .filter((e) => e.kind === 'er.fluid')
    .map((e) => {
      const at = atOf(e);
      return { at, end: addMin(at, Math.round(e.hours * 60)), e, name: e.name || erFluid(s, e.fluid)?.name || 'محلول', dex: dexOf(s, e), ...fluidRate(e, df) };
    });
  const meds = entries.filter((e) => e.kind === 'er.med').map((e) => ({ at: atOf(e), e }));
  const notes = entries.filter((e) => e.kind === 'er.note').map((e) => ({ at: atOf(e), e }));

  // ----- التصنيف بالمعايير من أول القيم -----
  const firstVbg = vbgs[0] || null;
  const firstKet = ketones.find((k) => isNum(k.bhb) || isNum(k.un)) || null;
  const firstGlu = num[0] || null;
  const firstGluV = firstVbg && isNum(firstVbg.v.glu) ? firstVbg.v.glu : firstGlu?.v ?? null;
  const hiAtStart = glucose.length && glucose[0].hi;
  const crisis = classifyCrisis({
    glu: hiAtStart ? 600 : firstGluV,
    ph: firstVbg?.v.ph ?? null,
    hco3: firstVbg?.d.hco3 ?? null,
    bhb: firstKet?.bhb ?? null,
    urine: firstKet?.un ?? null,
    knownDm: c.dm?.status === 'known',
    osm: firstVbg?.d.osm ?? null,
  });

  // ----- الأوقات المهمة (مقترحة من القيود) -----
  const sug = {};
  const firstIns = [...segments.map((x) => x.from), ...doses.map((d) => d.at)].sort()[0];
  if (firstIns) sug.insulin = firstIns;
  let wasAcid = false;
  for (const x of vbgs) {
    const ph = x.v.ph;
    const h = x.d.hco3;
    if (!isNum(ph) && !isNum(h)) continue;
    const acid = (isNum(ph) && ph < 7.3) || (isNum(h) && h < 18);
    if (acid) wasAcid = true;
    else if (wasAcid) {
      sug.acid = x.at;
      break;
    }
  }
  const firstSc = doses.find((d) => d.route === 'sc');
  if (firstSc) sug.oral = firstSc.at;
  let wasKet = false;
  for (const k of ketones) {
    const pos = (isNum(k.bhb) && k.bhb >= 0.6) || (isNum(k.un) && k.un >= 1);
    const neg = (isNum(k.bhb) && k.bhb < 0.6) || (!isNum(k.bhb) && isNum(k.un) && k.un <= 0.5);
    if (pos) wasKet = true;
    else if (neg && wasKet) {
      sug.ketones = k.at;
      break;
    }
  }
  const dka = isDkaCase(c) || crisis.dka === true;
  const hyper = isHyperCase(c) || dka;
  const relevant = {
    insulin: hyper || !!firstIns,
    acid: dka || wasAcid,
    oral: hyper || !!firstSc,
    ketones: dka || wasKet,
    left: true,
  };
  const milestones = ER_MILESTONES.filter((m) => relevant[m.id]).map((m) => {
    const confirmed = m.id === 'left' ? c.disp?.at || null : c.ms?.[m.id] || null;
    const suggested = m.id === 'left' ? null : sug[m.id] || null;
    const at = confirmed || suggested;
    return { ...m, confirmed, suggested, at, fromArrival: at ? diffMin(c.arrival, at) : null };
  });

  // ----- دخلات سابقة -----
  const others = patientCases(s, c.patientId).filter((x) => x.id !== c.id);
  const before = others.filter((x) => x.arrival < c.arrival || (x.arrival === c.arrival && (x.createdAt || '') < (c.createdAt || ''))).sort((a, b) => (a.arrival < b.arrival ? 1 : -1));
  const readmit = before.find((x) => diffMin(x.arrival, c.arrival) <= st.readmitDays * 1440) || null;

  return {
    c,
    p,
    st,
    df,
    weight,
    entries,
    glucose,
    vbgs,
    ketones,
    vitals,
    fluids,
    meds,
    notes,
    segments,
    doses,
    ivRunning,
    consults: caseConsults(s, caseId),
    latest: {
      glu: lastGlu,
      k: lastVbg('k'),
      na: lastVbg('na'),
      ph: lastVbg('ph'),
      hco3: lastVbg('hco3'),
      lac: lastVbg('lac'),
      ag: lastVbg('ag'),
      bhb: lastBhb ? { v: lastBhb.bhb, at: lastBhb.at } : null,
      ket: lastKet,
      vbg: vbgs.length ? vbgs[vbgs.length - 1] : null,
      gcs: lastVital('gcs'),
      spo2: lastVital('spo2'),
      sbp: lastVital('sbp'),
      pulse: lastVital('pulse'),
    },
    rate,
    crisis,
    dka,
    hyper,
    hypo: isHypoCase(c),
    milestones,
    before,
    readmit,
    open: !c.disp,
  };
}

// ---------- حاجات بتعتمد على الوقت الحالي (مش في الذاكرة المؤقتة) ----------
// IM من غير IV: المتابعة كل imEvery لحد 6 ساعات بعد آخر جرعة.
const IM_WINDOW = 6 * 60;

export function monitorMode(cd, now) {
  if (!cd || !cd.open) return null;
  if (cd.ivRunning) {
    // بداية الـ IV المتصل (تغيير المعدل ما بيصفّرش معاد القياس)
    let i = cd.segments.length - 1;
    while (i > 0 && cd.segments[i - 1].to === cd.segments[i].from) i--;
    return { mode: 'iv', every: cd.st.ivEvery, since: cd.segments[i].from };
  }
  const ims = cd.doses.filter((d) => d.route === 'im' && d.at <= now);
  const lastIm = ims[ims.length - 1];
  if (lastIm && diffMin(lastIm.at, now) <= IM_WINDOW) {
    // بداية الـ IM الحالي = أول IM بعد آخر وقف IV
    const lastSegEnd = cd.segments.length ? cd.segments[cd.segments.length - 1].to : null;
    const run = ims.filter((d) => !lastSegEnd || d.at >= lastSegEnd);
    return { mode: 'im', every: cd.st.imEvery, since: (run[0] || lastIm).at };
  }
  if (cd.hypo) return { mode: 'hypo', every: cd.st.hypoEvery, since: cd.c.arrival };
  return null;
}

// معاد قياس السكر الجاي.
export function nextGlucose(cd, now) {
  const m = monitorMode(cd, now);
  if (!m) return null;
  const last = [...cd.glucose].reverse().find((g) => g.at <= now) || null;
  const base = last && last.at > m.since ? last.at : m.since;
  const due = addMin(base, m.every);
  return { ...m, last, due, late: diffMin(due, now) };
}

// المحاليل الشغالة في وقت معين.
export const activeFluids = (cd, t) => cd.fluids.filter((f) => f.at <= t && t < f.end);
export const dextroseOn = (cd, t) => activeFluids(cd, t).some((f) => f.dex);

// الإنسولين شغال؟ IV جاري، أو IM/SC/IV bolus خلال آخر 4 ساعات.
export function insulinOn(cd, now) {
  if (cd.ivRunning) return true;
  return cd.doses.some((d) => d.at <= now && diffMin(d.at, now) <= 240);
}

// إجمالي الإنسولين والمحاليل لحد وقت معين (تقريبي من المعدلات).
export function totalsUntil(cd, now) {
  let ins = 0;
  for (const sgm of cd.segments) {
    const end = sgm.to && sgm.to < now ? sgm.to : now;
    const min = Math.max(0, diffMin(sgm.from, end));
    if (isNum(sgm.r.uh)) ins += (sgm.r.uh * min) / 60;
  }
  for (const d of cd.doses) if (d.at <= now) ins += d.dose;
  let fl = 0;
  for (const f of cd.fluids) {
    if (f.at > now) continue;
    const min = Math.max(0, diffMin(f.at, now < f.end ? now : f.end));
    fl += Math.min(f.e.vol, ((f.mlh || 0) * min) / 60);
  }
  return { insulin: ins, fluids: fl };
}

// حالة التحسن الحالية (للـ DKA).
export function resolutionNow(cd, params) {
  const v = cd.latest.vbg;
  if (!v) return null;
  // الكيتونات المعتبرة: آخر قراءة بعد آخر VBG بـ 4 ساعات أو قبله
  const k = cd.latest.ket;
  const kOk = k && Math.abs(diffMin(k.at, v.at)) <= 240 ? k : null;
  return dkaResolution({ ph: v.v.ph ?? null, hco3: v.d.hco3, bhb: kOk?.bhb ?? null, urine: kOk?.un ?? null }, params);
}
