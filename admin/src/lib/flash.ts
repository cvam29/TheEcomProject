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
