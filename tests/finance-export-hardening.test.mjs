import test from "node:test";
import assert from "node:assert/strict";
import { financeCsvCell, financeExportDate } from "../src/index.js";

test("finance export accepts strict calendar dates and normalizes UTC boundaries", () => {
  assert.equal(financeExportDate("2026-12-24"), "2026-12-24T00:00:00.000Z");
  assert.equal(financeExportDate("2026-12-24", true), "2026-12-24T23:59:59.999Z");
  assert.equal(financeExportDate("2026-12-24T12:30:00Z"), "2026-12-24T12:30:00.000Z");
});

test("finance export rejects impossible dates and ambiguous date strings", () => {
  assert.equal(financeExportDate("2026-02-30"), null);
  assert.equal(financeExportDate("24/12/2026"), null);
  assert.equal(financeExportDate("2026-12-24T12:30:00"), null);
  assert.equal(financeExportDate("not-a-date"), null);
});

test("CSV cells neutralize spreadsheet formulas after leading whitespace", () => {
  assert.equal(financeCsvCell("=HYPERLINK(1)"), '"\'=HYPERLINK(1)"');
  assert.equal(financeCsvCell("  +SUM(A1:A2)"), '"\'  +SUM(A1:A2)"');
  assert.equal(financeCsvCell("@cmd"), '"\'@cmd"');
  assert.equal(financeCsvCell("-1"), '"\'-1"');
});

test("CSV cells escape quotes and preserve ordinary values", () => {
  assert.equal(financeCsvCell('Client "A"; dossier'), '"Client ""A""; dossier"');
  assert.equal(financeCsvCell("Montant normal"), '"Montant normal"');
  assert.equal(financeCsvCell(-12.5), '"-12.5"');
  assert.equal(financeCsvCell(null), '""');
});
