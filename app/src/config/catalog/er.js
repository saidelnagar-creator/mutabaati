// الاستقبال (المضاعفات الحادة للسكر): القوائم الافتراضية — بيانات لا منطق.
// كل قائمة قابلة للإضافة/الإخفاء من الواجهة (الاستقبال ← الإعدادات) بكيانات فوقها بنفس المعرّف أو معرّف جديد.
// المعرّفات ثابتة للأبد (مخزنة في الحالات). أضف ولا تحذف.
//
// المراجع الأساسية:
//   CONSENSUS24 = Umpierrez GE et al. Hyperglycemic Crises in Adults With Diabetes: A Consensus Report
//                 (ADA/EASD/JBDS/AACE/DTS). Diabetes Care 2024;47:1257–1275.
//   JBDS_DKA    = JBDS-IP. The management of diabetic ketoacidosis in adults (revised 2023).
//   JBDS_HHS    = JBDS-IP. The management of the hyperosmolar hyperglycaemic state (HHS) in adults (2022).
//   ADA26       = ADA Standards of Care in Diabetes 2026 (§6 Glycemic goals and hypoglycemia, §16 Hospital care).

export const CONSENSUS24 = 'ADA/EASD/JBDS/AACE/DTS Hyperglycemic Crises Consensus 2024 (Diabetes Care 2024;47:1257)';
export const JBDS_DKA = 'JBDS-IP DKA in adults (2023)';
export const JBDS_HHS = 'JBDS-IP HHS in adults (2022)';
export const ADA26 = 'ADA Standards of Care 2026';

// ---------- التشخيص ----------
// kind: hyper (أسباب ارتفاع السكر) | hypo (أسباب الهبوط) | other
export const ER_DX = [
  { id: 'dka', ar: 'DKA', en: 'DKA', kind: 'hyper' },
  { id: 'hhs', ar: 'HHS', en: 'HHS', kind: 'hyper' },
  { id: 'mixed', ar: 'DKA + HHS', en: 'Mixed DKA/HHS', kind: 'hyper' },
  { id: 'edka', ar: 'Euglycemic DKA', en: 'Euglycemic DKA', kind: 'hyper' },
  { id: 'hyper', ar: 'Hyperglycemia من غير DKA', en: 'Hyperglycemia (no DKA)', kind: 'hyper' },
  { id: 'hypo', ar: 'Hypoglycemia', en: 'Hypoglycemia', kind: 'hypo' },
  { id: 'elderly', ar: 'كبير سن + comorbidity', en: 'Elderly with comorbidity', kind: 'other' },
  { id: 'other', ar: 'أخرى', en: 'Other', kind: 'other' },
];

// الحالات المصاحبة الحادة (لكبير السن وغيره).
export const ER_COMORB = [
  { id: 'aki', en: 'AKI' },
  { id: 'ckd', en: 'CKD' },
  { id: 'sepsis', en: 'Sepsis' },
  { id: 'pneumonia', en: 'Pneumonia' },
  { id: 'uti', en: 'UTI' },
  { id: 'stroke', en: 'Stroke' },
  { id: 'acs', en: 'ACS' },
  { id: 'hf', en: 'Heart failure' },
  { id: 'htn', en: 'Hypertensive urgency/emergency' },
  { id: 'hyperk', en: 'Hyperkalemia' },
  { id: 'hypona', en: 'Hyponatremia' },
  { id: 'dehyd', en: 'Dehydration' },
  { id: 'liver', en: 'Liver disease' },
  { id: 'foot', en: 'Diabetic foot infection' },
  { id: 'confusion', en: 'Confusion / dementia' },
  { id: 'bedridden', en: 'Bedridden' },
];

// ---------- الأسباب المؤدية (Predisposing factors) ----------
// for: hyper | hypo — يظهر حسب التشخيص (والكل متاح بزر «كل الأسباب»).
export const ER_FACTOR_GROUPS = [
  { id: 'insulin', ar: 'الإنسولين', for: 'hyper' },
  { id: 'new', ar: 'أول ظهور', for: 'hyper' },
  { id: 'infection', ar: 'عدوى', for: 'hyper' },
  { id: 'drugs', ar: 'أدوية', for: 'hyper' },
  { id: 'acute', ar: 'حالات حادة', for: 'hyper' },
  { id: 'life', ar: 'تانية', for: 'hyper' },
  { id: 'hypo-dm', ar: 'هبوط — مريض سكر', for: 'hypo' },
  { id: 'hypo-nondm', ar: 'هبوط — مش مريض سكر', for: 'hypo' },
  { id: 'hypo-other', ar: 'أسباب تانية للهبوط', for: 'hypo' },
];

// d: تفاصيل البند — t: chips (opts، multi?) | num (unit) | text | time | dur (مدة تقريبية: رقم + ساعة/يوم/أسبوع/شهر)
// req: التفصيلة لازمة. when: تظهر بس لو قيمة تفصيلة تانية من القيم دي.
const MEALS = [
  { v: 'b', l: 'Breakfast', ar: 'فطار' },
  { v: 'l', l: 'Lunch', ar: 'غدا' },
  { v: 'd', l: 'Dinner', ar: 'عشا' },
];
export const ER_FACTORS = [
  // ----- الإنسولين -----
  {
    id: 'missed',
    g: 'insulin',
    ar: 'Missed doses',
    en: 'Missed insulin doses',
    d: [
      { k: 'type', t: 'chips', l: 'الجرعات', opts: [{ v: 'basal', l: 'Basal' }, { v: 'bolus', l: 'Bolus' }, { v: 'both', l: 'Basal + Bolus' }] },
      { k: 'meals', t: 'chips', multi: true, l: 'أنهي وجبة', opts: MEALS, when: { type: ['bolus', 'both'] } },
      { k: 'dur', t: 'dur', l: 'من إمتى (تقريباً)' },
    ],
  },
  { id: 'stopped', g: 'insulin', ar: 'Stopped insulin', en: 'Stopped insulin', d: [{ k: 'dur', t: 'dur', l: 'المدة التقريبية', req: true }] },
  { id: 'sickday', g: 'insulin', ar: 'وقف/قلّل علشان مش بياكل أو بيرجّع', en: 'Stopped/reduced insulin due to poor intake or vomiting' },
  { id: 'unavailable', g: 'insulin', ar: 'مش لاقي الإنسولين / ما صرفهوش', en: 'Insulin not available / not dispensed' },
  { id: 'technique', g: 'insulin', ar: 'Wrong technique', en: 'Wrong injection technique' },
  { id: 'lipo', g: 'insulin', ar: 'Lipodystrophy', en: 'Lipodystrophy at injection sites' },
  { id: 'expired', g: 'insulin', ar: 'إنسولين منتهي الصلاحية', en: 'Expired insulin' },
  { id: 'spoiled', g: 'insulin', ar: 'اتجمد / اتعرض لحرارة / مشكوك فيه', en: 'Insulin frozen / heat-exposed / of doubtful potency', d: [{ k: 'how', t: 'chips', multi: true, l: 'إيه اللي حصل', opts: [{ v: 'frozen', l: 'Frozen' }, { v: 'heat', l: 'Heat-exposed' }, { v: 'doubt', l: 'Doubtful' }] }] },
  { id: 'omission', g: 'insulin', ar: 'Intentional omission', en: 'Intentional insulin omission' },
  // ----- أول ظهور -----
  { id: 'newonset', g: 'new', ar: 'أول مرة يعرف إن عنده سكر', en: 'New-onset diabetes' },
  // ----- عدوى -----
  { id: 'uti', g: 'infection', ar: 'Dysuria / UTI', en: 'Dysuria / UTI' },
  { id: 'chest', g: 'infection', ar: 'Chest infection', en: 'Chest infection' },
  { id: 'cold', g: 'infection', ar: 'Common cold / flu', en: 'Common cold / flu' },
  { id: 'ge', g: 'infection', ar: 'Gastroenteritis', en: 'Gastroenteritis (vomiting / diarrhea)' },
  { id: 'abscess', g: 'infection', ar: 'Abscess', en: 'Abscess', d: [{ k: 'site', t: 'text', l: 'المكان', req: true }] },
  { id: 'dental', g: 'infection', ar: 'Dental abscess', en: 'Dental abscess' },
  { id: 'foot', g: 'infection', ar: 'Diabetic foot / cellulitis', en: 'Diabetic foot / cellulitis' },
  { id: 'fever', g: 'infection', ar: 'Fever من غير مصدر', en: 'Fever without clear source' },
  // ----- أدوية -----
  { id: 'sglt2i', g: 'drugs', ar: 'SGLT2i', en: 'SGLT2 inhibitor', d: [{ k: 'drug', t: 'text', l: 'الدواء' }] },
  { id: 'steroids', g: 'drugs', ar: 'Steroids', en: 'Steroids' },
  { id: 'drugother', g: 'drugs', ar: 'أدوية تانية', en: 'Other drug', d: [{ k: 'drug', t: 'text', l: 'الدواء', req: true }] },
  // ----- حالات حادة -----
  { id: 'acs', g: 'acute', ar: 'ACS', en: 'ACS / MI' },
  { id: 'stroke', g: 'acute', ar: 'Stroke', en: 'Stroke' },
  { id: 'pancreatitis', g: 'acute', ar: 'Pancreatitis', en: 'Pancreatitis' },
  { id: 'trauma', g: 'acute', ar: 'Trauma / surgery', en: 'Trauma / surgery' },
  { id: 'pregnancy', g: 'acute', ar: 'Pregnancy', en: 'Pregnancy' },
  // ----- تانية -----
  { id: 'tayebat', g: 'life', ar: 'نظام الطيبات / أعشاب', en: 'Alternative diet ("Tayebat") / herbal remedies with treatment stopped' },
  { id: 'keto', g: 'life', ar: 'Keto / صيام', en: 'Ketogenic diet / fasting' },
  { id: 'uncontrolled', g: 'life', ar: 'Uncontrolled', en: 'Chronically uncontrolled diabetes' },
  { id: 'stress', g: 'life', ar: 'Stress', en: 'Psychological stress' },
  { id: 'menses', g: 'life', ar: 'Menses', en: 'Menses' },
  { id: 'unknown', g: 'life', ar: 'غير معروف', en: 'Unknown' },
  // ----- هبوط: مريض سكر (العلاج والجرعات في بيانات السكر) -----
  { id: 'h-overdose', g: 'hypo-dm', ar: 'جرعة زيادة', en: 'Extra dose', d: [{ k: 'intent', t: 'chips', l: 'إزاي', opts: [{ v: 'acc', l: 'Accidental', ar: 'بالغلط' }, { v: 'int', l: 'Intentional', ar: 'عمداً' }] }, { k: 'what', t: 'text', l: 'إيه وكام' }] },
  { id: 'h-wrong', g: 'hypo-dm', ar: 'جرعة غلط (بدّل القلم أو النوع)', en: 'Wrong dose / wrong insulin (pen mix-up)', d: [{ k: 'what', t: 'text', l: 'إيه اللي حصل' }] },
  { id: 'h-nofood', g: 'hypo-dm', ar: 'جرعة من غير أكل / فوّت وجبة', en: 'Dose without food / missed meal' },
  { id: 'h-exercise', g: 'hypo-dm', ar: 'مجهود زيادة', en: 'Unusual exertion' },
  { id: 'h-vomit', g: 'hypo-dm', ar: 'قيء / مش بياكل', en: 'Vomiting / poor oral intake' },
  { id: 'h-fasting', g: 'hypo-dm', ar: 'صيام', en: 'Fasting' },
  { id: 'h-increase', g: 'hypo-dm', ar: 'زوّد الجرعة قريب', en: 'Recent dose increase' },
  // ----- هبوط: مش مريض سكر -----
  { id: 'h-dmdrug', g: 'hypo-nondm', ar: 'أخد دوا سكر', en: 'Took antidiabetic medication', d: [{ k: 'owner', t: 'text', l: 'بتاع مين' }, { k: 'drug', t: 'text', l: 'إيه' }, { k: 'amount', t: 'text', l: 'كام' }] },
  { id: 'h-suicide', g: 'hypo-nondm', ar: 'محاولة انتحار', en: 'Suicide attempt', d: [{ k: 'substance', t: 'text', l: 'المادة' }, { k: 'amount', t: 'text', l: 'الكمية' }, { k: 'time', t: 'time', l: 'الساعة' }] },
  {
    id: 'h-critical',
    g: 'hypo-nondm',
    ar: 'Critical sample',
    en: 'Critical sample',
    d: [
      { k: 'taken', t: 'chips', l: 'اتسحب؟', opts: [{ v: 'yes', l: 'Taken', ar: 'اتسحب' }, { v: 'no', l: 'Not taken', ar: 'ما اتسحبش' }], req: true },
      { k: 'time', t: 'time', l: 'الساعة', when: { taken: ['yes'] } },
      { k: 'tests', t: 'chips', multi: true, l: 'التحاليل', when: { taken: ['yes'] }, opts: ['Glucose', 'Insulin', 'C-peptide', 'Proinsulin', 'BHB', 'SU screen', 'Cortisol'].map((x) => ({ v: x, l: x })) },
    ],
  },
  // ----- هبوط: أسباب تانية (للاتنين) -----
  { id: 'h-renal', g: 'hypo-other', ar: 'CKD / AKI', en: 'CKD / AKI (reduced clearance)' },
  { id: 'h-liver', g: 'hypo-other', ar: 'فشل كبد', en: 'Liver failure' },
  { id: 'h-sepsis', g: 'hypo-other', ar: 'Sepsis', en: 'Sepsis' },
  { id: 'h-malnut', g: 'hypo-other', ar: 'سوء تغذية', en: 'Malnutrition / poor intake' },
  { id: 'h-adrenal', g: 'hypo-other', ar: 'Adrenal insufficiency', en: 'Adrenal insufficiency' },
  { id: 'h-bariatric', g: 'hypo-other', ar: 'بعد عملية سمنة', en: 'Post-bariatric surgery' },
  { id: 'h-alcohol', g: 'hypo-other', ar: 'كحول', en: 'Alcohol' },
  { id: 'h-otherdrug', g: 'hypo-other', ar: 'أدوية تانية', en: 'Other drugs', d: [{ k: 'drug', t: 'text', l: 'الدواء', req: true }] },
  { id: 'h-unknown', g: 'hypo-other', ar: 'غير معروف', en: 'Unknown' },
];
export const DUR_UNITS = { h: { ar: 'ساعة', en: 'h' }, d: { ar: 'يوم', en: 'day' }, w: { ar: 'أسبوع', en: 'week' }, m: { ar: 'شهر', en: 'month' } };

// ---------- السكر (للتاريخ المرضي ولفرع الهبوط) ----------
export const ER_DM_STATUS = [
  { v: 'known', ar: 'مريض سكر', en: 'Known diabetic' },
  { v: 'new', ar: 'أول مرة', en: 'New-onset' },
  { v: 'none', ar: 'مش مريض سكر', en: 'Not diabetic' },
];
export const ER_DM_TYPES = [
  { v: 'T1', en: 'T1DM' },
  { v: 'T2', en: 'T2DM' },
  { v: 'other', en: 'Other DM' },
];
export const ER_DM_TX = [
  { v: 'insulin', ar: 'إنسولين', en: 'insulin' },
  { v: 'oha', ar: 'برشام', en: 'oral agents' },
  { v: 'diet', ar: 'رجيم بس', en: 'diet only' },
];

// ---------- المحاليل ----------
// vol: حجم القزازة الافتراضي (ml). dex: فيه جلوكوز (لقاعدة «ضيف dextrose»).
export const ER_FLUIDS = [
  { id: 'ns', name: 'NS 0.9%', vol: 500, dex: false },
  { id: 'rl', name: "Ringer's lactate", vol: 500, dex: false },
  { id: 'hs', name: 'NaCl 0.45%', vol: 500, dex: false },
  { id: 'd5', name: 'Glucose 5%', vol: 500, dex: true },
  { id: 'd10', name: 'Glucose 10%', vol: 500, dex: true },
  { id: 'd5hs', name: 'Glucose 5% + NaCl 0.45%', vol: 500, dex: true },
  { id: 'd5ns', name: 'Glucose 5% + NaCl 0.9%', vol: 500, dex: true },
];
export const FLUID_ADDS = ['KCl 15% 1 amp', 'KCl 15% 2 amp', 'NaHCO3 8.4%', 'MgSO4'];

// ---------- الإنسولين ----------
export const INSULIN_ROUTES = [
  { v: 'iv', ar: 'IV بالنقط', en: 'IV infusion' },
  { v: 'im', ar: 'IM', en: 'IM' },
  { v: 'sc', ar: 'SC', en: 'SC' },
  { v: 'ivb', ar: 'IV bolus', en: 'IV bolus' },
  { v: 'stop', ar: 'وقف الـ IV', en: 'IV infusion stopped' },
];
export const SC_TYPES = [
  { v: 'regular', en: 'Regular' },
  { v: 'rapid', en: 'Rapid analog' },
  { v: 'basal', en: 'Basal (glargine/detemir/degludec)' },
  { v: 'nph', en: 'NPH' },
  { v: 'premix', en: 'Premixed' },
];
export const DROP_FACTORS = [15, 20, 60];
export const RATE_MODES = [
  { v: 'drops', ar: 'نقطة/دقيقة' },
  { v: 'mlh', ar: 'ml/h' },
  { v: 'bottle', ar: 'القزازة في كام ساعة' },
];

// ---------- علاج مرة واحدة (اختيار سريع بالجرعة المعتادة، كله يتعدل) ----------
export const ER_DRUGS = [
  { id: 'famotidine', name: 'Famotidine (Antodine)', dose: 20, unit: 'mg', route: 'IV' },
  { id: 'metoclopramide', name: 'Metoclopramide (Primperan)', dose: 10, unit: 'mg', route: 'IV' },
  { id: 'ondansetron', name: 'Ondansetron', dose: 8, unit: 'mg', route: 'IV' },
  { id: 'bicarb', name: 'Sodium bicarbonate 8.4%', dose: 1, unit: 'amp', route: 'IV' },
  { id: 'kcl', name: 'KCl 15%', dose: 1, unit: 'amp', route: 'IV inf' },
  { id: 'paracetamol', name: 'Paracetamol', dose: 1, unit: 'g', route: 'IV inf' },
  { id: 'dex25', name: 'Dextrose 25%', dose: 50, unit: 'ml', route: 'IV' },
  { id: 'dex50', name: 'Dextrose 50%', dose: 50, unit: 'ml', route: 'IV' },
  { id: 'glucagon', name: 'Glucagon', dose: 1, unit: 'mg', route: 'IM' },
  { id: 'octreotide', name: 'Octreotide', dose: 50, unit: 'mcg', route: 'SC' },
  { id: 'captopril', name: 'Captopril', dose: 25, unit: 'mg', route: 'SL' },
  { id: 'furosemide', name: 'Furosemide', dose: 40, unit: 'mg', route: 'IV' },
  { id: 'ceftriaxone', name: 'Ceftriaxone', dose: 2, unit: 'g', route: 'IV' },
  { id: 'enoxaparin', name: 'Enoxaparin', dose: 40, unit: 'mg', route: 'SC' },
  { id: 'cagluc', name: 'Calcium gluconate 10%', dose: 10, unit: 'ml', route: 'IV' },
];
export const MED_UNITS = ['mg', 'g', 'mcg', 'ml', 'amp', 'U', 'mEq', 'tab', 'puff'];
export const MED_ROUTES = ['IV', 'IV inf', 'IM', 'SC', 'PO', 'SL', 'Neb'];

// ---------- العروض ----------
export const ER_SPECIALTIES = [
  { id: 'cardio', ar: 'قلب', en: 'Cardiology' },
  { id: 'vascular', ar: 'أوعية', en: 'Vascular surgery' },
  { id: 'surgery', ar: 'جراحة عامة', en: 'General surgery' },
  { id: 'icu', ar: 'رعاية', en: 'ICU' },
  { id: 'neuro', ar: 'مخ وأعصاب', en: 'Neurology' },
  { id: 'nephro', ar: 'كلى', en: 'Nephrology' },
  { id: 'obgyn', ar: 'نسا', en: 'Obstetrics & Gynecology' },
  { id: 'chest', ar: 'صدر', en: 'Chest' },
  { id: 'ent', ar: 'أنف وأذن', en: 'ENT' },
  { id: 'dental', ar: 'أسنان', en: 'Dental' },
  { id: 'ortho', ar: 'عظام', en: 'Orthopedics' },
  { id: 'uro', ar: 'مسالك', en: 'Urology' },
  { id: 'psych', ar: 'نفسية', en: 'Psychiatry' },
];
export const CONSULT_KINDS = [
  { v: 'consult', en: 'Consultation' },
  { v: 'comanage', en: 'Co-Management' },
];
export const CONSULT_PRIO = [
  { v: 'urgent', en: 'Urgent' },
  { v: 'followup', en: 'Follow-Up' },
];

// ---------- التنسيق والحجز ----------
export const ER_FLAGS = [
  { id: 'coord', ar: 'تنسيق', en: 'Coordination', code: true },
  { id: 'ward', ar: 'حجز دور', en: 'Ward bed' },
  { id: 'icu', ar: 'حجز رعاية', en: 'ICU bed' },
  { id: 'spec', ar: 'الأخصائي يبقى عارف', en: 'Specialist informed' },
];

// ---------- مصير الحالة ----------
// المعرّفات ثابتة. to/place/code = عناوين خانات التفاصيل اللي بتظهر للنوع ده (to = لفين/لمين، place = المكان، code = كود التنسيق).
// quick = يظهر في الإنهاء السريع (الضغط المطوّل على الحالة)، بالترتيب ده.
export const ER_DISPOSITIONS = [
  { id: 'discharge', ar: 'خروج بالتحسن', en: 'Discharged (improved)', quick: 1 },
  { id: 'ward', ar: 'حجز دور', en: 'Admitted (ward)', to: 'اسم الدور / القسم', place: 'المكان', quick: 3 },
  { id: 'icu', ar: 'حجز رعاية', en: 'Admitted (ICU)', to: 'اسم الرعاية', place: 'المكان', code: 'كود التنسيق', quick: 4 },
  { id: 'transfer', ar: 'تحويل', en: 'Transferred', to: 'المستشفى / الجهة', place: 'القسم', code: 'كود التنسيق', coord: true, quick: 5 },
  { id: 'handover', ar: 'تسليم لزميل', en: 'Handed over', to: 'لمين' },
  { id: 'lama', ar: 'خروج حسب الطلب', en: 'Discharged on request (DAMA)', quick: 2 },
  { id: 'death', ar: 'وفاة', en: 'Died' },
  { id: 'other', ar: 'أخرى', en: 'Other', to: 'لفين / لمين' },
];

// ---------- الأوقات المهمة ----------
export const ER_MILESTONES = [
  { id: 'insulin', ar: 'بداية الإنسولين', en: 'Insulin started' },
  { id: 'acid', ar: 'تحسن الحموضة', en: 'Acidosis resolved' },
  { id: 'oral', ar: 'خرجت تشرب (SC)', en: 'Oral intake / SC insulin' },
  { id: 'ketones', ar: 'اختفاء الأسيتون', en: 'Ketones cleared' },
  { id: 'left', ar: 'مشيت', en: 'Left ER' },
];

// ---------- التذكرة (MR-F-ER-001) ----------
export const TRIAGE_CATS = [1, 2, 3, 4, 5];
export const PAST_ITEMS = [
  { id: 'similar', en: 'Similar attack' },
  { id: 'dm', en: 'Diabetes' },
  { id: 'htn', en: 'Hypertension' },
  { id: 'meds', en: 'Medications' },
  { id: 'allergy', en: 'Allergy' },
  { id: 'surgery', en: 'Surgery' },
  { id: 'trauma', en: 'Trauma history' },
  { id: 'others', en: 'Others' },
];
export const EXAM_SYSTEMS = [
  { id: 'hn', en: 'Head & neck', quick: ['Dry tongue / mucosa', 'Acetone breath', 'Pallor', 'Jaundice', 'Dental abscess'] },
  { id: 'pupils', en: 'Pupils', quick: ['Pinpoint', 'Dilated', 'Unequal', 'Sluggish'] },
  { id: 'chest', en: 'Chest', quick: ['Kussmaul breathing', 'Crepitations', 'Wheezes', 'Diminished air entry'] },
  { id: 'cvs', en: 'CVS', quick: ['Tachycardia', 'Hypotension', 'Irregular pulse', 'Murmur', 'Poor perfusion'] },
  { id: 'abd', en: 'Abdomen', quick: ['Diffuse tenderness', 'Epigastric tenderness', 'Suprapubic tenderness', 'Distension', 'Guarding'] },
  { id: 'ext', en: 'Extremities', quick: ['Diabetic foot ulcer', 'Cellulitis', 'Gangrene', 'Edema', 'Lipodystrophy'] },
  { id: 'back', en: 'Back', quick: ['Renal angle tenderness', 'Bed sores'] },
];
export const VITALS = [
  { k: 'gcs', en: 'GCS', lo: 3, hi: 15, int: true },
  { k: 'temp', en: 'Temp', unit: '°C', lo: 30, hi: 45 },
  { k: 'pulse', en: 'Pulse', unit: '/min', lo: 20, hi: 250, int: true },
  { k: 'sbp', en: 'SBP', unit: 'mmHg', lo: 40, hi: 300, int: true },
  { k: 'dbp', en: 'DBP', unit: 'mmHg', lo: 20, hi: 200, int: true },
  { k: 'rr', en: 'RR', unit: '/min', lo: 4, hi: 80, int: true },
  { k: 'rbs', en: 'RBS', unit: 'mg/dL', lo: 10, hi: 2000, int: true },
  { k: 'spo2', en: 'O2 Sat', unit: '%', lo: 40, hi: 100, int: true },
];

// ---------- ورقة الـ VBG (بترتيب GEM Premier 3000) ----------
// sec: m (Measured) | d (Derived) | x (من المعمل، مش في الورقة). basic: ظاهر دايماً في النموذج.
// lo/hi: المعقول (برّه = رفض). warnLo/warnHi: يتعلّم «راجعها» (غالباً قراية غلط). ref: الطبيعي (فنوس) للتلوين.
export const VBG_FIELDS = [
  { k: 'ph', label: 'pH', unit: '', dp: 2, sec: 'm', basic: true, lo: 6.3, hi: 8.0, warnLo: 6.6, warnHi: 7.7, ref: [7.31, 7.41] },
  { k: 'pco2', label: 'pCO2', unit: 'mmHg', dp: 0, sec: 'm', basic: true, lo: 3, hi: 200, warnLo: 8, warnHi: 120, ref: [41, 51] },
  { k: 'po2', label: 'pO2', unit: 'mmHg', dp: 0, sec: 'm', lo: 3, hi: 700, warnLo: 10, warnHi: 550 },
  { k: 'na', label: 'Na+', unit: 'mmol/L', dp: 0, sec: 'm', basic: true, lo: 80, hi: 200, warnLo: 105, warnHi: 175, ref: [135, 145] },
  { k: 'k', label: 'K+', unit: 'mmol/L', dp: 1, sec: 'm', basic: true, lo: 0.5, hi: 15, warnLo: 1.5, warnHi: 9, ref: [3.5, 5.1] },
  { k: 'ica', label: 'Ca++', unit: 'mmol/L', dp: 2, sec: 'm', basic: true, lo: 0.1, hi: 4, warnLo: 0.4, warnHi: 2.2, ref: [1.12, 1.32] },
  { k: 'glu', label: 'Glu', unit: 'mg/dL', dp: 0, sec: 'm', basic: true, lo: 5, hi: 3000, warnLo: 15, warnHi: 1500, ref: [70, 140] },
  { k: 'lac', label: 'Lac', unit: 'mmol/L', dp: 1, sec: 'm', basic: true, lo: 0, hi: 40, warnHi: 20, ref: [0.5, 2] },
  { k: 'hct', label: 'Hct', unit: '%', dp: 0, sec: 'm', lo: 3, hi: 80, warnLo: 10, warnHi: 70 },
  { k: 'ica74', label: 'Ca++(7.4)', unit: 'mmol/L', dp: 2, sec: 'd', lo: 0.1, hi: 4, warnLo: 0.4, warnHi: 2.2 },
  { k: 'hco3', label: 'HCO3-', unit: 'mmol/L', dp: 1, sec: 'd', basic: true, lo: 0.5, hi: 70, warnLo: 2, warnHi: 50, ref: [22, 29] },
  { k: 'hco3std', label: 'HCO3std', unit: 'mmol/L', dp: 1, sec: 'd', lo: 0.5, hi: 70, warnLo: 2, warnHi: 50 },
  { k: 'tco2', label: 'TCO2', unit: 'mmol/L', dp: 1, sec: 'd', lo: 0.5, hi: 70, warnLo: 2, warnHi: 50 },
  { k: 'beecf', label: 'BEecf', unit: 'mmol/L', dp: 1, sec: 'd', basic: true, lo: -50, hi: 50, warnLo: -35, warnHi: 25, ref: [-2, 2] },
  { k: 'beb', label: 'BE(B)', unit: 'mmol/L', dp: 1, sec: 'd', lo: -50, hi: 50, warnLo: -35, warnHi: 25 },
  { k: 'so2', label: 'SO2c', unit: '%', dp: 0, sec: 'd', lo: 0, hi: 100 },
  { k: 'thb', label: 'THbc', unit: 'g/dL', dp: 1, sec: 'd', lo: 1, hi: 30, warnLo: 3, warnHi: 22 },
  { k: 'cl', label: 'Cl-', unit: 'mmol/L', dp: 0, sec: 'x', basic: true, lo: 50, hi: 160, warnLo: 75, warnHi: 135, ref: [98, 107] },
];
export const URINE_KETONES = [
  { v: 'neg', l: 'Negative', n: 0 },
  { v: 'trace', l: 'Trace', n: 0.5 },
  { v: '1', l: '+', n: 1 },
  { v: '2', l: '++', n: 2 },
  { v: '3', l: '+++', n: 3 },
  { v: '4', l: '++++', n: 4 },
];

// ---------- الإعدادات الافتراضية (تتغير من الاستقبال ← الإعدادات) ----------
export const ER_DEFAULTS = Object.freeze({
  df: 20, // نقطة/ml لجهاز المحلول (يتغير لكل حالة)
  ivEvery: 60, // قياس السكر كل كام دقيقة مع الإنسولين IV
  imEvery: 120, // ... مع الإنسولين IM
  hypoEvery: 60, // ... لحالة هبوط من غير إنسولين
  bagUnits: 50, // وحدات الإنسولين في المحلول (افتراضي أول مرة)
  bagVol: 500, // حجم المحلول (ml)
  sugIv: [0.05, 0.1, 0.14], // اقتراحات بالوزن: U/kg/h
  sugIm: [0.1, 0.2], // U/kg للجرعة
  sugIvb: [0.1], // U/kg
  readmitDays: 14, // «سبق حجز المريض خلال أسبوعين؟»
  textName: false, // النص الإنجليزي فيه اسم المريض؟
});

// ---------- تنبيهات الحالة (مساعدة مش أوامر؛ الأرقام تتعدل من الإعدادات) ----------
// level: bad | warn | info | ok
export const ER_RULES = [
  { id: 'k-low', level: 'bad', title: 'البوتاسيوم واطي', en: 'Low K', params: { k: 3.5 }, ref: `${CONSENSUS24}; ${JBDS_DKA}` },
  { id: 'k-high', level: 'warn', title: 'البوتاسيوم عالي جداً', en: 'Very high K', params: { k: 6.0 }, ref: `${CONSENSUS24}; pseudohyperkalemia (hemolysis)` },
  { id: 'glu-low', level: 'bad', title: 'سكر واطي', en: 'Low glucose', params: { glu: 70 }, ref: `${ADA26} §6; ${CONSENSUS24}` },
  { id: 'glu-dextrose', level: 'warn', title: 'ضيف dextrose', en: 'Add dextrose', params: { glu: 250 }, ref: `${CONSENSUS24}; ${JBDS_DKA} (14 mmol/L)` },
  { id: 'glu-fast', level: 'warn', title: 'السكر نازل بسرعة', en: 'Glucose falling too fast', params: { rate: 100 }, ref: `${CONSENSUS24} (هدف النزول 50–75 mg/dL/h); ${JBDS_HHS}` },
  { id: 'glu-slow', level: 'info', title: 'السكر نازل ببطء', en: 'Glucose falling too slowly', params: { rate: 50, above: 250 }, ref: `${CONSENSUS24}; ${JBDS_DKA}` },
  { id: 'resolved', level: 'ok', title: 'معايير تحسن الـ DKA اتحققت', en: 'DKA resolution criteria met', params: { ph: 7.3, hco3: 18, bhb: 0.6 }, ref: CONSENSUS24 },
  { id: 'severe', level: 'bad', title: 'مؤشرات DKA شديدة', en: 'Severe DKA indicators', params: { ph: 7.0, hco3: 5, bhb: 6, k: 3.5, gcs: 12, spo2: 92, sbp: 90, hrHi: 100, hrLo: 60, ag: 16 }, ref: JBDS_DKA },
  { id: 'glu-due', level: 'warn', title: 'قياس السكر متأخر', en: 'Glucose check overdue', params: { grace: 10 }, ref: `${CONSENSUS24}; ${JBDS_DKA}` },
  { id: 'consult-wait', level: 'warn', title: 'عرض مستني رد', en: 'Consult awaiting reply', params: { min: 60 }, ref: 'تنظيم العمل' },
];
export const ER_RULE_PARAMS_AR = { k: 'K', glu: 'السكر (mg/dL)', rate: 'mg/dL في الساعة', ph: 'pH', hco3: 'HCO3', bhb: 'BHB', gcs: 'GCS', spo2: 'SpO2', sbp: 'SBP', hrHi: 'نبض أعلى من', hrLo: 'نبض أقل من', ag: 'AG', grace: 'سماح (دقيقة)', min: 'دقيقة', above: 'والسكر لسه فوق' };
