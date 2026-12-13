import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRealityIntegrityPublication } from "../src/belybuz/reality-integrity-publication-policy.js";

const authenticPublicFigureFootage = {
  mediaType: "VIDEO",
  provenanceType: "ORIGINAL_CAPTURE",
  realPersonDepicted: true,
  publicFigureDepicted: true,
  materiallyAltered: false,
  syntheticGeneration: false,
  presentedAsAuthentic: true,
  rightsCleared: true
};

test("permits rights-cleared authentic, unaltered public-figure footage", () => {
  const result = evaluateRealityIntegrityPublication(authenticPublicFigureFootage);
  assert.equal(result.allowedByPolicy, true);
});

test("blocks manipulated public-figure video even when labelled as parody or synthetic", () => {
  const result = evaluateRealityIntegrityPublication({
    ...authenticPublicFigureFootage,
    materiallyAltered: true,
    presentedAsAuthentic: false,
    creatorApproved: true,
    provenanceLabelVisible: true,
    subjectConsent: true
  });
  assert.equal(result.allowedByPolicy, false);
  assert.ok(result.errors.includes("PUBLIC_FIGURE_SYNTHETIC_OR_MANIPULATED_MEDIA_PROHIBITED"));
});

test("blocks AI-generated public-figure depictions even when prominently labelled", () => {
  const result = evaluateRealityIntegrityPublication({
    ...authenticPublicFigureFootage,
    provenanceType: "SYNTHETIC",
    syntheticGeneration: true,
    presentedAsAuthentic: false,
    creatorApproved: true,
    provenanceLabelVisible: true,
    subjectConsent: true
  });
  assert.ok(result.errors.includes("PUBLIC_FIGURE_SYNTHETIC_OR_MANIPULATED_MEDIA_PROHIBITED"));
});

test("fails closed when public-figure assessment is missing for a real person", () => {
  const result = evaluateRealityIntegrityPublication({
    ...authenticPublicFigureFootage,
    publicFigureDepicted: undefined
  });
  assert.ok(result.errors.includes("PUBLIC_FIGURE_ASSESSMENT_REQUIRED"));
});

test("blocks deceptive synthetic or manipulated media presented as authentic", () => {
  const result = evaluateRealityIntegrityPublication({
    mediaType: "VIDEO",
    provenanceType: "SYNTHETIC",
    realPersonDepicted: false,
    materiallyAltered: false,
    syntheticGeneration: true,
    presentedAsAuthentic: true,
    rightsCleared: true,
    creatorApproved: true,
    provenanceLabelVisible: true
  });
  assert.ok(result.errors.includes("SYNTHETIC_OR_MANIPULATED_MEDIA_MUST_NOT_APPEAR_AUTHENTIC"));
});

test("requires consent, creator approval and visible provenance for altered private-person media", () => {
  const missing = evaluateRealityIntegrityPublication({
    mediaType: "VIDEO",
    provenanceType: "ORIGINAL_CAPTURE",
    realPersonDepicted: true,
    publicFigureDepicted: false,
    materiallyAltered: true,
    syntheticGeneration: false,
    presentedAsAuthentic: false,
    rightsCleared: true
  });
  assert.ok(missing.errors.includes("DEPICTED_PERSON_CONSENT_REQUIRED"));
  assert.ok(missing.errors.includes("CREATOR_APPROVAL_REQUIRED"));
  assert.ok(missing.errors.includes("VISIBLE_SYNTHETIC_OR_EDIT_PROVENANCE_REQUIRED"));

  const approved = evaluateRealityIntegrityPublication({
    mediaType: "VIDEO",
    provenanceType: "ORIGINAL_CAPTURE",
    realPersonDepicted: true,
    publicFigureDepicted: false,
    materiallyAltered: true,
    syntheticGeneration: false,
    presentedAsAuthentic: false,
    rightsCleared: true,
    creatorApproved: true,
    provenanceLabelVisible: true,
    subjectConsent: true
  });
  assert.equal(approved.allowedByPolicy, true);
});

test("requires rights clearance and verified provenance", () => {
  const result = evaluateRealityIntegrityPublication({
    ...authenticPublicFigureFootage,
    provenanceType: "UNKNOWN",
    rightsCleared: false
  });
  assert.ok(result.errors.includes("UNVERIFIED_PROVENANCE_BLOCKED"));
  assert.ok(result.errors.includes("RIGHTS_CLEARANCE_REQUIRED"));
});

test("rejects malformed or incomplete publication evidence", () => {
  assert.ok(evaluateRealityIntegrityPublication(null).errors.includes("PUBLICATION_OBJECT_REQUIRED"));
  const result = evaluateRealityIntegrityPublication({ mediaType: "VIDEO" });
  assert.ok(result.errors.includes("EVIDENCE_REALPERSONDEPICTED_REQUIRED"));
  assert.ok(result.errors.includes("PROVENANCE_TYPE_INVALID"));
});
