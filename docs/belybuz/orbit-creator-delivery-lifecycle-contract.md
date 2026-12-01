# ORBIT creator delivery lifecycle guard

Pure transition helper; it does not persist, authorize from a session, sign, pay or execute.

## State transitions
- `accepted -> in_progress`: creator only.
- `in_progress -> submitted`: creator submits bounded fingerprints for deliverable and summary.
- `submitted -> completed`: requester accepts; accepted snapshot and latest delivery remain in the record.
- `submitted -> revision_requested`: requester uses one allowlisted reason; maximum three revision requests.
- `revision_requested -> submitted`: creator resubmits new fingerprints.
- `submitted/revision_requested -> disputed`: either verified participant with an allowlisted reason.
- `accepted -> cancelled`: either participant before work begins.

Every transition requires exact tenant/deal scope, actor identity, expected version, trusted time and safe version increment. Terminal states do not transition further.

## Data minimization
Deliverable bytes and descriptive content are not included. The helper records fingerprints and controlled reason codes only. The accepted gross/fee/net snapshot is immutable by contract and validated.

## Integration gates
Authenticated tenant membership and deal ownership; atomic CAS + append-only event; unique idempotency; secure evidence storage; privacy/retention; dispute resolution and review windows; creator/requester notification; independent finance and payment authorization; no payment release solely from client acceptance.

## Non-goals
No D1, route, storage, contract, payment, AI, execution, deployment or Production changes. `paymentAuthorized=false` and `executionAllowed=false`.
