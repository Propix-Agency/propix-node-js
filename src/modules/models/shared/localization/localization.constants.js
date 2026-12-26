
export const SUPPORTED_LANGUAGES = Object.freeze([
  "en",
  "fr",
  "ar",
  "bn",
  "hi",
  "am",
  "si",
  "fil",
  "zh-CN",
  "zh-TW",
  "ja",
  "ko",
  "hy",
  "tr",
  "ru",
  "fa",
  "de",
  "it",
  "es",
]);

export const DEFAULT_LANGUAGE = "en";

export const FALLBACK_LANGUAGE = "en";

export const SUPPORTED_LANGUAGES_COUNT =
  SUPPORTED_LANGUAGES.length;

export const isSupportedLanguage = (language) =>
  typeof language === "string" &&
  SUPPORTED_LANGUAGES.includes(language);


  /*
  لماذا اخترنا هذه الرموز؟
- zh-CN: الصينية المبسطة.
- zh-TW: الصينية التقليدية.
- fil: الفلبينية (Filipino).
- am: الأمهرية (Amharic).
- si: السنهالية (Sinhala).
- fa: الفارسية (Persian).
  */



/*
Localization Infrastructure — البنية الأساسية للترجمة
الهدف: إنشاء مصدر مركزي موحد للغات التي يدعمها Propix، بدل تكرار قائمة اللغات داخل النماذج المختلفة.

*/
