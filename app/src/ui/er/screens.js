// شاشات الاستقبال: لوحة الشيفت، الحالة (دلوقتي/القيم/العلاج/السبب/التذكرة/العروض/النص)، مرضى الاستقبال،
// الشيفتات، الإحصائيات الشهرية، والإعدادات والقوائم السريعة.
import { h, clear, icon } from '../dom.js';
import { ctx, F } from '../ctx.js';
import { badge, card, checkbox, chips, empty, errorBox, field, list, numInput, openSheet, row, sectionTitle, segmented, stat, textArea, textInput, toast } from '../components.js';
import { saveButton } from '../forms-common.js';
import { lineChart } from '../chart.js';
import { DROP_FACTORS, ER_DEFAULTS, ER_FACTOR_GROUPS, ER_FLAGS, ER_RULE_PARAMS_AR, INSULIN_ROUTES, URINE_KETONES, VBG_FIELDS, CONSULT_KINDS, CONSULT_PRIO } from '../../config/catalog/er.js';
import { erDrugsMap, erFactorsMap, erFluidsMap, erRulesMap, erSettings, erSpecialtiesMap } from '../../core/er/catalog.js';
import { ageNow, erCase, erPatient, findErPatients, openCases, openShift, patientCases, shiftCases, shifts } from '../../core/er/data.js';
import { activeFluids, caseData, totalsUntil } from '../../core/er/case.js';
import { caseAlerts } from '../../core/er/alerts.js';
import { caseTextEn, dmText, factorText, ticketView } from '../../core/er/text.js';
import { erMonths, monthStats } from '../../core/er/stats.js';
import { diffMin } from '../../core/er/time.js';
import { describeEntry } from '../../core/kinds.js';
import { listEntities } from '../../core/state.js';
import { normalizeDigits } from '../../core/num.js';
import { D, dispAr, dueText, dxAr, dxBadges, now, onLongPress, statusBits, T, textActions, textBox, ux } from './widgets.js';
import { erNoteForm, fluidForm, glucoseForm, insulinForm, ketonesForm, medForm, openEntry, vbgForm, vitalsForm } from './forms-tx.js';
import { caseBasicsForm, causeForm, confirmMilestone, consultForm, deleteShiftFlow, dispositionForm, endShiftFlow, erPatientForm, flagForm, handoverSheet, milestoneForm, newCaseForm, quickDispSheet, shiftEditForm, startShiftForm, ticketForm } from './forms-case.js';
import { deletedShifts, restoreShift } from '../../core/er/ops.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: `btn small ${cls}`, text, onclick });
const LV = { bad: 'contra', warn: 'caution', info: 'monitor', ok: 'recommend' };
const LV_AR = { bad: 'مهم', warn: 'انتبه', info: 'معلومة', ok: 'تمام' };
const setS = (key, value) => ctx.run((b) => b.dispatch('settings.set', { key, value }));
const vf = new Map(VBG_FIELDS.map((f) => [f.k, f]));
const valCls = (k, v) => {
  const f = vf.get(k);
  if (!f?.ref || !isNum(v)) return '';
  return v < f.ref[0] || v > f.ref[1] ? 'neg' : '';
};

// ================= لوحة الشيفت =================
function caseRow(c, t) {
  const s = ctx.state;
  const cd = caseData(s, c.id);
  const alerts = caseAlerts(s, c.id, t);
  const bad = alerts.filter((a) => a.level === 'bad').length;
  const warn = alerts.filter((a) => a.level === 'warn').length;
  const due = c.disp ? null : dueText(cd, t);
  const bits = c.disp ? [] : statusBits(cd, t);
  const sub = h('div', { class: 'case-sub' }, h('div', { class: 'tags' }, dxBadges(c, cd)), bits.length ? h('div', { class: 'num-line', text: bits.join(' · ') }) : null, due ? h('div', { class: due.cls === 'bad' ? 'neg' : 'muted', text: due.text }) : null, c.disp ? h('div', { class: 'muted', text: `${dispAr(c.disp)} · ${T(c.disp.at, t)}` }) : null);
  const el = row({
    title: `${c.star ? '★ ' : ''}${cd.p?.name || '—'}`,
    subtitle: sub,
    value: c.disp ? '' : D(diffMin(c.arrival, t)),
    badge: bad ? badge(`⚠︎ ${F.int(bad)}`, 'bad') : warn ? badge(`! ${F.int(warn)}`, 'warn') : null,
    onclick: () => ctx.nav(`#/er/case/${c.id}`),
    cls: 'case-row',
  });
  // ضغط مطوّل على حالة مفتوحة ← إنهاء سريع (خروج، حجز، تحويل)
  if (!c.disp) onLongPress(el, () => quickDispSheet(c));
  return el;
}

export function erBoardScreen() {
  const s = ctx.state;
  const t = now();
  const sh = openShift(s);
  const body = h('div', {});
  if (sh) {
    body.append(
      h(
        'div',
        { class: 'card shift-card' },
        h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: `الشيفت شغال من ${T(sh.start, t)}` }), h('span', { class: 'muted small', text: D(diffMin(sh.start, t)) })),
        h('div', { class: 'btn-row compact' }, btn('إنهاء الشيفت', endShiftFlow, 'danger'), btn('ورقة التسليم', () => handoverSheet(sh)), btn('تعديل', () => shiftEditForm(sh))),
      ),
    );
  } else {
    body.append(card(h('div', { class: 'lbl', text: 'مفيش شيفت مفتوح' }), h('div', { class: 'small muted', text: 'الشيفت بيبدأ لوحده مع أول حالة، أو ابدأه دلوقتي.' }), h('div', { class: 'btn-row compact' }, btn('ابدأ شيفت', startShiftForm, 'primary'))));
  }
  const open = openCases(s);
  body.append(sectionTitle(`الحالات المفتوحة (${F.int(open.length)})`));
  if (open.length) body.append(h('div', { class: 'small muted hint-line', text: 'اضغط مطوّل على الحالة لإنهائها بسرعة: خروج، حجز دور أو رعاية، تحويل.' }));
  body.append(open.length ? list(open.map((c) => caseRow(c, t))) : empty('مفيش حالات مفتوحة — دوس «حالة جديدة»'));
  if (sh) {
    const closed = shiftCases(s, sh.id).filter((c) => c.disp);
    if (closed.length) body.append(h('details', { class: 'more' }, h('summary', { text: `اتقفلت في الشيفت ده (${F.int(closed.length)})` }), list(closed.map((c) => caseRow(c, t)))));
  }
  const nP = listEntities(s, 'er.patient').length;
  body.append(
    sectionTitle('الاستقبال'),
    list(
      row({ title: '👥 مرضى الاستقبال', subtitle: `${F.int(nP)} مريض — البحث بالاسم والدخلات السابقة`, onclick: () => ctx.nav('#/er/patients') }),
      row({ title: '🕘 الشيفتات', subtitle: 'الشيفتات اللي فاتت وورقة التسليم', onclick: () => ctx.nav('#/er/shifts') }),
      row({ title: '📊 الإحصائيات الشهرية', subtitle: 'الحالات، الأسباب، المصير، الأوقات', onclick: () => ctx.nav('#/er/stats') }),
      row({ title: '⚙️ إعدادات الاستقبال', subtitle: 'النقط، مواعيد القياس، الاقتراحات، التنبيهات، القوائم السريعة', onclick: () => ctx.nav('#/er/settings') }),
    ),
  );
  return { title: 'الاستقبال', root: true, body, fab: { label: 'حالة جديدة', onclick: () => newCaseForm() } };
}

// ================= الحالة =================
const TABS = [
  ['now', 'دلوقتي'],
  ['labs', 'القيم'],
  ['tx', 'العلاج'],
  ['cause', 'السبب'],
  ['ticket', 'التذكرة'],
  ['consults', 'العروض والحجز'],
  ['text', 'النص'],
];

function miniVal(label, v, { at = null, cls = '', t }) {
  return h('div', { class: 'er-val' }, h('div', { class: 'l', text: label }), h('div', { class: `v num ${cls}`, text: v }), at ? h('div', { class: 'a', text: T(at, t) }) : null);
}

function caseHead(c, cd, alerts, t, { full = true } = {}) {
  const L = cd.latest;
  const vals = [];
  if (L.glu) vals.push(miniVal('Glu', L.glu.hi ? 'HI' : L.glu.lo ? 'LO' : F.int(L.glu.v), { at: L.glu.at, cls: L.glu.lo || (isNum(L.glu.v) && L.glu.v < 70) ? 'neg' : '', t }));
  if (L.ph) vals.push(miniVal('pH', F.num(L.ph.v, 2), { at: L.ph.at, cls: valCls('ph', L.ph.v), t }));
  if (L.hco3) vals.push(miniVal('HCO3', F.num(L.hco3.v), { at: L.hco3.at, cls: valCls('hco3', L.hco3.v), t }));
  if (L.k) vals.push(miniVal('K', F.num(L.k.v), { at: L.k.at, cls: valCls('k', L.k.v), t }));
  if (L.na) vals.push(miniVal('Na', F.int(L.na.v), { at: L.na.at, cls: valCls('na', L.na.v), t }));
  if (L.bhb) vals.push(miniVal('BHB', F.num(L.bhb.v), { at: L.bhb.at, cls: L.bhb.v >= 0.6 ? 'neg' : '', t }));
  const tags = [...dxBadges(c, cd)];
  if (cd.readmit) tags.push(badge(`دخل من ${F.int(Math.round(diffMin(cd.readmit.arrival, c.arrival) / 1440))} يوم`, 'warn'));
  else if (cd.before.length) tags.push(badge(`دخل قبل كده ×${F.int(cd.before.length)}`, 'info'));
  if (c.weight) tags.push(badge(ux(`${F.num(c.weight)} kg`), ''));
  const ins = ux(cd.ivRunning
    ? `إنسولين IV: ${cd.ivRunning.e.mode === 'drops' ? `${F.num(cd.ivRunning.e.drops)} نقطة/د` : cd.ivRunning.e.mode === 'mlh' ? `${F.num(cd.ivRunning.e.mlh)} ml/h` : `القزازة في ${F.num(cd.ivRunning.e.hours)} س`}${isNum(cd.ivRunning.r.uh) ? ` = ${F.num(cd.ivRunning.r.uh)} U/h` : ''} من ${T(cd.ivRunning.from, t)}`
    : cd.doses.length
      ? `آخر إنسولين: ${cd.doses[cd.doses.length - 1].route.toUpperCase()} ${F.num(cd.doses[cd.doses.length - 1].dose)} U ${T(cd.doses[cd.doses.length - 1].at, t)}`
      : 'لسه مفيش إنسولين');
  const due = cd.open ? dueText(cd, t) : null;
  const actions = cd.open && full
    ? h(
        'div',
        { class: 'er-actions' },
        [
          ['+ سكر', () => glucoseForm(c)],
          ['+ VBG', () => vbgForm(c)],
          ['+ إنسولين', () => insulinForm(c)],
          ['+ محلول', () => fluidForm(c)],
          ['+ دوا', () => medForm(c)],
          ['+ كيتونات', () => ketonesForm(c)],
          ['+ علامات', () => vitalsForm(c)],
          ['+ ملاحظة', () => erNoteForm(c)],
        ].map(([l, fn]) => btn(l, fn)),
      )
    : null;
  const urgent = alerts.filter((a) => a.level === 'bad').length;
  return h(
    'div',
    { class: 'card er-head' },
    h(
      'div',
      { class: 'ph-top' },
      h('div', { class: 'tags grow' }, tags),
      h('button', { type: 'button', class: `icon-btn small ${c.star ? 'on' : ''}`, 'aria-label': 'علامة', title: 'علّمها', onclick: () => ctx.run((b) => b.upsert('er.case', { id: c.id, star: !c.star })) }, icon('star', 18)),
      h('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'تعديل بيانات الحالة', onclick: () => caseBasicsForm(c) }, icon('edit', 18)),
    ),
    vals.length ? h('div', { class: 'er-vals' }, vals) : null,
    h('div', { class: 'small', text: ins }),
    due ? h('div', { class: `small ${due.cls === 'bad' ? 'neg' : 'muted'}`, text: due.text }) : null,
    actions,
    c.disp
      ? h('div', { class: 'banner ok small' }, h('span', { class: 'grow', text: `${dispAr(c.disp)} · ${T(c.disp.at, t)} — بعد ${D(diffMin(c.arrival, c.disp.at))}` }), btn('تعديل', () => dispositionForm(c)))
      : h('div', { class: 'btn-row compact' }, urgent && !full ? h('button', { type: 'button', class: 'btn small danger', text: `⚠︎ ${F.int(urgent)} تنبيه مهم`, onclick: () => ctx.nav(`#/er/case/${c.id}/now`) }) : null, full ? btn('المصير / إنهاء الحالة', () => quickDispSheet(c), 'primary') : null),
  );
}

export function erCaseScreen({ id, tab = 'now' }) {
  const s = ctx.state;
  const c = erCase(s, id);
  if (!c || c.archived) return { title: 'غير موجودة', body: empty('الحالة غير موجودة') };
  const cd = caseData(s, id);
  const t = now();
  const alerts = caseAlerts(s, id, t);
  const body = h('div', {});
  body.append(caseHead(c, cd, alerts, t, { full: tab === 'now' }));
  body.append(
    h(
      'div',
      { class: 'tabs-scroll' },
      chips(
        TABS.map(([v, l]) => ({ value: v, label: v === 'now' && alerts.some((a) => a.level === 'bad' || a.level === 'warn') ? `${l} ⚠︎` : l })),
        tab,
        (v) => ctx.nav(`#/er/case/${id}/${v}`),
      ),
    ),
  );
  const T_ = { now: nowTab, labs: labsTab, tx: txTab, cause: causeTab, ticket: ticketTab, consults: consultsTab, text: textTab }[tab] || nowTab;
  body.append(T_(c, cd, alerts, t));
  const p = cd.p;
  const sub = [isNum(c.age) ? `${F.int(c.age)} سنة` : '', p?.sex === 'F' ? 'أنثى' : 'ذكر', `وصل ${T(c.arrival, t)}`, c.disp ? '' : `من ${D(diffMin(c.arrival, t))}`].filter(Boolean).join(' · ');
  const fab = { consults: ['عرض', () => consultForm(c)], cause: ['الأسباب', () => causeForm(c)] }[tab];
  return { title: p?.name || 'حالة', subtitle: sub, body, fab: fab ? { label: fab[0], onclick: fab[1] } : null };
}

// ----- دلوقتي -----
function alertCards(alerts) {
  return alerts.map((a) => h('div', { class: `alert-card ${LV[a.level]}` }, h('div', { class: 'alert-head' }, badge(LV_AR[a.level], a.level === 'ok' ? 'ok' : a.level === 'info' ? 'info' : a.level), h('strong', { text: a.title })), h('div', { text: a.msg }), h('div', { class: 'ref', dir: 'ltr', text: a.ref })));
}

function milestonesCard(c, cd, t) {
  return h(
    'div',
    { class: 'card ms-card' },
    h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: 'الأوقات المهمة' }), h('span', { class: 'small muted', text: 'من الوصول' })),
    cd.milestones.map((m) => {
      const val = m.at ? `${T(m.at, t)} (${D(m.fromArrival)})` : '—';
      const actions =
        m.id === 'left'
          ? null
          : m.suggested && !m.confirmed
            ? h('div', { class: 'btn-row compact' }, btn('تأكيد', () => confirmMilestone(c, m), 'primary'), btn('تعديل', () => milestoneForm(c, m)))
            : btn(m.confirmed ? 'تعديل' : 'سجّل', () => milestoneForm(c, m));
      return h('div', { class: `ms ${m.confirmed ? 'conf' : m.suggested ? 'sug' : ''}` }, h('div', { class: 'grow' }, h('div', { text: m.ar }), h('div', { class: 'small muted', text: m.confirmed ? `${val} ✓` : m.suggested ? `مقترح: ${val}` : val })), actions);
    }),
  );
}

function timeline(c, cd, t) {
  const items = [...cd.entries].reverse();
  if (!items.length) return empty('لسه مفيش قيود — استخدم الأزرار فوق');
  return list(
    items.map((e) => {
      const d = describeEntry(ctx.state, e);
      return row({ title: ux(d.title), subtitle: ux(d.sub), value: T(`${e.date}T${e.time}`, t), onclick: () => openEntry(c, e) });
    }),
  );
}

function nowTab(c, cd, alerts, t) {
  const box = h('div', {});
  if (alerts.length) box.append(h('div', { class: 'alerts-preview' }, alertCards(alerts)));
  else if (cd.open) box.append(h('div', { class: 'banner ok small', text: 'مفيش تنبيهات دلوقتي.' }));
  box.append(milestonesCard(c, cd, t));
  if (c.weird) box.append(h('div', { class: 'banner info small', text: `⭐ ${c.weird}` }));
  box.append(sectionTitle('اللي اتعمل'), timeline(c, cd, t));
  return box;
}

// ----- القيم -----
function vbgTable(c, cd, t) {
  const cols = ['ph', 'pco2', 'hco3', 'na', 'k', 'cl', 'glu', 'lac', 'beecf'];
  const used = cols.filter((k) => cd.vbgs.some((x) => isNum(k === 'hco3' ? x.d.hco3 : x.v[k])));
  const dcols = [
    ['ag', 'AG'],
    ['naCorr', 'Na corr'],
    ['osm', 'Osm'],
  ].filter(([dk]) => cd.vbgs.some((x) => isNum(x.d[dk])));
  const tb = h('tbody', {});
  for (const x of cd.vbgs) {
    const cells = used.map((k) => {
      const v = k === 'hco3' ? x.d.hco3 : x.v[k];
      const f = vf.get(k);
      return h('td', { class: `n num ${valCls(k, v) ? 'hi' : ''}`, text: isNum(v) ? F.num(v, f.dp) + (k === 'hco3' && x.d.hco3Calc ? '*' : '') : '' });
    });
    const extra = dcols.map(([dk]) => (isNum(x.d[dk]) ? F.int(x.d[dk]) : ''));
    tb.append(h('tr', { class: 'click', onclick: () => openEntry(c, x.e) }, h('td', { text: T(x.at, t) }), cells, extra.map((v) => h('td', { class: 'n num derived', text: v }))));
  }
  const head = h('tr', {}, h('th', { text: 'Time' }), used.map((k) => h('th', { class: 'n', text: vf.get(k).label })), dcols.map(([, l]) => h('th', { class: 'n', text: l })));
  return h('div', { class: 'table-wrap', dir: 'ltr' }, h('table', { class: 'report vbg-table' }, h('thead', {}, head), tb));
}

function labsTab(c, cd, alerts, t) {
  const box = h('div', {});
  const gpts = cd.glucose.filter((g) => isNum(g.v)).map((g) => ({ x: g.at, y: g.v, cls: g.v < 70 ? 'flag' : '' }));
  box.append(sectionTitle('السكر', btn('+ سكر', () => glucoseForm(c))));
  if (gpts.length) box.append(lineChart({ series: [{ points: gpts }], lines: [{ y: 250 }, { y: 70, cls: 'low' }], dp: 0, time: true, title: 'السكر' }));
  if (cd.glucose.length) {
    const rows = [];
    let prev = null;
    for (const g of cd.glucose) {
      const d = prev && isNum(prev.v) && isNum(g.v) && diffMin(prev.at, g.at) > 0 ? ((g.v - prev.v) / diffMin(prev.at, g.at)) * 60 : null;
      rows.push({ g, d });
      if (isNum(g.v)) prev = g;
    }
    box.append(
      list(
        rows.reverse().map(({ g, d }) =>
          row({
            title: g.hi ? 'HI' : g.lo ? 'LO' : ux(`${F.int(g.v)} mg/dL`),
            subtitle: [g.src === 'vbg' ? 'من الـ VBG' : g.src === 'lab' ? 'معمل' : g.src === 'triage' ? 'RBS (Triage)' : 'جهاز', d !== null ? `${d <= 0 ? 'نازل' : 'طالع'} ${F.int(Math.abs(d))}/س` : ''].filter(Boolean).join(' · '),
            value: T(g.at, t),
            valueClass: g.lo || (isNum(g.v) && g.v < 70) ? 'neg' : '',
            onclick: g.e ? () => openEntry(c, g.e) : null,
          }),
        ),
      ),
    );
  } else box.append(empty('مفيش قراءات سكر'));
  box.append(sectionTitle('VBG', btn('+ VBG', () => vbgForm(c))));
  if (cd.vbgs.length) {
    box.append(vbgTable(c, cd, t));
    box.append(h('div', { class: 'small muted', text: '* HCO3 محسوب من pH و pCO2. AG محتاج Cl. دوس على الصف للتعديل.' }));
    for (const [k, label, band] of [
      ['ph', 'pH', { lo: 7.3, hi: 7.45 }],
      ['hco3', 'HCO3', { lo: 18, hi: 29 }],
      ['k', 'K', { lo: 3.5, hi: 5.1 }],
    ]) {
      const pts = cd.vbgs.map((x) => ({ x: x.at, y: k === 'hco3' ? x.d.hco3 : x.v[k] })).filter((p) => isNum(p.y));
      if (pts.length >= 2) box.append(h('div', { class: 'small muted', text: label }), lineChart({ series: [{ points: pts }], band, dp: k === 'ph' ? 2 : 1, time: true, title: label }));
    }
  } else box.append(empty('مفيش VBG'));
  box.append(sectionTitle('الكيتونات', btn('+ كيتونات', () => ketonesForm(c))));
  box.append(cd.ketones.length ? list([...cd.ketones].reverse().map((k) => row({ title: [isNum(k.bhb) ? `BHB ${F.num(k.bhb)}` : '', k.urine ? `Urine ${URINE_KETONES.find((u) => u.v === k.urine)?.l}` : ''].filter(Boolean).join(' · '), value: T(k.at, t), onclick: () => openEntry(c, k.e) }))) : empty('مفيش قراءات'));
  const vit = cd.vitals.filter((v) => !v.arrival);
  if (vit.length) box.append(sectionTitle('العلامات الحيوية'), list([...vit].reverse().map((v) => row({ title: ux(describeEntry(ctx.state, v.e).sub), value: T(v.at, t), onclick: () => openEntry(c, v.e) }))));
  return box;
}

// ----- العلاج -----
function txTab(c, cd, alerts, t) {
  const box = h('div', {});
  const tot = totalsUntil(cd, t);
  box.append(h('div', { class: 'stats' }, stat('إنسولين لحد دلوقتي', ux(`≈ ${F.int(tot.insulin)} U`)), stat('محاليل لحد دلوقتي', ux(`≈ ${F.int(tot.fluids)} ml`))));
  box.append(sectionTitle('الإنسولين', btn('+ إنسولين', () => insulinForm(c))));
  if (cd.ivRunning && cd.open) box.append(h('div', { class: 'btn-row compact' }, btn('تغيير المعدل', () => insulinForm(c, null, { route: 'iv' })), btn('وقف الـ IV', () => insulinForm(c, null, { route: 'stop' }), 'danger')));
  const ins = [
    ...cd.segments.map((sg) => ({ at: sg.from, e: sg.e, title: `IV ${sg.e.mode === 'drops' ? `${F.num(sg.e.drops)} نقطة/د` : sg.e.mode === 'mlh' ? `${F.num(sg.e.mlh)} ml/h` : `القزازة في ${F.num(sg.e.hours)} س`}${isNum(sg.r.uh) ? ` = ${F.num(sg.r.uh)} U/h` : ''}`, sub: `${F.num(sg.e.units)} U في ${F.int(sg.e.vol)} ml${isNum(sg.r.mlh) ? ` · ${F.num(sg.r.mlh)} ml/h` : ''}${isNum(sg.r.ukgh) ? ` · ${F.num(sg.r.ukgh, 2)} U/kg/h` : ''} · ${sg.to ? `لحد ${T(sg.to, t)} (${D(diffMin(sg.from, sg.to))})` : `شغال (${D(diffMin(sg.from, t))})`}` })),
    ...cd.doses.map((d) => ({ at: d.at, e: d.e, title: `${INSULIN_ROUTES.find((r) => r.v === d.route)?.ar} ${F.num(d.dose)} U`, sub: [d.type || '', isNum(cd.weight) ? `${F.num(d.dose / cd.weight, 2)} U/kg` : ''].filter(Boolean).join(' · ') })),
    ...cd.entries.filter((e) => e.kind === 'er.insulin' && e.route === 'stop').map((e) => ({ at: `${e.date}T${e.time}`, e, title: 'وقف الـ IV', sub: e.reason || '' })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  box.append(ins.length ? list(ins.map((x) => row({ title: ux(x.title), subtitle: ux(x.sub), value: T(x.at, t), onclick: () => openEntry(c, x.e) }))) : empty('مفيش إنسولين'));
  box.append(sectionTitle('المحاليل', btn('+ محلول', () => fluidForm(c))));
  const act = new Set(activeFluids(cd, t).map((f) => f.e.id));
  box.append(
    cd.fluids.length
      ? list(
          [...cd.fluids].reverse().map((f) =>
            row({
              title: ux(`${f.name} ${F.int(f.e.vol)} ml`),
              subtitle: ux(`في ${F.num(f.e.hours, 2)} س${isNum(f.mlh) ? ` = ${F.int(f.mlh)} ml/h ≈ ${F.int(f.dpm)} نقطة/د` : ''}${f.e.add ? ` + ${f.e.add}` : ''}`),
              value: T(f.at, t),
              badge: act.has(f.e.id) ? badge('شغال', 'ok') : null,
              onclick: () => openEntry(c, f.e),
            }),
          ),
        )
      : empty('مفيش محاليل'),
  );
  box.append(sectionTitle('أدوية مرة واحدة', btn('+ دوا', () => medForm(c))));
  box.append(cd.meds.length ? list([...cd.meds].reverse().map((m) => row({ title: m.e.name, subtitle: ux(describeEntry(ctx.state, m.e).sub), value: T(m.at, t), onclick: () => openEntry(c, m.e) }))) : empty('مفيش أدوية'));
  return box;
}

// ----- السبب -----
function causeTab(c, cd) {
  const box = h('div', {});
  const dm = dmText(c);
  box.append(card(h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: 'السكر' }), btn('تعديل', () => causeForm(c))), h('div', { dir: 'ltr', class: 'ltr-text', text: dm || '—' })));
  const fs = (c.factors || []).map((f) => factorText(ctx.state, f)).filter(Boolean);
  box.append(
    card(
      h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: 'Predisposing factors' }), btn(fs.length ? 'تعديل' : 'اختار', () => causeForm(c), fs.length ? '' : 'primary')),
      fs.length || c.factorsNote ? h('ul', { class: 'ltr-list', dir: 'ltr' }, fs.map((x) => h('li', { text: x })), c.factorsNote ? h('li', { text: c.factorsNote }) : null) : h('div', { class: 'muted', text: 'لسه ما اتحددش' }),
    ),
  );
  const como = (c.comorb || []).length || c.comorbNote;
  box.append(card(h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: 'Comorbidity' }), btn('تعديل', () => caseBasicsForm(c))), h('div', { dir: 'ltr', class: 'ltr-text', text: como ? [...(c.comorb || []), c.comorbNote].filter(Boolean).join(', ') : '—' })));
  if (cd.before.length)
    box.append(
      sectionTitle(`دخل قبل كده (${F.int(cd.before.length)})`),
      list(cd.before.map((x) => row({ title: `${F.date(x.arrival.slice(0, 10))} — ${x.dx.map(dxAr).join(' + ')}`, subtitle: (x.factors || []).map((f) => factorText(ctx.state, f)).join('; '), dir: null, onclick: () => ctx.nav(`#/er/case/${x.id}`) }))),
    );
  return box;
}

// ----- التذكرة -----
const PART_OF = { id: 'triage', vitals: 'triage', cc: 'history', hpi: 'history', past: 'past', habits: 'past', exam: 'exam', dx: 'dx' };
function ticketTab(c) {
  const box = h('div', {});
  box.append(
    h('div', { class: 'small muted', text: 'التذكرة بالحاجات اللي اتكتبت بس، بنفس ترتيب الورقة.' }),
    h(
      'div',
      { class: 'btn-row compact wrap' },
      [
        ['Triage + Vitals', 'triage'],
        ['الشكوى والقصة', 'history'],
        ['التاريخ والعادات', 'past'],
        ['الكشف', 'exam'],
        ['التشخيص', 'dx'],
      ].map(([l, p]) => btn(l, () => ticketForm(c, p))),
    ),
  );
  for (const sec of ticketView(ctx.state, c.id)) {
    const part = PART_OF[sec.id];
    const head = h('div', { class: 'label-row' }, h('span', { class: 'lbl', dir: 'ltr', text: sec.title }), part ? btn('تعديل', () => ticketForm(c, part)) : sec.id === 'consults' ? btn('العروض', () => ctx.nav(`#/er/case/${c.id}/consults`)) : sec.id === 'once' || sec.id === 'fluids' ? btn('العلاج', () => ctx.nav(`#/er/case/${c.id}/tx`)) : null);
    const content = [];
    for (const [k, v] of sec.rows) content.push(k ? h('div', { class: 'tk-row', dir: 'ltr' }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v })) : h('div', { class: 'tk-text', dir: 'ltr', text: v }));
    if (sec.table && sec.table.rows.length) content.push(h('div', { class: 'table-wrap', dir: 'ltr' }, h('table', { class: 'report' }, h('thead', {}, h('tr', {}, sec.table.cols.map((x) => h('th', { text: x })))), h('tbody', {}, sec.table.rows.map((r) => h('tr', {}, r.map((x) => h('td', { text: x }))))))));
    box.append(h('div', { class: 'card ticket-sec' }, head, content));
  }
  return box;
}

// ----- العروض والحجز -----
function consultsTab(c, cd, alerts, t) {
  const s = ctx.state;
  const box = h('div', {});
  box.append(sectionTitle('العروض', btn('+ عرض', () => consultForm(c))));
  if (!cd.consults.length) box.append(empty('مفيش عروض'));
  for (const k of cd.consults) {
    const sp = erSpecialtiesMap(s).get(k.spec);
    const lines = [
      k.written ? '✓ اتكتب في التذكرة' : '✗ لسه ما اتكتبش في التذكرة',
      k.notifiedAt ? `اتبلغ ${k.notifiedTo || ''} ${T(k.notifiedAt, t)}`.replace(/\s+/g, ' ') : 'لسه ما اتبلغش',
      k.replied ? `اترد: ${k.repliedBy || ''} ${k.repliedAt ? T(k.repliedAt, t) : ''}`.replace(/\s+/g, ' ') : k.notifiedAt ? `مستني رد من ${D(diffMin(k.notifiedAt, t))}` : '',
    ].filter(Boolean);
    box.append(
      h(
        'button',
        { type: 'button', class: `card consult ${k.replied ? 'done' : k.notifiedAt ? 'wait' : ''}`, onclick: () => consultForm(c, k) },
        h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: sp?.ar || k.spec }), h('span', { class: 'small muted', dir: 'ltr', text: [CONSULT_KINDS.find((x) => x.v === (k.kind || 'consult'))?.en, CONSULT_PRIO.find((x) => x.v === k.prio)?.en].filter(Boolean).join(' · ') })),
        k.reason ? h('div', { text: k.reason }) : null,
        lines.map((l) => h('div', { class: 'small', text: l })),
        k.report ? h('div', { class: 'small muted', text: k.report }) : null,
      ),
    );
  }
  box.append(sectionTitle('التنسيق والحجز'));
  box.append(
    list(
      ER_FLAGS.map((f) => {
        const x = c.flags?.[f.id];
        return row({ title: f.ar, subtitle: x ? [x.who || '', x.at ? T(x.at, t) : '', x.code ? `كود ${x.code}` : '', x.note || ''].filter(Boolean).join(' · ') : 'مش محتاج', badge: x ? badge(x.st === 'done' ? 'اتعمل' : 'محتاج', x.st === 'done' ? 'ok' : 'warn') : null, onclick: () => flagForm(c, f.id) });
      }),
    ),
  );
  box.append(sectionTitle('فيه حاجة غريبة؟'));
  box.append(
    h('button', { type: 'button', class: 'card weird', onclick: () => weirdForm(c) }, h('div', { text: c.weird || 'دوس واكتب أي حاجة غريبة أو مهمة ترجعلها' }), c.star ? h('div', { class: 'small', text: '★ متعلّمة' }) : null),
  );
  box.append(sectionTitle('المصير'));
  box.append(list(row({ title: c.disp ? dispAr(c.disp) : 'لسه في الاستقبال', subtitle: c.disp ? [T(c.disp.at, t), c.disp.note || ''].filter(Boolean).join(' · ') : 'دوس لإنهاء الحالة', onclick: () => (c.disp ? dispositionForm(c) : quickDispSheet(c)) })));
  return box;
}

function weirdForm(c) {
  openSheet('حاجة غريبة / مهمة', (body, close) => {
    const err = errorBox();
    const text = textArea(c.weird || '', '', 4);
    const star = checkbox('★ علّم الحالة علشان ترجعلها', !!c.star);
    body.append(
      field('اكتب', text),
      star,
      err,
      saveButton(
        'حفظ',
        async () => {
          await ctx.run((b) => b.upsert('er.case', { id: c.id, weird: text.value.trim() || null, star: star.input.checked }));
          close();
        },
        err,
      ),
    );
  });
}

// ----- النص -----
function textTab(c) {
  const st = erSettings(ctx.state);
  const box = h('div', {});
  let withName = !!st.textName;
  const pre = h('div', {});
  const get = () => caseTextEn(ctx.state, c.id, { now: now(), withName });
  const draw = () => {
    clear(pre);
    pre.append(textBox(get()));
  };
  const nm = checkbox('بالاسم', withName);
  nm.input.addEventListener('change', () => {
    withName = nm.input.checked;
    draw();
  });
  draw();
  box.append(h('div', { class: 'small muted', text: 'نص إنجليزي للواتساب أو للعرض — من غير اسم إلا لو علّمت.' }), nm, textActions(get, { title: 'ER case' }), pre);
  return box;
}

// ================= مرضى الاستقبال =================
export function erPatientsScreen() {
  const s = ctx.state;
  const today = ctx.today();
  const search = h('input', { class: 'search', type: 'search', placeholder: 'بحث بالاسم…', 'aria-label': 'بحث' });
  const box = h('div', {});
  const all = listEntities(s, 'er.patient')
    .map((p) => ({ p, cases: patientCases(s, p.id) }))
    .sort((a, b) => ((a.cases.at(-1)?.arrival || '') < (b.cases.at(-1)?.arrival || '') ? 1 : -1));
  const render = () => {
    clear(box);
    const q = search.value.trim();
    const shown = q ? findErPatients(s, q, { limit: 100 }).map((p) => ({ p, cases: patientCases(s, p.id) })) : all.slice(0, 200);
    box.append(
      shown.length
        ? list(
            shown.map(({ p, cases }) =>
              row({
                title: p.name,
                subtitle: [ageNow(p, today) !== null ? `${F.int(ageNow(p, today))} سنة` : '', p.sex === 'F' ? 'أنثى' : 'ذكر', cases.length ? `آخر دخول ${F.date(cases.at(-1).arrival.slice(0, 10))} (${cases.at(-1).dx.map(dxAr).join(' + ')})` : ''].filter(Boolean).join(' · '),
                value: F.int(cases.length),
                onclick: () => ctx.nav(`#/er/patient/${p.id}`),
              }),
            ),
          )
        : empty(q ? 'مفيش حد بالاسم ده' : 'لسه مفيش مرضى استقبال'),
    );
  };
  search.addEventListener('input', render);
  render();
  return { title: 'مرضى الاستقبال', subtitle: 'قائمة منفصلة عن مرضى العيادة', body: h('div', {}, search, box) };
}

export function erPatientScreen({ id }) {
  const s = ctx.state;
  const p = erPatient(s, id);
  if (!p) return { title: 'غير موجود', body: empty('المريض غير موجود') };
  const cases = [...patientCases(s, id)].reverse();
  const t = now();
  const body = h(
    'div',
    {},
    card(
      h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: p.name }), btn('تعديل', () => erPatientForm(p))),
      h('div', { class: 'small muted', text: [ageNow(p, ctx.today()) !== null ? `${F.int(ageNow(p, ctx.today()))} سنة` : '', p.sex === 'F' ? 'أنثى' : 'ذكر', `دخل ${F.int(cases.length)} مرة`].filter(Boolean).join(' · ') }),
      h('div', { class: 'btn-row compact' }, btn('حالة جديدة لنفس المريض', () => newCaseForm({ patient: p }), 'primary')),
    ),
    sectionTitle('الدخلات'),
    cases.length ? list(cases.map((c) => caseRow(c, t))) : empty('مفيش دخلات'),
  );
  return { title: p.name, body };
}

// ================= الشيفتات =================
export function erShiftsScreen() {
  const s = ctx.state;
  const all = shifts(s);
  const body = all.length
    ? list(
        all.map((sh) => {
          const cs = shiftCases(s, sh.id);
          return row({ title: `${F.date(sh.start.slice(0, 10))} ${F.digits(sh.start.slice(11, 16))} → ${sh.end ? F.digits(sh.end.slice(11, 16)) : 'شغال'}`, subtitle: `${F.int(cs.length)} حالة${sh.note ? ` · ${sh.note}` : ''}`, badge: sh.end ? null : badge('مفتوح', 'ok'), onclick: () => ctx.nav(`#/er/shift/${sh.id}`) });
        }),
      )
    : empty('لسه مفيش شيفتات');
  const del = deletedShifts(s);
  if (!del.length) return { title: 'الشيفتات', body };
  const wrap = h('div', {}, body);
  wrap.append(
    h(
      'details',
      { class: 'more' },
      h('summary', { text: `الشيفتات الممسوحة (${F.int(del.length)})` }),
      list(
        del.map(({ sh, cases }) =>
          row({
            title: `${F.date(sh.start.slice(0, 10))} ${F.digits(sh.start.slice(11, 16))} → ${sh.end ? F.digits(sh.end.slice(11, 16)) : '—'}`,
            subtitle: `${F.int(cases)} حالة${sh.note ? ` · ${sh.note}` : ''}`,
            end: btn('رجّعه', async () => {
              try {
                await ctx.run((b) => restoreShift(b, sh.id));
                toast('الشيفت رجع');
              } catch (e) {
                toast(e.message, 'bad');
              }
            }),
          }),
        ),
      ),
    ),
  );
  return { title: 'الشيفتات', body: wrap };
}

export function erShiftScreen({ id }) {
  const s = ctx.state;
  const sh = s.entities.get('er.shift')?.get(id);
  if (!sh) return { title: 'غير موجود', body: empty('الشيفت غير موجود') };
  if (sh.archived) {
    const n = deletedShifts(s).find((x) => x.sh.id === id)?.cases || 0;
    return {
      title: 'شيفت ممسوح',
      body: card(
        h('div', { class: 'lbl', text: `الشيفت ده ممسوح (${F.int(n)} حالة)` }),
        h('div', { class: 'small muted', text: 'مش داخل في القوايم ولا الإحصائيات.' }),
        h(
          'div',
          { class: 'btn-row compact' },
          btn('رجّعه', async () => {
            try {
              await ctx.run((b) => restoreShift(b, id));
              toast('الشيفت رجع');
            } catch (e) {
              toast(e.message, 'bad');
            }
          }, 'primary'),
        ),
      ),
    };
  }
  const t = now();
  const cs = shiftCases(s, id);
  const body = h(
    'div',
    {},
    card(h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: `${F.date(sh.start.slice(0, 10))} ${F.digits(sh.start.slice(11, 16))} → ${sh.end ? T(sh.end, sh.start) : 'شغال'}` }), btn('تعديل', () => shiftEditForm(sh))), sh.end ? h('div', { class: 'small muted', text: `المدة ${D(diffMin(sh.start, sh.end))}` }) : null, h('div', { class: 'btn-row compact' }, btn('ورقة التسليم', () => handoverSheet(sh), 'primary'))),
    sectionTitle(`الحالات (${F.int(cs.length)})`),
    cs.length ? list(cs.map((c) => caseRow(c, t))) : empty('مفيش حالات'),
    h('div', { class: 'btn-row' }, btn('مسح الشيفت', () => deleteShiftFlow(sh, { after: () => ctx.nav('#/er/shifts') }), 'danger')),
  );
  return { title: 'شيفت', body };
}

// ================= الإحصائيات =================
const minTxt = (m) => (m === null ? '—' : D(m));
export function erStatsScreen({ ym = null } = {}) {
  const s = ctx.state;
  const months = erMonths(s);
  if (!months.length) return { title: 'إحصائيات الاستقبال', body: empty('لسه مفيش حالات') };
  const cur = ym && months.some((m) => m.ym === ym) ? ym : months[0].ym;
  const st = monthStats(s, cur);
  const body = h('div', {});
  body.append(
    h(
      'div',
      { class: 'tabs-scroll' },
      chips(
        months.map((m) => ({ value: m.ym, label: `${F.month(m.ym)} (${F.int(m.n)})` })),
        cur,
        (v) => ctx.nav(`#/er/stats/${v}`),
      ),
    ),
  );
  body.append(h('div', { class: 'stats' }, stat('الحالات', F.int(st.total)), stat('في الشيفت', st.perShift === null ? '—' : F.num(st.perShift), { hint: `${F.int(st.shifts)} شيفت` }), stat(`رجعوا خلال ${F.int(st.readmitDays)} يوم`, F.int(st.readmit)), stat('DKA شديدة', F.int(st.severe))));
  body.append(sectionTitle('التشخيص'), list(st.byDx.map((x) => row({ title: x.dx?.ar || x.id, value: F.int(x.n) }))));
  body.append(sectionTitle('أشهر الأسباب'), st.factors.length ? list(st.factors.slice(0, 15).map((x) => row({ title: x.f?.ar || x.id, subtitle: ER_FACTOR_GROUPS.find((g) => g.id === x.f?.g)?.ar || '', value: F.int(x.n) }))) : empty('مفيش أسباب متسجلة'));
  body.append(sectionTitle('الأوقات من الوصول (متوسط · وسيط)'), list(st.times.filter((x) => x.n).map((x) => row({ title: x.ar, subtitle: `${F.int(x.n)} حالة · أقل ${minTxt(x.min)} · أكتر ${minTxt(x.max)}`, value: `${minTxt(x.mean)} · ${minTxt(x.median)}` }))));
  body.append(sectionTitle('المصير'), st.disp.length ? list(st.disp.map((x) => row({ title: x.d?.ar || x.id, value: F.int(x.n) }))) : empty('—'), st.open ? h('div', { class: 'small muted', text: `${F.int(st.open)} حالة لسه مفتوحة` }) : null);
  body.append(sectionTitle('الإنسولين'), list(row({ title: 'IV بالنقط', value: F.int(st.routes.iv) }), row({ title: 'IM', value: F.int(st.routes.im) })));
  return { title: 'إحصائيات الاستقبال', subtitle: F.month(cur), body };
}

// ================= الإعدادات =================
const listText = (a) => (a || []).join('، ');
const parseList = (s) =>
  normalizeDigits(s)
    .split(/[,،;]+/)
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x) && x > 0);

export function erSettingsScreen() {
  const s = ctx.state;
  const st = erSettings(s);
  const body = h('div', {});
  const numSetting = (label, key, hint = '', { min = 1, max = 100000 } = {}) => {
    const el = numInput(st[key]);
    el.addEventListener('change', () => {
      const v = el.num();
      if (isNum(v) && v >= min && v <= max) setS(`er.${key}`, v);
      else toast(`${label}: رقم غير صالح`, 'bad');
    });
    return field(label, el, hint);
  };
  const listSetting = (label, key, hint) => {
    const el = textInput(listText(st[key]), '');
    el.dir = 'ltr';
    el.addEventListener('change', () => {
      const v = parseList(el.value);
      if (v.length) setS(`er.${key}`, v);
      else toast('اكتب أرقام مفصولة بفاصلة', 'bad');
    });
    return field(label, el, hint);
  };
  const dfs = [...new Set([...DROP_FACTORS, st.df])].sort((a, b) => a - b);
  const df = segmented(
    dfs.map((x) => ({ value: x, label: String(x) })),
    st.df,
    (v) => setS('er.df', v),
  );
  const textName = checkbox('النص الإنجليزي للحالة فيه اسم المريض افتراضياً', !!st.textName);
  textName.input.addEventListener('change', () => setS('er.textName', textName.input.checked));
  body.append(
    sectionTitle('المحاليل والإنسولين'),
    card(
      field('نقط جهاز المحلول الافتراضي (نقطة/ml)', df, 'يتغير لكل حالة من بياناتها'),
      numSetting('وحدات الإنسولين في المحلول (أول مرة)', 'bagUnits', '', { max: 1000 }),
      numSetting('حجم محلول الإنسولين (ml)', 'bagVol', '', { min: 10, max: 2000 }),
      listSetting('اقتراحات IV بالوزن (U/kg/h)', 'sugIv', 'مثلاً 0.05، 0.1، 0.14'),
      listSetting('اقتراحات IM بالوزن (U/kg)', 'sugIm', 'مثلاً 0.1، 0.2'),
      listSetting('اقتراحات IV bolus بالوزن (U/kg)', 'sugIvb', 'مثلاً 0.1'),
    ),
    sectionTitle('مواعيد قياس السكر (دقيقة)'),
    card(h('div', { class: 'grid3' }, numSetting('مع IV', 'ivEvery', '', { min: 10, max: 720 }), numSetting('مع IM', 'imEvery', '', { min: 10, max: 720 }), numSetting('هبوط', 'hypoEvery', '', { min: 10, max: 720 }))),
    sectionTitle('تاني'),
    card(numSetting('«سبق حجز المريض خلال» كام يوم', 'readmitDays', '', { min: 1, max: 365 }), textName),
    sectionTitle('التنبيهات'),
    rulesCards(),
    sectionTitle('القوائم السريعة'),
    list(
      row({ title: 'الأسباب المؤدية', subtitle: `${F.int([...erFactorsMap(s).values()].filter((x) => !x.hidden).length)} ظاهر`, onclick: () => ctx.nav('#/er/lists/factor') }),
      row({ title: 'الأدوية (مرة واحدة)', subtitle: `${F.int([...erDrugsMap(s).values()].filter((x) => !x.hidden).length)} ظاهر`, onclick: () => ctx.nav('#/er/lists/drug') }),
      row({ title: 'المحاليل', subtitle: `${F.int([...erFluidsMap(s).values()].filter((x) => !x.hidden).length)} ظاهر`, onclick: () => ctx.nav('#/er/lists/fluid') }),
      row({ title: 'تخصصات العروض', subtitle: `${F.int([...erSpecialtiesMap(s).values()].filter((x) => !x.hidden).length)} ظاهر`, onclick: () => ctx.nav('#/er/lists/specialty') }),
    ),
    h('div', { class: 'btn-row compact' }, btn('رجّع الإعدادات الافتراضية', async () => ctx.run((b) => Object.keys(ER_DEFAULTS).forEach((k) => s.settings[`er.${k}`] != null && b.dispatch('settings.set', { key: `er.${k}`, value: null }))))),
  );
  return { title: 'إعدادات الاستقبال', body };
}

function rulesCards() {
  const s = ctx.state;
  return [...erRulesMap(s).values()].map((r) => {
    const en = checkbox(r.title, r.enabled);
    en.input.addEventListener('change', () => ctx.run((b) => b.upsert('er.rule', { id: r.id, enabled: en.input.checked, params: r.params })));
    const ins = new Map();
    const params = Object.entries(r.params || {}).map(([k, v]) => {
      const el = numInput(v);
      ins.set(k, el);
      return field(ER_RULE_PARAMS_AR[k] || k, el);
    });
    const err = errorBox();
    return h(
      'div',
      { class: `card rule-card ${r.enabled ? '' : 'off'}` },
      en,
      params.length ? h('div', { class: 'grid3' }, params) : null,
      h('div', { class: 'small muted', dir: 'ltr', text: r.ref }),
      err,
      params.length
        ? h(
            'div',
            { class: 'btn-row compact' },
            btn('حفظ الأرقام', async () => {
              const p = {};
              for (const [k, el] of ins) {
                const v = el.num();
                if (!isNum(v)) return err.show(`${ER_RULE_PARAMS_AR[k] || k}: رقم غير صالح`);
                p[k] = v;
              }
              err.show('');
              await ctx.run((b) => b.upsert('er.rule', { id: r.id, enabled: r.enabled, params: p }));
              toast('اتحفظ');
            }),
            r.edited ? btn('الافتراضي', () => ctx.run((b) => b.upsert('er.rule', { id: r.id, enabled: true, params: r.defaults }))) : null,
          )
        : null,
    );
  });
}

// ----- القوائم السريعة -----
const LISTS = {
  factor: { title: 'الأسباب المؤدية', kind: 'er.factor', map: erFactorsMap, label: (x) => x.ar, sub: (x) => [ER_FACTOR_GROUPS.find((g) => g.id === x.g)?.ar, x.en].filter(Boolean).join(' · ') },
  drug: { title: 'الأدوية (مرة واحدة)', kind: 'er.drug', map: erDrugsMap, label: (x) => x.name, sub: (x) => [x.dose !== undefined && x.dose !== null ? `${x.dose} ${x.unit || ''}` : '', x.route || ''].filter(Boolean).join(' · ') },
  fluid: { title: 'المحاليل', kind: 'er.fluid', map: erFluidsMap, label: (x) => x.name, sub: (x) => ux([x.vol ? `${x.vol} ml` : '', x.dex ? 'فيه جلوكوز' : ''].filter(Boolean).join(' · ')) },
  specialty: { title: 'تخصصات العروض', kind: 'er.specialty', map: erSpecialtiesMap, label: (x) => x.ar, sub: (x) => x.en || '' },
};

export function erListScreen({ which }) {
  const L = LISTS[which];
  if (!L) return { title: 'غير موجود', body: empty('القائمة غير موجودة') };
  const items = [...L.map(ctx.state).values()];
  const body = h(
    'div',
    {},
    h('div', { class: 'small muted', text: 'المخفي ما بيظهرش في الاختيار السريع (والحالات القديمة ما بتتأثرش). اللي ضفته ممكن تخفيه بس.' }),
    list(
      items.map((x) =>
        row({
          title: L.label(x),
          subtitle: L.sub(x),
          badge: x.custom ? badge('مضاف', 'info') : null,
          end: h('button', { type: 'button', class: `btn small ${x.hidden ? 'primary' : ''}`, text: x.hidden ? 'إظهار' : 'إخفاء', onclick: () => ctx.run((b) => b.upsert(L.kind, { id: x.id, archived: !x.hidden })) }),
          cls: x.hidden ? 'voided' : '',
        }),
      ),
    ),
  );
  return { title: L.title, body, fab: { label: 'إضافة', onclick: () => addListItem(which) } };
}

function addListItem(which) {
  const L = LISTS[which];
  openSheet(`إضافة — ${L.title}`, (body, close) => {
    const err = errorBox();
    let read;
    if (which === 'factor') {
      const ar = textInput('', 'الاسم');
      const en = textInput('', 'English');
      en.dir = 'ltr';
      const g = segmented(
        ER_FACTOR_GROUPS.map((x) => ({ value: x.id, label: x.ar })),
        'life',
      );
      body.append(field('الاسم', ar), field('بالإنجليزي (للتذكرة والنص)', en), field('المجموعة', g));
      read = () => ({ ar: ar.value.trim(), en: en.value.trim() || null, g: g.value });
    } else if (which === 'drug') {
      const name = textInput('', 'الاسم');
      name.dir = 'ltr';
      const dose = numInput(null);
      const unit = textInput('mg', '');
      const route = textInput('IV', '');
      body.append(field('الدوا', name), h('div', { class: 'grid3' }, field('الجرعة', dose), field('الوحدة', unit), field('الطريقة', route)));
      read = () => ({ name: name.value.trim(), dose: dose.num(), unit: unit.value.trim() || null, route: route.value.trim() || null });
    } else if (which === 'fluid') {
      const name = textInput('', 'الاسم');
      name.dir = 'ltr';
      const vol = numInput(500);
      const dex = checkbox('فيه جلوكوز (dextrose)', false);
      body.append(field('المحلول', name), field('حجم القزازة (ml)', vol), dex);
      read = () => ({ name: name.value.trim(), vol: vol.num(), dex: dex.input.checked });
    } else {
      const ar = textInput('', 'الاسم');
      const en = textInput('', 'English');
      en.dir = 'ltr';
      body.append(field('التخصص', ar), field('بالإنجليزي', en));
      read = () => ({ ar: ar.value.trim(), en: en.value.trim() || null });
    }
    body.append(
      err,
      saveButton(
        'إضافة',
        async () => {
          const item = read();
          for (const [k, v] of Object.entries(item)) if (typeof v === 'number' && Number.isNaN(v)) throw new Error(`${k}: رقم غير صالح`);
          await ctx.run((b) => b.upsert(L.kind, item));
          close();
          toast('اتضاف');
        },
        err,
      ),
    );
  });
}

