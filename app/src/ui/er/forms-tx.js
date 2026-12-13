// نماذج قيود حالة الاستقبال: سكر، VBG (بمسح الورقة)، كيتونات، إنسولين (IV بالنقط / IM / SC / bolus / وقف)، محلول، دوا، علامات حيوية، ملاحظة.
// كل قيد بساعة؛ التعديل = إلغاء + قيد جديد بسبب (commitEntry).
import { h, clear } from '../dom.js';
import { ctx, F } from '../ctx.js';
import { checkbox, chips, errorBox, field, numInput, openSheet, segmented, textArea, textInput, toast } from '../components.js';
import { commitEntry, saveButton, voidEntryFlow } from '../forms-common.js';
import { DROP_FACTORS, FLUID_ADDS, INSULIN_ROUTES, MED_ROUTES, MED_UNITS, RATE_MODES, SC_TYPES, URINE_KETONES, VBG_FIELDS, VITALS } from '../../config/catalog/er.js';
import { describeEntry } from '../../core/kinds.js';
import { caseData } from '../../core/er/case.js';
import { erDrugsMap, erFluidsMap, erSettings } from '../../core/er/catalog.js';
import { classifyCrisis, parseVbgText, vbgDerived, SEVERITY_AR } from '../../core/er/vbg.js';
import { fluidRate, fromUh, ivRate, suggestDose, suggestIv } from '../../core/er/insulin.js';
import { diffMin, durAr } from '../../core/er/time.js';
import { plainNum } from '../../core/num.js';
import { dtField, quickBtns, T, ux } from './widgets.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const fx = (x, dp = 1) => F.num(x, dp);
const atOld = (old) => (old ? `${old.date}T${old.time}` : null);

// قراءة رقم من حقل: null لو فاضي، وخطأ عربي لو مش رقم.
function readNum(inp, label, { need = false } = {}) {
  const v = inp.num();
  if (v === null) {
    if (need) throw new Error(`اكتب ${label}`);
    return null;
  }
  if (Number.isNaN(v)) throw new Error(`${label}: رقم غير صالح`);
  return v;
}
function readDT(dt) {
  const t = dt.get();
  if (!t) throw new Error('اكتب الساعة والتاريخ');
  return t;
}
// زر إلغاء القيد (بسبب) ويقفل النافذة.
function voidRow(old, close, what) {
  return h(
    'div',
    { class: 'btn-row' },
    h('button', {
      type: 'button',
      class: 'btn small danger',
      text: `إلغاء ${what}`,
      onclick: async () => {
        if (await voidEntryFlow(old, what)) close();
      },
    }),
  );
}
async function saveEntry(kind, c, old, data, t, close, extra = null) {
  const entry = { kind, caseId: c.id, date: t.slice(0, 10), time: t.slice(11, 16), ...data };
  for (const k of Object.keys(entry)) if (entry[k] === undefined || entry[k] === null || entry[k] === '') delete entry[k];
  const e = await commitEntry(entry, old, extra);
  if (e) {
    close();
    toast('اتحفظ');
  }
  return e;
}

// ---------- السكر ----------
export function glucoseForm(c, old = null) {
  openSheet(old ? 'تعديل قراءة السكر' : 'قراءة سكر', (body, close) => {
    const cd = caseData(ctx.state, c.id);
    const err = errorBox();
    const val = numInput(old?.v ?? null, { placeholder: 'mg/dL' });
    val.inputMode = 'numeric';
    const kind = segmented(
      [
        { value: 'v', label: 'قراءة' },
        { value: 'hi', label: 'HI' },
        { value: 'lo', label: 'LO' },
      ],
      old?.hi ? 'hi' : old?.lo ? 'lo' : 'v',
      () => {
        valField.style.display = kind.value === 'v' ? '' : 'none';
        upd();
      },
    );
    const src = segmented(
      [
        { value: 'strip', label: 'جهاز (شريط)' },
        { value: 'lab', label: 'معمل' },
      ],
      old?.src || 'strip',
    );
    const dt = dtField('الساعة', atOld(old));
    const info = h('div', { class: 'eq' });
    const valField = field('السكر (mg/dL)', val);
    const upd = () => {
      clear(info);
      const t = dt.get();
      const prev = [...cd.glucose].reverse().find((g) => isNum(g.v) && t && g.at < t && (!old || g.e?.id !== old.id));
      const v = val.num();
      if (!prev) {
        info.style.display = 'none';
        return;
      }
      info.style.display = '';
      info.append(h('div', { text: `آخر قراءة: ${F.int(prev.v)} (${T(prev.at)})` }));
      if (kind.value === 'v' && isNum(v) && t) {
        const m = diffMin(prev.at, t);
        if (m > 0) {
          const perH = ((prev.v - v) / m) * 60;
          info.append(h('div', { class: perH > 100 || perH < 0 ? 'warnv' : '', text: `${perH >= 0 ? 'نازل' : 'طالع'} ${F.int(Math.abs(perH))} mg/dL في الساعة (في ${F.digits(durAr(m))})` }));
        }
      }
    };
    val.addEventListener('input', upd);
    dt.addEventListener('change', upd);
    upd();
    body.append(
      kind,
      valField,
      field('المصدر', src),
      dt,
      info,
      err,
      saveButton(
        'حفظ',
        async () => {
          const t = readDT(dt);
          const data = { src: src.value === 'lab' ? 'lab' : null };
          if (kind.value === 'v') data.v = readNum(val, 'قراءة السكر', { need: true });
          else data[kind.value] = true;
          await saveEntry('er.glucose', c, old, data, t, close);
        },
        err,
      ),
      old ? voidRow(old, close, 'القراءة') : null,
    );
    if (kind.value !== 'v') valField.style.display = 'none';
    if (!old) setTimeout(() => val.focus(), 60);
  });
}

// ---------- VBG ----------
export function vbgForm(c, old = null) {
  openSheet(
    old ? 'تعديل VBG' : 'VBG',
    (body, close) => {
      const cd = caseData(ctx.state, c.id);
      const err = errorBox();
      const cells = new Map();
      let scanned = false;
      const scan = h('textarea', { rows: 3, class: 'scan-box', placeholder: 'دوس هنا ← «مسح النص» من الكيبورد ووجّه الكاميرا على الورقة — أو الصق النص' });
      scan.dir = 'ltr';
      const scanInfo = h('div', { class: 'small muted' });
      const mk = (f) => {
        const inp = numInput(old?.v?.[f.k] ?? null);
        if (f.k === 'beecf' || f.k === 'beb') inp.inputMode = 'text';
        const hint = h('div', { class: 'vbg-hint' });
        const sign =
          f.k === 'beecf' || f.k === 'beb'
            ? h('button', {
                type: 'button',
                class: 'pm',
                text: '±',
                'aria-label': 'سالب/موجب',
                onclick: () => {
                  const v = inp.num();
                  if (isNum(v)) inp.value = plainNum(-v);
                  else inp.value = inp.value.startsWith('-') ? inp.value.slice(1) : '-' + inp.value;
                  upd();
                },
              })
            : null;
        const cell = h('div', { class: 'vbg-cell' }, h('label', {}, h('span', { text: f.label }), h('span', { class: 'u', text: f.unit })), h('div', { class: 'vbg-in' }, inp, sign), hint);
        inp.addEventListener('input', () => {
          cell.classList.remove('suspect');
          hint.textContent = '';
          upd();
        });
        cells.set(f.k, { f, inp, cell, hint });
        return cell;
      };
      const basic = h('div', { class: 'vbg-grid' }, VBG_FIELDS.filter((f) => f.basic).map(mk));
      const more = h('details', { class: 'more' }, h('summary', { text: 'باقي القيم (pO2، Hct، …)' }), h('div', { class: 'vbg-grid' }, VBG_FIELDS.filter((f) => !f.basic).map(mk)));
      if (old && VBG_FIELDS.some((f) => !f.basic && isNum(old.v?.[f.k]))) more.open = true;
      const sample = segmented(
        [
          { value: 'venous', label: 'Venous' },
          { value: 'arterial', label: 'Arterial' },
        ],
        old?.sample || 'venous',
      );
      const dt = dtField('ساعة العينة', atOld(old));
      const derived = h('div', { class: 'eq' });
      const read = (strict = false) => {
        const v = {};
        for (const [k, x] of cells) {
          const n = x.inp.num();
          if (n === null) continue;
          if (Number.isNaN(n)) {
            if (strict) throw new Error(`${x.f.label}: رقم غير صالح`);
            continue;
          }
          v[k] = n;
        }
        return v;
      };
      function upd() {
        clear(derived);
        const v = read();
        const d = vbgDerived(v);
        const lines = [];
        if (d.hco3Calc) lines.push(`HCO3 محسوب ≈ ${fx(d.hco3)}`);
        if (isNum(d.naCorr)) lines.push(`Na المصحح ≈ ${F.int(d.naCorr)}`);
        if (isNum(d.osm)) lines.push(`Effective Osm ≈ ${F.int(d.osm)}`);
        if (isNum(d.ag)) lines.push(`Anion gap ≈ ${F.int(d.ag)}`);
        else if (isNum(v.na) && isNum(d.hco3)) lines.push('الـ Anion gap محتاج Cl من المعمل');
        const k = cd.latest.ket;
        const cr = classifyCrisis({ glu: v.glu ?? null, ph: v.ph ?? null, hco3: d.hco3, bhb: k?.bhb ?? null, urine: k?.un ?? null, knownDm: c.dm?.status === 'known', osm: d.osm });
        if (cr.dka) lines.push(`حسب المعايير: DKA ${cr.severity ? SEVERITY_AR[cr.severity] : ''}${cr.euglycemic ? ' (euglycemic)' : ''}`);
        else if (cr.hhs) lines.push('حسب المعايير: HHS');
        else if (cr.mixed) lines.push('حسب المعايير: DKA + HHS');
        derived.style.display = lines.length ? '' : 'none';
        for (const l of lines) derived.append(h('div', { text: l }));
      }
      const doParse = () => {
        const r = parseVbgText(scan.value, { today: ctx.today() });
        const n = Object.keys(r.values).length;
        if (!n && !r.time) {
          scanInfo.textContent = scan.value.trim() ? 'ما قدرتش أقرا قيم من النص ده — اكتبها بإيدك تحت' : '';
          return;
        }
        for (const x of cells.values()) {
          x.cell.classList.remove('suspect');
          x.hint.textContent = '';
        }
        for (const [k, v] of Object.entries(r.values)) {
          const x = cells.get(k);
          if (!x) continue;
          x.inp.value = plainNum(v);
          if (r.suspect[k]) {
            x.cell.classList.add('suspect');
            x.hint.textContent = r.suspect[k];
          }
          if (!x.f.basic) more.open = true;
        }
        const cur = dt.get() || '';
        if (r.date || r.time) dt.set(`${r.date || cur.slice(0, 10) || ctx.today()}T${r.time || cur.slice(11, 16) || '00:00'}`);
        if (r.sample === 'venous' || r.sample === 'arterial') sample.set(r.sample);
        scanned = true;
        const sus = Object.keys(r.suspect).length;
        scanInfo.textContent = `اتقرت ${F.int(n)} قيمة${r.time ? ` — الساعة ${F.digits(r.time)}` : ''}${sus ? ` — راجع الملوّن (${F.int(sus)})` : ''}${r.notes.length ? ` — ${r.notes.join('، ')}` : ''}`;
        upd();
      };
      let timer = null;
      scan.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(doParse, 250);
      });
      upd();
      body.append(
        old ? null : h('div', { class: 'card small scan' }, h('div', { class: 'label-row' }, h('span', { class: 'lbl', text: 'مسح الورقة بالكاميرا' })), scan, scanInfo, h('div', { class: 'small muted', text: 'على الآيفون: دوس في الخانة ← أيقونة «مسح النص» فوق الكيبورد ← وجّه الكاميرا على الورقة ← «إدراج». النص نفسه ما بيتحفظش.' })),
        basic,
        more,
        derived,
        field('نوع العينة', sample),
        dt,
        err,
        saveButton(
          'حفظ',
          async () => {
            const v = read(true);
            if (!Object.keys(v).length) throw new Error('أدخل قيمة واحدة على الأقل');
            const t = readDT(dt);
            await saveEntry('er.vbg', c, old, { v, sample: sample.value, src: scanned ? 'scan' : old?.src || 'manual' }, t, close);
          },
          err,
        ),
        old ? voidRow(old, close, 'الـ VBG') : null,
      );
    },
    { wide: true },
  );
}

// ---------- الكيتونات ----------
export function ketonesForm(c, old = null) {
  openSheet(old ? 'تعديل الكيتونات' : 'كيتونات', (body, close) => {
    const err = errorBox();
    const bhb = numInput(old?.bhb ?? null, { placeholder: 'mmol/L' });
    const urine = segmented([{ value: '', label: '—' }, ...URINE_KETONES.map((u) => ({ value: u.v, label: u.l }))], old?.urine || '');
    const dt = dtField('الساعة', atOld(old));
    body.append(
      field('BHB في الدم (mmol/L)', bhb),
      field('كيتونات البول', urine),
      dt,
      err,
      saveButton(
        'حفظ',
        async () => {
          const b = readNum(bhb, 'BHB');
          if (b === null && !urine.value) throw new Error('أدخل BHB أو كيتونات البول');
          await saveEntry('er.ketones', c, old, { bhb: b, urine: urine.value || null }, readDT(dt), close);
        },
        err,
      ),
      old ? voidRow(old, close, 'القراءة') : null,
    );
  });
}

// ---------- الإنسولين ----------
const RATE_KEY = { drops: 'drops', mlh: 'mlh', bottle: 'hours' };
const RATE_UNIT = { drops: 'نقطة/دقيقة', mlh: 'ml/h', bottle: 'ساعة للقزازة' };

export function insulinForm(c, old = null, { route: r0 = null } = {}) {
  openSheet(
    old ? 'تعديل الإنسولين' : 'إنسولين',
    (body, close) => {
      const s = ctx.state;
      const cd = caseData(s, c.id);
      const st = erSettings(s);
      const err = errorBox();
      const running = cd.ivRunning && (!old || cd.ivRunning.e.id !== old.id) ? cd.ivRunning : null;
      const lastIv = old?.route === 'iv' ? old : [...cd.segments].reverse()[0]?.e || null;
      let route = old?.route || r0 || 'iv';
      const routeSeg = segmented(
        INSULIN_ROUTES.filter((r) => r.v !== 'stop' || running || old?.route === 'stop').map((r) => ({ value: r.v, label: r.ar })),
        route,
        (v) => {
          route = v;
          render();
        },
      );
      const weight = numInput(cd.weight, { placeholder: 'kg' });
      const dt = dtField('الساعة', atOld(old));
      // IV
      const units = numInput(lastIv?.units ?? st.bagUnits);
      const vol = numInput(lastIv?.vol ?? st.bagVol);
      let mode = lastIv?.mode || 'drops';
      let df = lastIv?.df || cd.df;
      const rateIn = numInput(lastIv ? lastIv[RATE_KEY[mode]] ?? null : null);
      const rateField = field(RATE_UNIT[mode], rateIn);
      const modeSeg = segmented(
        RATE_MODES.map((m) => ({ value: m.v, label: m.ar })),
        mode,
        (v) => {
          // حوّل القيمة الحالية للطريقة الجديدة
          const r = ivRate(ivData(), { df });
          mode = v;
          const x = v === 'drops' ? r.dpm : v === 'mlh' ? r.mlh : r.hours;
          rateIn.value = isNum(x) ? plainNum(Math.round(x * 10) / 10) : '';
          rateField.querySelector('label').textContent = RATE_UNIT[mode];
          renderAdj();
          upd();
        },
      );
      const dfOpts = [...new Set([...DROP_FACTORS, df])].sort((a, b) => a - b);
      const dfSeg = segmented(
        dfOpts.map((x) => ({ value: x, label: `${x}${x === 60 ? ' (micro)' : ''}` })),
        df,
        (v) => {
          df = v;
          upd();
        },
      );
      const adj = h('div', {});
      const renderAdj = () => {
        clear(adj);
        const steps = mode === 'drops' ? [-5, -2, -1, 1, 2, 5] : mode === 'mlh' ? [-10, -5, 5, 10] : [-1, 1];
        adj.append(
          quickBtns(
            steps.map((x) => ({ value: x, label: x > 0 ? `+${x}` : `−${-x}` })),
            (x) => {
              const v = rateIn.num();
              const nv = Math.max(0, (isNum(v) ? v : 0) + x);
              rateIn.value = plainNum(nv);
              upd();
            },
            'ltr',
          ),
        );
      };
      const uhIn = numInput(null, { placeholder: 'U/h' });
      const eq = h('div', { class: 'eq' });
      const sug = h('div', {});
      const ivData = () => ({ units: units.num(), vol: vol.num(), mode, [RATE_KEY[mode]]: rateIn.num(), df: mode === 'drops' ? df : null });
      // IM / SC / bolus
      const dose = numInput(old?.dose ?? null, { placeholder: 'وحدة' });
      const scType = segmented(SC_TYPES.map((x) => ({ value: x.v, label: x.en.split(' (')[0] })), old?.type || 'regular');
      const stopIv = running && !old ? checkbox('وقّف الـ IV مع الجرعة دي', false) : null;
      const reason = textInput(old?.reason || '', 'السبب (اختياري)');
      const box = h('div', {});

      function upd() {
        clear(eq);
        clear(sug);
        const w = weight.num();
        const wOk = isNum(w) && w > 0 ? w : null;
        if (route === 'iv') {
          const r = ivRate(ivData(), { weight: wOk, df });
          const bits = [];
          if (isNum(r.mlh) && mode !== 'mlh') bits.push(`${fx(r.mlh)} ml/h`);
          if (isNum(r.dpm) && mode !== 'drops') bits.push(`${fx(r.dpm)} نقطة/د`);
          if (isNum(r.uh)) bits.push(`${fx(r.uh)} U/h`);
          if (isNum(r.ukgh)) bits.push(`${fx(r.ukgh, 2)} U/kg/h`);
          eq.append(h('div', { class: 'eq-main', text: bits.length ? `= ${bits.join(' = ')}` : 'اكتب المعدل' }));
          if (isNum(r.hours) && mode !== 'bottle') eq.append(h('div', { class: 'small', text: `المحلول يخلص في ${F.digits(durAr(r.hours * 60))}` }));
          if (isNum(r.conc)) eq.append(h('div', { class: 'small muted', text: ux(`التركيز ${fx(r.conc, 2)} U/ml`) }));
          if (running && running.r.uh !== null) eq.append(h('div', { class: 'small muted', text: ux(`الحالي: ${fx(running.r.uh)} U/h (${running.e.mode === 'drops' ? `${fx(running.e.drops)} نقطة/د` : running.e.mode === 'mlh' ? `${fx(running.e.mlh)} ml/h` : `في ${fx(running.e.hours)} س`}) من ${T(running.from)}`) }));
          if (wOk) {
            const list = suggestIv({ weight: wOk, units: units.num(), vol: vol.num(), df, perKg: st.sugIv });
            if (list.length)
              sug.append(
                h('div', { class: 'small muted', text: `اقتراحات بالوزن (${fx(wOk)} kg) — اختار أو اكتب بنفسك:` }),
                quickBtns(
                  list.map((x) => ({ value: x, label: `${x.perKg} U/kg/h = ${fx(x.uh)} U/h${isNum(x.dpm) && mode === 'drops' ? ` → ${F.int(x.dpm)} نقطة` : isNum(x.mlh) && mode === 'mlh' ? ` → ${fx(x.mlh)} ml/h` : ''}` })),
                  (x) => {
                    const v = mode === 'drops' ? x.dpm : mode === 'mlh' ? x.mlh : x.hours;
                    if (isNum(v)) rateIn.value = plainNum(Math.round(v * 10) / 10);
                    upd();
                  },
                ),
              );
          }
        } else if (route !== 'stop') {
          const d = dose.num();
          if (wOk && isNum(d)) eq.append(h('div', { text: ux(`= ${fx(d / wOk, 2)} U/kg`) }));
          eq.style.display = eq.childNodes.length ? '' : 'none';
          const list = suggestDose(wOk, route === 'im' ? st.sugIm : route === 'ivb' ? st.sugIvb : []);
          if (list.length)
            sug.append(
              h('div', { class: 'small muted', text: `اقتراحات بالوزن (${fx(wOk)} kg):` }),
              quickBtns(
                list.map((x) => ({ value: x.dose, label: `${x.perKg} U/kg = ${fx(x.dose)} U` })),
                (v) => {
                  dose.value = plainNum(v);
                  upd();
                },
              ),
            );
          return;
        }
        eq.style.display = route === 'stop' ? 'none' : '';
      }
      function render() {
        clear(box);
        if (route === 'iv') {
          box.append(
            h('div', { class: 'grid2' }, field('وحدات الإنسولين في المحلول', units), field('حجم المحلول (ml)', vol)),
            field('المعدل بـ', modeSeg),
            rateField,
            adj,
            mode === 'drops' ? field('نقط الجهاز في الـ ml', dfSeg) : null,
            eq,
            field('أو احسب من U/h', uhIn, 'اكتب الوحدات في الساعة اللي عاوزها ويتحسب المعدل'),
            sug,
          );
          renderAdj();
        } else if (route === 'stop') {
          box.append(field('السبب', reason));
        } else {
          box.append(field('الجرعة (وحدة)', dose), route === 'sc' ? field('النوع', scType) : null, eq, sug, stopIv);
          if (stopIv) stopIv.input.checked = route === 'im';
          if (route === 'sc') box.append(h('div', { class: 'small muted', text: 'مع التحويل لـ SC: خلّي الـ IV شغال ساعة–ساعتين بعد أول basal.' }));
        }
        upd();
      }
      for (const el of [units, vol, rateIn, weight, dose]) el.addEventListener('input', upd);
      uhIn.addEventListener('input', () => {
        const x = fromUh(uhIn.num(), { units: units.num(), vol: vol.num(), df });
        if (!x) return;
        const v = mode === 'drops' ? x.dpm : mode === 'mlh' ? x.mlh : x.hours;
        if (isNum(v)) rateIn.value = plainNum(Math.round(v * 10) / 10);
        upd();
      });
      render();
      body.append(
        routeSeg,
        box,
        field('الوزن (اختياري — للاقتراحات والمكافئ)', weight),
        dt,
        err,
        saveButton(
          'حفظ',
          async () => {
            const t = readDT(dt);
            const w = readNum(weight, 'الوزن');
            let data;
            if (route === 'iv') {
              data = { route, units: readNum(units, 'وحدات الإنسولين', { need: true }), vol: readNum(vol, 'حجم المحلول', { need: true }), mode, [RATE_KEY[mode]]: readNum(rateIn, 'المعدل', { need: true }) };
              if (mode === 'drops') data.df = df;
            } else if (route === 'stop') {
              if (!running && old?.route !== 'stop') throw new Error('مفيش إنسولين IV شغال');
              data = { route, reason: reason.value.trim() || null };
            } else {
              data = { route, dose: readNum(dose, 'الجرعة', { need: true }) };
              if (route === 'sc') data.type = scType.value;
            }
            const stop = stopIv && route !== 'iv' && route !== 'stop' && stopIv.input.checked;
            await saveEntry('er.insulin', c, old, data, t, close, (b) => {
              if (w !== null && w !== c.weight) b.upsert('er.case', { id: c.id, weight: w });
              if (stop) b.addEntry({ kind: 'er.insulin', caseId: c.id, date: t.slice(0, 10), time: t.slice(11, 16), route: 'stop', reason: route.toUpperCase() });
            });
          },
          err,
        ),
        old ? voidRow(old, close, 'الإنسولين') : null,
      );
    },
    { wide: true },
  );
}

// ---------- المحاليل ----------
export function fluidForm(c, old = null) {
  openSheet(old ? 'تعديل المحلول' : 'محلول', (body, close) => {
    const s = ctx.state;
    const cd = caseData(s, c.id);
    const err = errorBox();
    const list = [...erFluidsMap(s).values()].filter((f) => !f.hidden || f.id === old?.fluid);
    let fluid = old ? old.fluid || '_other' : list[0]?.id;
    const name = textInput(old?.name || '', 'اسم المحلول');
    const nameField = field('اسم المحلول', name);
    const vol = numInput(old?.vol ?? (list.find((f) => f.id === fluid)?.vol || 500));
    const hours = numInput(old?.hours ?? null, { placeholder: 'ساعة' });
    const add = textInput(old?.add || '', 'مثلاً KCl 15% 1 amp');
    const eq = h('div', { class: 'eq' });
    const upd = () => {
      const r = fluidRate({ vol: vol.num(), hours: hours.num() }, cd.df);
      eq.textContent = isNum(r.mlh) ? ux(`= ${fx(r.mlh)} ml/h ≈ ${F.int(r.dpm)} نقطة/د (جهاز ${F.int(cd.df)})`) : 'اكتب الحجم وفي كام ساعة';
    };
    const fl = chips(
      [...list.map((f) => ({ value: f.id, label: f.name })), { value: '_other', label: 'أخرى' }],
      fluid,
      (v) => {
        fluid = v;
        nameField.style.display = v === '_other' ? '' : 'none';
        const f = list.find((x) => x.id === v);
        if (f?.vol && !old) vol.value = plainNum(f.vol);
        upd();
      },
    );
    nameField.style.display = fluid === '_other' ? '' : 'none';
    for (const el of [vol, hours]) el.addEventListener('input', upd);
    upd();
    const dt = dtField('بدأ الساعة', atOld(old));
    body.append(
      field('المحلول', fl),
      nameField,
      field('حجم القزازة (ml)', vol),
      quickBtns([250, 500, 1000].map((x) => ({ value: x, label: `${x}` })), (x) => {
        vol.value = plainNum(x);
        upd();
      }),
      field('في كام ساعة؟', hours),
      quickBtns([0.5, 1, 2, 3, 4, 6, 8, 12].map((x) => ({ value: x, label: x === 0.5 ? 'نص ساعة' : `${x} س` })), (x) => {
        hours.value = plainNum(x);
        upd();
      }),
      eq,
      field('إضافات', add),
      quickBtns(FLUID_ADDS.map((x) => ({ value: x, label: x })), (x) => (add.value = add.value ? `${add.value} + ${x}` : x)),
      dt,
      err,
      saveButton(
        'حفظ',
        async () => {
          const data = { vol: readNum(vol, 'الحجم', { need: true }), hours: readNum(hours, 'المدة بالساعات', { need: true }), add: add.value.trim() || null };
          if (fluid === '_other') {
            if (!name.value.trim()) throw new Error('اكتب اسم المحلول');
            data.name = name.value.trim();
          } else data.fluid = fluid;
          await saveEntry('er.fluid', c, old, data, readDT(dt), close);
        },
        err,
      ),
      old ? voidRow(old, close, 'المحلول') : null,
    );
  });
}

// ---------- دوا مرة واحدة ----------
export function medForm(c, old = null) {
  openSheet(old ? 'تعديل الدوا' : 'دوا', (body, close) => {
    const err = errorBox();
    const drugs = [...erDrugsMap(ctx.state).values()].filter((d) => !d.hidden);
    let drugId = old?.drug || null;
    const name = textInput(old?.name || '', 'اسم الدوا');
    const dose = numInput(old?.dose ?? null);
    const unit = segmented(MED_UNITS.map((u) => ({ value: u, label: u })), old?.unit || 'mg');
    const route = segmented(MED_ROUTES.map((u) => ({ value: u, label: u })), old?.route || 'IV');
    const pick = h(
      'div',
      { class: 'chips' },
      drugs.map((d) =>
        h('button', {
          type: 'button',
          class: 'chip',
          text: d.name,
          onclick: () => {
            drugId = d.id;
            name.value = d.name;
            dose.value = d.dose !== undefined && d.dose !== null ? plainNum(d.dose) : '';
            if (d.unit) unit.set(d.unit);
            if (d.route) route.set(d.route);
          },
        }),
      ),
    );
    name.addEventListener('input', () => (drugId = null));
    const dt = dtField('الساعة', atOld(old));
    body.append(
      old ? null : field('اختيار سريع', pick),
      field('الدوا', name),
      field('الجرعة', dose),
      field('الوحدة', unit),
      field('طريقة الإعطاء', route),
      dt,
      err,
      saveButton(
        'حفظ',
        async () => {
          if (!name.value.trim()) throw new Error('اكتب اسم الدوا');
          await saveEntry('er.med', c, old, { name: name.value.trim(), drug: drugId, dose: readNum(dose, 'الجرعة'), unit: unit.value, route: route.value }, readDT(dt), close);
        },
        err,
      ),
      old ? voidRow(old, close, 'الدوا') : null,
    );
  });
}

// ---------- علامات حيوية ----------
export function vitalsForm(c, old = null) {
  openSheet(old ? 'تعديل العلامات الحيوية' : 'علامات حيوية', (body, close) => {
    const err = errorBox();
    const ins = new Map();
    const grid = h(
      'div',
      { class: 'grid3' },
      VITALS.filter((v) => v.k !== 'rbs').map((v) => {
        const inp = numInput(old?.v?.[v.k] ?? null, { placeholder: v.unit || '' });
        ins.set(v.k, inp);
        return field(v.en, inp);
      }),
    );
    const dt = dtField('الساعة', atOld(old));
    body.append(
      grid,
      dt,
      err,
      saveButton(
        'حفظ',
        async () => {
          const v = {};
          for (const [k, inp] of ins) {
            const x = readNum(inp, VITALS.find((y) => y.k === k).en);
            if (x !== null) v[k] = x;
          }
          if (!Object.keys(v).length) throw new Error('أدخل قيمة واحدة على الأقل');
          await saveEntry('er.vitals', c, old, { v }, readDT(dt), close);
        },
        err,
      ),
      old ? voidRow(old, close, 'العلامات') : null,
    );
  });
}

// ---------- ملاحظة ----------
export function erNoteForm(c, old = null) {
  openSheet(old ? 'تعديل الملاحظة' : 'ملاحظة', (body, close) => {
    const err = errorBox();
    const text = textArea(old?.text || '', 'إيه اللي حصل؟', 4);
    const dt = dtField('الساعة', atOld(old));
    body.append(
      field('الملاحظة', text),
      dt,
      err,
      saveButton(
        'حفظ',
        async () => {
          if (!text.value.trim()) throw new Error('اكتب الملاحظة');
          await saveEntry('er.note', c, old, { text: text.value.trim() }, readDT(dt), close);
        },
        err,
      ),
      old ? voidRow(old, close, 'الملاحظة') : null,
    );
  });
}

// فتح نموذج القيد للتعديل/الإلغاء.
export const ENTRY_FORMS = { 'er.glucose': glucoseForm, 'er.vbg': vbgForm, 'er.ketones': ketonesForm, 'er.insulin': insulinForm, 'er.fluid': fluidForm, 'er.med': medForm, 'er.vitals': vitalsForm, 'er.note': erNoteForm };
export function openEntry(c, e) {
  const f = ENTRY_FORMS[e.kind];
  if (f) f(c, e);
}
export const entryTitle = (e) => describeEntry(ctx.state, e);
