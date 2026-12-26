export const SYSTEM_PERMISSIONS = Object.freeze([
  Object.freeze({
    permission_key: "financial.wallet_top_up.view",
    name: "View Wallet Top-up Requests",
    description: "Allows viewing wallet top-up requests.",
    module: "financial",
  }),

  Object.freeze({
    permission_key: "financial.wallet_top_up.review",
    name: "Review Wallet Top-up Requests",
    description: "Allows approving or rejecting wallet top-up requests.",
    module: "financial",
  }),

  Object.freeze({
    permission_key: "subscription.view",
    name: "View Subscriptions",
    description: "Allows viewing user subscriptions.",
    module: "subscription",
  }),

  Object.freeze({
    permission_key: "subscription.grant",
    name: "Grant Subscriptions",
    description: "Allows granting admin-only subscriptions to users.",
    module: "subscription",
  }),

  Object.freeze({
    permission_key: "subscription.cancel",
    name: "Cancel Subscriptions",
    description: "Allows cancelling user subscriptions.",
    module: "subscription",
  }),
]);
