/**
 * BELYBUZ — deterministic reality-integrity publication preflight.
 *
 * This helper is a policy gate only. It does not identify people, inspect media,
 * verify provenance/rights/consent, moderate content, or enforce publication.
 * Callers must supply independently verified assessment evidence and must wire
 * this preflight into every server-side publication path before claiming enforcement.
 */
const MEDIA_TYPES = Object.freeze(["IMAGE", "AUDIO", "VIDEO", "LIVE"]);
const PROVENANCE_TYPES = Object.freeze(["ORIGINAL_CAPTURE", "LICENSED_SOURCE", "SYNTHETIC", "UNKNOWN"]);

function fail(errors) {
  return Object.freeze({
    allowedByPolicy: false,
    errors: Object.freeze([...new Set(errors)]),
    requiresHumanReview: true
  });
}

export function evaluateRealityIntegrityPublication(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail(["PUBLICATION_OBJECT_REQUIRED"]);
  }

  const errors = [];
  if (!MEDIA_TYPES.includes(input.mediaType)) errors.push("MEDIA_TYPE_INVALID");
  if (!PROVENANCE_TYPES.includes(input.provenanceType)) errors.push("PROVENANCE_TYPE_INVALID");
  for (const field of ["realPersonDepicted", "materiallyAltered", "syntheticGeneration", "presentedAsAuthentic", "rightsCleared"]) {
    if (typeof input[field] !== "boolean") errors.push("EVIDENCE_" + field.toUpperCase() + "_REQUIRED");
  }

  if (input.realPersonDepicted === true && typeof input.publicFigureDepicted !== "boolean") {
    errors.push("PUBLIC_FIGURE_ASSESSMENT_REQUIRED");
  }
  if (input.realPersonDepicted === false && input.publicFigureDepicted === true) {
    errors.push("PUBLIC_FIGURE_ASSESSMENT_CONFLICT");
  }

  const transformed = input.materiallyAltered === true || input.syntheticGeneration === true;

  // BELYBUZ's stricter product rule: no synthetic or materially manipulated
  // depiction of a public figure, even if a parody/synthetic label is supplied.
  if (input.publicFigureDepicted === true && transformed) {
    errors.push("PUBLIC_FIGURE_SYNTHETIC_OR_MANIPULATED_MEDIA_PROHIBITED");
  }

  if (transformed && input.presentedAsAuthentic === true) {
    errors.push("SYNTHETIC_OR_MANIPULATED_MEDIA_MUST_NOT_APPEAR_AUTHENTIC");
  }

  if (transformed && input.creatorApproved !== true) {
    errors.push("CREATOR_APPROVAL_REQUIRED");
  }
  if (transformed && input.provenanceLabelVisible !== true) {
    errors.push("VISIBLE_SYNTHETIC_OR_EDIT_PROVENANCE_REQUIRED");
  }
  if (transformed && input.realPersonDepicted === true && input.subjectConsent !== true) {
    errors.push("DEPICTED_PERSON_CONSENT_REQUIRED");
  }

  if (input.provenanceType === "UNKNOWN") errors.push("UNVERIFIED_PROVENANCE_BLOCKED");
  if (input.rightsCleared !== true) errors.push("RIGHTS_CLEARANCE_REQUIRED");

  return Object.freeze({
    allowedByPolicy: errors.length === 0,
    errors: Object.freeze([...new Set(errors)]),
    requiresHumanReview: input.publicFigureDepicted === true || transformed || errors.length > 0
  });
}

export { MEDIA_TYPES, PROVENANCE_TYPES };
