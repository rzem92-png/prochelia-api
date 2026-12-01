# ORBIT — Appeal evidence access minimization preflight v0.1

**Status: isolated Draft helper; not an authorization or evidence-access system.**

## Objective
Prevent a proposed appeal-review evidence request from widening into full-content access, cross-tenant access, unredacted disclosure, stale reviewer authorization, or evidence outside the appealed decision.

## Preconditions checked (metadata only)
- The appeal is in review_in_progress, assigned to the reviewer, and its review window is current. Submission follows the finalized decision; review starts no earlier than submission and neither timestamp is in the future.
- The decision is finalized and bound to appeal ID, creator, tenant, decision version and fingerprint.
- Reviewer/actor/user/tenant IDs agree and the reviewer snapshot is active with an authorization fingerprint and expiry.
- Request purpose is exactly creator_appeal_evidence_access_preflight; request expiry is future, at most 15 minutes after request time.
- Requested evidence IDs and supplied metadata entries form the same unique bounded set (1–5).
- Each item is bound to the appeal, decision, creator and tenant; it is one of the allowlisted summary/notice/metadata/excerpt types; status is verified; rights are cleared; redaction is verified; access level is summary_only; and the item has valid expiry.
- Evidence fingerprints are unique; no raw content or evidence is read.

## Fail-closed allowlist
creator_submitted_summary, decision_notice, delivery_metadata, public_source_excerpt only. Full content, unredacted content, contact/location/financial/special-category data, unknown types, pending rights, unverified redaction, expired evidence and duplicate IDs/fingerprints are rejected.

## Output semantics
preflightValid=true means only the metadata shape and stated snapshots passed. reviewerAuthorizationVerified=false, accessGranted=false, evidenceFetchAllowed=false, evidenceDisclosed=false, rawEvidenceReturned=false, fullContentAccessAllowed=false, adjudicationPerformed=false, decisionChanged=false, paymentAuthorized=false, and executionAllowed=false remain explicit.

## Integration requirements (not implemented)
1. Derive actor, reviewer assignment, authorization, tenant and case state from authenticated server context and persistent records, not request payload.
2. Recheck authorization and appeal state atomically at access time; race-safe expiry/revocation.
3. Enforce a separate least-privilege storage/API gate; default-deny all content retrieval.
4. Return only redacted summaries under a reviewed field-level policy; never place evidence content in preflight results or logs.
5. Keep access audit metadata privacy-minimized, bounded, purpose-bound and retention-controlled.
6. Provide reviewer recusal, conflict verification, creator appeal/notification, SLA, independent audit, tenant-isolation and adversarial end-to-end tests.

## Acceptance
This module has no storage, route, network, evidence fetch, disclosure, reviewer assignment, adjudication, decision mutation, AI or financial side effect. A valid preflight never grants access.
