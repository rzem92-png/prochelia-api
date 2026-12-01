# ORBIT dispute review preflight

This pure guard validates a proposed independent review record; it does not adjudicate, change deal state, release funds or authorize payment.

## Scope
A disputed deal, exact tenant/deal scope, expected version, trusted review time, reviewer identity, allowlisted decision/reason, bounded evidence fingerprints and a rationale fingerprint.

## Independence
The reviewer role and actor/user identities must match the review record. The reviewer cannot be either creator or requester. The review may reference only evidence already registered to the dispute; evidence content is not ingested.

## Valid decisions
`creator_favor`, `requester_favor`, `partial`, `mediation_required`, `insufficient_evidence`. Decision labels are proposals only. No automatic financial or lifecycle consequence is inferred.

## Required integration
Independent reviewer authorization, access to sanitized evidence, conflict-of-interest controls, audit trail, appeals policy, retention/privacy, transactional version binding and separately authorized deal-state/payment actions.

## Explicit non-authorizations
`dealStatusChangeAllowed=false`, `paymentAuthorized=false`, `fundsReleaseAllowed=false`. No database, route, AI, execution or deployment.
