import test from "node:test";
import assert from "node:assert/strict";
import {
  listLiveGiftConcepts,
  getLiveGiftConcept
} from "../src/belybuz/live/gift-catalog.js";

test("public live gift catalogue stays empty until an explicit release gate", () => {
  assert.deepEqual(listLiveGiftConcepts(), []);
  assert.equal(getLiveGiftConcept("TIME"), null);
});

test("internal preview exposes eight distinct concepts, not generic sticker variants", () => {
  const concepts = listLiveGiftConcepts({ audience: "internal_preview" });
  assert.equal(concepts.length, 8);
  assert.deepEqual(concepts.map((item) => item.id), [
    "TIME", "EXPERIENCE", "GIFT_CIRCLE", "IMPACT",
    "RELAY", "DREAM", "DESIGNER", "PRESENCE"
  ]);
  assert.equal(new Set(concepts.map((item) => item.category)).size, 8);
  assert.ok(concepts.every((item) => item.distinctiveMechanic.length > 20));
});

test("every concept is design-only and cannot initiate payments or payouts", () => {
  for (const concept of listLiveGiftConcepts({ audience: "internal_preview" })) {
    assert.equal(concept.releaseState, "DESIGN_ONLY");
    assert.equal(concept.paymentsEnabled, false);
    assert.equal(concept.payoutsEnabled, false);
    assert.equal("price" in concept, false);
    assert.equal("currency" in concept, false);
    assert.equal("stripePriceId" in concept, false);
  }
});

test("financially sensitive concepts require explicit disclosures and controls", () => {
  const concepts = listLiveGiftConcepts({ audience: "internal_preview" });
  for (const id of ["GIFT_CIRCLE", "IMPACT", "RELAY", "DREAM"]) {
    const concept = getLiveGiftConcept(id, { audience: "internal_preview" });
    assert.ok(concept.requiredDisclosure.length > 20);
    assert.ok(concept.safetyGates.length >= 4);
  }
  assert.ok(concepts.find((item) => item.id === "PRESENCE").safetyGates.includes("no payment path"));
});

test("unknown audiences and malformed identifiers fail closed", () => {
  assert.deepEqual(listLiveGiftConcepts({ audience: "admin_root" }), []);
  assert.equal(getLiveGiftConcept("TIME", { audience: "admin_root" }), null);
  assert.equal(getLiveGiftConcept(null, { audience: "internal_preview" }), null);
  assert.equal(getLiveGiftConcept("  ", { audience: "internal_preview" }), null);
});

test("catalogue and concepts are immutable", () => {
  const concepts = listLiveGiftConcepts({ audience: "internal_preview" });
  assert.equal(Object.isFrozen(concepts), true);
  assert.equal(Object.isFrozen(concepts[0]), true);
  assert.throws(() => { concepts[0].paymentsEnabled = true; }, TypeError);
});
