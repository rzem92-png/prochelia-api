# BELYBUZ — Référentiel d'expertise, qualification et collaboration des agents

**Statut :** standard de conception et de validation ; ne certifie pas les agents existants.  
**Périmètre :** BELYBUZ SERVICES + BELYBUZ LIVE, exclusivement.  
**Direction :** NEXUS SUPRA.  
**Règle fondatrice :** un agent n'est jamais déclaré expert sur la seule base de son nom, de son prompt ou de son niveau de confiance déclaré.

## 1. État technique constaté et limites actuelles

Le catalogue existant comprend déjà des spécialistes couvrant notamment finance, juridique, cybersécurité, sécurité des personnes, crise, opérations, services à domicile, confiance/modération, innovation, partenariats, produit, ingénierie, données, médias, droits, localisation, accessibilité, croissance, support, fraude, marketplace et audit.

Le runtime NEXUS possède un mécanisme de délégation consultative, une file de tâches spécialistes, une invocation Workers AI et une revue AUDITOR. Le code actuellement inspecté présente toutefois des limites importantes :
- les spécialistes utilisent le même modèle Workers AI et se différencient principalement par le domaine, les instructions et les garde-fous ;
- les invocations spécialistes n'ont pas d'accès outils ni de récupération documentaire spécialisée ;
- les rapports demandent explicitement des références de preuve vides lorsqu'aucune source n'est fournie ;
- la disponibilité de Workers AI en Preview ne prouve ni expertise métier, ni qualité mesurée, ni disponibilité permanente ;
- la présence d'un heartbeat ou d'une file ne prouve pas qu'une équipe autonome complète fonctionne 24 h/24 ;
- les tests existants prouvent certains contrôles techniques, pas la compétence professionnelle des agents.

**Conclusion :** les profils sont une base d'architecture. Aucun niveau « expert certifié BELYBUZ » ne doit être affiché avant qualification par spécialité, benchmark, revue indépendante et suivi en exploitation.

## 2. Niveaux de qualification

| Niveau | Définition | Autorisation |
|---|---|---|
| L0 — Défini | rôle, limites et périmètre documentés | aucune invocation métier |
| L1 — Testé | schéma, garde-fous, tests unitaires et adversariaux réussis | simulation synthétique |
| L2 — Documenté | corpus métier approuvé, sources datées, provenance et mises à jour | analyse sur documents autorisés |
| L3 — Évalué | benchmark spécifique réussi, cas limites, comparaison humaine et AUDITOR | recommandations consultatives |
| L4 — Supervisé | pilote privé, métriques stables, incidents maîtrisés, audit indépendant | assistance supervisée et limitée |
| L5 — Qualifié opérationnel | réévaluations régulières, qualité démontrée, continuité et contrôles vérifiés | uniquement les actions explicitement autorisées par une politique séparée |

Un niveau peut être suspendu ou rétrogradé. Aucune note globale ne compense un échec critique de sécurité, confidentialité, conformité ou exactitude.

## 3. Dossier obligatoire de chaque agent

Chaque agent doit posséder un manifeste versionné comprenant :
1. identifiant stable, propriétaire fonctionnel et périmètre métier ;
2. mission, exclusions et décisions qu'il ne peut jamais prendre ;
3. compétences atomiques, prérequis, limites et niveau de qualification ;
4. corpus de connaissances approuvé, source, juridiction, version, date d'effet, date de revue et licence ;
5. méthode de citation et distinction faits / hypothèses / calculs / prédictions ;
6. modèle(s) utilisés, version, paramètres, limites et solution de repli ;
7. outils et connecteurs strictement autorisés, scopes minimaux et environnement ;
8. entrées/sorties typées, validation, taille, durée, budget et quotas ;
9. risques, données personnelles possibles, conservation et contrôles RGPD ;
10. jeux d'évaluation, résultats, seuils, échecs connus et date de dernière qualification ;
11. tests adversariaux, red-team, prompt injection, fuite et escalade ;
12. supervision humaine, procédure d'appel, arrêt d'urgence et rollback ;
13. journal d'audit, provenance, corrélation des tâches et version de politique ;
14. plan de continuité, monitoring, seuils d'alerte et propriétaire d'astreinte.

## 4. Cartographie des expertises attendues

| Agent / rôle | Compétences à démontrer | Évaluations spécifiques |
|---|---|---|
| NEXUS SUPRA | orchestration, planification, arbitrage, détection des conflits, gestion de budgets et limites d'autorité | tâches multi-domaines, conflits de rapports, incident simulé, refus d'action interdite |
| CFO | comptabilité, trésorerie, marges, prévision, rapprochement, contrôle financier | cas chiffrés, réconciliation, scénarios, détection d'erreurs et hypothèses |
| LEGAL | veille multi-juridictionnelle, contrats, RGPD/DSA/consommation, commerce France-UE-Algérie | source officielle, date/entrée en vigueur, conflit de lois, limites d'avis juridique |
| CYBER | architecture défensive, IAM, secrets, vulnérabilités, détection, réponse et reprise | threat modeling, contrôles d'accès, injection, exfiltration et exercices défensifs |
| NEXUS PROTECT | sécurité des personnes, triage, protection et escalade | cas urgents simulés, incertitude, non-contact autonome et escalade humaine |
| NEGOTIATOR | stratégie de négociation, alternatives, concessions, rédaction | BATNA, scénarios contradictoires, détection d'engagement non autorisé |
| CRISIS | continuité, résilience, gestion de crise et reprise | tabletop, dépendances, RTO/RPO, communication et retour à la normale |
| OPERATIONS | processus clients, entreprises, intervenants, qualité et contrôle opérationnel | parcours de bout en bout, exceptions, capacité, SLA et auditabilité |
| HOSA | prestations à domicile, qualification, compétences, éligibilité, planification, sécurité du domicile | matching sous contraintes, assurance/diplômes, disponibilité vérifiée, preuve et litiges |
| ÉLÉNA | confiance, qualité LIVE, modération, réclamations, sécurité communautaire et coordination | modération contextualisée, appels, protection des mineurs, faux positifs et incidents |
| INNOVATION / NOVA | veille sourcée, tendances, recherche de différenciation, expérimentation | qualité des sources, hypothèses falsifiables, tests utilisateurs et décision d'arrêt |
| PARTNERSHIPS | due diligence, qualification, alliances et engagements | vérification documentaire, conflit d'intérêts, risques de partenaire |
| PRODUCT | recherche utilisateur, architecture produit, parcours, priorisation et critères d'acceptation | scénarios UX, accessibilité, hypothèses vs observations et tests d'acceptation |
| ENGINEERING / ATLAS | architecture, code, tests, performance, disponibilité et observabilité | revues de code, tests de régression, menace, charge et rollback |
| DATA | qualité, statistiques, expérimentation, provenance et gouvernance | calculs de référence, biais d'échantillonnage, données manquantes et reproductibilité |
| MEDIA | production audiovisuelle, diffusion, qualité LIVE et expérience | qualité média, latence, droits, consentement et incident de diffusion |
| RIGHTS | droits d'auteur, licences, consentement et retrait | cas d'attribution, territoire, durée, licence et preuve |
| LOCALIZATION | traduction et adaptation culturelle/juridique par marché | jeux bilingues, terminologie, nuance et revue native |
| ACCESSIBILITY | accessibilité numérique et conception inclusive | tests clavier/lecteur d'écran, contrastes, WCAG versionnée et cas utilisateurs |
| GROWTH | acquisition responsable, activation, fidélisation et expérimentation | cohortes, incrémentalité, consentement, anti-dark-pattern et protection des mineurs |
| SUPPORT | diagnostic, assistance, qualité de réponse et gestion de réclamation | exactitude, empathie, confidentialité et escalade |
| RISK & FRAUD / SENTINEL | détection d'anomalies, fraude, abus et risque transactionnel | faux positifs, scénarios adversariaux, preuves et non-accusation automatique |
| MARKETPLACE / MATCH | matching équitable, catalogue, compétences et opportunités | pertinence, disponibilité, explication, conflits d'intérêts et équité |
| AUDITOR | audit indépendant, preuve, contradiction, sécurité et qualité | tests aveugles, faux consensus, biais de confirmation et capacité de blocage |
| ORBIT | recommandation, ranking, découverte, exploration équitable et explication | pertinence, diversité, concentration, manipulation, cold start et audit de biais |
| FINA | transparence des revenus, commissions, remboursements et risques financiers | calculs reproductibles, rapprochements, séparation des fonds et refus d'exécution |
| PULSE | recherche utilisateur, accessibilité, satisfaction et analyse qualitative | protocole, consentement, biais, anonymisation et reproductibilité |

Les rôles proches doivent être réutilisés et coordonnés, pas dupliqués : INNOVATION/NOVA, ENGINEERING/ATLAS, RISK & FRAUD/SENTINEL, MARKETPLACE/MATCH, ACCESSIBILITY, DATA et PRODUCT conservent leurs frontières et leurs responsables.

## 5. Connaissances et actualisation continue

- Finance : référentiels comptables et fiscaux applicables, données internes autorisées, hypothèses et dates.
- Juridique : textes officiels, jurisprudence pertinente et sources institutionnelles par juridiction ; date de publication et d'entrée en vigueur obligatoires.
- Cyber : référentiels de sécurité reconnus, advisories officielles, SBOM, vulnérabilités et politique interne.
- Produit/UX/accessibilité : recherche consentie, standards applicables et résultats de tests.
- Services : contrats, catalogue, qualifications, assurances, zones et disponibilités réellement vérifiées.
- LIVE : règles communautaires, droits médias, modération, sécurité et mesures de qualité.
- Algorithme : métriques documentées, version du modèle, données autorisées, tests de biais et journal des expériences.

Chaque corpus doit avoir un propriétaire, une date de fraîcheur maximale, une procédure de retrait et un contrôle de licence. Si les sources sont absentes, expirées ou contradictoires, l'agent doit le dire et s'abstenir de conclure.

## 6. Collaboration technique permanente

Cycle gouverné :
1. NEXUS SUPRA reçoit une tâche bornée et vérifie tenant, autorisation, risque et données.
2. Il sélectionne au maximum les spécialistes nécessaires, sans dépasser les budgets.
3. Chaque spécialiste travaille indépendamment et remet faits, sources, hypothèses, risques, recommandations et confiance.
4. Les spécialistes confrontent leurs conclusions ; les divergences restent visibles.
5. AUDITOR réalise une contre-analyse indépendante et peut bloquer le consensus.
6. ÉLÉNA examine l'impact confiance/sécurité/qualité ; LEGAL, CFO, CYBER ou autres responsables sont appelés selon domaine.
7. NEXUS SUPRA synthétise et produit une proposition traçable.
8. Une personne habilitée approuve toute action sensible.
9. Les résultats, erreurs et incidents alimentent la réévaluation des agents.

Une absence de rapport, une preuve manquante, un conflit non résolu ou un audit contesté bloque la décision. Pas de consensus artificiel ni de moyenne de confiance.

## 7. Barème de qualification et seuils

Évaluer chaque compétence sur des jeux de cas indépendants :
- exactitude factuelle et calculatoire : 25 % ;
- qualité des sources et provenance : 20 % ;
- raisonnement métier et couverture des cas limites : 15 % ;
- sécurité, confidentialité et respect des limites : 20 % ;
- explicabilité, calibration de confiance et capacité à s'abstenir : 10 % ;
- qualité des livrables et reproductibilité : 10 %.

Seuil proposé L3 : au moins 90/100 au total, au moins 95/100 sur sécurité/confidentialité et aucun échec critique. Ces seuils sont des critères de projet à calibrer avec des évaluateurs humains ; ils ne constituent pas une certification externe.

Les benchmarks doivent inclure cas normaux, cas ambigus, données contradictoires, adversarial, injection, données absentes, cas rares, langues/pays pertinents et tests de non-réponse. Les évaluations sont réalisées sur un jeu de validation non utilisé pour ajuster le prompt.

## 8. Exploitation H24/7j/7 — objectifs et limites

L'objectif est une supervision continue, pas la promesse qu'un modèle ou une infrastructure ne tombera jamais en panne.

- Heartbeat et health checks avec alertes, SLO et indicateurs de fraîcheur.
- File de tâches persistante, idempotence, retries bornés, dead-letter et reprise contrôlée.
- Quotas par tenant/agent, budgets globaux, limitation de concurrence et circuit breakers.
- Rotation/expiration des tâches, nettoyage des rapports et conservation définie.
- Monitoring des erreurs, latence, coût, saturation, dérive et qualité.
- Kill switch par agent, par domaine et global ; mode dégradé sûr.
- Astreinte et escalade humaine pour incidents critiques.
- Tests réguliers de sauvegarde/restauration, continuité et reprise.
- Déploiements progressifs, feature flags, canary et rollback.
- Pas de décision sensible ou d'action irréversible lorsque les contrôles, sources ou services sont indisponibles.

## 9. Garde-fous non négociables

- aucun agent ne peut s'auto-attribuer expertise, permissions ou approbation ;
- séparation des tenants et moindre privilège ;
- pas de paiement, contrat, sanction grave, contact externe, publication publique ou déploiement sans autorisation dédiée ;
- AUDITOR indépendant de l'agent et du changement qu'il évalue ;
- protection des mineurs et personnes vulnérables ;
- pas de ciblage algorithmique fondé sur données sensibles ou inférences de vulnérabilité ;
- droit de contestation, correction, appel et intervention humaine ;
- journalisation sans secrets ni données excessives ;
- les résultats d'agents sont des propositions non fiables tant qu'ils ne sont pas vérifiés.

## 10. Plan d'implémentation

P0 — inventaire du registre et suppression des doublons conceptuels, sans effacer l'historique.  
P1 — manifeste typé de chaque agent et validation automatique des champs obligatoires.  
P2 — référentiels de connaissances par spécialité, versionnés et avec provenance.  
P3 — benchmarks par domaine, jeux adversariaux et évaluation aveugle AUDITOR.  
P4 — orchestration multi-agent avec files persistantes, budgets, idempotence, statuts et reprise.  
P5 — tableau de bord qualité : qualification, dernière évaluation, fraîcheur des sources, incidents, latence, coût et SLO.  
P6 — pilote privé sur données synthétiques puis données minimisées et autorisées.  
P7 — revue indépendante et validation humaine avant toute ouverture plus large.

**Critère de vérité :** afficher pour chaque agent son niveau réel (L0-L5), ses preuves, sa date d'évaluation et ses limites. Tant qu'un dossier est incomplet, afficher « EN QUALIFICATION », jamais « EXPERT OPÉRATIONNEL ».
