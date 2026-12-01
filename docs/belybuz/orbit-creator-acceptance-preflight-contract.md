# ORBIT creator acceptance preflight

Pure preflight only. A positive result is eligibility for a separate, authenticated acceptance step; it is not legal signature, contract finalization, payment authorization or execution permission.

## Bound fields
Offer ID, creator, tenant, published status, immutable version, currency, gross, disclosed fee basis points, net, terms fingerprint and expiry. Requester identity and tenant must match the verified scope; request key is bounded and returned for the later idempotent operation.

## Required consent
All explicit flags must be true: terms, net disclosure, risk disclosure, and acknowledgement that earnings are not guaranteed. The current offer fingerprint must equal the fingerprint shown at acceptance. Version mismatch, unpublished/expired offer, altered terms, zero net, invalid fee/currency, malformed or hostile object shape fails closed.

## Snapshot
Eligible output returns an immutable-by-contract snapshot of gross, fee, net, currency and disclosed fee BPS. The integration must persist a canonical snapshot and acceptance event transactionally, enforce unique requester+offer+request key, re-read offer version and scope, and use authenticated consent evidence. This helper does not persist or prove consent.

## Explicit non-authorizations
`executionAllowed=false`, `contractFinalized=false`, `paymentAuthorized=false`. No ranking, urgency manipulation, guarantee, signature, payment, AI, route, database, storage or deployment.
