/**
 * Pure product catalogue only: no route, persistence, payment or payout behavior.
 * The audience option is a presentation selector, NOT an authorization check.
 * Any caller exposing internal_preview must enforce server-side role and tenant access.
 */
const concepts = [
  {
    id: "TIME",
    name: "Time",
    category: "recognition",
    experience: "A viewer recognises the host's time, preparation and attention.",
    distinctiveMechanic: "A live-session appreciation marker tied to the current session, not a generic animated sticker.",
    requiredDisclosure: "The gesture does not purchase a guaranteed amount of host time or a personal response.",
    safetyGates: ["clear viewer confirmation", "anti-pressure UX", "minor-safe defaults"]
  },
  {
    id: "EXPERIENCE",
    name: "Experience",
    category: "participation",
    experience: "A viewer supports a bounded demonstration, lesson or shared creative moment.",
    distinctiveMechanic: "The host defines the experience format and its limits before viewers can participate.",
    requiredDisclosure: "No guaranteed outcome, private access or off-platform contact is implied.",
    safetyGates: ["host-defined scope", "moderation", "age-appropriate participation"]
  },
  {
    id: "GIFT_CIRCLE",
    name: "Gift Circle",
    category: "collective_goal",
    experience: "Viewers voluntarily join a shared contribution goal for a host or community project.",
    distinctiveMechanic: "A transparent collective progress ring with individual opt-in and contribution visibility controls.",
    requiredDisclosure: "Goal, beneficiary, target, fees, cancellation and refund terms must be displayed before any payment.",
    safetyGates: ["verified goal owner", "contribution caps", "refund policy", "anti-coercion controls"]
  },
  {
    id: "IMPACT",
    name: "Impact",
    category: "verified_cause",
    experience: "Viewers support an eligible association or public-interest cause.",
    distinctiveMechanic: "A cause card links the live moment to a verified beneficiary and evidence trail.",
    requiredDisclosure: "Beneficiary identity, intended use, fees and proof-of-transfer policy must be explicit.",
    safetyGates: ["beneficiary verification", "restricted-use review", "receipts", "independent audit"]
  },
  {
    id: "RELAY",
    name: "Relay",
    category: "shared_allocation",
    experience: "A viewer chooses how an eligible gesture is allocated across multiple beneficiaries.",
    distinctiveMechanic: "An allocation preview shows every recipient and share before the viewer confirms.",
    requiredDisclosure: "All recipients, allocation percentages, fees and eligibility restrictions must be shown before payment.",
    safetyGates: ["recipient consent", "allocation integrity", "beneficiary eligibility", "reconciliation"]
  },
  {
    id: "DREAM",
    name: "Dream",
    category: "project_milestone",
    experience: "Viewers support a host's disclosed project with a defined objective and milestones.",
    distinctiveMechanic: "A project timeline records the goal, milestones and progress evidence separately from popularity metrics.",
    requiredDisclosure: "Budget, milestones, deadline, cancellation and refund conditions must be visible.",
    safetyGates: ["project review", "milestone evidence", "refund rules", "no guaranteed success claims"]
  },
  {
    id: "DESIGNER",
    name: "Designer",
    category: "creator_artifact",
    experience: "A creator presents an original digital expression designed for their community.",
    distinctiveMechanic: "Creator-authored visual identity and provenance rather than a platform-wide generic gift animation.",
    requiredDisclosure: "Usage rights, permitted reuse, scarcity claims and any transfer restrictions must be clear.",
    safetyGates: ["creator rights review", "IP moderation", "anti-counterfeit controls", "accessibility"]
  },
  {
    id: "PRESENCE",
    name: "Presence",
    category: "non_monetary",
    experience: "A viewer expresses attendance or encouragement without spending money.",
    distinctiveMechanic: "A meaningful low-cost or no-cost signal that does not rank viewers by spend.",
    requiredDisclosure: "No purchase is required and presence must not be presented as a paid status.",
    safetyGates: ["no payment path", "no spend ranking", "anti-spam limits", "minor-safe defaults"]
  }
].map((concept) => Object.freeze({
  ...concept,
  releaseState: "DESIGN_ONLY",
  paymentsEnabled: false,
  payoutsEnabled: false
}));

const catalog = Object.freeze(concepts);

export function listLiveGiftConcepts({ audience = "public" } = {}) {
  if (audience === "internal_preview") return catalog;
  if (audience !== "public") return Object.freeze([]);
  return Object.freeze(catalog.filter((concept) => concept.releaseState === "PUBLIC"));
}

export function getLiveGiftConcept(id, { audience = "public" } = {}) {
  if (typeof id !== "string" || !id.trim()) return null;
  return listLiveGiftConcepts({ audience }).find((concept) => concept.id === id.trim()) || null;
}
