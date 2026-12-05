/* schemas.js — one definition per content collection. The control panel builds its lists, forms,
 * validation and permissions from these. Field types: text, textarea, markdown, select, tags, list,
 * image, images, file, date, url, bool, slug, stages, icon, ref. */
import {
  PROJECT_STAGE, PROJECT_CAT, ACH_KIND, ACH_CAT, ACH_PROGRESS, SKILL_CAT, SKILL_LEVEL, WORK_CAT, POST_KIND, POST_CAT, POST_LEVEL,
  NEWS_CAT, LIB_TYPE, CERT_TYPE, INIT_STATE, GOAL_HORIZON, TOOL_CAT, LEARN_CAT, SERVICE_AVAIL
} from '../core/labels.js';

const opts = (o) => Object.entries(o).map(([v, l]) => [v, typeof l === 'string' ? l : (l.single || l.label)]);
export const ICON_CHOICES = ['code', 'spark', 'shield', 'cpu', 'book', 'layout', 'layers', 'bolt', 'globe', 'upload', 'wrench', 'target', 'heart', 'star', 'award', 'users', 'user', 'image', 'grid', 'edit', 'message', 'mail', 'flag', 'compass', 'archive', 'file', 'home', 'info', 'refresh'];

const T = (name, label, extra = {}) => ({ name, label, type: 'text', ...extra });
const NONE = ['', '— غير محدد —'];

export const SCHEMAS = {
  projects: {
    label: 'المشاريع', single: 'مشروع', icon: 'layers', ordered: true, titleField: 'title',
    sub: (x) => PROJECT_STAGE[x.stage]?.label || '',
    filters: { stage: PROJECT_STAGE },
    fields: [
      T('title', 'اسم المشروع', { required: true, max: 120 }),
      { name: 'slug', label: 'الرابط المختصر', type: 'slug', from: 'title', hint: 'يظهر في رابط الصفحة: /projects/الرابط — أحرف إنجليزية صغيرة وأرقام وشرطات.' },
      T('subtitle', 'وصف قصير تحت الاسم', { max: 120 }),
      { name: 'summary', label: 'نبذة عن المشروع', type: 'textarea', rows: 3, required: true, max: 400 },
      { name: 'description', label: 'وصف تفصيلي', type: 'textarea', rows: 6 },
      { name: 'stage', label: 'حالة المشروع', type: 'select', options: [NONE, ...opts(PROJECT_STAGE)], def: 'in-progress', hint: 'لا تعرض مشروعًا على أنه مكتمل قبل اكتماله فعلًا. «غير محدد» يخفي الحالة.' },
      { name: 'category', label: 'التصنيف', type: 'select', options: opts(PROJECT_CAT), def: 'web' },
      T('role', 'دوري في المشروع'),
      { name: 'team', label: 'فريق المشروع والمسؤولون', type: 'list', hint: 'سطر لكل شخص: الاسم — الدور (مثل: عبدالله مبارك — المسؤول عن المشروع).' },
      { name: 'featured', label: 'مشروع مميز (يظهر أولًا في الرئيسية)', type: 'bool' },
      { name: 'cover', label: 'صورة الغلاف', type: 'image' },
      { name: 'images', label: 'صور ولقطات المشروع', type: 'images' },
      { name: 'tech', label: 'التقنيات المستخدمة', type: 'tags', hint: 'افصل بينها بفاصلة.' },
      { name: 'goals', label: 'أهداف المشروع', type: 'list' },
      { name: 'features', label: 'مميزات المشروع', type: 'list' },
      { name: 'functions', label: 'الخصائص والوظائف', type: 'list' },
      { name: 'stages', label: 'مراحل التطوير', type: 'stages' },
      { name: 'demoUrl', label: 'رابط تجربة المشروع', type: 'url' },
      { name: 'repoUrl', label: 'رابط الشيفرة المصدرية', type: 'url' },
      { name: 'startDate', label: 'تاريخ البدء', type: 'date', hint: 'اتركه فارغًا إن لم تكن متأكدًا.' },
      { name: 'endDate', label: 'تاريخ الاكتمال', type: 'date' }
    ]
  },
  achievements: {
    label: 'الإنجازات', single: 'إنجاز', icon: 'award', ordered: true, titleField: 'title',
    sub: (x) => ACH_KIND[x.kind]?.single || '',
    filters: { kind: ACH_KIND },
    fields: [
      T('title', 'العنوان', { required: true, max: 160 }),
      { name: 'description', label: 'الوصف', type: 'textarea', rows: 3, max: 600 },
      { name: 'kind', label: 'النوع', type: 'select', options: opts(ACH_KIND), def: 'participation', hint: '«إنجاز محقق» فقط لما تحقق فعلًا بنتيجة واضحة. الأفكار والمشاريع الجارية «تجارب ومشاريع»، وما لم يتحقق بعد «أهداف مستقبلية».' },
      { name: 'category', label: 'التصنيف', type: 'select', options: opts(ACH_CAT), def: 'tech' },
      { name: 'progress', label: 'حالة الإنجاز', type: 'select', options: [NONE, ...opts(ACH_PROGRESS)], def: 'done' },
      T('issuer', 'الجهة (المنظِّمة أو المانحة)', { max: 160, hint: 'اختياري: اتركه فارغًا إن لم تكن متأكدًا.' }),
      { name: 'date', label: 'التاريخ', type: 'date', hint: 'اتركه فارغًا إن لم تتأكد من التاريخ؛ لا تضع تاريخًا تقريبيًا.' },
      { name: 'image', label: 'صورة', type: 'image' },
      { name: 'certificate', label: 'صورة الشهادة (اختيارية)', type: 'image' },
      { name: 'proofs', label: 'صور الشهادات والإثباتات', type: 'images', hint: 'ارفع صورة أو أكثر (شهادة، خطاب، صورة من الحدث). تظهر في صفحة الإنجازات ويمكن تكبيرها.' },
      { name: 'link', label: 'رابط المشروع أو التفاصيل', type: 'url', allowPath: true },
      { name: 'featured', label: 'إظهاره في الرئيسية', type: 'bool' },
      { name: 'award', label: 'جائزة موثّقة (يظهر في صفحة الشهادات)', type: 'bool' }
    ]
  },
  skills: {
    label: 'المهارات', single: 'مهارة', icon: 'code', ordered: true, titleField: 'name',
    sub: (x) => `${SKILL_CAT[x.category] || ''} · ${SKILL_LEVEL[x.level]?.label || ''}`,
    filters: { category: SKILL_CAT },
    fields: [
      T('name', 'اسم المهارة', { required: true, max: 80 }),
      { name: 'category', label: 'التصنيف', type: 'select', options: opts(SKILL_CAT), def: 'dev' },
      { name: 'level', label: 'المستوى', type: 'select', options: [NONE, ...Object.entries(SKILL_LEVEL).map(([k, v]) => [k, v.label])], def: '', hint: 'اختياري: اتركه «غير محدد» إن لم تحدده؛ لا يظهر حينها.' },
      T('note', 'ملاحظة (اختيارية)')
    ]
  },
  works: {
    label: 'الأعمال', single: 'عمل', icon: 'grid', ordered: true, titleField: 'title',
    sub: (x) => WORK_CAT[x.category] || '',
    filters: { category: WORK_CAT },
    fields: [
      T('title', 'العنوان', { required: true }),
      { name: 'category', label: 'التصنيف', type: 'select', options: opts(WORK_CAT), def: 'websites' },
      { name: 'description', label: 'الوصف', type: 'textarea', rows: 4 },
      { name: 'image', label: 'الصورة', type: 'image' },
      { name: 'link', label: 'رابط خارجي', type: 'url' },
      { name: 'project', label: 'مرتبط بمشروع', type: 'ref', collection: 'projects' },
      { name: 'date', label: 'التاريخ', type: 'date' }
    ]
  },
  posts: {
    label: 'المقالات والمدونة', single: 'مقال', icon: 'edit', ordered: false, sortField: 'publishedAt', titleField: 'title',
    sub: (x) => `${POST_KIND[x.kind] || 'مقال'} · ${POST_CAT[x.category] || ''}`,
    filters: { kind: POST_KIND },
    fields: [
      T('title', 'العنوان', { required: true, max: 160 }),
      { name: 'slug', label: 'الرابط المختصر', type: 'slug', from: 'title' },
      { name: 'kind', label: 'النوع', type: 'select', options: opts(POST_KIND), def: 'article', hint: 'المقال يظهر في «مقالاتي»، والتدوينة في «مدونتي».' },
      { name: 'category', label: 'التصنيف', type: 'select', options: [NONE, ...opts(POST_CAT)], def: '' },
      { name: 'excerpt', label: 'الملخص', type: 'textarea', rows: 2, max: 300 },
      { name: 'body', label: 'نص المقال', type: 'markdown', requiredOnPublish: true, hint: 'يمكن حفظ المقال مسودةً دون نص؛ النص مطلوب عند النشر.' },
      { name: 'cover', label: 'صورة الغلاف', type: 'image' },
      { name: 'tags', label: 'الوسوم', type: 'tags' },
      { name: 'publishedAt', label: 'تاريخ النشر', type: 'date', hint: 'إن تركته فارغًا يُوضع تاريخ اليوم عند النشر.' },
      T('author', 'الكاتب'),
      { type: 'section', name: '_display', label: 'العرض والقراءة', icon: 'layout' },
      { name: 'featured', label: 'مقال مميز (يظهر بارزًا في أعلى صفحة المقالات)', type: 'bool' },
      { name: 'level', label: 'مستوى القارئ', type: 'select', options: [['', '— بدون —'], ...opts(POST_LEVEL)], def: '' },
      T('series', 'السلسلة', { max: 80, hint: 'اكتب اسم السلسلة نفسه في كل أجزائها؛ تظهر الأجزاء معًا بترتيب تاريخ النشر مع تنقّل بينها.' }),
      { name: 'sources', label: 'المصادر والمراجع', type: 'list', hint: 'مصدر في كل سطر: العنوان | الرابط — الرابط اختياري ويبدأ بـ https://' },
      { name: 'comments', label: 'السماح بالتعليقات على هذا المقال', type: 'bool', def: true },
      { type: 'section', name: '_seo', label: 'الظهور في جوجل', icon: 'search' },
      T('seoTitle', 'عنوان نتيجة البحث', { max: 70, hint: 'اختياري: يظهر في Google وعند المشاركة بدل عنوان المقال. الأفضل أقل من 60 حرفًا.' }),
      { name: 'seoDescription', label: 'وصف نتيجة البحث', type: 'textarea', rows: 2, max: 170, hint: 'اختياري: جملتان تشرحان ما سيجده القارئ (120–160 حرفًا).' }
    ]
  },
  news: {
    label: 'الأخبار', single: 'خبر', icon: 'bolt', ordered: false, sortField: 'date', titleField: 'title',
    sub: (x) => NEWS_CAT[x.category] || '',
    filters: { category: NEWS_CAT },
    fields: [
      T('title', 'العنوان', { required: true }),
      { name: 'category', label: 'النوع', type: 'select', options: opts(NEWS_CAT), def: 'update' },
      { name: 'date', label: 'التاريخ', type: 'date', required: true, defToday: true },
      { name: 'body', label: 'التفاصيل', type: 'markdown' },
      { name: 'image', label: 'صورة', type: 'image' },
      { name: 'link', label: 'رابط', type: 'url', allowPath: true },
      T('linkLabel', 'نص زر الرابط'),
      { name: 'pinned', label: 'تثبيت أعلى الأخبار', type: 'bool' }
    ]
  },
  gallery: {
    label: 'معرض الصور', single: 'صورة', icon: 'image', ordered: true, titleField: 'title',
    sub: (x) => x.album || '',
    fields: [
      T('title', 'عنوان الصورة', { required: true }),
      { name: 'image', label: 'الصورة', type: 'image', required: true },
      T('caption', 'وصف قصير'),
      T('album', 'الألبوم', { hint: 'مثل: الروبوت، المشاريع، الفعاليات.' }),
      { name: 'date', label: 'التاريخ', type: 'date' }
    ]
  },
  certificates: {
    label: 'الشهادات والدورات', single: 'شهادة', icon: 'star', ordered: true, titleField: 'title',
    sub: (x) => CERT_TYPE[x.type] || '',
    note: 'أضف الشهادات والدورات الحقيقية فقط، مع صورة الشهادة أو رابط التحقق إن وُجد.',
    fields: [
      T('title', 'اسم الشهادة أو الدورة', { required: true }),
      { name: 'type', label: 'النوع', type: 'select', options: opts(CERT_TYPE), def: 'certificate' },
      T('issuer', 'الجهة المانحة', { required: true }),
      { name: 'date', label: 'التاريخ', type: 'date' },
      { name: 'description', label: 'وصف', type: 'textarea', rows: 3 },
      { name: 'image', label: 'صورة الشهادة', type: 'image' },
      { name: 'link', label: 'رابط التحقق', type: 'url' }
    ]
  },
  library: {
    label: 'المكتبة الرقمية', single: 'مصدر', icon: 'archive', ordered: true, titleField: 'title',
    sub: (x) => LIB_TYPE[x.type] || '',
    filters: { type: LIB_TYPE },
    fields: [
      T('title', 'العنوان', { required: true }),
      { name: 'type', label: 'النوع', type: 'select', options: opts(LIB_TYPE), def: 'learning' },
      { name: 'url', label: 'الرابط', type: 'url' },
      { name: 'description', label: 'الوصف', type: 'textarea', rows: 3 },
      { name: 'tags', label: 'الوسوم', type: 'tags' },
      { name: 'file', label: 'ملف للتحميل (اختياري)', type: 'file' }
    ]
  },
  initiatives: {
    label: 'المبادرات', single: 'مبادرة', icon: 'users', ordered: true, titleField: 'title',
    sub: (x) => INIT_STATE[x.state]?.label || '',
    fields: [
      T('title', 'العنوان', { required: true }),
      { name: 'description', label: 'الوصف', type: 'textarea', rows: 3 },
      T('role', 'دوري'),
      { name: 'state', label: 'الحالة', type: 'select', options: Object.entries(INIT_STATE).map(([k, v]) => [k, v.label]), def: 'participation' },
      { name: 'date', label: 'التاريخ', type: 'date' },
      { name: 'link', label: 'رابط', type: 'url', allowPath: true }
    ]
  },
  services: {
    label: 'المتجر والخدمات', single: 'خدمة', icon: 'target', ordered: true, titleField: 'title',
    sub: (x) => [x.price || (x.priceAfter ? x.priceAfter + ' ر.س' : ''), SERVICE_AVAIL[x.availability]?.label || ''].filter(Boolean).join(' · '),
    note: 'الحقول الفارغة لا تظهر للزائر. لا تضع أسعارًا أو خصومات غير حقيقية.',
    fields: [
      T('title', 'اسم الخدمة', { required: true, max: 120 }),
      { name: 'description', label: 'وصف الخدمة', type: 'textarea', rows: 3, max: 600 },
      { name: 'image', label: 'صورة الخدمة', type: 'image' },
      { name: 'icon', label: 'الأيقونة (عند عدم وجود صورة)', type: 'icon', def: 'code' },
      { type: 'section', name: '_price', label: 'السعر والمدة', icon: 'target' },
      T('price', 'السعر (نص)', { max: 60, hint: 'مثل: حسب الطلب. يظهر عندما لا تحدد سعرًا رقميًا.' }),
      T('priceBefore', 'السعر قبل الخصم (ر.س)', { max: 12, ltr: true, numeric: true, hint: 'اختياري. يظهر مشطوبًا إذا وُجد سعر بعد الخصم.' }),
      T('priceAfter', 'السعر بعد الخصم (ر.س)', { max: 12, ltr: true, numeric: true }),
      T('duration', 'مدة التنفيذ', { max: 80 }),
      { name: 'includes', label: 'ماذا تشمل الخدمة', type: 'list', hint: 'سطر لكل بند.' },
      { name: 'availability', label: 'حالة توفر الخدمة', type: 'select', options: [NONE, ...Object.entries(SERVICE_AVAIL).map(([k, v]) => [k, v.label])], def: '' },
      { name: 'orderable', label: 'إظهار زر «اطلب الخدمة»', type: 'bool', def: true }
    ]
  },
  faq: {
    label: 'الأسئلة الشائعة', single: 'سؤال', icon: 'info', ordered: true, titleField: 'question',
    fields: [
      T('question', 'السؤال', { required: true }),
      { name: 'answer', label: 'الإجابة', type: 'textarea', rows: 4, required: true }
    ]
  },
  interests: {
    label: 'الاهتمامات', single: 'اهتمام', icon: 'heart', ordered: true, titleField: 'title',
    fields: [T('title', 'الاهتمام', { required: true }), { name: 'description', label: 'وصف قصير', type: 'textarea', rows: 2 }, { name: 'icon', label: 'الأيقونة', type: 'icon', def: 'spark' }]
  },
  goals: {
    label: 'الأهداف المستقبلية', single: 'هدف', icon: 'flag', ordered: true, titleField: 'title',
    sub: (x) => GOAL_HORIZON[x.horizon] || '',
    fields: [
      T('title', 'الهدف', { required: true }),
      { name: 'description', label: 'التفاصيل', type: 'textarea', rows: 2 },
      { name: 'horizon', label: 'المدى', type: 'select', options: opts(GOAL_HORIZON), def: 'near' },
      { name: 'progress', label: 'الحالة', type: 'select', options: [['planned', 'مخطط'], ['ongoing', 'أعمل عليه'], ['done', 'تحقق']], def: 'planned' }
    ]
  },
  learning: {
    label: 'ماذا أتعلم الآن', single: 'عنصر', icon: 'book', ordered: true, titleField: 'title',
    fields: [T('title', 'ما أتعلمه', { required: true }), { name: 'description', label: 'التفاصيل', type: 'textarea', rows: 2 }, { name: 'category', label: 'المجال', type: 'select', options: opts(LEARN_CAT), def: 'dev' }, { name: 'link', label: 'رابط المصدر', type: 'url' }]
  },
  tools: {
    label: 'الأدوات المفضلة', single: 'أداة', icon: 'wrench', ordered: true, titleField: 'title',
    fields: [T('title', 'اسم الأداة', { required: true }), { name: 'description', label: 'لماذا أستخدمها', type: 'textarea', rows: 2 }, { name: 'category', label: 'التصنيف', type: 'select', options: opts(TOOL_CAT), def: 'dev' }, { name: 'link', label: 'الرابط', type: 'url' }]
  },
  pages: {
    label: 'صفحات مخصصة', single: 'صفحة', icon: 'file', ordered: true, titleField: 'title',
    sub: (x) => '/p/' + (x.slug || ''),
    fields: [
      T('title', 'عنوان الصفحة', { required: true }),
      { name: 'slug', label: 'الرابط المختصر', type: 'slug', from: 'title', required: true, hint: 'تظهر الصفحة على الرابط /p/الرابط' },
      T('eyebrow', 'عنوان صغير أعلى الصفحة'),
      { name: 'description', label: 'وصف قصير', type: 'textarea', rows: 2 },
      { name: 'body', label: 'المحتوى', type: 'markdown', required: true }
    ]
  },
  changelog: {
    label: 'سجل الإصدارات', single: 'إصدار', icon: 'refresh', ordered: false, sortField: 'date', titleField: 'version',
    sub: (x) => x.title || '',
    fields: [
      T('version', 'رقم الإصدار', { required: true, ltr: true }),
      { name: 'date', label: 'التاريخ', type: 'date', required: true, defToday: true },
      T('title', 'عنوان الإصدار'),
      { name: 'items', label: 'التحديثات (سطر لكل تحديث)', type: 'list', required: true }
    ]
  }
};

/* what an editor (limited account) may manage */
export const EDITOR_COLLECTIONS = ['posts', 'news', 'works', 'gallery', 'library'];
export const canEdit = (role, col) => role === 'owner' || EDITOR_COLLECTIONS.includes(col);

/* text pages (data.pages) */
export const PAGE_FORMS = {
  about: {
    label: 'من أنا', fields: [
      { name: 'intro', label: 'النبذة الشخصية', type: 'textarea', rows: 5 },
      { name: 'start', label: 'بداية الاهتمام بالتقنية', type: 'textarea', rows: 4 },
      { name: 'techInterests', label: 'الاهتمامات التقنية', type: 'textarea', rows: 3 },
      { name: 'eduInterests', label: 'الاهتمامات التعليمية', type: 'textarea', rows: 3 },
      { name: 'vision', label: 'الرؤية', type: 'textarea', rows: 2 },
      { name: 'mission', label: 'الرسالة', type: 'textarea', rows: 2 },
      { name: 'values', label: 'القيم والمبادئ', type: 'list' },
      { name: 'goals', label: 'الأهداف الشخصية', type: 'textarea', rows: 3 },
      { name: 'learningAreas', label: 'مجالات التعلم والتطوير', type: 'list' },
      { name: 'future', label: 'التوجهات المستقبلية', type: 'textarea', rows: 3 }
    ]
  },
  cv: {
    label: 'السيرة الذاتية', fields: [
      T('headline', 'العنوان المهني'),
      { name: 'education', label: 'التعليم', type: 'textarea', rows: 3, hint: 'اكتب ما هو صحيح فقط؛ يظهر القسم عند تعبئته.' },
      T('languages', 'اللغات'),
      { name: 'note', label: 'ملاحظة أسفل السيرة', type: 'textarea', rows: 2 }
    ]
  },
  'topics.tech': { label: 'صفحة التقنية والبرمجة', fields: topicFields() },
  'topics.ai': { label: 'صفحة الذكاء الاصطناعي', fields: topicFields() },
  'topics.cyber': { label: 'صفحة الأمن السيبراني', fields: topicFields() },
  aboutSite: { label: 'حول الموقع', single: true, fields: [{ name: 'value', label: 'النص', type: 'textarea', rows: 6 }] },
  privacy: { label: 'سياسة الخصوصية', single: true, fields: [{ name: 'value', label: 'النص', type: 'markdown' }] },
  terms: { label: 'شروط الاستخدام', single: true, fields: [{ name: 'value', label: 'النص', type: 'markdown' }] }
};
function topicFields() {
  return [
    T('title', 'العنوان'),
    { name: 'intro', label: 'المقدمة', type: 'textarea', rows: 3 },
    { name: 'points', label: 'ما أعمل عليه في المجال', type: 'list' },
    { name: 'path', label: 'مسار التعلم (بالترتيب)', type: 'list' },
    { name: 'tags', label: 'كلمات تربط المحتوى بالصفحة', type: 'tags', hint: 'المشاريع والمقالات والمصادر التي تحمل هذه الكلمات تظهر هنا تلقائيًا.' }
  ];
}

export const SETTINGS_FORMS = {
  identity: {
    label: 'هوية الموقع', fields: [
      T('siteName', 'اسم الموقع', { required: true }), T('fullName', 'الاسم الكامل', { required: true }), T('nameEn', 'الاسم بالإنجليزية', { ltr: true }),
      T('tagline', 'وصف قصير'), { name: 'footerText', label: 'نص التذييل', type: 'textarea', rows: 2 }, T('copyrightYear', 'سنة الحقوق في التذييل', { ltr: true, max: 4, hint: 'أربعة أرقام مثل 2027. اتركه فارغًا لتظهر السنة الحالية تلقائيًا.' }),
      T('version', 'رقم الإصدار', { ltr: true }), { name: 'versionDate', label: 'تاريخ الإصدار', type: 'date' }
    ]
  },
  seo: {
    label: 'محركات البحث والمشاركة', fields: [
      { name: 'siteUrl', label: 'رابط الموقع', type: 'url', hint: 'يُستخدم في خريطة الموقع وروابط المشاركة.' },
      { name: 'seoDescription', label: 'وصف الموقع لمحركات البحث', type: 'textarea', rows: 3, max: 200 },
      { name: 'ogImage', label: 'صورة المشاركة الافتراضية', type: 'image', hint: 'المقاس المثالي 1200×630.' }
    ]
  },
  appearance: {
    label: 'المظهر', fields: [
      { name: 'primary', label: 'اللون الأساسي', type: 'color' },
      { name: 'radius', label: 'استدارة الحواف', type: 'select', options: [['normal', 'عادية'], ['round', 'دائرية أكثر'], ['sharp', 'حادة']] },
      { name: 'defaultTheme', label: 'الوضع الافتراضي للزوار', type: 'select', options: [['auto', 'حسب جهاز الزائر'], ['light', 'نهاري'], ['dark', 'ليلي']] },
      { name: 'motion', label: 'الحركة والتأثيرات', type: 'select', options: [['full', 'كاملة (تأثيرات الخلفية والانتقالات)'], ['calm', 'هادئة (دون حركة في الخلفية)']], def: 'full', hint: 'يحترم الموقع دائمًا إعداد «تقليل الحركة» في جهاز الزائر.' },
      { name: 'hideEmpty', label: 'إخفاء الأقسام الفارغة من القائمة تلقائيًا', type: 'bool' }
    ]
  },
  articles: {
    label: 'المقالات والقراءة', fields: [
      { name: 'articles.progress', label: 'شريط تقدّم القراءة والوقت المتبقي', type: 'bool', def: true },
      { name: 'articles.listen', label: 'زر «استمع» (يقرأ المقال بصوت جهاز الزائر)', type: 'bool', def: true },
      { name: 'articles.authorBox', label: 'بطاقة الكاتب في نهاية المقال', type: 'bool', def: true },
      { name: 'articles.related', label: 'مقالات ذات صلة', type: 'bool', def: true },
      { name: 'articles.codeCopy', label: 'زر «نسخ» على الشيفرات البرمجية', type: 'bool', def: true },
      { name: 'articles.rss', label: 'رابط RSS في صفحة المقالات', type: 'bool', def: true }
    ]
  },
  signin: {
    label: 'تسجيل الدخول والعضوية', fields: [
      { name: 'auth.social', label: 'إظهار أزرار Google وGitHub (عند تفعيلها في Netlify Identity)', type: 'bool', def: true },
      { name: 'auth.welcome', label: 'رسالة الترحيب في صفحة الدخول', type: 'textarea', rows: 2, max: 200, hint: 'اتركها فارغة لاستخدام النص الافتراضي.' }
    ]
  },
  contact: {
    label: 'التواصل', fields: [
      { name: 'email', label: 'البريد الإلكتروني', type: 'text', ltr: true },
      { name: 'contactMode', label: 'طريقة استقبال رسائل النموذج', type: 'select', options: [['mailto', 'فتح تطبيق البريد لدى الزائر'], ['netlify', 'Netlify Forms (تصل الرسائل إلى لوحة التحكم)']], hint: 'لاستخدام Netlify Forms فعّل «Form detection» في إعدادات الموقع على Netlify.' }
    ]
  },
  shop: {
    label: 'المتجر والطلبات', fields: [
      { name: 'shop.whatsapp', label: 'رقم واتساب لاستقبال الطلبات', type: 'text', ltr: true, max: 20, hint: 'مثل 05xxxxxxxx. يُحوَّل تلقائيًا إلى الصيغة الدولية في رابط واتساب.' },
      { name: 'shop.mode', label: 'طرق الطلب المتاحة للزائر', type: 'select', options: [['both', 'واتساب ونموذج الموقع معًا'], ['whatsapp', 'واتساب فقط'], ['internal', 'نموذج الموقع فقط']], def: 'both', hint: 'طلبات نموذج الموقع تظهر في تبويب «الطلبات» في لوحة التحكم.' }
    ]
  },
  release: {
    label: 'رسالة التحديث («ما الجديد»)', fields: [
      { name: 'release.enabled', label: 'إظهار رسالة التحديث', type: 'bool', def: true, hint: 'تظهر مرة واحدة لكل زائر عند دخوله، خلال الفترة المحددة فقط، ومعها شارات «جديد» في القائمة وقسم «ما الجديد» في الرئيسية.' },
      T('release.id', 'رقم الإصدار في الرسالة', { ltr: true, max: 20, hint: 'غيّره لتظهر الرسالة من جديد لمن شاهد السابقة.' }),
      T('release.title', 'العنوان', { max: 120 }),
      { name: 'release.text', label: 'النص', type: 'textarea', rows: 3, max: 500 },
      { name: 'release.items', label: 'أبرز التحديثات', type: 'list', hint: 'سطر لكل تحديث.' },
      { name: 'release.from', label: 'تبدأ في', type: 'date' },
      { name: 'release.until', label: 'تنتهي في (آخر يوم تظهر فيه)', type: 'date' }
    ]
  },
  app: {
    label: 'تطبيق الجوال', fields: [
      { name: 'app.appGallery', label: 'رابط التطبيق في AppGallery', type: 'url', hint: 'الصقه بعد ما يقبل متجر هواوي التطبيق، فيظهر زر «حمّله من AppGallery» في صفحة «حمّل التطبيق» (/app).' },
      { name: 'app.apk', label: 'رابط ملف APK للتحميل المباشر', type: 'url', allowPath: true, hint: 'اتركه فارغًا لاستخدام الملف المرفوع مع الموقع: /downloads/fahad-mubarak.apk' },
      T('app.version', 'رقم إصدار التطبيق', { ltr: true, max: 12, hint: 'يظهر في صفحة التحميل. اتركه فارغًا ليظهر 1.0.0' })
    ]
  },
  maintenance: {
    label: 'وضع الصيانة', fields: [
      { name: 'maintenance.enabled', label: 'تفعيل وضع الصيانة (يرى الزوار صفحة الصيانة فقط)', type: 'bool' },
      T('maintenance.title', 'العنوان'), { name: 'maintenance.message', label: 'الرسالة', type: 'textarea', rows: 2 }
    ]
  }
};

export const HERO_FIELDS = [
  T('heroOverline', 'السطر الترحيبي'), T('heroTitle', 'العبارة الرئيسية'),
  { name: 'heroText', label: 'النص التعريفي', type: 'textarea', rows: 3 },
  T('heroNote', 'عبارة قصيرة أسفل الأزرار'),
  { name: 'bioShort', label: 'النبذة المختصرة (قسم «من أنا» في الرئيسية)', type: 'textarea', rows: 4 },
  { name: 'avatar', label: 'الصورة الشخصية', type: 'image', hint: 'تظهر في الرئيسية وصفحة «من أنا» والسيرة الذاتية. يُفضّل أن تكون مربعة.' }
];

export const HOME_SECTION_LABELS = {
  release: 'ما الجديد (أثناء فترة رسالة التحديث)', play: 'التفاعل: سؤال اليوم والمسابقات', about: 'من أنا', interests: 'الاهتمامات', stats: 'الإحصائيات', achievements: 'أبرز الإنجازات', current: 'أعمل عليه حاليًا',
  projects: 'أحدث المشاريع', skills: 'أبرز المهارات', posts: 'آخر المقالات', news: 'آخر الأخبار', ambitions: 'طموحاتي',
  updates: 'آخر تحديثات الموقع', social: 'روابط التواصل', cta: 'دعوة للتواصل'
};
