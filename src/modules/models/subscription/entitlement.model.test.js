import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import Entitlement from "./entitlement.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

import {
  ENTITLEMENT_VALUE_TYPES,
  ENTITLEMENT_AGGREGATION_POLICIES,
  ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE,
} from "./subscription.constants.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

function createCompleteName(prefix = "Entitlement") {
  return new Map(
    SUPPORTED_LANGUAGES.map((language) => [language, `${prefix} ${language}`]),
  );
}

function validEntitlement(overrides = {}) {
  return new Entitlement({
    key: "early_property_visibility",
    name: createCompleteName(),
    value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
    aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
    ...overrides,
  });
}

async function expectInvalid(document, path) {
  try {
    await document.validate();
    throw new Error("Expected document validation to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(mongoose.Error.ValidationError);

    if (path) {
      expect(error.errors[path]).toBeDefined();
    }
  }
}

describe("Entitlement Model - Basic Information", () => {
  it("creates a valid boolean entitlement", async () => {
    await expect(validEntitlement().validate()).resolves.toBeUndefined();
  });

  it("creates a valid numeric entitlement", async () => {
    const entitlement = validEntitlement({
      key: "saved_search_limit",
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
      unit: "searches",
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("requires a name when active", async () => {
    const entitlement = validEntitlement({
      name: undefined,
    });

    await expectInvalid(entitlement, "name");
  });

  it("accepts a complete localized name", async () => {
    const entitlement = validEntitlement({
      name: createCompleteName(),
    });

    await entitlement.validate();

    expect(entitlement.name).toBeInstanceOf(Map);
    expect(entitlement.name.size).toBe(SUPPORTED_LANGUAGES.length);
  });

  it("requires all supported languages when active", async () => {
    const name = createCompleteName();
    name.delete("ar");

    const entitlement = validEntitlement({ name });

    await expectInvalid(entitlement, "name");
  });

  it("rejects unsupported name languages", async () => {
    const name = createCompleteName();
    name.set("xx", "Unsupported Language");

    const entitlement = validEntitlement({ name });

    await expectInvalid(entitlement, "name");
  });

  it("rejects empty name translations", async () => {
    const name = createCompleteName();
    name.set("en", "");

    const entitlement = validEntitlement({ name });

    await expectInvalid(entitlement, "name");
  });

  it("rejects whitespace-only name translations", async () => {
    const name = createCompleteName();
    name.set("en", "   ");

    const entitlement = validEntitlement({ name });

    await expectInvalid(entitlement, "name");
  });

  it("trims name translations", async () => {
    const name = createCompleteName();
    name.set("en", "  Early Visibility  ");

    const entitlement = validEntitlement({ name });

    await entitlement.validate();

    expect(entitlement.name.get("en")).toBe("Early Visibility");
  });

  it("rejects name translations shorter than 2 characters", async () => {
    const name = createCompleteName();
    name.set("en", "A");

    const entitlement = validEntitlement({ name });

    await expectInvalid(entitlement, "name");
  });

  it("rejects name translations longer than 100 characters", async () => {
    const name = createCompleteName();
    name.set("en", "A".repeat(101));

    const entitlement = validEntitlement({ name });

    await expectInvalid(entitlement, "name");
  });

  it("supports all 19 supported languages", async () => {
    const entitlement = validEntitlement();

    await entitlement.validate();

    for (const language of SUPPORTED_LANGUAGES) {
      expect(entitlement.name.get(language)).toBeDefined();
    }
  });
});

describe("Entitlement Model - Key", () => {
  it("requires a key", async () => {
    const entitlement = validEntitlement({
      key: undefined,
    });

    await expectInvalid(entitlement, "key");
  });

  it("trims the key", async () => {
    const entitlement = validEntitlement({
      key: "  early_property_visibility  ",
    });

    await entitlement.validate();

    expect(entitlement.key).toBe("early_property_visibility");
  });

  it("converts the key to lowercase", async () => {
    const entitlement = validEntitlement({
      key: "EARLY_PROPERTY_VISIBILITY",
    });

    await entitlement.validate();

    expect(entitlement.key).toBe("early_property_visibility");
  });

  it("accepts lowercase English letters", async () => {
    const entitlement = validEntitlement({
      key: "visibility",
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts numbers after the first character", async () => {
    const entitlement = validEntitlement({
      key: "search_limit_2",
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("rejects keys starting with a number", async () => {
    const entitlement = validEntitlement({
      key: "2_search_limit",
    });

    await expectInvalid(entitlement, "key");
  });

  it("rejects spaces in the key", async () => {
    const entitlement = validEntitlement({
      key: "early property visibility",
    });

    await expectInvalid(entitlement, "key");
  });

  it("rejects hyphens in the key", async () => {
    const entitlement = validEntitlement({
      key: "early-property-visibility",
    });

    await expectInvalid(entitlement, "key");
  });

  it("rejects special characters in the key", async () => {
    const entitlement = validEntitlement({
      key: "early_property@visibility",
    });

    await expectInvalid(entitlement, "key");
  });

  it("rejects consecutive underscores", async () => {
    const entitlement = validEntitlement({
      key: "early__visibility",
    });

    await expectInvalid(entitlement, "key");
  });

  it("rejects keys ending with an underscore", async () => {
    const entitlement = validEntitlement({
      key: "early_visibility_",
    });

    await expectInvalid(entitlement, "key");
  });

  it("rejects keys longer than 100 characters", async () => {
    const entitlement = validEntitlement({
      key: `a${"b".repeat(100)}`,
    });

    await expectInvalid(entitlement, "key");
  });

  it("marks key as immutable", () => {
    expect(Entitlement.schema.path("key").options.immutable).toBe(true);
  });
});

describe("Entitlement Model - Value Type", () => {
  it("requires value_type", async () => {
    const entitlement = validEntitlement({
      value_type: undefined,
    });

    await expectInvalid(entitlement, "value_type");
  });

  it("accepts boolean value_type", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts number value_type", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported value types", async () => {
    const entitlement = validEntitlement({
      value_type: "string",
    });

    await expectInvalid(entitlement, "value_type");
  });

  it("defines exactly boolean and number value types", () => {
    expect(Object.values(ENTITLEMENT_VALUE_TYPES)).toEqual([
      "boolean",
      "number",
    ]);
  });
});

describe("Entitlement Model - Aggregation Policy", () => {
  it("requires aggregation_policy", async () => {
    const entitlement = validEntitlement({
      aggregation_policy: undefined,
    });

    await expectInvalid(entitlement, "aggregation_policy");
  });

  it("accepts any for boolean entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts highest for numeric entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts sum for numeric entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.SUM,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("rejects highest for boolean entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
    });

    await expectInvalid(entitlement, "aggregation_policy");
  });

  it("rejects sum for boolean entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.SUM,
    });

    await expectInvalid(entitlement, "aggregation_policy");
  });

  it("rejects any for numeric entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
    });

    await expectInvalid(entitlement, "aggregation_policy");
  });

  it("rejects unsupported aggregation policies", async () => {
    const entitlement = validEntitlement({
      aggregation_policy: "average",
    });

    await expectInvalid(entitlement, "aggregation_policy");
  });

  it("rejects incompatible policy after changing value_type", async () => {
    const entitlement = validEntitlement();

    entitlement.value_type = ENTITLEMENT_VALUE_TYPES.NUMBER;

    await expectInvalid(entitlement, "aggregation_policy");
  });

  it("defines compatible policies for each value type", () => {
    expect(ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE.boolean).toEqual(["any"]);

    expect(ENTITLEMENT_AGGREGATION_POLICIES_BY_TYPE.number).toEqual([
      "highest",
      "sum",
    ]);
  });
});

describe("Entitlement Model - Unit", () => {
  it("defaults unit to null", () => {
    const entitlement = validEntitlement();

    expect(entitlement.unit).toBeNull();
  });

  it("allows a numeric entitlement without a unit", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts a unit for numeric entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
      unit: "searches",
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("trims and lowercases the unit", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
      unit: "  Searches  ",
    });

    await entitlement.validate();

    expect(entitlement.unit).toBe("searches");
  });

  it("accepts underscores and numbers in the unit", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
      unit: "property_views_2",
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("rejects units for boolean entitlements", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
      unit: "searches",
    });

    await expectInvalid(entitlement, "unit");
  });

  it("allows null unit for boolean entitlements", async () => {
    const entitlement = validEntitlement({
      unit: null,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("rejects invalid unit characters", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
      unit: "property-views",
    });

    await expectInvalid(entitlement, "unit");
  });

  it("rejects units starting with a number", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
      unit: "2_searches",
    });

    await expectInvalid(entitlement, "unit");
  });

  it("rejects units longer than 40 characters", async () => {
    const entitlement = validEntitlement({
      value_type: ENTITLEMENT_VALUE_TYPES.NUMBER,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.HIGHEST,
      unit: "a".repeat(41),
    });

    await expectInvalid(entitlement, "unit");
  });
});

describe("Entitlement Model - Description", () => {
  it("defaults description to null", () => {
    const entitlement = validEntitlement({
      description: undefined,
    });

    expect(entitlement.description).toBeNull();
  });

  it("allows description to be omitted", async () => {
    const entitlement = validEntitlement();

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts localized descriptions", async () => {
    const entitlement = validEntitlement({
      description: new Map([
        ["en", "Allows early access to property listings."],
        ["ar", "تتيح الوصول المبكر إلى العقارات."],
      ]),
    });

    await entitlement.validate();

    expect(entitlement.description).toBeInstanceOf(Map);
    expect(entitlement.description.get("en")).toBe(
      "Allows early access to property listings.",
    );
  });

  it("allows partial description translations", async () => {
    const entitlement = validEntitlement({
      description: new Map([["en", "Allows early access."]]),
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported description languages", async () => {
    const entitlement = validEntitlement({
      description: new Map([["xx", "Unsupported language."]]),
    });

    await expectInvalid(entitlement, "description");
  });

  it("rejects empty description translations", async () => {
    const entitlement = validEntitlement({
      description: new Map([["en", ""]]),
    });

    await expectInvalid(entitlement, "description");
  });

  it("rejects descriptions shorter than 2 characters", async () => {
    const entitlement = validEntitlement({
      description: new Map([["en", "A"]]),
    });

    await expectInvalid(entitlement, "description");
  });

  it("rejects descriptions longer than 500 characters", async () => {
    const entitlement = validEntitlement({
      description: new Map([["en", "A".repeat(501)]]),
    });

    await expectInvalid(entitlement, "description");
  });
});

describe("Entitlement Model - Activation", () => {
  it("defaults is_active to true", () => {
    const entitlement = validEntitlement();

    expect(entitlement.is_active).toBe(true);
  });

  it("accepts an active entitlement", async () => {
    const entitlement = validEntitlement({
      is_active: true,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts an inactive entitlement", async () => {
    const entitlement = validEntitlement({
      is_active: false,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("allows partial name translations when inactive", async () => {
    const entitlement = validEntitlement({
      is_active: false,
      name: new Map([["en", "Early Visibility"]]),
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("allows missing name when inactive", async () => {
    const entitlement = validEntitlement({
      is_active: false,
      name: undefined,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

it("rejects unsupported is_active values", async () => {
  const entitlement = validEntitlement({
    is_active: "not-a-boolean",
  });

  await expectInvalid(entitlement, "is_active");
});

  it("rejects reactivation with incomplete translations", async () => {
    const entitlement = validEntitlement({
      is_active: false,
      name: new Map([["en", "Early Visibility"]]),
    });

    await entitlement.validate();

    entitlement.is_active = true;

    await expectInvalid(entitlement, "name");
  });
});

describe("Entitlement Model - Sort Order", () => {
  it("defaults sort_order to 0", () => {
    const entitlement = validEntitlement();

    expect(entitlement.sort_order).toBe(0);
  });

  it("accepts zero", async () => {
    const entitlement = validEntitlement({
      sort_order: 0,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts positive integers", async () => {
    const entitlement = validEntitlement({
      sort_order: 10,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("accepts Number.MAX_SAFE_INTEGER", async () => {
    const entitlement = validEntitlement({
      sort_order: Number.MAX_SAFE_INTEGER,
    });

    await expect(entitlement.validate()).resolves.toBeUndefined();
  });

  it("rejects negative values", async () => {
    const entitlement = validEntitlement({
      sort_order: -1,
    });

    await expectInvalid(entitlement, "sort_order");
  });

  it("rejects decimal values", async () => {
    const entitlement = validEntitlement({
      sort_order: 1.5,
    });

    await expectInvalid(entitlement, "sort_order");
  });

  it("rejects unsafe integers", async () => {
    const entitlement = validEntitlement({
      sort_order: Number.MAX_SAFE_INTEGER + 1,
    });

    await expectInvalid(entitlement, "sort_order");
  });
});

describe("Entitlement Model - Strict Mode", () => {
  it("rejects unknown root fields", () => {
    expect(
      () =>
        new Entitlement({
          key: "early_property_visibility",
          name: createCompleteName(),
          value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
          aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
          unknown_field: "unexpected",
        }),
    ).toThrow();
  });

  it("rejects unsupported keys inside name", async () => {
    const name = createCompleteName();
    name.set("unknown_field", "unexpected");

    const entitlement = validEntitlement({ name });

    await expect(entitlement.validate()).rejects.toThrow();
  });

  it("rejects unsupported keys inside description", async () => {
    const entitlement = validEntitlement({
      description: {
        en: "Allows early access.",
        unknown_field: "unexpected",
      },
    });

    await expect(entitlement.validate()).rejects.toThrow();
  });

  it("uses strict throw mode", () => {
    expect(Entitlement.schema.options.strict).toBe("throw");
  });

  it("uses a Mongoose Map for localized name", () => {
    expect(Entitlement.schema.path("name").instance).toBe("Map");
  });

  it("uses a Mongoose Map for localized description", () => {
    expect(Entitlement.schema.path("description").instance).toBe("Map");
  });

  it("casts localized name objects into Maps", () => {
    const entitlement = new Entitlement({
      key: "early_property_visibility",
      name: {
        en: "Early Visibility",
      },
      value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
      aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
    });

    expect(entitlement.name).toBeInstanceOf(Map);
  });

  it("casts localized description objects into Maps", () => {
    const entitlement = validEntitlement({
      description: {
        en: "Allows early access.",
      },
    });

    expect(entitlement.description).toBeInstanceOf(Map);
  });
});

describe("Entitlement Model - Localization Plugin", () => {
  it("registers the localized text plugin", () => {
    const operations = [
      "updateOne",
      "updateMany",
      "findOneAndUpdate",
      "findOneAndReplace",
      "replaceOne",
    ];

    for (const operation of operations) {
      expect(Entitlement.schema.s.hooks._pres.get(operation)).toBeDefined();
    }
  });

  it("rejects direct updates to name", async () => {
    const query = Entitlement.updateOne(
      { _id: objectId() },
      {
        $set: {
          "name.en": "Updated Name",
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct updates to is_active", async () => {
    const query = Entitlement.updateOne(
      { _id: objectId() },
      {
        $set: {
          is_active: false,
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct updates to name using updateMany", async () => {
    const query = Entitlement.updateMany(
      {},
      {
        $set: {
          "name.en": "Updated Name",
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct updates to is_active using findOneAndUpdate", async () => {
    const query = Entitlement.findOneAndUpdate(
      { _id: objectId() },
      {
        $set: {
          is_active: false,
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct replacement of protected fields", async () => {
    const query = Entitlement.replaceOne(
      { _id: objectId() },
      {
        name: createCompleteName(),
        key: "updated_visibility",
        value_type: ENTITLEMENT_VALUE_TYPES.BOOLEAN,
        aggregation_policy: ENTITLEMENT_AGGREGATION_POLICIES.ANY,
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });
});

describe("Entitlement Model - Schema Options", () => {
  it("enables timestamps", () => {
    expect(Entitlement.schema.options.timestamps).toBe(true);
  });

  it("disables versionKey", () => {
    expect(Entitlement.schema.options.versionKey).toBe(false);
  });

  it("uses the expected model name", () => {
    expect(Entitlement.modelName).toBe("Entitlement");
  });

  it("registers the model with Mongoose", () => {
    expect(Entitlement).toBe(mongoose.models.Entitlement);
  });

  it("uses the 19 supported languages", () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(19);
  });
});

describe("Entitlement Model - Indexes", () => {
  it("defines a unique key index", () => {
    const indexes = Entitlement.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) => fields.key === 1 && options.unique === true,
      ),
    ).toBe(true);
  });

  it("defines an active and sort order compound index", () => {
    const indexes = Entitlement.schema.indexes();

    expect(
      indexes.some(
        ([fields]) => fields.is_active === 1 && fields.sort_order === 1,
      ),
    ).toBe(true);
  });
});
