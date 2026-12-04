# Manual retry retention and legal-hold guard v0.2

Pure candidate gate for a dead-letter record and its retention/legal-hold policy snapshot. It performs no retention lookup, legal-hold lookup, persistence, retry, mutation or dispatch.

The gate snapshots exact own data descriptors, binds tenant/event/consumer/record identifiers, recomputes SHA-256 over canonical record and policy snapshots, and blocks active holds, expired retention, stale reviews, incomplete retry exhaustion and ineligible dispositions.

Record, policy, legal-hold and review claims remain caller-supplied. Digest consistency does not prove authoritative legal-hold status, retention compliance, reviewer authority or storage state. Draft/sandbox only.


Manual-retry eligibility also requires an allowlisted transient/rate-limit/timeout failure, a matching review reason, and a distinct reviewer reference. Permanent failures, invalid payloads and authorization denials are not eligible for retry. These remain untrusted caller claims; the gate itself does not authenticate the reviewer or policy source.
