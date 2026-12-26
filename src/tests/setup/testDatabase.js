
import mongoose from "mongoose";

export const connectTestDatabase = async () => {
  const testUri = process.env.MONGODB_TEST_URI;

  if (!testUri) {
    throw new Error(
      "MONGODB_TEST_URI is missing. Integration tests require a dedicated test database."
    );
  }

  if (mongoose.connection.readyState === 1) {
    return;
  }

  await mongoose.connect(testUri, {
    serverSelectionTimeoutMS: 10000,
  });
};

export const disconnectTestDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};



/*
لماذا هذا التصميم؟
- Isolation — العزل: لا يستخدم Database_URI الخاص بالتطبيق.
- Reusability — إعادة الاستخدام: يمكن استيراد الدالتين في اختبارات التكامل المختلفة.
- Connection Safety — أمان الاتصال: لا ينشئ اتصالًا إضافيًا إذا كان الاتصال قائمًا بالفعل.
- Cleanup — إنهاء الاتصال: يفصل الاتصال بعد انتهاء الاختبارات.
لن نحذف قاعدة البيانات بالكامل عند انتهاء الاختبارات؛ سننظف البيانات التي أنشأها كل اختبار فقط، حتى لا نحذف بيانات أخرى بالخطأ.
*/
