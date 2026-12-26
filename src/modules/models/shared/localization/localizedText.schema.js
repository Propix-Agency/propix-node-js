import { SUPPORTED_LANGUAGES } from "./localization.constants.js";

const supportedLanguagesSet = new Set(SUPPORTED_LANGUAGES);

const isActiveRecord = (document) =>
  document?.is_active === true || document?.isActive === true;

const PROTECTED_LOCALIZED_PATHS = Object.freeze([
  "name",
  "is_active",
  "isActive",
]);
const PROTECTED_QUERY_OPERATIONS = Object.freeze([
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findOneAndReplace",
  "replaceOne",
]);

const isProtectedPath = (path) =>
  PROTECTED_LOCALIZED_PATHS.some(
    (protectedPath) =>
      path === protectedPath ||
      path.startsWith(`${protectedPath}.`) ||
      protectedPath.startsWith(`${path}.`),
  );

const containsProtectedUpdate = (update) => {
  if (!update || typeof update !== "object") {
    return false;
  }

  // Update pipelines may change protected fields dynamically.
  if (Array.isArray(update)) {
    return true;
  }

  return Object.entries(update).some(([operator, values]) => {
    // Replacement updates.
    if (!operator.startsWith("$")) {
      return isProtectedPath(operator);
    }

    if (!values || typeof values !== "object") {
      return false;
    }

    return Object.entries(values).some(([path, value]) => {
      if (isProtectedPath(path)) {
        return true;
      }

      // $rename can target a protected path as well.
      return (
        operator === "$rename" &&
        typeof value === "string" &&
        isProtectedPath(value)
      );
    });
  });
};

export const localizedTextSchemaPlugin = (schema) => {
  for (const operation of PROTECTED_QUERY_OPERATIONS) {
    schema.pre(operation, function () {
      const update = this.getUpdate();

      if (containsProtectedUpdate(update)) {
        throw new Error(
          `Direct ${operation} operations cannot modify "name", "is_active", or "isActive". Load the document, modify it, and use save() instead.`,
        );
      }
    });
  }
};

const createLocalizedTextField = ({
  requiredForActive = false,
  minlength = 2,
  maxlength = 500,
} = {}) => ({
  type: Map,
  of: {
    type: String,
    trim: true,
    minlength,
    maxlength,
  },
  default: undefined,

  required: requiredForActive
    ? function () {
        return isActiveRecord(this);
      }
    : false,

  validate: {
    validator(value) {
if (value === undefined || value === null) {
  return !requiredForActive || !isActiveRecord(this);
}

      if (!(value instanceof Map)) {
        return false;
      }

      const entries = [...value.entries()];

      // Validate every supplied translation, regardless of whether
      // the localized field is required or optional.
      if (
        entries.some(
          ([language, translation]) =>
            !supportedLanguagesSet.has(language) ||
            typeof translation !== "string" ||
            translation.trim().length < minlength ||
            translation.trim().length > maxlength,
        )
      ) {
        return false;
      }

      // Optional fields may contain partial translations.
      // Required fields must contain every supported language
      // when the document is active.
if (!requiredForActive || !isActiveRecord(this)) {
  return true;
}

      return SUPPORTED_LANGUAGES.every((language) => {
        const translation = value.get(language);

        return (
          typeof translation === "string" &&
          translation.trim().length >= minlength &&
          translation.trim().length <= maxlength
        );
      });
    },

    message: function (props) {
      return requiredForActive
        ? `${props.path} must contain valid translations for all supported languages when the record is active.`
        : `${props.path} contains an unsupported language or an invalid translation.`;
    },
  },
});

export const localizedNameField = createLocalizedTextField({
  requiredForActive: true,
  minlength: 2,
  maxlength: 100,
});

export const localizedDescriptionField = createLocalizedTextField({
  requiredForActive: false,
  minlength: 2,
  maxlength: 500,
});

/*
إنشاء Shared Localization Schema
سنراعي في التصميم أربعة أمور:
1. تخزين الترجمات باستخدام Map.
2. قبول اللغات المعتمدة فقط من قائمة اللغات المركزية.
3. اشتراط اكتمال الاسم باللغات الـ19 عندما يكون السجل is_active: true.
4. السماح بالوصف الاختياري، حتى لو لم تتوفر ترجمته بكل اللغات.
ملاحظة تصميمية: سنجعل التحقق من اكتمال الاسم مرتبطًا بحالة السجل، حتى نستطيع إنشاء سجل غير نشط وتجهيز ترجماته قبل تفعيله.

لماذا استخدمنا Field Factory؟
بدل إنشاء Schema مستقلة للاسم وأخرى للوصف، أنشأنا دالة مشتركة تنتج حقولًا متعددة اللغات بقواعد مختلفة.

مثال الاستخدام لاحقًا:
name: localizedNameField,

description: localizedDescriptionField,


وهكذا لا نكرر منطق التحقق في كل نموذج.
*/
