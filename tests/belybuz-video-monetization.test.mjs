import test from "node:test";
import assert from "node:assert/strict";
import { calculateVideoCreatorEarnings } from "../src/belybuz/video-monetization.js";

test("calculates independently funded video revenue sources in minor units", () => {
  const result = calculateVideoCreatorEarnings({
    currency: "EUR",
    contract_version: "creator-terms-v1",
    sources: [
      { source_id: "ads-period-1", collected_net_minor: 10000, creator_share_bps: 7000, reserve_bps: 1000, eligible: true },
      { source_id: "sponsor-campaign-9", collected_net_minor: 5000, creator_share_bps: 8000, reserve_bps: 0, eligible: true }
    ]
  });
  assert.equal(result.total_collected_net_minor, 15000);
  assert.equal(result.creator_pending_minor, 10300);
  assert.equal(result.creator_reserved_minor, 700);
  assert.equal(result.creator_payable_minor, 0);
  assert.equal(result.payout_status, "NOT_PAYABLE_UNTIL_LEDGER_RECONCILIATION_AND_FUNDS_AVAILABILITY");
});

test("excludes uneligible or unfunded estimate sources", () => {
  const result = calculateVideoCreatorEarnings({
    currency: "EUR",
    contract_version: "v1",
    sources: [{ source_id: "estimated-views", collected_net_minor: 9000, creator_share_bps: 9000, eligible: false }]
  });
  assert.equal(result.total_collected_net_minor, 0);
  assert.equal(result.creator_pending_minor, 0);
  assert.equal(result.breakdown[0].status, "NOT_ELIGIBLE");
});

test("rejects duplicate source identifiers", () => {
  assert.throws(() => calculateVideoCreatorEarnings({
    currency: "EUR", contract_version: "v1",
    sources: [
      { source_id: "ads", collected_net_minor: 10, creator_share_bps: 5000, eligible: true },
      { source_id: "ads", collected_net_minor: 10, creator_share_bps: 5000, eligible: true }
    ]
  }), /DUPLICATE_SOURCE_ID/);
});

test("rejects allocation greater than source funding", () => {
  assert.throws(() => calculateVideoCreatorEarnings({
    currency: "EUR", contract_version: "v1",
    sources: [{ source_id: "ads", collected_net_minor: 100, creator_share_bps: 9000, reserve_bps: 2000, eligible: true }]
  }), /ALLOCATIONS_EXCEED_FUNDED_SOURCE/);
});

test("rejects invalid currencies, floating amounts and invalid rates", () => {
  assert.throws(() => calculateVideoCreatorEarnings({
    currency: "EURO", contract_version: "v1",
    sources: [{ source_id: "ads", collected_net_minor: 100, creator_share_bps: 5000, eligible: true }]
  }), /INVALID_CURRENCY/);
  assert.throws(() => calculateVideoCreatorEarnings({
    currency: "EUR", contract_version: "v1",
    sources: [{ source_id: "ads", collected_net_minor: 1.5, creator_share_bps: 5000, eligible: true }]
  }), /INVALID_MINOR_UNITS/);
  assert.throws(() => calculateVideoCreatorEarnings({
    currency: "EUR", contract_version: "v1",
    sources: [{ source_id: "ads", collected_net_minor: 100, creator_share_bps: 10001, eligible: true }]
  }), /INVALID_BASIS_POINTS/);
});
