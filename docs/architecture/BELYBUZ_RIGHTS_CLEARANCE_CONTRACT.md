# BELYBUZ — Rights clearance, provenance and licence contract

Status: implementation contract proposal. This document does not create endpoints, tables, evidence storage, legal clearance, moderation decisions or publishing permissions.

## 1. Purpose and boundary

Define the minimum controls required before a creator, organizer, business or collaborator can publish, stream, sell, license, replay or otherwise distribute an asset or production.

A UI checkbox, creator declaration, timestamp, file hash, AI classification or uploaded document is not by itself proof of ownership, permission, authenticity or legal compliance. Rights clearance is a scoped, evidence-backed review process with human escalation.

This contract applies to:
- audiovisual works, music, recordings, samples, photographs, illustrations and written works;
- games, software, code, mods, maps, builds and third-party assets;
- performances, likeness, image, voice, name and recordings;
- brand assets, trademarks, logos, product imagery and sponsored material;
- courses, presentations, user submissions and collaborative projects;
- generated or AI-assisted content, including source material and voice likeness.

## 2. Rights dimensions

A grant must never be represented by a single unqualified `has_rights=true` flag. Model and review at least:

- rightsholder / licensor identity and authority to grant;
- asset or work identity and version;
- contributor and performer roles, including co-authors and neighboring-rights holders where applicable;
- permitted acts: reproduce, adapt, edit, synchronize, perform, communicate, distribute, display, make available, sublicense and commercialize, as applicable;
- permitted media, product surfaces and technical formats;
- territory or country scope;
- start date, expiry date and renewal conditions;
- exclusivity, sublicensing and downstream distribution constraints;
- commercial use, advertising, sponsorship, monetization and paid access scope;
- attribution, moral-rights and credit requirements;
- restrictions, prohibited contexts and takedown/contact process;
- evidence references, reviewer decision, policy version and review timestamp.

The scope must be no broader than the evidence and agreement support. Missing, ambiguous, expired or contradictory scope fails closed for the affected use.

## 3. Asset and evidence model (logical only)

A future schema may need the following concepts; this is not migration-ready DDL:

- `rights_assets`: tenant/workspace scope, asset reference, immutable version/hash, asset type, source, creator declaration and status.
- `rights_parties`: party reference, role, verified identity state and authority evidence reference.
- `rights_grants`: asset/version, grantor, grantee, permitted acts, media, territory, term, commercial scope, restrictions and status.
- `rights_evidence`: evidence type, secure object reference, content hash, issuer/source, received time, reviewer and retention class.
- `rights_reviews`: reviewer, checklist version, evidence examined, decision, reason category, conditions and next-review date.
- `consent_receipts`: subject, purpose, media/voice scope, language, notice version, consent time, revocation route and status.
- `rights_incidents`: claim, affected asset/use, claimant, evidence, temporary restrictions, human decision, appeal and resolution.

Every record must have canonical tenant scope, actor attribution, timestamps, immutable audit history and least-privilege access. Evidence files must not be stored in public buckets or exposed by predictable URLs. Do not retain identity documents or contracts longer than the reviewed purpose and retention schedule requires.

## 4. Review lifecycle

Proposed state machine:

`DECLARED -> EVIDENCE_REQUIRED -> UNDER_REVIEW -> CLEARED_LIMITED | CLEARED -> EXPIRED | SUSPENDED | DISPUTED | REVOKED`

Rules:
- `DECLARED` records a creator assertion only; it is not publishable clearance.
- `EVIDENCE_REQUIRED` identifies missing or insufficient proof.
- `UNDER_REVIEW` requires an authorized reviewer and a versioned checklist.
- `CLEARED_LIMITED` permits only the explicitly reviewed acts, surfaces, territory, term and commercial scope.
- `CLEARED` is still bound to the exact asset version and recorded scope; it is not a blanket approval of future edits or derivatives.
- `EXPIRED` blocks new uses after expiry unless renewal is recorded.
- `SUSPENDED` blocks affected new uses while a material concern is investigated.
- `DISPUTED` routes to a human rights/trust workflow; do not infer guilt from a report.
- `REVOKED` prevents future uses to the extent required by the grant, law and reviewed transition policy. Existing buyer obligations, statutory retention and contractual wind-down must be handled explicitly.

Any material change to asset bytes/version, contributor, licence, territory, duration, monetization, advertising, voice treatment or distribution surface invalidates the relevant clearance and requires re-review.

## 5. Special categories

### Music and audiovisual

Review composition, master recording, samples, synchronization, performance, neighboring rights, collective-management requirements and any embedded third-party material separately where applicable. A creator's ownership of a recording does not automatically clear every composition or sample within it.

### Image, voice and performance

Record purpose-specific permissions for capture, editing, publication, replay, advertising, translation, synthetic transformation and commercial exploitation. A permission for one purpose must not be silently reused for another.

### Minors

Use age-appropriate defaults, guardian/representative authorization where legally required, purpose limitation, restricted visibility and a heightened human review path. Do not expose a minor's personal details in public rights metadata.

### AI-generated and AI-assisted material

Record relevant tool/provider, source-material declarations, human contributions, licence constraints and voice/likeness permissions. A provenance hash can help identify a version but does not prove that the input material was lawful or that output rights are exclusive.

### Brands and sponsorship

Require evidence of authority to use marks and product imagery, plus disclosure/review of sponsorship, advertising and endorsement obligations. A platform listing is not an endorsement or verification of the brand.

## 6. Publication and commerce gates

Before an asset is published, streamed, sold, replayed, licensed or used in advertising:
1. Resolve the authenticated actor and canonical tenant/workspace membership server-side.
2. Resolve the exact asset version and all material embedded assets.
3. Match the requested action, surface, territory, term and commercial context to an active grant.
4. Check expiry, restrictions, revocation, disputes and pending takedowns.
5. Check performer/voice/image consent where applicable.
6. Apply age, safety, moderation and jurisdiction-specific review gates.
7. Record the decision, policy version, reviewer/system actor and audit correlation ID.
8. Re-check clearance at publication and at scheduled/renewed use; do not trust stale client state.

A failed or ambiguous check must block the affected use and return a stable, non-disclosing error. It must not silently downgrade into a broader licence or assume fair use/exception eligibility.

## 7. Claims, takedowns and appeals

- Provide a documented notice channel and required claim information.
- A report creates a case; it is not an automatic finding of infringement.
- Apply proportionate, scoped interim restrictions where risk and policy justify them.
- Preserve relevant evidence securely, minimize access and document chain of custody.
- Notify affected parties where lawful and safe; protect reporter privacy.
- Provide human review, reason categories and an appeal path.
- Track deadlines and applicable jurisdictional process.
- Reinstate only after an authorized decision and re-check of all affected surfaces.
- Repeated or abusive claims require their own review; do not let an agent issue irreversible sanctions.

NEXUS SUPRA and ÉLÉNA may identify missing fields, summarize evidence and recommend escalation. They cannot decide ownership, determine infringement, issue legal opinions, sign licences, suppress appeals or make binding takedown decisions.

## 8. Privacy, security and retention

- Separate public metadata from confidential evidence and personal data.
- Enforce tenant and resource authorization on every read, write, download and review action.
- Use short-lived, scoped access to evidence; no public object URLs.
- Encrypt evidence in transit and at rest with managed key controls.
- Log access and decisions without copying contract contents, identity documents or sensitive media into general logs.
- Define retention/deletion schedules by evidence category, legal hold and jurisdiction.
- Support correction and revocation workflows without destroying audit facts that must lawfully be retained.
- Rate-limit claim submission and protect against enumeration, malware, oversized uploads and malicious document content.
- Scan uploads in an isolated pipeline before any processing or preview.

## 9. Required tests

### Scope and authorization
- Tenant A cannot enumerate or download Tenant B assets, grants, consent receipts or evidence.
- A collaborator cannot grant rights beyond their delegated authority.
- A grant for one territory, term, medium or use cannot authorize another.
- Expired, revoked, suspended or disputed grants block the affected new use.
- Client-supplied tenant, reviewer, rightsholder, clearance state or evidence status is ignored/rejected.

### Versioning and lifecycle
- Asset mutation invalidates clearance for the old version only according to explicit version policy and prevents unreviewed new-version publication.
- Duplicate evidence/claim events are idempotent.
- Concurrent review transitions cannot bypass the required reviewer or state.
- Revocation and expiry are enforced at publication and playback/access time where required.
- A limited grant never becomes a blanket grant through serialization or UI defaults.

### Claims and privacy
- Unauthorized evidence downloads fail; access is audited.
- Claim reports do not automatically establish infringement.
- Appeals preserve the original decision and evidence trail.
- Logs and public API responses contain no confidential evidence or unnecessary personal data.
- Malicious, oversized and unsupported uploads fail safely.

## 10. Implementation gates

1. Confirm canonical tenant/auth and workspace membership model.
2. Map applicable existing asset, document, consent and audit schemas; do not create duplicate stores before lineage review.
3. Obtain jurisdiction-specific legal review of rights categories, notice/takedown, consumer terms, privacy, minors and retention.
4. Define authorized reviewer roles, escalation and appeal operations.
5. Implement read-only rights status only after identity and tenant scope are proven.
6. Add synthetic-data isolation, lifecycle, expiry, revocation and evidence-access tests.
7. Qualify private evidence storage, malware scanning, encryption, backup/restore and retention.
8. Approve an isolated Preview pilot against an exact commit before any real evidence is processed.

No real contracts, identity documents, payment data, D1 migration, R2 operation, production publishing or production deployment are authorized by this proposal.

## 11. Non-goals

This contract does not:
- certify ownership or legal compliance;
- provide legal advice or replace qualified rights review;
- presume a licence from upload, purchase, timestamp, hash or creator declaration;
- authorize voice cloning, biometric inference or synthetic likeness;
- authorize automatic takedowns, permanent bans, contract signature or financial action;
- create a production rights-management system or evidence vault.
