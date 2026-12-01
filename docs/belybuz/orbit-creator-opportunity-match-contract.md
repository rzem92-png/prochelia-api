# ORBIT creator opportunity eligibility

Deterministic eligibility filter only. It does not rank creators, expose profile data, promise earnings or execute actions.

## Eligibility dimensions
- Public, published offer; discoverable creator profile; same tenant scope.
- Currency compatibility.
- Net value at or above creator's stated minimum.
- Duration within creator's stated maximum.
- Category compatibility.
- All required skills present in verified creator skills.
- Offer and creator availability windows not expired.

## Output
Only eligible/ineligible plus transparent reason codes. Eligible output has `ranked=false`, `score=null`, `profileDisclosure=false`, `executionAllowed=false`, `paymentAuthorized=false`. No popularity, engagement, watch-time, urgency or sensitive attributes are used.

## Integration gates
Trusted verified-skill source, consented discoverability, tenant membership and ownership, privacy-safe profile projection, deterministic policy versioning, offer revision binding and rate limiting. No profile details are returned by this helper.

## Non-goals
No route, database, storage, notifications, AI, ranking, payment, contract, execution or deployment.
