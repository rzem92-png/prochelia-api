# BELYBUZ — inventaire initial des ressources et frontières tenant

Date de l'audit : 2026-12-02  
Périmètre : inventaire conservé et consolidé dans le successeur clean-main #739, avec hard-stops, contrôles d’intégrité et chaîne Preview canonique.  
Statut : inventaire initial, non exhaustif ; aucun accès D1 distant, aucune migration, aucun déploiement.

## Décision de sécurité

## Garde supplémentaire sur les relations héritées

Lorsqu'une table `PARENT_INHERITED` conserve aussi sa propre colonne tenant, un FK séparé vers `tenants` et un FK simple vers `parent.id` ne suffisent pas : ils permettent à un enfant d'indiquer un tenant différent de celui de son parent. Le préflight exige désormais une clé unique parent et un FK composite `(child_parent_fk, child_tenant_id) -> (parent.id, parent.tenant_id)`. Les tables qui n'ont pas de tenant redondant héritent toujours exclusivement de leur parent validé.


**NO-GO pour l'activation des routes métier multi-tenant.** Le helper `src/tenant-resource-authorization.js` fournit un contrat de lecture scoped, mais il n'est pas branché sur les routes métier. Le schéma historique comporte de nombreuses tables sans `tenant_id` et plusieurs identifiants de propriétaire sont transmis dans le corps des requêtes. Il est donc interdit de déduire le tenant d'un `client_id`, `company_id`, `mission_id` ou `user_id` fourni par le client HTTP.

## Ressources confirmées dans les migrations consultées

| Domaine | Tables | Propriété actuellement observable | Risque / décision |
|---|---|---|---|
| Comptes B2C/B2B | `clients`, `intervenants`, `business_profiles` | `clients.user_id`, `intervenants.user_id`, `business_profiles.owner_user_id` | Identité utilisateur existante, mais pas de lien tenant universel démontré. Ne pas convertir automatiquement owner_user_id en tenant_id. |
| Missions et planification | `missions`, `disponibilites`, `prestations`, `tarifs` | `missions.client_id`, `missions.intervenant_id`, `prestation_id`; disponibilités par intervenant | Ressources multi-acteurs. Tenant à établir par relation métier validée, pas par l'acteur demandeur seul. Catalogue prestations/tarifs potentiellement global ou segmenté : décision produit requise. |
| Paiements historiques | `paiements`, `payment_accounts`, `wallets`, `payment_transactions`, `payout_requests`, `payment_webhook_events`, `payment_disputes`, `payment_reconciliation`, `payment_audit`, `payment_wallet_ledger` | Mission, utilisateur, client, intervenant, wallet ; aucun tenant_id explicite dans le schéma consulté | Critique. Le ledger, les wallets et les transactions nécessitent une cartographie de propriété et une réconciliation historique avant tout tenant scope ou activation. |
| Documents et évaluations | `documents`, `evaluations` | Documents par `user_id`; évaluations par mission/auteur/cible | Données personnelles. Hériter du tenant seulement via une relation parent validée et vérifier l'accès de l'auteur/cible. |
| Incidents / qualité | `conflits`, `quality_events`, `operational_cases`, `complaints`, `case_actions` | Mission/client/company/intervenant, parfois aucun propriétaire direct | Critique. Une plainte ou un conflit doit être relié à un parent autorisé ; les identifiants reçus ne prouvent jamais la propriété. |
| Finance / comptabilité | `finance_workspace_entries`, `finance_export_log`, `finance_resolution_cases`, `accounting_ledger`, `business_expenses`, `finance_forecasts` | Utilisateur, références polymorphes, ou aucun propriétaire | Critique. Les références polymorphes ne constituent pas une frontière tenant. Export bloqué tant que l'ensemble des lignes n'est pas prouvé scoped. |
| Commercial / recrutement | `commercial_prospects`, `commercial_tasks`, `b2b_leads`, `recruitment_candidates`, `recruitment_tasks`, `sales_results` | Certaines tâches ont company/client ; prospects/candidats et résultats sans tenant explicite | Risque de fuite inter-entreprises et de données candidats. Définir tenant organisationnel et règles de confidentialité avant exposition. |
| Fidélité / opérations | `loyalty_events`, `loyalty_balances`, `action_outbox`, `notification_outbox`, `copilot_briefings`, `copilot_log`, `activity_journal`, `compliance_events` | client/company parfois nullable ; outbox et journaux souvent sans tenant | À scoper via agrégat parent ou identifiant d'organisation explicite ; empêcher les tâches asynchrones de perdre le contexte tenant. |
| Configuration / catalogue | `platform_settings`, `pricing_policies`, `pricing_travel_policies`, `pricing_holidays`, `métier_catalog`, `metier_suggestions`, `pricing_quotes` | Configuration de plateforme, phase, client_type ou propriétaire utilisateur selon table | Classer explicitement GLOBAL vs TENANT. Ne pas ajouter tenant_id partout par défaut. |
| Sécurité / exécution | `idempotency_records`, `background_jobs`, `security_rate_limits`, `integration_registry`, `system_config_checks`, `system_checks` | Scope, bucket, type, integration_code ou aucun propriétaire | Les clés d'idempotence, jobs et limites doivent inclure le contexte approprié sans permettre collisions ni fuite de payload. |

## Preuves de routes à traiter

- La recherche du code de `src/index.js` a retrouvé une écriture de plainte qui prend `client_id`, `company_id` et `mission_id` depuis le corps HTTP avant insertion dans `complaints`. Cette route doit rester désactivée tant que le parent et le droit d'accès ne sont pas résolus depuis la session authentifiée.
- La même recherche a retrouvé une écriture de `quality_events` qui prend `mission_id`, `client_id`, `company_id` et `intervenant_id` depuis le corps HTTP. Tous ces champs doivent être recalculés côté serveur à partir d'une mission autorisée ; rejeter les discordances plutôt que faire confiance au payload.
- Le hardstop support/réclamations et le helper d’autorisation tenant restent des garde-fous distincts : l'existence du helper n'autorise pas à réactiver une route.

## Compléments de l'audit des écritures HTTP

La recherche ciblée des écritures dans `src/index.js` a confirmé d'autres chemins à auditer et à maintenir fermés jusqu'à preuve d'autorisation :

- `complaintCreate` exige un rôle, mais construit l'enregistrement `complaints` avec `client_type`, `client_id`, `company_id` et `mission_id` fournis par le corps HTTP. Le code fabrique ensuite une seconde requête vers `createOperationalCase` avec les mêmes identifiants. Le contrôle de rôle seul ne prouve pas l'accès à la mission ou à l'entreprise. La route de réclamation doit rester sous hardstop tant que la propriété n'est pas résolue côté serveur.
- `createOperationalCase` insère `client_id`, `company_id`, `intervenant_id` et `mission_id` depuis le corps HTTP dans `operational_cases`, puis journalise une recommandation. Les identifiants doivent être dérivés d'une ressource parent autorisée ; toute discordance doit être rejetée.
- La création de `quality_events` prend plusieurs identifiants métier du corps HTTP. Elle doit dériver les acteurs de la mission en base et contrôler que l'auteur est un participant autorisé.
- La création d'une entrée `finance_workspace_entries` lie correctement `user_id` à l'utilisateur authentifié dans l'extrait observé, mais accepte `reference_type` et `reference_id` du corps. Ces références doivent être validées par type, puis résolues dans un périmètre autorisé avant toute lecture, export ou agrégation.
- La création d'une transaction `payment_transactions` écrit `mission_id`, `client_id` et `intervenant_id` dans le ledger. Avant réouverture de la voie paiement, vérifier dans une transaction cohérente la mission, ses participants, son état, le montant, la devise et l'idempotence ; ne jamais faire confiance aux identifiants ou montants du client. Le verrouillage actuel des paiements reste obligatoire.

Ces constats proviennent d'extraits de recherche ciblés ; ils ne constituent pas une revue complète des fonctions, de leur ordre d'appel, ni de tous les contrôles d'authentification. Les workflows de hardstop existants doivent être conservés et les tests doivent couvrir les routes réelles, pas seulement les helpers.

## Conditions obligatoires avant toute migration de tenant

1. Extraire le schéma réel de chaque environnement depuis un backup chiffré vérifié ; comparer aux migrations canoniques et aux tables réellement présentes.
2. Produire pour chaque table un dictionnaire de données : clé primaire, clés étrangères réelles, propriétaire fonctionnel, sensibilité, cycle de vie, lectures, écritures, exports et jobs.
3. Classer chaque table : `GLOBAL`, `TENANT_OWNED`, `PARENT_INHERITED`, `USER_PRIVATE`, `PLATFORM_INTERNAL`. Toute table non classée reste inaccessible aux routes tenant.
4. Définir une règle déterministe de résolution du tenant pour les ressources multi-acteurs (missions, évaluations, conflits, paiements). Les cas ambigus ou multi-tenant doivent être mis en quarantaine, jamais attribués arbitrairement.
5. Écrire des rapports de préflight en lecture seule : lignes totales, propriétaires manquants, références orphelines, associations contradictoires, doublons, lignes sans tenant candidat et conflits entre tenants.
6. Concevoir les migrations additives et backfills dans une base SQLite jetable issue d'un backup ; imposer contraintes, index et triggers après résolution des anomalies. Aucun backfill distant avant approbation distincte.
7. Tester IDOR sur toutes les méthodes HTTP, lectures unitaires/listes, enfants, pièces jointes, exports, recherches, jobs, webhooks et actions asynchrones avec deux tenants et des utilisateurs multi-membres.
8. Réconcilier séparément l'historique financier et les paiements ; aucune activation de PSP, payout, wallet ou webhook avant preuves comptables et tests E2E authentifiés.

## Contrat d'intégration du helper

- Les noms de tables/colonnes et les relations parent-enfant doivent être des constantes du code serveur, jamais des valeurs de requête.
- `sessionId` et `userId` doivent provenir d'une authentification vérifiée, et non de paramètres arbitraires.
- Le tenant sélectionné et l'appartenance ACTIVE sont résolus dans la même requête SQL que la ressource.
- Les ressources enfants héritent du tenant depuis un parent dont la clé est unique et dont la relation est prouvée.
- Les refus, résultats D1 incomplets et erreurs doivent rester fermés ; aucun fallback vers une lecture non scoped.
- L'intégration doit remplacer la requête métier complète ; ajouter un contrôle scoped puis conserver une seconde requête non scoped est interdit.

## Sources de schéma consultées

- `migrations-preview-canonical/0001_core_business_schema.sql`
- `migrations-preview-canonical/0008_commercial_recruitment_schema.sql`
- `migrations-preview-canonical/0009_finance_workspace_schema.sql`
- `migrations-preview-canonical/0014_operational_schema.sql`
- `migrations-preview-canonical/0018_consolidated_business_schema.sql`
- `migrations/0005_payment_runtime_schema.sql`
- `src/tenant-resource-authorization.js`
- Extraits de recherche dans `src/index.js` pour les écritures `complaints` et `quality_events`.

**Limite de l'audit :** cette première passe identifie les familles de risques et des exemples de routes, mais ne constitue pas encore l'inventaire exhaustif de tous les endpoints ni une preuve de l'état réel des bases Preview/Production. Aucun changement de base ou de service n'a été effectué.


## Extension du hard-stop P0 — 02 décembre 2026

Les contrôles de containment ajoutés dans la branche consolidée couvrent également, avant toute lecture D1, authentification ou dispatch :

- Finance global : résumé.
- Tarification et promotion : devis, recommandation, création, liste et activation de promotions.
- Configuration stratégique : dashboard, changement de phase et suggestions de métiers.
- Répertoires de données personnelles : listes globales clients et intervenants.
- Opérations de sécurité privilégiées : approbation d'identité, préparation de sécurité mission et statut global.
- Copilot et données commerciales/recrutement : next-actions, création de prospect, fiche prospect, création de candidature et growth dashboard.

Chaque route renvoie 503 avec read_enabled=false, write_enabled=false et tenant_scoped=false ; les méthodes non autorisées renvoient 405 avec Allow. Les tests adversariaux couvrent les variantes de chemins et vérifient zéro instruction D1. Ces hard-stops ne remplacent pas les futures autorisations scoped : ils maintiennent les routes fermées jusqu'à preuve de propriété, finalité, base légale, minimisation, rétention, droits des personnes et IDOR E2E authentifiés.


## Extension du hard-stop P0 — audit et exécution globale

Quatre routes globales supplémentaires sont désormais fermées avant D1 et dispatch : traitement des jobs, audit final, contrôle de production et informations consolidées. Le worker ne lance aucun job, n'écrit aucun audit, n'exécute aucun contrôle global ni ne publie de statut agrégé sans contrat de tenant et d'autorité vérifié. Les alias encodés et variantes de chemins restent couverts par les tests zéro-D1.


## Runtime DDL closure — 02 décembre 2026

Les initialisateurs de schéma à la demande ont été remplacés par neuf contrôles de readiness strictement en lecture seule : public brand, commercial/recruitment, national continuity, strategic, operational, final hardening, consolidated, master complement et security. Ils vérifient les tables/colonnes attendues par sqlite_master/PRAGMA, échouent fermés sur absence de DB, table, colonne ou erreur SQL, et ne créent ni ne modifient de schéma.

Le Worker ne contient désormais aucun CREATE TABLE/INDEX, ALTER TABLE ni appel ensure*Schema au runtime. Les 37 migrations canoniques restent versionnées et SHA1SUMS-pinnées; les migrations ne sont pas appliquées à distance. Le contrôle de configuration expose les statuts de readiness et ne persiste les résultats internes que si le schéma final-hardening est déjà présent.

Les sauvegardes nationales et leur déclenchement Cron sont désactivés par défaut. BACKUP_AUTOMATION_ENABLED doit être explicitement autorisé avant tout run; les routes manuelles/états globaux restent hard-stoppés jusqu'à validation tenant, chiffrement, restauration et autorisation opérationnelle. Aucun backup, R2 write, job dispatch, audit write ou migration n'a été exécuté.


## Finance and backup safety closure — 02 décembre 2026

Le rôle global FINANCE est refusé. Les rôles GERANTE, ADMIN et SUPPORT sont également refusés tant que l'autorisation tenant/ressource n'est pas implémentée. Les lectures de paiements, ledger et payouts sous-jacentes utilisent uniquement l'identifiant de l'utilisateur propriétaire; la résolution d'un dossier finance exige les champs 'case_id' ET 'user_id'. Malgré ces garde-fous, toutes les routes finance restent hard-stoppées avant D1 tant que la réconciliation des appartenances et les tests IDOR multi-tenant ne sont pas validés.

Les curseurs de pagination sont liés au tenant et à l'utilisateur authentifiés; un curseur d'un autre contexte est rejeté avant lecture. Les tests couvrent également la révocation de session après logout et désactivation de compte.

La sauvegarde logique par lecture table-par-table LIMIT/OFFSET est déclarée **non prise en charge** : elle peut omettre ou dupliquer des lignes pendant les écritures concurrentes. runNationalBackup échoue immédiatement avec BACKUP_SNAPSHOT_UNSUPPORTED, sans D1 ni R2; les statuts n'annoncent plus d'automatisation ou de cohérence. Un fournisseur d'instantané/export cohérent et sa restauration isolée doivent être validés avant toute réactivation.


## Tenant invitation and creator evidence integrity — 02 décembre 2026

La migration Preview candidate 0032 complète les protections d'invitation :

- Une invitation PENDING ne peut contenir aucune preuve d'acceptation, de révocation ou d'expiration.
- Une transition ACCEPTED exige un utilisateur, une adresse correspondant à l'invitation (migration 0030), un horodatage valide postérieur à la création et non futur.
- Une transition REVOKED exige une preuve valide postérieure à la création et non future.
- Une transition EXPIRED exige une expiration valide, postérieure ou égale à l'échéance initiale et non future.
- Les preuves terminales sont immuables après la transition.
- L'identité du créateur du tenant est immuable.

Les protections d'invitation et de créateur auparavant proposées dans la branche historique #548 sont consolidées dans #739 ; ne pas intégrer séparément la variante #548 de la migration 0023. Les tests de migration couvrent les preuves futures, antérieures, malformées, les modifications terminales, les champs préremplis et le changement de créateur.

Cette migration reste une candidate Preview isolée : aucune migration D1 distante, activation de tenant, écriture Production ou autorisation financière n'est effectuée.


## Comptabilité tenant-scoped et preuves SUPRA append-only — 02 décembre 2026

Les migrations Preview canoniques 0033 à 0035 ajoutent une fondation comptable isolée par tenant et complètent les invariants d'audit :

- **0033 — ledger comptable tenant-scoped :** entités, comptes, journaux et lignes avec clés étrangères composites tenant/entity, montants entiers en centimes, idempotence tenant-scoped, création des journaux en DRAFT uniquement, validation de l'équilibre débit/crédit, contrepassation miroir exacte et immutabilité des journaux/lignes postés.
- **0034 — SUPRA append-only :** interdiction de modifier/supprimer les événements racine `supra_audit_events` et de supprimer les demandes d'approbation `supra_approval_requests`.
- **0035 — devise de base comptable :** chaque journal doit utiliser la devise de base de son entité au moment de l'insertion, de toute modification de tenant/entity/devise et du passage DRAFT → POSTED. La conversion FX n'étant pas prise en charge, les écritures en devise étrangère sont refusées au niveau SQL, même si un futur writer contourne le précontrôle applicatif.

Les empreintes Git des trois migrations sont présentes dans `migrations-preview-canonical/SHA1SUMS`. La suite SQLite isolée applique les 37 migrations depuis une base vide, rejoue les migrations finales, vérifie les contraintes tenant/comptables/SUPRA et `foreign_key_check=0`. Des tests directs refusent l'insertion, la modification et la validation d'un journal dont la devise ne correspond pas à la devise de base.

Cette chaîne reste une candidate Preview isolée. Le module `src/accounting-api.js` demeure non monté dans le routeur de production. Aucun journal réel, paiement, transfert, payout, migration D1 distante, écriture Production ou déploiement n'est autorisé. L'acceptation indépendante comptable, la réconciliation des propriétaires historiques, les tests IDOR authentifiés à deux tenants et les autres gates de release restent obligatoires.


## Accounting journal actor authority — migration 0036

The Preview candidate migration 0036 adds database-level actor checks to the tenant-scoped accounting journal:

- A journal creator must be an ACTIVE OWNER, ADMIN or BILLING membership in the same tenant at insertion.
- Changes to a draft journal's tenant or creator must continue to resolve to an ACTIVE OWNER, ADMIN or BILLING membership in that tenant.
- Posting must be performed by a distinct active OWNER or ADMIN membership in the same tenant. The existing segregation-of-duties guard still rejects self-approval.
- A user row alone, a membership in another tenant, a MEMBER role or a revoked/suspended membership is insufficient.

The accounting API role allowlist now matches the canonical tenant membership vocabulary: OWNER/ADMIN/MANAGER/BILLING/VIEWER for reads; OWNER/ADMIN/BILLING for draft writes; OWNER/ADMIN for posting. MEMBER is not granted accounting access, and FINANCE/READ_ONLY are not tenant membership roles in migration 0023 and are rejected.

The candidate accounting module also rejects unsuccessful or malformed D1 `.all()` results rather than representing them as successful empty lists. Database read exceptions are converted to generic retryable 503 responses with read/write disabled. The module remains unmounted; these checks do not authorize route activation or money movement.

Migration 0036 is included in `migrations-preview-canonical/SHA1SUMS` and the isolated SQLite migration suite. No remote D1 migration or Production write has occurred.


The same migration replaces the posted-only reversal uniqueness rule with a unique partial index on every non-null `reversal_of_journal_id`, so a second DRAFT or POSTED reversal intent cannot be created for the same original journal. Before applying this index to any non-empty snapshot, run `scripts/audit-accounting-reversal-intents.py` against an approved local read-only snapshot. The preflight emits aggregate counts only, rejects duplicate DRAFT/POSTED intents and orphan/cross-tenant/entity/currency/source mismatches, and never prints row values. It is not a migration or release authorization.

## ORBIT request lifecycle transition preflight — CB-004

`src/belybuz/orbit/tool-request-lifecycle-transition-preflight.js` is a pure, non-mutating transition candidate gate. It validates the server-controlled status graph, expected/current version, tenant and owner binding, actor role and provided authentication/revocation freshness, evidence fingerprints, independent release reviewer/approver identities and release-evidence freshness. Existing action records can only produce a non-disclosing replay candidate. The module explicitly reports that lookup/absence verification, CAS, persistence, cancellation, publication, release approval and execution have not occurred. Atomic CAS, trusted identity resolution, event-ledger persistence, cancellation/revocation and race tests remain integration requirements.

## Creator-data-rights outbox source-attestation metadata preflight — CB-007

`src/belybuz/orbit/creator-data-rights-outbox-source-attestation-preflight.js` accepts only an exact plain-object metadata shape, binds tenant/event/consumer, requires the Ed25519 algorithm label and a canonical unpadded base64url representation of a 64-byte signature (86 characters), and enforces a maximum five-minute validity interval with 30-second future skew. This is **encoding and metadata validation only**: it does not verify the Ed25519 signature, key trust, issuer authorization, source authority or payload/signature binding. It returns no attestation bytes and never mutates, dispatches or authorizes execution.


## ORBIT tool-request intake preflight — CB-004

`src/belybuz/orbit/tool-request-intake-preflight.js` validates a bounded, normalized request-text candidate, creator/tenant/purpose binding, allowlisted input mode and reuse-consent value, context and constraint bounds, supplied actor freshness, a bounded quota snapshot, cooldown and idempotency-record scope. Context labels and constraints are NFKC-normalized and trimmed; blank values, control characters and normalized duplicate constraints reject.

The request text and voice transcript remain untrusted data and are never treated as agent instructions. A same-key/same-fingerprint record is only a non-disclosing replay candidate; an absent record is not verified. The module does not reserve quota, persist a request, invoke an agent, build code or execute a tool. Server-trusted identity/quota reads, atomic reservation and idempotency, rate limiting, retention, withdrawal/revocation and tenant-isolation E2E remain integration requirements.


## Accounting actor authority snapshot audit — 02 décembre 2026

'scripts/audit-accounting-actor-authority.py' is a read-only preflight for an approved local SQLite/D1 snapshot. It checks historical journal creators against an active user and ACTIVE same-tenant OWNER/ADMIN/BILLING membership; posted journals against an active same-tenant OWNER/ADMIN poster; distinct creator/poster separation of duties; valid non-future posting timestamps; DRAFT rows without posting evidence; and known journal states only.

The report emits aggregate counts and boolean gates only; it never emits tenant, user or journal identifiers. It opens the snapshot with SQLite mode=ro, enables PRAGMA query_only=ON, and runs inside a read transaction. Five tests cover a clean snapshot, inactive/unmembered creators, invalid/self/inactive/future posting actors, malformed DRAFT/status evidence, missing schema and unchanged file hash.

The BELYBUZ workflow now path-filters and executes both accounting snapshot audit suites, including the existing reversal-intent audit that had previously been present in the repository but not invoked by this workflow. These scripts operate only on local test/snapshot files; they do not connect to D1, apply migration 0036, enable accounting routes or authorize finance.
