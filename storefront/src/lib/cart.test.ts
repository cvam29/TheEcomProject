import { test } from "node:test";
import assert from "node:assert/strict";
import { discountErrorMessage, freeDeliveryProgress, isVariantId, lineErrorMessage } from "./cart.ts";

test("freeDeliveryProgress_zero_threshold_is_null", () => {
  assert.equal(freeDeliveryProgress(599, 0), null);
});

test("freeDeliveryProgress_caps_at_one", () => {
  assert.deepEqual(freeDeliveryProgress(1500, 999), { fraction: 1, remaining: 0 });
  assert.equal(freeDeliveryProgress(599, 999)?.remaining, 400);
  assert.equal(freeDeliveryProgress(599, 999)?.fraction, 599 / 999);
});

test("every_line_and_discount_error_code_has_a_message", () => {
  const sentence = (m: string) => {
    assert.ok(m.trim().length > 0, "empty message");
    assert.ok(!m.endsWith("."), `"${m}" ends with a full stop`);
  };
  const lineFallback = lineErrorMessage("nope");
  const discountFallback = discountErrorMessage("nope");
  sentence(lineFallback);
  sentence(discountFallback);
  for (const code of ["not_found", "inactive", "out_of_stock", "insufficient_stock"]) {
    sentence(lineErrorMessage(code));
    assert.notEqual(lineErrorMessage(code), lineFallback, code);
  }
  for (const code of ["not_found", "inactive", "not_started", "expired", "used_up", "min_subtotal"]) {
    sentence(discountErrorMessage(code));
    assert.notEqual(discountErrorMessage(code), discountFallback, code);
  }
  // A code that happens to be an Object.prototype key is still unknown.
  assert.equal(lineErrorMessage("constructor"), lineFallback);
});

test("isVariantId_takes_only_a_guid_shape", () => {
  assert.ok(isVariantId("0f8fad5b-d9cb-469f-a165-70867728950e"));
  for (const bad of ["", ".", "..", "a/b", "%2e%2e", "../x", "0f8fad5b-d9cb-469f-a165-70867728950e/x"]) assert.ok(!isVariantId(bad), bad);
});
