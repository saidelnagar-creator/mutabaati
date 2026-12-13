// فهارس الاستقبال (للقراءة فقط): حالات كل مريض، قيود كل حالة، عروض كل حالة، الشيفت المفتوح.
// قيود الاستقبال مربوطة بـ caseId (مش patientId) فلا تظهر في ملفات مرضى العيادة.
import { entities, entity, listEntities } from '../state.js';
import { memoEr } from './catalog.js';
import { atOf } from './time.js';
import { cmp } from '../util.js';

export const ER_ENTRY_PREFIX = 'er.';

export const erIndex = (s) =>
  memoEr(s, 'index', () => {
    const casesByPatient = new Map();
    const casesByShift = new Map();
    const entriesByCase = new Map();
    const consultsByCase = new Map();
    const cases = listEntities(s, 'er.case').sort((a, b) => cmp(a.arrival, b.arrival));
    for (const c of cases) {
      if (!casesByPatient.has(c.patientId)) casesByPatient.set(c.patientId, []);
      casesByPatient.get(c.patientId).push(c);
      if (c.shiftId) {
        if (!casesByShift.has(c.shiftId)) casesByShift.set(c.shiftId, []);
        casesByShift.get(c.shiftId).push(c);
      }
    }
    for (const e of s.entries) {
      if (e.voided || !e.caseId || !e.kind.startsWith(ER_ENTRY_PREFIX)) continue;
      if (!entriesByCase.has(e.caseId)) entriesByCase.set(e.caseId, []);
      entriesByCase.get(e.caseId).push(e);
    }
    for (const list of entriesByCase.values()) list.sort((a, b) => cmp(atOf(a), atOf(b)) || cmp(a.ts, b.ts));
    for (const k of listEntities(s, 'er.consult')) {
      if (!consultsByCase.has(k.caseId)) consultsByCase.set(k.caseId, []);
      consultsByCase.get(k.caseId).push(k);
    }
    for (const list of consultsByCase.values()) list.sort((a, b) => cmp(a.createdAt || '', b.createdAt || ''));
    return { cases, casesByPatient, casesByShift, entriesByCase, consultsByCase };
  });

const NONE = [];
export const erCase = (s, id) => entity(s, 'er.case', id);
export const erPatient = (s, id) => entity(s, 'er.patient', id);
export const erCases = (s) => erIndex(s).cases;
export const patientCases = (s, patientId) => erIndex(s).casesByPatient.get(patientId) || NONE;
export const shiftCases = (s, shiftId) => erIndex(s).casesByShift.get(shiftId) || NONE;
export const caseConsults = (s, caseId) => erIndex(s).consultsByCase.get(caseId) || NONE;
export function caseEntries(s, caseId, kind = null) {
  const all = erIndex(s).entriesByCase.get(caseId) || NONE;
  return kind ? all.filter((e) => (Array.isArray(kind) ? kind.includes(e.kind) : e.kind === kind)) : all;
}

export const openShift = (s) => [...entities(s, 'er.shift').values()].find((x) => !x.end && !x.archived) || null;
export const shifts = (s) => listEntities(s, 'er.shift').sort((a, b) => cmp(b.start, a.start));
export const isOpenCase = (c) => !c.disp;
export const openCases = (s) => erCases(s).filter(isOpenCase);

// اقتراحات خانات المصير (to/place) من اللي اتكتب قبل كده لنفس النوع: الأكتر استخداماً، ثم الأحدث.
export function dispSuggestions(s, type, field, { limit = 8 } = {}) {
  const m = new Map();
  for (const c of erCases(s)) {
    const d = c.disp;
    const v = d && d.type === type && typeof d[field] === 'string' ? d[field].trim() : '';
    if (!v) continue;
    const x = m.get(v) || { v, n: 0, last: '' };
    x.n++;
    if (d.at > x.last) x.last = d.at;
    m.set(v, x);
  }
  return [...m.values()]
    .sort((a, b) => b.n - a.n || cmp(b.last, a.last))
    .slice(0, limit)
    .map((x) => x.v);
}
// آخر مكان اتكتب مع نفس الاسم (اسم الدور ← مكانه).
export function lastPlace(s, type, to) {
  let best = null;
  for (const c of erCases(s)) {
    const d = c.disp;
    if (d && d.type === type && d.to === to && d.place && (!best || d.at > best.at)) best = d;
  }
  return best?.place || null;
}

// ---------- البحث بالاسم (عربي متسامح) ----------
export function normName(s) {
  return String(s || '')
    .replace(/[ً-ٰٟـ]/g, '') // التشكيل والتطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// مرضى الاستقبال اللي اسمهم بيطابق (كل كلمة من البحث بداية كلمة في الاسم).
export function findErPatients(s, query, { limit = 20 } = {}) {
  const q = normName(query);
  if (!q) return [];
  const words = q.split(' ');
  const out = [];
  for (const p of listEntities(s, 'er.patient')) {
    const name = normName(p.name);
    const parts = name.split(' ');
    const ok = words.every((w) => parts.some((x) => x.startsWith(w)));
    if (!ok) continue;
    const exact = name === q ? 0 : name.startsWith(q) ? 1 : 2;
    out.push({ p, score: exact, last: patientCases(s, p.id).at(-1)?.arrival || '' });
  }
  out.sort((a, b) => a.score - b.score || cmp(b.last, a.last));
  return out.slice(0, limit).map((x) => x.p);
}

// السن الحالي التقريبي من السن المسجل وتاريخ تسجيله.
export function ageNow(p, today) {
  if (!p || p.age === null || p.age === undefined) return null;
  if (!p.ageAt || !today) return p.age;
  const years = Math.floor((Date.parse(today) - Date.parse(p.ageAt)) / (365.25 * 86400000));
  return p.age + Math.max(0, years);
}
