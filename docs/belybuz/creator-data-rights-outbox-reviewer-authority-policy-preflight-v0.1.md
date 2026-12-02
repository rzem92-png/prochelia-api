# Reviewer authority policy preflight v0.1

Validates a reviewer authority policy candidate: tenant and consumer binding, strict schemas, allowlisted role, active/MFA claims, credential-shaped fingerprint and bounded time, manual-retry-review action, and separation-of-duties requirement.

Claims are not authenticated; role membership, credential trust, identity provider, revocation, actual MFA, requester/reviewer conflict, and authorization enforcement remain unverified. No authority is granted, persisted, or used to trigger retry.


The policy now binds an explicit requester ID and requires the review timestamp to fall within the reviewer's credential validity window. A requester/reviewer match is rejected. Identity and role claims remain unverified and cannot grant authority.
