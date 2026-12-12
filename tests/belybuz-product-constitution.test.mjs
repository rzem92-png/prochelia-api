import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const constitution = await readFile(new URL("../docs/BELYBUZ-PRODUCT-CONSTITUTION.md", import.meta.url), "utf8");

test("BELYBUZ product baseline covers distinct service orchestration and end-to-end mission lifecycle", () => {
  for (const phrase of [
    "trusted service orchestration network",
    "Trust before transaction",
    "One continuous mission record",
    "Resilience by design",
    "Fair value",
    "Human accountability",
    "End-to-end service lifecycle",
    "Distinctive trust layer"
  ]) assert.ok(constitution.includes(phrase), `missing product pillar: ${phrase}`);
});

test("NEXUS SUPRA covers finance, legal, negotiation, operations, cyber, crisis and independent audit", () => {
  for (const phrase of ["Financial:", "Legal/compliance:", "Negotiation:", "Operations:", "Cybersecurity:", "Crisis:", "Innovation:", "Independent audit:"]) {
    assert.ok(constitution.includes(phrase), `missing executive capability: ${phrase}`);
  }
});

test("International readiness distinguishes France, EU and Algeria and requires local expert review", () => {
  for (const phrase of ["France:", "European Union:", "Algeria:", "qualified legal, tax, payment and insurance review"]) {
    assert.ok(constitution.includes(phrase), `missing jurisdiction safeguard: ${phrase}`);
  }
});

test("Crisis and release gates prohibit unsupported guarantees and uncontrolled production actions", () => {
  assert.match(constitution, /no promise of automatic legal protection or perfect prediction/i);
  assert.match(constitution, /\*\*NO-GO\*\*/);
  assert.match(constitution, /PSP sandbox E2E/);
  assert.match(constitution, /rollback rehearsal/);
});
