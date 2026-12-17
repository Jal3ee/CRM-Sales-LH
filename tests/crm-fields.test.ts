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
  getDocumentRequestOptions,
  getDocumentSlaDays,
  workingDaysBetween,
  addWorkingDays,
  evaluateDocumentSla,
  monthNameFromDate,
  evaluateReceivableMetrics,
  buildPotentialNextActionWeeks,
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

test("document request options, working day helpers, and SLA status evaluation", () => {
  const invoiceOpts = getDocumentRequestOptions("Invoice");
  assert.equal(invoiceOpts.length, 3);
  assert.equal(invoiceOpts[0].label, "Request Invoice (Normal)");
  assert.equal(invoiceOpts[0].slaDays, 1);
  assert.equal(getDocumentSlaDays("Revenue", "Upload Donasi (Revenue)"), 5);
  assert.equal(getDocumentSlaDays("RAB", "Generate RAB (Normal)"), 1);
  assert.equal(getDocumentSlaDays("MoU", "Review MoU (Eskalasi Divisi)"), 3);

  // Mon 2026-11-30 + 5 working days = Mon 2026-12-07 (skips Sat/Sun)
  assert.equal(addWorkingDays("2026-11-30", 5), "2026-12-07");
  assert.equal(workingDaysBetween("2026-11-30", "2026-12-07"), 5);
  assert.equal(workingDaysBetween("2026-11-30", "2026-11-30"), 0);

  const hijau = evaluateDocumentSla({
    status: "Completed",
    data: {
      documentType: "Invoice",
      requestType: "Request Invoice (Normal)",
      requestedOn: "2026-11-30",
      sentOn: "2026-12-01",
    },
  });
  assert.equal(hijau.slaStatus, "Hijau");
  assert.equal(hijau.workingDays, 1);
  assert.equal(hijau.slaDays, 1);

  const normal = evaluateDocumentSla(
    {
      status: "Requested",
      data: {
        documentType: "MoU",
        requestType: "Request MoU",
        requestedOn: "2026-11-30",
      },
    },
    "2026-12-02",
  );
  assert.equal(normal.slaStatus, "Normal");
  assert.equal(normal.workingDays, 2);
  assert.equal(normal.slaDays, 2);

  const merah = evaluateDocumentSla(
    {
      status: "In Progress",
      data: {
        documentType: "Invoice",
        requestType: "Request Invoice (Normal)",
        requestedOn: "2026-11-30",
      },
    },
    "2026-12-03",
  );
  assert.equal(merah.slaStatus, "Merah");
  assert.equal(merah.workingDays, 3);
  assert.equal(merah.slaDays, 1);
});

test("receivables metrics compute kurang bayar, aging days, lag status, and payment month", () => {
  assert.equal(monthNameFromDate("2026-11-30"), "November");
  assert.equal(monthNameFromDate("2026-02-13"), "February");

  // Princeton Digital Group-2 style: 139,300,000 - 136,514,000 - 2,786,000 (2% PPh) = 0
  const paidWithTax = evaluateReceivableMetrics(
    {
      status: "Paid",
      amount: "139300000",
      balance: "2786000",
      due_on: "2026-11-30",
      data: { taxAmount: "2786000", paidOn: "2026-12-01" },
    },
    "2026-12-03",
  );
  assert.equal(paidWithTax.paidAmount, 136514000);
  assert.equal(paidWithTax.taxAmount, 2786000);
  assert.equal(paidWithTax.kurangBayar, 0);
  assert.equal(paidWithTax.agingDays, 0);
  assert.equal(paidWithTax.lagStatus, "Telat");
  assert.equal(paidWithTax.paymentMonth, "November");
  assert.equal(paidWithTax.agingActionQuality, "Done, solved");

  // Open overdue receivable
  const overdue = evaluateReceivableMetrics(
    {
      status: "Issued",
      amount: "50000000",
      balance: "50000000",
      due_on: "2026-11-28",
      data: { taxAmount: "1000000" },
    },
    "2026-12-03",
  );
  assert.equal(overdue.kurangBayar, 49000000);
  assert.equal(overdue.agingDays, 5);
  assert.equal(overdue.lagStatus, "Telat");
  assert.equal(overdue.agingActionQuality, "Ongoing Next Action");
});

test("weekly Potential Next Action requires 2 weeks ahead, allows up to 4 weeks (1 month), and stops when closed", () => {
  const initial = buildPotentialNextActionWeeks({
    enteredAt: "2026-12-09", // 2026-W50
    outcome: "open",
    nowDate: "2026-12-09",
  });
  assert.equal(initial.entryWeek, "2026-W50");
  assert.equal(initial.startWeek, "2026-W51");
  assert.equal(initial.requiredWeek, "2026-W51");
  assert.deepEqual(initial.requiredWeeks, ["2026-W51", "2026-W52"]);
  assert.equal(initial.maxWeek, "2027-W01");
  assert.equal(initial.isActive, true);
  assert.deepEqual(
    initial.slots.map((s) => [s.week, s.stepLabel, s.isRequired]),
    [
      ["2026-W51", "N+1", true],
      ["2026-W52", "N+2", true],
      ["2026-W53", "N+3", false],
      ["2027-W01", "N+4", false],
    ],
  );

  const twoWeeksLater = buildPotentialNextActionWeeks({
    enteredAt: "2026-12-09", // 2026-W50
    outcome: "open",
    nowDate: "2026-12-23", // 2026-W52 -> required: W53 & 2027-W01, max: 2027-W03
    existingWeekly: { "2026-W51": "Send proposal" },
  });
  assert.deepEqual(twoWeeksLater.requiredWeeks, ["2026-W53", "2027-W01"]);
  assert.deepEqual(
    twoWeeksLater.slots.map((s) => [s.week, s.stepLabel, s.isRequired]),
    [
      ["2026-W51", "N+1", false],
      ["2026-W52", "N+2", false],
      ["2026-W53", "N+3", true],
      ["2027-W01", "N+4", true],
      ["2027-W02", "N+5", false],
      ["2027-W03", "N+6", false],
    ],
  );
  assert.equal(twoWeeksLater.slots[0].value, "Send proposal");

  for (const outcome of ["lost", "rejected", "won", "transferred"]) {
    const stopped = buildPotentialNextActionWeeks({
      enteredAt: "2026-12-09", // 2026-W50
      outcome,
      closedAt: "2026-12-16", // stopped in 2026-W51 -> stops at 2026-W52
      nowDate: "2027-01-14", // much later!
      existingWeekly: { "2026-W51": "Send proposal" },
    });
    assert.equal(stopped.isActive, false);
    assert.equal(stopped.requiredWeek, null);
    assert.deepEqual(stopped.requiredWeeks, []);
    assert.deepEqual(
      stopped.slots.map((s) => [s.week, s.isRequired]),
      [
        ["2026-W51", false],
        ["2026-W52", false],
      ],
    );
  }
});
