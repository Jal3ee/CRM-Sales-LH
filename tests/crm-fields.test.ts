import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizePhone,
  validPhone,
  formatIndonesianPhone,
  isoWeek,
  sourceDirection,
} from "../src/shared/crm-fields";
test("phone normalization preserves international format and rejects malformed numbers", () => {
  for (const value of [
    "0812 3456-7890",
    "6281234567890",
    "+62 (812) 3456 7890",
    "81234567890",
  ])
    assert.equal(normalizePhone(value), "+6281234567890");
  assert.equal(formatIndonesianPhone("+6281234567890"), "812-3456-7890");
  assert.equal(formatIndonesianPhone("081234567890"), "812-3456-7890");
  assert.ok(validPhone(normalizePhone("+1 202 555 0123")));
  assert.equal(validPhone("081234567890"), false);
  assert.equal(validPhone("+62123abc"), false);
});
test("ISO entry weeks handle week-year boundaries and source mapping is explicit", () => {
  assert.equal(isoWeek("2021-01-01"), "2020-W53");
  assert.equal(isoWeek("2021-01-04"), "2021-W01");
  assert.equal(isoWeek("2026-10-01"), "2026-W40");
  assert.equal(
    sourceDirection("Outbound", ["Outbound|Outbound", "Meta Ads|Inbound"]),
    "Outbound",
  );
  assert.equal(sourceDirection("Unknown", []), undefined);
});
