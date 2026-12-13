/**
 * BELYBUZ creator video monetization — deterministic calculation core.
 *
 * Pure calculation only: no PSP calls, no ledger writes, no payout execution,
 * no AI/model calls. Amounts are integer minor units (e.g. cents). Contract
 * rates must be server-owned, versioned and accepted before the earning period.
 */
const MAX_MINOR_UNITS = Number.MAX_SAFE_INTEGER;

function assertMinorUnits(value, field) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_MINOR_UNITS) {
    throw new TypeError(`INVALID_MINOR_UNITS:${field}`);
  }
}

function assertBasisPoints(value, field) {
  if (!Number.isInteger(value) || value < 0 || value > 10000) {
    throw new TypeError(`INVALID_BASIS_POINTS:${field}`);
  }
}

function allocateBasisPoints(amountMinor, basisPoints) {
  // Floor is deliberate: no allocation can exceed the funded distributable
  // amount. The remainder stays undistributed until the contract says otherwise.
  return Number((BigInt(amountMinor) * BigInt(basisPoints)) / 10000n);
}

/**
 * Calculate creator earnings by independently funded source.
 *
 * sources[]:
 *  { source_id, collected_net_minor, creator_share_bps,
 *    reserve_bps?, eligible? }
 *
 * collected_net_minor must already exclude refunds, chargebacks, taxes and
 * fees according to the applicable contract. The function refuses estimates
 * and unfunded campaign budgets: only collected, reconciled money is accepted.
 */
export function calculateVideoCreatorEarnings({ currency, sources, contract_version }) {
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError("INVALID_CURRENCY");
  }
  if (typeof contract_version !== "string" || !contract_version.trim() || contract_version.length > 80) {
    throw new TypeError("CONTRACT_VERSION_REQUIRED");
  }
  if (!Array.isArray(sources) || sources.length === 0 || sources.length > 50) {
    throw new TypeError("INVALID_REVENUE_SOURCES");
  }

  const seen = new Set();
  let totalCollected = 0;
  let totalCreatorPending = 0;
  let totalCreatorReserved = 0;
  const breakdown = sources.map((source) => {
    if (!source || typeof source.source_id !== "string" || !source.source_id.trim()) {
      throw new TypeError("SOURCE_ID_REQUIRED");
    }
    if (seen.has(source.source_id)) throw new TypeError("DUPLICATE_SOURCE_ID");
    seen.add(source.source_id);

    assertMinorUnits(source.collected_net_minor, "collected_net_minor");
    assertBasisPoints(source.creator_share_bps, "creator_share_bps");
    const reserveBps = source.reserve_bps ?? 0;
    assertBasisPoints(reserveBps, "reserve_bps");
    if (source.creator_share_bps + reserveBps > 10000) {
      throw new TypeError("ALLOCATIONS_EXCEED_FUNDED_SOURCE");
    }
    if (source.eligible !== true) {
      return {
        source_id: source.source_id,
        collected_net_minor: source.collected_net_minor,
        creator_gross_minor: 0,
        creator_reserved_minor: 0,
        creator_pending_minor: 0,
        status: "NOT_ELIGIBLE"
      };
    }

    const gross = allocateBasisPoints(source.collected_net_minor, source.creator_share_bps);
    const reserved = allocateBasisPoints(gross, reserveBps);
    const pending = gross - reserved;
    totalCollected += source.collected_net_minor;
    totalCreatorReserved += reserved;
    totalCreatorPending += pending;
    if (!Number.isSafeInteger(totalCollected) ||
        !Number.isSafeInteger(totalCreatorReserved) ||
        !Number.isSafeInteger(totalCreatorPending)) {
      throw new RangeError("AMOUNT_OVERFLOW");
    }
    return {
      source_id: source.source_id,
      collected_net_minor: source.collected_net_minor,
      creator_gross_minor: gross,
      creator_reserved_minor: reserved,
      creator_pending_minor: pending,
      status: "CALCULATED"
    };
  });

  return Object.freeze({
    currency,
    contract_version: contract_version.trim(),
    total_collected_net_minor: totalCollected,
    creator_pending_minor: totalCreatorPending,
    creator_reserved_minor: totalCreatorReserved,
    creator_payable_minor: 0,
    payout_status: "NOT_PAYABLE_UNTIL_LEDGER_RECONCILIATION_AND_FUNDS_AVAILABILITY",
    breakdown
  });
}
