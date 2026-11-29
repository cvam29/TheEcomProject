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
};

export type Flash = keyof typeof MESSAGES;

export const withFlash = (path: string, flash: Flash) => `${path}?saved=${flash}`;

/** Only known codes show anything, so the URL can't inject text. */
export const flashMessage = (saved: unknown) =>
  typeof saved === "string" && Object.hasOwn(MESSAGES, saved) ? MESSAGES[saved as Flash] : undefined;

// The no-JavaScript-safe failure notice for plain form posts that redirect (reorder, bulk status): `?failed=<code>`,
// rendered by the page as a danger Notice. Like `saved`, only known codes show text.
const FAILURES = {
  forbidden: "You don't have permission to do that.",
  failed: "That change didn't save. Reload the page and try again.",
};

export const withFailure = (path: string, status: number) => `${path}${path.includes("?") ? "&" : "?"}failed=${status === 403 ? "forbidden" : "failed"}`;

export const failureMessage = (failed: unknown) =>
  typeof failed === "string" && Object.hasOwn(FAILURES, failed) ? FAILURES[failed as keyof typeof FAILURES] : undefined;
