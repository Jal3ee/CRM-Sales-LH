import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizePhone,
  validPhone,
  formatIndonesianPhone,
  isoWeek,
  sourceDirection,
  evaluateSqlQualification,
  potentialMandatoryChecklist,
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
test("SQL Submitted, SQL Accepted, SQL Rejected, and Punishment Tracker map spreadsheet rules to CRM", () => {
  const rejected = evaluateSqlQualification({
    status: "Initial Meeting",
    outcome: "open",
    owner_id: "u1",
    data: { funnel: "Prospect", handoverStatus: "Belum" },
  });
  assert.equal(rejected.category, "SQL Rejected");
  assert.equal(rejected.submitted, false);
  assert.equal(rejected.accepted, false);

  const submittedWithPunishment = evaluateSqlQualification({
    status: "Proposal Sent",
    outcome: "open",
    owner_id: "u1",
    data: { funnel: "Decision", handoverStatus: "Belum" },
  });
  assert.equal(submittedWithPunishment.category, "SQL Submitted");
  assert.equal(submittedWithPunishment.submitted, true);
  assert.equal(submittedWithPunishment.accepted, false);
  assert.equal(submittedWithPunishment.punishmentTracker, true);

  const acceptedIdeal = evaluateSqlQualification({
    status: "Negotiation",
    outcome: "open",
    owner_id: "u1",
    amount: "25000000.00",
    due_on: "2026-12-10",
    data: {
      funnel: "Decision",
      handoverStatus: "Partial",
      products: ["CorporaTree"],
      contact: "Budi",
      phone: "+6281234567890",
      authority: "Director",
      needs: "CSR Planting",
      timeline: "Q4 2026",
      nextAction: "Follow up proposal",
      sqlManagerConfirmedAt: "2026-11-30T10:00:00Z",
      sqlLeadConfirmedAt: "2026-11-30T10:05:00Z",
    },
    health: { rotten: false, stagnant: false },
  });
  assert.equal(acceptedIdeal.category, "SQL Accepted");
  assert.equal(acceptedIdeal.submitted, true);
  assert.equal(acceptedIdeal.accepted, true);
  assert.equal(acceptedIdeal.punishmentTracker, false);
  assert.equal(acceptedIdeal.managerConfirmed, true);
  assert.equal(acceptedIdeal.leadConfirmed, true);

  const partialCheck = potentialMandatoryChecklist({
    amount: null,
    due_on: null,
    data: { contact: "Aty", phone: "+6287821244600" },
  });
  assert.equal(partialCheck.completed, 2);
  assert.equal(partialCheck.total, 9);

  const fullCheck = potentialMandatoryChecklist({
    amount: "10000000.00",
    due_on: "2026-12-10",
    data: {
      products: ["CorporaTree"],
      contact: "Aty",
      phone: "+6287821244600",
      authority: "Director",
      needs: "CSR",
      timeline: "Q4",
      nextAction: "Follow up",
    },
  });
  assert.equal(fullCheck.completed, 9);
  assert.equal(fullCheck.pct, 100);
});
