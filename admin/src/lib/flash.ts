// One-shot success messages: a Server Action redirects to `withFlash("/roles", "role-created")`,
// the list page renders <FlashNotice message={flashMessage(searchParams.saved)} />, which then drops the param.
const MESSAGES = {
  "staff-created": "Staff member created.",
  "staff-saved": "Changes saved.",
  "role-created": "Role created.",
  "role-saved": "Role saved.",
  "role-deleted": "Role deleted.",
  "category-created": "Category created.",
  "category-saved": "Category saved.",
  "category-deleted": "Category deleted.",
  "type-created": "Product type created.",
  "type-saved": "Product type saved.",
  "type-deleted": "Product type deleted.",
  "attribute-created": "Attribute created.",
  "attribute-saved": "Attribute saved.",
  "attribute-deleted": "Attribute deleted.",
  "product-created": "Product created.",
  "product-saved": "Product saved.",
  "product-deleted": "Product deleted.",
  "products-updated": "Products updated.",
  "collection-created": "Collection created.",
  "collection-saved": "Collection saved.",
  "collection-deleted": "Collection deleted.",
  "discount-created": "Discount created.",
  "discount-saved": "Discount saved.",
  "discount-deleted": "Discount deleted.",
  "status-changed": "Status changed.",
  "order-cancelled": "Order cancelled.",
  "payment-recorded": "Payment recorded.",
  "refund-recorded": "Refund recorded.",
  "note-added": "Note added.",
  "address-saved": "Delivery address saved.", // the order page shows the address event's text instead (it carries the tax note)
  "customer-blocked": "Customer blocked.",
  "customer-unblocked": "Customer unblocked.",
  "template-saved": "Email template saved.",
  "review-hidden": "Review hidden. It no longer shows on the product page.",
  "review-shown": "Review shown on the product page again.",
};

export type Flash = keyof typeof MESSAGES;

export const withFlash = (path: string, flash: Flash) => `${path}${path.includes("?") ? "&" : "?"}saved=${flash}`;

/** Only known codes show anything, so the URL can't inject text. */
export const flashMessage = (saved: unknown) =>
  typeof saved === "string" && Object.hasOwn(MESSAGES, saved) ? MESSAGES[saved as Flash] : undefined;

// The no-JavaScript-safe failure notice for plain form posts that redirect (reorder, bulk status): `?failed=<code>`,
// rendered by the page as a danger Notice. Like `saved`, only known codes show text.
const FAILURES = {
  forbidden: "You don't have permission to do that.",
  failed: "That change didn't save. Reload the page and try again.",
  "none-selected": "Tick at least one product first.",
};

/** `why` is the API response status (403 reads as a permission problem) or a failure code. */
export const withFailure = (path: string, why: number | keyof typeof FAILURES) =>
  `${path}${path.includes("?") ? "&" : "?"}failed=${why === 403 ? "forbidden" : typeof why === "number" ? "failed" : why}`;

export const failureMessage = (failed: unknown) =>
  typeof failed === "string" && Object.hasOwn(FAILURES, failed) ? FAILURES[failed as keyof typeof FAILURES] : undefined;
