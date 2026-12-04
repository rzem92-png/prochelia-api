# BELYBUZ — P0 prototype implementation gap

Date : 2026-12-02  
Statut : gap confirmé par inventaire Git ; aucun module manquant n'a été restauré ou déclaré prêt.  
Périmètre : spécification historique de prototype dans `tests/belybuz-p0-prototype.test.mjs`.

## Constat vérifié

Le test historique `tests/belybuz-p0-prototype.test.mjs` importe 27 modules qui ne sont pas présents dans l'arbre Git du HEAD audité. Les chemins ci-dessous sont donc des contrats de test non implémentés dans ce checkout. Ce test n'est pas exécuté par le workflow BELYBUZ courant ; les quatre contrôles CI verts ne valident pas ces fonctionnalités.

### Catalogue, demandes ORBIT et contrôles de base
- `src/belybuz/catalogue/service.js`
- `src/belybuz/orbit/request-lifecycle.js`
- `src/belybuz/orbit/discovery-service.js`
- `src/belybuz/orbit/idempotency.js`
- `src/belybuz/orbit/quota-guard.js`
- `src/belybuz/orbit/reservation-guard.js`
- `src/belybuz/orbit/reservation-settlement.js`

### Parcours créateur, offre et opportunités
- `src/belybuz/orbit/creator-offer-transparency.js`
- `src/belybuz/orbit/creator-acceptance-preflight.js`
- `src/belybuz/orbit/creator-delivery-lifecycle.js`
- `src/belybuz/orbit/dispute-review-preflight.js`
- `src/belybuz/orbit/creator-opportunity-match.js`
- `src/belybuz/orbit/creator-payout-readiness.js`
- `src/belybuz/orbit/creator-discovery-consent.js`
- `src/belybuz/orbit/creator-discovery-query-safety.js`
- `src/belybuz/orbit/opportunity-source-provenance.js`
- `src/belybuz/trust/trust-evidence-eligibility.js`

### Appels, recours, conservation et décisions
- `src/belybuz/orbit/creator-appeal-submission.js`
- `src/belybuz/orbit/creator-appeal-review-eligibility.js`
- `src/belybuz/orbit/creator-appeal-evidence-access-preflight.js`
- `src/belybuz/orbit/creator-appeal-adjudication-preflight.js`
- `src/belybuz/orbit/creator-appeal-outcome-notice-preflight.js`
- `src/belybuz/orbit/creator-appeal-notice-delivery-preflight.js`
- `src/belybuz/orbit/creator-appeal-retention-disposition-preflight.js`
- `src/belybuz/orbit/creator-appeal-legal-hold-source-preflight.js`
- `src/belybuz/orbit/creator-appeal-retention-recheck-preflight.js`
- `src/belybuz/orbit/appeal-disposition-approval-quorum-preflight.js`

## Pourquoi ce n'est pas un simple problème CI

Le fichier de test décrit des contrats fonctionnels (catalogue public, demande utilisateur, transitions d'état, idempotence, quotas, réservations, offres, acceptation/livraison, litiges, payouts, consentement, provenance, recours et conservation). Ajouter les noms de fichiers vides ou exclure les assertions ne fermerait pas le blocage.

Le test est actuellement un artefact de spécification non exécuté. Il doit rester visible comme gap et ne doit pas être compté parmi les tests réussis.

## Ordre de réalisation requis

1. **Contrats purs et déterministes :** catalogue, lifecycle des demandes, discovery, idempotence, quotas. Validation stricte des objets, identités serveur, tenant, versions, dates, limites et champs autorisés.
2. **Cycle économique :** réservation, règlement, transparence des offres, acceptation, livraison, litiges et readiness payout. Aucun mouvement d'argent ni appel PSP dans ces modules de préflight.
3. **Découverte et confiance :** consentement, sûreté des requêtes, provenance de source et éligibilité des preuves.
4. **Recours et conservation :** soumission, admissibilité, accès aux preuves, adjudication, notification, legal hold, recheck, quorum indépendant et séparation des tâches.
5. Pour chaque module : tests unitaires adversariaux, données synthétiques, invariants tenant, immutabilité, idempotence, rejeu, accessors/proxies, dates limites et erreurs.
6. Réintégrer le test historique dans le workflow BELYBUZ uniquement lorsque tous les imports existent et que le test complet passe. Ne jamais le faire passer en supprimant ou en affaiblissant ses assertions.
7. Ensuite seulement, concevoir la persistance atomique, l'autorité serveur, le CAS, les événements append-only et les E2E authentifiés dans un backend BELYBUZ autonome.

## Interdictions

- Ne pas déclarer ces fonctionnalités livrées sur la base de leurs seules spécifications.
- Ne pas brancher ces modules sur le Worker PROCHÉLIA.
- Ne pas activer les réservations, les payouts, les règlements, les recours ou les traitements de données réels avant l'architecture autonome, les permissions et les tests E2E.
- Ne pas réduire les tests historiques pour obtenir artificiellement un résultat vert.

## Décision

**NO-GO fonctionnel sur le périmètre de ce prototype P0** tant que les 27 modules et leurs contrats ne sont pas implémentés, testés et intégrés dans le backend BELYBUZ séparé. Ce constat est distinct des quatre workflows CI réussis sur le HEAD audité.
