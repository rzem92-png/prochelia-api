# Transaction receipt policy-binding preflight v0.1

This isolated candidate binds a signed receipt candidate to a canonical, tenant/event/consumer/issuer-scoped policy snapshot.

- Rejects non-plain objects, accessors, extra/missing fields, malformed identifiers and digests.
- Requires an active policy whose effective, expiry, observation and snapshot freshness windows are valid.
- Recomputes the canonical policy fingerprint and compares the expected policy tuple.
- Requires the signer snapshot's policy fingerprint and scope to match the policy.
- Delegates receipt signature verification to the preceding signature preflight.
- Does not establish issuer trust, legal authority, source authorization, storage outcome, or permission to mutate, retry, dispatch, or execute.

This is a non-binding preflight only. No production route or side effect is added.
