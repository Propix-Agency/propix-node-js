// 1. financial.constants.js
// يجمع القيم الثابتة المشتركة بين النماذج، حتى لا نكرر أسماء الحالات والأنواع في ملفات متعددة.
// ملاحظة: 1000 نقطة أساس (Basis Points) تعني 10%، و500 وحدة صغرى من الدولار تعني 5.00 USD.

export const CURRENCIES = ["USD", "LBP"];

export const PRICING_TYPES = {
  FIXED: "fixed",
  PERCENTAGE: "percentage",
};

export const PRICING_INTERVALS = {
  ONE_TIME: "one_time",
  DAILY: "daily",
  MONTHLY: "monthly",
  YEARLY: "yearly",
};

export const PRICING_TARGETS = {
  PROPERTY_LISTING: "property_listing",
  SEARCH_SUBSCRIPTION: "search_subscription",
  SUBSCRIPTION_PLAN: "subscription_plan",
  SERVICE: "service",
  OTHER: "other",
};

export const COUPON_TYPES = {
  PERCENTAGE: "percentage",
  FIXED: "fixed",
};

export const TAX_TYPES = {
  VAT: "vat",
  SALES_TAX: "sales_tax",
  WITHHOLDING_TAX: "withholding_tax",
  EXCISE_TAX: "excise_tax",
  CUSTOMS_DUTY: "customs_duty",
  OTHER: "other",
};

export const TAX_RATE_TYPES = {
  PERCENTAGE: "percentage",
  FIXED: "fixed",
};

export const TAX_FIXED_AMOUNT_BASES = {
  PER_UNIT: "per_unit",
  PER_LINE: "per_line",
  PER_INVOICE: "per_invoice",
};

export const TAX_TARGETS = {
  PROPERTY_LISTING: "property_listing",
  SEARCH_SUBSCRIPTION: "search_subscription",
  SUBSCRIPTION_PLAN: "subscription_plan",
  SERVICE: "service",
  OTHER: "other",
};

export const INVOICE_STATUSES = {
  DRAFT: "draft",
  OPEN: "open",
  PARTIALLY_PAID: "partially_paid",
  PAID: "paid",
  OVERDUE: "overdue",
  EXPIRED: "expired",
  VOID: "void",
  REFUNDED: "refunded",
};

export const PAYMENT_STATUSES = {
  PENDING: "pending",
  PROCESSING: "processing",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
  PARTIALLY_REFUNDED: "partially_refunded",
};

export const PAYMENT_METHODS = {
  WALLET: "wallet",
  CASH: "cash",
  BANK_TRANSFER: "bank_transfer",
  CARD: "card",
  OTHER: "other",
};

export const WALLET_STATUSES = {
  ACTIVE: "active",
  FROZEN: "frozen",
  CLOSED: "closed",
};

export const TRANSACTION_TYPES = {
  CREDIT: "credit",
  DEBIT: "debit",
  REVERSAL: "reversal",
};

export const TRANSACTION_STATUSES = {
  PENDING: "pending",
  COMPLETED: "completed",
  FAILED: "failed",
  REVERSED: "reversed",
};

export const TRANSACTION_SOURCES = {
  PAYMENT: "payment",
  TRANSFER: "transfer",
  REFUND: "refund",
  PURCHASE: "purchase",
  ADMIN_ADJUSTMENT: "admin_adjustment",
  REWARD: "reward",
  WALLET_TOP_UP: "wallet_top_up",
  OTHER: "other",
};

export const REFUND_INITIATION_TYPES = {
  USER_REQUEST: "user_request",
  ADMIN_INITIATED: "admin_initiated",
};

export const REFUND_STATUSES = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
  COMPLETED: "completed",
};

export const REFUND_DECISIONS = {
  APPROVED: "approved",
  REJECTED: "rejected",
};

export const REFUND_EXECUTION_STATUSES = {
  NOT_STARTED: "not_started",
  PENDING: "pending",
  PROCESSING: "processing",
  FAILED: "failed",
  COMPLETED: "completed",
};

export const TRANSFER_STATUSES = {
  PENDING: "pending",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled",
};

export const POINTS_TRANSACTION_TYPES = {
  EARN: "earn",
  SPEND: "spend",
  EXPIRE: "expire",
  REVERSAL: "reversal",
  ADJUSTMENT: "adjustment",
};

export const POINTS_STATUSES = {
  ACTIVE: "active",
  FROZEN: "frozen",
};

export const FINANCIAL_DEFAULTS = {
  LISTING_FEE_RATE_BPS: 1000,
  PROPERTY_LISTING_DURATION_DAYS: 90,
  SEARCH_FREE_TRIAL_DAYS: 365,
  SEARCH_YEARLY_PRICE_MINOR: 500,
  DEFAULT_CURRENCY: "USD",
};

export const WALLET_TOP_UP_STATUSES = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
};
