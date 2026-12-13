// حساب الإنسولين والمحاليل في الاستقبال (دوال خالصة):
//   ml/h = نقطة/دقيقة × 60 ÷ (نقطة/ml)      نقطة/دقيقة = ml/h × (نقطة/ml) ÷ 60
//   U/h  = ml/h × (وحدات المحلول ÷ حجمه)     U/kg/h = U/h ÷ الوزن
//   القزازة في كام ساعة: ml/h = الحجم ÷ الساعات
// الاقتراحات بالوزن استشارية: الطبيب يختار أو يكتب بنفسه.

const ok = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

export function mlhOf(r, df) {
  if (!r) return null;
  if (r.mode === 'mlh') return ok(r.mlh) ? r.mlh : null;
  if (r.mode === 'drops') return ok(r.drops) && ok(df) ? (r.drops * 60) / df : null;
  if (r.mode === 'bottle') return ok(r.hours) && ok(r.vol) ? r.vol / r.hours : null;
  return null;
}
export const dpmOf = (mlh, df) => (ok(mlh) && ok(df) ? (mlh * df) / 60 : null);
export const concOf = (units, vol) => (ok(units) && ok(vol) ? units / vol : null); // U/ml

// قيد إنسولين IV ← كل المكافئات.
export function ivRate(e, { weight = null, df = null } = {}) {
  const d = e.df || df || null;
  const mlh = mlhOf(e, d);
  const conc = concOf(e.units, e.vol);
  const uh = mlh !== null && conc !== null ? mlh * conc : null;
  return {
    mlh,
    dpm: dpmOf(mlh, d),
    uh,
    conc,
    ukgh: uh !== null && ok(weight) ? uh / weight : null,
    hours: mlh ? e.vol / mlh : null, // المحلول يخلص في كام ساعة
    df: d,
  };
}

// معدل مطلوب بالـ U/h ← ml/h ونقط/دقيقة والقزازة في كام ساعة.
export function fromUh(uh, { units, vol, df = null }) {
  const conc = concOf(units, vol);
  if (!ok(uh) || !conc) return null;
  const mlh = uh / conc;
  return { uh, mlh, dpm: dpmOf(mlh, df), hours: vol / mlh };
}

// اقتراحات IV بالوزن: لكل U/kg/h ← U/h ومكافئاتها.
export function suggestIv({ weight, units, vol, df = null, perKg = [] }) {
  if (!ok(weight)) return [];
  return perKg.filter(ok).map((k) => ({ perKg: k, ...(fromUh(k * weight, { units, vol, df }) || { uh: k * weight, mlh: null, dpm: null, hours: null }) }));
}

// جرعة (IM / IV bolus / SC) بالوزن، مقربة لأقرب نص وحدة.
export const roundHalf = (x) => Math.round(x * 2) / 2;
export const suggestDose = (weight, perKg = []) => (ok(weight) ? perKg.filter(ok).map((k) => ({ perKg: k, dose: roundHalf(k * weight) })) : []);

// قزازة محلول: vol في hours ← ml/h ونقط/دقيقة.
export function fluidRate({ vol, hours }, df = null) {
  const mlh = ok(vol) && ok(hours) ? vol / hours : null;
  return { mlh, dpm: dpmOf(mlh, df) };
}

// تقريب للعرض.
export const r1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
export const r0 = (x) => (x === null || x === undefined ? null : Math.round(x));
