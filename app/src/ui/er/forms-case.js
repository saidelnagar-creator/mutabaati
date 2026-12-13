// نماذج الحالة: حالة جديدة (بحث بالاسم + «دخل قبل كده»)، البيانات الأساسية، الأسباب المؤدية، أجزاء التذكرة،
// العروض، التنسيق والحجز، المصير، الأوقات المهمة، الشيفت (بداية/نهاية + التسليم)، ومريض الاستقبال.
import { h, clear } from '../dom.js';
import { ctx, F } from '../ctx.js';
import { badge, checkbox, chips, confirmDialog, empty, errorBox, field, intInput, list, numInput, openSheet, row, segmented, textArea, textInput, toast } from '../components.js';
import { saveButton } from '../forms-common.js';
import {
  CONSULT_KINDS,
  CONSULT_PRIO,
  DROP_FACTORS,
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
  PAST_ITEMS,
  TRIAGE_CATS,
  VITALS,
} from '../../config/catalog/er.js';
import { erFactorGroups, erSettings, erSpecialtiesMap } from '../../core/er/catalog.js';
import { ageNow, dispSuggestions, findErPatients, lastPlace, openCases, openShift, patientCases } from '../../core/er/data.js';
import { deleteShift, shiftDeletePlan } from '../../core/er/ops.js';
import { caseData, isHypoCase, isHyperCase } from '../../core/er/case.js';
import { dxText, suggestHpi } from '../../core/er/text.js';
import { plainNum } from '../../core/num.js';
import { D, dispAr, dtField, dxAr, now, quickBtns, T, textActions, textBox } from './widgets.js';
import { handoverText } from '../../core/er/text.js';
import { diffMin } from '../../core/er/time.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const txt = (el) => el.value.trim() || null;
function readNum(inp, label) {
  const v = inp.num ? inp.num() : inp.int();
  if (v === null) return null;
  if (Number.isNaN(v)) throw new Error(`${label}: رقم غير صالح`);
  return v;
}
const upsertCase = (c, fields) => ctx.run((b) => b.upsert('er.case', { id: c.id, ...fields }));

// ---------- حالة جديدة ----------
export function newCaseForm({ patient = null } = {}) {
  openSheet('حالة جديدة', (body, close) => {
    const s = ctx.state;
    const today = ctx.today();
    const err = errorBox();
    let picked = patient;
    const name = textInput(picked?.name || '', 'اسم المريض');
    const sugg = h('div', {});
    const sex = segmented(
      [
        { value: 'M', label: 'ذكر' },
        { value: 'F', label: 'أنثى' },
      ],
      picked?.sex || '',
    );
    const age = intInput(picked ? (ageNow(picked, today) ?? '') : '');
    const arrival = dtField('وقت الوصول');
    let dx = [];
    const dxChips = chips(
      ER_DX.map((d) => ({ value: d.id, label: d.ar })),
      dx,
      (v) => (dx = v),
      { multi: true },
    );
    const weight = numInput(null, { placeholder: 'kg' });
    const renderSugg = () => {
      clear(sugg);
      if (picked) {
        const prev = patientCases(ctx.state, picked.id);
        const last = prev[prev.length - 1];
        sugg.append(
          h(
            'div',
            { class: 'banner info small' },
            h('span', { class: 'grow', text: `مريض مسجل — دخل قبل كده ${F.int(prev.length)} مرة${last ? ` (آخرها ${F.date(last.arrival.slice(0, 10))}: ${last.dx.map(dxAr).join(' + ')})` : ''}` }),
            h('button', {
              type: 'button',
              class: 'btn small',
              text: 'مش هو',
              onclick: () => {
                picked = null;
                renderSugg();
              },
            }),
          ),
        );
        return;
      }
      const found = findErPatients(ctx.state, name.value, { limit: 6 });
      if (!found.length) return;
      sugg.append(
        h('div', { class: 'small muted', text: 'مرضى بنفس الاسم — دوس لو هو:' }),
        list(
          found.map((p) => {
            const prev = patientCases(ctx.state, p.id);
            const last = prev[prev.length - 1];
            return row({
              title: p.name,
              subtitle: [ageNow(p, today) !== null ? `${F.int(ageNow(p, today))} سنة` : '', p.sex === 'F' ? 'أنثى' : 'ذكر', `دخل ${F.int(prev.length)} مرة`, last ? `آخرها ${F.date(last.arrival.slice(0, 10))} (${last.dx.map(dxAr).join(' + ')})` : ''].filter(Boolean).join(' · '),
              onclick: () => {
                picked = p;
                name.value = p.name;
                sex.set(p.sex);
                const a = ageNow(p, today);
                age.value = a === null ? '' : String(a);
                renderSugg();
              },
            });
          }),
        ),
      );
    };
    name.addEventListener('input', () => {
      if (picked && name.value.trim() !== picked.name) picked = null;
      renderSugg();
    });
    renderSugg();
    body.append(
      field('الاسم', name),
      sugg,
      field('النوع', sex),
      field('السن', age),
      arrival,
      field('التشخيص (ممكن أكتر من واحد)', dxChips),
      field('الوزن (اختياري)', weight, 'للاقتراحات بالوزن ومكافئ U/kg — ممكن تكتبه بعدين'),
      err,
      saveButton(
        'ابدأ الحالة',
        async () => {
          const nm = name.value.trim();
          if (!nm) throw new Error('اكتب اسم المريض');
          if (!sex.value) throw new Error('اختار النوع');
          if (!dx.length) throw new Error('اختار التشخيص');
          const at = arrival.get();
          if (!at) throw new Error('اكتب وقت الوصول');
          const a = readNum(age, 'السن');
          const w = readNum(weight, 'الوزن');
          const { result } = await ctx.run((b) => {
            let sh = openShift(b.state);
            if (!sh) {
              const n = now();
              sh = b.upsert('er.shift', { start: at < n ? at : n });
            }
            let pid = picked?.id;
            if (!pid) pid = b.upsert('er.patient', { name: nm, sex: sex.value, age: a, ageAt: a === null ? null : today }).id;
            else if (picked.sex !== sex.value || (a !== null && a !== ageNow(picked, today))) b.upsert('er.patient', { id: pid, sex: sex.value, ...(a !== null ? { age: a, ageAt: today } : {}) });
            const cs = { patientId: pid, shiftId: sh.id, arrival: at, dx };
            if (a !== null) cs.age = a;
            if (w !== null) cs.weight = w;
            return b.upsert('er.case', cs).id;
          });
          close();
          ctx.nav(`#/er/case/${result}`);
        },
        err,
      ),
    );
    if (!picked) setTimeout(() => name.focus(), 60);
  });
}

// ---------- البيانات الأساسية ----------
export function caseBasicsForm(c) {
  openSheet('بيانات الحالة', (body, close) => {
    const err = errorBox();
    const cd = caseData(ctx.state, c.id);
    const arrival = dtField('وقت الوصول', c.arrival, { quick: false });
    let dx = [...c.dx];
    const dxNote = textInput(c.dxNote || '', 'التشخيص بالتفصيل');
    const dxNoteField = field('التشخيص (أخرى)', dxNote);
    const dxChips = chips(
      ER_DX.map((d) => ({ value: d.id, label: d.ar })),
      dx,
      (v) => {
        dx = v;
        dxNoteField.style.display = dx.includes('other') ? '' : 'none';
      },
      { multi: true },
    );
    dxNoteField.style.display = dx.includes('other') ? '' : 'none';
    let comorb = [...(c.comorb || [])];
    const comorbChips = chips(
      ER_COMORB.map((x) => ({ value: x.id, label: x.en })),
      comorb,
      (v) => (comorb = v),
      { multi: true },
    );
    const comorbNote = textInput(c.comorbNote || '', 'حاجة تانية');
    const age = intInput(c.age ?? '');
    const weight = numInput(c.weight ?? null, { placeholder: 'kg' });
    const st = erSettings(ctx.state);
    const dfs = [...new Set([...DROP_FACTORS, st.df, c.df || st.df])].sort((a, b) => a - b);
    const df = segmented(
      dfs.map((x) => ({ value: x, label: String(x) })),
      cd.df,
    );
    const note = textArea(c.note || '', '', 2);
    body.append(
      arrival,
      field('التشخيص', dxChips),
      dxNoteField,
      field('Comorbidity', comorbChips),
      comorbNote,
      h('div', { class: 'grid2' }, field('السن', age), field('الوزن (kg)', weight)),
      field('نقط جهاز المحلول في الـ ml', df, 'الافتراضي من إعدادات الاستقبال'),
      field('ملاحظة', note),
      err,
      saveButton(
        'حفظ',
        async () => {
          const at = arrival.get();
          if (!at) throw new Error('اكتب وقت الوصول');
          if (!dx.length) throw new Error('اختار التشخيص');
          await upsertCase(c, { arrival: at, dx, dxNote: dx.includes('other') ? txt(dxNote) : null, comorb, comorbNote: txt(comorbNote), age: readNum(age, 'السن'), weight: readNum(weight, 'الوزن'), df: df.value === st.df && !c.df ? null : df.value, note: txt(note) });
          close();
          toast('اتحفظ');
        },
        err,
      ),
      h(
        'div',
        { class: 'btn-row' },
        h('button', {
          type: 'button',
          class: 'btn small danger',
          text: 'مسح الحالة',
          onclick: async () => {
            const ok = await confirmDialog({ title: 'مسح الحالة؟', message: 'الحالة هتختفي من القوائم والإحصائيات (تفضل في السجل ونسخة الاحتياط).', okText: 'مسح', danger: true });
            if (!ok) return;
            await ctx.run((b) => b.upsert('er.case', { id: c.id, archived: true }));
            close();
            ctx.nav('#/er');
          },
        }),
      ),
    );
  });
}

// ---------- السكر والأسباب المؤدية ----------
function detailControl(f, cur, onChange) {
  if (f.t === 'chips') {
    const opts = f.opts.map((o) => ({ value: o.v, label: o.ar ? `${o.ar} (${o.l})` : o.l }));
    return f.multi ? chips(opts, cur || [], onChange, { multi: true }) : segmented(opts, cur ?? '', onChange);
  }
  if (f.t === 'num') {
    const el = numInput(cur ?? null);
    el.addEventListener('input', () => onChange(el.num()));
    return el;
  }
  if (f.t === 'time') {
    const el = h('input', { type: 'time', value: cur || '' });
    el.addEventListener('change', () => onChange(el.value || null));
    return el;
  }
  if (f.t === 'dur') {
    const n = numInput(cur?.n ?? null, { placeholder: 'كام' });
    let u = cur?.u || 'd';
    const seg = segmented(
      Object.entries(DUR_UNITS).map(([k, v]) => ({ value: k, label: v.ar })),
      u,
      (v) => {
        u = v;
        emit();
      },
    );
    const emit = () => {
      const x = n.num();
      onChange(isNum(x) && x > 0 ? { n: x, u } : null);
    };
    n.addEventListener('input', emit);
    return h('div', { class: 'dur' }, n, seg);
  }
  const el = textInput(cur || '', '');
  el.addEventListener('input', () => onChange(el.value.trim() || null));
  return el;
}

export function causeForm(c) {
  openSheet(
    'الأسباب المؤدية',
    (body, close) => {
      const err = errorBox();
      const s = ctx.state;
      // السكر
      const dm = { status: c.dm?.status || '', type: c.dm?.type || null, years: c.dm?.years ?? null, tx: [...(c.dm?.tx || [])], regimen: c.dm?.regimen || '' };
      const dmBox = h('div', {});
      const dmStatus = segmented(
        ER_DM_STATUS.map((x) => ({ value: x.v, label: x.ar })),
        dm.status,
        (v) => {
          dm.status = v;
          renderDm();
        },
      );
      const years = numInput(dm.years, { placeholder: 'سنين' });
      const regimen = textInput(dm.regimen, 'مثلاً Mixtard 30/20 أو Glargine 20 + Aspart 8/8/8');
      const renderDm = () => {
        clear(dmBox);
        if (dm.status !== 'known') return;
        dmBox.append(
          field(
            'النوع',
            segmented(
              ER_DM_TYPES.map((x) => ({ value: x.v, label: x.en })),
              dm.type || '',
              (v) => (dm.type = v),
            ),
          ),
          field('من كام سنة', years),
          field(
            'العلاج',
            chips(
              ER_DM_TX.map((x) => ({ value: x.v, label: x.ar })),
              dm.tx,
              (v) => (dm.tx = v),
              { multi: true },
            ),
          ),
          field('العلاج والجرعات', regimen),
        );
      };
      renderDm();
      // الأسباب
      const sel = new Map((c.factors || []).map((f) => [f.id, { ...(f.d || {}) }]));
      let showAll = false;
      const groupsBox = h('div', {});
      const kinds = new Set([isHyperCase(c) ? 'hyper' : null, isHypoCase(c) ? 'hypo' : null].filter(Boolean));
      if (!kinds.size) kinds.add('hyper');
      const renderGroups = () => {
        clear(groupsBox);
        for (const { group, items } of erFactorGroups(ctx.state, { all: true })) {
          const relevant = kinds.has(group.for) || showAll || items.some((f) => sel.has(f.id));
          if (!relevant) continue;
          const shown = items.filter((f) => !f.hidden || sel.has(f.id));
          if (!shown.length) continue;
          const sec = h('div', { class: 'factor-group' }, h('div', { class: 'group-label small muted', text: group.ar }));
          const ch = h(
            'div',
            { class: 'chips wrap' },
            shown.map((f) =>
              h('button', {
                type: 'button',
                class: `chip ${sel.has(f.id) ? 'on' : ''}`,
                'aria-pressed': sel.has(f.id) ? 'true' : 'false',
                text: f.ar,
                onclick: () => {
                  if (sel.has(f.id)) sel.delete(f.id);
                  else sel.set(f.id, {});
                  renderGroups();
                },
              }),
            ),
          );
          sec.append(ch);
          for (const f of shown.filter((x) => sel.has(x.id))) {
            const d = sel.get(f.id);
            const box = h('div', { class: 'factor-detail' });
            const draw = () => {
              clear(box);
              box.append(h('div', { class: 'fd-title', text: f.ar }));
              for (const spec of f.d || []) {
                const shownSpec = !spec.when || Object.entries(spec.when).every(([k, vals]) => (Array.isArray(d[k]) ? d[k].some((y) => vals.includes(y)) : vals.includes(d[k])));
                if (!shownSpec) continue;
                box.append(
                  field(
                    `${spec.l}${spec.req ? ' *' : ''}`,
                    detailControl(spec, d[spec.k], (v) => {
                      if (v === null || v === '' || (Array.isArray(v) && !v.length)) delete d[spec.k];
                      else d[spec.k] = v;
                      if ((f.d || []).some((x) => x.when && x.when[spec.k])) draw();
                    }),
                  ),
                );
              }
              const note = textInput(d.note || '', 'تفاصيل (اختياري)');
              note.addEventListener('input', () => {
                if (note.value.trim()) d.note = note.value.trim();
                else delete d.note;
              });
              box.append(note);
            };
            draw();
            sec.append(box);
          }
          groupsBox.append(sec);
        }
      };
      renderGroups();
      const allToggle = checkbox('اعرض كل الأسباب (ارتفاع وهبوط)', false);
      allToggle.input.addEventListener('change', () => {
        showAll = allToggle.input.checked;
        renderGroups();
      });
      const note = textArea(c.factorsNote || '', 'أي سبب تاني بالكتابة', 2);
      const addBtn = h('button', {
        type: 'button',
        class: 'btn small',
        text: '+ بند جديد للاختيار السريع',
        onclick: async () => {
          const created = await newFactorForm();
          if (created) {
            sel.set(created, {});
            renderGroups();
          }
        },
      });
      body.append(
        field('السكر', dmStatus),
        dmBox,
        h('h3', { class: 'sub-title', text: 'Predisposing factors' }),
        allToggle,
        groupsBox,
        addBtn,
        field('بالكتابة', note),
        err,
        saveButton(
          'حفظ',
          async () => {
            const y = readNum(years, 'المدة');
            const dmOut = dm.status ? { status: dm.status } : null;
            if (dmOut && dm.status === 'known') {
              if (dm.type) dmOut.type = dm.type;
              if (y !== null) dmOut.years = y;
              if (dm.tx.length) dmOut.tx = dm.tx;
              if (regimen.value.trim()) dmOut.regimen = regimen.value.trim();
            }
            const factors = [...sel.entries()].map(([id, d]) => (Object.keys(d).length ? { id, d } : { id }));
            await upsertCase(c, { dm: dmOut, factors, factorsNote: txt(note) });
            close();
            toast('اتحفظ');
          },
          err,
        ),
      );
    },
    { wide: true },
  );
}

// سبب جديد للقائمة السريعة ← معرّفه.
export function newFactorForm() {
  return new Promise((resolve) => {
    let id = null;
    openSheet(
      'سبب جديد للقائمة',
      (body, close) => {
        const err = errorBox();
        const ar = textInput('', 'الاسم اللي يظهر');
        const en = textInput('', 'بالإنجليزي للتذكرة والنص (اختياري)');
        en.dir = 'ltr';
        const g = segmented(
          ER_FACTOR_GROUPS.map((x) => ({ value: x.id, label: x.ar })),
          'life',
        );
        body.append(
          field('الاسم', ar),
          field('English', en),
          field('المجموعة', g),
          err,
          saveButton(
            'إضافة',
            async () => {
              if (!ar.value.trim()) throw new Error('اكتب الاسم');
              const { result } = await ctx.run((b) => b.upsert('er.factor', { ar: ar.value.trim(), en: en.value.trim() || null, g: g.value }));
              id = result.id;
              close();
            },
            err,
          ),
        );
      },
      { onClose: () => resolve(id) },
    );
  });
}

// ---------- التذكرة ----------
const COMPLAINTS = ['Vomiting', 'Abdominal pain', 'Polyuria / polydipsia', 'Drowsiness', 'Disturbed conscious level', 'Dyspnea', 'Hypoglycemic symptoms', 'Fever', 'Chest pain', 'Weakness'];
const HABITS = ['Smoker', 'Ex-smoker', 'Non-smoker', 'Alcohol', 'Substance use'];

export function ticketForm(c, part) {
  const titles = { triage: 'Triage والعلامات الحيوية', history: 'الشكوى والقصة', past: 'التاريخ المرضي والعادات', exam: 'الكشف (الإيجابي بس)', dx: 'التشخيص المبدئي' };
  openSheet(
    titles[part] || 'التذكرة',
    (body, close) => {
      const err = errorBox();
      let save;
      if (part === 'triage') {
        const tt = h('input', { type: 'time', value: c.triage?.time || '' });
        const cat = segmented([{ value: 0, label: '—' }, ...TRIAGE_CATS.map((x) => ({ value: x, label: String(x) }))], c.triage?.cat || 0);
        const ins = new Map();
        const grid = h(
          'div',
          { class: 'grid3' },
          VITALS.map((v) => {
            const inp = numInput(c.vitals?.[v.k] ?? null, { placeholder: v.unit || '' });
            ins.set(v.k, inp);
            return field(v.en, inp);
          }),
        );
        body.append(h('div', { class: 'grid2' }, field('وقت الـ Triage', tt), field('الدرجة', cat)), grid);
        save = async () => {
          const vitals = {};
          for (const [k, inp] of ins) {
            const x = readNum(inp, VITALS.find((y) => y.k === k).en);
            if (x !== null) vitals[k] = x;
          }
          await upsertCase(c, { triage: tt.value || cat.value ? { ...(tt.value ? { time: tt.value.slice(0, 5) } : {}), ...(cat.value ? { cat: cat.value } : {}) } : null, vitals: Object.keys(vitals).length ? vitals : null });
        };
      } else if (part === 'history') {
        const cc = textArea(c.complaint || '', 'Chief complaint', 2);
        cc.dir = 'ltr';
        const hpi = textArea(c.hpi || '', 'Present history', 5);
        hpi.dir = 'ltr';
        body.append(
          field('Chief complaint', cc),
          quickBtns(
            COMPLAINTS.map((x) => ({ value: x, label: x })),
            (x) => (cc.value = cc.value.trim() ? `${cc.value.trim()}, ${x}` : x),
          ),
          field('Present history', hpi),
          h('button', { type: 'button', class: 'btn small', text: 'اكتبها من البيانات (السكر والأسباب)', onclick: () => (hpi.value = [hpi.value.trim(), suggestHpi(ctx.state, c)].filter(Boolean).join('\n')) }),
        );
        save = () => upsertCase(c, { complaint: txt(cc), hpi: txt(hpi) });
      } else if (part === 'past') {
        const past = { ...(c.past || {}) };
        const box = h('div', {});
        const render = () => {
          clear(box);
          box.append(
            chips(
              PAST_ITEMS.map((x) => ({ value: x.id, label: x.en })),
              Object.keys(past),
              (v) => {
                for (const k of Object.keys(past)) if (!v.includes(k)) delete past[k];
                for (const k of v) if (!(k in past)) past[k] = '';
                render();
              },
              { multi: true },
            ),
          );
          for (const it of PAST_ITEMS.filter((x) => x.id in past)) {
            const inp = textInput(past[it.id] || '', 'التفاصيل (اختياري)');
            inp.dir = 'ltr';
            inp.addEventListener('input', () => (past[it.id] = inp.value.trim()));
            box.append(field(it.en, inp));
          }
        };
        render();
        const habits = textInput(c.habits || '', 'Habits');
        habits.dir = 'ltr';
        const family = textInput(c.family || '', 'Family history');
        family.dir = 'ltr';
        body.append(
          h('div', { class: 'small muted', text: 'علّم الإيجابي بس — اللي مش متعلّم مش هيظهر في التذكرة.' }),
          box,
          field('Habits', habits),
          quickBtns(
            HABITS.map((x) => ({ value: x, label: x })),
            (x) => (habits.value = habits.value.trim() ? `${habits.value.trim()}, ${x}` : x),
          ),
          field('Family history', family),
        );
        save = () => upsertCase(c, { past: Object.keys(past).length ? past : null, habits: txt(habits), family: txt(family) });
      } else if (part === 'exam') {
        const ins = new Map();
        for (const sys of EXAM_SYSTEMS) {
          const inp = textInput(c.exam?.[sys.id] || '', '');
          inp.dir = 'ltr';
          ins.set(sys.id, inp);
          body.append(
            field(sys.en, inp),
            quickBtns(
              sys.quick.map((x) => ({ value: x, label: x })),
              (x) => (inp.value = inp.value.trim() ? `${inp.value.trim()}, ${x}` : x),
            ),
          );
        }
        save = () => {
          const exam = {};
          for (const [k, inp] of ins) if (inp.value.trim()) exam[k] = inp.value.trim();
          return upsertCase(c, { exam: Object.keys(exam).length ? exam : null });
        };
      } else {
        const cd = caseData(ctx.state, c.id);
        const prov = textInput(c.provisional || '', dxText(c, cd.crisis));
        prov.dir = 'ltr';
        body.append(field('Provisional diagnosis', prov, `لو فاضي: ${dxText(c, cd.crisis)}`));
        save = () => upsertCase(c, { provisional: txt(prov) });
      }
      body.append(
        err,
        saveButton(
          'حفظ',
          async () => {
            await save();
            close();
            toast('اتحفظ');
          },
          err,
        ),
      );
    },
    { wide: part === 'exam' || part === 'triage' },
  );
}

// ---------- العروض ----------
export function consultForm(c, k = null) {
  openSheet(k ? 'تعديل العرض' : 'عرض جديد', (body, close) => {
    const err = errorBox();
    const specs = [...erSpecialtiesMap(ctx.state).values()].filter((x) => !x.hidden || x.id === k?.spec);
    let spec = k?.spec || '';
    const specChips = chips(
      specs.map((x) => ({ value: x.id, label: x.ar })),
      spec,
      (v) => (spec = v),
    );
    const kind = segmented(
      CONSULT_KINDS.map((x) => ({ value: x.v, label: x.en })),
      k?.kind || 'consult',
    );
    const prio = segmented([{ value: '', label: '—' }, ...CONSULT_PRIO.map((x) => ({ value: x.v, label: x.en }))], k?.prio || '');
    const reason = textInput(k?.reason || '', 'سبب العرض');
    const written = checkbox('العرض اتكتب في التذكرة', k?.written ?? false);
    const notified = checkbox('اتبلغ', !!k?.notifiedAt);
    const notifiedTo = textInput(k?.notifiedTo || '', 'اتبلغ مين (الاسم)');
    const notifiedAt = dtField('الساعة', k?.notifiedAt || null);
    const nBox = h('div', { class: 'sub-box' }, field('اتبلغ مين', notifiedTo), notifiedAt);
    const replied = checkbox('اترد عليه', !!k?.replied);
    const repliedBy = textInput(k?.repliedBy || '', 'مين اللي رد');
    const repliedAt = dtField('الساعة', k?.repliedAt || null);
    const report = textArea(k?.report || '', 'الرد / التوصيات', 2);
    const rBox = h('div', { class: 'sub-box' }, field('مين رد', repliedBy), repliedAt, field('الرد', report));
    const sync = () => {
      nBox.style.display = notified.input.checked ? '' : 'none';
      rBox.style.display = replied.input.checked ? '' : 'none';
    };
    notified.input.addEventListener('change', sync);
    replied.input.addEventListener('change', sync);
    sync();
    body.append(
      field('التخصص', specChips),
      h('div', { class: 'grid2' }, field('النوع', kind), field('الأولوية', prio)),
      field('السبب', reason),
      written,
      notified,
      nBox,
      replied,
      rBox,
      err,
      saveButton(
        'حفظ',
        async () => {
          if (!spec) throw new Error('اختار التخصص');
          const item = {
            ...(k ? { id: k.id } : {}),
            caseId: c.id,
            spec,
            kind: kind.value,
            prio: prio.value || null,
            reason: txt(reason),
            written: written.input.checked,
            notifiedTo: notified.input.checked ? txt(notifiedTo) : null,
            notifiedAt: notified.input.checked ? notifiedAt.get() : null,
            replied: replied.input.checked,
            repliedBy: replied.input.checked ? txt(repliedBy) : null,
            repliedAt: replied.input.checked ? repliedAt.get() : null,
            report: replied.input.checked ? txt(report) : null,
          };
          if (!k) item.askedAt = now();
          await ctx.run((b) => b.upsert('er.consult', item));
          close();
          toast('اتحفظ');
        },
        err,
      ),
      k
        ? h(
            'div',
            { class: 'btn-row' },
            h('button', {
              type: 'button',
              class: 'btn small danger',
              text: 'مسح العرض',
              onclick: async () => {
                if (!(await confirmDialog({ title: 'مسح العرض؟', okText: 'مسح', danger: true }))) return;
                await ctx.run((b) => b.upsert('er.consult', { id: k.id, archived: true }));
                close();
              },
            }),
          )
        : null,
    );
  });
}

// ---------- التنسيق والحجز ----------
export function flagForm(c, flagId) {
  const f = ER_FLAGS.find((x) => x.id === flagId);
  const cur = c.flags?.[flagId] || null;
  openSheet(f.ar, (body, close) => {
    const err = errorBox();
    const st = segmented(
      [
        { value: '', label: 'مش محتاج' },
        { value: 'need', label: 'محتاج' },
        { value: 'done', label: 'اتعمل' },
      ],
      cur?.st || 'need',
      () => sync(),
    );
    const who = textInput(cur?.who || '', flagId === 'spec' ? 'اسم الأخصائي' : 'مع مين');
    const at = dtField('الساعة', cur?.at || null);
    const code = textInput(cur?.code || '', 'الكود');
    const note = textInput(cur?.note || '', 'ملاحظة');
    const box = h('div', {}, field(flagId === 'spec' ? 'الأخصائي' : 'مع مين', who), at, f.code ? field('كود التنسيق', code) : null, field('ملاحظة', note));
    const sync = () => (box.style.display = st.value === 'done' ? '' : 'none');
    sync();
    body.append(
      st,
      box,
      err,
      saveButton(
        'حفظ',
        async () => {
          const flags = { ...(c.flags || {}) };
          if (!st.value) delete flags[flagId];
          else flags[flagId] = { st: st.value, ...(st.value === 'done' ? { who: txt(who), at: at.get(), code: f.code ? txt(code) : null, note: txt(note) } : {}) };
          for (const v of Object.values(flags)) for (const kk of Object.keys(v)) if (v[kk] === null) delete v[kk];
          await upsertCase(c, { flags: Object.keys(flags).length ? flags : null });
          close();
        },
        err,
      ),
    );
  });
}

// ---------- المصير ----------
// خانات تفاصيل المصير حسب النوع (الجهة، المكان، بالتنسيق، كود التنسيق) + اقتراحات من اللي اتكتب قبل كده.
function dispDetails(c, type, cur = {}) {
  const x = ER_DISPOSITIONS.find((y) => y.id === type);
  const box = h('div', { class: 'disp-details' });
  const f = {};
  const s = ctx.state;
  const sugg = (inp, key, onPick = null) => {
    const vs = dispSuggestions(s, type, key);
    return vs.length
      ? quickBtns(
          vs.map((v) => ({ value: v, label: v })),
          (v) => {
            inp.value = v;
            onPick?.(v);
          },
          'wrap',
        )
      : null;
  };
  if (x?.to) {
    f.to = textInput(cur.to || '', x.to);
    box.append(field(x.to, h('div', {}, f.to, sugg(f.to, 'to', (v) => f.place && !f.place.value.trim() && (f.place.value = lastPlace(s, type, v) || '')))));
  }
  if (x?.place) {
    f.place = textInput(cur.place || '', type === 'transfer' ? 'اختياري' : 'مثلاً: المبنى الجديد — الدور التالت');
    box.append(field(x.place, h('div', {}, f.place, sugg(f.place, 'place'))));
  }
  if (x?.coord) {
    f.coord = checkbox('بالتنسيق', cur.coord ?? !!c.flags?.coord);
    box.append(f.coord);
  }
  if (x?.code) {
    f.code = textInput(cur.code || c.flags?.coord?.code || '', 'اختياري');
    f.code.dir = 'ltr';
    box.append(field(x.code, f.code));
  }
  return {
    el: box,
    read: () => ({
      ...(f.to && txt(f.to) ? { to: txt(f.to) } : {}),
      ...(f.place && txt(f.place) ? { place: txt(f.place) } : {}),
      ...(f.coord?.input.checked ? { coord: true } : {}),
      ...(f.code && txt(f.code) ? { code: txt(f.code) } : {}),
    }),
  };
}

const checkDispAt = (c, t) => {
  if (!t) throw new Error('اكتب الساعة');
  if (t < c.arrival) throw new Error('الساعة قبل وقت الوصول');
};

// إنهاء الحالة بسرعة (الضغط المطوّل على الحالة، أو زرار «المصير / إنهاء الحالة»):
// خروج بالتحسن / خروج حسب الطلب بلمسة، والحجز والتحويل بالاسم والمكان والتنسيق.
export function quickDispSheet(c) {
  const cd = caseData(ctx.state, c.id);
  openSheet(`إنهاء الحالة — ${cd.p?.name || ''}`, (body, close) => {
    const err = errorBox();
    const at = dtField('الساعة');
    const detail = h('div', {});
    const done = async (disp) => {
      await upsertCase(c, { disp });
      close();
      toast(`اتقفلت: ${dispAr(disp)}`);
    };
    const now1 = async (type) => {
      err.show('');
      try {
        const t = at.get();
        checkDispAt(c, t);
        await done({ type, at: t });
      } catch (e) {
        err.show(e.message);
      }
    };
    const grid = h('div', { class: 'quick-disp' });
    const openDetail = (x, label, btnEl) => {
      for (const el of grid.children) el.classList.toggle('on', el === btnEl);
      clear(detail);
      const d = dispDetails(c, x.id, x.id === 'transfer' ? { coord: true } : {});
      detail.append(
        h('div', { class: 'card small' }, h('div', { class: 'title', text: label }), d.el),
        saveButton(
          'حفظ',
          async () => {
            const t = at.get();
            checkDispAt(c, t);
            await done({ type: x.id, at: t, ...d.read() });
          },
          err,
        ),
      );
    };
    const byId = (id) => ER_DISPOSITIONS.find((x) => x.id === id);
    const big = (id, label, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, text: label, onclick: (e) => (byId(id).to ? openDetail(byId(id), label, e.currentTarget) : now1(id)) });
    grid.append(big('discharge', 'خروج بالتحسن', 'primary'), big('lama', 'خروج حسب الطلب'), big('ward', 'حجز دور'), big('icu', 'حجز رعاية'), big('transfer', 'تحويل بالتنسيق'));
    body.append(
      at,
      grid,
      detail,
      err,
      h(
        'div',
        { class: 'btn-row compact' },
        h('button', { type: 'button', class: 'btn small', text: 'مصير تاني (تسليم، وفاة…)', onclick: () => (close(), dispositionForm(c)) }),
        h('button', { type: 'button', class: 'btn small', text: 'فتح الحالة', onclick: () => (close(), ctx.nav(`#/er/case/${c.id}`)) }),
      ),
    );
  });
}

export function dispositionForm(c) {
  openSheet('مصير الحالة', (body, close) => {
    const err = errorBox();
    let type = c.disp?.type || '';
    const holder = h('div', {});
    let details = null;
    const drawDetails = () => {
      clear(holder);
      details = type ? dispDetails(c, type, c.disp?.type === type ? c.disp : {}) : null;
      if (details) holder.append(details.el);
    };
    const typeChips = chips(
      ER_DISPOSITIONS.map((x) => ({ value: x.id, label: x.ar })),
      type,
      (v) => {
        type = v;
        drawDetails();
      },
    );
    drawDetails();
    const at = dtField('الساعة', c.disp?.at || null);
    const note = textInput(c.disp?.note || '', 'ملاحظة');
    body.append(
      field('المصير', typeChips),
      at,
      holder,
      field('ملاحظة', note),
      err,
      saveButton(
        'حفظ',
        async () => {
          if (!type) throw new Error('اختار المصير');
          const t = at.get();
          checkDispAt(c, t);
          await upsertCase(c, { disp: { type, at: t, ...(details ? details.read() : {}), ...(txt(note) ? { note: txt(note) } : {}) } });
          close();
          toast('اتحفظ');
        },
        err,
      ),
      c.disp
        ? h(
            'div',
            { class: 'btn-row' },
            h('button', {
              type: 'button',
              class: 'btn small',
              text: 'رجّع الحالة مفتوحة',
              onclick: async () => {
                await upsertCase(c, { disp: null });
                close();
              },
            }),
          )
        : null,
    );
  });
}

// ---------- الأوقات المهمة ----------
export function milestoneForm(c, m) {
  openSheet(m.ar, (body, close) => {
    const err = errorBox();
    const at = dtField('الساعة', m.confirmed || m.suggested || null);
    body.append(
      m.suggested && !m.confirmed ? h('div', { class: 'banner info small', text: `مقترح من القيود: ${T(m.suggested)}` }) : null,
      at,
      err,
      saveButton(
        'تأكيد',
        async () => {
          const t = at.get();
          if (!t) throw new Error('اكتب الساعة');
          await upsertCase(c, { ms: { ...(c.ms || {}), [m.id]: t } });
          close();
        },
        err,
      ),
      m.confirmed
        ? h(
            'div',
            { class: 'btn-row' },
            h('button', {
              type: 'button',
              class: 'btn small',
              text: 'مسح التأكيد',
              onclick: async () => {
                const ms = { ...(c.ms || {}) };
                delete ms[m.id];
                await upsertCase(c, { ms: Object.keys(ms).length ? ms : null });
                close();
              },
            }),
          )
        : null,
    );
  });
}
export const confirmMilestone = (c, m) => upsertCase(c, { ms: { ...(c.ms || {}), [m.id]: m.suggested } });

// ---------- الشيفت ----------
export function startShiftForm() {
  openSheet('بداية شيفت', (body, close) => {
    const err = errorBox();
    const at = dtField('البداية');
    const note = textInput('', 'المكان أو ملاحظة (اختياري)');
    body.append(
      at,
      field('ملاحظة', note),
      err,
      saveButton(
        'ابدأ',
        async () => {
          const t = at.get();
          if (!t) throw new Error('اكتب وقت البداية');
          await ctx.run((b) => b.upsert('er.shift', { start: t, note: txt(note) }));
          close();
        },
        err,
      ),
    );
  });
}

export function shiftEditForm(sh) {
  openSheet('تعديل الشيفت', (body, close) => {
    const err = errorBox();
    const start = dtField('البداية', sh.start, { quick: false });
    const end = sh.end ? dtField('النهاية', sh.end, { quick: false }) : null;
    const note = textInput(sh.note || '', 'ملاحظة');
    body.append(
      start,
      end,
      field('ملاحظة', note),
      err,
      saveButton(
        'حفظ',
        async () => {
          await ctx.run((b) => b.upsert('er.shift', { id: sh.id, start: start.get(), ...(end ? { end: end.get() } : {}), note: txt(note) }));
          close();
        },
        err,
      ),
      h(
        'div',
        { class: 'btn-row' },
        sh.end
          ? h('button', {
              type: 'button',
              class: 'btn small',
              text: 'فتح الشيفت تاني',
              onclick: async () => {
                await ctx.run((b) => b.upsert('er.shift', { id: sh.id, end: null }));
                close();
              },
            })
          : null,
        h('button', { type: 'button', class: 'btn small danger', text: 'مسح الشيفت', onclick: () => (close(), deleteShiftFlow(sh)) }),
      ),
    );
  });
}

// مسح شيفت كامل (للتجربة ببيانات وهمية): أرشفة الشيفت وحالاته ومرضاه اللي ملهمش غيره — من القوايم والإحصائيات.
export async function deleteShiftFlow(sh, { after = null } = {}) {
  const plan = shiftDeletePlan(ctx.state, sh.id);
  const ok = await confirmDialog({
    title: 'مسح الشيفت؟',
    message: `هيتشال الشيفت و${F.int(plan.cases.length)} حالة${plan.open ? ` (منهم ${F.int(plan.open)} لسه مفتوحة)` : ''}${plan.patients.length ? ` و${F.int(plan.patients.length)} مريض ملهمش دخلات تانية` : ''} من القوايم والإحصائيات. تقدر ترجّعه من «الشيفتات» ← «الشيفتات الممسوحة».`,
    okText: 'امسح',
    danger: true,
  });
  if (!ok) return;
  await ctx.run((b) => deleteShift(b, sh.id));
  toast('الشيفت اتمسح');
  if (after) after();
}

// إنهاء الشيفت: مصير كل حالة مفتوحة ← قفل الشيفت ← ورقة التسليم.
export function endShiftFlow() {
  const sh = openShift(ctx.state);
  if (!sh) return;
  openSheet(
    'إنهاء الشيفت',
    (body, close) => {
      const err = errorBox();
      const end = dtField('نهاية الشيفت');
      const open = openCases(ctx.state);
      const picks = new Map();
      const rows = open.map((c) => {
        const cd = caseData(ctx.state, c.id);
        const st = { type: 'handover', to: '' };
        picks.set(c.id, st);
        const to = textInput('', 'لمين / لفين (اختياري)');
        to.addEventListener('input', () => (st.to = to.value.trim()));
        return h(
          'div',
          { class: 'card small' },
          h('div', { class: 'title', text: `${cd.p?.name || ''} — ${c.dx.map(dxAr).join(' + ')}` }),
          h('div', { class: 'small muted', text: `وصل ${T(c.arrival)} (من ${D(diffMin(c.arrival, now()))})` }),
          chips(
            ER_DISPOSITIONS.map((x) => ({ value: x.id, label: x.ar })),
            st.type,
            (v) => (st.type = v),
          ),
          to,
        );
      });
      body.append(end, open.length ? h('div', { class: 'small muted', text: 'مصير الحالات اللي لسه مفتوحة (الافتراضي: تسليم لزميل):' }) : h('div', { class: 'banner ok small', text: 'كل الحالات مقفولة.' }), rows, err);
      body.append(
        saveButton(
          'إنهاء الشيفت',
          async () => {
            const t = end.get();
            if (!t) throw new Error('اكتب وقت النهاية');
            if (t < sh.start) throw new Error('النهاية قبل بداية الشيفت');
            await ctx.run((b) => {
              for (const c of open) {
                const p = picks.get(c.id);
                b.upsert('er.case', { id: c.id, disp: { type: p.type, at: t < c.arrival ? c.arrival : t, ...(p.to ? { to: p.to } : {}) } });
              }
              b.upsert('er.shift', { id: sh.id, end: t });
            });
            close();
            const closed = ctx.state.entities.get('er.shift').get(sh.id);
            handoverSheet(closed);
          },
          err,
        ),
      );
    },
    { wide: true },
  );
}

export function handoverSheet(sh) {
  openSheet(
    'ورقة التسليم',
    (body) => {
      let withName = true;
      const pre = h('div', {});
      const get = () => handoverText(ctx.state, { shift: sh, now: sh.end || now(), withName });
      const draw = () => {
        clear(pre);
        pre.append(textBox(get()));
      };
      const nm = checkbox('بالأسماء', true);
      nm.input.addEventListener('change', () => {
        withName = nm.input.checked;
        draw();
      });
      draw();
      body.append(nm, textActions(get, { title: 'ER handover' }), pre);
    },
    { wide: true },
  );
}

// ---------- مريض الاستقبال ----------
export function erPatientForm(p) {
  openSheet('بيانات المريض', (body, close) => {
    const err = errorBox();
    const name = textInput(p.name, 'الاسم');
    const sex = segmented(
      [
        { value: 'M', label: 'ذكر' },
        { value: 'F', label: 'أنثى' },
      ],
      p.sex,
    );
    const age = intInput(ageNow(p, ctx.today()) ?? '');
    body.append(
      field('الاسم', name),
      field('النوع', sex),
      field('السن (النهارده)', age),
      err,
      saveButton(
        'حفظ',
        async () => {
          if (!name.value.trim()) throw new Error('اكتب الاسم');
          const a = readNum(age, 'السن');
          await ctx.run((b) => b.upsert('er.patient', { id: p.id, name: name.value.trim(), sex: sex.value, age: a, ageAt: a === null ? null : ctx.today() }));
          close();
          toast('اتحفظ');
        },
        err,
      ),
    );
  });
}

export { ER_MILESTONES, badge, empty };
