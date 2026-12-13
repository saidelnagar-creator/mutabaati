// المخرجات النصية للاستقبال: التذكرة (الحاجات المكتوبة/الإيجابية بس، بترتيب ورقة MR-F-ER-001)،
// نص إنجليزي للحالة (واتساب/العرض)، وورقة التسليم آخر الشيفت. دوال خالصة.
import { CONSULT_KINDS, CONSULT_PRIO, DUR_UNITS, ER_COMORB, ER_DISPOSITIONS, ER_DM_STATUS, ER_DM_TX, ER_DM_TYPES, ER_DX, ER_FLAGS, EXAM_SYSTEMS, INSULIN_ROUTES, PAST_ITEMS, SC_TYPES, URINE_KETONES, VBG_FIELDS, VITALS } from '../../config/catalog/er.js';
import { erFactor, erSpecialty } from './catalog.js';
import { caseData, nextGlucose, totalsUntil } from './case.js';
import { caseAlerts } from './alerts.js';
import { openCases, shiftCases } from './data.js';
import { ivRate } from './insulin.js';
import { diffMin, durEn } from './time.js';
import { SEVERITY_EN } from './vbg.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const n = (x, dp = 1) => (isNum(x) ? String(Math.round(x * 10 ** dp) / 10 ** dp) : '');
const VF = new Map(VBG_FIELDS.map((f) => [f.k, f]));
const t = (dt) => (dt ? dt.slice(11, 16) : '');
const dmy = (dt) => (dt ? `${dt.slice(8, 10)}/${dt.slice(5, 7)}/${dt.slice(0, 4)}` : '');
const dtEn = (dt, ref = null) => (!dt ? '' : ref && ref.slice(0, 10) === dt.slice(0, 10) ? t(dt) : `${dt.slice(8, 10)}/${dt.slice(5, 7)} ${t(dt)}`);
const sexEn = (s) => (s === 'F' ? 'F' : 'M');
// نص حر ممكن يكون عربي جوه نص إنجليزي: يتعزل (FSI…PDI) علشان ما يقلبش ترتيب اللي جنبه (في التطبيق والواتساب).
export const iso = (x) => (x === null || x === undefined || x === '' ? '' : /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(String(x)) ? `\u2068${x}\u2069` : String(x));

// ---------- أجزاء مشتركة ----------
// المصير بالإنجليزي: النوع (+ بالتنسيق) — الجهة، المكان (كود التنسيق).
export function dispEn(d) {
  if (!d) return '';
  const x = ER_DISPOSITIONS.find((y) => y.id === d.type);
  const where = [d.to, d.place].filter(Boolean).map(iso).join(', ');
  return `${x?.en || d.type}${d.coord ? ' via coordination' : ''}${where ? ` — ${where}` : ''}${d.code ? ` (coordination code ${iso(d.code)})` : ''}`;
}

export function dxText(c, crisis = null, { en = true } = {}) {
  const parts = (c.dx || []).map((d) => {
    const x = ER_DX.find((y) => y.id === d);
    if (!x) return d;
    if (d === 'other' && c.dxNote) return iso(c.dxNote);
    return en ? x.en : x.ar;
  });
  const sev = crisis?.dka && crisis.severity ? ` (${SEVERITY_EN[crisis.severity]})` : '';
  return parts.join(' + ') + ((c.dx || []).some((d) => ['dka', 'mixed', 'edka'].includes(d)) ? sev : '');
}

export function durText(d, en = true) {
  if (!d || !isNum(d.n)) return '';
  const u = DUR_UNITS[d.u];
  if (!en) return `${n(d.n)} ${u?.ar || d.u}`;
  const unit = u?.en || d.u;
  return `${n(d.n)} ${unit}${d.n !== 1 && unit !== 'h' ? 's' : ''}`;
}

// سبب واحد بتفاصيله (إنجليزي للتذكرة والنص).
export function factorText(s, f) {
  const spec = erFactor(s, f.id);
  if (!spec) return '';
  const d = f.d || {};
  const bits = [];
  for (const x of spec.d || []) {
    const v = d[x.k];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (x.t === 'chips') {
      const lab = (val) => x.opts.find((o) => o.v === val)?.l || val;
      bits.push(Array.isArray(v) ? v.map(lab).join(', ') : lab(v));
    } else if (x.t === 'dur') bits.push(`~${durText(v)}`);
    else if (x.t === 'time') bits.push(`at ${v}`);
    else bits.push(iso(v));
  }
  if (d.note) bits.push(iso(d.note));
  const name = spec.en || iso(spec.ar);
  return bits.length ? `${name} (${bits.join('; ')})` : name;
}

export function dmText(c) {
  const dm = c.dm;
  if (!dm) return '';
  if (dm.status === 'none') return 'Not known diabetic';
  if (dm.status === 'new') return 'New-onset diabetes';
  const type = ER_DM_TYPES.find((x) => x.v === dm.type)?.en || 'Diabetic';
  const yrs = isNum(dm.years) ? ` for ${n(dm.years)} y` : '';
  const tx = (dm.tx || []).map((x) => ER_DM_TX.find((y) => y.v === x)?.en).filter(Boolean);
  return `Known ${type}${yrs}${tx.length ? ` on ${tx.join(' + ')}` : ''}${dm.regimen ? ` (${iso(dm.regimen)})` : ''}`;
}

export function vitalsText(v) {
  if (!v) return '';
  const out = [];
  if (isNum(v.gcs)) out.push(`GCS ${v.gcs}`);
  if (isNum(v.temp)) out.push(`T ${n(v.temp)}`);
  if (isNum(v.pulse)) out.push(`P ${v.pulse}`);
  if (isNum(v.sbp) || isNum(v.dbp)) out.push(`BP ${isNum(v.sbp) ? v.sbp : '?'}/${isNum(v.dbp) ? v.dbp : '?'}`);
  if (isNum(v.rr)) out.push(`RR ${v.rr}`);
  if (isNum(v.spo2)) out.push(`SpO2 ${v.spo2}%`);
  if (isNum(v.rbs)) out.push(`RBS ${v.rbs}`);
  return out.join(', ');
}

export function vbgText(x) {
  const v = x.v;
  const keys = ['ph', 'pco2', 'hco3', 'na', 'k', 'cl', 'glu', 'lac', 'beecf'];
  const out = [];
  for (const k of keys) {
    const val = k === 'hco3' ? x.d.hco3 : v[k];
    if (!isNum(val)) continue;
    const f = VF.get(k);
    out.push(`${f.label.replace(/[+-]$/, '').replace('++', '')} ${n(val, f.dp)}${k === 'hco3' && x.d.hco3Calc ? ' (calc)' : ''}`);
  }
  if (isNum(x.d.naCorr)) out.push(`corrected Na ${n(x.d.naCorr, 0)}`);
  if (isNum(x.d.ag)) out.push(`AG ${n(x.d.ag, 0)}`);
  if (isNum(x.d.osm)) out.push(`eff. Osm ${n(x.d.osm, 0)}`);
  return out.join(', ');
}

export function insulinText(e, { weight = null, df = null } = {}) {
  if (e.route === 'iv') {
    const r = ivRate(e, { weight, df });
    const rate = e.mode === 'drops' ? `${n(e.drops)} drops/min` : e.mode === 'mlh' ? `${n(e.mlh)} ml/h` : `over ${n(e.hours, 2)} h`;
    const eq = [isNum(r.mlh) && e.mode !== 'mlh' ? `${n(r.mlh)} ml/h` : '', isNum(r.uh) ? `${n(r.uh)} U/h` : '', isNum(r.ukgh) ? `${n(r.ukgh, 2)} U/kg/h` : ''].filter(Boolean).join(' = ');
    return `Regular insulin IV infusion ${n(e.units, 0)} U in ${n(e.vol, 0)} ml at ${rate}${eq ? ` (${eq})` : ''}`;
  }
  if (e.route === 'stop') return `IV insulin stopped${e.reason ? ` (${e.reason})` : ''}`;
  const type = e.type ? `${SC_TYPES.find((x) => x.v === e.type)?.en || e.type} ` : e.route === 'sc' ? '' : 'Regular ';
  return `${type}insulin ${n(e.dose)} U ${INSULIN_ROUTES.find((x) => x.v === e.route)?.en || e.route}`;
}

const pastLabel = (id) => PAST_ITEMS.find((x) => x.id === id)?.en || id;
const examLabel = (id) => EXAM_SYSTEMS.find((x) => x.id === id)?.en || id;

// HPI مقترح من البيانات (لو القصة مش مكتوبة).
export function suggestHpi(s, c) {
  const parts = [];
  const dm = dmText(c);
  if (dm) parts.push(dm + '.');
  const fs = (c.factors || []).map((f) => factorText(s, f)).filter(Boolean);
  if (fs.length) parts.push(`Precipitating: ${fs.join('; ')}.`);
  if (c.factorsNote) parts.push(iso(c.factorsNote));
  return parts.join(' ');
}

// ---------- التذكرة: أقسام فيها الحاجات المكتوبة بس ----------
// [{id, title, rows: [[label, value]] , table?: {cols, rows}}]
export function ticketView(s, caseId) {
  const cd = caseData(s, caseId);
  if (!cd) return [];
  const { c, p } = cd;
  const out = [];
  const sec = (id, title, rows = [], extra = {}) => {
    const r = rows.filter(([, v]) => v !== '' && v !== null && v !== undefined);
    if (r.length || extra.table?.rows.length) out.push({ id, title, rows: r, ...extra });
  };
  sec('id', 'Patient', [
    ['Name', p?.name || ''],
    ['Age', isNum(c.age) ? `${c.age} y` : ''],
    ['Sex', p ? (p.sex === 'F' ? 'Female' : 'Male') : ''],
    ['Arrival', `${dmy(c.arrival)} ${t(c.arrival)}`],
    ['Triage', [c.triage?.time || '', isNum(c.triage?.cat) ? `Category ${c.triage.cat}` : ''].filter(Boolean).join(' — ')],
  ]);
  sec(
    'vitals',
    'Vital signs',
    VITALS.filter((v) => isNum(c.vitals?.[v.k])).map((v) => [v.en, `${c.vitals[v.k]}${v.unit ? ' ' + v.unit : ''}`]),
  );
  sec('cc', 'Chief complaint', [['', c.complaint || '']]);
  sec('hpi', 'Present history', [['', c.hpi || suggestHpi(s, c)]]);
  const past = Object.entries(c.past || {})
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => [pastLabel(k), v || 'Yes']);
  if (c.dm && !c.past?.dm && c.dm.status === 'known') past.unshift(['Diabetes', dmText(c)]);
  sec('past', 'Past history', past);
  sec('habits', 'Habits / Family', [
    ['Habits', c.habits || ''],
    ['Family', c.family || ''],
  ]);
  const como = [...(c.comorb || []).map((x) => ER_COMORB.find((y) => y.id === x)?.en || x), iso(c.comorbNote)].filter(Boolean).join(', ');
  sec(
    'exam',
    'Physical findings',
    EXAM_SYSTEMS.filter((x) => c.exam?.[x.id]).map((x) => [examLabel(x.id), c.exam[x.id]]),
  );
  sec('dx', 'Provisional diagnosis', [
    ['', c.provisional || dxText(c, cd.crisis)],
    ['Comorbidity', como],
  ]);
  // العلاج مرة واحدة (Once only / pre-medication)
  sec('once', 'Once-only medications', [], {
    table: {
      cols: ['Medication', 'Dose', 'Route', 'Time'],
      rows: [...cd.meds.map((m) => [m.e.name, isNum(m.e.dose) ? `${n(m.e.dose, 2)} ${m.e.unit || ''}`.trim() : '', m.e.route || '', dtEn(m.at, c.arrival)]), ...cd.doses.map((d) => [`${d.type ? SC_TYPES.find((x) => x.v === d.type)?.en || d.type : 'Regular'} insulin`, `${n(d.dose)} U`, INSULIN_ROUTES.find((x) => x.v === d.route)?.en || d.route, dtEn(d.at, c.arrival)])].sort((a, b) => (a[3] < b[3] ? -1 : 1)),
    },
  });
  // المحاليل (Fluid infusion) + محلول الإنسولين
  sec('fluids', 'Fluid infusion', [], {
    table: {
      cols: ['Fluid', 'Volume', 'Rate', 'Start'],
      rows: [
        ...cd.fluids.map((f) => [`${f.name}${f.e.add ? ' + ' + f.e.add : ''}`, `${n(f.e.vol, 0)} ml`, `over ${n(f.e.hours, 2)} h${isNum(f.mlh) ? ` (${n(f.mlh, 0)} ml/h${isNum(f.dpm) ? `, ${n(f.dpm, 0)} drops/min` : ''})` : ''}`, dtEn(f.at, c.arrival)]),
        ...cd.segments.map((sg) => [`Insulin ${n(sg.e.units, 0)} U in ${n(sg.e.vol, 0)} ml`, `${n(sg.e.vol, 0)} ml`, insulinText(sg.e, { weight: cd.weight, df: cd.df }).replace(/^.*? at /, ''), dtEn(sg.from, c.arrival)]),
      ],
    },
  });
  // العروض
  sec('consults', 'Consultation requests', [], {
    table: {
      cols: ['Specialty', 'Type', 'Notified', 'Reply'],
      rows: cd.consults.map((k) => [
        `${erSpecialty(s, k.spec)?.en || k.spec}${k.reason ? ' — ' + iso(k.reason) : ''}`,
        [CONSULT_KINDS.find((x) => x.v === (k.kind || 'consult'))?.en, CONSULT_PRIO.find((x) => x.v === k.prio)?.en].filter(Boolean).join(', '),
        [iso(k.notifiedTo), k.notifiedAt ? dtEn(k.notifiedAt, c.arrival) : ''].filter(Boolean).join(' ') || (k.written ? 'Written' : ''),
        k.replied ? [iso(k.repliedBy) || 'Replied', k.repliedAt ? dtEn(k.repliedAt, c.arrival) : ''].filter(Boolean).join(' ') : 'Pending',
      ]),
    },
  });
  sec('readmit', 'Admitted within 2 weeks?', [['', cd.readmit ? `Yes (${dmy(cd.readmit.arrival)})` : cd.before.length ? 'No' : '']]);
  if (c.disp) {
    sec('disp', 'Disposition', [['', `${dispEn(c.disp)} at ${dtEn(c.disp.at, c.arrival)}${c.disp.note ? ` (${iso(c.disp.note)})` : ''}`]]);
  }
  return out;
}

// ---------- النص الإنجليزي للحالة ----------
export function caseTextEn(s, caseId, { now, withName = false } = {}) {
  const cd = caseData(s, caseId);
  if (!cd) return '';
  const { c, p } = cd;
  const L = [];
  const who = [withName && p?.name ? iso(p.name) : '', isNum(c.age) ? `${c.age} y` : '', p ? sexEn(p.sex) : ''].filter(Boolean).join(', ');
  L.push(`ER case — ${dmy(c.arrival)} ${t(c.arrival)}${who ? ` — ${who}` : ''}`);
  L.push(`Dx: ${dxText(c, cd.crisis)}`);
  const dm = dmText(c);
  if (dm) L.push(dm);
  const como = [...(c.comorb || []).map((x) => ER_COMORB.find((y) => y.id === x)?.en || x), iso(c.comorbNote)].filter(Boolean);
  if (como.length) L.push(`Comorbidity: ${como.join(', ')}`);
  const fs = (c.factors || []).map((f) => factorText(s, f)).filter(Boolean);
  if (fs.length || c.factorsNote) L.push(`Precipitating: ${[...fs, iso(c.factorsNote)].filter(Boolean).join('; ')}`);
  if (c.complaint) L.push(`C/O: ${iso(c.complaint)}`);
  const v = vitalsText(c.vitals);
  if (v) L.push(`Arrival: ${v}`);
  const exam = EXAM_SYSTEMS.filter((x) => c.exam?.[x.id]).map((x) => `${x.en}: ${iso(c.exam[x.id])}`);
  if (exam.length) L.push(`Exam: ${exam.join('; ')}`);
  if (cd.vbgs.length) {
    L.push('');
    L.push('VBG:');
    for (const x of cd.vbgs) L.push(`- ${dtEn(x.at, c.arrival)}: ${vbgText(x)}`);
  }
  const ket = cd.ketones.map((k) => `${dtEn(k.at, c.arrival)} ${[isNum(k.bhb) ? `BHB ${n(k.bhb)}` : '', k.urine ? `urine ${URINE_KETONES.find((u) => u.v === k.urine)?.l}` : ''].filter(Boolean).join(', ')}`);
  if (ket.length) L.push(`Ketones: ${ket.join('; ')}`);
  const gl = cd.glucose.filter((g) => g.src !== 'vbg').map((g) => `${dtEn(g.at, c.arrival)} ${g.hi ? 'HI' : g.lo ? 'LO' : g.v}`);
  if (gl.length) L.push(`Glucose: ${gl.join(', ')}`);
  const tx = [
    ...cd.segments.map((sg) => ({ at: sg.from, s: `${dtEn(sg.from, c.arrival)} ${insulinText(sg.e, { weight: cd.weight, df: cd.df })}${sg.to ? ` until ${dtEn(sg.to, c.arrival)}` : ''}` })),
    ...cd.doses.map((d) => ({ at: d.at, s: `${dtEn(d.at, c.arrival)} ${insulinText(d.e)}` })),
    ...cd.fluids.map((f) => ({ at: f.at, s: `${dtEn(f.at, c.arrival)} ${iso(f.name)} ${n(f.e.vol, 0)} ml over ${n(f.e.hours, 2)} h${f.e.add ? ` + ${iso(f.e.add)}` : ''}` })),
    ...cd.meds.map((m) => ({ at: m.at, s: `${dtEn(m.at, c.arrival)} ${iso(m.e.name)}${isNum(m.e.dose) ? ` ${n(m.e.dose, 2)} ${m.e.unit || ''}`.trimEnd() : ''}${m.e.route ? ` ${m.e.route}` : ''}` })),
  ].sort((a, b) => (a.at < b.at ? -1 : 1));
  if (tx.length) {
    L.push('');
    L.push('Treatment:');
    for (const x of tx) L.push(`- ${x.s}`);
  }
  if (now) {
    const tot = totalsUntil(cd, now);
    if (tot.insulin > 0 || tot.fluids > 0) L.push(`Totals so far: insulin ≈ ${n(tot.insulin, 0)} U, fluids ≈ ${n(tot.fluids, 0)} ml`);
  }
  if (cd.consults.length) {
    L.push('');
    L.push('Consults:');
    for (const k of cd.consults) {
      const sp = erSpecialty(s, k.spec)?.en || k.spec;
      L.push(`- ${sp}${k.reason ? ` (${iso(k.reason)})` : ''}: ${k.notifiedAt ? `notified ${iso(k.notifiedTo)} ${dtEn(k.notifiedAt, c.arrival)}`.replace(/ +/g, ' ') : k.written ? 'written' : 'not yet notified'}; ${k.replied ? `replied ${iso(k.repliedBy)} ${k.repliedAt ? dtEn(k.repliedAt, c.arrival) : ''}`.replace(/ +/g, ' ').trim() : 'awaiting reply'}${k.report ? ` — ${iso(k.report)}` : ''}`);
    }
  }
  const flags = ER_FLAGS.filter((f) => c.flags?.[f.id]).map((f) => {
    const x = c.flags[f.id];
    return `${f.en}: ${x.st === 'done' ? 'done' : 'needed'}${x.code ? ` (code ${iso(x.code)})` : ''}${x.who ? ` — ${iso(x.who)}` : ''}`;
  });
  if (flags.length) L.push(`Flags: ${flags.join('; ')}`);
  const ms = cd.milestones.filter((m) => m.at && m.id !== 'left').map((m) => `${m.en} ${dtEn(m.at, c.arrival)} (${durEn(m.fromArrival)})${m.confirmed ? '' : '?'}`);
  if (ms.length) L.push(`Milestones: ${ms.join('; ')}`);
  if (c.weird) L.push(`Note: ${iso(c.weird)}`);
  if (c.disp) {
    L.push(`Disposition: ${dispEn(c.disp)} at ${dtEn(c.disp.at, c.arrival)} (ER stay ${durEn(diffMin(c.arrival, c.disp.at))})`);
  } else if (now) {
    const ng = nextGlucose(cd, now);
    const status = [cd.ivRunning ? `on IV insulin ${n(cd.ivRunning.r.uh)} U/h` : '', ng ? `next glucose ${t(ng.due)}` : ''].filter(Boolean).join('; ');
    if (status) L.push(`Now: ${status}`);
  }
  return L.join('\n');
}

// ---------- ورقة التسليم ----------
// الحالات اللي لسه في الاستقبال أو اتسلمت لزميل: بالتفصيل. الباقي: سطر لكل حالة.
export function handoverText(s, { shift = null, now, withName = true } = {}) {
  const cases = shift ? [...shiftCases(s, shift.id)] : [];
  for (const c of openCases(s)) if (!cases.includes(c)) cases.push(c);
  const L = [];
  L.push(`ER handover — ${shift ? `${dmy(shift.start)} ${t(shift.start)} → ${shift.end ? t(shift.end) : t(now)}` : dmy(now)}`);
  const pending = cases.filter((c) => !c.disp || c.disp.type === 'handover');
  const done = cases.filter((c) => c.disp && c.disp.type !== 'handover');
  L.push(`Cases: ${cases.length} (pending/handed over ${pending.length})`);
  for (const c of pending) {
    const cd = caseData(s, c.id);
    L.push('');
    const who = [withName ? iso(cd.p?.name) : '', isNum(c.age) ? `${c.age} y` : '', cd.p ? sexEn(cd.p.sex) : ''].filter(Boolean).join(', ');
    L.push(`• ${who} — ${dxText(c, cd.crisis)} (arrived ${dtEn(c.arrival, now)})`);
    const lv = cd.latest.vbg;
    if (lv) L.push(`  Last VBG ${dtEn(lv.at, now)}: ${vbgText(lv)}`);
    const g = cd.latest.glu;
    if (g) L.push(`  Last glucose ${dtEn(g.at, now)}: ${g.hi ? 'HI' : g.lo ? 'LO' : g.v}`);
    if (cd.latest.bhb) L.push(`  BHB ${n(cd.latest.bhb.v)} (${dtEn(cd.latest.bhb.at, now)})`);
    if (cd.ivRunning) L.push(`  ${insulinText(cd.ivRunning.e, { weight: cd.weight, df: cd.df })} since ${dtEn(cd.ivRunning.from, now)}`);
    else if (cd.doses.length) L.push(`  Last insulin: ${insulinText(cd.doses[cd.doses.length - 1].e)} ${dtEn(cd.doses[cd.doses.length - 1].at, now)}`);
    const active = cd.fluids.filter((f) => f.at <= now && now < f.end);
    for (const f of active) L.push(`  Running: ${iso(f.name)} ${n(f.e.vol, 0)} ml over ${n(f.e.hours, 2)} h (from ${dtEn(f.at, now)})`);
    const ng = nextGlucose(cd, now);
    if (ng) L.push(`  Next glucose due ${dtEn(ng.due, now)}`);
    const wait = cd.consults.filter((k) => !k.replied);
    if (wait.length) L.push(`  Awaiting: ${wait.map((k) => erSpecialty(s, k.spec)?.en || k.spec).join(', ')}`);
    const flags = ER_FLAGS.filter((f) => c.flags?.[f.id] && c.flags[f.id].st !== 'done').map((f) => f.en);
    if (flags.length) L.push(`  To do: ${flags.join(', ')}`);
    const al = caseAlerts(s, c.id, now).filter((a) => a.level === 'bad' || a.level === 'warn');
    if (al.length) L.push(`  Alerts: ${al.map((a) => a.en).join('; ')}`);
    if (c.weird) L.push(`  Note: ${iso(c.weird)}`);
    if (c.disp?.to) L.push(`  Handed to: ${iso(c.disp.to)}`);
  }
  if (done.length) {
    L.push('');
    L.push('Closed:');
    for (const c of done) {
      const cd = caseData(s, c.id);
      L.push(`- ${withName && cd.p?.name ? `${iso(cd.p.name)}, ` : ''}${dxText(c, cd.crisis)} → ${dispEn(c.disp)} ${dtEn(c.disp.at, now)}`);
    }
  }
  return L.join('\n');
}

export { dmy, dtEn, ER_DM_STATUS };
