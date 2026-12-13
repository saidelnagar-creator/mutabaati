// إحصائيات الاستقبال الشهرية: عدد الحالات بالتشخيص، أشهر الأسباب، المصير، متوسط/وسيط الأوقات المهمة من الوصول،
// والدخول المتكرر خلال أسبوعين. الأوقات = المؤكدة، وإلا المقترحة من القيود.
import { ER_DISPOSITIONS, ER_DX, ER_MILESTONES } from '../../config/catalog/er.js';
import { erFactor, erSettings } from './catalog.js';
import { caseData } from './case.js';
import { erCases, shifts } from './data.js';
import { diffMin } from './time.js';

const median = (xs) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// الشهور اللي فيها حالات (الأحدث الأول) مع العدد.
export function erMonths(s) {
  const m = new Map();
  for (const c of erCases(s)) m.set(c.arrival.slice(0, 7), (m.get(c.arrival.slice(0, 7)) || 0) + 1);
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([ym, n]) => ({ ym, n }));
}

export function monthStats(s, ym) {
  const st = erSettings(s);
  const cases = erCases(s).filter((c) => c.arrival.slice(0, 7) === ym);
  const byDx = new Map(ER_DX.map((d) => [d.id, 0]));
  const factors = new Map();
  const disp = new Map(ER_DISPOSITIONS.map((d) => [d.id, 0]));
  let open = 0;
  let readmit = 0;
  let severe = 0;
  const times = new Map(ER_MILESTONES.map((m) => [m.id, []]));
  const routes = { iv: 0, im: 0 };
  for (const c of cases) {
    const cd = caseData(s, c.id);
    for (const d of c.dx) byDx.set(d, (byDx.get(d) || 0) + 1);
    for (const f of c.factors || []) factors.set(f.id, (factors.get(f.id) || 0) + 1);
    if (c.disp) disp.set(c.disp.type, (disp.get(c.disp.type) || 0) + 1);
    else open++;
    if (cd.readmit) readmit++;
    if (cd.crisis.severity === 'severe') severe++;
    if (cd.segments.length) routes.iv++;
    if (cd.doses.some((d) => d.route === 'im')) routes.im++;
    for (const m of cd.milestones) if (m.at && m.fromArrival !== null && m.fromArrival >= 0) times.get(m.id).push(m.fromArrival);
  }
  const shiftN = shifts(s).filter((x) => x.start.slice(0, 7) === ym).length;
  return {
    ym,
    total: cases.length,
    open,
    readmit,
    readmitDays: st.readmitDays,
    severe,
    shifts: shiftN,
    perShift: shiftN ? cases.length / shiftN : null,
    byDx: [...byDx.entries()].filter(([, n]) => n).map(([id, n]) => ({ id, n, dx: ER_DX.find((d) => d.id === id) })).sort((a, b) => b.n - a.n),
    factors: [...factors.entries()].map(([id, n]) => ({ id, n, f: erFactor(s, id) })).sort((a, b) => b.n - a.n),
    disp: [...disp.entries()].filter(([, n]) => n).map(([id, n]) => ({ id, n, d: ER_DISPOSITIONS.find((d) => d.id === id) })).sort((a, b) => b.n - a.n),
    times: ER_MILESTONES.map((m) => {
      const xs = times.get(m.id);
      return { ...m, n: xs.length, mean: mean(xs), median: median(xs), min: xs.length ? Math.min(...xs) : null, max: xs.length ? Math.max(...xs) : null };
    }),
    routes,
  };
}

// مدة الإقامة في الاستقبال لحالة مقفولة (دقائق).
export const stayMinutes = (c) => (c.disp ? diffMin(c.arrival, c.disp.at) : null);
