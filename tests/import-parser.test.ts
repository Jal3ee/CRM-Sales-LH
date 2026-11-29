import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { parseImport, importProfiles } from "../src/server/import-parser";
export async function workbookFixture(
  module: string,
  cells: Record<string, any>,
  extra?: Record<string, any>,
) {
  const p = importProfiles[module],
    w = new ExcelJS.Workbook(),
    s = w.addWorksheet(p.sheet);
  for (const [cell, label] of Object.entries(p.headers))
    s.getCell(cell).value = label;
  for (const [cell, value] of Object.entries({ ...cells, ...extra }))
    s.getCell(cell).value = value;
  return Buffer.from(await w.xlsx.writeBuffer());
}
test("all nine profile contracts accept exact source headers, including BD grouped rows", async () => {
  const anchors: Record<string, string> = {
    configuration: "A2",
    documents: "B2",
    receivables: "B3",
    "deal-admin": "B2",
    deals: "F2",
    ideation: "B2",
    bd: "D3",
    leads: "C2",
    potential: "E2",
  };
  for (const module of Object.keys(importProfiles)) {
    const parsed = await parseImport(
      module,
      await workbookFixture(module, { [anchors[module]]: "Fixture Company" }),
    );
    assert.equal(parsed.rows.length, 1, module);
    assert.equal(parsed.sheet, importProfiles[module].sheet);
  }
});
test("header mismatch, wrong sheet, non-XLSX and unavailable source profiles are rejected", async () => {
  await assert.rejects(
    () => parseImport("leads", Buffer.from("plain text")),
    /XLSX/,
  );
  await assert.rejects(
    () => parseImport("leads", Buffer.alloc(10 * 1024 * 1024 + 1)),
    /10 MB/,
  );
  const bad = await workbookFixture("leads", {
    C2: "Fixture",
    C1: "Other header",
  });
  await assert.rejects(
    () => parseImport("leads", bad),
    (e) => (e as any).code === "HEADER_MISMATCH",
  );
  await assert.rejects(
    () => parseImport("outbound", bad),
    (e) => (e as any).code === "FORMAT_UNAVAILABLE",
  );
  const wrong = await workbookFixture("bd", { D3: "Fixture" });
  await assert.rejects(
    () => parseImport("leads", wrong),
    (e) => (e as any).code === "SHEET_MISMATCH",
  );
});
test("formula-only template rows are skipped; cached zero is kept; no formula is evaluated", async () => {
  const bytes = await workbookFixture("receivables", {
    B3: "Fixture",
    I3: { formula: "0+0", result: 0 },
    I4: { formula: "99+99" },
    B5: "Second",
    I5: { formula: "100+100", result: 17 },
  });
  const p = await parseImport("receivables", bytes);
  assert.equal(p.rows.length, 2);
  assert.equal(p.rows[0].amount, "0.00");
  assert.equal(p.rows[1].amount, "17.00");
  assert.equal(p.skipped, 1);
});
test("orphan literal rows are held; unknown budgets and extra columns remain as evidence", async () => {
  const p = await parseImport(
    "potential",
    await workbookFixture("potential", {
      E2: "Fixture",
      K2: "15 juta",
      AQ2: "extra evidence",
      Z3: "orphan note",
    }),
  );
  assert.equal(p.rows.length, 2);
  assert.equal(p.rows[0].amount, null);
  assert.equal(p.rows[0].errors.length, 0);
  assert.equal((p.rows[0].raw.AQ as any).value, "extra evidence");
  assert.ok(p.rows[1].errors.length);
});
test("Configuration columns are independent and repeated company names never merge", async () => {
  const c = await parseImport(
    "configuration",
    await workbookFixture("configuration", {
      A2: "Person fixture",
      H4: "Sector fixture",
    }),
  );
  assert.equal(c.rows.length, 2);
  assert.notEqual(c.rows[0].row, c.rows[1].row);
  const p = await parseImport(
    "leads",
    await workbookFixture("leads", { C2: "Same", C3: "Same" }),
  );
  assert.equal(p.rows.length, 2);
  assert.ok(p.rows.every((r) => r.issues.some((i) => i.includes("berulang"))));
});
