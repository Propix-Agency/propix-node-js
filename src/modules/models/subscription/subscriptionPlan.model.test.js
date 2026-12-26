import { describe, expect, it } from "vitest";
import mongoose from "mongoose";

import SubscriptionPlan from "./subscriptionPlan.model.js";

import { SUPPORTED_LANGUAGES } from "../shared/localization/localization.constants.js";

const { Types } = mongoose;

const objectId = () => new Types.ObjectId();

function createCompleteName(prefix = "Subscription Plan") {
  return new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      `${prefix} ${language}`,
    ]),
  );
}

function validSubscriptionPlan(overrides = {}) {
  return new SubscriptionPlan({
    category_id: objectId(),
    pricing_id: objectId(),
    name: createCompleteName(),
    slug: "basic-plan",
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

describe("SubscriptionPlan Model - Basic Information", () => {
  it("creates a valid subscription plan", async () => {
    await expect(
      validSubscriptionPlan().validate(),
    ).resolves.toBeUndefined();
  });

  it("requires category_id", async () => {
    const plan = validSubscriptionPlan({
      category_id: undefined,
    });

    await expectInvalid(plan, "category_id");
  });

it("requires pricing_id for commercial plans", async () => {
  const plan = validSubscriptionPlan({
    pricing_id: undefined,
    is_admin_only: false,
  });

  await expectInvalid(plan, "pricing_id");
});

  it("requires a name when active", async () => {
    const plan = validSubscriptionPlan({
      name: undefined,
    });

    await expectInvalid(plan, "name");
  });

  it("accepts a complete localized name", async () => {
    const plan = validSubscriptionPlan();

    await plan.validate();

    expect(plan.name).toBeInstanceOf(Map);
    expect(plan.name.size).toBe(SUPPORTED_LANGUAGES.length);
  });

  it("requires all supported languages when active", async () => {
    const name = createCompleteName();
    name.delete("ar");

    const plan = validSubscriptionPlan({ name });

    await expectInvalid(plan, "name");
  });

  it("rejects unsupported name languages", async () => {
    const name = createCompleteName();
    name.set("xx", "Unsupported Language");

    const plan = validSubscriptionPlan({ name });

    await expectInvalid(plan, "name");
  });

  it("trims localized name translations", async () => {
    const name = createCompleteName();
    name.set("en", "  Basic Plan  ");

    const plan = validSubscriptionPlan({ name });

    await plan.validate();

    expect(plan.name.get("en")).toBe("Basic Plan");
  });
});

describe("SubscriptionPlan Model - Slug", () => {
  it("requires a slug", async () => {
    const plan = validSubscriptionPlan({
      slug: undefined,
    });

    await expectInvalid(plan, "slug");
  });

  it("trims the slug", async () => {
    const plan = validSubscriptionPlan({
      slug: "  basic-plan  ",
    });

    await plan.validate();

    expect(plan.slug).toBe("basic-plan");
  });

  it("converts the slug to lowercase", async () => {
    const plan = validSubscriptionPlan({
      slug: "BASIC-PLAN",
    });

    await plan.validate();

    expect(plan.slug).toBe("basic-plan");
  });

  it("accepts numbers in the slug", async () => {
    const plan = validSubscriptionPlan({
      slug: "plan-123",
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("rejects spaces inside the slug", async () => {
    const plan = validSubscriptionPlan({
      slug: "basic plan",
    });

    await expectInvalid(plan, "slug");
  });

  it("rejects underscores in the slug", async () => {
    const plan = validSubscriptionPlan({
      slug: "basic_plan",
    });

    await expectInvalid(plan, "slug");
  });

  it("rejects special characters in the slug", async () => {
    const plan = validSubscriptionPlan({
      slug: "basic@plan",
    });

    await expectInvalid(plan, "slug");
  });

  it("rejects consecutive hyphens", async () => {
    const plan = validSubscriptionPlan({
      slug: "basic--plan",
    });

    await expectInvalid(plan, "slug");
  });

  it("rejects slugs longer than 100 characters", async () => {
    const plan = validSubscriptionPlan({
      slug: "a".repeat(101),
    });

    await expectInvalid(plan, "slug");
  });
});

describe("SubscriptionPlan Model - Description", () => {
  it("defaults description to null", () => {
    const plan = validSubscriptionPlan({
      description: undefined,
    });

    expect(plan.description).toBeNull();
  });

  it("accepts localized descriptions", async () => {
    const plan = validSubscriptionPlan({
      description: {
        en: "Basic subscription plan.",
        ar: "باقة اشتراك أساسية.",
      },
    });

    await plan.validate();

    expect(plan.description).toBeInstanceOf(Map);
    expect(plan.description.get("en")).toBe(
      "Basic subscription plan.",
    );
  });

  it("allows partial description translations", async () => {
    const plan = validSubscriptionPlan({
      description: {
        en: "Basic subscription plan.",
      },
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("rejects unsupported description languages", async () => {
    const plan = validSubscriptionPlan({
      description: {
        xx: "Unsupported language.",
      },
    });

    await expectInvalid(plan, "description");
  });
});

describe("SubscriptionPlan Model - Entitlements", () => {
  it("defaults entitlements to an empty array", () => {
    const plan = validSubscriptionPlan();

    expect(plan.entitlements).toEqual([]);
  });

  it("accepts a boolean entitlement with true", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: true,
        },
      ],
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("accepts a boolean entitlement with false", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: false,
        },
      ],
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("accepts a numeric entitlement with zero", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: 0,
        },
      ],
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("accepts a positive integer entitlement value", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: 10,
        },
      ],
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("accepts Number.MAX_SAFE_INTEGER as an entitlement value", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: Number.MAX_SAFE_INTEGER,
        },
      ],
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("rejects negative entitlement values", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: -1,
        },
      ],
    });

    await expectInvalid(plan, "entitlements");
  });

  it("rejects decimal entitlement values", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: 1.5,
        },
      ],
    });

    await expectInvalid(plan, "entitlements");
  });

  it("rejects unsafe integer entitlement values", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: Number.MAX_SAFE_INTEGER + 1,
        },
      ],
    });

    await expectInvalid(plan, "entitlements");
  });

  it("rejects string entitlement values", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: "10",
        },
      ],
    });

    await expectInvalid(plan, "entitlements");
  });

  it("rejects null entitlement values", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: null,
        },
      ],
    });

    await expectInvalid(plan, "entitlements");
  });

  it("rejects missing entitlement references", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          value: true,
        },
      ],
    });

    await expectInvalid(plan, "entitlements");
  });

  it("rejects duplicate entitlement references", async () => {
    const entitlementId = objectId();

    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: entitlementId,
          value: true,
        },
        {
          entitlement_id: entitlementId,
          value: false,
        },
      ],
    });

    await expectInvalid(plan, "entitlements");
  });

  it("accepts multiple different entitlements", async () => {
    const plan = validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: true,
        },
        {
          entitlement_id: objectId(),
          value: 10,
        },
      ],
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });
});

describe("SubscriptionPlan Model - Activation", () => {
  it("defaults is_active to true", () => {
    const plan = validSubscriptionPlan();

    expect(plan.is_active).toBe(true);
  });

  it("accepts an inactive plan with incomplete name translations", async () => {
    const plan = validSubscriptionPlan({
      is_active: false,
      name: {
        en: "Basic Plan",
      },
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("accepts an inactive plan without a name", async () => {
    const plan = validSubscriptionPlan({
      is_active: false,
      name: undefined,
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("rejects reactivation with incomplete name translations", async () => {
    const plan = validSubscriptionPlan({
      is_active: false,
      name: {
        en: "Basic Plan",
      },
    });

    await plan.validate();

    plan.is_active = true;

    await expectInvalid(plan, "name");
  });

  it("rejects unsupported is_active values", async () => {
    const plan = validSubscriptionPlan({
      is_active: "not-a-boolean",
    });

    await expectInvalid(plan, "is_active");
  });
});

describe("SubscriptionPlan Model - Sort Order", () => {
  it("defaults sort_order to zero", () => {
    const plan = validSubscriptionPlan();

    expect(plan.sort_order).toBe(0);
  });

  it("accepts positive integer values", async () => {
    const plan = validSubscriptionPlan({
      sort_order: 10,
    });

    await expect(plan.validate()).resolves.toBeUndefined();
  });

  it("rejects negative values", async () => {
    const plan = validSubscriptionPlan({
      sort_order: -1,
    });

    await expectInvalid(plan, "sort_order");
  });

  it("rejects decimal values", async () => {
    const plan = validSubscriptionPlan({
      sort_order: 1.5,
    });

    await expectInvalid(plan, "sort_order");
  });

  it("rejects unsafe integers", async () => {
    const plan = validSubscriptionPlan({
      sort_order: Number.MAX_SAFE_INTEGER + 1,
    });

    await expectInvalid(plan, "sort_order");
  });
});

describe("SubscriptionPlan Model - Strict Mode", () => {
  it("rejects unknown root fields", () => {
    expect(
      () =>
        new SubscriptionPlan({
          category_id: objectId(),
          pricing_id: objectId(),
          name: createCompleteName(),
          slug: "basic-plan",
          unknown_field: "unexpected",
        }),
    ).toThrow();
  });

it("rejects unknown entitlement fields", async () => {
  await expectInvalid(
    validSubscriptionPlan({
      entitlements: [
        {
          entitlement_id: objectId(),
          value: true,
          unknown_field: "unexpected",
        },
      ],
    }),
    "entitlements",
  );
});

  it("uses strict throw mode", () => {
    expect(SubscriptionPlan.schema.options.strict).toBe("throw");
  });

  it("uses a Mongoose Map for localized name", () => {
    expect(
      SubscriptionPlan.schema.path("name").instance,
    ).toBe("Map");
  });

  it("uses a Mongoose Map for localized description", () => {
    expect(
      SubscriptionPlan.schema.path("description").instance,
    ).toBe("Map");
  });

it("uses ObjectId references for category and pricing", () => {
  expect(SubscriptionPlan.schema.path("category_id").instance).toBe("ObjectId");

  expect(SubscriptionPlan.schema.path("pricing_id").instance).toBe("ObjectId");

  expect(SubscriptionPlan.schema.path("pricing_id").options.default).toBeNull();
});

  it("references SubscriptionCategory", () => {
    expect(
      SubscriptionPlan.schema.path("category_id").options.ref,
    ).toBe("SubscriptionCategory");
  });

  it("references Pricing", () => {
    expect(
      SubscriptionPlan.schema.path("pricing_id").options.ref,
    ).toBe("Pricing");
  });

  it("references Entitlement in the entitlement array", () => {
    const entitlementSchema =
      SubscriptionPlan.schema.path("entitlements").schema;

    expect(
      entitlementSchema.path("entitlement_id").options.ref,
    ).toBe("Entitlement");
  });

  it("does not define price fields", () => {
    expect(SubscriptionPlan.schema.path("amount")).toBeUndefined();
    expect(SubscriptionPlan.schema.path("currency")).toBeUndefined();
    expect(SubscriptionPlan.schema.path("interval")).toBeUndefined();
  });
});

describe("SubscriptionPlan Model - Localization Plugin", () => {
  it("registers the localized text plugin", () => {
    const operations = [
      "updateOne",
      "updateMany",
      "findOneAndUpdate",
      "findOneAndReplace",
      "replaceOne",
    ];

    for (const operation of operations) {
      expect(
        SubscriptionPlan.schema.s.hooks._pres.get(operation),
      ).toBeDefined();
    }
  });

  it("rejects direct updates to name", async () => {
    const query = SubscriptionPlan.updateOne(
      { _id: objectId() },
      {
        $set: {
          "name.en": "Updated Plan",
        },
      },
    );

    await expect(query.exec()).rejects.toThrow(
      /cannot modify "name", "is_active", or "isActive"/,
    );
  });

  it("rejects direct updates to is_active", async () => {
    const query = SubscriptionPlan.updateOne(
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
});

describe("SubscriptionPlan Model - Schema Options", () => {
  it("enables timestamps", () => {
    expect(SubscriptionPlan.schema.options.timestamps).toBe(true);
  });

  it("disables versionKey", () => {
    expect(SubscriptionPlan.schema.options.versionKey).toBe(false);
  });

  it("uses the expected model name", () => {
    expect(SubscriptionPlan.modelName).toBe("SubscriptionPlan");
  });

  it("registers the model with Mongoose", () => {
    expect(SubscriptionPlan).toBe(
      mongoose.models.SubscriptionPlan,
    );
  });

  it("uses all 19 supported languages", () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(19);
  });
});

describe("SubscriptionPlan Model - Indexes", () => {
  it("defines a unique slug index", () => {
    const indexes = SubscriptionPlan.schema.indexes();

    expect(
      indexes.some(
        ([fields, options]) =>
          fields.slug === 1 && options.unique === true,
      ),
    ).toBe(true);
  });

  it("defines a category, active status, and sort order index", () => {
    const indexes = SubscriptionPlan.schema.indexes();

    expect(
      indexes.some(
        ([fields]) =>
          fields.category_id === 1 &&
          fields.is_active === 1 &&
          fields.sort_order === 1,
      ),
    ).toBe(true);
  });

  it("defines a pricing reference index", () => {
    const indexes = SubscriptionPlan.schema.indexes();

    expect(
      indexes.some(
        ([fields]) => fields.pricing_id === 1,
      ),
    ).toBe(true);
  });

  describe("SubscriptionPlan Model - Admin-only Plans", () => {
    it("defaults is_admin_only to false", () => {
      const plan = validSubscriptionPlan();

      expect(plan.is_admin_only).toBe(false);
    });

    it("accepts an admin-only plan without pricing", async () => {
      const plan = validSubscriptionPlan({
        is_admin_only: true,
        pricing_id: null,
      });

      await expect(plan.validate()).resolves.toBeUndefined();
    });

    it("defaults pricing_id to null for admin-only plans", async () => {
      const plan = validSubscriptionPlan({
        is_admin_only: true,
        pricing_id: undefined,
      });

      await plan.validate();

      expect(plan.pricing_id).toBeNull();
    });

    it("rejects pricing_id on admin-only plans", async () => {
      const plan = validSubscriptionPlan({
        is_admin_only: true,
        pricing_id: objectId(),
      });

      await expectInvalid(plan, "pricing_id");
    });

    it("requires pricing_id for commercial plans", async () => {
      const plan = validSubscriptionPlan({
        is_admin_only: false,
        pricing_id: null,
      });

      await expectInvalid(plan, "pricing_id");
    });

    it("accepts a commercial plan with pricing_id", async () => {
      const plan = validSubscriptionPlan({
        is_admin_only: false,
        pricing_id: objectId(),
      });

      await expect(plan.validate()).resolves.toBeUndefined();
    });

it("rejects unsupported is_admin_only values", async () => {
  const plan = validSubscriptionPlan({
    is_admin_only: "maybe",
  });

  await expectInvalid(plan, "is_admin_only");
});

    it("marks is_admin_only as immutable", () => {
      expect(
        SubscriptionPlan.schema.path("is_admin_only").options.immutable,
      ).toBe(true);
    });
  });
});
