// الاستقبال: قراءة ورقة الـ VBG (مسح النص)، الحسابات (HCO3، Na المصحح، الـ Osm، الـ AG)، التصنيف والتحسن،
// حسابات النقط والوحدات، بيانات الحالة (الخط الزمني، المتابعة، الأوقات المهمة، الدخول المتكرر)، التحقق، النصوص،
// الإحصائيات، وخاصية عشوائية لإعادة البناء. بيانات وهمية فقط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Book } from '../../app/src/core/book.js';
import { buildState } from '../../app/src/core/engine.js';
import { stableStringify } from '../../app/src/core/util.js';
import { ER_DX, ER_FACTORS, ER_FACTOR_GROUPS, ER_FLUIDS, ER_RULES, VBG_FIELDS, ER_SPECIALTIES, ER_DRUGS } from '../../app/src/config/catalog/er.js';
import { anionGap, classifyCrisis, correctedNa, dkaResolution, effOsm, hco3FromHH, parseSlipDate, parseVbgText, vbgDerived } from '../../app/src/core/er/vbg.js';
import { fluidRate, fromUh, ivRate, suggestDose, suggestIv } from '../../app/src/core/er/insulin.js';
import { activeFluids, caseData, monitorMode, nextGlucose, totalsUntil } from '../../app/src/core/er/case.js';
import { caseAlerts } from '../../app/src/core/er/alerts.js';
import { caseTextEn, dispEn, factorText, handoverText, iso, ticketView } from '../../app/src/core/er/text.js';
import { monthStats } from '../../app/src/core/er/stats.js';
import { dispSuggestions, findErPatients, lastPlace, openCases, openShift } from '../../app/src/core/er/data.js';
import { deleteShift, deletedShifts, restoreShift, shiftDeletePlan } from '../../app/src/core/er/ops.js';
import { erFactorGroups, erSettings } from '../../app/src/core/er/catalog.js';
import { addMin, diffMin, durAr, durEn } from '../../app/src/core/er/time.js';

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);
const strip = (s) => s.replace(/[⁦-⁩]/g, '');

// ---------- دفتر حالة DKA وهمية ----------
const D = '2026-12-01';
function erBook({ dx = ['dka'], weight = 60 } = {}) {
  const b = Book.seeded();
  b.upsert('er.patient', { id: 'ep1', name: 'مريض وهمي', sex: 'M', age: 24, ageAt: D });
  b.upsert('er.shift', { id: 'sh1', start: `${D}T08:00` });
  b.upsert('er.case', { id: 'c1', patientId: 'ep1', shiftId: 'sh1', arrival: `${D}T09:00`, dx, weight, age: 24 });
  return b;
}
const add = (b, kind, time, x, caseId = 'c1') => b.addEntry({ kind, caseId, date: D, time, ...x });

// ================= قراءة الورقة =================
test('VBG: نص «مسح النص» بشكل الورقة يتوزع على الخانات + التاريخ والساعة ونوع العينة', () => {
  const text = [
    'GEM Premier 3000',
    'Sample: Venous',
    '11/12/2026 14:05:31',
    'Measured (37.0 C)',
    'pH 7.21',
    'pCO2 28 mmHg',
    'pO2 41 mmHg',
    'Na+ 134 mmol/L',
    'K+ 4.9 mmol/L',
    'Ca++ 1.12 mmol/L',
    'Glu 455 mg/dL',
    'Lac 2.1 mmol/L',
    'Hct 45 %',
    'Calculated',
    'Ca++(7.4) 1.08 mmol/L',
    'HCO3- 11.0 mmol/L',
    'HCO3std 13.2 mmol/L',
    'TCO2 11.9 mmol/L',
    'BEecf -16.4 mmol/L',
    'BE(B) -15.1 mmol/L',
    'SO2c 70 %',
    'THbc 13.9 g/dL',
  ].join('\n');
  const r = parseVbgText(text, { today: '2026-12-11' });
  assert.equal(r.values.ph, 7.21);
  assert.equal(r.values.pco2, 28);
  assert.equal(r.values.po2, 41);
  assert.equal(r.values.na, 134);
  assert.equal(r.values.k, 4.9);
  assert.equal(r.values.ica, 1.12);
  assert.equal(r.values.ica74, 1.08);
  assert.equal(r.values.glu, 455);
  assert.equal(r.values.hco3, 11);
  assert.equal(r.values.hco3std, 13.2);
  assert.equal(r.values.beecf, -16.4);
  assert.equal(r.values.beb, -15.1);
  assert.equal(r.values.thb, 13.9);
  assert.equal(r.date, '2026-12-11', 'الأقرب للنهارده بين DD/MM و MM/DD');
  assert.equal(r.time, '14:05');
  assert.equal(r.sample, 'venous');
  assert.deepEqual(r.suspect, {});
});

test('VBG: أخطاء القراءة الشائعة (O بدل 0، HC03، سالب منفصل، Glu بالـ mmol) والقيم الغريبة تتعلّم', () => {
  const r = parseVbgText('pH 7.O8\nHC03- 6.2\nBE ecf - 22.1\nGlu 33.5 mmol/L\nK+ 9.8\n12/13/2026 18:20', { today: '2026-12-14' });
  assert.equal(r.values.ph, 7.08);
  assert.equal(r.values.hco3, 6.2);
  assert.equal(r.values.beecf, -22.1);
  near(r.values.glu, 604, 1);
  assert.ok(r.suspect.k, 'K 9.8 تتعلّم للمراجعة');
  assert.equal(r.date, '2026-12-13');
  assert.equal(r.time, '18:20');
  // قيمة مستحيلة تتشال مع ملاحظة
  const bad = parseVbgText('pH 9.9\nNa+ 140');
  assert.equal(bad.values.ph, undefined);
  assert.equal(bad.values.na, 140);
  assert.ok(bad.notes.length >= 1);
});

test('VBG: الأعمدة (الأسماء لوحدها والأرقام لوحدها) تتجمع بالترتيب وتتعلّم كلها للمراجعة', () => {
  const r = parseVbgText('pH\npCO2\nNa+\nK+\n7.30\n30\n136\n4.1');
  assert.equal(r.mode, 'columns');
  assert.equal(r.values.ph, 7.3);
  assert.equal(r.values.k, 4.1);
  assert.ok(Object.keys(r.suspect).length >= 4);
});

test('VBG: تاريخ الورقة DD/MM أو MM/DD أو بالحروف', () => {
  assert.equal(parseSlipDate('13/12/2026', '2026-12-14'), '2026-12-13');
  assert.equal(parseSlipDate('12/13/2026', '2026-12-14'), '2026-12-13');
  assert.equal(parseSlipDate('13 Dec 2026', '2026-12-14'), '2026-12-13');
});

test('الحسابات: HCO3 من Henderson–Hasselbalch، Na المصحح (Katz)، الـ Osm الفعالة، الـ AG', () => {
  near(hco3FromHH(7.4, 40), 24.5, 0.3);
  near(correctedNa(130, 600), 138, 0.01);
  near(effOsm(140, 900), 330, 0.01);
  assert.equal(anionGap(135, 100, 10), 25);
  const d = vbgDerived({ ph: 7.1, pco2: 20, na: 130, glu: 600 });
  assert.ok(d.hco3Calc, 'HCO3 محسوب لما مش متقاس');
  near(d.hco3, 6.1, 0.3);
  assert.equal(d.ag, null, 'الـ AG محتاج Cl');
  near(d.naCorr, 138, 0.01);
});

test('التصنيف: DKA (الشدة)، HHS، Euglycemic DKA، ونقص البيانات', () => {
  const sev = classifyCrisis({ glu: 520, ph: 6.95, hco3: 4, bhb: 6.5, knownDm: true });
  assert.equal(sev.dka, true);
  assert.equal(sev.severity, 'severe');
  const mod = classifyCrisis({ glu: 400, ph: 7.2, hco3: 12, bhb: 4, knownDm: true });
  assert.equal(mod.severity, 'moderate');
  const mild = classifyCrisis({ glu: 300, ph: 7.28, hco3: 16, bhb: 3.5, knownDm: true });
  assert.equal(mild.severity, 'mild');
  const hhs = classifyCrisis({ glu: 900, ph: 7.38, hco3: 22, bhb: 0.5, osm: 330, knownDm: true });
  assert.equal(hhs.hhs, true);
  assert.notEqual(hhs.dka, true);
  const eu = classifyCrisis({ glu: 180, ph: 7.2, hco3: 12, bhb: 4, knownDm: true });
  assert.equal(eu.dka, true);
  assert.equal(eu.euglycemic, true);
  const miss = classifyCrisis({ glu: 400 });
  assert.ok(miss.missing.length > 0);
});

test('التحسن: pH ≥ 7.3 أو HCO3 ≥ 18 + BHB < 0.6', () => {
  const p = { ph: 7.3, hco3: 18, bhb: 0.6 };
  assert.equal(dkaResolution({ ph: 7.32, hco3: 17, bhb: 0.4 }, p).resolved, true);
  const part = dkaResolution({ ph: 7.32, hco3: 17, bhb: null }, p);
  assert.equal(part.resolved, false);
  assert.equal(part.partial, true);
  assert.equal(dkaResolution({ ph: 7.2, hco3: 12, bhb: 0.3 }, p).resolved, false);
});

// ================= النقط والوحدات =================
test('محلول الإنسولين بالنقط: نقطة/د ↔ ml/h ↔ U/h (بنقط الجهاز)، والقزازة في كام ساعة', () => {
  const r = ivRate({ units: 50, vol: 500, mode: 'drops', drops: 20, df: 20 }, { weight: 60 });
  assert.equal(r.mlh, 60);
  assert.equal(r.uh, 6);
  near(r.ukgh, 0.1, 0.001);
  near(r.hours, 500 / 60, 0.01);
  const r15 = ivRate({ units: 50, vol: 500, mode: 'drops', drops: 20, df: 15 });
  assert.equal(r15.mlh, 80);
  assert.equal(r15.uh, 8);
  const rm = ivRate({ units: 50, vol: 500, mode: 'mlh', mlh: 50 }, { df: 20 });
  assert.equal(rm.uh, 5);
  near(rm.dpm, 16.7, 0.1);
  const rb = ivRate({ units: 50, vol: 500, mode: 'bottle', hours: 10 }, { df: 20 });
  assert.equal(rb.mlh, 50);
  assert.equal(rb.uh, 5);
  const back = fromUh(6, { units: 50, vol: 500, df: 20 });
  assert.equal(back.mlh, 60);
  assert.equal(back.dpm, 20);
  const sug = suggestIv({ weight: 60, units: 50, vol: 500, df: 20, perKg: [0.1] });
  assert.equal(sug[0].uh, 6);
  assert.equal(sug[0].dpm, 20);
  assert.deepEqual(suggestDose(70, [0.1, 0.2]).map((x) => x.dose), [7, 14]);
  assert.deepEqual(suggestDose(null, [0.1]), [], 'من غير وزن مفيش اقتراح');
  const f = fluidRate({ vol: 500, hours: 2 }, 20);
  assert.equal(f.mlh, 250);
  near(f.dpm, 83.3, 0.1);
});

test('الوقت: الفرق بالدقايق عبر نص الليل، والمدد بالعربي والإنجليزي', () => {
  assert.equal(diffMin('2026-12-01T23:30', '2026-12-02T01:15'), 105);
  assert.equal(addMin('2026-12-31T23:50', 20), '2027-01-01T00:10');
  assert.equal(durAr(105), '1 س 45 د');
  assert.equal(durEn(105), '1h 45m');
});

// ================= بيانات الحالة =================
function dkaCourse() {
  const b = erBook();
  add(b, 'er.vbg', '09:10', { v: { ph: 7.08, pco2: 22, na: 133, k: 4.5, glu: 520, hco3: 6.5, cl: 100 } });
  add(b, 'er.ketones', '09:15', { bhb: 5.2 });
  add(b, 'er.fluid', '09:20', { fluid: 'ns', vol: 1000, hours: 1 });
  add(b, 'er.insulin', '09:30', { route: 'iv', units: 50, vol: 500, mode: 'drops', drops: 20, df: 20 });
  add(b, 'er.glucose', '10:30', { v: 400 });
  add(b, 'er.glucose', '11:30', { v: 330 });
  add(b, 'er.insulin', '12:00', { route: 'iv', units: 50, vol: 500, mode: 'drops', drops: 15, df: 20 });
  add(b, 'er.vbg', '14:00', { v: { ph: 7.24, pco2: 28, hco3: 13, k: 4.1, glu: 240 } });
  add(b, 'er.fluid', '14:05', { fluid: 'd5', vol: 500, hours: 4 });
  add(b, 'er.vbg', '18:00', { v: { ph: 7.33, hco3: 19, k: 4.0, glu: 190 } });
  add(b, 'er.ketones', '18:30', { bhb: 0.4 });
  add(b, 'er.insulin', '19:00', { route: 'sc', dose: 14, type: 'basal' });
  add(b, 'er.insulin', '21:00', { route: 'stop', reason: 'overlap done' });
  return b;
}

test('الحالة: خط الإنسولين، المعدل، المحاليل الشغالة، الإجماليات، المتابعة، والأوقات المهمة المقترحة', () => {
  const b = dkaCourse();
  const cd = caseData(b.state, 'c1');
  assert.equal(cd.segments.length, 2);
  assert.equal(cd.segments[0].r.uh, 6);
  assert.equal(cd.segments[0].to, `${D}T12:00`);
  assert.equal(cd.segments[1].r.uh, 4.5);
  assert.equal(cd.segments[1].to, `${D}T21:00`, 'الوقف بيقفل آخر IV');
  assert.equal(cd.ivRunning, null);
  assert.equal(cd.crisis.dka, true);
  assert.equal(cd.crisis.severity, 'severe');
  near(cd.latest.hco3.v, 19);
  // إجماليات لحد 12:00: 6 U/h × 2.5 س = 15 U؛ المحلول 1000 ml خلص
  const tot = totalsUntil(cd, `${D}T12:00`);
  near(tot.insulin, 15, 0.01);
  near(tot.fluids, 1000, 0.01);
  assert.equal(activeFluids(cd, `${D}T15:00`).length, 1);
  assert.equal(activeFluids(cd, `${D}T15:00`)[0].dex, true);
  // متابعة IV: آخر سكر 11:30 → الجاي 12:30
  const ng = nextGlucose(caseData(stateUntil(b, '12:40'), 'c1'), `${D}T12:40`);
  assert.equal(ng.mode, 'iv');
  assert.equal(ng.due, `${D}T12:30`);
  assert.equal(ng.late, 10);
  const ms = Object.fromEntries(cd.milestones.map((m) => [m.id, m]));
  assert.equal(ms.insulin.suggested, `${D}T09:30`);
  assert.equal(ms.acid.suggested, `${D}T18:00`);
  assert.equal(ms.ketones.suggested, `${D}T18:30`);
  assert.equal(ms.oral.suggested, `${D}T19:00`);
  assert.equal(ms.acid.fromArrival, 540);
  assert.equal(ms.left.at, null);
});
// الحالة زي ما كانت لحد ساعة معينة (للمتابعة في وقت سابق).
function stateUntil(b, hhmm) {
  const evs = b.events.filter((e) => e.type !== 'entry.add' || `${e.data.entry.date}T${e.data.entry.time}` <= `${D}T${hhmm}`);
  return buildState(JSON.parse(JSON.stringify(evs)));
}

test('المتابعة: IM كل ساعتين، والهبوط كل ساعة من الوصول', () => {
  const b = erBook();
  add(b, 'er.insulin', '10:00', { route: 'im', dose: 10 });
  add(b, 'er.glucose', '10:00', { v: 380 });
  const cd = caseData(b.state, 'c1');
  const m = monitorMode(cd, `${D}T11:00`);
  assert.equal(m.mode, 'im');
  assert.equal(nextGlucose(cd, `${D}T11:00`).due, `${D}T12:00`);
  assert.equal(monitorMode(cd, `${D}T17:00`), null, 'بعد 6 ساعات من آخر IM');
  const h = erBook({ dx: ['hypo'] });
  const ch = caseData(h.state, 'c1');
  assert.equal(nextGlucose(ch, `${D}T09:30`).due, `${D}T10:00`);
});

test('الدخول المتكرر: نفس المريض خلال أسبوعين', () => {
  const b = erBook();
  b.upsert('er.case', { id: 'c2', patientId: 'ep1', shiftId: 'sh1', arrival: '2026-12-10T22:00', dx: ['hypo'] });
  b.upsert('er.case', { id: 'c3', patientId: 'ep1', shiftId: 'sh1', arrival: '2026-12-30T22:00', dx: ['dka'] });
  assert.equal(caseData(b.state, 'c2').readmit.id, 'c1');
  assert.equal(caseData(b.state, 'c3').readmit, null, 'أكتر من 14 يوم');
  assert.equal(caseData(b.state, 'c3').before.length, 2);
  assert.equal(findErPatients(b.state, 'مريض')[0].id, 'ep1');
  assert.equal(findErPatients(b.state, 'وهمى')[0].id, 'ep1', 'ي/ى');
});

// ================= التحقق =================
test('التحقق: شيفت واحد مفتوح، تشخيص معروف، تفاصيل الأسباب المطلوبة، والمعدلات المعقولة', () => {
  const b = erBook();
  assert.throws(() => b.upsert('er.shift', { start: `${D}T09:00` }), /شيفت مفتوح/);
  assert.throws(() => b.upsert('er.case', { patientId: 'ep1', arrival: `${D}T10:00`, dx: ['xx'] }), /التشخيص/);
  assert.throws(() => b.upsert('er.case', { id: 'c1', factors: [{ id: 'abscess', d: {} }] }), /المكان ناقص/);
  b.upsert('er.case', { id: 'c1', factors: [{ id: 'abscess', d: { site: 'gluteal' } }, { id: 'missed', d: { type: 'bolus', meals: ['l'], dur: { n: 2, u: 'd' } } }] });
  assert.throws(() => b.upsert('er.case', { id: 'c1', factors: [{ id: 'missed', d: { type: 'xx' } }] }), /غير صالح/);
  assert.throws(() => add(b, 'er.insulin', '10:00', { route: 'iv', units: 50, vol: 500, mode: 'drops', drops: 20 }), /نقط الجهاز/);
  assert.throws(() => add(b, 'er.insulin', '10:00', { route: 'iv', units: 500, vol: 50, mode: 'mlh', mlh: 50 }), /راجع الأرقام/);
  assert.throws(() => add(b, 'er.vbg', '10:00', { v: { ph: 9 } }), /خارج المعقول/);
  assert.throws(() => add(b, 'er.glucose', '25:00', { v: 100 }), /الساعة/);
  assert.throws(() => b.upsert('er.case', { id: 'c1', disp: { type: 'ward', at: `${D}T08:00` } }), /قبل الوصول/);
  b.upsert('er.case', { id: 'c1', archived: true });
  assert.throws(() => add(b, 'er.glucose', '10:00', { v: 100 }), /الحالة غير موجودة/);
});

// ================= النصوص =================
test('التذكرة: الأقسام المكتوبة بس، والنص الإنجليزي من غير اسم إلا لو اتطلب، والتسليم', () => {
  const b = dkaCourse();
  b.upsert('er.case', { id: 'c1', factors: [{ id: 'missed', d: { type: 'both', meals: ['b', 'd'] } }, { id: 'abscess', d: { site: 'إبط' } }], dm: { status: 'known', type: 'T1', tx: ['insulin'] } });
  b.upsert('er.consult', { caseId: 'c1', spec: 'surgery', reason: 'abscess', notifiedAt: `${D}T10:00`, notifiedTo: 'نائب الجراحة', written: true });
  const tv = ticketView(b.state, 'c1');
  const secs = tv.map((x) => x.id);
  assert.ok(secs.includes('fluids') && secs.includes('once') && secs.includes('consults'));
  assert.ok(!secs.includes('exam'), 'الكشف مش مكتوب ← مش ظاهر');
  const t = caseTextEn(b.state, 'c1', { now: `${D}T22:00` });
  assert.doesNotMatch(t, /مريض وهمي/);
  assert.match(t, /Missed insulin doses \(Basal \+ Bolus; Breakfast, Dinner\)/);
  assert.match(strip(t), /Abscess \(إبط\)/);
  assert.match(t, /⁨إبط⁩/, 'النص العربي معزول');
  assert.match(t, /Regular insulin IV infusion 50 U in 500 ml at 20 drops\/min \(60 ml\/h = 6 U\/h = 0\.1 U\/kg\/h\)/);
  assert.match(t, /Basal \(glargine\/detemir\/degludec\) insulin 14 U SC/);
  assert.match(strip(caseTextEn(b.state, 'c1', { now: `${D}T22:00`, withName: true })), /مريض وهمي, 24 y, M/);
  const ho = strip(handoverText(b.state, { shift: openShift(b.state), now: `${D}T22:00` }));
  assert.match(ho, /ER handover/);
  assert.match(ho, /مريض وهمي/);
  assert.match(ho, /Awaiting: General surgery/);
  assert.equal(factorText(b.state, { id: 'stopped', d: { dur: { n: 3, u: 'd' } } }), 'Stopped insulin (~3 days)');
  assert.equal(iso('abc'), 'abc');
  assert.equal(iso('اسم'), '⁨اسم⁩');
});

// ================= الإحصائيات =================
test('الإحصائيات الشهرية: التشخيص، الأسباب، المصير، الأوقات من الوصول', () => {
  const b = dkaCourse();
  b.upsert('er.case', { id: 'c1', factors: [{ id: 'uti' }], ms: { acid: `${D}T17:00` }, disp: { type: 'ward', at: `${D}T22:00` } });
  b.upsert('er.patient', { id: 'ep2', name: 'مريضة وهمية', sex: 'F', age: 70, ageAt: D });
  b.upsert('er.case', { id: 'c2', patientId: 'ep2', shiftId: 'sh1', arrival: `${D}T10:00`, dx: ['hypo'], factors: [{ id: 'h-nofood' }, { id: 'uti' }] });
  const st = monthStats(b.state, '2026-12');
  assert.equal(st.total, 2);
  assert.equal(st.open, 1);
  assert.deepEqual(st.byDx.map((x) => [x.id, x.n]), [['dka', 1], ['hypo', 1]]);
  assert.equal(st.factors[0].id, 'uti');
  assert.equal(st.factors[0].n, 2);
  assert.deepEqual(st.disp.map((x) => [x.id, x.n]), [['ward', 1]]);
  const acid = st.times.find((x) => x.id === 'acid');
  assert.equal(acid.n, 1);
  assert.equal(acid.mean, 480, 'المؤكد (17:00) مقدَّم على المقترح (18:00)');
  assert.equal(st.times.find((x) => x.id === 'left').mean, 780);
  assert.equal(st.routes.iv, 1);
  assert.equal(openCases(b.state).length, 1);
});

// ================= سلامة القوائم =================
test('قوائم الاستقبال سليمة: معرّفات فريدة، مجموعات معروفة، تفاصيل صالحة، كل قاعدة ليها مرجع واسم إنجليزي', () => {
  const uniq = (list, key = 'id') => assert.equal(new Set(list.map((x) => x[key])).size, list.length);
  for (const l of [ER_DX, ER_FACTORS, ER_FACTOR_GROUPS, ER_FLUIDS, ER_RULES, ER_SPECIALTIES, ER_DRUGS]) uniq(l);
  uniq(VBG_FIELDS, 'k');
  const G = new Set(ER_FACTOR_GROUPS.map((g) => g.id));
  for (const f of ER_FACTORS) {
    assert.ok(G.has(f.g), `${f.id}: مجموعة`);
    assert.ok(f.ar && f.en, `${f.id}: اسم`);
    for (const d of f.d || []) {
      assert.ok(['chips', 'num', 'text', 'time', 'dur'].includes(d.t), `${f.id}.${d.k}`);
      if (d.t === 'chips') assert.ok(d.opts.length >= 2, `${f.id}.${d.k}: اختيارات`);
      for (const k of Object.keys(d.when || {})) assert.ok(f.d.some((x) => x.k === k), `${f.id}: when ${k}`);
    }
  }
  for (const r of ER_RULES) {
    assert.ok(r.ref && r.en && r.title, `${r.id}: مرجع/اسم`);
    assert.ok(['bad', 'warn', 'info', 'ok'].includes(r.level), r.id);
  }
  for (const f of VBG_FIELDS) assert.ok(f.lo < f.hi && (!f.ref || (f.ref[0] >= f.lo && f.ref[1] <= f.hi)), f.k);
  // كل مجموعة أسباب ليها بنود ظاهرة
  assert.equal(erFactorGroups(Book.seeded().state).length, ER_FACTOR_GROUPS.length);
  assert.equal(erSettings(Book.seeded().state).df, 20);
});

// ================= خاصية عشوائية =================
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const snap = (st) => stableStringify({ e: [...st.entities].map(([k, m]) => [k, [...m.values()].map(({ createdAt, updatedAt, ...x }) => x)]), n: st.entries.map((e) => ({ ...e, ts: undefined })) });

for (const seed of [3, 11, 2026]) {
  test(`الاستقبال عشوائي (seed ${seed}): إعادة البناء متطابقة، والحسابات والنصوص ما بتنهارش`, () => {
    const r = rng(seed);
    const b = Book.seeded();
    const hm = () => `${String(Math.floor(r() * 24)).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}`;
    const cases = [];
    b.upsert('er.shift', { id: 's', start: `${D}T00:00` });
    for (let i = 0; i < 4; i++) {
      const p = b.upsert('er.patient', { name: `م${i}`, sex: pick(r, ['M', 'F']), age: 20 + i * 10, ageAt: D });
      cases.push(b.upsert('er.case', { patientId: p.id, shiftId: 's', arrival: `${D}T0${i}:00`, dx: [pick(r, ER_DX).id], weight: pick(r, [null, 55, 80]) }).id);
    }
    let ok = 0;
    for (let i = 0; i < 150; i++) {
      const caseId = pick(r, cases);
      const act = Math.floor(r() * 9);
      try {
        if (act === 0) add(b, 'er.glucose', hm(), pick(r, [{ v: 40 + Math.floor(r() * 600) }, { hi: true }, { lo: true }]), caseId);
        else if (act === 1) add(b, 'er.vbg', hm(), { v: { ph: 6.9 + Math.round(r() * 55) / 100, pco2: 15 + Math.floor(r() * 30), k: 2.5 + Math.round(r() * 40) / 10, na: 125 + Math.floor(r() * 25), glu: 60 + Math.floor(r() * 700) } }, caseId);
        else if (act === 2) add(b, 'er.insulin', hm(), pick(r, [{ route: 'iv', units: 50, vol: 500, mode: 'drops', drops: 5 + Math.floor(r() * 40), df: pick(r, [15, 20, 60]) }, { route: 'iv', units: 50, vol: 500, mode: 'mlh', mlh: 20 + Math.floor(r() * 80) }, { route: 'im', dose: 5 + Math.floor(r() * 15) }, { route: 'sc', dose: 10, type: 'basal' }, { route: 'stop' }]), caseId);
        else if (act === 3) add(b, 'er.fluid', hm(), { fluid: pick(r, ER_FLUIDS).id, vol: pick(r, [500, 1000]), hours: pick(r, [0.5, 1, 2, 4]) }, caseId);
        else if (act === 4) add(b, 'er.ketones', hm(), pick(r, [{ bhb: Math.round(r() * 70) / 10 }, { urine: pick(r, ['neg', 'trace', '1', '3']) }]), caseId);
        else if (act === 5) b.upsert('er.consult', { caseId, spec: pick(r, ER_SPECIALTIES).id, notifiedAt: `${D}T${hm()}` });
        else if (act === 6) {
          const e = pick(r, b.state.entries.filter((x) => !x.voided && x.caseId));
          if (e) b.voidEntry(e.id, 'خطأ');
        } else if (act === 7) b.upsert('er.case', { id: caseId, factors: [{ id: pick(r, ['uti', 'stress', 'unknown', 'h-nofood']) }] });
        else add(b, 'er.vitals', hm(), { v: { pulse: 50 + Math.floor(r() * 90), sbp: 70 + Math.floor(r() * 100) } }, caseId);
        ok++;
      } catch (e) {
        if (e.name !== 'ValidationError') throw e;
      }
    }
    assert.ok(ok > 100, `عمليات ناجحة قليلة: ${ok}`);
    assert.equal(snap(buildState(JSON.parse(JSON.stringify(b.events)))), snap(b.state));
    for (const id of cases) {
      const cd = caseData(b.state, id);
      for (const sg of cd.segments) assert.ok(sg.r.uh === null || sg.r.uh <= 100);
      const tot = totalsUntil(cd, `${D}T23:59`);
      assert.ok(Number.isFinite(tot.insulin) && tot.insulin >= 0 && Number.isFinite(tot.fluids) && tot.fluids >= 0);
      for (const a of caseAlerts(b.state, id, `${D}T23:59`)) assert.ok(a.title && a.msg && a.ref);
      ticketView(b.state, id);
      caseTextEn(b.state, id, { now: `${D}T23:59` });
    }
    handoverText(b.state, { shift: openShift(b.state), now: `${D}T23:59` });
    monthStats(b.state, '2026-12');
  });
}

// ================= المصير بالتفاصيل + مسح الشيفت =================
test('المصير: الجهة والمكان والتنسيق والكود (تحقق + نص + اقتراحات من اللي فات)', () => {
  const b = erBook();
  assert.throws(() => b.upsert('er.case', { id: 'c1', disp: { type: 'transfer', at: `${D}T12:00`, coord: 'yes' } }), /التنسيق/);
  assert.throws(() => b.upsert('er.case', { id: 'c1', disp: { type: 'transfer', at: `${D}T12:00`, code: 'x'.repeat(61) } }), /كود التنسيق/);
  b.upsert('er.case', { id: 'c1', disp: { type: 'ward', at: `${D}T12:00`, to: 'باطنة 3', place: 'الدور الرابع' } });
  b.upsert('er.patient', { id: 'ep2', name: 'مريض وهمي تاني', sex: 'F', age: 40, ageAt: D });
  b.upsert('er.case', { id: 'c2', patientId: 'ep2', shiftId: 'sh1', arrival: `${D}T10:00`, dx: ['dka'], disp: { type: 'transfer', at: `${D}T13:00`, to: 'Hospital X', coord: true, code: 'A-12' } });
  const c1 = b.state.entities.get('er.case').get('c1');
  const c2 = b.state.entities.get('er.case').get('c2');
  assert.equal(strip(dispEn(c1.disp)), 'Admitted (ward) — باطنة 3, الدور الرابع');
  assert.equal(dispEn(c2.disp), 'Transferred via coordination — Hospital X (coordination code A-12)');
  assert.match(strip(caseTextEn(b.state, 'c1', { now: `${D}T12:30` })), /Disposition: Admitted \(ward\) — باطنة 3, الدور الرابع at 12:00/);
  assert.deepEqual(dispSuggestions(b.state, 'ward', 'to'), ['باطنة 3']);
  assert.equal(lastPlace(b.state, 'ward', 'باطنة 3'), 'الدور الرابع');
  assert.deepEqual(dispSuggestions(b.state, 'icu', 'to'), []);
});

test('مسح الشيفت: حالاته ومرضاه (اللي ملهمش غيره) يختفوا من القوايم والإحصائيات، والاسترجاع يرجّع كل حاجة', () => {
  const b = erBook();
  b.upsert('er.case', { id: 'c1', disp: { type: 'discharge', at: `${D}T12:00` } });
  b.upsert('er.shift', { id: 'sh1', end: `${D}T20:00` });
  // شيفت تجربة: حالة لنفس المريض الحقيقي + مريض وهمي
  b.upsert('er.shift', { id: 'sh2', start: `${D}T20:00` });
  b.upsert('er.patient', { id: 'ep9', name: 'تجربة وهمية', sex: 'F', age: 30, ageAt: D });
  b.upsert('er.case', { id: 'c8', patientId: 'ep1', shiftId: 'sh2', arrival: `${D}T21:00`, dx: ['hypo'] });
  b.upsert('er.case', { id: 'c9', patientId: 'ep9', shiftId: 'sh2', arrival: `${D}T21:30`, dx: ['dka'] });
  const ym = D.slice(0, 7);
  assert.equal(monthStats(b.state, ym).total, 3);
  assert.deepEqual(shiftDeletePlan(b.state, 'sh2'), { cases: ['c8', 'c9'], patients: ['ep9'], open: 2 });

  deleteShift(b, 'sh2');
  const st = monthStats(b.state, ym);
  assert.equal(st.total, 1);
  assert.equal(st.shifts, 1);
  assert.equal(openShift(b.state), null, 'الشيفت الشغال اتمسح');
  assert.deepEqual(openCases(b.state), []);
  assert.equal(findErPatients(b.state, 'تجربة').length, 0, 'المريض الوهمي اختفى');
  assert.equal(findErPatients(b.state, 'مريض وهمي').length, 1, 'المريض اللي ليه دخلة تانية فاضل');
  assert.equal(caseData(b.state, 'c1').before.length, 0);
  assert.deepEqual(deletedShifts(b.state).map((x) => [x.sh.id, x.cases]), [['sh2', 2]]);
  assert.throws(() => deleteShift(b, 'sh2'), /غير موجود/);

  // استرجاع شيفت كان شغال وفيه شيفت تاني شغال ← مرفوض
  b.upsert('er.shift', { id: 'sh3', start: `${D}T23:00` });
  assert.throws(() => restoreShift(b, 'sh2'), /شيفت شغال/);
  b.upsert('er.shift', { id: 'sh3', end: `${D}T23:30` });
  restoreShift(b, 'sh2');
  assert.equal(monthStats(b.state, ym).total, 3);
  assert.equal(openShift(b.state)?.id, 'sh2');
  assert.equal(openCases(b.state).length, 2);
  assert.equal(findErPatients(b.state, 'تجربة').length, 1);
  assert.deepEqual(deletedShifts(b.state), []);
  // إعادة البناء من السجل = نفس النتيجة
  const again = buildState(JSON.parse(JSON.stringify(b.events)));
  assert.equal(stableStringify(monthStats(again, ym)), stableStringify(monthStats(b.state, ym)));
});
