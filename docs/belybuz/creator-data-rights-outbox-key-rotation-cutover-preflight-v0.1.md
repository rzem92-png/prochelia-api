# Outbox key-rotation cutover preflight v0.1

Pure candidate gate for a proposed retirement of the previous outbox issuer key after a scoped overlap window.

## Controls
- Exact descriptor snapshots for rotation, cutover and two approval records; native dense approval array only.
- Binding to the preceding overlap candidate's complete sanitized rotation snapshot, including issuer/scope/policy, key IDs/fingerprints/status, chronology and freshness; all fields are compared against the cutover input.
- The overlap candidate is no longer accepted as a collection of booleans alone. Its snapshot freshness and overlap chronology are independently rechecked at cutover.
- Current key must remain active; previous key status must be caller-supplied retired.
- Cutover is chronologically after overlap end and no later than planned retirement; key validity and retirement bounds enforced.
- Two distinct approvers with roles issuer owner and security reviewer, explicit approval, conflict-free candidate, issuer + policy fingerprint + scope/rotation binding and freshness/expiry bounds.
- Canonical approval serialization sorts by locale-independent lexical role order, so caller array order and runtime locale cannot alter the fingerprint.
- Snapshot freshness capped at 120 seconds.

## Candidate-only boundary
Approval identities, roles, conflict claims, key statuses and rotation/cutover snapshots are caller-supplied. The module does not authenticate authority, issuer authorization, key trust or revocation; it does not retire/revoke a key, mutate storage, retry, dispatch or execute. All authority/execution flags remain false.

Draft/sandbox only. No route wiring, key management, Production write or external side effect. Approval issuer/policy binding is a consistency check only, not authenticated authority.
