import { test } from "node:test";
import assert from "node:assert/strict";
import { inr, inr2 } from "./money.ts";

test("inr_groups_the_indian_way", () => {
  assert.equal(inr(1234567), "₹12,34,567");
  assert.equal(inr(599), "₹599");
  assert.equal(inr2(1125.5), "₹1,125.50");
});
