# ORBIT creator payout readiness guard

Pure eligibility for a separately controlled external payment review. It does not initiate, authorize, schedule or release a transfer.

## Preconditions
- Deal is completed and tenant/deal scope matches.
- Settlement ledger is reconciled and immutable fingerprinted.
- Gross, platform fee, net and currency exactly match the accepted snapshot.
- Accepted snapshot arithmetic and fee-basis-point disclosure are consistent.
- Creator identity and payout destination are verified by trusted upstream checks.
- No unresolved dispute and no hold flags.
- Independent finance reviewer approval is authenticated, conflict-free, versioned and fresh (maximum 24h).

## Output
A limited candidate snapshot for an external payment review. The helper explicitly returns `transferAuthorized=false`, `paymentAuthorized=false`, `executionAllowed=false`. It is not a PSP instruction.

## Integration gates
Trusted identity/destination verification, ledger integrity, payout idempotency, tenant/resource authorization, sanctions/tax/legal checks where applicable, privacy, audit, fraud/abuse controls, independent final PSP authorization and reconciliation.

## Non-goals
No payment, transfer, refund, route, D1, storage, AI, execution or deployment.
