# BELYBUZ — inventaire initial des ressources et frontières tenant

Date de l'audit : 2026-12-02  
Périmètre : inventaire issu de la chaîne tenant clean-main #719/#721, maintenant regroupée avec les hard-stops et contrôles d’intégrité dans la branche consolidée #724.  
Statut : inventaire initial, non exhaustif ; aucun accès D1 distant, aucune migration, aucun déploiement.

## Décision de sécurité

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


## Extension P0 — tâches asynchrones et diagnostics globaux — 02 décembre 2026

Quatre routes supplémentaires restent fermées dans le même pré-dispatch normalisé :

- `POST /api/jobs/process` : le processeur global de tâches peut déclencher indirectement des opérations privilégiées. Aucun job ne doit être traité sans tenant, acteur vérifié, type d'action explicitement autorisé, lease tenant-scoped, clé d'idempotence et contrôle anti-rejeu.
- `GET /api/system/final-audit` et `GET /api/system/production-check` : ces diagnostics agrègent des informations de configuration et de sécurité à l'échelle de la plateforme. L'authentification par rôle ne remplace pas une politique d'accès, de minimisation et de journalisation dédiée.
- `GET /api/consolidated/info` : le handler historique peut appeler `ensureConsolidatedSchema` avant de répondre ; la route doit donc être arrêtée avant toute préparation de schéma ou requête D1.

Les méthodes non autorisées renvoient 405 avec `Allow`. Les routes autorisées par leur contrat historique renvoient 503 avec `read_enabled=false`, `write_enabled=false` et `tenant_scoped=false`, avant D1, le rate limiter, le middleware d'authentification ou le dispatch. Les variantes encodées, double-encodées, à segments répétés ou à segments `.`/`..` sont testées et doivent conserver le même hard-stop ; les tests vérifient zéro instruction D1.

La réouverture exige une matrice d'autorisation par type de job/diagnostic, une résolution tenant depuis une identité authentifiée et un parent métier validé, des leases et transitions atomiques, des actions allowlistées, des résultats bornés, une journalisation d'acteur immuable, une rétention documentée et des tests IDOR multi-tenant. Aucune exécution de job, migration distante, écriture de production ou activation de paiement n'est autorisée par ce candidat.


## Contrôle CI et traçabilité du candidat

Les modifications de cette passe sont couvertes par des workflows PR qui checkoutent explicitement le SHA de la tête de PR avec `persist-credentials: false`. Le test de hard-stop opérationnel est inclus dans les filtres de chemins Worker et migration SQL, et le document d'inventaire déclenche le workflow BELYBUZ. La normalisation de chemin est centralisée dans `src/canonical-route-path.js` et partagée entre le pré-dispatch et le limiteur HMAC. La migration SQL est vérifiée dans SQLite isolé ; la validation Wrangler utilise exclusivement `--dry-run`. Ces contrôles ne constituent ni un déploiement Preview, ni une migration distante, ni une preuve de validation Production.


## Matrice exhaustive des hard-stops pré-dispatch — 02 décembre 2026

**Périmètre exact du candidat : 44 routes**, réparties entre quatre routes support/réclamation et quarante routes opérationnelles, financières, commerciales, de sécurité et de diagnostic. Cette matrice décrit les preuves à produire avant une future réouverture ; elle ne confère aucune autorisation.

| Domaine | Route | Méthode | Preuve obligatoire avant réouverture |
|---|---|---:|---|
| Réclamations | `/api/complaints` | POST | Session vérifiée ; mission et client résolus depuis la base ; participant autorisé ; aucun identifiant propriétaire accepté comme preuve depuis le corps. |
| Support | `/api/support/cases` | GET, POST | Lecture et création limitées au tenant du parent ; liste bornée ; création liée à une mission/case autorisée. |
| Support | `/api/support/cases/resolve` | POST | Case relue dans le tenant actif ; rôle d'approbation et fraîcheur d'autorité ; transition CAS atomique. |
| Support | `/api/support/dashboard` | GET | Agrégation tenant-scoped ; aucune statistique globale ni fuite par filtres/cursors. |
| Opérations | `/api/cases` | POST | Parent mission/incident résolu côté serveur ; participants recalculés ; idempotence tenant-scoped. |
| Opérations | `/api/cases/approve` | POST | Case et approbateur liés au même tenant ; quorum, séparation des rôles et anti-rejeu. |
| Opérations | `/api/ops/dashboard` | GET | Agrégats bornés sur les cases du tenant actif ; filtres et pagination scoped en SQL. |
| Journal | `/api/journal` | GET | Événements liés à un tenant ou à un parent autorisé ; minimisation et rétention définies. |
| Exécution | `/api/ops/case/execute` | POST | Action allowlistée ; case/mission tenant-scoped ; acteur, lease, idempotence et transition atomique. |
| Outbox | `/api/ops/outbox/process` | POST | Aucun dispatch global ; lease et claim CAS tenant-scoped ; approval quorum, retry guard, replay protection et destination allowlistée. |
| Copilot | `/api/copilot/briefing` | GET | Briefing calculé sur les seules ressources du tenant ; finalité, minimisation et provenance des données. |
| Clients | `/api/clients/score` | POST | Score rattaché à un client autorisé ; signaux et résultats bornés ; aucune agrégation inter-tenant. |
| Fidélité | `/api/loyalty/update` | POST | Ledger de fidélité atomique ; client et campagne résolus dans le tenant ; idempotence et anti-double-crédit. |
| Qualité | `/api/quality` | POST | Mission, auteur et participants résolus en base ; rejet de toute discordance avec le payload. |
| Capacité | `/api/capacity/dashboard` | GET | Disponibilités des intervenants du tenant ; aucune énumération globale ni donnée personnelle inutile. |
| Finance | `/api/finance/forecast` | POST | Sources comptables tenant-scoped ; hypothèses explicites ; aucun montant ou propriétaire accepté sans validation serveur. |
| Audit plateforme | `/api/system/audit` | GET | Autorité plateforme dédiée, sortie minimisée, lecture seule et journalisation d'accès sans mutation métier. |
| Finance | `/api/finance/dashboard` | GET | Ledger et agrégats tenant-scoped ; rôles finance explicites ; aucun fallback global. |
| Finance | `/api/finance/export` | GET | Export borné et audité ; chaque ligne prouvée scoped ; contrôles de réidentification, rétention et droits d'accès. |
| Finance | `/api/finance/entry` | POST | Référence typée résolue côté serveur ; écriture atomique au ledger ; montant/devise calculés et validés. |
| Finance | `/api/finance/problem` | POST | Litige rattaché à une transaction/mission autorisée ; preuve, acteur et idempotence. |
| Finance | `/api/finance/problem/resolve` | POST | Résolution séparée de la création ; autorité fraîche, approbation et transition atomique. |
| Finance | `/api/finance/summary` | GET | Agrégation limitée au tenant ; aucune donnée plateforme ou d'un autre compte. |
| Tarification | `/api/pricing/quote` | POST | Politique classée GLOBAL ou TENANT_OWNED ; client, zone, taxes et devise résolus côté serveur. |
| Promotions | `/api/strategic/promotions/recommend` | POST | Signaux limités au tenant ou explicitement globaux ; finalité et provenance documentées. |
| Promotions | `/api/strategic/promotions` | GET, POST | Lecture/création avec propriétaire explicite ; règles de visibilité et dates bornées. |
| Promotions | `/api/strategic/promotions/activate` | POST | Activation réservée à l'autorité propriétaire ; état, période et budget vérifiés en transaction. |
| Stratégie | `/api/strategic/dashboard` | GET | KPI classés GLOBAL/TENANT_OWNED ; aucun mélange implicite des tenants. |
| Configuration | `/api/settings/phase` | POST | Configuration plateforme distincte des paramètres tenant ; rôle plateforme, historique et approbation. |
| Catalogue | `/api/metiers/suggest` | POST | Catalogue explicitement global ou suggestion tenant-scoped ; aucune donnée d'un autre client. |
| Répertoire | `/api/clients` | GET | Recherche tenant-scoped ; champs minimisés ; pagination bornée et résistance à l'énumération. |
| Répertoire | `/api/intervenants` | GET | Intervenants liés au tenant et aux missions autorisées ; minimisation des coordonnées et profils. |
| Sécurité identité | `/api/security/identity/approve` | POST | Identité, vérificateur, tenant et preuve d'approbation liés ; séparation des tâches et audit append-only. |
| Sécurité mission | `/api/security/mission/prepare` | POST | Mission et participants vérifiés ; contrôles de sécurité calculés côté serveur ; aucun IDOR. |
| Sécurité | `/api/security/status` | GET | État limité au tenant ou au périmètre plateforme autorisé ; aucune fuite de configuration/secrets. |
| Copilot | `/api/copilot/next-actions` | GET | Actions dérivées des ressources visibles ; provenance, finalité et autorisation réévaluées à l'exécution. |
| Commercial | `/api/copilot/commercial/prospect` | POST | Prospect rattaché à l'organisation ; base légale, source, finalité et durée de conservation. |
| Commercial | `/api/copilot/commercial/prospect-sheet` | POST | Fiche limitée aux champs autorisés ; droits d'accès, minimisation et traçabilité. |
| Recrutement | `/api/copilot/recruitment/candidate` | POST | Données candidat séparées des clients ; rôle recruteur, finalité, rétention et droits des personnes. |
| Copilot | `/api/copilot/growth-dashboard` | GET | KPI tenant-scoped ou explicitement globaux ; aucun détail personnel non nécessaire. |
| Jobs | `/api/jobs/process` | POST | Job, lease, action, acteur et tenant résolus côté serveur ; idempotence, anti-rejeu et résultat borné. |
| Audit final | `/api/system/final-audit` | GET | Accès plateforme dédié ; lecture seule ; aucune écriture de journal ou de configuration. |
| Diagnostic production | `/api/system/production-check` | GET | Configuration non mutante ; secrets jamais retournés ; preuves de release indépendantes. |
| Info consolidée | `/api/consolidated/info` | GET | Handler sans DDL à l'exécution ; schéma préparé séparément ; sortie globale minimisée et autorisée. |

### Invariants communs aux 44 routes

1. **État actuel : bloqué.** Les méthodes autorisées par le contrat historique retournent 503 avec `read_enabled=false`, `write_enabled=false`, `tenant_scoped=false`. Les autres méthodes retournent 405 et un en-tête `Allow`.
2. **Ordre pré-dispatch :** canonicalisation du chemin, contrôle de méthode, hard-stop, puis seulement les contrôles généraux. Une route bloquée ne doit pas toucher D1, préparer un schéma, appeler le rate limiter, authentifier via un fallback ou dispatcher un job.
3. **Propriété :** `client_id`, `company_id`, `mission_id`, `intervenant_id`, `user_id`, `reference_type` et `reference_id` fournis par le client ne prouvent jamais l'appartenance tenant. Résoudre le parent et les participants dans une requête scoped ou une transaction cohérente.
4. **Classification :** chaque ressource doit être explicitement `GLOBAL`, `TENANT_OWNED`, `PARENT_INHERITED`, `USER_PRIVATE` ou `PLATFORM_INTERNAL`. Toute ressource non classée reste inaccessible.
5. **Tests minimaux de réouverture :** deux tenants indépendants, utilisateurs multi-membres, IDOR positif/négatif, méthodes et aliases, pagination/cursors, enfants, pièces jointes, exports, webhooks et jobs asynchrones ; zéro requête D1 sur un refus pré-dispatch.
6. **Aucune réactivation partielle :** le contrôle scoped doit remplacer la requête métier complète. Ajouter un contrôle puis conserver une seconde requête non scoped est interdit.

### Gate HMAC du rate limiter

Le contrôle de release `RATE_LIMIT_HASH_KEY` exige que `RATE_LIMIT_HASH_SECRET` soit présent et respecte la plage de longueur runtime 32–512. La longueur n'établit pas l'entropie : la valeur doit être générée cryptographiquement, non réutilisée, jamais journalisée et soumise à une procédure de rotation. Aucun secret n'est créé ou configuré par ce candidat. L'absence ou une longueur invalide maintient le gate de production fermé.

**Décision :** les 44 routes restent en hard-stop jusqu'à validation indépendante de la propriété, de la base légale/finalité, de la minimisation, de la rétention, des droits des personnes, de l'autorité et des tests E2E multi-tenant. Cette matrice n'autorise ni route wiring, ni migration distante, ni activation financière.


## Vérification en lecture seule du D1 Preview réel — 02 décembre 2026

**Source :** métadonnées Cloudflare D1 et requêtes `SELECT` limitées à `sqlite_master` sur `prochelia-preview-eu-2026-11-17`. Aucun contenu de ligne métier n'a été lu. Les réponses SQL indiquent `changed_db=false` et `rows_written=0`.

- Métadonnées observées : 93 tables, taille 1 183 744 octets, région `EEUR`, juridiction `eu`, réplication désactivée.
- Objets absents dans `sqlite_master` : `tenants`, `tenant_memberships`, `tenant_invitations`, `tenant_session_context`, `security_rate_limit_maintenance`, `payment_transactions`, `payout_requests`.
- `security_rate_limits` est présent avec les colonnes `id`, `bucket`, `subject_hash`, `window_start`, `request_count` et ses index ; aucun trigger n'est attaché à cette table dans le schéma interrogé.
- Conclusion limitée au schéma : les objets attendus des migrations candidates 0023–0031 ne sont pas présents dans ce D1 Preview. En particulier, la purge 24 h de la migration 0031 n'est pas active dans cette base.
- La lecture du registre `d1_migrations` a été refusée par le service SQL (`SQLITE_AUTH`) ; aucune conclusion n'est tirée sur son contenu ou sur l'historique exact des migrations. L'absence des objets cibles est néanmoins directement confirmée par `sqlite_master`.

**Décision :** NO-GO migration distante. Ne pas appliquer 0023–0031 en bloc sur cette base avant comparaison exhaustive des 93 tables, vérification des migrations déjà présentes, sauvegarde chiffrée exportable, restauration isolée et rapport d'intégrité. Ne pas activer les routes métier, le rate limiter candidat ou les flux financiers sur la seule base des tests SQLite vierges.


## Extension du hard-stop P0 — audit et exécution globale

Quatre routes globales supplémentaires sont désormais fermées avant D1 et dispatch : traitement des jobs, audit final, contrôle de production et informations consolidées. Le worker ne lance aucun job, n'écrit aucun audit, n'exécute aucun contrôle global ni ne publie de statut agrégé sans contrat de tenant et d'autorité vérifié. Les alias encodés et variantes de chemins restent couverts par les tests zéro-D1.

## Runtime DDL closure — 02 décembre 2026

Les initialisateurs de schéma à la demande ont été remplacés par neuf contrôles de readiness strictement en lecture seule : public brand, commercial/recruitment, national continuity, strategic, operational, final hardening, consolidated, master complement et security. Ils vérifient les tables/colonnes attendues par sqlite_master/PRAGMA, échouent fermés sur absence de DB, table, colonne ou erreur SQL, et ne créent ni ne modifient de schéma.

Le Worker ne contient désormais aucun CREATE TABLE/INDEX, ALTER TABLE ni appel ensure*Schema au runtime. Les 32 migrations canoniques restent versionnées et SHA1SUMS-pinnées; les migrations ne sont pas appliquées à distance. Le contrôle de configuration expose les statuts de readiness et ne persiste les résultats internes que si le schéma final-hardening est déjà présent.

Les sauvegardes nationales et leur déclenchement Cron sont désactivés par défaut. BACKUP_AUTOMATION_ENABLED doit être explicitement autorisé avant tout run; les routes manuelles/états globaux restent hard-stoppés jusqu'à validation tenant, chiffrement, restauration et autorisation opérationnelle. Aucun backup, R2 write, job dispatch, audit write ou migration n'a été exécuté.