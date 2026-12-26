
// Social Helpers
export * from "./social.helpers.js";

// Social Services
export * from "./block.service.js";
export * from "./follow.service.js";
export * from "./favorite.service.js";
export * from "./like.service.js";
export * from "./comment.service.js";
export * from "./share.service.js";
export * from "./report.service.js";
export * from "./review.service.js";
export * from "./conversation.service.js";
export * from "./message.service.js";



/*
لماذا هذا التصميم؟
- Centralized Exports — التصدير المركزي: يمكن استيراد الخدمات الاجتماعية من مسار واحد.
- Maintainability — سهولة الصيانة: عند إضافة خدمة جديدة نضيف تصديرها هنا.
- No Unnecessary Wrappers — دون طبقات إضافية: لا نحتاج إلى إعادة تعريف الدوال أو إنشاء كائنات وسيطة.
*/
