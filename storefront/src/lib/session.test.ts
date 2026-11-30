import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "./session.ts";

test("safeNext_rejects_absolute_and_protocol_relative_urls", () => {
  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "", null, "checkout"])
    assert.equal(safeNext(next), "/account", String(next));
  assert.equal(safeNext("/checkout"), "/checkout");
  assert.equal(safeNext("/account/orders/1042?placed=1"), "/account/orders/1042?placed=1");
});

test("refreshSession_ignores_a_trailing_slash_on_API_URL", async () => {
  const { refreshSession } = await import("./session.ts");
  const real = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => (urls.push(url), new Response("{}", { status: 401 }))) as typeof fetch;
  process.env.API_URL = "http://api.test:8080//";
  try {
    assert.equal(await refreshSession("r", null), null);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(urls, ["http://api.test:8080/auth/refresh"]);
});
