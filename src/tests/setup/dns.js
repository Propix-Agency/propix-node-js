import "dotenv/config";

import dns from "node:dns";

// Load environment variables before test modules are imported.
// process.env.MONGODB_TEST_URI ??= process.env.Database_URI;
process.env.MONGODB_TEST_URI ??= process.env.MONGODB_TEST_URI;

// Configure DNS for MongoDB Atlas.
dns.setServers(["1.1.1.1", "8.8.8.8"]);

/*
بهذا نحقق ثلاثة أمور:
1. تحميل متغيرات .env قبل استيراد ملفات الاختبار.
2. ربط Database_URI بـ MONGODB_TEST_URI دون تغيير ملفات الاختبار.
3. الاحتفاظ بإعداد DNS الموجود حالياً.
مهم: نسخة .env التي راجعتها تشير إلى قاعدة propix_test، لكن تأكد أن ملف .env المحلي لديك يستخدم قاعدة الاختبار نفسها، وليس قاعدة Development أو Production، قبل تشغيل الاختبارات.
*/
