// أدوات واجهة الاستقبال: حقل وقت (تاريخ + ساعة + أزرار سريعة)، شارات التشخيص، سطر الحالة، نسخ/مشاركة النص.
import { h, icon } from '../dom.js';
import { ctx, F } from '../ctx.js';
import { badge, field, toast } from '../components.js';
import { ER_DISPOSITIONS, ER_DX } from '../../config/catalog/er.js';
import { addMin, diffMin, durAr, nowLocal } from '../../core/er/time.js';
import { insulinOn, nextGlucose } from '../../core/er/case.js';
import { SEVERITY_AR } from '../../core/er/vbg.js';

export const now = () => nowLocal();
export const T = (dt, ref = null) => {
  if (!dt) return '';
  const tt = dt.slice(11, 16);
  const r = ref || now();
  return F.digits(r.slice(0, 10) === dt.slice(0, 10) ? tt : `${dt.slice(8, 10)}/${dt.slice(5, 7)} ${tt}`);
};
export const D = (min) => F.digits(durAr(min));
// «رقم + وحدة لاتيني» جوه سطر عربي بيتقلب (U/h 6). بنعزله LTR علشان يتقري 6 U/h (بالأرقام العربي كمان).
const UNIT_RE = /([0-9\u0660-\u0669]+(?:[.,\u066B][0-9\u0660-\u0669]+)?) ?((?:U|ml|mg|mcg|mmol|mEq|mOsm|kg|g)(?:\/(?:kg|h|ml|dL|L|min|d))*)(?![A-Za-z])/g;
export const ux = (s) => (typeof s === 'string' ? s.replace(UNIT_RE, '\u2066$1 $2\u2069') : s);
export const dxAr = (id) => ER_DX.find((d) => d.id === id)?.ar || id;

// المصير بالعربي: النوع (+ بالتنسيق) — الجهة، المكان (كود).
// النص اللي الطبيب كتبه (اسم الدور، المكان، الكود) معزول الاتجاه علشان «ICU 2» و«A-123» ما يتقلبوش جوه السطر العربي.
const fsi = (v) => `\u2068${v}\u2069`;
export function dispAr(d) {
  if (!d) return '';
  const x = ER_DISPOSITIONS.find((y) => y.id === d.type);
  const where = [d.to, d.place].filter(Boolean).map(fsi).join('، ');
  return `${x?.ar || d.type}${d.coord ? ' بالتنسيق' : ''}${where ? ` — ${where}` : ''}${d.code ? ` (كود ${fsi(d.code)})` : ''}`;
}

// ضغط مطوّل (لمس ~نص ثانية، أو كليك يمين على الكمبيوتر) ← fn. اللمسة دي ما تعملش «كليك» عادي بعدها.
export function onLongPress(el, fn, { ms = 450 } = {}) {
  let timer = null;
  let fired = false;
  let x0 = 0;
  let y0 = 0;
  let top0 = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };
  el.classList.add('long-press');
  el.addEventListener('pointerdown', () => (fired = false));
  el.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return stop();
      fired = false;
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      top0 = el.getBoundingClientRect().top;
      stop();
      timer = setTimeout(() => {
        timer = null;
        // الصفحة اتحركت تحت الصباع (سكرول) ← مش ضغط مطوّل
        if (Math.abs(el.getBoundingClientRect().top - top0) > 10) return;
        fired = true;
        fn();
      }, ms);
    },
    { passive: true },
  );
  el.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (t && (Math.abs(t.clientX - x0) > 10 || Math.abs(t.clientY - y0) > 10)) stop();
    },
    { passive: true },
  );
  el.addEventListener(
    'touchend',
    (e) => {
      stop();
      if (fired) e.preventDefault(); // ما يتحولش لكليك يفتح الحالة أو يقفل النافذة اللي لسه فاتحة
    },
    { passive: false },
  );
  el.addEventListener('touchcancel', stop, { passive: true });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!fired) {
      fired = true;
      fn();
    }
  });
  el.addEventListener(
    'click',
    (e) => {
      if (!fired) return;
      fired = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  return el;
}

// أزرار سريعة (من غير حالة مختارة).
export function quickBtns(items, onTap, cls = '') {
  return h('div', { class: `chips quick ${cls}` }, items.map((it) => h('button', { type: 'button', class: 'chip ghost', text: it.label, onclick: () => onTap(it.value) })));
}

// حقل وقت: ساعة + تاريخ + (دلوقتي، −10 د، −30 د، −1 س). el.get() ← 'YYYY-MM-DDTHH:MM' أو null.
export function dtField(label, value = null, { quick = true, hint = '' } = {}) {
  const v = value || now();
  const time = h('input', { type: 'time', value: v.slice(11, 16), step: 60, class: 'dt-time' });
  const date = h('input', { type: 'date', value: v.slice(0, 10), class: 'dt-date' });
  time.dir = 'ltr';
  date.dir = 'ltr';
  const set = (x) => {
    date.value = x.slice(0, 10);
    time.value = x.slice(11, 16);
    el.dispatchEvent(new Event('change'));
  };
  const q = quick
    ? quickBtns(
        [
          { value: 0, label: 'دلوقتي' },
          { value: -10, label: '−10 د' },
          { value: -30, label: '−30 د' },
          { value: -60, label: '−1 س' },
        ],
        (m) => set(addMin(now(), m)),
      )
    : null;
  const el = field(label, h('div', { class: 'dt' }, h('div', { class: 'dt-row' }, time, date), q), hint);
  el.get = () => (date.value && /^\d{2}:\d{2}/.test(time.value) ? `${date.value}T${time.value.slice(0, 5)}` : null);
  el.set = set;
  time.addEventListener('change', () => el.dispatchEvent(new Event('change')));
  date.addEventListener('change', () => el.dispatchEvent(new Event('change')));
  return el;
}

export function dxBadges(c, cd = null) {
  const out = (c.dx || []).map((d) => badge(d === 'other' && c.dxNote ? c.dxNote : dxAr(d), ['dka', 'mixed', 'hhs'].includes(d) ? 'bad' : d === 'hypo' ? 'warn' : 'info'));
  if (cd?.crisis?.dka && cd.crisis.severity) out.push(badge(`حسب المعايير: ${SEVERITY_AR[cd.crisis.severity]}`, cd.crisis.severity === 'severe' ? 'bad' : 'warn'));
  if (cd?.crisis?.hhs) out.push(badge('معايير HHS', 'bad'));
  if (cd?.crisis?.euglycemic && !(c.dx || []).includes('edka')) out.push(badge('Euglycemic', 'warn'));
  return out;
}

// سطر الحالة المختصر (اللوحة وراس الحالة).
export function statusBits(cd, t = now()) {
  const bits = [];
  if (cd.ivRunning) bits.push(`IV ${cd.ivRunning.r.uh !== null ? F.num(cd.ivRunning.r.uh) + ' U/h' : ''}`.trim());
  else if (cd.doses.length && insulinOn(cd, t)) {
    const d = cd.doses[cd.doses.length - 1];
    bits.push(`${d.route.toUpperCase()} ${F.num(d.dose)} U ${T(d.at, t)}`);
  }
  const g = cd.latest.glu;
  if (g) bits.push(`سكر ${g.hi ? 'HI' : g.lo ? 'LO' : F.int(g.v)} (${T(g.at, t)})`);
  if (cd.latest.ph) bits.push(`pH ${F.num(cd.latest.ph.v, 2)}`);
  if (cd.latest.k) bits.push(`K ${F.num(cd.latest.k.v)}`);
  return bits.map(ux);
}

export function dueText(cd, t = now()) {
  const n = nextGlucose(cd, t);
  if (!n) return null;
  if (n.late > 0) return { text: `القياس متأخر ${D(n.late)} (كان ${T(n.due, t)})`, cls: 'bad' };
  return { text: `القياس الجاي ${T(n.due, t)} (بعد ${D(-n.late)})`, cls: '' };
}

// نسخ نص + مشاركة.
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('اتنسخ');
    return;
  } catch {
    /* المتصفح رفض: نسخ بالطريقة القديمة */
  }
  const ta = h('textarea', { class: 'offscreen' }, text);
  document.body.append(ta);
  ta.select();
  try {
    document.execCommand('copy');
    toast('اتنسخ');
  } catch {
    toast('النسخ مش متاح — علّم النص وانسخه', 'bad');
  }
  ta.remove();
}
export function textActions(getText, { title = '' } = {}) {
  return h(
    'div',
    { class: 'btn-row compact' },
    h('button', { type: 'button', class: 'btn small primary', onclick: () => copyText(getText()) }, icon('copy', 16), ' نسخ'),
    navigator.share
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn small',
            onclick: async () => {
              try {
                await navigator.share({ text: getText(), title });
              } catch {
                /* اتلغت */
              }
            },
          },
          icon('share', 16),
          ' مشاركة',
        )
      : null,
  );
}
// صندوق نص قابل للتحديد (LTR للإنجليزي).
export const textBox = (text) => h('pre', { class: 'er-text', dir: 'ltr', text });

export const minutesSince = (dt, t = now()) => diffMin(dt, t);
export { ctx };
