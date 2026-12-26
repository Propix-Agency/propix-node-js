/*
initializeIndexes.js: أمر مستقل لإدارة الفهارس.
*/

import "dotenv/config";

import mongoose from "mongoose";

import connectDatabase from "../config/connectDatabase.js";
import initializeDatabase from "../config/initializeDatabase.js";

const initializeIndexes = async () => {
  try {
    await connectDatabase();

    await initializeDatabase();

    console.info("Database index initialization completed successfully.");
  } catch (error) {
    console.error("Database index initialization failed:", error);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      try {
        await mongoose.disconnect();
        console.info("Database disconnected successfully.");
      } catch (error) {
        console.error("Database disconnection failed:", error);
        process.exitCode = 1;
      }
    }
  }
};

await initializeIndexes();

/*
يتم تشغيل الملف initializeIndexes.js من خلال الأمر الذي أضفناه سابقًا في package.json:
npm run db:indexes


هذا الأمر يشغّل:
node src/scripts/initializeIndexes.js


ماذا يحدث عند تشغيله؟
1. يتصل بقاعدة البيانات باستخدام إعدادات Database_URI وDatabase_PASSWORD.
2. يستدعي initializeDatabase() لإنشاء الـ Indexes للنماذج المسجّلة.
3. ينتظر انتهاء العملية ويعرض نتائجها.
4. يغلق اتصال قاعدة البيانات عند الانتهاء.
متى نشغّله؟
- عند إعداد قاعدة بيانات جديدة.
- بعد إضافة أو تعديل Indexes في النماذج.
- ضمن خطوات نشر إصدار جديد من التطبيق (Deployment Pipeline)، قبل تشغيل نسخة الـ API الجديدة.
ملاحظة مهمة: لا يعمل تلقائيًا مع npm start حاليًا؛ فصلناه عن تشغيل الخادم لتجنب تأخير بدء التطبيق. لذلك يجب تشغيله يدويًا أو إدراجه صراحةً في خطوات النشر.

وبذلك أصبح لدينا أمران منفصلان:
الأمر	الوظيفة
npm start	تشغيل الـ API
npm run db:indexes	تهيئة فهارس قاعدة البيانات
*/
