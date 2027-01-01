# BELYBUZ — Décision d’architecture paiements Stripe Connect

Date: 2027-01-01
Statut: décision métier confirmée ; implémentation Sandbox à réaliser
Environnement autorisé: Stripe test mode uniquement

## Décision validée

BELYBUZ assume le rôle de plateforme marketplace et la responsabilité opérationnelle des flux de paiement et du risque associé. Les fonds destinés à l’intervenant ne doivent être transférés qu’après validation explicite de la mission comme terminée, selon les règles métier et les conditions applicables.

## Architecture cible

- Stripe Connect Marketplace.
- Paiement client créé sur le compte plateforme.
- Separate charges and transfers : le paiement et le transfert sont deux opérations distinctes.
- Le transfert à l’intervenant est déclenché uniquement après une preuve métier vérifiée de fin de mission et une décision de validation autorisée.
- Commission BELYBUZ calculée et conservée dans le grand livre interne, avec rapprochement des montants Stripe.
- Comptes bénéficiaires Connect, onboarding Stripe hébergé ou embarqué, et vérification de la capacité `stripe_transfers` avant tout transfert.
- Webhooks Stripe vérifiés cryptographiquement sur le corps brut, dédupliqués par identifiant d’événement et traités de manière idempotente.
- Remboursements, litiges, annulations, transferts et reversals suivis dans le grand livre et le journal d’audit.

## Garde-fous obligatoires

1. Clés `sk_test_` uniquement sur Preview ; refuser les clés live dans cet environnement.
2. Aucun paiement, transfert, remboursement ou payout live.
3. Ne jamais déduire qu’une mission est terminée du seul statut Stripe ; exiger une preuve métier et une validation serveur autorisée.
4. Ne jamais libérer les fonds sur la base d’un appel navigateur ou d’une requête Gérante non authentifiée.
5. Contrôler montant, devise, bénéficiaire, commission, tenant, mission et idempotence avant chaque mouvement.
6. Webhook signé obligatoire ; aucun endpoint de confirmation manuelle ne peut marquer un paiement comme payé.
7. Utiliser une transaction/batch D1 atomique pour l’enregistrement d’événement, l’état financier et le journal, avec gestion des événements rejoués et reçus hors ordre.
8. Ne pas traiter les fonds comme un service d’entiercement (escrow). Les disponibilités, délais, réserves, restrictions et responsabilités dépendent du contrat Stripe et du droit applicable.
9. L’activation de Production reste interdite jusqu’à recette Sandbox E2E, tests de remboursement/litige, rapprochement, revue sécurité/RGPD/juridique et approbation humaine explicite.

## Parcours Sandbox à valider

- Création et onboarding d’un compte intervenant Connect.
- Confirmation de l’activation de la capacité de transfert.
- Création d’un PaymentIntent client avec idempotence.
- Paiement confirmé par webhook Stripe signé.
- Mission en attente de validation : aucun transfert émis.
- Mission validée côté serveur : transfert du montant net à l’intervenant, relié au paiement par un identifiant de groupe et une référence source.
- Échec ou rejeu de transfert : aucune double libération, état récupérable et audit.
- Remboursement total/partiel et reversal si nécessaire.
- Litige, chargeback et rapprochement comptable.
- Tests négatifs : signature invalide, événement dupliqué, tenant incorrect, montant modifié, mission non terminée, bénéficiaire non activé, clé live, idempotency key réutilisée.

## État actuel

Cette décision ne signifie pas que le PSP est implémenté ou activé. Le code actuel demeure fail-closed. Le compte Stripe connecté est en mode test, mais aucun mouvement d’argent n’a été exécuté dans le cadre de cette décision. L’implémentation doit être réalisée et validée dans une branche dédiée, puis testée sur le Worker Preview et la D1 Preview uniquement.
