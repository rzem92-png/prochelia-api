# BELYBUZ — relevé de consolidation exécutable

Date : 2026-12-30  
Candidat : PR #1239  
HEAD contrôlé : `4a71a988b53a39b9f693ec1b3f83a6ab32a28277`  
Branche : `belybuz/customer-invitation-onboarding-preview-20261228`

## Décision de sûreté

Ce relevé ne vaut pas autorisation de mise en service. Les flags d'inscription restent fermés. Aucun merge, déploiement, migration distante, restauration, opération Stripe ou changement Production n'est demandé ni effectué.

## 1. Invitation

Le code et les tests runtime couvrent les invitations CLIENT/PROVIDER, les comptes existants, l'expiration, la révocation, l'idempotence, l'acceptation concurrente, la confirmation de majorité et l'isolation tenant. Le workflow E2E distant actuel reste un test négatif : il attend HTTP 503 `API_ROUTE_NOT_ENABLED` lorsque l'onboarding est désactivé. Il ne prouve pas une acceptation positive sur les services Preview déployés.

Sortie requise : workflow manuel opt-in distinct, cible Preview isolée, vérification des deux feature gates, fixtures synthétiques, scénarios positifs et négatifs, nettoyage `if: always()` puis vérification de disparition. Revue indépendante requise avant activation.

## 2. D1 0034/0035

Base Preview contrôlée en lecture seule : `prochelia-preview-eu-2026-11-17`, UUID `e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`. Nouveau contrôle D1 du 30/12/2026 : le registre contient 36 migrations et la dernière est `0035_invitation_acceptance_guard_hardening.sql` ; les migrations 0034 et 0035 sont présentes, les deux tables d'invitation et leur journal existent, et les 11 triggers `trg_org_invitation_*` sont présents. Les horodatages précédemment relevés sont 0034 le 28/12/2026 à 19:29:41 et 0035 le 29/12/2026 à 06:16:32.

Point de revue : 0035 réinstalle le trigger d'acceptation avec les mêmes prédicats métier déjà présents dans 0034. Ne pas réécrire l'historique appliqué ; documenter cette migration comme réinstallation/normalisation, sauf nouveau besoin démontré par une migration future.

## 3. Pages → BFF → Worker → D1

Le workflow existant teste le Worker et les routes Pages BFF pour les annuaires, l'authentification, les rôles, la pagination et l'isolation inter-tenant. Il vérifie également le refus fermé des invitations. Les bindings Pages vers les services Preview et le binding Worker vers D1 sont présents.

La preuve de version alignée n'est pas acquise : le dernier déploiement Pages Preview contrôlé le 30/12/2026 utilise le commit `0294930b644cf403e3633aed5bd0d378a030a1f6`, distinct du HEAD candidat. Le projet Pages `prochelia` garde `BELYBUZ_CLIENT_ONBOARDING_ENABLED=false`, `BELYBUZ_CLIENT_ONBOARDING_ENV=preview`, `fail_open=false`, et ses services Preview `PROCHELIA_API`/`NEXUS_SUPRA`. Contrôle Cloudflare du 30/12/2026 à 14:37 UTC : le Worker `prochelia-api-preview` est déployé à 100 % sur la version `8a15f00e-0cb5-4f8e-b490-d4cf68200d8f`, avec binding `DB` vers la D1 ci-dessus et les deux bindings R2 Preview. Cette version ne correspond pas au HEAD candidat `753e429ae0f4fd9f0966788ffc70bb894a1074ef`. Il faut un manifeste de release avec SHA Pages/BFF et version Worker/D1, puis des sondes traversant réellement le domaine Pages.

## 4. Sauvegardes et restauration

Contrôle R2 en lecture seule du 30/12/2026 : le bucket EU `prochelia-preview-backups-eu-locked` contient 30 objets sous le préfixe de la base Preview, soit 15 exports `.sql.gpg` et 15 sidecars `.sql.gpg.sha256`. La règle de rétention `belybuz-preview-d1-retention-90d` est activée pour `preview-d1/` avec `maxAgeSeconds=7776000` (90 jours). Nouveau contrôle D1 du 30/12/2026 : `backup_runs`, `backup_verifications` et `backup_objects` contiennent chacune zéro ligne ; le suivi D1 des sauvegardes n'est donc pas alimenté, même si les objets R2 sont présents. La cible isolée de restauration précédemment examinée contient 119 tables et ne doit pas être écrasée. L'inventaire des objets et la règle de rétention ne prouvent pas à eux seuls le déchiffrement, l'intégrité ni une restauration réussie.

Sortie requise : provisionner une nouvelle D1 Preview isolée et vide, sélectionner un objet R2 précis, vérifier checksum/déchiffrement/import/intégrité/FK, puis conserver le manifeste de résultat. Ne pas assouplir la garde de base vide.

## 5. Stripe Sandbox

Les primitives Stripe Connect et les tests avec fetch mocké existent. Le contrôle HTTPS des URLs d'onboarding et le rejet des identifiants intégrés sont couverts par régression. Cela ne prouve pas un appel API réel en Sandbox. Les routes restent fail-closed et le ledger atomique/idempotent, les webhooks Stripe natifs et les scénarios remboursement/litige/transfert/réconciliation ne sont pas finalisés.

Sortie requise : contrat de ledger D1, adaptateur natif Stripe-Signature, gestion doublons/retries/événements désordonnés, SCA/3DS, remboursements, litiges, transferts et rapprochement, puis recette avec clés `sk_test_` exclusivement sur Preview.

## 6. Sécurité et RGPD

Les tests V7 passent sur le HEAD contrôlé. Cela ne constitue pas un audit indépendant ni une certification RGPD. Une revue doit couvrir minimisation, finalités, information, conservation, droits, sous-traitants, accès, journaux expurgés, secrets, CSRF/XSS, cloisonnement tenant et incidents.

## 7. CI, revue et intégration

Sur le HEAD exact `4a71a988b53a39b9f693ec1b3f83a6ab32a28277`, les trois workflows GitHub Actions sont terminés avec succès :
- V7 security regression tests — run `52772229090` ; lint des workflows Preview et tests de régression d'autorisation réussis.
- PROCHÉLIA Worker build validation — run `52772229039` ; syntaxe Worker, contrats Pages→Worker, lint du déploiement Preview, génération de configuration et validation bundle Wrangler (sans déploiement) réussis.
- PROCHÉLIA migration SQL tests — run `52772229038` ; lint du workflow de restauration isolée et tests SQL/ledger réussis.

Ces jobs valident le commit documentaire exact et les suites automatisées correspondantes. Ils ne constituent pas une recette positive d'invitation sur les services Preview déployés, un test de restauration réel ni une transaction Stripe Sandbox.

La PR #1239 reste ouverte, en brouillon et non fusionnée. Aucune revue indépendante n'est attestée ; les revues/commentaires disponibles sont ceux du propriétaire du dépôt. Les trois checks verts ne remplacent pas les recettes distantes manuelles.

Ordre de sortie : revue mainteneur indépendante → recette positive invitation Preview isolée → alignement et manifeste Pages/BFF/Worker/D1 → test de restauration D1 neuve → Sandbox Stripe réel et ledger → revue sécurité/RGPD → décision humaine de release. Fusion et Production sont des décisions séparées.

## Journal de cette mise à jour

Cette note est documentaire. Elle n'exécute aucune action distante sur Cloudflare ou Stripe et ne modifie aucun flag, secret, donnée ou déploiement.


## Contrôle de déploiement Pages et CI — 30/12/2026

Le projet Pages `prochelia` a été interrogé en lecture seule. Le dernier Preview est `https://701aeebb.prochelia.pages.dev`, construit depuis la branche `fix/home-services-workbench-pagination-20261225` et le commit `0294930b644cf403e3633aed5bd0d378a030a1f6`, avec étape deploy réussie. Le flag onboarding Pages reste à `false`. Les trois workflows CI du HEAD `753e429ae0f4fd9f0966788ffc70bb894a1074ef` sont désormais tous `success` (runs `52771745075`, `52771744627`, `52771744613`). Cela ne change pas le constat : Pages et Worker ne sont pas prouvés alignés sur le candidat ; aucun déploiement n'a été effectué pendant ce contrôle.


## Contrôle R2 en lecture seule — 30/12/2026

Le bucket `prochelia-preview-backups-eu-locked` a été interrogé avec le header de juridiction `eu`. Le préfixe `preview-d1/prochelia-preview-eu-2026-11-17/` retourne 30 objets (15 exports chiffrés et 15 sidecars SHA-256). La règle Object Lock/retention `belybuz-preview-d1-retention-90d` est activée, 90 jours sur `preview-d1/`. Aucun objet n'a été téléchargé/déchiffré et aucune restauration n'a été exécutée dans ce contrôle.


## Contrôle D1 et CI exact-HEAD — 30/12/2026

Le registre `d1_migrations` retourne 36 entrées ; la migration maximale est `0035_invitation_acceptance_guard_hardening.sql`. Les tables `backup_runs`, `backup_verifications` et `backup_objects` retournent chacune zéro ligne. Les trois workflows CI du HEAD `4a71a988b53a39b9f693ec1b3f83a6ab32a28277` sont terminés avec succès : V7 `52772229090`, Worker `52772229039`, SQL `52772229038`.


## Reprise de construction — contrôle exact-HEAD du 30/12/2026

Le commit `0036baa2d0a6fcb944545137614614345d15ce31` a terminé avec succès les trois workflows GitHub Actions :
- V7 security regression tests : run `52772544736` — success.
- PROCHÉLIA Worker build validation : run `52772545280` — success.
- PROCHÉLIA migration SQL tests : run `52772544746` — success.

Ces résultats valident les suites CI sur le code et les workflows du commit. Ils ne prouvent pas l'E2E positif distant, l'alignement des versions Pages/Worker/D1, la restauration d'une sauvegarde chiffrée, les appels réels Stripe Sandbox, ni une revue indépendante sécurité/RGPD.

### Limites restant explicitement ouvertes

- **Invitation :** le workflow d'acceptance actuellement appelé par `workflow_call` reste une vérification fail-closed quand le flag est désactivé. Les tests positifs sont locaux/in-memory. La recette Preview positive nécessite un workflow opt-in séparé, des fixtures synthétiques et un nettoyage vérifié.
- **D1 :** les 36 migrations sont enregistrées, dont 0034 et 0035. Aucun SQL distant n'a été exécuté pendant ce contrôle.
- **Pages/BFF/Worker/D1 :** les liaisons configurées ne suffisent pas à prouver que les quatre couches exécutent un même candidat. La dernière Pages Preview et la version Worker relevées antérieurement ne correspondent pas au HEAD candidat.
- **Sauvegardes :** R2 contient les objets chiffrés et sidecars ; les tables D1 `backup_runs`, `backup_objects` et `backup_verifications` sont vides. Aucun déchiffrement ni restore n'a été réalisé.
- **Stripe :** primitives et mocks uniquement ; aucun appel API réel avec clé `sk_test_`, aucun ledger de règlement complet ni webhook natif éprouvé.
- **Sécurité/RGPD :** CI automatisée verte ; pas d'audit indépendant ni de validation juridique/RGPD globale.
- **Gouvernance :** PR #1239 toujours en brouillon/non fusionnée ; les reviews visibles sont des commentaires du propriétaire du dépôt, sans approbation indépendante attestée.

Aucun déploiement, changement de flag, migration distante, restauration, opération Stripe ou changement Production n'a été effectué.


## Contrôle D1 en lecture seule — reprise 2026-12-30

Nouvelle lecture directe de la base `prochelia-preview-eu-2026-11-17` :
- `d1_migrations` confirme `0034_organization_invitation_onboarding.sql` (id 35, appliquée le 2026-12-28 à 19:29:41) et `0035_invitation_acceptance_guard_hardening.sql` (id 36, appliquée le 2026-12-29 à 06:16:32).
- 11 triggers `trg_org_invitation_*` sont présents.
- Les tables `backup_runs`, `backup_objects` et `backup_verifications` contiennent toujours 0 ligne chacune : le registre D1 ne permet donc pas de prouver un cycle backup/verification/restauration.

Le premier SELECT de contrôle a utilisé à tort la colonne `migration_name` ; le schéma réel utilise `name`. Après lecture de `PRAGMA table_info(d1_migrations)`, la requête corrigée sur `name` a confirmé les deux entrées ci-dessus. Aucun write D1 n'a été exécuté.

Le commit documentaire précédent `30fc20ba8a89344a3b214b51e3abe7fc3be54ecf` ne renvoie pas de runs Actions dans la recherche GitHub effectuée pour les événements `pull_request` et `push`. Les trois checks verts cités plus haut restent ceux du parent `0036baa2...`, pas une preuve de checks sur ce nouveau commit.


## Contrôle d'architecture Cloudflare — 2026-12-30 15:11 UTC

- Le diagramme Cloudflare du Worker `prochelia-api-preview` confirme le déploiement `bc5e448f-1c68-460b-84ee-f9f03e769b45`, version `8a15f00e-0cb5-4f8e-b490-d4cf68200d8f` à 100 %, et la liaison `DB` vers la D1 Preview épinglée. Les bindings R2 Preview sont également déclarés.
- La liste Cloudflare des Pages Preview confirme que le déploiement réussi le plus récent est toujours `701aeebb-5cac-47c6-886c-dc7b6ac010fe`, commit `0294930b644cf403e3633aed5bd0d378a030a1f6`, branche `fix/home-services-workbench-pagination-20261225`, URL `https://701aeebb.prochelia.pages.dev`. Les services `PROCHELIA_API` et `NEXUS_SUPRA` sont déclarés.
- Le HEAD PR #1239 contrôlé est `f3e43e5c6b842962dd043710497dfc04dbc99348`. Il ne correspond pas au commit du déploiement Pages ; le Worker observé est une version déployée antérieure. Le raccordement de configuration est présent, mais l'alignement d'un même candidat Pages/BFF/Worker/D1 n'est pas établi.
- Le bucket R2 `prochelia-preview-backups-eu-locked` répond et sa juridiction est EU. Cela ne prouve ni lecture/déchiffrement de chaque sauvegarde ni restauration.
- Le diagramme indique que les traces Worker sont désactivées. Pour une recette E2E, prévoir des identifiants de corrélation expurgés côté application ou une activation temporaire strictement Preview approuvée ; ne pas exposer de secrets ni de données personnelles.

Aucune modification de déploiement ou de configuration Cloudflare n'a été effectuée pendant ce contrôle.


## CI du dernier HEAD documentaire — 2026-12-30

Le commit `dae6c78c2f52c21a164404f457475caff1ce073f` a bien ses trois workflows GitHub Actions en succès (événement `pull_request`) :
- PROCHÉLIA migration SQL tests : run `52777889341`.
- PROCHÉLIA Worker build validation : run `52777889367`.
- V7 security regression tests : run `52777889419`.

Ces checks attestent la compilation et les tests automatisés du dépôt sur ce HEAD. Ils ne constituent pas une approbation humaine indépendante et ne remplacent pas les recettes distantes invitation, Pages/BFF/Worker/D1, restauration et Stripe Sandbox.
