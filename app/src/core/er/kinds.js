// أنواع كيانات وقيود الاستقبال: التحقق (رسائل عربية) والوصف المختصر. تُدمج في ENTITY_KINDS/ENTRY_KINDS (core/kinds.js).
// مريض الاستقبال قائمة منفصلة تماماً عن مرضى العيادة (er.patient: الاسم والسن والنوع بس).
// قيود الحالة كلها بـ caseId + date + time (الساعة HH:MM) ولا تُعدَّل: التعديل = إلغاء + قيد جديد.
import {
  CONSULT_KINDS,
  CONSULT_PRIO,
  DUR_UNITS,
  ER_COMORB,
  ER_DISPOSITIONS,
  ER_DM_STATUS,
  ER_DM_TX,
  ER_DM_TYPES,
  ER_DX,
  ER_FACTOR_GROUPS,
  ER_FLAGS,
  ER_MILESTONES,
  EXAM_SYSTEMS,
  INSULIN_ROUTES,
  PAST_ITEMS,
  SC_TYPES,
  TRIAGE_CATS,
  URINE_KETONES,
  VBG_FIELDS,
  VITALS,
} from '../../config/catalog/er.js';
import { entities, entity } from '../state.js';
import { check, isDate, nonEmpty } from '../util.js';
import { erFactor, erFluid, erSpecialty } from './catalog.js';
import { ivRate, r1 } from './insulin.js';
import { diffMin, isLocalDT, isTime } from './time.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const given = (x) => x !== undefined && x !== null;
const optNum = (x, lo, hi, label) => {
  if (!given(x)) return;
  check(isNum(x) && x >= lo && x <= hi, `${label}: القيمة خارج المعقول (${lo}–${hi})`);
};
const optText = (x, max, label) => {
  if (!given(x)) return;
  check(typeof x === 'string' && x.length <= max, `${label} طويل جداً`);
};
const optBool = (x, label) => {
  if (!given(x)) return;
  check(typeof x === 'boolean', `${label}: قيمة غير صالحة`);
};
const optDT = (x, label) => {
  if (!given(x) || x === '') return;
  check(isLocalDT(x), `${label}: الوقت غير صالح`);
};
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const ids = (list, key = 'id') => new Set(list.map((x) => x[key]));
const DX = ids(ER_DX);
const COMORB = ids(ER_COMORB);
const PAST = ids(PAST_ITEMS);
const EXAM = ids(EXAM_SYSTEMS);
const FLAGS = ids(ER_FLAGS);
const DISP = ids(ER_DISPOSITIONS);
const MS = new Set(ER_MILESTONES.map((m) => m.id).filter((m) => m !== 'left'));
const VBG = new Map(VBG_FIELDS.map((f) => [f.k, f]));
const VIT = new Map(VITALS.map((v) => [v.k, v]));

export function checkErVitals(v, { need = false } = {}) {
  if (!given(v)) {
    check(!need, 'أدخل قيمة واحدة على الأقل');
    return;
  }
  check(isObj(v), 'العلامات الحيوية غير صالحة');
  let n = 0;
  for (const [k, x] of Object.entries(v)) {
    const f = VIT.get(k);
    check(f, `علامة غير معروفة: ${k}`);
    if (!given(x)) continue;
    check(isNum(x) && x >= f.lo && x <= f.hi, `${f.en}: القيمة خارج المعقول (${f.lo}–${f.hi})`);
    n++;
  }
  check(!need || n > 0, 'أدخل قيمة واحدة على الأقل');
}

// تفاصيل سبب: حسب مواصفة البند (d) + ملاحظة حرة لأي بند.
function shownDetail(f, d) {
  if (!f.when) return true;
  return Object.entries(f.when).every(([k, vals]) => {
    const x = d?.[k];
    return Array.isArray(x) ? x.some((y) => vals.includes(y)) : vals.includes(x);
  });
}
export function checkFactorDetails(spec, d) {
  const name = spec.ar || spec.id;
  if (given(d)) check(isObj(d), `${name}: تفاصيل غير صالحة`);
  const known = new Set((spec.d || []).map((f) => f.k));
  for (const k of Object.keys(d || {})) check(known.has(k) || k === 'note', `${name}: تفصيلة غير معروفة`);
  optText(d?.note, 200, `${name}: الملاحظة`);
  for (const f of spec.d || []) {
    const v = d?.[f.k];
    const blank = !given(v) || v === '' || (Array.isArray(v) && !v.length);
    if (blank) {
      check(!(f.req && shownDetail(f, d)), `${name}: ${f.l} ناقص`);
      continue;
    }
    const msg = `${name}: ${f.l} غير صالح`;
    if (f.t === 'chips') {
      const opts = new Set(f.opts.map((o) => o.v));
      check(f.multi ? Array.isArray(v) && v.length <= opts.size && v.every((x) => opts.has(x)) : opts.has(v), msg);
    } else if (f.t === 'num') check(isNum(v) && v >= 0 && v <= 100000, msg);
    else if (f.t === 'text') check(typeof v === 'string' && v.length <= 200, msg);
    else if (f.t === 'time') check(isTime(v), msg);
    else if (f.t === 'dur') check(isObj(v) && isNum(v.n) && v.n > 0 && v.n <= 1000 && Object.keys(DUR_UNITS).includes(v.u), msg);
  }
}

function checkCase(s, x) {
  const p = entity(s, 'er.patient', x.patientId);
  check(p, 'المريض غير موجود');
  if (x.shiftId) check(entity(s, 'er.shift', x.shiftId), 'الشيفت غير موجود');
  check(isLocalDT(x.arrival), 'وقت الوصول غير صالح');
  check(Array.isArray(x.dx) && x.dx.length >= 1 && x.dx.length <= 8 && x.dx.every((d) => DX.has(d)), 'اختار التشخيص');
  check(new Set(x.dx).size === x.dx.length, 'تشخيص مكرر');
  optText(x.dxNote, 200, 'التشخيص');
  if (given(x.comorb)) check(Array.isArray(x.comorb) && x.comorb.every((c) => COMORB.has(c)), 'حالة مصاحبة غير معروفة');
  optText(x.comorbNote, 300, 'الحالات المصاحبة');
  optNum(x.age, 0, 120, 'السن');
  optNum(x.weight, 2, 300, 'الوزن');
  if (given(x.df)) check(Number.isInteger(x.df) && x.df >= 10 && x.df <= 100, 'نقط الجهاز في الـ ml (10–100)');
  if (given(x.triage)) {
    check(isObj(x.triage), 'الـ Triage غير صالح');
    if (given(x.triage.time) && x.triage.time !== '') check(isTime(x.triage.time), 'وقت الـ Triage غير صالح');
    if (given(x.triage.cat)) check(TRIAGE_CATS.includes(x.triage.cat), 'درجة الـ Triage غير صالحة');
  }
  checkErVitals(x.vitals);
  optText(x.complaint, 1000, 'الشكوى');
  optText(x.hpi, 4000, 'القصة');
  optText(x.habits, 500, 'العادات');
  optText(x.family, 500, 'التاريخ العائلي');
  optText(x.provisional, 300, 'التشخيص المبدئي');
  for (const [obj, known, label, max] of [
    [x.past, PAST, 'التاريخ المرضي', 300],
    [x.exam, EXAM, 'الكشف', 1000],
  ]) {
    if (!given(obj)) continue;
    check(isObj(obj), `${label} غير صالح`);
    for (const [k, v] of Object.entries(obj)) {
      check(known.has(k), `${label}: بند غير معروف`);
      if (given(v)) check(typeof v === 'string' && v.length <= max, `${label} طويل جداً`);
    }
  }
  if (given(x.dm)) {
    check(isObj(x.dm) && ER_DM_STATUS.some((d) => d.v === x.dm.status), 'اختار حالة السكر');
    if (given(x.dm.type)) check(ER_DM_TYPES.some((d) => d.v === x.dm.type), 'نوع السكر غير صالح');
    optNum(x.dm.years, 0, 90, 'مدة السكر');
    if (given(x.dm.tx)) check(Array.isArray(x.dm.tx) && x.dm.tx.every((t) => ER_DM_TX.some((d) => d.v === t)), 'علاج السكر غير صالح');
    optText(x.dm.regimen, 300, 'العلاج والجرعات');
  }
  if (given(x.factors)) {
    check(Array.isArray(x.factors) && x.factors.length <= 40, 'الأسباب غير صالحة');
    const seen = new Set();
    for (const f of x.factors) {
      check(isObj(f), 'سبب غير صالح');
      const spec = erFactor(s, f.id);
      check(spec, 'سبب غير معروف');
      check(!seen.has(f.id), `${spec.ar}: مكرر`);
      seen.add(f.id);
      checkFactorDetails(spec, f.d);
    }
  }
  optText(x.factorsNote, 1000, 'الأسباب (نص)');
  if (given(x.flags)) {
    check(isObj(x.flags), 'التنسيق غير صالح');
    for (const [k, v] of Object.entries(x.flags)) {
      check(FLAGS.has(k), 'بند تنسيق غير معروف');
      if (!given(v)) continue;
      check(isObj(v) && ['need', 'done'].includes(v.st), 'حالة التنسيق غير صالحة');
      optText(v.who, 100, 'الاسم');
      optText(v.code, 60, 'الكود');
      optText(v.note, 300, 'الملاحظة');
      optDT(v.at, 'التنسيق');
    }
  }
  optText(x.weird, 1000, 'الحاجة الغريبة');
  optBool(x.star, 'العلامة');
  if (given(x.ms)) {
    check(isObj(x.ms), 'الأوقات غير صالحة');
    for (const [k, v] of Object.entries(x.ms)) {
      check(MS.has(k), 'وقت غير معروف');
      if (!given(v)) continue;
      check(isLocalDT(v), 'الوقت غير صالح');
      check(diffMin(x.arrival, v) >= -720, 'الوقت قبل الوصول بكتير — راجع التاريخ');
    }
  }
  if (given(x.disp)) {
    check(isObj(x.disp) && DISP.has(x.disp.type), 'اختار مصير الحالة');
    check(isLocalDT(x.disp.at), 'وقت المصير غير صالح');
    check(x.disp.at >= x.arrival, 'وقت المصير قبل الوصول');
    optText(x.disp.to, 150, 'لفين/لمين');
    optText(x.disp.place, 150, 'المكان');
    optText(x.disp.code, 60, 'كود التنسيق');
    optBool(x.disp.coord, 'التنسيق');
    optText(x.disp.note, 500, 'الملاحظة');
  }
  optText(x.note, 2000, 'الملاحظة');
}

export const ER_ENTITY_KINDS = {
  'er.patient': {
    label: 'مريض استقبال',
    validate(s, x) {
      check(nonEmpty(x.name) && x.name.trim().length <= 100, 'اكتب اسم المريض');
      check(['M', 'F'].includes(x.sex), 'اختار النوع (ذكر/أنثى)');
      optNum(x.age, 0, 120, 'السن');
      if (given(x.ageAt)) check(isDate(x.ageAt), 'تاريخ السن غير صالح');
    },
  },
  'er.shift': {
    label: 'شيفت',
    validate(s, x) {
      check(isLocalDT(x.start), 'وقت بداية الشيفت غير صالح');
      if (given(x.end)) {
        check(isLocalDT(x.end), 'وقت نهاية الشيفت غير صالح');
        check(x.end >= x.start, 'نهاية الشيفت قبل بدايته');
      } else if (!x.archived) check(![...entities(s, 'er.shift').values()].some((o) => o.id !== x.id && !o.end && !o.archived), 'فيه شيفت مفتوح — اقفله الأول');
      optText(x.note, 1000, 'الملاحظة');
    },
  },
  'er.case': { label: 'حالة استقبال', validate: checkCase },
  'er.consult': {
    label: 'عرض',
    validate(s, x) {
      check(entity(s, 'er.case', x.caseId), 'الحالة غير موجودة');
      check(erSpecialty(s, x.spec), 'اختار التخصص');
      check(CONSULT_KINDS.some((k) => k.v === (x.kind || 'consult')), 'نوع العرض غير صالح');
      if (given(x.prio)) check(CONSULT_PRIO.some((k) => k.v === x.prio), 'أولوية العرض غير صالحة');
      optText(x.reason, 500, 'سبب العرض');
      optText(x.notifiedTo, 100, 'اتبلغ مين');
      optText(x.repliedBy, 100, 'مين رد');
      optText(x.report, 2000, 'الرد');
      for (const [k, l] of [
        ['askedAt', 'وقت الطلب'],
        ['notifiedAt', 'وقت البلاغ'],
        ['repliedAt', 'وقت الرد'],
      ])
        optDT(x[k], l);
      if (x.notifiedAt && x.repliedAt) check(x.repliedAt >= x.notifiedAt, 'وقت الرد قبل وقت البلاغ');
      optBool(x.written, 'اتكتب في التذكرة');
      optBool(x.replied, 'اترد');
    },
  },
  // تعديلات القوائم السريعة (إضافة/إخفاء)
  'er.factor': {
    label: 'سبب',
    validate(s, x) {
      check(nonEmpty(x.ar) && x.ar.length <= 80, 'اكتب اسم السبب');
      check(ER_FACTOR_GROUPS.some((g) => g.id === x.g), 'اختار المجموعة');
      optText(x.en, 120, 'الاسم الإنجليزي');
    },
  },
  'er.drug': {
    label: 'دوا سريع',
    validate(s, x) {
      check(nonEmpty(x.name) && x.name.length <= 120, 'اكتب اسم الدوا');
      optNum(x.dose, 0, 100000, 'الجرعة');
      optText(x.unit, 20, 'الوحدة');
      optText(x.route, 20, 'طريقة الإعطاء');
    },
  },
  'er.fluid': {
    label: 'محلول',
    validate(s, x) {
      check(nonEmpty(x.name) && x.name.length <= 80, 'اكتب اسم المحلول');
      optNum(x.vol, 10, 5000, 'حجم القزازة');
      optBool(x.dex, 'فيه جلوكوز');
    },
  },
  'er.specialty': {
    label: 'تخصص',
    validate(s, x) {
      check(nonEmpty(x.ar) && x.ar.length <= 60, 'اكتب اسم التخصص');
      optText(x.en, 80, 'الاسم الإنجليزي');
    },
  },
  'er.rule': {
    label: 'تنبيه استقبال',
    validate(s, x) {
      if (given(x.params)) check(isObj(x.params) && Object.values(x.params).every(isNum), 'أرقام التنبيه لازم تكون أرقام');
      optBool(x.enabled, 'التشغيل');
    },
  },
};

// ---------- القيود ----------
function needCase(s, e) {
  const c = entity(s, 'er.case', e.caseId);
  check(c && !c.archived, 'الحالة غير موجودة');
  check(isTime(e.time), 'الساعة غير صالحة');
  return c;
}
const at = (e) => `${e.date}T${e.time}`;
const fmt = (v, dp = 1) => (isNum(v) ? String(Math.round(v * 10 ** dp) / 10 ** dp) : '—');

const routeAr = (r) => INSULIN_ROUTES.find((x) => x.v === r)?.ar || r;

export const ER_ENTRY_KINDS = {
  'er.vbg': {
    label: 'VBG',
    validate(s, e) {
      needCase(s, e);
      check(isObj(e.v), 'أدخل قيم الـ VBG');
      let n = 0;
      for (const [k, v] of Object.entries(e.v)) {
        const f = VBG.get(k);
        check(f, `قيمة غير معروفة: ${k}`);
        if (!given(v)) continue;
        check(isNum(v) && v >= f.lo && v <= f.hi, `${f.label}: ${v} خارج المعقول (${f.lo}–${f.hi})`);
        n++;
      }
      check(n > 0, 'أدخل قيمة واحدة على الأقل');
      if (given(e.sample)) check(['venous', 'arterial', 'capillary'].includes(e.sample), 'نوع العينة غير صالح');
      if (given(e.src)) check(['scan', 'manual'].includes(e.src), 'مصدر غير صالح');
    },
    describe: (s, e) => ({ title: 'VBG', sub: ['ph', 'hco3', 'k', 'glu'].filter((k) => isNum(e.v[k])).map((k) => `${VBG.get(k).label} ${fmt(e.v[k], VBG.get(k).dp)}`).join(' · ') }),
  },
  'er.glucose': {
    label: 'سكر',
    validate(s, e) {
      needCase(s, e);
      optBool(e.hi, 'HI');
      optBool(e.lo, 'LO');
      check(e.hi === true || e.lo === true || (isNum(e.v) && e.v >= 10 && e.v <= 2000), 'اكتب قراءة السكر (10–2000) أو HI/LO');
      check(!(e.hi && e.lo), 'HI ولا LO؟');
      if (given(e.src)) check(['strip', 'lab'].includes(e.src), 'مصدر غير صالح');
    },
    describe: (s, e) => ({ title: `سكر ${e.hi ? 'HI' : e.lo ? 'LO' : fmt(e.v, 0)}`, sub: e.src === 'lab' ? 'معمل' : '' }),
  },
  'er.ketones': {
    label: 'كيتونات',
    validate(s, e) {
      needCase(s, e);
      optNum(e.bhb, 0, 15, 'BHB');
      if (given(e.urine)) check(URINE_KETONES.some((u) => u.v === e.urine), 'كيتونات البول غير صالحة');
      check(given(e.bhb) || given(e.urine), 'أدخل BHB أو كيتونات البول');
    },
    describe: (s, e) => ({ title: 'كيتونات', sub: [given(e.bhb) ? `BHB ${fmt(e.bhb)}` : '', given(e.urine) ? `Urine ${URINE_KETONES.find((u) => u.v === e.urine).l}` : ''].filter(Boolean).join(' · ') }),
  },
  'er.insulin': {
    label: 'إنسولين',
    validate(s, e) {
      needCase(s, e);
      check(INSULIN_ROUTES.some((r) => r.v === e.route), 'اختار طريقة الإنسولين');
      if (e.route === 'iv') {
        check(isNum(e.units) && e.units > 0 && e.units <= 1000, 'وحدات الإنسولين في المحلول (1–1000)');
        check(isNum(e.vol) && e.vol >= 10 && e.vol <= 2000, 'حجم المحلول (10–2000 ml)');
        check(['drops', 'mlh', 'bottle'].includes(e.mode), 'اختار طريقة كتابة المعدل');
        if (e.mode === 'drops') {
          check(isNum(e.drops) && e.drops > 0 && e.drops <= 300, 'النقط في الدقيقة (1–300)');
          check(Number.isInteger(e.df) && e.df >= 10 && e.df <= 100, 'نقط الجهاز في الـ ml (10–100)');
        }
        if (e.mode === 'mlh') check(isNum(e.mlh) && e.mlh > 0 && e.mlh <= 2000, 'المعدل ml/h (حتى 2000)');
        if (e.mode === 'bottle') check(isNum(e.hours) && e.hours >= 0.1 && e.hours <= 72, 'المحلول في كام ساعة (0.1–72)');
        if (given(e.df)) check(Number.isInteger(e.df) && e.df >= 10 && e.df <= 100, 'نقط الجهاز في الـ ml (10–100)');
        const r = ivRate(e);
        check(r.uh === null || r.uh <= 100, `المعدل ده ${fmt(r.uh)} U/h — راجع الأرقام`);
        if (given(e.fluid)) check(typeof e.fluid === 'string' && e.fluid.length <= 64, 'المحلول غير صالح');
      } else if (e.route !== 'stop') {
        check(isNum(e.dose) && e.dose > 0 && e.dose <= 300, 'جرعة الإنسولين (وحدة)');
        if (given(e.type)) check(e.route === 'sc' && SC_TYPES.some((t) => t.v === e.type), 'نوع الإنسولين غير صالح');
      }
      optText(e.reason, 300, 'السبب');
    },
    describe(s, e) {
      if (e.route === 'iv') {
        const r = ivRate(e);
        const rate = e.mode === 'drops' ? `${fmt(e.drops)} نقطة/د` : e.mode === 'mlh' ? `${fmt(e.mlh)} ml/h` : `في ${fmt(e.hours)} س`;
        return { title: `إنسولين IV: ${fmt(e.units, 0)} U في ${fmt(e.vol, 0)} ml`, sub: `${rate}${r.uh !== null ? ` ≈ ${fmt(r1(r.uh))} U/h` : ''}` };
      }
      if (e.route === 'stop') return { title: 'وقف الإنسولين IV', sub: e.reason || '' };
      return { title: `إنسولين ${routeAr(e.route)}: ${fmt(e.dose)} U`, sub: e.type ? SC_TYPES.find((t) => t.v === e.type)?.en || '' : '' };
    },
  },
  'er.fluid': {
    label: 'محلول',
    validate(s, e) {
      needCase(s, e);
      check((typeof e.fluid === 'string' && erFluid(s, e.fluid)) || nonEmpty(e.name), 'اختار المحلول');
      optText(e.name, 80, 'اسم المحلول');
      check(isNum(e.vol) && e.vol >= 10 && e.vol <= 5000, 'حجم القزازة (10–5000 ml)');
      check(isNum(e.hours) && e.hours >= 0.05 && e.hours <= 72, 'في كام ساعة؟ (0.05–72)');
      optText(e.add, 120, 'الإضافات');
    },
    describe: (s, e) => ({ title: `${e.name || erFluid(s, e.fluid)?.name || 'محلول'} ${fmt(e.vol, 0)} ml`, sub: `في ${fmt(e.hours, 2)} س${e.add ? ` + ${e.add}` : ''}` }),
  },
  'er.med': {
    label: 'دوا',
    validate(s, e) {
      needCase(s, e);
      check(nonEmpty(e.name) && e.name.length <= 120, 'اكتب اسم الدوا');
      optNum(e.dose, 0, 100000, 'الجرعة');
      optText(e.unit, 20, 'الوحدة');
      optText(e.route, 20, 'طريقة الإعطاء');
      optText(e.drug, 64, 'الدوا');
    },
    describe: (s, e) => ({ title: e.name, sub: [given(e.dose) ? `${fmt(e.dose, 2)} ${e.unit || ''}`.trim() : '', e.route || ''].filter(Boolean).join(' ') }),
  },
  'er.vitals': {
    label: 'علامات حيوية',
    validate(s, e) {
      needCase(s, e);
      checkErVitals(e.v, { need: true });
    },
    describe: (s, e) => ({ title: 'علامات حيوية', sub: Object.entries(e.v || {}).filter(([, v]) => isNum(v)).map(([k, v]) => `${VIT.get(k)?.en || k} ${fmt(v)}`).join(' · ') }),
  },
  'er.note': {
    label: 'ملاحظة',
    validate(s, e) {
      needCase(s, e);
      check(nonEmpty(e.text) && e.text.length <= 2000, 'اكتب الملاحظة');
    },
    describe: (s, e) => ({ title: 'ملاحظة', sub: e.text }),
  },
};

export const erAt = at;
