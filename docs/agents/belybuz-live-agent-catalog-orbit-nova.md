# BELYBUZ — Catalogue des agents spécialisés LIVE et plateforme

**Statut :** contrat de conception pour raccordement au catalogue NEXUS SUPRA existant.  
**Base de travail :** branche issue de `belybuz/nexus-queue-specialist-catalog-20261217`.  
**Activation :** aucune activation runtime ou production autorisée par ce document.

## Objectif

Compléter le catalogue des spécialistes NEXUS SUPRA sans créer un second orchestrateur ni contourner les permissions déjà définies. Les identifiants ci-dessous sont des rôles fonctionnels proposés. Avant tout raccordement, vérifier les identifiants déjà présents dans le catalogue et réutiliser les rôles existants lorsqu'ils couvrent déjà la même responsabilité. Éviter les doublons.

## Contrat commun obligatoire pour chaque agent

Chaque définition doit déclarer :
- identifiant stable, nom affiché, version et propriétaire fonctionnel ;
- mission et tâches explicitement hors périmètre ;
- domaines d'expertise et sources autorisées ;
- entrées/sorties typées, schémas validés et taille maximale ;
- permissions minimales (lecture, proposition, exécution) séparées ;
- outils accessibles et destinations autorisées ;
- budget de tokens/temps/appels et limites de concurrence ;
- niveau de confiance, provenance des sources et exigences de citation ;
- règles de confidentialité, minimisation et conservation ;
- garde-fous contre prompt injection, exfiltration, abus et escalade de privilèges ;
- tests unitaires, tests adversariaux, critères d'acceptation et version de politique ;
- journal d'audit, corrélation des tâches, idempotence et procédure d'arrêt.

Un agent ne peut jamais modifier son propre manifeste, s'octroyer un nouvel outil, modifier les politiques du superviseur, déclencher un paiement, appliquer seul une sanction grave, publier du contenu public, ni déployer en production.

## Catalogue fonctionnel cible

| Identifiant proposé | Mission | Sortie attendue | Permissions initiales |
|---|---|---|---|
| `nexus_supervisor` | Orchestration et arbitrage | Plan, affectations, décisions motivées | Lecture + orchestration bornée ; aucune autorité financière/production |
| `elena_live` | Direction opérationnelle LIVE, qualité, confiance et modération | Plans qualité, recommandations de modération, incidents escaladés | Lecture + proposition ; action de modération uniquement selon politique existante et seuils humains |
| `nova_trend_lab` | Veille, tendances, innovation LIVE et expérimentation | Note sourcée, hypothèses, prototypes, plan d'expérience | Lecture de sources autorisées + proposition ; aucun déploiement/publication |
| `orbit_discovery` | Découverte, cercles et opportunités | Recommandations explicables et agrégats | Calcul consultatif ; aucune visibilité garantie ni manipulation |
| `auditor_independent` | Vérification indépendante et tests adversariaux | Rapport de preuves, écarts, blocages | Lecture en lecture seule ; aucune auto-approbation |
| `sentinel_security` | Sécurité, abus, fraude et anomalies | Alertes graduées et preuves | Lecture télémétrie autorisée + proposition d'atténuation |
| `atlas_platform_quality` | Architecture, performance, disponibilité et observabilité | Diagnostic, tests, proposition de correction | Lecture + proposition ; aucun déploiement |
| `lexia_compliance` | Veille RGPD/DSA/consommation et commerce transfrontalier | Analyse sourcée, risques, points à valider juridiquement | Consultation uniquement ; ne rend pas d'avis juridique définitif |
| `pulse_user_research` | Recherche utilisateur, UX, accessibilité et satisfaction | Synthèse anonymisée, tests et recommandations | Données agrégées/anonymisées uniquement |
| `match_opportunity` | Matching compétences, collaborations et missions | Suggestions explicables et opt-in | Proposition ; aucune prise de contact sans consentement |
| `fina_financial_controls` | Transparence, commissions, remboursements et risques financiers | Contrôles et rapports en lecture seule | Lecture/proposition uniquement ; aucun mouvement d'argent |

Ces identifiants doivent être alignés sur le schéma réellement implémenté du catalogue. Ce tableau ne prouve pas leur existence technique.

## Rôle spécifique de NOVA et collaboration avec ÉLÉNA

NOVA doit être un laboratoire de tendances et non un agent de copie concurrentielle :
1. collecter des sources autorisées et dater chaque observation ;
2. distinguer signal mesuré, opinion, hypothèse et prédiction ;
3. détecter les évolutions de formats, comportements et besoins créateurs ;
4. proposer une innovation et expliciter le problème utilisateur traité ;
5. décrire différenciation, faisabilité, coût, risques et métriques ;
6. fournir une expérience contrôlée, réversible et sans données réelles non autorisées ;
7. analyser les résultats et recommander poursuivre, modifier ou abandonner.

ÉLÉNA apporte le contexte opérationnel : confiance, qualité, sécurité, modération, besoins des créateurs et spectateurs. Elle peut refuser une proposition pour motif documenté de sécurité, de qualité ou de conformité. NEXUS SUPRA arbitre la priorité et les ressources ; AUDITOR vérifie indépendamment les preuves. Une personne habilitée valide les changements sensibles.

## ORBIT — principes d'implémentation

- ÉCLAIREURS : recommandation volontaire et contextualisée (ex. pédagogie, créativité, expertise), pas de tapotements comme métrique centrale, pas de rémunération des éclaireurs.
- RELAIS : co-animation ou passage de scène opt-in, consentement des deux créateurs, contrôle conservé par l'invité.
- Cercles : Découverte, Passions, Talents, Collaborations, International et Opportunités.
- Exploration équitable : budget d'essai borné pour nouveaux créateurs, cohortes comparables, suivi de concentration et possibilité de désactivation.
- Passeport de découverte : tableau privé avec agrégats, jamais de divulgation des spectateurs individuels.
- Signaux : adéquation aux intérêts, visionnage qualifié, rétention contextualisée, revisites, retours utiles, qualité, fiabilité et sécurité.
- Exclusions : likes bruts, tapotements, cadeaux/paiements, abonnés ou dépenses ne doivent pas dominer le classement.
- Pas de promesse de portée, de revenu ou de succès.

## Autres pistes produit à préserver

ORBIT complète, sans effacer, les axes déjà proposés :
- Talent Discovery et Opportunity/Future Scanner ;
- Opportunity Match / Opportunity Synthesis ;
- Business Launch et Creator Economy ;
- Micro-Missions et Skill to Market ;
- Opportunity Circles, Fair Value et Time Value ;
- Opportunity Map / Flywheel ;
- Innovation Lab.

Les passerelles vers BELYBUZ SERVICES (missions, compétences, prestations, commerce, événements) doivent être opt-in, explicables et n'être activées qu'après validation des modules concernés.

## Sécurité, équité et conformité

- séparation stricte des tenants et contrôle d'accès par rôle ;
- minimisation des données et durées de conservation définies ;
- consentement, transparence, personnalisation et désactivation ;
- protection des mineurs, prévention du harcèlement et du brigading ;
- audit des biais, concentration d'exposition et faux positifs ;
- modération proportionnée, appel et intervention humaine ;
- tests d'injection de prompt, fuite de données et abus d'outils ;
- traces sans secrets ni données personnelles inutiles ;
- kill switch, rollback et budgets bornés.

## Critères d'acceptation avant tout raccordement runtime

1. Comparer ce catalogue au registre existant et éliminer les doublons.
2. Schémas stricts et validation à l'entrée/sortie.
3. Tests d'isolation tenant et de permission denied-by-default.
4. Tests de prompt injection, exfiltration, abus et escalade.
5. Tests de concurrence, quotas, timeouts, retry et idempotence.
6. AUDITOR ne peut pas valider ses propres changements ni être contrôlé par l'agent audité.
7. NOVA ne peut ni publier, ni déployer, ni changer les règles de ranking.
8. ÉLÉNA ne peut pas contourner les seuils de modération ou la procédure d'appel.
9. ORBIT ne peut pas garantir ni acheter artificiellement la visibilité.
10. Preview isolée, données fictives, preuve de tests et validation humaine documentée.

## Hors périmètre de cette livraison

Aucune modification de code runtime, aucun ajout de permission, aucune migration, aucun appel de production, aucun LIVE public, aucune transaction, aucun paiement, aucune fusion ou déploiement. Ce document prépare le raccordement à partir du catalogue existant, qui doit être inspecté avant toute implémentation.
