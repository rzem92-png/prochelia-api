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
