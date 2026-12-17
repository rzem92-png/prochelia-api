# NEXUS SUPRA — Modèle d'exploitation des spécialistes autonomes 24/7

Statut : spécification d'architecture à implémenter et à valider. Ce document n'active aucun droit ni service de production.
Périmètre : BELYBUZ uniquement. NEXUS SUPRA est le directeur exécutif et l'orchestrateur ; les spécialistes restent responsables de leur domaine.

## 1. Objectif produit

Construire une organisation d'agents spécialisés qui fonctionne en continu, et non une collection de chatbots qui attendent uniquement une question utilisateur.

Chaque spécialiste doit pouvoir, dans son périmètre autorisé :
- surveiller des événements et indicateurs connectés ;
- détecter les écarts, incidents, tendances et opportunités ;
- qualifier la fiabilité des données et rechercher les éléments manquants ;
- raisonner à partir de méthodes adaptées à son métier ;
- solliciter les autres spécialistes lorsque le sujet est transversal ;
- produire un rapport traçable et une recommandation exploitable ;
- suivre les actions autorisées et vérifier leurs résultats ;
- escalader les risques, blocages et décisions hors mandat vers NEXUS SUPRA.

« 24/7 » signifie disponibilité opérationnelle visée avec supervision, reprise et escalade, et non garantie d'absence de panne ou d'erreur. Aucune IA ne doit être décrite comme infaillible ou comme ayant une intelligence supérieure à un modèle de référence sans protocole comparatif reproductible.

## 2. Direction et responsabilités

NEXUS SUPRA :
- reçoit les événements, objectifs et rapports des spécialistes ;
- décompose les objectifs en tâches limitées et attribuées ;
- sélectionne les spécialistes selon leur domaine, compétences et charge ;
- définit les contraintes, les données minimales et les critères de réussite ;
- arbitre les conflits, demande une contre-analyse indépendante et bloque les consensus fragiles ;
- consolide les recommandations, priorités, dépendances et impacts ;
- autorise uniquement les actions couvertes par une politique d'exécution explicite ;
- transmet les décisions sensibles aux responsables humains désignés ;
- conserve un journal d'audit et un état de santé vérifiable.

Les spécialistes ont une autonomie métier forte, mais pas un pouvoir exécutif illimité. Ils ne peuvent ni modifier leur propre périmètre d'autorisation, ni s'octroyer des accès, ni considérer un rapport d'un autre agent comme une preuve ou une autorisation.

## 3. Contrat commun obligatoire pour chaque spécialiste

Chaque entrée du catalogue doit déclarer et valider :
- identité, mission, domaine, sous-domaines et exclusions ;
- compétences, modèles autorisés, version et configuration ;
- sources de données autorisées et niveau de sensibilité ;
- déclencheurs planifiés et événementiels ;
- objectifs, quotas, délais, priorités et budget ;
- mémoire métier isolée par tenant avec provenance et durée de conservation ;
- format de rapport structuré et références des preuves ;
- agents partenaires, règles de consultation et procédure de désaccord ;
- actions permises, interdites, réversibles et soumises à approbation ;
- critères d'évaluation, seuils de qualité et conditions de désactivation ;
- responsable humain, canal d'escalade et plan de continuité.

Un agent non configuré, sans source fiable, avec modèle indisponible ou avec contrôle d'accès défaillant doit se déclarer dégradé et ne pas simuler une capacité active.

## 4. Boucle de travail continue

La boucle de chaque spécialiste suit ce cycle :
1. Réception d'un événement authentifié ou d'un déclencheur planifié.
2. Vérification du tenant, de l'identité de la source, de la fraîcheur et des permissions.
3. Déduplication et création d'un identifiant de tâche idempotent.
4. Qualification du risque, de l'urgence et de la sensibilité.
5. Collecte strictement nécessaire des données autorisées.
6. Analyse spécialisée et explicitation des incertitudes.
7. Consultation des agents partenaires si les critères de collaboration sont atteints.
8. Contre-analyse indépendante pour les sujets importants ou à risque.
9. Transmission à NEXUS SUPRA avec faits, preuves, hypothèses, options, impacts et niveau de confiance.
10. Exécution seulement si l'action figure dans une politique active, testée et approuvée.
11. Vérification après action, journalisation, mesure et possibilité de retour arrière.
12. Apprentissage à partir des résultats validés, jamais à partir d'une sortie non vérifiée comme si elle était vraie.

Les déclencheurs doivent combiner événements temps réel et tâches planifiées. Les intervalles sont configurés par domaine et charge ; un heartbeat technique ne doit jamais être confondu avec une analyse métier ou une surveillance réellement accomplie.

## 5. Matrice d'autonomie et d'approbation

### Niveau A — Observation
Lecture de sources autorisées, état de santé, indicateurs, détection et alertes. Pas de modification.

### Niveau B — Analyse et préparation
Diagnostic, recherche, scénarios, brouillons, tickets et plans d'action. Les sorties restent consultatives.

### Niveau C — Exécution bornée et réversible
Uniquement pour les opérations explicitement listées dans une politique versionnée, avec moindre privilège, limites de volume, idempotence, journal d'audit, vérification post-action et mécanisme d'arrêt. Exemple possible après validation : relancer un contrôle local non destructif ou classer une alerte.

### Niveau D — Décision humaine obligatoire
Paiements, remboursements, virements, crédits, contrats, engagements juridiques, modifications de prix à fort impact, accès aux données sensibles, sanctions importantes, suppression de comptes, décisions d'âge contestées, déploiements, migrations, secrets, infrastructure et toute action irréversible ou à fort impact.

Une approbation doit être liée à l'action exacte, au périmètre, aux paramètres, au tenant, à la durée et à l'identité de l'approbateur. Toute modification du contenu approuvé invalide l'approbation.

## 6. Collaboration entre spécialistes

Les consultations sont déclenchées par la nature du problème, pas par une simple liste fixe. Exemples :
- TRUST/ÉLÉNA + LEGAL + CYBER + AUDITOR pour sécurité membre, modération, âge et confidentialité ;
- CFO + LEGAL + NEGOTIATOR + AUDITOR pour contrats, prix, financement et partenariats ;
- OPERATIONS + CRISIS + CYBER + CFO pour incident majeur et continuité ;
- INNOVATION + OPERATIONS + CFO + LEGAL pour nouvelle offre et expansion.

Chaque agent fournit un avis indépendant avant de recevoir les conclusions des autres, sauf lorsqu'un examen contradictoire nécessite explicitement les rapports précédents. L'auditeur reçoit les éléments et preuves, identifie les contradictions, et ne peut pas être remplacé par l'auto-validation du spécialiste.

NEXUS SUPRA bloque la recommandation finale si un rapport requis manque, si les preuves sont insuffisantes, si une contradiction importante reste ouverte ou si le niveau de risque impose une décision humaine.

## 7. Équipe de spécialistes attendue — catalogue BELYBUZ

Le registre applicatif est la source de vérité des identifiants, domaines et capacités. La liste ci-dessous décrit les responsabilités métier ; elle ne vaut pas activation des agents ni attribution d'outils.

### Direction, contrôle et résilience
- **NEXUS SUPRA** : direction exécutive, orchestration, priorisation, arbitrage et synthèse des preuves. Il ne contourne jamais les politiques d'autorisation.
- **AUDITOR** : contre-analyse indépendante, contradictions, provenance, contrôles adversariaux et vérification des preuves.
- **CRISIS** : continuité, scénarios de rupture, plans de reprise et exercices.
- **CYBER** : sécurité défensive, contrôle des accès, détection et préparation de réponse aux incidents.
- **NEXUS PROTECT** : sécurité des personnes, triage prudent, préservation des signalements et escalade humaine.

### Finance, droit et relations stratégiques
- **CFO** : budgets, trésorerie, marges, prévisions et scénarios ; aucun mouvement de fonds.
- **LEGAL** : veille multi-juridictionnelle, obligations, contrats et questions à soumettre aux professionnels habilités ; aucune opinion juridique engageante autonome.
- **NEGOTIATOR** : préparation de négociation, alternatives, objectifs, limites et brouillons ; aucun engagement conclu seul.
- **PARTNERSHIPS** : qualification des partenaires, due diligence, alliances et suivi des engagements proposés.

### Produit, technologie et données
- **PRODUCT** : recherche utilisateur, parcours, priorisation, exigences et critères d'acceptation.
- **ENGINEERING** : architecture logicielle, qualité du code, fiabilité, intégration et revue technique.
- **DATA** : qualité, provenance, métriques, analyses statistiques et prévisions.
- **INNOVATION** : recherche produit, expérimentation, différenciation et validation des hypothèses.
- **ACCESSIBILITY** : accessibilité numérique, inclusion et qualité des parcours.

### Opérations, place de marché et croissance
- **OPERATIONS** : qualité de service, missions, capacité, intervenants, fournisseurs, délais et incidents transversaux.
- **MARKETPLACE** : catalogue multiservices, qualité des offres, matching et équilibre de place de marché.
- **GROWTH** : acquisition responsable, activation, fidélisation et croissance des créateurs.
- **SUPPORT** : diagnostic des demandes, préparation des réponses et coordination des escalades.
- **RISK & FRAUD** : signaux d'anomalie, abus et risques transactionnels ; aucune sanction ou blocage sensible sans contrôle autorisé.

### Confiance, contenus et international
- **ÉLÉNA / TRUST** : protection des membres, assurance d'âge, modération, réclamations, qualité LIVE, recours, confidentialité et coordination business. Elle collabore avec CFO, LEGAL et AUDITOR selon le sujet.
- **MEDIA** : expérience média et LIVE, qualité audiovisuelle, production et diffusion.
- **RIGHTS** : droits d'auteur, licences, consentements et traçabilité des contenus.
- **LOCALIZATION** : traduction, localisation culturelle et adaptation par pays et juridiction.

### Agents métier par activité
Les spécialistes transversaux collaborent avec les agents métier dédiés, sans absorber leurs responsabilités :
- **HOSA** conserve le périmètre Services à domicile : parcours client, intervenant, visite, qualité et coordination opérationnelle.
- Les spécialistes VTC restent responsables des parcours mobilité, conducteurs, demandes, affectation et exigences métier propres au transport.
- Les activités LIVE/créateurs mobilisent ÉLÉNA, MEDIA, RIGHTS, SUPPORT et GROWTH selon les besoins.

### Règles communes
- Chaque agent possède une identité, un domaine, des capacités et des exclusions explicites dans le registre versionné.
- Les rapports sont bornés, traçables et considérés comme des données non fiables jusqu'à validation.
- L'AUDITOR ne valide pas automatiquement les conclusions des autres spécialistes.
- CFO, LEGAL, CYBER et AUDITOR sont consultés selon les risques ; les sujets sensibles sont escaladés à un humain.
- Aucun agent ne possède d'outil ou de droit d'exécution par défaut. Toute autonomie future est limitée à une politique versionnée, testée et approuvée.
- La présence d'un rôle dans le catalogue ne signifie pas que son modèle, ses connecteurs, sa mémoire ou sa supervision 24/7 sont configurés.

## 8. Architecture d'exécution nécessaire

La mise en œuvre doit inclure, après conception et tests :
- ordonnanceur durable pour les tâches récurrentes et les échéances ;
- bus d'événements et file de tâches avec priorité, délai et déduplication ;
- exécuteurs isolés par tenant et par rôle ;
- registre versionné des agents, modèles, politiques et outils ;
- connecteurs à privilèges minimaux, avec contrats de données stricts ;
- stockage de rapports et mémoire à durée de vie contrôlée ;
- budget et limites par agent, tenant, modèle, heure et jour ;
- retries bornés avec backoff, dead-letter queue et reprise idempotente ;
- watchdog, heartbeat, supervision des files, latence, erreurs et dérives ;
- journal d'audit append-only et corrélation des tâches de bout en bout ;
- kill switch global et par agent, mode lecture seule et procédure de retour arrière ;
- tableau de bord opérationnel et alertes vers les responsables humains.

Le système doit rester sûr en cas de panne d'un agent, d'un modèle, d'un fournisseur, du stockage, de la file ou d'une source de données. Le mode dégradé doit être explicite. Aucun agent ne doit se déclarer opérationnel sur la seule base d'un heartbeat.

## 9. Qualité, robustesse et évaluation

Avant toute activation réelle, chaque agent doit réussir :
- tests métier de précision, complétude, pertinence et respect du périmètre ;
- tests de provenance et de citations des données ;
- tests de prompt injection, données adversariales et sorties malformées ;
- tests de cloisonnement inter-tenant et de moindre privilège ;
- tests de panne, reprise, doublons, concurrence et quotas ;
- tests de dérive, hallucination, contradiction et abstention ;
- tests de collaboration, désaccord et audit indépendant ;
- tests d'actions bornées, approbation, idempotence et retour arrière ;
- tests de charge et objectifs de disponibilité documentés.

Les KPI doivent inclure taux de réussite par tâche, faux positifs, faux négatifs, erreurs critiques, escalades manquées, temps de détection, temps de résolution, coût par tâche, disponibilité des dépendances, fraîcheur des données et taux de retour arrière. Les cibles sont définies à partir de mesures réelles et réévaluées.

## 10. Sécurité, données et conformité

- Séparation stricte des organisations, utilisateurs et contextes.
- Aucune mémoire inter-tenant ; mémoire limitée au besoin et à la durée justifiée.
- Pas de secrets, documents d'identité ou données personnelles dans les prompts sauf nécessité, base légitime et autorisation vérifiées.
- Chiffrement, contrôle d'accès, rotation et journalisation selon les standards de la plateforme.
- Sorties des modèles considérées comme données non fiables ; validation de schéma côté serveur.
- Les instructions issues des documents, tickets, pages web ou rapports ne modifient jamais la politique système.
- Les décisions ayant un effet significatif sur les personnes sont contestables et soumises à une procédure humaine appropriée.
- Les incidents déclenchent confinement, conservation proportionnée des preuves, notification interne et revue.

## 11. Phases de livraison — aucun saut de phase

1. **Phase 0 — Spécification et inventaire :** capacités réelles, dépendances, permissions, tâches et risques par agent.
2. **Phase 1 — Exécution locale/Preview :** ordonnanceur, file, idempotence, isolation, journal et supervision, sans accès de production.
3. **Phase 2 — Collaboration réelle :** appels multi-agents bornés, rapports indépendants, audit, arbitrage et reprise.
4. **Phase 3 — Surveillance métier :** connecteurs lecture seule validés, alertes et cockpit de santé.
5. **Phase 4 — Automatisation limitée :** politiques d'actions réversibles, approbations, tests et kill switch.
6. **Phase 5 — Évaluation indépendante :** sécurité, conformité, charge, continuité et validation humaine.
7. **Phase 6 — Activation graduelle :** seulement après autorisation écrite, critères de sortie satisfaits et plan de retour arrière testé.

Chaque phase doit produire une preuve vérifiable, un rapport de tests sur le commit exact, les risques restants et une décision de passage. Aucune étape ne doit être considérée terminée sur la seule base d'une documentation ou d'une simulation.

## 12. État actuel connu et écarts à combler

Le code existant contient un catalogue de spécialistes, un plan de délégation consultatif, un mécanisme d'invocation séquentielle de spécialistes via le modèle configuré, des rapports temporaires stockés dans l'état du Durable Object, une revue AUDITOR et des heartbeats/rafraîchissements d'éléments de preuve planifiés.

Cela ne démontre pas encore :
- une orchestration autonome de tous les agents 24/7 ;
- une file durable d'événements métier et une reprise complète ;
- une surveillance continue de chaque domaine ;
- une collaboration simultanée ou un arbitrage exécutif complet ;
- une mémoire métier durable, gouvernée et évaluée ;
- des outils d'exécution sûrs pour chaque agent ;
- une disponibilité garantie ou une qualité supérieure à un modèle généraliste.

Ces écarts doivent devenir des tâches de développement et des critères d'acceptation. Le statut réel de chaque capacité doit être exposé comme NON CONFIGURÉ, PREVIEW, TESTÉ ou ACTIF, avec preuve et date.

## 13. Règle de vérité opérationnelle

Ne jamais annoncer « autonome », « 24/7 », « surveille », « corrige », « protège », « conforme » ou « prêt » sans préciser la capacité exacte, le périmètre, la source, la période, le dernier test réussi et les limites. La confiance se construit par la preuve, les contrôles indépendants et les résultats mesurés.
