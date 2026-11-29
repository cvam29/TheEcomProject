import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, failureView } from "./api.ts";

test("failure_view_maps_network_5xx_and_429", () => {
  // fetch() throws a TypeError when the API can't be reached at all.
  assert.equal(failureView(new TypeError("fetch failed")).kind, "unreachable");
  assert.equal(failureView({ status: 503 }).kind, "unreachable");
  assert.equal(failureView(new ApiError(503, null)).kind, "unreachable");
  assert.equal(failureView(new ApiError(429, { status: 429, title: "Too many requests" })).kind, "rate-limited");
  assert.equal(failureView({ status: 404 }).kind, "not-found");

  const invalid = failureView({ status: 400, errors: { pincode: ["Enter a 6-digit PIN code"] } });
  assert.equal(invalid.kind, "invalid");
  assert.equal(invalid.fields.pincode, "Enter a 6-digit PIN code");
  assert.ok(invalid.message);
});
