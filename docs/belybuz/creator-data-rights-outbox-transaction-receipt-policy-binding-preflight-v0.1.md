# Transaction receipt policy-binding preflight v0.2

This isolated candidate binds a cryptographically verified transaction-receipt signature candidate to a canonical policy snapshot. It remains non-authoritative and non-executable.

## Controls
- Exact own-data-property snapshots; reject accessors, unexpected keys, sparse/hostile object shapes and proxies.
- Canonical policy fingerprint recomputation and expected policy tuple binding.
- Tenant, event, consumer and issuer binding to the signer snapshot.
- Active policy requirement and strict effective/expiry/observation/snapshot-expiry ordering.
- Snapshot freshness bounded to 120 seconds.
- Requires policy and receipt-signature preflights to use the exact same caller-supplied clock value; clock divergence is rejected.
- Delegates receipt signature verification to the preceding signature preflight.
- Requires a valid signature candidate; tests include a real Ed25519 signed receipt and negative/adversarial cases.

## Non-claims
- A caller-provided policy snapshot is not an authoritative live policy registry.
- `policyCurrent` remains false; freshness is reported only as a candidate.
- Receipt signature verification does not establish issuer trust, legal authority, revocation authority, storage outcome, or permission to mutate, retry, dispatch, or execute.
- No production route, storage write, retry, dispatch, payment or deployment is added.
