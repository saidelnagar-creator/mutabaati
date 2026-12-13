// قوائم الاستقبال الفعلية = الافتراضية (config/catalog/er.js) + إضافات الطبيب وإخفاءاته
// (كيانات er.factor / er.drug / er.fluid / er.specialty / er.rule بنفس المعرّف أو معرّف جديد)،
// وإعدادات الاستقبال من settings ('er.<key>'). كل الحسابات هنا للقراءة فقط.
import { ER_DEFAULTS, ER_DRUGS, ER_FACTORS, ER_FACTOR_GROUPS, ER_FLUIDS, ER_RULES, ER_SPECIALTIES } from '../../config/catalog/er.js';
import { listEntities } from '../state.js';

const cache = new WeakMap();
// ذاكرة مؤقتة لكل حالة (تتجدد مع state.version).
export function memoEr(state, key, build) {
  let c = cache.get(state);
  if (!c || c.version !== state.version) cache.set(state, (c = { version: state.version, vals: new Map() }));
  if (!c.vals.has(key)) c.vals.set(key, build());
  return c.vals.get(key);
}

function merge(base, overrides) {
  const out = new Map(base.map((x) => [x.id, { ...x, custom: false, edited: false, hidden: false }]));
  for (const o of overrides) {
    const prev = out.get(o.id);
    const { createdAt, updatedAt, archived, ...fields } = o;
    if (prev) out.set(o.id, { ...prev, ...fields, custom: false, edited: true, hidden: !!archived });
    else out.set(o.id, { ...fields, custom: true, edited: false, hidden: !!archived });
  }
  return out;
}

export const erFactorsMap = (s) => memoEr(s, 'factors', () => merge(ER_FACTORS, listEntities(s, 'er.factor', { archived: true })));
export const erDrugsMap = (s) => memoEr(s, 'drugs', () => merge(ER_DRUGS, listEntities(s, 'er.drug', { archived: true })));
export const erFluidsMap = (s) => memoEr(s, 'fluids', () => merge(ER_FLUIDS, listEntities(s, 'er.fluid', { archived: true })));
export const erSpecialtiesMap = (s) => memoEr(s, 'specs', () => merge(ER_SPECIALTIES, listEntities(s, 'er.specialty', { archived: true })));

export const erFactor = (s, id) => erFactorsMap(s).get(id) || null;
export const erDrug = (s, id) => erDrugsMap(s).get(id) || null;
export const erFluid = (s, id) => erFluidsMap(s).get(id) || null;
export const erSpecialty = (s, id) => erSpecialtiesMap(s).get(id) || null;

// الأسباب مجمعة: [{group, items}] بترتيب المجموعات (الظاهرة فقط إلا لو all).
export function erFactorGroups(s, { all = false } = {}) {
  const items = [...erFactorsMap(s).values()].filter((f) => all || !f.hidden);
  return ER_FACTOR_GROUPS.map((g) => ({ group: g, items: items.filter((f) => f.g === g.id) })).filter((x) => x.items.length);
}

// قواعد التنبيه: الافتراضية + تعديل (enabled/params).
export const erRulesMap = (s) =>
  memoEr(s, 'rules', () => {
    const m = new Map(ER_RULES.map((r) => [r.id, { ...r, enabled: true, edited: false, defaults: r.params || {} }]));
    for (const o of listEntities(s, 'er.rule', { archived: true })) {
      const prev = m.get(o.id);
      if (!prev) continue; // قواعد الاستقبال كلها مكتوبة في الكود؛ التعديل على الأرقام والتشغيل بس
      m.set(o.id, { ...prev, params: { ...prev.params, ...(o.params || {}) }, enabled: o.archived ? false : o.enabled !== false, edited: true });
    }
    return m;
  });
export const erRule = (s, id) => erRulesMap(s).get(id) || null;

// الإعدادات = الافتراضي + المحفوظ.
export const erSettings = (s) =>
  memoEr(s, 'settings', () => {
    const o = { ...ER_DEFAULTS };
    for (const k of Object.keys(ER_DEFAULTS)) {
      const v = s.settings[`er.${k}`];
      if (v !== undefined && v !== null) o[k] = v;
    }
    return o;
  });
