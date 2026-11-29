import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ROLES,
  canAdmin,
  canFinance,
  canAccessModule,
} from "../src/shared/permissions";
import {
  hashPassword,
  verifyPassword,
  toMinor,
  fromMinor,
  encrypt,
  decrypt,
  safeAuditData,
} from "../src/server/security";
test("exact module permissions for all seven requested roles", () => {
  assert.deepEqual(ROLES, [
    "QL",
    "CL",
    "BD",
    "Lead",
    "Admin",
    "Analyst",
    "Manager",
  ]);
  for (const role of ROLES) {
    assert.equal(canAdmin(role), ["Lead", "Analyst", "Manager"].includes(role));
    assert.equal(
      canFinance(role),
      ["Lead", "Admin", "Analyst", "Manager"].includes(role),
    );
    assert.equal(canAccessModule(role, "receivables"), canFinance(role));
    assert.equal(canAccessModule(role, "deal-admin"), canFinance(role));
    assert.equal(canAccessModule(role, "potential"), true);
  }
});
test("salted password hashing and constant-time comparison reject wrong passwords", async () => {
  const a = await hashPassword("Test fixture password 2026!"),
    b = await hashPassword("Test fixture password 2026!");
  assert.notEqual(a, b);
  assert.equal(await verifyPassword("Test fixture password 2026!", a), true);
  assert.equal(await verifyPassword("wrong", a), false);
});
test("decimal money stays exact and rejects unsafe amounts", () => {
  assert.equal(
    fromMinor(toMinor("9007199254740993.01") + toMinor("0.09")),
    "9007199254740993.10",
  );
  for (const value of ["-1", "1e6", "NaN", "1.001", "10000000000000000"])
    assert.throws(() => toMinor(value));
});
test("integration credentials use authenticated encryption", () => {
  const value = encrypt("test-token-only");
  assert.notEqual(value, "test-token-only");
  assert.equal(decrypt(value), "test-token-only");
  assert.throws(() =>
    decrypt(value.replace(/^./, value[0] === "a" ? "b" : "a")),
  );
});
test("audit masks secrets and contact contents", () => {
  assert.deepEqual(
    safeAuditData({
      password: "a",
      email: "b",
      notes: "c",
      amount: "10.00",
      stage: "Warm",
    }),
    {
      password: "[disamarkan]",
      email: "[disamarkan]",
      notes: "[disamarkan]",
      amount: "10.00",
      stage: "Warm",
    },
  );
});
