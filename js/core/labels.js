/* labels.js — every enumerated value in the data model and its Arabic label (and tone). */

export const PROJECT_STAGE = {
  completed: { label: 'مكتمل', tone: 'success', icon: 'check' },
  'in-progress': { label: 'قيد التطوير', tone: 'info', icon: 'refresh' },
  paused: { label: 'متوقف مؤقتًا', tone: 'warning', icon: 'pause' },
  idea: { label: 'فكرة مستقبلية', tone: 'muted', icon: 'spark' }
};
export const PROJECT_CAT = { ai: 'ذكاء اصطناعي ومساعدات ذكية', education: 'تعليمي', web: 'تطوير مواقع', ecommerce: 'تجارة إلكترونية', school: 'مشروع مدرسي', robotics: 'روبوتات', other: 'أخرى' };
export const STAGE_STEP = { done: 'مكتملة', current: 'جارية الآن', next: 'قادمة' };

export const ACH_KIND = {
  achieved: { label: 'إنجازات محققة', single: 'إنجاز محقق', tone: 'success', icon: 'award' },
  participation: { label: 'مشاركات', single: 'مشاركة', tone: 'info', icon: 'users' },
  experience: { label: 'تجارب ومشاريع', single: 'تجربة ومشروع', tone: 'accent', icon: 'layers' },
  goal: { label: 'أهداف مستقبلية', single: 'هدف مستقبلي', tone: 'muted', icon: 'flag' }
};
export const ACH_CAT = { tech: 'الإنجازات التقنية', education: 'الإنجازات التعليمية', robotics: 'الروبوت والابتكار', digital: 'المشاريع والمبادرات الرقمية', activities: 'المشاركات والأنشطة' };
export const ACH_PROGRESS = { done: 'مكتمل', ongoing: 'مستمر', planned: 'مخطط' };

export const SKILL_CAT = { dev: 'البرمجة والتطوير', tools: 'الأدوات التقنية', ai: 'الذكاء الاصطناعي', interest: 'مجالات الاهتمام' };
export const SKILL_LEVEL = {
  beginner: { label: 'مبتدئ', step: 1 },
  learning: { label: 'أتعلمه حاليًا', step: 1 },
  basic: { label: 'أساسيات', step: 2 },
  practicing: { label: 'أستخدمه في مشاريعي', step: 3 },
  confident: { label: 'متمكّن منه', step: 4 }
};

export const WORK_CAT = { websites: 'مواقع إلكترونية', interfaces: 'واجهات المشاريع', designs: 'تصاميم', presentations: 'عروض تقديمية', education: 'مشاريع تعليمية', code: 'أعمال برمجية', robotics: 'أعمال الروبوت', docs: 'صور توثيقية' };

export const POST_KIND = { article: 'مقال', blog: 'تدوينة' };
export const POST_LEVEL = { beginner: 'مبتدئ', intermediate: 'متوسط', advanced: 'متقدم' };
export const POST_CAT = { tech: 'مقالات تقنية', education: 'مقالات تعليمية', programming: 'البرمجة', ai: 'الذكاء الاصطناعي', cyber: 'الأمن السيبراني', personal: 'تجارب شخصية', tutorial: 'شروحات تقنية', notes: 'أفكار وملاحظات' };
export const STATUS = { published: { label: 'منشور', tone: 'success' }, draft: { label: 'مسودة', tone: 'muted' }, review: { label: 'بانتظار المراجعة', tone: 'warning' }, archived: { label: 'مؤرشف', tone: 'muted' } };

export const NEWS_CAT = { update: 'آخر التحديثات', project: 'مشاريع جديدة', activity: 'مشاركات وأنشطة', announcement: 'إعلانات شخصية', site: 'أخبار الموقع', achievement: 'إنجازات جديدة' };

export const LIB_TYPE = { learning: 'مصادر تعلم البرمجة', tool: 'أدوات تقنية', site: 'مواقع مفيدة', book: 'كتب ومراجع', tutorial: 'شروحات', file: 'ملفات للتحميل', link: 'روابط تعليمية', ai: 'مصادر الذكاء الاصطناعي' };

export const CERT_TYPE = { certificate: 'الشهادات', course: 'الدورات التدريبية', award: 'الجوائز', appreciation: 'شهادات التقدير', official: 'المشاركات الرسمية' };

export const INIT_STATE = { ongoing: { label: 'مستمرة', tone: 'info' }, participation: { label: 'مشاركة', tone: 'accent' }, completed: { label: 'منجزة', tone: 'success' }, planned: { label: 'مخطط لها', tone: 'muted' } };

export const GOAL_HORIZON = { near: 'أهداف قريبة', far: 'أهداف بعيدة' };
export const TOOL_CAT = { dev: 'البرمجة والتطوير', hardware: 'العتاد والإلكترونيات', ai: 'الذكاء الاصطناعي', design: 'التصميم', productivity: 'الإنتاجية' };
export const LEARN_CAT = { dev: 'برمجة', ai: 'ذكاء اصطناعي', cyber: 'أمن سيبراني', design: 'تصميم', robotics: 'روبوتات', other: 'أخرى' };

export const SOCIAL = {
  x: { label: 'X (تويتر)', icon: 'x', url: (h) => `https://x.com/${h}` },
  instagram: { label: 'Instagram', icon: 'instagram', url: (h) => `https://www.instagram.com/${h}/` },
  snapchat: { label: 'Snapchat', icon: 'snapchat', url: (h) => `https://www.snapchat.com/add/${h}` },
  github: { label: 'GitHub', icon: 'github', url: (h) => `https://github.com/${h}` },
  linkedin: { label: 'LinkedIn', icon: 'linkedin', url: (h) => `https://www.linkedin.com/in/${h}` },
  youtube: { label: 'YouTube', icon: 'youtube', url: (h) => `https://www.youtube.com/@${h}` },
  tiktok: { label: 'TikTok', icon: 'tiktok', url: (h) => `https://www.tiktok.com/@${h}` },
  telegram: { label: 'Telegram', icon: 'telegram', url: (h) => `https://t.me/${h}` },
  website: { label: 'موقع إلكتروني', icon: 'globe', url: (h) => h }
};

export const COLLECTION_LABEL = {
  achievements: 'الإنجازات', projects: 'المشاريع', skills: 'المهارات', works: 'الأعمال', posts: 'المقالات والتدوينات', news: 'الأخبار',
  gallery: 'معرض الصور', certificates: 'الشهادات والدورات', library: 'المكتبة الرقمية', initiatives: 'المبادرات', services: 'الخدمات',
  faq: 'الأسئلة الشائعة', interests: 'الاهتمامات', goals: 'الأهداف', learning: 'ماذا أتعلم الآن', tools: 'الأدوات المفضلة',
  pages: 'الصفحات المخصصة', changelog: 'سجل الإصدارات', messages: 'الرسائل',
  settings: 'إعدادات الموقع', menu: 'القوائم', home: 'أقسام الرئيسية', pagesText: 'نصوص الصفحات'
};

/* 2.03: store, contests, question of the day */
export const SERVICE_AVAIL = { available: { label: 'متاحة', tone: 'success' }, limited: { label: 'متاحة بعدد محدود', tone: 'warning' }, unavailable: { label: 'غير متاحة حاليًا', tone: 'muted' } };
export const ORDER_STATUS = { new: { label: 'جديد', tone: 'accent' }, contacted: { label: 'تم التواصل', tone: 'info' }, in_progress: { label: 'قيد التنفيذ', tone: 'warning' }, done: { label: 'مكتمل', tone: 'success' }, cancelled: { label: 'ملغي', tone: 'muted' } };
export const CONTEST_STATE = { upcoming: { label: 'قادمة', tone: 'info' }, active: { label: 'نشطة', tone: 'success' }, ended: { label: 'منتهية', tone: 'muted' } };
export const CONTEST_KIND = { internal: 'مسابقة داخلية', external: 'مسابقة خارجية' };
export const QUESTION_TYPE = { single: 'اختيار واحد', multi: 'اختيار متعدد', truefalse: 'صح أو خطأ', text: 'إجابة قصيرة' };
