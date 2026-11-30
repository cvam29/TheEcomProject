import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "./session.ts";

test("safeNext_rejects_absolute_and_protocol_relative_urls", () => {
  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "", null, "checkout"])
    assert.equal(safeNext(next), "/account", String(next));
  assert.equal(safeNext("/checkout"), "/checkout");
  assert.equal(safeNext("/account/orders/1042?placed=1"), "/account/orders/1042?placed=1");
});
