// أوقات الاستقبال: التاريخ والساعة المحليين كنص 'YYYY-MM-DDTHH:MM' (بلا منطقة زمنية).
// الحساب بالدقائق على مكونات التاريخ (UTC) فلا يتأثر بمنطقة الجهاز — الشيفت 12 ساعة والفرق بالدقائق بس.
import { isDate } from '../util.js';

export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const isLocalDT = (s) => typeof s === 'string' && s.length === 16 && s[10] === 'T' && isDate(s.slice(0, 10)) && isTime(s.slice(11));

export const atOf = (e) => `${e.date}T${e.time || '00:00'}`;
export const splitDT = (dt) => ({ date: dt.slice(0, 10), time: dt.slice(11, 16) });

export function minutesOf(dt) {
  const y = Number(dt.slice(0, 4));
  const m = Number(dt.slice(5, 7));
  const d = Number(dt.slice(8, 10));
  const hh = Number(dt.slice(11, 13)) || 0;
  const mm = Number(dt.slice(14, 16)) || 0;
  return Date.UTC(y, m - 1, d, hh, mm) / 60000;
}

// الفرق بالدقائق (b − a).
export const diffMin = (a, b) => minutesOf(b) - minutesOf(a);

export function fromMinutes(min) {
  const d = new Date(Math.round(min) * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
export const addMin = (dt, n) => fromMinutes(minutesOf(dt) + n);

// الوقت المحلي للجهاز الآن.
export function nowLocal(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// مدة بالدقائق ← نص (عربي أو إنجليزي).
export function durAr(min) {
  if (min === null || min === undefined || !Number.isFinite(min)) return '';
  const neg = min < 0;
  const m = Math.abs(Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  const s = h ? (r ? `${h} س ${r} د` : `${h} س`) : `${r} د`;
  return neg ? `−${s}` : s;
}
export function durEn(min) {
  if (min === null || min === undefined || !Number.isFinite(min)) return '';
  const m = Math.abs(Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  const s = h ? (r ? `${h}h ${String(r).padStart(2, '0')}m` : `${h}h`) : `${r}m`;
  return min < 0 ? `-${s}` : s;
}

// الساعة فقط للعرض، ومعها اليوم لو مختلف عن مرجع.
export function hhmm(dt, ref = null) {
  if (!dt) return '';
  const t = dt.slice(11, 16);
  if (ref && ref.slice(0, 10) !== dt.slice(0, 10)) return `${dt.slice(8, 10)}/${dt.slice(5, 7)} ${t}`;
  return t;
}
