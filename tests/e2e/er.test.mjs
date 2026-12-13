// الاستقبال في المتصفح (محاكاة iPhone): حالة DKA من أولها لآخرها في شيفت، ثم مريض راجع بهبوط، والإعدادات.
// بيانات وهمية فقط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, go, sheet } from './helpers.mjs';

const noSheet = (page) => page.waitForFunction(() => !document.querySelector('.sheet'));
const caseBase = (page) => page.evaluate(() => location.hash.split('/').slice(0, 4).join('/'));
const strip = (s) => s.replace(/[⁦-⁩]/g, '');

async function newCase(page, { name, sex = 'ذكر', age = '24', dx = 'DKA', weight = null, pick = false, ago = '−1 س' }) {
  await go(page, '#/er');
  await page.locator('.fab').click();
  const s = sheet(page);
  await s.locator('.field', { hasText: 'الاسم' }).locator('input').fill(name);
  if (pick) {
    await s.locator('.row', { hasText: name }).first().click();
    await s.locator('.banner', { hasText: 'دخل قبل كده' }).waitFor();
  } else {
    await s.getByRole('radio', { name: sex }).click();
    await s.locator('.field', { hasText: 'السن' }).locator('input').fill(age);
  }
  await s.getByRole('button', { name: ago }).click();
  await s.getByRole('button', { name: dx, exact: true }).click();
  if (weight) await s.locator('.field', { hasText: 'الوزن' }).locator('input').fill(weight);
  await s.getByRole('button', { name: 'ابدأ الحالة' }).click();
  await page.waitForFunction(() => /#\/er\/case\//.test(location.hash));
  await noSheet(page);
  return caseBase(page);
}

test('حالة DKA كاملة: VBG بالمسح، إنسولين بالنقط، تنبيهات، الأسباب، العرض، المصير، التسليم', async () => {
  const app = await launch();
  const { page, errors } = app;
  try {
    await openApp(page, app.url);
    await page.locator('.tabbar a', { hasText: 'الاستقبال' }).click();
    await page.waitForFunction(() => location.hash === '#/er');
    assert.match(await page.locator('main').innerText(), /مفيش شيفت مفتوح/);

    const H = await newCase(page, { name: 'مريض استقبال أول', weight: '60' });
    assert.match(await page.locator('.er-head').innerText(), /DKA/);
    // الشيفت بدأ لوحده مع أول حالة
    await go(page, '#/er');
    assert.match(await page.locator('main').innerText(), /الشيفت شغال/);
    // الرئيسية فيها سطر بحالات الاستقبال المفتوحة
    await go(page, '#/');
    assert.match(await page.locator('main').innerText(), /الاستقبال: 1 حالة مفتوحة/);
    await page.locator('.banner', { hasText: 'الاستقبال' }).getByRole('button', { name: 'افتح' }).click();
    await page.waitForFunction(() => location.hash === '#/er');
    await go(page, H);

    // VBG: نص «مسح النص» بأخطاء قراءة شائعة (O بدل 0، مسافات، Glu بالـ mmol)
    await page.getByRole('button', { name: '+ VBG' }).click();
    let s = sheet(page);
    await s.locator('textarea.scan-box').fill('GEM Premier 3000\nVenous\npH 7.O8\npCO2 22 mmHg\nNa+ 133 mmol/L\nK+ 3.2 mmol/L\nGlu 28.9 mmol/L\nHC03- 6.5 mmol/L\nBEecf - 22.0 mmol/L');
    await page.waitForFunction(() => document.querySelector('.sheet .vbg-cell input')?.value === '7.08');
    const cells = await s.locator('.vbg-cell input').evaluateAll((els) => els.map((e) => e.value));
    assert.ok(cells.includes('520') || cells.includes('521'), 'Glu اتحول من mmol/L');
    assert.ok(cells.includes('6.5'));
    await s.getByRole('button', { name: '−30 د' }).click();
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    let head = await page.locator('.er-head').innerText();
    assert.match(head, /7\.08/);
    assert.match(head, /3\.2/);
    let main = await page.locator('main').innerText();
    assert.match(main, /البوتاسيوم واطي/);
    assert.match(main, /عوّض البوتاسيوم قبل ما تبدأ الإنسولين/);

    // إنسولين IV في محلول بالنقط: 50 U في 500 ml بـ 20 نقطة/د على جهاز 20 = 60 ml/h = 6 U/h
    await page.getByRole('button', { name: '+ إنسولين' }).click();
    s = sheet(page);
    await s.locator('.field', { hasText: 'نقطة/دقيقة' }).last().locator('input').fill('20');
    assert.match(await s.locator('.eq').first().innerText(), /60 ml\/h = 6 U\/h = 0\.1 U\/kg\/h/);
    assert.match(await s.innerText(), /0\.1 U\/kg\/h = 6 U\/h → 20 نقطة/, 'اقتراح بالوزن');
    await s.getByRole('button', { name: '−30 د' }).click();
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    assert.match(await page.locator('.er-head').innerText(), /6 U\/h/);
    main = await page.locator('main').innerText();
    assert.match(main, /أجّل\/وقّف الإنسولين/);
    assert.match(main, /القياس الجاي|القياس متأخر/);

    // محلول: NS قزازة 500 في ساعة
    await page.getByRole('button', { name: '+ محلول' }).click();
    s = sheet(page);
    await s.locator('.field', { hasText: 'في كام ساعة' }).locator('input').fill('1');
    assert.match(await s.locator('.eq').innerText(), /500 ml\/h/);
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);

    // سكر 230 ← ضيف dextrose
    await page.getByRole('button', { name: '+ سكر' }).click();
    s = sheet(page);
    await s.locator('input[inputmode]').first().fill('230');
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    main = await page.locator('main').innerText();
    assert.match(main, /ضيف dextrose/);
    assert.match(main, /السكر نازل بسرعة/);

    // الأوقات المهمة: بداية الإنسولين مقترحة ← تأكيد
    const ms = page.locator('.ms', { hasText: 'بداية الإنسولين' });
    assert.match(await ms.innerText(), /مقترح/);
    await ms.getByRole('button', { name: 'تأكيد' }).click();
    await page.waitForFunction(() => /✓/.test(document.querySelector('.ms')?.innerText || ''));

    // الأسباب: مريض سكر + Missed doses (Bolus، الغدا) + Abscess بمكانه
    await go(page, `${H}/cause`);
    await page.locator('.fab').click();
    s = sheet(page);
    await s.getByRole('radio', { name: 'مريض سكر', exact: true }).click();
    await s.getByRole('button', { name: 'Missed doses' }).click();
    await s.locator('.factor-detail').getByRole('radio', { name: 'Bolus', exact: true }).click();
    await s.locator('.factor-detail').getByRole('button', { name: /Lunch/ }).click();
    await s.getByRole('button', { name: 'Abscess', exact: true }).click();
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    assert.match(await s.locator('.form-error').innerText(), /المكان/, 'تفصيلة مطلوبة');
    await s.locator('.factor-detail', { hasText: 'المكان' }).locator('input').first().fill('gluteal');
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    main = await page.locator('main').innerText();
    assert.match(main, /Missed insulin doses \(Bolus; Lunch\)/);
    assert.match(main, /Abscess \(gluteal\)/);

    // العروض: جراحة عامة اتبلغ ← مستني رد
    await go(page, `${H}/consults`);
    await page.locator('.fab').click();
    s = sheet(page);
    await s.getByRole('button', { name: 'جراحة عامة' }).click();
    await s.getByText('العرض اتكتب في التذكرة').click();
    await s.getByText('اتبلغ', { exact: true }).click();
    await s.locator('.field', { hasText: 'اتبلغ مين' }).locator('input').fill('نائب الجراحة');
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    assert.match(await page.locator('.card.consult').innerText(), /مستني رد/);

    // النص الإنجليزي: من غير اسم افتراضياً
    await go(page, `${H}/text`);
    let text = strip(await page.locator('pre.er-text').innerText());
    assert.match(text, /Regular insulin IV infusion 50 U in 500 ml at 20 drops\/min/);
    assert.match(text, /Precipitating: Missed insulin doses/);
    assert.match(text, /General surgery/);
    assert.doesNotMatch(text, /مريض استقبال أول/);
    await page.getByText('بالاسم').click();
    text = strip(await page.locator('pre.er-text').innerText());
    assert.match(text, /مريض استقبال أول/);

    // التذكرة: الأقسام المكتوبة بس
    await go(page, `${H}/ticket`);
    main = await page.locator('main').innerText();
    assert.match(main, /Fluid infusion/);
    assert.match(main, /Consultation requests/);
    assert.doesNotMatch(main, /Physical findings/);

    // المصير: حجز دور ← الحالة تتقفل
    await go(page, `${H}/now`);
    await page.getByRole('button', { name: 'المصير / إنهاء الحالة' }).click();
    s = sheet(page);
    await s.getByRole('button', { name: 'حجز دور' }).click();
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    assert.match(await page.locator('.er-head').innerText(), /حجز دور/);
    await go(page, '#/er');
    assert.match(await page.locator('main').innerText(), /الحالات المفتوحة \(0\)/);
    await go(page, '#/');
    assert.doesNotMatch(await page.locator('main').innerText(), /حالة مفتوحة/);
    await go(page, '#/er');

    // إنهاء الشيفت ← ورقة التسليم
    await page.getByRole('button', { name: 'إنهاء الشيفت' }).click();
    s = sheet(page);
    await s.getByRole('button', { name: 'إنهاء الشيفت' }).click();
    await page.locator('.sheet', { hasText: 'ورقة التسليم' }).waitFor();
    const ho = strip(await page.locator('.sheet pre.er-text').innerText());
    assert.match(ho, /ER handover/);
    assert.match(ho, /Closed:/);
    assert.match(ho, /Admitted \(ward\)/);
    await page.locator('.sheet-head button').last().click();
    await noSheet(page);
    assert.match(await page.locator('main').innerText(), /مفيش شيفت مفتوح/);

    // الإحصائيات
    await go(page, '#/er/stats');
    main = await page.locator('main').innerText();
    assert.match(main, /DKA/);
    assert.match(main, /Missed doses/);
    assert.match(main, /بداية الإنسولين/);

    // البيانات باقية بعد إعادة الفتح
    await page.reload();
    await page.waitForSelector('.tabbar');
    await go(page, '#/er/patients');
    assert.match(await page.locator('main').innerText(), /مريض استقبال أول/);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

test('مريض راجع بهبوط: «دخل قبل كده»، أسباب الهبوط، والإعدادات', async () => {
  const app = await launch();
  const { page, errors } = app;
  try {
    await openApp(page, app.url);
    await newCase(page, { name: 'مريض راجع', sex: 'أنثى', age: '70', dx: 'DKA' });
    // مريض بنفس الاسم يتلقط من البحث
    const H = await newCase(page, { name: 'مريض راجع', dx: 'Hypoglycemia', pick: true, ago: 'دلوقتي' });
    assert.match(await page.locator('.er-head').innerText(), /دخل من/);
    await go(page, '#/er');
    assert.match(await page.locator('main').innerText(), /الحالات المفتوحة \(2\)/);

    // أسباب الهبوط: مش مريض سكر + Critical sample (مطلوب يتحدد اتسحب ولا لأ)
    await go(page, `${H}/cause`);
    await page.locator('.fab').click();
    let s = sheet(page);
    await s.getByRole('radio', { name: 'مش مريض سكر' }).click();
    assert.match(await s.innerText(), /محاولة انتحار/);
    assert.doesNotMatch(await s.innerText(), /Missed doses/, 'أسباب الـ DKA مخفية في الهبوط');
    await s.getByRole('button', { name: 'Critical sample' }).click();
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    assert.match(await s.locator('.form-error').innerText(), /اتسحب/);
    await s.locator('.factor-detail').getByRole('radio', { name: /Taken/ }).first().click();
    await s.locator('.factor-detail').getByRole('button', { name: 'C-peptide' }).click();
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    assert.match(await page.locator('main').innerText(), /Critical sample \(Taken; C-peptide\)/);

    // سكر LO ← تنبيه سكر واطي
    await go(page, `${H}/now`);
    await page.getByRole('button', { name: '+ سكر' }).click();
    s = sheet(page);
    await s.getByRole('radio', { name: 'LO' }).click();
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    assert.match(await page.locator('main').innerText(), /سكر واطي/);

    // الإعدادات: نقط الجهاز 15 ← تبقى الافتراضي في نموذج الإنسولين لحالة جديدة
    await go(page, '#/er/settings');
    await page.locator('.field', { hasText: 'نقط جهاز المحلول الافتراضي' }).getByRole('radio', { name: '15' }).click();
    await page.waitForTimeout(150);
    const H3 = await newCase(page, { name: 'مريض تالت', dx: 'DKA' });
    await go(page, H3);
    await page.getByRole('button', { name: '+ إنسولين' }).click();
    s = sheet(page);
    assert.equal(await s.locator('.field', { hasText: 'نقط الجهاز' }).locator('.seg-btn.on').innerText(), '15');
    await s.locator('.sheet-head button').click();
    await noSheet(page);

    // قائمة الأسباب: إضافة بند جديد للاختيار السريع
    await go(page, '#/er/lists/factor');
    await page.locator('.fab').click();
    s = sheet(page);
    await s.locator('.field', { hasText: 'الاسم' }).locator('input').fill('سبب تجريبي');
    await s.getByRole('button', { name: 'إضافة', exact: true }).click();
    await noSheet(page);
    assert.match(await page.locator('main').innerText(), /سبب تجريبي/);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});

// ضغط مطوّل حقيقي باللمس (CDP): لمسة ثابتة ~0.7 ثانية على نص العنصر.
async function longPress(page, loc) {
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('الضغط المطوّل: إنهاء الحالة بسرعة (حجز دور باسمه ومكانه، خروج بالتحسن، تحويل بالتنسيق)، ومسح شيفت التجربة واسترجاعه', async () => {
  const app = await launch();
  const { page, errors } = app;
  try {
    await openApp(page, app.url);
    await newCase(page, { name: 'تجربة أولى', dx: 'DKA' });
    await newCase(page, { name: 'تجربة تانية', dx: 'Hypoglycemia', ago: 'دلوقتي' });
    await newCase(page, { name: 'تجربة تالتة', dx: 'DKA', ago: 'دلوقتي' });
    await go(page, '#/er');
    let main = await page.locator('main').innerText();
    assert.match(main, /الحالات المفتوحة \(3\)/);
    assert.match(main, /اضغط مطوّل على الحالة/);

    // ضغط مطوّل ← نافذة الإنهاء السريع، والحالة ما تتفتحش
    await longPress(page, page.locator('.case-row', { hasText: 'تجربة أولى' }));
    let s = sheet(page);
    await s.locator('.sheet-head', { hasText: 'إنهاء الحالة — تجربة أولى' }).waitFor();
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => location.hash), '#/er');
    assert.equal(await page.locator('.sheet').count(), 1, 'اللمسة ما قفلتش النافذة ولا فتحت غيرها');
    // حجز دور: اسم الدور ومكانه
    await s.getByRole('button', { name: 'حجز دور' }).click();
    await s.locator('.field', { hasText: 'اسم الدور' }).locator('input').fill('باطنة 3');
    await s.locator('.field', { hasText: 'المكان' }).locator('input').fill('الدور الرابع');
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    assert.equal(await page.evaluate(() => location.hash), '#/er');
    assert.match(await page.locator('main').innerText(), /الحالات المفتوحة \(2\)/);
    await page.locator('details.more summary', { hasText: 'اتقفلت في الشيفت ده' }).click();
    assert.match(strip(await page.locator('main').innerText()), /حجز دور — باطنة 3، الدور الرابع/);

    // خروج بالتحسن بلمسة واحدة
    await longPress(page, page.locator('.case-row', { hasText: 'تجربة تانية' }));
    s = sheet(page);
    await s.getByRole('button', { name: 'خروج بالتحسن' }).click();
    await noSheet(page);
    assert.match(await page.locator('main').innerText(), /الحالات المفتوحة \(1\)/);

    // لو قفلت النافذة من غير حفظ، اللمسة العادية بعدها على نفس الحالة تفتحها عادي
    await longPress(page, page.locator('.case-row', { hasText: 'تجربة تالتة' }));
    await sheet(page).locator('.sheet-head button').click();
    await noSheet(page);
    await page.locator('.case-row', { hasText: 'تجربة تالتة' }).tap();
    await page.waitForFunction(() => /#\/er\/case\//.test(location.hash));
    await go(page, '#/er');

    // التحويل متعلّم «بالتنسيق» لوحده، والحجز التاني بيقترح الدور اللي فات ويكمّل مكانه
    await longPress(page, page.locator('.case-row', { hasText: 'تجربة تالتة' }));
    s = sheet(page);
    await s.getByRole('button', { name: 'تحويل بالتنسيق' }).click();
    assert.equal(await s.getByRole('checkbox', { name: 'بالتنسيق' }).isChecked(), true);
    await s.getByRole('button', { name: 'حجز دور' }).click();
    await s.locator('.disp-details').getByRole('button', { name: 'باطنة 3' }).click();
    assert.equal(await s.locator('.field', { hasText: 'المكان' }).locator('input').inputValue(), 'الدور الرابع');
    await s.getByRole('button', { name: 'حفظ', exact: true }).click();
    await noSheet(page);
    assert.match(await page.locator('main').innerText(), /الحالات المفتوحة \(0\)/);
    await go(page, '#/er/stats');
    assert.match(await page.locator('main').innerText(), /حجز دور/);

    // مسح شيفت التجربة ← يختفي من اللوحة والإحصائيات وقايمة المرضى
    await go(page, '#/er');
    await page.locator('.shift-card').getByRole('button', { name: 'تعديل' }).click();
    s = sheet(page);
    await s.getByRole('button', { name: 'مسح الشيفت' }).click();
    await noSheet(page);
    const dlg = page.locator('.dialog');
    const msg = await dlg.innerText();
    assert.match(msg, /3 حالة/);
    assert.match(msg, /3 مريض/);
    await dlg.getByRole('button', { name: 'امسح' }).click();
    await page.locator('.toast', { hasText: 'الشيفت اتمسح' }).waitFor();
    main = await page.locator('main').innerText();
    assert.match(main, /مفيش شيفت مفتوح/);
    assert.match(main, /الحالات المفتوحة \(0\)/);
    await go(page, '#/er/stats');
    assert.match(await page.locator('main').innerText(), /لسه مفيش حالات/);
    await go(page, '#/er/patients');
    assert.match(await page.locator('main').innerText(), /لسه مفيش مرضى استقبال/);
    await go(page, '#/');
    assert.doesNotMatch(await page.locator('main').innerText(), /الاستقبال:/);

    // الاسترجاع من «الشيفتات الممسوحة»
    await go(page, '#/er/shifts');
    assert.match(await page.locator('main').innerText(), /لسه مفيش شيفتات/);
    await page.locator('details.more summary', { hasText: 'الشيفتات الممسوحة (1)' }).click();
    await page.getByRole('button', { name: 'رجّعه' }).click();
    await page.locator('.toast', { hasText: 'الشيفت رجع' }).waitFor();
    assert.match(await page.locator('main').innerText(), /3 حالة/);
    await go(page, '#/er/stats');
    main = await page.locator('main').innerText();
    assert.match(main, /حجز دور/);
    assert.match(main, /خروج بالتحسن/);
    await go(page, '#/er/patients');
    assert.match(await page.locator('main').innerText(), /تجربة تالتة/);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
});
