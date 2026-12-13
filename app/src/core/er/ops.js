// عمليات الاستقبال اللي بتكتب (upserts عادية جوه store.run): مسح الشيفت واسترجاعه.
// السجل append-only، فـ«المسح» = أرشفة: الشيفت وحالاته (ومرضاه اللي ملهمش دخلات غيره) بيختفوا من القوايم
// والبحث والإحصائيات والتسليم، ويرجعوا زي ما كانوا بالاسترجاع. القيود نفسها ما بتتلمسش.
import { entities } from '../state.js';
import { openShift, patientCases, shiftCases } from './data.js';
import { cmp } from '../util.js';

// اللي هيتمسح مع الشيفت (للتأكيد قبل المسح): الحالات، والمرضى اللي كل دخلاتهم في الشيفت ده.
export function shiftDeletePlan(s, shiftId) {
  const cases = shiftCases(s, shiftId);
  const ids = new Set(cases.map((c) => c.id));
  const patients = [...new Set(cases.map((c) => c.patientId))].filter((pid) => patientCases(s, pid).every((c) => ids.has(c.id)));
  return { cases: cases.map((c) => c.id), patients, open: cases.filter((c) => !c.disp).length };
}

export function deleteShift(b, shiftId) {
  const sh = entities(b.state, 'er.shift').get(shiftId);
  if (!sh || sh.archived) throw new Error('الشيفت غير موجود');
  const plan = shiftDeletePlan(b.state, shiftId);
  for (const id of plan.cases) b.upsert('er.case', { id, archived: true, archivedWith: shiftId });
  for (const id of plan.patients) b.upsert('er.patient', { id, archived: true, archivedWith: shiftId });
  b.upsert('er.shift', { id: shiftId, archived: true });
  return plan;
}

// الاسترجاع: الشيفت + الحالات اللي اتمسحت معاه + مرضاها. شيفت كان شغال ما يرجعش لو فيه شيفت شغال دلوقتي.
export function restoreShift(b, shiftId) {
  const s = b.state;
  const sh = entities(s, 'er.shift').get(shiftId);
  if (!sh || !sh.archived) throw new Error('الشيفت مش ممسوح');
  if (!sh.end && openShift(s)) throw new Error('فيه شيفت شغال دلوقتي — اقفله الأول وبعدين رجّع ده');
  const cases = [...entities(s, 'er.case').values()].filter((c) => c.archived && c.archivedWith === shiftId);
  const pids = new Set(cases.map((c) => c.patientId));
  for (const p of entities(s, 'er.patient').values()) if (p.archived && (p.archivedWith === shiftId || pids.has(p.id))) b.upsert('er.patient', { id: p.id, archived: false, archivedWith: null });
  for (const c of cases) b.upsert('er.case', { id: c.id, archived: false, archivedWith: null });
  b.upsert('er.shift', { id: shiftId, archived: false });
  return { cases: cases.length };
}

// الشيفتات الممسوحة (الأحدث الأول) وعدد حالات كل واحد.
export function deletedShifts(s) {
  const n = new Map();
  for (const c of entities(s, 'er.case').values()) if (c.archived && c.archivedWith) n.set(c.archivedWith, (n.get(c.archivedWith) || 0) + 1);
  return [...entities(s, 'er.shift').values()]
    .filter((x) => x.archived)
    .sort((a, b) => cmp(b.start, a.start))
    .map((sh) => ({ sh, cases: n.get(sh.id) || 0 }));
}
