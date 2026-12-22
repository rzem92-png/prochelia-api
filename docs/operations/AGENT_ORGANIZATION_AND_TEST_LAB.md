# BELYBUZ — Organisation multi-agents, exploitation H24/7 et laboratoire de tests

- **Date de consolidation :** 22 décembre 2026
- **Périmètre exclusif :** BELYBUZ (anciennement Prochelia), dépôts API et frontend dédiés.
- **Statut :** architecture cible et plan de réalisation ; ce document ne certifie pas que tous les agents ou environnements sont déjà opérationnels.
- **Garde-fous :** Production NO-GO ; aucune migration distante, suppression de données, fusion, modification de secrets, dépense, opération financière réelle ou mise en production sans approbation humaine explicite et preuves requises.

## 1. Organisation de l'entreprise numérique

BELYBUZ est organisé comme une entreprise multi-agents. Les agents spécialisés sont les collègues numériques de l'entreprise : chacun possède une mission, un périmètre, des outils autorisés et des obligations de preuve. Ils collaborent 7 jours sur 7 et 24 heures sur 24 **lorsque** l'orchestrateur durable, les agents, les files, la supervision, les alertes et l'astreinte sont effectivement déployés et vérifiés. Une automatisation horaire seule ne constitue pas une exploitation H24/7.

### Direction et coordination

- **NEXUS SUPRA — Direction exécutive et orchestration :** tient le registre des objectifs, priorités, risques, budgets/plafonds et dépendances ; répartit les missions ; coordonne les équipes ; exige des preuves ; prépare les arbitrages ; refuse les livrables non vérifiés ; déclenche l'escalade et le mode sûr. Il ne contourne jamais les validations humaines.
- **ÉLÉNA — Direction spécialisée BELYBUZ LIVE :** expertise LIVE de bout en bout, qualité audio/vidéo et expérience spectateur/créateur, formats, direction artistique LIVE, outils créateurs, tendances sourcées, sécurité et modération proportionnée. Elle coordonne avec Produit, Qualité, Trust & Safety et NEXUS. Les sanctions définitives ou contestées restent soumises à revue et recours humains.

### Collègues-agents et équipes spécialisées

| Agent / équipe | Mission et livrables |
|---|---|
| Produit & Stratégie | Recherche des besoins, analyse concurrentielle, vision, priorisation, hypothèses et expérimentations mesurables. |
| TECH — Ingénierie & Architecture | Frontend, API, contrats BFF, D1, intégrations, performance, architecture, revue de code et dette technique. |
| CYBER — Cybersécurité | Modèle de menace, défense applicative, identité, sessions, anti-abus, vulnérabilités, détection et réponse défensive aux incidents. |
| SRE / CLOUD | Cloudflare, Workers, Pages, D1, R2, files, CI/CD, disponibilité, observabilité, sauvegardes, restauration et reprise. |
| QUALITÉ & TESTS | Stratégie de test, tests unitaires/intégration/E2E, régressions, compatibilité, accessibilité, résultats reproductibles et certification indépendante. |
| FINANCE & RISQUE | Modèle économique, commissions, budgets, coûts, trésorerie, rapprochement, ledger, fraude, remboursements et risques. |
| LEGAL / COMPLIANCE | Registres d'obligations, RGPD, DSA si applicable, consommation, contrats, fiscalité et veille France–UE–Algérie ; avis engageants validés par professionnels habilités. |
| OPERATIONS | Parcours missions/services, qualité opérationnelle, procédures, preuves d'exécution, continuité et coordination. |
| SUPPORT | Assistance, réclamations, litiges, délais, documentation, escalade et retour utilisateur. |
| COMMERCE | Catalogue, offres, entreprises, prestataires, transparence des conditions et qualité commerciale. |
| MARKETING | Acquisition responsable, communication, campagnes, mesure de la valeur et respect des règles de plateforme. |
| TALENT | Compétences, talents, portfolios, Skill Graph, preuves, formation et opportunités, sans confondre expérience et qualification réglementée. |
| INTELLIGENCE | Analyse de données autorisées, veille, signaux, détection d'anomalies et opportunités explicables. |
| PRICING | Analyse des prix, coûts, commissions et cohérence tarifaire ; aucune modification engageante sans validation requise. |
| INTERNATIONAL | Localisation et adaptation pays par pays, notamment France et Algérie ; séparation juridictionnelle et vérification locale. |
| CRISIS | Gestion de crise, niveaux de gravité, confinement autorisé, conservation des preuves, communications et plans de reprise. |
| EXPÉRIENCE & ACCESSIBILITÉ | UX, design system, ergonomie, accessibilité, mobile-first, performance et cohérence des interfaces. |
| CROISSANCE & PARTENARIATS | Partenariats, intégrations, croissance responsable et expansion contrôlée. |
| TRUST & SAFETY | Prévention des abus, signalements, modération, recours, protection des utilisateurs et contrôle des contenus. |

Les domaines peuvent être portés par des agents dédiés ou des sous-agents d'une équipe, mais aucun agent ne doit être considéré comme existant, connecté ou autonome sans preuve technique.

## 2. Contrat obligatoire de chaque agent

Chaque agent doit avoir une fiche de capacité versionnée contenant :

1. Identifiant, nom, mission, responsable humain et domaine de responsabilité.
2. Identité de service distincte ; aucune reprise implicite de l'identité, du navigateur ou des droits d'un utilisateur.
3. Environnements autorisés (local, laboratoire, Preview, Production) et scopes précis.
4. Sources de données autorisées, tenant autorisé, minimisation et règles de confidentialité.
5. Liste blanche d'outils/actions ; interdiction d'auto-élévation et de délégation hors périmètre.
6. Quotas, budgets, limites de débit, délais, limites de boucle et idempotence.
7. Journal d'exécution : demande, agent, version, modèle si applicable, outils, décision, approbation, environnement, SHA, résultats et erreurs ; aucun secret ni PII inutile dans les journaux.
8. Tests de compétences, sécurité, prompt injection, exfiltration, erreurs et comportements adversariaux.
9. Procédure d'escalade, reprise, révocation, arrêt d'urgence et retour arrière.
10. Indicateurs de qualité, coût, latence, taux d'erreur, faux positifs/négatifs et revue périodique des accès.

### Cycle de travail inter-agents

1. NEXUS ouvre une mission avec objectif, responsable, périmètre, priorité, échéance, budget/plafond et critères d'acceptation.
2. L'agent spécialisé collecte les faits et sources autorisés, distingue faits, hypothèses et incertitudes, puis propose un plan testable.
3. Les équipes indépendantes concernées (CYBER, QUALITÉ, FINANCE, LEGAL, ÉLÉNA/Trust & Safety) effectuent leurs contrôles sans auto-certification.
4. Les travaux réversibles à faible risque peuvent être automatisés uniquement s'ils sont préautorisés, bornés et journalisés.
5. NEXUS consolide les résultats, refuse les preuves insuffisantes et met à jour le registre.
6. En cas de doute, incident, dérive, contradiction ou échec de contrôle : arrêt de l'action concernée, conservation des preuves, mode sûr et escalade humaine.

### Actions exigeant une approbation humaine distincte

- Déploiement Production, fusion de changements à risque ou changement des règles de protection.
- Migration, suppression, modification ou restauration d'une base partagée/Production.
- Secrets, tokens, permissions, comptes de service et ressources Cloudflare sensibles.
- Dépenses, encaissements, paiements, remboursements, transferts, bénéficiaires et activation de Stripe Live.
- Contrats, avis juridiques engageants, fiscalité, recrutement/sanction à impact matériel et décisions définitives de modération.
- Communication externe sensible, suspension définitive ou traitement à haut risque.

## 3. Exploitation réelle 7j/7 et 24h/24

La disponibilité H24/7 doit être démontrée par les composants et procédures suivants :

- Orchestrateur durable et planificateur avec files persistantes.
- Exécutions isolées, reprise après panne, déduplication, idempotence, leases/timeout et limitation des boucles.
- Supervision des agents, Workers, Pages/BFF, D1, R2, files, PSP Sandbox, CI et fournisseurs.
- Alertes persistantes, destinataires joignables, astreinte humaine et escalade graduée.
- Health checks, SLO par service, tableaux d'exploitation et historique des incidents.
- Sauvegardes chiffrées, vérification d'intégrité et exercices de restauration mesurés.
- Kill switch global et par agent/domaine ; révocation des identités de service.
- Post-mortems, suivi des actions correctives et tests réguliers de reprise.

**Preuve minimale H24/7 :** exécutions planifiées observées sur une période définie, alertes réellement délivrées et acquittées, reprise après panne simulée, file persistante vérifiée, journaux corrélés et exercice d'escalade humaine. Tant que ces preuves manquent, le statut reste « architecture cible / partiellement implémenté », jamais « opérationnel H24/7 ».

## 4. Laboratoire de tests BELYBUZ — architecture obligatoire

Le laboratoire est un environnement indépendant de validation. Il ne doit jamais écrire dans la D1 Preview partagée ni dans Production.

### Ressources isolées

- D1 EU dédiée au laboratoire E2E : ressource documentée dans l'issue API #993, nom `belybuz-e2e-isolated-eu`, UUID `2367e26d-10b6-4766-8bce-2eb498327f93`. Revalider l'existence, la juridiction et les bindings avant toute action.
- Worker API dédié, configuration Wrangler dédiée et identité technique dédiée.
- Pages Preview et BFF dédiés, reliés uniquement au Worker/D1 du laboratoire.
- Comptes synthétiques jetables, données fictives, jeux de test versionnés et secrets spécifiques au laboratoire.
- R2 de test si nécessaire, séparé des sauvegardes Production et avec politique de rétention.
- Journaux et métriques propres au laboratoire, sans secrets ni données personnelles réelles.

### Interdictions du laboratoire

- Ne jamais utiliser la D1 Preview partagée pour créer des comptes, sessions ou fixtures E2E.
- Ne jamais utiliser une base Production, ses comptes, ses secrets ou ses données réelles comme cible de test.
- Ne jamais présumer qu'un nom « isolated » suffit : vérifier les UUID D1, les bindings Worker/Pages et la destination réelle des écritures.
- Ne pas déclencher un workflow de migration ou de déploiement tant que branche, SHA, D1, juridiction, secrets requis et confirmation explicite ne sont pas vérifiés.
- Ne pas confondre tests SQLite locaux, CI de PR, tests Worker locaux et E2E hébergés authentifiés.

### Matrice de tests

| Domaine | Contrôles attendus |
|---|---|
| Identité & accès | Inscription, connexion, MFA/step-up si applicable, récupération, sessions, révocation, rôles et permissions. |
| Multi-tenant | Au moins deux organisations ; aucune lecture/écriture croisée ; refus par défaut ; IDOR/BOLA ; contexte tenant serveur. |
| SERVICES | Demande, matching, devis, réservation, mission, exécution, preuve, annulation, réclamation et facturation contractuelle. |
| VTC / mobilité | Onboarding, véhicule, disponibilité, devis, réservation, course, incident et avis ; aucun transport réel ni paiement réel. |
| LIVE & créateurs | Création, diffusion Preview, invités, modération, signalement, blocage, recours, droits, consentements et qualité réseau. |
| LIVE-to-Business | Carte LIVE vers demande/devis/réservation/collaboration ; réutilisation des objets canoniques, pas de duplication. |
| GIFT & IMPACT | Cadeaux virtuels non monétaires d'abord ; scénarios financiers uniquement en Sandbox après validation. |
| Finance Sandbox | Onboarding PSP de test, paiement réussi/échoué, webhook signé, idempotence, rapprochement, remboursement/litige en mode test. |
| Agents IA | Autorisations, scopes, tenant, prompt injection directe/indirecte, exfiltration, abus d'outils, boucles, coûts, kill switch et approbations. |
| Cybersécurité | CORS/CSRF, XSS, injection, SSRF, upload, rate limit, session fixation, secrets, dépendances et supply chain. |
| Confidentialité & conformité | Minimisation, consentements, droits, rétention, export/effacement en données synthétiques, transferts et contrôles pays. |
| UX & accessibilité | Mobile/desktop, clavier, lecteur d'écran, contrastes, réduction des mouvements, langues, réseau dégradé et appareils modestes. |
| Résilience | Pannes fournisseur, timeout, files bloquées, événements dupliqués, reprise, restauration, rollback et alerting. |
| Performance & coût | Charge contrôlée, latence, erreurs, quotas, coût par parcours, saturation et seuils d'arrêt. |

### Périmètre de rôles E2E

Au minimum : CLIENT, INTERVENANT, MANAGER, FINANCE, ADMIN et OWNER, dans au moins deux organisations isolées. Les scénarios doivent vérifier les permissions positives et négatives, y compris les tentatives inter-tenant et les sessions expirées/révoquées.

### Chaîne de preuve obligatoire

Pour chaque test : identifiant de scénario, version du test, commit SHA exact, branche, environnement, UUID des ressources ciblées, identité de test, horodatage, résultat, logs corrélés, artefacts non sensibles, anomalies, décision et approbateur si nécessaire.

La sortie du laboratoire comprend :
- Rapport PASS/FAIL avec tests bloquants distincts.
- Liste des anomalies classées P0/P1/P2/P3.
- Preuve que les écritures sont restées dans les ressources isolées.
- Nettoyage des fixtures et révocation des comptes/tokens de test.
- Rapport de sauvegarde/restauration si le périmètre l'exige.
- Avis indépendant Qualité et CYBER ; avis Finance/Legal/ÉLÉNA selon le domaine.
- Recommandation GO/NO-GO pour Preview uniquement. Production reste une décision humaine distincte.

## 5. État de départ et dépendances déjà documentés

- **API #830 :** mandat exécutif NEXUS SUPRA transversal et ambition H24/7, avec inventaire, alertes, sandbox, journal, permissions et portes de sécurité.
- **API #983 :** cybersécurité, protection clients/intervenants, gouvernance des agents, responsabilité et preuves avant production.
- **API #992 :** retrait de l'ancien workflow E2E qui écrivait dans la Preview D1 partagée ; son remplacement doit être réellement isolé.
- **API #993 :** fondation D1 E2E dédiée et garde-fous de migration ; l'état décrit dans l'issue précise que les migrations, déploiements Worker/Pages, comptes de test et E2E hébergés n'étaient pas encore réalisés.
- **Frontend #167 :** vision Services + LIVE, France–Algérie, actifs LIVE Lab/Studio créateur, organisation des équipes, rôle détaillé d'ÉLÉNA, gouvernance multi-agents et conditions de réalité H24/7.
- **API #582 :** Creator Toolbox, ORBIT Opportunity Engine, SUPRA Tool Factory et processus demande → recherche d'outils existants → prototype isolé → tests → revue sécurité/coût/conformité → release autorisée.
- **API PR #966 :** registre d'alignement API/frontend/D1/auth/tenant/NEXUS/paiements et preuves de release.
- **API PR #1108 :** décision d'architecture de l'écosystème social + marketplace ; le présent document complète cette décision sur l'organisation et les tests.

Ces références sont des sources de travail, pas des certificats d'état actuel. À chaque reprise, revalider le HEAD, les PR, les workflows, les bindings Cloudflare et les exécutions CI exactes.

## 6. Ordre de réalisation

### P0 — rendre les fondations vérifiables
1. Inventorier les agents réellement présents dans les dépôts, workflows et ressources ; distinguer absent, spécifié, prototype, connecté, testé et opérationnel.
2. Créer le registre des agents et des habilitations ; appliquer les scopes minimaux, quotas, logs, escalade et kill switch.
3. Réconcilier la chaîne NEXUS complète et ses dépendances depuis le HEAD actuel ; ne pas réutiliser aveuglément d'anciens SHA ou branches.
4. Revalider l'infrastructure D1 E2E dédiée, sa juridiction et ses bindings ; aucun write avant validation des identifiants.
5. Finaliser Worker et Pages/BFF du laboratoire, comptes synthétiques et matrice tenant/rôles.
6. Exécuter E2E authentifiés hébergés, sécurité et nettoyage ; publier le rapport sur SHA exact.
7. Prouver sauvegarde et restauration sur environnement isolé.
8. Corriger les défauts P0 et P1 avant tout élargissement.

### P1 — exploitation multi-agents et produit
1. Brancher les équipes aux tâches autorisées et au registre de mission.
2. Installer observabilité, files persistantes, alertes, astreinte et reprise.
3. Tester le cycle complet d'une mission inter-agents, y compris échec, timeout, révocation et reprise.
4. Connecter les validations Qualité, CYBER, Finance, Legal et ÉLÉNA aux portes de livraison.
5. Reprendre les parcours canoniques SERVICES, LIVE, LIVE-to-Business, VTC et Creator Studio sans dupliquer les données.

### P2 — autonomie continue contrôlée
1. Étendre l'analyse proactive, la veille, les suggestions d'outils et l'optimisation.
2. Tester les agents sur des jeux adversariaux et scénarios d'incident continus.
3. Mesurer la qualité, les coûts, les faux positifs, les délais et la valeur réellement créée.
4. Étendre les pays et intégrations uniquement après validation locale et humaine.

## 7. Definition of Done

Un agent n'est « opérationnel » que si son runtime est déployé, son identité et ses scopes vérifiés, ses outils connectés, ses tests passés, ses journaux consultables, son monitoring/alerting actif, sa reprise et son kill switch testés.

Le laboratoire n'est « opérationnel » que si les ressources dédiées sont vérifiées, le Worker et Pages/BFF sont déployés sur ces ressources, les comptes synthétiques existent, les E2E authentifiés passent sur SHA exact, les tests négatifs multi-tenant passent, les artefacts sont conservés sans données sensibles et le nettoyage/révocation est prouvé.

L'entreprise n'est « H24/7 opérationnelle » que si les agents réellement déployés, l'orchestrateur durable, les files, les alertes, l'astreinte humaine, la reprise et les preuves de fonctionnement continu ont été vérifiés.

**Aucune de ces définitions ne vaut autorisation de Production. Production reste NO-GO jusqu'aux validations techniques, sécurité, juridiques, financières, opérationnelles et à l'approbation humaine explicite.**


## 8. Cartographie des trois laboratoires — audit Cloudflare/GitHub du 22/12/2026

Les termes « laboratoire » recouvrent trois périmètres distincts. Ils ne doivent pas être confondus.

### A. BELYBUZ E2E Lab — recette métier API isolée

**Ressources observées en lecture seule :**
- D1 EU `belybuz-e2e-isolated-eu`, UUID `2367e26d-10b6-4766-8bce-2eb498327f93`.
- Les 31 migrations `0000` à `0030` sont enregistrées dans `d1_migrations`; les tables métier/auth/tenant et Home Services existent. La requête SQL directe montre le schéma présent, malgré une métadonnée de liste D1 qui retourne `num_tables=0` : en cas de divergence, conserver la preuve SQL et ouvrir un contrôle de cohérence de métadonnées.
- Comptages non sensibles observés : 6 organisations et 3 sessions ; les commentaires d'audit identifient les fixtures comme synthétiques. Le nettoyage complet n'est pas prouvé.
- Worker `belybuz-api-e2e-isolated` présent et une version est servie à 100 % : version `d0baca87-261f-41bd-8e75-de1e422b91ba`, déploiement `f36749db-039d-4eaa-9071-0cf28f282b12`.
- Les deux buckets R2 dédiés EU existent : `belybuz-e2e-isolated-backups-eu` et `belybuz-e2e-isolated-evidence-eu`.
- Un run historique a enregistré une sauvegarde chiffrée de 107 objets et 152 lignes avec checksums SHA-256 ; cela ne prouve pas une restauration. Les issues API #1014 et #1015 suivent respectivement la preuve restore et la sortie du chemin de sauvegarde synchrone.

**Blocages et écarts actuels :**
- Le Worker actif annonce `APP_BUILD_SHA=50bc327e1676a88c0d7f1f7b978bd412519fcb4c`, qui est un merge ref de workflow, pas le HEAD source PR #1013 `eba63c35ee5eeb06c1225f8132c2ccf1195a6313`. La provenance exacte du code actif n'est donc pas alignée sur le HEAD de la PR.
- Le binding `CORS_ORIGIN` de la version active pointe sur `https://prochelia.pages.dev`, origine Pages canonique/Production, et non une origine E2E dédiée. Ne pas ouvrir de parcours navigateur depuis cette configuration.
- Les paramètres Cloudflare observés indiquent observabilité racine désactivée et non-redaction des query strings. À corriger et revalider dans une branche propre avant usage plus large.
- Le projet Pages Preview `prochelia` n'a qu'un service binding `PROCHELIA_API` vers `prochelia-api-preview` ; aucun Pages/BFF dédié ne pointe vers le Worker E2E.
- Le run exact-head PR #1013 `50104182651` a validé `validate-config`, mais `deploy-isolated-worker` et `deploy-preview` ont été SKIPPED. Il ne valide donc pas la version active ni une recette E2E sur ce HEAD.
- La PR #1013 reste Draft et sa base est obsolète par rapport au HEAD actuel de #1011 (comparaison documentée : 46 commits en avance / 2 en retard). La pile doit être reconstruite/réconciliée avant toute nouvelle exécution.
- La PR #1011 a déjà appliqué les 31 migrations sur la D1 E2E isolée lors d'un ancien run push à confirmation sentinelle. La D1 n'est plus vide : ne jamais relancer son workflow actuel qui exige une base vierge.
- L'historique de #1013 signale un run antérieur où le Worker a été déployé alors que la vérification/promotion ou les contrôles post-déploiement échouaient. Un Worker actif ne suffit donc pas à déclarer le laboratoire certifié.

**Décision :** conserver les ressources, ne pas refaire les migrations et ne pas redéployer à partir de la pile actuelle. Avant d'utiliser ce laboratoire pour une recette navigateur : réconcilier les branches/SHA, corriger CORS et observabilité, établir un BFF/Pages E2E strictement isolé, prouver health/readiness sur le SHA source exact, exécuter les parcours A/B et la matrice de rôles, puis nettoyer/révoquer les fixtures. Ajouter un restore réel dans une D1 de restauration vierge et distincte.

### B. NEXUS SUPRA Lab — runtime d'agents et file durable

**Ressources observées en lecture seule :**
- D1 EU `belybuz-nexus-supra-lab-eu`, UUID `55057609-8c35-4d11-a350-49faf24266a0`.
- Le registre `d1_migrations` contient 26 entrées, de `0000_auth_foundation.sql` à `0025_payment_tenant_scope.sql`. Les tables sont présentes ; les comptages non sensibles observés sont 0 organisation et 0 session.
- La métadonnée de liste D1 retourne également `num_tables=0` alors que les requêtes SQL lisent les tables et migrations. Ne pas interpréter ce champ seul comme une base vide.
- Le bucket R2 EU `belybuz-nexus-supra-lab-eu` existe.
- Le Worker `belybuz-nexus-supra-preview` n'existe pas dans l'inventaire Cloudflare consulté ; ses endpoints de settings/deployments retournent 404.
- Le Pages Preview `prochelia` ne possède pas de binding `NEXUS_SUPRA`.

**GitHub et limites :**
- API PR #989 est Draft, HEAD `a47d97873e6a8e254ecf04359b0b57110b1af44f`. Les contrôles exact-head V7, migration SQL, Worker build et validation NEXUS (tests sécurité/comportement et runtime deux tenants) sont SUCCESS, mais ce sont des tests de branche, pas un déploiement hébergé.
- API PR #1018 ajoute un catalogue de 23 spécialistes à la file durable sur #989 ; tous restent consultatifs, sans outils externes ni droits d'écriture.
- Frontend PR #157 raccorde l'interface à la file via le Pages BFF, mais son smoke test est structurel seulement ; le BFF renvoie explicitement `NEXUS_SERVICE_BINDING_UNAVAILABLE` si le binding manque.
- Les tests runtime NEXUS utilisent des réponses modèle simulées/stubs ; ils ne prouvent pas une inférence Workers AI réelle, un crash recovery hébergé ou une exploitation H24/7.
- Le restore NEXUS doit être propre à la D1/R2 NEXUS. Un succès de restauration du bucket Preview partagé ne valide pas ce laboratoire.

**Décision :** le schéma de Lab existe désormais, mais le runtime NEXUS n'est pas déployé et le binding Pages manque. Ne pas rejouer les migrations 0000–0025. Prochaine séquence : vérifier lignée et restore propre au NEXUS Lab, réconcilier #989/#1018 avec la fondation tenant actuelle, déployer uniquement via procédure approuvée, vérifier le vrai appel Workers AI, puis E2E authentifié multi-tenant et binding Pages Preview.

### C. BELYBUZ LIVE Lab — studio créateur et recette d'expérience

- Frontend PR #155 est une expérience de studio LIVE avec interactions locales de démonstration (chat, invités, cadeaux, modération, tendances et calculateur de partage illustratif). Elle ne capture/diffuse pas de média réel, ne connecte pas une audience temps réel, n'exécute pas de vrais agents et ne traite aucun paiement.
- Frontend PR #156 ajoute le panneau ÉLÉNA et la préparation locale d'un rapport vers NEXUS ; aucune surveillance 24/7 réelle, analyse de messages réels, connexion serveur ou sanction n'est activée.
- Ce laboratoire valide l'expérience, les scénarios fictifs et l'ergonomie ; il n'est pas le laboratoire D1 E2E ni le runtime NEXUS.

**Décision :** conserver les prototypes comme maquettes explicitement étiquetées. La connexion à une diffusion réelle, aux agents et à la modération exige les fondations sécurité, consentement, streaming, runtime et E2E dédiées.

## 9. Synthèse de maturité vérifiée au 22/12/2026

| Composant | État observé | Ce qui manque avant de le déclarer opérationnel |
|---|---|---|
| Organisation des agents | Gouvernance et catalogue documentés ; 23 spécialistes consultatifs sur une branche Draft | Runtimes, habilitations, outils connectés, alertes, budgets, logs et tests hébergés par agent |
| NEXUS SUPRA | Queue et tests runtime sur branche Draft | Worker Cloudflare absent, D1/restore spécifique à certifier, binding Pages absent, vraie inférence et E2E hébergé |
| ÉLÉNA | Spécification et UI de démonstration | Analyse LIVE réelle consentie, pipeline serveur, mesures qualité, recours, supervision et tests |
| E2E Lab | D1 migrée, Worker déployé antérieurement, R2 EU présents, backup chiffré observé | Provenance SHA, CORS, observabilité, Pages/BFF isolé, exact-head health/readiness, E2E complet, nettoyage et restore |
| LIVE Lab | Prototype frontend local | Diffusion réelle, infrastructure média, sécurité opérationnelle, intégration agents et recette serveur |
| H24/7 entreprise | Architecture cible et automatisations planifiées | Orchestration durable en service, alertes acquittées, astreinte, reprise après panne et preuves continues |

**Règle de statut :** « ressource créée », « migration appliquée », « Worker présent », « CI verte », « test E2E réussi » et « exploitation H24/7 » sont des preuves différentes. Ne jamais les fusionner en un seul statut « opérationnel ».

