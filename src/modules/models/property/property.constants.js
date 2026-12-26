// src/modules/models/property/constants/property.constants.js

// -------------------------------------
// Property Taxonomy
// التصنيف الرئيسي والتصنيف الفرعي
// -------------------------------------

export const PROPERTY_TAXONOMY = {
  residential: {
    label: "سكني",

    classifications: {
      apartment: "شقق",
      villa: "فلل",
      house: "منازل",
      room: "غرف",
      residential_building: "مبانٍ سكنية",
    },
  },

  commercial: {
    label: "تجاري",

    classifications: {
      shop: "محلات",
      office: "مكاتب",
      shopping_center: "مراكز تجارية",
      showroom: "معارض",
    },
  },

  industrial: {
    label: "صناعي",

    classifications: {
      factory: "مصانع",
      workshop: "ورش",
      industrial_warehouse: "مستودعات صناعية",
    },
  },

  agricultural: {
    label: "زراعي",

    classifications: {
      farm: "مزارع",
      agricultural_land: "أراضٍ زراعية",
      orchard: "بساتين",
    },
  },

  tourism_recreation: {
    label: "سياحي وترفيهي",

    classifications: {
      hotel: "فنادق",
      resort: "منتجعات",
      chalet: "شاليهات",
      recreational_facility: "مرافق ترفيهية",
    },
  },

  educational: {
    label: "تعليمي",

    classifications: {
      school: "مدارس",
      university: "جامعات",
      training_center: "مراكز تدريب",
    },
  },

  healthcare: {
    label: "صحي",

    classifications: {
      clinic: "عيادات",
      hospital: "مستشفيات",
      treatment_center: "مراكز علاجية",
    },
  },

  government_institutional: {
    label: "حكومي ومؤسساتي",

    classifications: {
      building: "مبانٍ",
      facility: "مرافق",
    },
  },

  land: {
    label: "أراضٍ",

    classifications: {
      residential_land: "أراضٍ سكنية",
      commercial_land: "أراضٍ تجارية",
      industrial_land: "أراضٍ صناعية",
      agricultural_land: "أراضٍ زراعية",
    },
  },

  mixed_use: {
    label: "متعدد الاستخدامات",

    classifications: {
      mixed_use_building: "مبانٍ متعددة الاستخدامات",
    },
  },
};


// -------------------------------------
// Property Categories
// التصنيفات الرئيسية
// -------------------------------------

export const PROPERTY_CATEGORIES = Object.keys(PROPERTY_TAXONOMY);


// -------------------------------------
// Property Amenities
// مرافق العقار
// -------------------------------------

export const PROPERTY_AMENITIES = {
  solar_power: "طاقة شمسية",
  air_conditioning: "تكييف",
  security: "أمن وحراسة",
  doorman: "ناطور",
  maid_room: "غرفة خادمة",
  parking: "موقف سيارة",
  water_well: "بئر مياه",
  generator: "مولد كهربائي",
};

export const PROPERTY_AMENITY_KEYS = Object.keys(PROPERTY_AMENITIES);


// -------------------------------------
// Property Purposes
// أغراض الإعلان
// -------------------------------------

export const PROPERTY_PURPOSES = [
  "sale",
  "rent",
  "investment",
  "auction",
];

export const PROPERTY_PURPOSE_LABELS = {
  sale: "للبيع",
  rent: "للإيجار",
  investment: "للاستثمار",
  auction: "للمزاد",
};


// -------------------------------------
// Property Availability
// حالة التوفر
// -------------------------------------

export const PROPERTY_AVAILABILITY = [
  "available",
  "unavailable",
];

export const PROPERTY_AVAILABILITY_LABELS = {
  available: "متاح",
  unavailable: "غير متاح",
};


// -------------------------------------
// Property Billing Periods
// فترات التسعير
// -------------------------------------

export const PROPERTY_BILLING_PERIODS = [
  "daily",
  "weekly",
  "monthly",
  "yearly",
];


// -------------------------------------
// Validation Helpers
// دوال مساعدة للتحقق
// -------------------------------------

/**
 * Checks whether a category is supported.
 *
 * @param {string} category
 * @returns {boolean}
 */
export function isValidPropertyCategory(category) {
  return PROPERTY_CATEGORIES.includes(category);
}


/**
 * Checks whether a classification belongs to its category.
 *
 * @param {string} category
 * @param {string} classification
 * @returns {boolean}
 */
export function isValidPropertyClassification(category, classification) {
  return Boolean(
    PROPERTY_TAXONOMY[category]?.classifications?.[classification]
  );
}


/**
 * Checks whether an amenity is supported.
 *
 * @param {string} amenity
 * @returns {boolean}
 */
export function isValidPropertyAmenity(amenity) {
  return PROPERTY_AMENITY_KEYS.includes(amenity);
}


/**
 * Checks whether a property purpose is supported.
 *
 * @param {string} purpose
 * @returns {boolean}
 */
export function isValidPropertyPurpose(purpose) {
  return PROPERTY_PURPOSES.includes(purpose);
}
