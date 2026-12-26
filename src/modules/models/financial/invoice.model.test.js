import { describe, expect, it } from "vitest";

import mongoose from "mongoose";

import { INVOICE_STATUSES, PRICING_TARGETS } from "./financial.constants.js";

import Invoice from "./invoice.model.js";

const createMoney = (amount, currency = "USD") => ({
  amount,
  currency,
});

const createValidInvoice = (overrides = {}) => {
  const currency = overrides.currency ?? "USD";

  return new Invoice({
    invoiceNumber: "INV-2026-001",
    user: new mongoose.Types.ObjectId(),

    items: [
      {
        description: "Property listing fee",
        quantity: 1,
        unitPrice: createMoney(10000, currency),
        total: createMoney(10000, currency),
        target: PRICING_TARGETS.PROPERTY_LISTING,
      },
    ],

    currency,

    subtotal: createMoney(10000, currency),
    discount: createMoney(0, currency),
    tax: createMoney(0, currency),
    total: createMoney(10000, currency),
    amountPaid: createMoney(0, currency),
    amountDue: createMoney(10000, currency),

    ...overrides,
  });
};

const expectInvalid = async (document, path) => {
  const error = await document.validate().then(
    () => null,
    (validationError) => validationError,
  );

  expect(error).toBeInstanceOf(mongoose.Error.ValidationError);

  if (path) {
    expect(error.errors[path]).toBeDefined();
  }

  return error;
};

const createSubscriptionSnapshot = (overrides = {}) => ({
  plan_snapshot: {
    plan_id: new mongoose.Types.ObjectId(),
    category_id: new mongoose.Types.ObjectId(),

    name: {
      en: "Professional",
      ar: "احترافي",
    },

    description: {
      en: "Professional subscription plan",
      ar: "خطة اشتراك احترافية",
    },

    slug: "professional",
    is_admin_only: false,

    pricing_snapshot: {
      pricing_id: new mongoose.Types.ObjectId(),
      code: "professional-yearly",
      name: "Professional Yearly",
      target: PRICING_TARGETS.SUBSCRIPTION_PLAN,
      type: "fixed",
      amount: 12000,
      currency: "USD",
      interval: "yearly",
      duration_days: 365,
      free_trial_days: 0,
    },
  },

  entitlements_snapshot: [],

  ...overrides,
});

const createSubscriptionInvoiceItem = (overrides = {}) => ({
  description: "Professional subscription",
  quantity: 1,
  unitPrice: createMoney(12000),
  total: createMoney(12000),
  target: PRICING_TARGETS.SUBSCRIPTION_PLAN,

  subscriptionSnapshot: createSubscriptionSnapshot(),

  ...overrides,
});

const createValidSubscriptionEntitlement = (overrides = {}) => ({
  entitlement_id: new mongoose.Types.ObjectId(),
  key: "property_limit",

  name: {
    en: "Property Limit",
    ar: "حد العقارات",
  },

  description: {
    en: "Maximum number of properties",
    ar: "الحد الأقصى للعقارات",
  },

  value_type: "number",
  aggregation_policy: "highest",
  unit: "property",
  value: 50,

  ...overrides,
});

describe("Invoice model", () => {
  it("accepts a valid invoice", async () => {
    const invoice = createValidInvoice();

    await expect(invoice.validate()).resolves.toBeUndefined();
  });

  it("requires an invoice number", async () => {
    const invoice = createValidInvoice({
      invoiceNumber: undefined,
    });

    await expectInvalid(invoice, "invoiceNumber");
  });

  it("requires a user", async () => {
    const invoice = createValidInvoice({
      user: undefined,
    });

    await expectInvalid(invoice, "user");
  });

  it("requires at least one invoice item", async () => {
    const invoice = createValidInvoice({
      items: [],
    });

    await expectInvalid(invoice, "items");
  });

  it("requires the invoice currency", async () => {
    const invoice = createValidInvoice({
      currency: undefined,
    });

    await expectInvalid(invoice, "currency");
  });

  it("rejects an invalid currency format", async () => {
    const invoice = createValidInvoice({
      currency: "US",
    });

    await expectInvalid(invoice, "currency");
  });

  it("normalizes invoice number and currency", async () => {
    const invoice = createValidInvoice({
      invoiceNumber: " inv-2026-002 ",
      currency: "usd",
    });

    await invoice.validate();

    expect(invoice.invoiceNumber).toBe("INV-2026-002");
    expect(invoice.currency).toBe("USD");
  });

  it("rejects monetary values with a different currency", async () => {
    const invoice = createValidInvoice({
      subtotal: createMoney(10000, "LBP"),
    });

    await expectInvalid(invoice, "subtotal");
  });

  it("rejects invoice items with a different currency", async () => {
    const invoice = createValidInvoice({
      items: [
        {
          description: "Property listing fee",
          quantity: 1,
          unitPrice: createMoney(10000, "USD"),
          total: createMoney(10000, "LBP"),
        },
      ],
    });

    await expectInvalid(invoice, "items");
  });

  it("rejects a paid amount greater than the invoice total", async () => {
    const invoice = createValidInvoice({
      amountPaid: createMoney(12000),
      amountDue: createMoney(0),
    });

    await expectInvalid(invoice, "amountPaid");
  });

  it("requires paid and due amounts to equal the invoice total", async () => {
    const invoice = createValidInvoice({
      amountPaid: createMoney(3000),
      amountDue: createMoney(6000),
    });

    await expectInvalid(invoice, "amountDue");
  });

  it("accepts an invoice paid in multiple installments", async () => {
    const invoice = createValidInvoice({
      amountPaid: createMoney(4000),
      amountDue: createMoney(6000),
    });

    await expect(invoice.validate()).resolves.toBeUndefined();
  });

  it("rejects a due date earlier than the issue date", async () => {
    const invoice = createValidInvoice({
      issuedAt: new Date("2026-05-10"),
      dueDate: new Date("2026-05-01"),
    });

    await expectInvalid(invoice, "dueDate");
  });

  it("accepts a due date equal to the issue date", async () => {
    const date = new Date("2026-05-10");

    const invoice = createValidInvoice({
      issuedAt: date,
      dueDate: date,
    });

    await expect(invoice.validate()).resolves.toBeUndefined();
  });

  it("rejects a fractional quantity", async () => {
    const invoice = createValidInvoice({
      items: [
        {
          description: "Property listing fee",
          quantity: 1.5,
          unitPrice: createMoney(10000),
          total: createMoney(10000),
        },
      ],
    });

    await expectInvalid(invoice, "items.0.quantity");
  });

  it("rejects a zero quantity", async () => {
    const invoice = createValidInvoice({
      items: [
        {
          description: "Property listing fee",
          quantity: 0,
          unitPrice: createMoney(10000),
          total: createMoney(10000),
        },
      ],
    });

    await expectInvalid(invoice, "items.0.quantity");
  });

  it("rejects an invalid invoice item target", async () => {
    const invoice = createValidInvoice({
      items: [
        {
          description: "Property listing fee",
          quantity: 1,
          unitPrice: createMoney(10000),
          total: createMoney(10000),
          target: "invalid-target",
        },
      ],
    });

    await expectInvalid(invoice, "items.0.target");
  });

  it("accepts a valid coupon snapshot", async () => {
    const invoice = createValidInvoice({
      coupon: new mongoose.Types.ObjectId(),
      couponSnapshot: {
        code: "PROP10",
        type: "percentage",
        discountRateBps: 1000,
      },
    });

    await expect(invoice.validate()).resolves.toBeUndefined();
  });

  it("rejects an invalid coupon snapshot type", async () => {
    const invoice = createValidInvoice({
      couponSnapshot: {
        code: "PROP10",
        type: "invalid",
      },
    });

    await expectInvalid(invoice, "couponSnapshot.type");
  });

  it("accepts a valid tax snapshot", async () => {
    const invoice = createValidInvoice({
      tax: createMoney(900),
      total: createMoney(10900),
      amountDue: createMoney(10900),

      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          nameAr: "ضريبة القيمة المضافة",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000,
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          jurisdiction: {
            countryCode: "LB",
          },
          priority: 0,
        },
      ],
    });

    await expect(invoice.validate()).resolves.toBeUndefined();
  });

  it("rejects a percentage tax snapshot without rateBps", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.rateBps");
  });

  it("rejects a fixed tax snapshot without fixedAmount", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "fixed_service_tax",
          name: "Fixed Service Tax",
          taxType: "other",
          rateType: "fixed",
          fixedAmountBasis: "per_invoice",
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(500),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.fixedAmount");
  });

  it("rejects a fixed tax snapshot with a mismatched currency", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "fixed_service_tax",
          name: "Fixed Service Tax",
          taxType: "other",
          rateType: "fixed",
          fixedAmount: createMoney(500, "LBP"),
          fixedAmountBasis: "per_invoice",
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000, "USD"),
          taxAmount: createMoney(500, "USD"),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.fixedAmount");
  });

  it("rejects a tax snapshot with mismatched taxable and tax currencies", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000,
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000, "USD"),
          taxAmount: createMoney(900, "LBP"),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.taxAmount");
  });

  it("rejects a fixed tax snapshot without fixedAmountBasis", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "fixed_service_tax",
          name: "Fixed Service Tax",
          taxType: "other",
          rateType: "fixed",
          fixedAmount: createMoney(500),
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(500),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.fixedAmountBasis");
  });

  it("rejects a fixed tax snapshot containing rateBps", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "fixed_service_tax",
          name: "Fixed Service Tax",
          taxType: "other",
          rateType: "fixed",
          rateBps: 1000,
          fixedAmount: createMoney(500),
          fixedAmountBasis: "per_invoice",
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(500),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.rateBps");
  });

  it("rejects a percentage tax snapshot containing fixedAmount", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000,
          fixedAmount: createMoney(500),
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.fixedAmount");
  });

  it("rejects a percentage tax snapshot containing fixedAmountBasis", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000,
          fixedAmountBasis: "per_invoice",
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.fixedAmountBasis");
  });

  it("rejects a tax snapshot with a negative priority", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000,
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: -1,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.priority");
  });

  it("rejects a tax snapshot with a non-integer priority", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000,
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: 1.5,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.priority");
  });

  it("rejects a tax snapshot with an unsafe integer priority", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000,
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: Number.MAX_SAFE_INTEGER + 1,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.priority");
  });

  it("rejects a percentage tax snapshot with a non-integer rateBps", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: 1000.5,
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.rateBps");
  });

  it("rejects a percentage tax snapshot with an unsafe integer rateBps", async () => {
    const invoice = createValidInvoice({
      taxSnapshot: [
        {
          tax_id: new mongoose.Types.ObjectId(),
          code: "lebanon_vat",
          name: "Lebanon VAT",
          taxType: "vat",
          rateType: "percentage",
          rateBps: Number.MAX_SAFE_INTEGER + 1,
          applicableTarget: "property_listing",
          taxableAmount: createMoney(9000),
          taxAmount: createMoney(900),
          priority: 0,
        },
      ],
    });

    await expectInvalid(invoice, "taxSnapshot.0.rateBps");
  });

it("rejects a tax snapshot with a currency different from the invoice currency", async () => {
  const invoice = createValidInvoice({
    taxSnapshot: [
      {
        tax_id: new mongoose.Types.ObjectId(),
        code: "lebanon_vat",
        name: "Lebanon VAT",
        taxType: "vat",
        rateType: "percentage",
        rateBps: 1000,
        applicableTarget: "property_listing",
        taxableAmount: createMoney(9000, "LBP"),
        taxAmount: createMoney(900, "LBP"),
        priority: 0,
      },
    ],
  });

  await expectInvalid(invoice, "taxSnapshot.0.taxableAmount");
});

it("rejects a fixed tax amount with a currency different from the invoice currency", async () => {
  const invoice = createValidInvoice({
    taxSnapshot: [
      {
        tax_id: new mongoose.Types.ObjectId(),
        code: "fixed_service_tax",
        name: "Fixed Service Tax",
        taxType: "other",
        rateType: "fixed",
        fixedAmount: createMoney(500, "LBP"),
        fixedAmountBasis: "per_invoice",
        applicableTarget: "property_listing",
        taxableAmount: createMoney(9000, "USD"),
        taxAmount: createMoney(500, "USD"),
        priority: 0,
      },
    ],
  });

  await expectInvalid(invoice, "taxSnapshot.0.fixedAmount");
});

it("rejects an invoice when tax does not equal the tax snapshot total", async () => {
  const invoice = createValidInvoice({
    tax: createMoney(1000),
    total: createMoney(11000),
    amountDue: createMoney(11000),

    taxSnapshot: [
      {
        tax_id: new mongoose.Types.ObjectId(),
        code: "lebanon_vat",
        name: "Lebanon VAT",
        taxType: "vat",
        rateType: "percentage",
        rateBps: 1000,
        applicableTarget: "property_listing",
        taxableAmount: createMoney(9000),
        taxAmount: createMoney(900),
        priority: 0,
      },
    ],
  });

  await expectInvalid(invoice, "tax");
});

it("rejects a non-zero invoice tax without tax snapshots", async () => {
  const invoice = createValidInvoice({
    tax: createMoney(900),
    total: createMoney(10900),
    amountDue: createMoney(10900),
    taxSnapshot: [],
  });

  await expectInvalid(invoice, "tax");
});

it("accepts an invoice without tax snapshots when tax is zero", async () => {
  const invoice = createValidInvoice({
    tax: createMoney(0),
    taxSnapshot: [],
  });

  await expect(invoice.validate()).resolves.toBeUndefined();
});

it("accepts multiple tax snapshots whose amounts equal invoice tax", async () => {
  const invoice = createValidInvoice({
    tax: createMoney(900),
    total: createMoney(10900),
    amountDue: createMoney(10900),

    taxSnapshot: [
      {
        tax_id: new mongoose.Types.ObjectId(),
        code: "vat_tax",
        name: "VAT",
        taxType: "vat",
        rateType: "percentage",
        rateBps: 500,
        applicableTarget: "property_listing",
        taxableAmount: createMoney(9000),
        taxAmount: createMoney(450),
        priority: 0,
      },
      {
        tax_id: new mongoose.Types.ObjectId(),
        code: "additional_tax",
        name: "Additional Tax",
        taxType: "other",
        rateType: "percentage",
        rateBps: 500,
        applicableTarget: "property_listing",
        taxableAmount: createMoney(9000),
        taxAmount: createMoney(450),
        priority: 1,
      },
    ],
  });

  await expect(invoice.validate()).resolves.toBeUndefined();
});

  it("defaults the invoice status to draft", () => {
    const invoice = createValidInvoice();

    expect(invoice.status).toBe(INVOICE_STATUSES.DRAFT);
  });

  it("rejects an invalid invoice status", async () => {
    const invoice = createValidInvoice({
      status: "invalid-status",
    });

    await expectInvalid(invoice, "status");
  });

  describe("Subscription Snapshot", () => {
    it("accepts a valid subscription snapshot", async () => {
      const invoice = createValidInvoice({
        items: [createSubscriptionInvoiceItem()],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expect(invoice.validate()).resolves.toBeUndefined();
    });

    it("requires a snapshot for subscription plan items", async () => {
      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: null,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(invoice, "items.0.subscriptionSnapshot");
    });

    it("rejects a subscription snapshot on non-subscription items", async () => {
      const invoice = createValidInvoice({
        items: [
          {
            description: "Property listing fee",
            quantity: 1,
            unitPrice: createMoney(10000),
            total: createMoney(10000),
            target: PRICING_TARGETS.PROPERTY_LISTING,
            subscriptionSnapshot: createSubscriptionSnapshot(),
          },
        ],
      });

      await expectInvalid(invoice, "items.0.subscriptionSnapshot");
    });

    it("rejects admin-only subscription plans", async () => {
      const snapshot = createSubscriptionSnapshot();

      snapshot.plan_snapshot.is_admin_only = true;

      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: snapshot,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(
        invoice,
        "items.0.subscriptionSnapshot.plan_snapshot.is_admin_only",
      );
    });

    it("requires the plan snapshot", async () => {
      const snapshot = createSubscriptionSnapshot({
        plan_snapshot: undefined,
      });

      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: snapshot,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(
        invoice,
        "items.0.subscriptionSnapshot.plan_snapshot",
      );
    });

    it("requires the pricing snapshot", async () => {
      const snapshot = createSubscriptionSnapshot();

      snapshot.plan_snapshot.pricing_snapshot = undefined;

      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: snapshot,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(
        invoice,
        "items.0.subscriptionSnapshot.plan_snapshot.pricing_snapshot",
      );
    });

    it("rejects a pricing snapshot with an invalid target", async () => {
      const snapshot = createSubscriptionSnapshot();

      snapshot.plan_snapshot.pricing_snapshot.target =
        PRICING_TARGETS.PROPERTY_LISTING;

      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: snapshot,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(
        invoice,
        "items.0.subscriptionSnapshot.plan_snapshot.pricing_snapshot.target",
      );
    });

    it("rejects an entitlement value that does not match its type", async () => {
      const snapshot = createSubscriptionSnapshot({
        entitlements_snapshot: [
          createValidSubscriptionEntitlement({
            value_type: "boolean",
            aggregation_policy: "any",
            value: 50,
          }),
        ],
      });

      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: snapshot,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(
        invoice,
        "items.0.subscriptionSnapshot.entitlements_snapshot.0.value",
      );
    });

    it("rejects an aggregation policy incompatible with entitlement type", async () => {
      const snapshot = createSubscriptionSnapshot({
        entitlements_snapshot: [
          createValidSubscriptionEntitlement({
            value_type: "boolean",
            aggregation_policy: "highest",
            value: true,
          }),
        ],
      });

      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: snapshot,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(
        invoice,
        "items.0.subscriptionSnapshot.entitlements_snapshot.0.aggregation_policy",
      );
    });

    it("rejects duplicate entitlement snapshots", async () => {
      const entitlementId = new mongoose.Types.ObjectId();

      const snapshot = createSubscriptionSnapshot({
        entitlements_snapshot: [
          createValidSubscriptionEntitlement({
            entitlement_id: entitlementId,
          }),
          createValidSubscriptionEntitlement({
            entitlement_id: entitlementId,
            key: "another_key",
          }),
        ],
      });

      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            subscriptionSnapshot: snapshot,
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expectInvalid(
        invoice,
        "items.0.subscriptionSnapshot.entitlements_snapshot",
      );
    });

    it("accepts multiple subscription items with independent snapshots", async () => {
      const invoice = createValidInvoice({
        items: [
          createSubscriptionInvoiceItem({
            description: "First subscription",
            unitPrice: createMoney(5000),
            total: createMoney(5000),
          }),

          createSubscriptionInvoiceItem({
            description: "Second subscription",
            unitPrice: createMoney(7000),
            total: createMoney(7000),
          }),
        ],
        subtotal: createMoney(12000),
        total: createMoney(12000),
        amountDue: createMoney(12000),
      });

      await expect(invoice.validate()).resolves.toBeUndefined();

      expect(invoice.items).toHaveLength(2);

      expect(
        invoice.items[0].subscriptionSnapshot.plan_snapshot.plan_id,
      ).not.toEqual(
        invoice.items[1].subscriptionSnapshot.plan_snapshot.plan_id,
      );
    });
  });

  it("creates the expected indexes", () => {
    const indexes = Invoice.schema.indexes();

    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining([
          { invoiceNumber: 1 },
          expect.objectContaining({ unique: true }),
        ]),
        expect.objectContaining([
          {
            user: 1,
            status: 1,
            createdAt: -1,
          },
          expect.any(Object),
        ]),
        expect.objectContaining([
          {
            status: 1,
            dueDate: 1,
          },
          expect.any(Object),
        ]),
        expect.objectContaining([{ coupon: 1 }, expect.any(Object)]),
      ]),
    );
  });
});
