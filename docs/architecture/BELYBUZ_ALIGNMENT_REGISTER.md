# BELYBUZ — registre central d'alignement technique et de livraison

Date de l'audit : 13 décembre 2026  
Statut global : **ALIGNEMENT EN COURS — NO-GO Production**  
Périmètre exclusif : API `rzem92-png/prochelia-api` et frontend `rzem92-png/-prochelia`.  
BELYBUZ est l'évolution de PROCHÉLIA. BUSY.N et NEXORA sont hors périmètre et ne doivent jamais être mélangés à ces dépôts, environnements, bases ou pipelines.

## 1. Références de base vérifiées

| Élément | Référence vérifiée | Règle |
|---|---|---|
| API `main` | `44ec4433872be809174601416d86fd2a566f5270` | Référence de production actuellement publiée, pas une preuve de readiness |
| Frontend `main` | `c38e97481424f5a3fabc2d72ee18fcace6e85d2b` | Référence historique publiée |
| API candidate adaptive ecosystem | PR #957, SHA `74c6cb3e8b3bfe6839803d7c84749583b9cf6b1e` | 22 commits ahead de main, 0 behind ; contrat et durcissement V7 |
| API PR #958–#962 | branches empilées au-dessus de #957 | Ne pas intégrer isolément ; revalider la pile complète et les SHA exacts |
| Frontend prototype immersif | `belybuz/live-studio-immersive-prototype-20261212` | 179 commits ahead de main, 0 behind |
| Frontend candidate studio adaptatif | PR #158, SHA `60e6ce442a6b75423618f782f8fc3535355feb5a` | 220 commits ahead de main, 0 behind ; basée sur le prototype immersif, pas directement sur main |
| Frontend correction HTML | PR #159, SHA `25ae130973713963fe0619a3751cf057f6f33028` | 1 commit ahead et 58 behind ; ne pas fusionner telle quelle |

Les nombres ahead/behind décrivent l'historique Git, pas la maturité fonctionnelle. Une branche longue n'est pas une branche validée pour la production.

## 2. Contrats API ↔ frontend

Le BFF Pages du candidat frontend `functions/api/[[path]].js` :
- n'autorise que des routes explicitement inscrites et des méthodes déterminées ;
- route les missions en lecture seule (`GET` liste/détail) ;
- autorise `POST /api/organizations`, mais cette route doit conserver la validation d'identité et d'appartenance côté serveur ;
- ne déclare pas de route de création de mission, de paiement, de remboursement, de versement ou de publication ;
- exige le Service Binding `PROCHELIA_API` pour l'API générale et `NEXUS_SUPRA` pour le Worker NEXUS ; aucune bascule réseau globale ne doit contourner ces bindings ;
- n'autorise que les origines API de production et Preview explicitement listées ; les domaines personnalisés doivent être configurés explicitement.

Le Studio adaptatif du frontend est un prototype local : les profils, modules et scénarios de revenus sont calculés dans le navigateur et indiqués comme non enregistrés. Ce n'est ni un espace persistant ni un parcours de vente, de réservation ou de paiement intégré.

**Contrat d'intégration obligatoire :** aucune action d'interface ne doit être présentée comme enregistrée, commandée, publiée, payée ou rémunérée tant qu'un endpoint authentifié, autorisé, persistant et testé ne confirme pas l'opération. Les fonctions absentes restent désactivées ou explicitement en mode démonstration.

## 3. Alignement des migrations D1 — blocage P0

Inventaires de dépôts comparés :
- `migrations/` sur API main : 6 fichiers historiques (deux fichiers numérotés 0005).
- `migrations-preview-canonical/` sur API main : 23 migrations, de `0000` à `0022`.
- branche `belybuz/canonical-d1-mission-runtime-20261211` / PR #923 : 28 migrations, de `0000` à `0027`, avec cinq migrations supplémentaires (adhésions organisationnelles, Cyber Shield, seed du complément métier, schéma runtime paiement, durcissement du ledger).
- PR #923 est empilée sur une autre branche et représente une évolution de 262 commits par rapport à API main : ne pas fusionner toute cette branche comme simple mise à jour de schéma.
- La workflow Preview sur main vérifie explicitement une chaîne de 23 fichiers et épingle une révision ; elle n'applique donc pas automatiquement les cinq migrations supplémentaires.
- `wrangler.jsonc` API main pointe sur la D1 Production mais ne définit pas de `migrations_dir` explicite.
- L'inventaire D1 Production lu en lecture seule a montré 37 tables, sans `organizations`, `organization_memberships` ni `organization_resource_links`. La table `missions` n'a pas de colonne `organization_id`.

**Règles de migration :**
1. Ne jamais appliquer la chaîne Preview complète à Production par supposition.
2. Construire une chaîne de compatibilité Production versionnée, additive et idempotente, basée sur le schéma historique exact.
3. Ne jamais attribuer les anciennes missions, clients, intervenants ou écritures comptables à une organisation par heuristique.
4. Mettre les données sans ownership vérifié en quarantaine logique et garder les lectures/écritures sensibles fail-closed.
5. Tester sur une copie isolée exacte du schéma, puis Preview, puis restauration isolée ; vérifier intégrité SQLite, clés étrangères, registre des migrations, répétition et rollback.
6. Toute opération distante reste manuelle, revue et explicitement approuvée ; aucune migration Production n'est autorisée par ce registre.

## 4. Authentification, organisations et autorisations

La session canonique doit être résolue côté Worker depuis le cookie HttpOnly et la session persistée. Les rôles globaux historiques ne remplacent pas une appartenance active à une organisation et à une ressource.

Avant tout accès métier :
- résoudre l'acteur et son rôle côté serveur ;
- résoudre l'organisation active depuis une adhésion valide ;
- vérifier le lien actif entre organisation et ressource ;
- vérifier la permission de l'action et l'état métier ;
- ne jamais faire confiance aux identifiants d'organisation, de rôle, d'acteur ou d'approbation fournis par le navigateur ;
- refuser par défaut et ne pas révéler l'existence des ressources d'un autre tenant.

Tests obligatoires : tenant A contre tenant B, membre révoqué, organisation suspendue, ressource non liée, identifiant forgé, session expirée, rôle insuffisant, concurrence et rejeu.

## 5. Parcours transactionnels — état de livraison

Le cycle métier complet reste à démontrer par tests runtime persistants :
1. demande et qualification ;
2. rapprochement client / prestataire et vérification de capacité ;
3. devis, prix et conditions calculés côté serveur ;
4. acceptation explicite et horodatée ;
5. réservation et confirmation atomiques ;
6. préparation, réalisation et preuves de service ;
7. clôture et validation des parties ;
8. paiement PSP, commission et ledger idempotent ;
9. versement séparé et autorisé ;
10. réclamation, contestation, remboursement et rapprochement ;
11. historique, notifications, support et audit.

Les helpers V7, validateurs de transitions en mémoire, tests SQL simulés et gardes 503 prouvent des refus et des invariants ciblés ; ils ne prouvent pas le cycle transactionnel persistant. Tant que les tests runtime complets ne passent pas, les écritures de mission et les paiements restent fermés.

## 6. Paiements et finance

- Aucun paiement réel ni versement Production.
- `paymentsConfigured()` reste désactivé tant que le PSP et les contrôles ne sont pas validés.
- Stripe Sandbox doit couvrir paiement, webhook signé, rejeu, doublon, échec, annulation, remboursement, litige, rapprochement et ledger.
- Chaque opération financière requiert une approbation indépendante fraîche et liée à l'acteur, au tenant, au montant, à la devise et à l'intention.
- Une autorisation de recevoir des fonds ne vaut pas autorisation de verser des fonds.
- Une demande de remboursement ne doit jamais être déclarée résolue par un booléen envoyé par le client ou par l'agent IA.

## 7. NEXUS SUPRA, ÉLÉNA et gouvernance

NEXUS SUPRA est un moteur d'assistance gouverné, non une autorité juridique ou financière autonome. Il doit séparer modèle, politique, registre fermé d'outils, approbation humaine, exécution, vérification d'effet, journal append-only et compensation.

- Toutes les actions Finance requièrent une approbation humaine indépendante.
- ÉLÉNA / Trust peut assister la modération, les signalements et la qualité ; ses contrats ne prouvent pas une modération active ou une vérification d'âge infaillible.
- Aucun agent ne peut publier, bannir, payer, rembourser, virer, changer des permissions ou supprimer des preuves sans permission explicite, vérification et approbation requises.
- Les décisions sensibles doivent prévoir recours, revue humaine, traçabilité et minimisation des données.

## 8. CI et preuves observées sur les SHA consultés

| Référence | Preuve observée | Limite |
|---|---|---|
| API PR #957 | V7 security et Worker build SUCCESS | Contrat adaptatif ; pas de déploiement |
| API PR #959 | Migration validation, migration SQL, tests agents/vidéo, V7 et Worker build SUCCESS | Tests unitaires/build ; pas d'intégration transactionnelle complète |
| API PR #960 | V7, agents/vidéo et Worker build SUCCESS | Le garde économique n'active aucun paiement |
| API PR #961 | V7, agents/vidéo et Worker build SUCCESS | Spécification immersive, pas un service de diffusion opérationnel |
| API PR #962 | V7, agents/vidéo et Worker build SUCCESS | Contrats Trust ; pas une modération de production |
| API PR #963 | V7 security SUCCESS | Correction workflow backup ; aucun backup exécuté |
| API PR #964 | Migration SQL et V7 SUCCESS | E2E Pages Preview non dispatché |
| API PR #965 | V7 security et Worker build SUCCESS | Pas de déploiement |
| Frontend PR #158 | Pages build, structural smoke et exact-head SUCCESS | Build/structure ; prototype local, pas d'intégration métier persistante |

Un statut CI SUCCESS n'est pas une preuve de disponibilité, de migration distante, de sauvegarde restaurée, de paiement réel ou de conformité réglementaire.

## 9. Ordre unique de convergence

1. Geler les contrats et la source canonique d'authentification/tenant.
2. Réconcilier la chaîne de migrations Production sans backfill deviné.
3. Tester le schéma et les autorisations sur D1 isolée puis Preview.
4. Finir les endpoints persistants du cycle de mission avec idempotence, concurrence, rollback et audit.
5. Aligner le BFF Pages et l'interface sur les seuls endpoints réellement disponibles.
6. Remplacer les simulations locales par des parcours explicitement étiquetés ou des intégrations persistantes prouvées.
7. Terminer les tests transactionnels multi-tenant et les parcours support.
8. Valider Stripe Sandbox de bout en bout, sans activer Live.
9. Exécuter sauvegarde chiffrée, restauration isolée et vérification d'intégrité.
10. Effectuer revue sécurité, confidentialité, conformité et capacité.
11. Préparer une release candidate et un plan de rollback ; revue humaine formelle avant tout changement Production.

## 10. Interdictions de sécurité

Ce registre n'autorise ni merge, ni déploiement, ni migration distante, ni changement de secret, ni activation PSP Live, ni paiement/versement/remboursement réel, ni modification/suppression de données Production. Le NO-GO Production reste en vigueur jusqu'à la clôture vérifiée de chaque gate et approbation humaine explicite.

**Définition de terminé :** chaque parcours annoncé est relié à un endpoint réel et autorisé ; chaque mutation est persistée, idempotente et auditée ; les accès croisés échouent ; les tests E2E passent sur les environnements isolés ; la sauvegarde se restaure ; les contrôles financiers et humains sont démontrés ; le déploiement Production est documenté, réversible et formellement autorisé.


## 11. Audit complémentaire des handlers API (13 décembre 2026)

Relecture ciblée de `src/index.js` sur `main` (SHA `44ec4433872be809174601416d86fd2a566f5270`) après création du registre :

### P0 — liaison des réclamations à l'acteur et aux ressources
Le handler `complaintCreate` vérifie un rôle global (`gerante`, `client`, `entreprise`) puis consomme directement `client_id`, `company_id` et `mission_id` fournis dans le JSON. Dans le handler consulté, aucune vérification explicite ne relie ces identifiants à l'utilisateur authentifié, à son organisation ou à sa participation à la mission avant insertion dans `complaints`. Il faut donc conserver cette route en NO-GO pour les rôles non gestionnaires jusqu'à l'ajout d'une autorisation ressource/tenant côté serveur et de tests IDOR (client A tentant de signaler la mission de B, société A vers société B, identifiants inexistants ou croisés). Un contrôle de rôle seul ne suffit pas.

### P1 — devis persistés et données tarifaires fournies par le client
Le handler `pricingQuote` est accessible aux rôles globaux autorisés et persiste un devis. Plusieurs paramètres du calcul proviennent du corps de requête (phase, base, distance, client_type, remises, coûts PSP, plafond et paramètres de marge), avec certaines politiques chargées depuis D1. Avant de traiter ce devis comme engagement commercial, il faut définir les champs exclusivement serveur, contrôler les bornes/unités/devise, fixer la source de vérité des politiques, journaliser les hypothèses et tester les tentatives de manipulation. Le devis n'est pas une transaction ni une preuve de prix accepté.

### P1 — lecture finance agrégée
Le handler `financeSummary` exige le rôle global `gerante` et agrège plusieurs tables financières sans filtre tenant visible dans la requête examinée. Tant que le modèle organisationnel et les habilitations finance multi-tenant ne sont pas actifs, cette route doit rester strictement réservée à un opérateur global explicitement autorisé ; ne pas la réutiliser pour un espace entreprise ou intervenant.

### Garde-fous confirmés
- `POST /api/missions` renvoie un refus fail-closed (`MISSION_API_NOT_ACTIVATED` ou `WRITE_GATE_NOT_ACTIVATED`) et `write_enabled:false` sur le code main consulté.
- `POST /api/missions/validate` refuse avec `AUTHENTICATED_VALIDATION_REQUIRED` ; ce refus ne remplace pas l'autorisation ressource qui devra exister dans la future implémentation.
- `paymentsConfigured()` reste désactivé tant qu'un adaptateur PSP complet n'est pas implémenté et vérifié.
- Le test de migration canonical vérifie 23 fichiers Preview appliqués sur une base SQLite vide et `foreign_key_check=0`. Il ne vérifie pas la migration d'une copie du schéma Production historique de 37 tables.

Ces constats sont des revues statiques de handlers et de tests. Ils ne constituent pas une exploitation en runtime, un test d'intrusion, ni une preuve que les routes sont publiquement joignables. Les corrections doivent être apportées dans des branches isolées, avec tests d'autorisation avant toute activation.


## 12. Mise à jour des preuves CI et correction ciblée (13 décembre 2026, 15:29 UTC)

### API — PR #967, commit `c141f861412a5c2e81b72a58f061994981c15db9`
- Correction ciblée dans `productionSubjectHash` : l'appel à `sha256Hex`, helper absent du fichier Worker examiné, est remplacé par le helper SHA-256 existant `sha256Base64url`.
- Aucun changement de route, de schéma D1, de secret, de binding ou de configuration de déploiement dans cette correction.
- Workflow `V7 security regression tests` : SUCCESS ; journal de job : 75 tests, 75 pass, 0 fail, 0 skipped.
- Workflow `PROCHÉLIA Worker build validation` : SUCCESS ; syntaxe Worker, lint workflow Preview, génération de configuration isolée et validation de bundle Wrangler sans déploiement réussis.
- La PR reste ouverte et Draft. Ces résultats prouvent les tests et la compilation sur ce SHA, pas un déploiement ni une exploitation runtime.

### Frontend — PR #158, commit `60e6ce442a6b75423618f782f8fc3535355feb5a`
- Workflow `PROCHÉLIA frontend structural smoke` : SUCCESS sur le SHA exact de la PR.
- Journal de job : 120 tests, 120 pass, 0 fail, 0 skipped ; contrôle de SHA exact réussi ; liste stricte des assets Pages générée ; syntaxe du Worker V14 vérifiée.
- Artefact Preview construit avec : shell authentifié, `index.html`, `app.js`, `app.css`, `adaptive-studio.html/js/css` et `live-studio.html/js/css`.
- Limite : la réussite de build et des tests structurels ne transforme pas le studio adaptatif ni les scénarios de revenus locaux en création persistante, commande, publication ou paiement opérationnel.

### Frontend — PR #159, commit `25ae130973713963fe0619a3751cf057f6f33028`
- La correction du texte après `</html>` est minimale, mais le build Pages a échoué avant déploiement : le checkout de la branche historique `Main` ne contient pas `scripts/build-pages.mjs`, attendu par la configuration Preview.
- La PR est 58 commits derrière sa base cible indiquée dans le registre ; ne pas la fusionner ni neutraliser le build pour la rendre artificiellement verte. Réconcilier la branche et sa chaîne de build avec la branche candidate #158, puis relancer les tests sur le SHA exact.

### État de livraison inchangé
- API #967 : tests ciblés et build Worker verts, PR Draft non fusionnée.
- Frontend #158 : tests structurels et build Preview verts, PR Draft non fusionnée.
- Frontend #159 : build échoué, branche historique non alignée.
- Aucune preuve E2E transactionnelle complète, Stripe Sandbox E2E, restauration R2/D1, isolation multi-tenant runtime ou revue réglementaire complète n'est apportée par ces runs.
- **NO-GO Production maintenu** ; aucun merge, déploiement, migration distante, changement de secret ou paiement réel autorisé par cette mise à jour.


### Précision sur les branches de durcissement API
La correction du helper SHA-256 dans PR #967 et le durcissement de la source d'identité IP dans PR #965 sont deux branches distinctes, toutes deux Draft et non fusionnées. Le succès CI de #967 ne prouve donc pas que le changement #965 est présent dans son SHA ; inversement, le succès CI #965 ne prouve pas l'intégration de la correction #967. Avant toute convergence, il faut réunir les deux changements dans une branche candidate unique, vérifier qu'elle ne conserve que l'en-tête IP de confiance Cloudflare, puis rejouer l'ensemble des tests sécurité et le build Worker sur le SHA combiné.


## 13. Branche candidate sécurité convergée (13 décembre 2026, 15:34 UTC)

- PR #968, branche `belybuz/security-convergence-20261213`, commit initial candidat `e2696e17893bfcab8edaa9c6b3f77b400c4c9b2c`.
- Base de départ : commit de #967, qui conserve le refus fail-closed des créations de réclamation par les rôles client et entreprise tant que le contrôle d'ownership ressource/tenant n'existe pas.
- Réconciliation du rate limiter : source d'identité exclusivement `CF-Connecting-IP`, fallback `unknown`, aucun recours à `X-Forwarded-For`; hachage par `sha256Base64url`.
- Ajout de `tests/production-subject-hash.test.mjs` et inclusion dans le workflow `v7-security-tests.yml`.
- Au relevé de 15:34 UTC, les workflows `V7 security regression tests` (run 49128519202) et `PROCHÉLIA Worker build validation` (run 49128519124) sont en cours sur le SHA candidat. Aucun résultat final ne doit être présumé.
- La PR #968 reste Draft et non fusionnée. Le candidat doit passer les deux workflows sur son SHA exact avant revue ; la convergence Git ne vaut pas validation runtime.

### Vérification du contrat frontend/API sur les références consultées
Le BFF Pages candidat #158 autorise actuellement uniquement un ensemble limité de routes (auth, organisations, clients, intervenants, missions en lecture, readiness, health et NEXUS via binding séparé). Il n'expose pas les routes de paiement, devis ou réclamations. Ce choix doit être conservé tant que l'API correspondante et ses contrôles ne sont pas prouvés côté serveur. Les écritures de mission restent explicitement désactivées côté API (`write_enabled:false`, réponse 503) et la configuration PSP reste désactivée. Les routes backend présentes ne doivent pas être considérées comme prêtes à exposer simplement parce qu'elles existent.

Le frontend #158 reste un prototype candidat de studio adaptatif : ses offres, états de publication et estimations de revenus sont des simulations locales non persistées. Avant activation, il faut définir les contrats API, l'autorisation par ressource/tenant, la persistance, l'idempotence, l'audit et les tests E2E.


### Résultat final CI du candidat #968 (13 décembre 2026, 15:35 UTC)
- SHA exact testé : `e2696e17893bfcab8edaa9c6b3f77b400c4c9b2c`.
- Run 49128519202 `V7 security regression tests` : SUCCESS ; 76 tests passés, 0 échec, 0 ignoré. Le nouveau test `production rate-limit identity trusts only the Cloudflare edge client-IP header` apparaît comme test réussi.
- Run 49128519124 `PROCHÉLIA Worker build validation` : SUCCESS ; vérification syntaxique ES modules, lint du workflow Preview, génération de configuration Preview isolée et validation du bundle Wrangler sans déploiement.
- La PR #968 reste ouverte, Draft, non fusionnée. Le candidat combiné est CI-vert pour ces contrôles ciblés ; aucune validation E2E transactionnelle, migration distante, sauvegarde/restauration ou exploitation Production n'en découle.

### Précision frontend #158 / #159
L'index `index.html` du candidat #158 se termine proprement par `</body></html>` ; le correctif HTML de #159 n'est donc pas à appliquer aveuglément sur la branche #158. La branche #159 reste un historique séparé et obsolète par rapport au candidat #158 ; conserver #158 comme base de travail et éviter toute fusion isolée de #159.


## 14. Contrôle défensif Pages BFF — PR frontend #160 (13 décembre 2026, 15:42 UTC)

- PR #160, branche `belybuz/bff-transactional-routes-closed-20261213`, SHA final testé `7b6b5a11509de100f26b528a3a3686ca01d8527e`.
- Ajout d'une régression vérifiant que le BFF Pages ne route pas les paiements, versements, devis, réclamations, synthèse financière, validation/écriture des missions et suggestions métiers avant validation des parcours backend. La route `POST /api/missions` répond explicitement 405 avec `Allow: GET`, tandis que les routes non allowlistées répondent 404 `API_ROUTE_NOT_ALLOWED`.
- Run PR 49129294139 : SUCCESS ; jobs `structural-smoke` et `exact-pr-head` réussis ; 121 tests passés, 0 échec, 0 ignoré ; build Pages allowlist réussi ; syntaxe Worker V14 validée.
- Run push 49129289427 : SUCCESS ; suite complète, build Pages et syntaxe Worker réussis.
- PR #160 reste Draft et non fusionnée. Ce contrôle empêche l'exposition prématurée d'actions transactionnelles mais ne rend pas les transactions disponibles.


## 15. Contrat du répertoire Organisations — blocage explicite (13 décembre 2026)

- Audit du frontend `public/app.js` au SHA de base du Studio : après authentification, il appelle `GET /api/organizations`. Il sait déjà traiter `ORGANIZATION_SCHEMA_UNAVAILABLE` et conserver la session sans inventer d'organisation.
- Audit du Worker API sur la branche de convergence : aucune route `/api/organizations` et aucune table/migration d'organisation ou d'appartenance dans le schéma canonique examiné. Le frontend recevait donc une réponse générique de route inconnue.
- Correction proposée dans API PR #969, branche `belybuz/organization-directory-fail-closed-20261213`, empilée sur API PR #968 : GET authentifié rôle `gerante` renvoie explicitement 503 `ORGANIZATION_SCHEMA_UNAVAILABLE`; non authentifié 401 ; rôle non autorisé 403. Aucun membership ou tenant n'est simulé et aucune migration n'est exécutée.
- La PR frontend #160 limite désormais le BFF Organisations à GET (POST -> 405) et vérifie la transmission du 503 backend. SHA `b323829078964b3f479e42a5814e1c5b33164387` : 122/122 tests, build Pages et syntaxe Worker réussis.
- API PR #969 SHA testé `7a686d3e15a541cf778cd7d697b95f60e2ccc606` : run `49130320882` SUCCESS, 80/80 tests (dont les 4 nouveaux tests organisations) ; run `49130320870` Worker build SUCCESS, syntaxe, lint workflow Preview, config Preview isolée et bundle Wrangler validés sans déploiement.
- Blocage restant : concevoir et faire approuver le vrai modèle organisations/membres/roles/invitations, les migrations additives, la résolution tenant côté serveur, les contrôles IDOR et les tests runtime d'isolation. Tant que ce travail n'est pas livré, le dashboard authentifié reste sans répertoire d'organisations et les parcours métier tenant restent indisponibles.


## 16. Fondation multi-tenant et alignement BFF — état vérifié (13 décembre 2026, 16:05 UTC)

### API — PR #970, SHA testé `2869d7e61cbf16b7b2ff3df6c89e2ac0adc63e9d`
- PR Draft empilée sur #969, elle-même empilée sur #968 ; aucune fusion.
- Migration additive `0023_organization_tenant_foundation.sql` : tables `organizations` et `organization_memberships`, clés étrangères vers `users`, rôles bornés (OWNER, ADMIN, MANAGER, MEMBER, FINANCE, READ_ONLY, CLIENT, INTERVENANT, ENTREPRISE), états et index.
- Création d'organisation réservée au rôle plateforme `gerante`, avec création atomique de l'organisation et de l'adhésion OWNER, clé d'idempotence, validation du nom, du slug et du pays.
- `GET /api/organizations` renvoie uniquement les adhésions actives de l'utilisateur authentifié.
- `GET /api/tenant/context` résout le tenant par jointure D1 entre adhésion active et organisation active. L'en-tête `x-belybuz-organization-id` est seulement un sélecteur : il ne confère aucun droit. Un utilisateur multi-organisation doit sélectionner explicitement ; un ID non membre est refusé 403.
- CI sur le SHA exact : run 49131619888 V7 security SUCCESS, 90/90 tests, 0 échec ; run 49131619839 migration SQL SUCCESS ; test canonique : 24 migrations appliquées depuis une D1 SQLite vide, `foreign_key_check=0`. Run 49131619887 Worker build SUCCESS, syntaxe, lint, configuration Preview isolée et bundle Wrangler validés sans déploiement.

### Frontend — PR #161, SHA testé `8183eeca755916e51f45ad621d2c932bbc1a8d96`
- PR Draft empilée sur #160, lui-même empilé sur #158 ; aucune fusion.
- BFF autorise `POST /api/organizations` uniquement après validation same-origin et `GET /api/tenant/context` en lecture seule. Cookie et sélecteur tenant transmis via Service Binding uniquement ; aucun fallback réseau global.
- UI envoie une clé d'idempotence lors de la création d'organisation et vérifie le contexte tenant serveur avant de charger les données du nouvel espace.
- Run 49131633355 : structural-smoke et exact-pr-head SUCCESS ; 124/124 tests, 0 échec ; build strict Pages et syntaxe Worker V14 réussis.

### Limites critiques — multi-tenant non encore complet
- La migration 0023 ne rattache aucune ligne métier existante à une organisation et n'ajoute pas encore `tenant_id` aux tables `clients`, `intervenants`, `missions`, dossiers, réclamations ou données financières.
- Les handlers historiques clients/intervenants/missions, réclamations, tarification et finance ne sont donc pas encore démontrés comme isolés par tenant. Le contexte tenant est maintenant résolu, mais il n'est pas encore appliqué à tous les handlers métier.
- Pas encore d'invitations, de gestion de membres/permissions, de journal d'administration tenant complet, de backfill historique, ni d'E2E D1 multi-utilisateurs sur deux organisations.
- La migration 0023 n'a été exécutée que dans le test SQLite local du CI ; aucune D1 Preview ou Production distante n'a été modifiée.

### Décision
Le socle d'identité organisationnelle et la sélection tenant sont implémentés et testés au niveau CI. **Le site n'est pas encore déclaré opérationnel de bout en bout** : l'étape P0 suivante est la migration des tables métier avec rattachement contrôlé, filtrage serveur systématique et tests IDOR A↔B sur chaque parcours. Jusqu'à cette clôture, garder les parcours métier tenant non activés, aucun paiement réel et NO-GO Production.


## 17. Convergence multi-tenant, restauration isolée et état courant (13 décembre 2026, 18:10 UTC)

### API — pile de fondation et durcissement
- Pile API #968 → #969 → #970 → #971 → #972 : les SHA consultés ont leurs contrôles CI requis au vert. Ces PR restent Draft et non fusionnées.
- PR #976, branche `belybuz/tenant-nullable-schema-20261213`, commit documentaire courant `7ccbc764b50803e213f2738639ad52ba2f69ec80`.
- Dernier commit de code contrôlé `fbcb2bdd454e66226f58ac7293a77ec2d0981b09` : Worker build SUCCESS, migration SQL SUCCESS, sécurité V7 SUCCESS.
- Migration 0024 consolidée : `tenant_id` nullable et indexé sur 57 tables métier/transverses, registre `tenant_backfill_reviews`, table `organization_creation_requests`.
- Migration 0025 : cinq tables financières avec `tenant_id` nullable. Le test SQLite canonique applique les 26 migrations depuis une base vide et confirme 62 colonnes/FK/index tenant et `foreign_key_check=0`.
- Les lignes existantes ne sont pas affectées : aucun backfill automatique. Le runbook de backfill a été repris et corrigé pour refléter les 62 tables et l'ordre 0024/0025.
- Le résolveur `src/tenant-context.js` prend en charge les deux variantes de schéma organisations (canonique et historique Preview), normalise statuts/rôles et garde les créations fail-closed tant que le registre d'idempotence n'existe pas.
- Les handlers exposés dans cette branche appliquent membership/role et filtres `tenant_id` pour annuaires, missions, finance en lecture, opérations, journal, dossiers et réclamations. Les mutations mission et finance sensibles restent bloquées ; les créations de dossiers/réclamations sont limitées aux rôles organisationnels autorisés et attendent une validation humaine pour les cas sensibles.
- Les contrôles V7 ont d'abord révélé des fixtures qui ne simulaient pas `PRAGMA table_info` ; les fixtures ont été corrigées pour représenter l'introspection réelle, puis les trois contrôles CI ont réussi sur le SHA de code `fbcb2bdd`.

### Sauvegarde et restauration R2/D1 — alignement du candidat
- Le workflow de sauvegarde et le workflow de restauration utilisent le même bucket `prochelia-preview-backups-eu-locked`.
- Le workflow de restauration cible la D1 isolée déclarée vide `belybuz-restore-validation-20261210`, UUID `8b92d492-462d-4b45-be17-e982fc605eca`, distincte de Preview et Production.
- Les tests de workflow vérifient l'alignement du bucket, l'identité de la base, la juridiction EU, l'intégrité, les clés étrangères et l'absence de cible Production.
- Limite : aucun workflow de sauvegarde/restauration n'a été exécuté dans cette convergence ; une CI verte ne prouve pas une sauvegarde réellement créée ni une restauration réelle.

### Réconciliation des propositions concurrentes
- API #973 (migration alternative 0024), #974 (compatibilité schéma) et #975 (cible de restauration) ont été fermées sans merge après reprise des éléments utiles dans #976.
- Ne pas réouvrir ni fusionner leurs migrations/workflows en parallèle ; #976 est la branche consolidée candidate.
- Frontend #158, #160 et #161 : les SHA exacts consultés ont les contrôles Pages, structural-smoke et exact-pr-head SUCCESS. Les PR restent Draft et empilées dans cet ordre ; aucun merge ni déploiement.
- #161 autorise uniquement les routes explicitement allowlistées et les méthodes nécessaires ; les mutations de mission, paiement réel et capacités NEXUS non raccordées restent fermées.

### Limites toujours bloquantes
1. Aucun E2E runtime D1 sur deux organisations réelles (A↔B) n'a encore prouvé toutes les lectures/écritures, membres révoqués, organisations suspendues, ressources orphelines et tentatives IDOR.
2. Aucun inventaire/backfill complet n'est exécuté sur une copie restaurée couvrant les 62 tables ; les lignes NULL restent invisibles aux routes tenant.
3. Aucun backup/restore réel n'a encore été exécuté et contrôlé.
4. Le cycle de mission complet (demande, acceptation, réservation, réalisation, clôture, facturation, paiement Sandbox, reversement Sandbox, litige, remboursement et rapprochement) n'est pas validé de bout en bout.
5. Stripe Sandbox E2E, revue sécurité/privacy/réglementaire et test de rollback restent à réaliser.
6. NEXUS SUPRA ne dispose pas encore d'un runtime serveur authentifié confirmé dans la Preview ; les contrôles UI restent désactivés et aucune autonomie n'est revendiquée.

### Décision
Le socle multi-tenant et ses garde-fous passent les contrôles automatisés ciblés, mais **BELYBUZ n'est pas qualifié terminé ni prêt pour la Production**. NO-GO Production maintenu. Aucun merge, déploiement, migration D1 distante, backfill, exécution backup/restore, modification de secret/binding ou paiement réel n'a été déclenché. La prochaine étape exige une recette intégrée isolée, avec preuves runtime, puis approbation humaine explicite avant tout changement d'environnement.


## 18. Vérification réelle Cloudflare, Stripe et runtime NEXUS (13 décembre 2026, 18:26 UTC)

### D1 Preview et cible de restauration — lecture Cloudflare directe
- La base cible belybuz-restore-validation-20261210 (8b92d492-462d-4b45-be17-e982fc605eca) est bien listée par Cloudflare avec juridiction EU. Une lecture de sqlite_master confirme qu'elle est vide, hors table système _cf_KV.
- La source Preview prochelia-preview-eu-2026-11-17 (e3cf167c-37e1-4d72-9ac6-b3e27c14b97f) contient le schéma historique et 23 migrations (0000 à 0023), mais les compteurs consultés pour users, organizations, clients et missions sont tous à zéro. Aucune ligne personnelle ou métier n'a été lue.
- Conséquence : une sauvegarde de cette source, si exécutée telle quelle, validerait un transfert/restauration de schéma vide, pas une recette multi-tenant A/B sur des données de test. La cible isolée doit rester vide jusqu'à ce qu'une séquence de restauration/migration et de tests soit explicitement organisée.
- Le Worker Preview réellement déployé est ancien : version observée créée le 18 novembre 2026, D1 binding vers la source Preview ci-dessus, R2 binding nommé prochelia-preview-backups-eu-v2. Le workflow de sauvegarde/restauration de la branche #976 référence quant à lui prochelia-preview-backups-eu-locked. Cette divergence de nom doit être réconciliée et la juridiction EU de l'objet vérifiée par le workflow qui transmet le header cf-r2-jurisdiction: eu ; la lecture Cloudflare disponible ici ne peut pas prouver cette juridiction.
- Le workflow backup exige un dispatch manuel sur main avec BACKUP_PREVIEW_TO_R2_EU ; le workflow restore exige RESTORE_PREVIEW_R2_TO_ISOLATED_TEST_ONLY et la clé exacte d'un objet produit par la sauvegarde. Aucun des deux n'a été lancé. L'outil GitHub connecté disponible dans cette session ne fournit pas d'action workflow_dispatch.

### Paiements — Stripe testmode et état réel du code
- Un seul compte Stripe est disponible dans la session, nommé New business, avec livemode=false (testmode).
- Sur le SHA API 0d63ed658cad921d455f616bd57797608cd49b36, paymentsConfigured(env) retourne explicitement false en toutes circonstances ; le code précise qu'aucun adaptateur PSP revu ne couvre encore charges, remboursements, reversements, onboarding et webhooks vérifiés. Aucun code Stripe ni test E2E Connect n'est raccordé à cette branche.
- Aucune opération Stripe d'écriture, charge, transfert ou remboursement n'a été réalisée.

### NEXUS SUPRA — distinction CI / runtime déployé
- PR #875 (runtime supervisé isolé) a des contrôles CI verts sur son SHA consulté : validate, Worker build, V7 security et tenant-runtime. Son contrôle de déploiement est skipped ; PR toujours Draft et non fusionnée.
- PR #947 (gouvernance finance/juridique/négociation/résilience) a également des contrôles CI verts, mais son déploiement est skipped. Le Worker Preview réellement déployé ne démontre donc pas un runtime NEXUS opérationnel.
- Aucune autonomie sensible, mutation métier ou action financière de NEXUS n'est activée.

### Décision opérationnelle
- Les lectures Cloudflare ci-dessus sont réelles et non destructives. Elles ne constituent ni un backup/restore, ni un E2E D1 A/B, ni une recette de production.
- Avant l'E2E réel, réconcilier la source et le bucket, préparer une cible isolée avec la migration canonique 0024/0025, déployer uniquement le candidat Preview après contrôles et disposer du workflow dispatch manuel avec ses confirmations exactes.
- NO-GO Production, aucun merge, aucune migration distante, aucun backfill, aucun paiement réel et aucun déploiement n'ont été exécutés.


## 19. Recontrôle exact-head et clarification R2/NEXUS (13 décembre 2026, 19:xx UTC)

### API et frontend — CI exact-head recontrôlée
- API #976, head `2a4322ac47b647aae1ebb16756736e710641b328` : Worker build run `49150529717`, V7 security run `49150529754` (116/116), migration SQL run `49150529757` — SUCCESS.
- Le test `payments-configured-guard` confirme que les routes `/api/payments/*` ne sont pas annoncées comme disponibles et restent refusées tant que l'adaptateur PSP n'est pas implémenté. Cela prouve le fail-closed local, pas un E2E transactionnel.
- Frontend #158/#160/#161 : exact-head runs `49091234543`, `49130252932`, `49138856299` — SUCCESS. Les trois PR restent Draft et empilées ; aucun déploiement n'est attesté.

### R2 — correction du diagnostic après lecture des workflows
- Lecture des deux fichiers sur le head API #976 : `.github/workflows/backup-preview-d1-to-r2-eu.yml` et `.github/workflows/restore-preview-r2-backup-isolated-test.yml`.
- Les deux workflows utilisent le même bucket logique `prochelia-preview-backups-eu-locked`, le même endpoint R2, et vérifient explicitement l'en-tête `cf-r2-jurisdiction: eu` ainsi que `result.jurisdiction == "eu"`. Ils ne divergent donc pas entre eux sur le nom du bucket.
- Le backup effectue export D1 en lecture seule, chiffrement AES-256, upload/download, comparaison SHA-256, déchiffrement, restauration SQLite locale et contrôles intégrité/FK.
- Le restore exige confirmation exacte, clé d'objet générée par le backup, vérifie la source et la cible isolée, refuse une cible non vide, restaure uniquement vers `belybuz-restore-validation-20261210` et contrôle quick_check, foreign_key_check et l'inventaire migrations.
- La liste Cloudflare consultée sans en-tête de juridiction montre le bucket portant ce nom en juridiction `default`/localisation `WEUR`; ce résultat ne prouve ni ne réfute l'existence de la ressource distincte de juridiction EU. Le bucket `prochelia-preview-backups-eu-v2` du Worker n'a pas été trouvé dans l'espace `default` consulté. L'API du connecteur ne permet pas de transmettre le header de juridiction ; l'existence et la configuration exactes doivent être vérifiées par les workflows avec le header EU.
- Aucun backup ni restore n'a été exécuté. Le problème résiduel est la preuve opérationnelle de la ressource EU et l'alignement du binding du Worker déployé, pas une divergence entre les deux workflows.

### NEXUS SUPRA — preuve de test précisée
- PR #947 head `eae771e06ef723bc6ecef694144b18dbcafe6b94`, run `48948803276` : job `validate` SUCCESS, tests de sécurité/comportement et test Workers runtime multi-tenant sous environnement Vitest/Cloudflare Workers, puis build Wrangler `--dry-run` SUCCESS.
- Le job `deploy-preview` est `SKIPPED`. Le dry-run indique que `env.DB` pointe sur la D1 Preview active `prochelia-preview-eu-2026-11-17`, pas sur la D1 isolée `belybuz-restore-validation-20261210`.
- Il s'agit donc d'une preuve d'exécution de tests locaux Workers et de compilation/configuration, pas d'un déploiement ni d'une recette distante D1 isolée. Aucun runtime NEXUS n'est déclaré opérationnel dans l'environnement déployé.

### Décision inchangée
- Les tests CI de structure et runtime local sont verts, mais aucune preuve de deux organisations sur D1 distante, de sauvegarde/restauration R2 exécutée, de transaction PSP E2E ou de runtime NEXUS déployé n'est acquise.
- Conserver les PR en Draft/non fusionnées. Pas de workflow_dispatch disponible dans les outils GitHub connectés ; aucun déclenchement de backup/restore ou de déploiement n'a été réalisé.
- Production reste NO-GO. Aucune migration distante, aucun backfill, aucun changement de binding/secret, aucune opération financière et aucun déploiement n'ont été exécutés.


## 20. Routes historiques financières — audit et fermeture fail-closed (13 décembre 2026)

### Constat source
La revue du routeur API a identifié des endpoints hérités qui manipulaient des enregistrements financiers à l'échelle utilisateur ou plateforme, sans vérification complète du tenant :
- `GET /api/finance/export` lisait les lignes via `financeRowsForUser` ; les rôles globaux GERANTE/ADMIN/FINANCE pouvaient sélectionner toutes les transactions, écritures et demandes de payout.
- `POST /api/finance/entry` créait une écriture dans `finance_workspace_entries` sans `tenant_id`.
- `POST /api/finance/problem` et `POST /api/finance/problem/resolve` créaient/résolvaient des dossiers sans membership tenant ni filtre parent.
- `POST /api/finance/forecast` et plusieurs routes commerciales/recrutement héritées étaient également user/global-scoped.

### Correctif candidat
- Les routes historiques non conformes sont bloquées avant l'appel des handlers, tout accès D1 ou toute écriture, via `LEGACY_UNSCOPED_TENANT_ROUTES` et `legacyTenantRouteBlocked`.
- Les endpoints financiers concernés retournent un refus 503 fail-closed avec `read_enabled:false` et `write_enabled:false`.
- La lecture `GET /api/finance/dashboard` et `GET /api/finance/summary` demeure limitée au tenant dérivé de la session et de l'adhésion active.
- La réactivation d'une route historique exige son remplacement par une implémentation tenant-scoped, contrôles membership/RBAC, égalité tenant des relations parent-enfant et tests IDOR A/B en lecture/écriture.

### Preuve CI
Sur le head API #976 `b780b571577b547d2efe78de8c4b7de02f429d8e) :
- Worker build run `49152869502` : SUCCESS.
- V7 security run `49152869499` : SUCCESS.
- Migration SQL run `49152869579` : SUCCESS.

Ces contrôles confirment le bundle et les régressions locales. Ils ne remplacent pas une recette sur D1 distante ni un test transactionnel PSP.

### Décision
Maintenir les routes historiques désactivées. Ne pas rétablir les exports ou écritures financiers avant le remplacement tenant-scoped et la validation complète. PR #976 reste Draft/non fusionnée ; aucune écriture distante, migration, opération PSP ou action Production n'a été exécutée. Production NO-GO.
