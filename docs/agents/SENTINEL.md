# SENTINEL BELYBUZ — fondation défensive

## Statut
Cette PR fournit uniquement un contrat de permissions défensives et ses tests. SENTINEL n'est pas encore un agent déployé, ne surveille aucun système en continu et ne constitue pas un DPO, un juriste, un service SOC ni une certification de conformité.

## Principes de sécurité
- Refus par défaut ; Preview uniquement.
- Lecture limitée aux métadonnées GitHub des deux dépôts BELYBUZ autorisés et aux métadonnées/agrégats des Workers Preview explicitement listés.
- Frontend strictement en lecture seule.
- Aucun accès aux données clients, intervenants, paiements, dossiers, secrets, clés privées, journaux bruts ou exports métier.
- Aucune action sur Production, aucune fusion, aucun déploiement, aucune migration, aucun changement de permission ou de secret.
- Aucun remboursement, versement, transfert de fonds, verrouillage de compte ou modification de compte.
- Aucun engagement juridique, visa DPO ou certification de conformité par l'agent.
- Les seules écritures permises par la politique sont internes : création d'un constat de sécurité borné et ajout d'un événement d'audit. Elles ne sont pas encore raccordées à un stockage/runtime.

## Contrat de politique
Fichier : `src/sentinel/policy.js`.

Actions de lecture autorisées :
- `read_repository_metadata`
- `read_ci_status`
- `read_preview_worker_metadata`
- `read_preview_security_aggregates`

Actions internes prévues :
- `record_security_finding`
- `append_sentinel_audit_event`

Tout autre nom d'action est refusé. Les constats limitent sévérité, catégorie, longueur, références d'évidence et filtrent les motifs de secrets/données personnelles. Les événements d'audit n'acceptent pas de charge utile arbitraire.

## Limites et prochaines étapes
1. Cartographier les sources réellement disponibles et les limites de couverture, sans accès aux données métier.
2. Concevoir un runtime Preview isolé avec heartbeat, queue, reprise, kill switch et journal append-only.
3. Définir alerting/escalade humaine avec un fournisseur approuvé ; aucun canal d'alerte n'est connecté actuellement.
4. Ajouter tests d'isolation, injection de prompt, falsification d'évidence, rétention, reprise et restauration.
5. Obtenir revue indépendante cybersécurité, validation DPO/RGPD et avis juridique France/UE/Algérie.
6. Mesurer la disponibilité réelle avant toute affirmation H24/7.

Production reste NO-GO. Toute activation Preview, liaison de secrets, migration ou déploiement doit faire l'objet d'une autorisation distincte et d'une revue.


## Trusted runtime boundary for internal writes

A caller-supplied `actor: "sentinel"` field is not authentication and must never authorize a finding or audit write. `evaluateSentinelAction(input, trustedContext)` now requires the private runtime adapter to supply `trustedContext.authenticatedService === "sentinel-runtime"`; the context must be constructed only after authenticating the private service invocation and must never be copied from an HTTP request. Caller-controlled `actor` fields are rejected as unexpected input. This remains a policy contract: until the private adapter exists, there is no deployed or authenticated SENTINEL writer.


## Internal writes remain hard-disabled

The policy now uses a module-private `WeakSet` of trusted runtime capabilities. No capability factory or runtime adapter is exported or present, so even a caller-supplied object claiming `authenticatedService: "sentinel-runtime"` cannot authorize a finding or audit write. Internal writes therefore remain denied until a separately reviewed private adapter is implemented and can register an authenticated capability without accepting caller-controlled identity. This is intentionally fail-closed; the current tests assert that all plain-object claims are rejected.


## Runtime ledger candidate — 2026-12-28

The branch now contains `src/sentinel/runtime.js`, a private Durable Object candidate for Preview-only internal telemetry:
- Bearer authentication requires a separately provisioned `SENTINEL_RUNTIME_TOKEN` of at least 32 characters. Missing configuration fails closed.
- The only accepted events are bounded heartbeat metadata, sanitized security findings, and constrained audit events.
- Payload size is capped at 8 KiB; unknown fields, raw logs, customer payloads, secrets, and obvious personal identifiers are rejected.
- Events are stored in a SQLite ledger with unique event IDs, payload SHA-256, idempotent exact replay, conflict rejection, and database triggers preventing UPDATE/DELETE.
- Health output contains aggregate event counts only.

The pure envelope validation tests are added to the V7 security workflow. This is still a candidate module: it is exported only by the isolated `src/sentinel-preview-entry.js` test entrypoint, not by the active Preview Worker configuration. The dedicated `vitest.sentinel.config.mjs` and `wrangler.sentinel-test.jsonc` exercise a SQLite Durable Object in Cloudflare workerd, including authenticated HTTP calls, persistence on the same DO ID, idempotent replay, conflict handling, concurrent retries and bounded input rejection. This does not register a binding or migration in the deployed Preview Worker, provision a real secret, or constitute live Preview acceptance. Therefore it is not active monitoring, alerting, or an availability guarantee. Keep Preview activation blocked until independent review, active Preview binding/migration review, secret provisioning, and authenticated acceptance tests against the deployed Preview Worker are completed.


## Runtime ledger test coverage — 2026-12-28

`tests/sentinel-runtime-do.test.mjs` now exercises the Durable Object class against Node's built-in SQLite engine and a minimal storage/context adapter. It checks bearer authentication, schema initialization, persistence across class instances sharing the same SQLite database, exact replay idempotency, conflicting event IDs, aggregate health output, append-only triggers, method/content-type validation, malformed JSON, and the 8 KiB limit.

This is a deterministic Node SQLite adapter test, not a Cloudflare workerd or live Durable Object acceptance test. It complements the dedicated workerd suite documented below; neither test proves active Preview binding availability, provisioned secrets, remote persistence, alert delivery, monitoring coverage, or production readiness.


## Cloudflare workerd test suite — 2026-12-28

The isolated workerd suite is defined by `tests/workerd/sentinel-runtime.test.mjs`, `vitest.sentinel.config.mjs`, and `wrangler.sentinel-test.jsonc`. It uses a test-only token and a test-only SQLite Durable Object binding. The test entrypoint exports the class without changing the active Preview or Production Worker entrypoint. A successful workerd run proves compatibility within that isolated test configuration only; it does not prove deployment, active Preview wiring, secret provisioning, alert delivery, monitoring coverage, or production readiness.
