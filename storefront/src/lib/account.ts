import "server-only";
import { api, ApiError, failureView, type FailureView } from "./api.ts";
import { mergeGuestCart } from "./cart.ts";
import type { components } from "./schema";
import { setSession, toSession } from "./session.ts";

/**
 * Signs in (spec §7.4): logs in, sets sf_session, merges the guest cart into the customer's cart and drops sf_cart.
 * Null when signed in, else the sentence to show. A staff account (the API answers 403 on /store/me/cart) is not
 * signed in: staff can't shop. A failed merge never blocks sign-in. Server Actions only.
 */
export async function signIn(email: string, password: string): Promise<string | null> {
  try {
    const res = await api().POST("/auth/login", { body: { email, password } });
    if (res.response.status === 401) {
      const detail = (res.error as { detail?: string } | undefined)?.detail;
      return detail === "LockedOut" ? "Too many tries. Wait a few minutes, then try again" : "That email and password don't match";
    }
    if (!res.response.ok) return failureView(new ApiError(res.response.status, res.error)).message;
    const session = toSession(res.data as { accessToken: string; refreshToken: string; expiresIn: number });
    const cart = await api(undefined, session.accessToken).GET("/store/me/cart");
    if (cart.response.status === 403) return "This account can't shop here";
    await setSession(session);
    await mergeGuestCart(session.accessToken);
    return null;
  } catch (e) {
    return failureView(e).message; // the API can't be reached
  }
}

/** The signed-in customer's email, or null when the API doesn't take the session (401). Throws on other failures. */
export async function getEmail(): Promise<string | null> {
  const res = await api().GET("/auth/manage/info");
  if (res.response.status === 401) return null;
  if (!res.response.ok) throw new ApiError(res.response.status, res.error);
  return res.data!.email;
}

export type Address = components["schemas"]["AddressItem"];
export type AddressInput = Omit<Address, "id" | "isDefault">;

/** The customer's saved addresses, default first. Throws on failure. */
export async function getAddresses(): Promise<Address[]> {
  const res = await api().GET("/store/me/addresses");
  if (!res.response.ok) throw new ApiError(res.response.status, res.error);
  return res.data!;
}

// The {id} routes' path param isn't declared in the OpenAPI document, so they go through openapi-fetch untyped.
type Sent = { error?: unknown; response: Response };
type Untyped = Record<"POST" | "PUT" | "DELETE", (path: never, init?: never) => Promise<Sent>>;
const raw = () => api() as unknown as Untyped;
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

async function send(call: () => Promise<Sent>): Promise<FailureView | null> {
  try {
    const res = await call();
    return res.response.ok ? null : failureView(new ApiError(res.response.status, res.error));
  } catch (e) {
    return failureView(e);
  }
}

/** Adds an address (id null) or changes one: null when saved, else what failed (a 400's `fields` go next to the inputs). */
export const saveAddress = (id: string | null, body: AddressInput) =>
  id === null
    ? send(() => raw().POST("/store/me/addresses" as never, { body } as never))
    : isId(id)
      ? send(() => raw().PUT(`/store/me/addresses/${id}` as never, { body } as never))
      : Promise.resolve(failureView({ status: 404 }));

/** Deletes an address (the API promotes another to default). */
export const deleteAddress = (id: string) => (isId(id) ? send(() => raw().DELETE(`/store/me/addresses/${id}` as never)) : Promise.resolve(failureView({ status: 404 })));

/** Makes an address the default. */
export const makeDefaultAddress = (id: string) =>
  isId(id) ? send(() => raw().POST(`/store/me/addresses/${id}/default` as never)) : Promise.resolve(failureView({ status: 404 }));

/** An address as lines to show: name, street, city with PIN code and state, phone (as the mock-up's address cards). */
export const addressLines = (a: AddressInput, states: { code: string; name: string }[]) => [
  a.fullName,
  a.line2 ? `${a.line1}, ${a.line2}` : a.line1,
  `${a.city} ${a.pincode}, ${states.find((s) => s.code === a.stateCode)?.name ?? a.stateCode}`,
  a.phone,
];

// The pages the API's emails link to (SF5). None needs a session.

const isGuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/**
 * Confirms an address from the Welcome (or "Confirm your email") link: true when confirmed, false when the API refuses
 * the link (old, used or cut short). Throws when the API can't be reached. A userId that isn't a GUID is refused here:
 * the API answers it with a 500.
 */
export async function confirmEmail(userId: string, code: string, changedEmail?: string): Promise<boolean> {
  if (!isGuid(userId) || !code) return false;
  const res = await api().GET("/auth/confirmEmail", { params: { query: { userId, code, changedEmail } }, parseAs: "text" });
  if (res.response.ok) return true;
  if (res.response.status === 401 || res.response.status === 400) return false;
  throw new ApiError(res.response.status, res.error);
}

/**
 * Asks the API to email a reset link (forgotPassword) or a new confirm link (resendConfirmationEmail). It answers 200
 * whether or not the address has an account, so the page never says which. Null when asked, else the sentence to show.
 */
export async function askForEmail(route: "/auth/forgotPassword" | "/auth/resendConfirmationEmail", email: string): Promise<string | null> {
  try {
    const res = await api().POST(route, { body: { email } });
    return res.response.ok ? null : failureView(new ApiError(res.response.status, res.error)).message;
  } catch (e) {
    return failureView(e).message;
  }
}

/**
 * Sets a new password from a reset link. Null when set; "expired" when the API refuses the code (old, used, or the
 * email isn't an account: the API doesn't say which); `password` when it breaks Identity's rules; else the sentence.
 */
export async function resetPassword(email: string, resetCode: string, newPassword: string): Promise<null | "expired" | { password: string } | string> {
  try {
    const res = await api().POST("/auth/resetPassword", { body: { email, resetCode, newPassword } });
    if (res.response.ok) return null;
    const failure = new ApiError(res.response.status, res.error);
    const errors = Object.entries(failure.problem.errors ?? {});
    const pw = errors.filter(([k]) => k.startsWith("Password")).flatMap(([, v]) => v);
    if (pw.length) return { password: pw.map((m) => m.replace(/\.$/, "")).join(". ") };
    if (res.response.status === 400) return "expired";
    return failureView(failure).message;
  } catch (e) {
    return failureView(e).message;
  }
}
