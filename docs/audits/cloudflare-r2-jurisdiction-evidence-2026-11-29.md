# PROCHÉLIA — Cloudflare R2/D1 jurisdiction audit evidence

**Audit date:** 2026-11-29  
**Scope:** Read-only Cloudflare API inventory. No resource modified, created, deleted, deployed, or uploaded.  
**Account:** `f2a79e9fa41566a8ec80fb24c02c60eb`

## Observed facts

### D1 Preview
- Name: `prochelia-preview-eu-2026-11-17`
- UUID: `e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`
- Cloudflare API reports `jurisdiction: eu`.
- This exact name/UUID/jurisdiction match was confirmed by the read-only D1 list.

### R2 buckets
Cloudflare API bucket detail reports **jurisdiction: default** for all of these, despite EU wording in bucket names and the `WEUR` location hint:

| Bucket | API location | API jurisdiction | Objects visible in inventory | Lock rules |
|---|---|---|---|---|
| `prochelia-preview-backups` | WEUR | default | Not queried | [] |
| `prochelia-preview-backups-eu` | WEUR | default | Not queried | [] |
| `prochelia-preview-backups-eu-locked` | WEUR | default | Empty (list returned []) | [] |
| `prochelia-production-backups-eu` | WEUR | default | Not queried | [] |

The `prochelia-preview-backups-eu-locked` bucket has no objects at audit time and its R2 Object Lock rules endpoint returned an empty rule list. The suffix “locked” therefore does not constitute evidence of an active lock policy.

## Restore-evidence check — P0 / NO-GO

A read-only inventory of named restore-validation D1 databases was performed. The database `prochelia-r2-restore-validation-2026-11-18` contains only Cloudflare's `_cf_KV` table (0 application tables). The older `prochelia-r2-restore-validation-2026-11` contains 94 application tables and a `d1_migrations` registry with 23 entries, but this alone does not prove it was restored from a verified R2 backup: no object was present in the inspected `prochelia-preview-backups-eu-locked` bucket, and the source backup checksum/restore record was not verified. Two similarly named production-restore-test DBs contain 36 and 45 application tables respectively; their names/table counts are not proof of successful backup restoration. Read-only SQL checks returned `changed_db: false`.

**Conclusion:** keep restore validation NO-GO until a specific encrypted backup object, SHA-256 evidence, restore operation, SQLite integrity, migration parity, and application-level checks are linked together in one recorded test.

## Critical finding — P0 / NO-GO

**EU bucket names and the `WEUR` location are not equivalent to the R2 EU jurisdiction restriction.** The API inventory returned `jurisdiction: default` for the four listed buckets. Do not upload sensitive or regulated Preview backup data to these buckets as an EU-jurisdictional guarantee until the destination is explicitly created and verified with `jurisdiction: eu`.

Cloudflare documents that jurisdictional restrictions guarantee storage within the specified jurisdiction, that the EU is supported, and that jurisdiction cannot be changed after bucket creation:
- API bucket model: https://developers.cloudflare.com/api/resources/r2/
- Create bucket jurisdiction parameter: https://developers.cloudflare.com/api/resources/r2/subresources/buckets/methods/create/
- Data location and jurisdiction restrictions: https://developers.cloudflare.com/r2/reference/data-location/

## Required remediation (human approval required for provisioning)

Cloudflare's current API schema explicitly separates the bucket location hint (request body `locationHint`, e.g. `weur`) from the jurisdiction restriction (request header `cf-r2-jurisdiction`, enum includes `eu`). The header is the setting that establishes the jurisdiction guarantee. The create-bucket endpoint requires the `Workers R2 Storage Write` permission. Do not use a location hint as a substitute.

1. Review the existing bucket inventory and retention/ownership policy; do not delete or repurpose buckets automatically.
2. Authorize a dedicated **new** Preview backup bucket with explicit `eu` jurisdiction (not merely WEUR location hint).
3. Create it through the reviewed, gated provisioning workflow only; capture API response and verify `jurisdiction: eu` via GET.
4. Confirm the jurisdiction-specific R2 endpoint, Worker binding/configuration, and access token resource scope are correct.
5. Configure/verify retention and immutability controls according to approved backup policy; empty lock rules are not evidence of protection.
6. Perform a harmless test object round-trip only after approval, then run encrypted D1 backup and checksum validation.
7. Restore the backup into a disposable, isolated EU D1; verify SQLite integrity, schema/migration registry, and application-level checks. Keep the test DB isolated and document its disposal separately with authorization.
8. Record evidence, operator, UTC time, source/destination IDs, checksums, and final acceptance.

## Gates

- **R2 EU provisioning:** BLOCKED — requires explicit human authorization.
- **Backup upload:** NO-GO — bucket jurisdiction is not verified EU.
- **Restore proof:** NO-GO — no backup object currently observed in the inspected bucket.
- **Production:** NO-GO — no Production changes or financial activation.

