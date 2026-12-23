# BELYBUZ API — Contrats LIVE ORBIT / ÉCLOSION / EMPREINTE

**Statut :** conception contractuelle uniquement. Aucun schéma D1, endpoint ou Worker runtime n'est créé ici. Les noms sont conceptuels et doivent être comparés au code et au registre existants avant implémentation.

## Objets proposés
- `LiveIntent` : objectif déclaré, mode, thème, langue, visibilité, accessibilité, consentements.
- `LiveSessionContext` : contexte minimal, tenant, préférences autorisées et version de politique.
- `DiscoveryCandidate` : candidat, éligibilité, exclusions, provenance, expiration.
- `Recommendation` : candidat, motifs explicables, version de politique, signaux autorisés, score décomposé et limites d'exposition.
- `Contribution` : apport à une intention, auteur, type, statut, consentement et preuve minimale.
- `Artifact` : résultat collectif, auteurs, droits déclarés, visibilité et révisions.
- `Attribution` / `Empreinte` : attribution opt-in, catégorie, personnes concernées, preuve, contestation et révocation.
- `RelayInvitation` : invitation, acceptation bilatérale, permissions, durée et retrait.
- `DiscoveryPassport` : agrégats privés, jamais un graphe public de spectateurs.
- `RankingPolicyVersion` : version immuable, objectifs, signaux, exclusions, seuils et approbations.
- `ExperimentRecord` : hypothèse, cohorte, durée, garde-fous, résultats, décision et rollback.

## Invariants
1. Toute opération est tenant-scoped et autorisée par rôle.
2. Données nécessaires seulement ; aucune catégorie sensible ni inférence de vulnérabilité.
3. Chaque recommandation est traçable à une politique versionnée et à des raisons explicables.
4. Exclusions sécurité, consentement, confidentialité et statut appliquées avant classement.
5. Gifts, dépenses et abonnés ne peuvent acheter une position organique.
6. Exploration équitable bornée et mesurée ; aucune garantie de portée.
7. Contributions/Empreintes opt-in, contestables, corrigibles et révocables.
8. Artefacts : auteurs et droits explicites, aucune cession automatique.
9. RELAIS exige l'acceptation explicite des deux côtés.
10. Permissions d'écriture/publication interdites par défaut aux agents.

## Autorités
ORBIT calcule sans modifier la politique ; NOVA propose sans exécuter ; ÉLÉNA contrôle qualité/sécurité et peut demander suspension ; AUDITOR audite en lecture indépendante ; NEXUS SUPRA orchestre sans auto-élévation ; un humain habilité approuve les changements sensibles. Toute politique doit être versionnée, justifiée, testée hors ligne, auditée, approuvée et réversible.

## Sécurité et acceptation avant runtime
Validation stricte, identifiants opaques, isolation tenant, permission-denied-by-default, idempotence, quotas, timeouts, audit sans secrets, retrait du consentement, recours sur attribution, protection prompt injection/brigading/exfiltration, kill switch et rollback. Tests de charge, équité par cohortes, explicabilité, manipulation, fuite inter-tenant, panne et restauration. Revue indépendante AUDITOR et approbation humaine obligatoires.

**Hors périmètre :** aucune migration D1, endpoint, Worker, activation d'agent, entraînement, collecte, déploiement, transaction ou paiement.
