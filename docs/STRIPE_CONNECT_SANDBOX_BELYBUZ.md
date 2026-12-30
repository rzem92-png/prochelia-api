# Stripe Connect Sandbox — BELYBUZ

## Architecture choisie

PROCHÉLIA est traité comme une marketplace : le paiement client est créé sur le compte plateforme, puis le versement au prestataire est déclenché séparément après la condition métier de libération de mission. Le flux retenu est donc **Separate charges and transfers**, et non un destination charge qui transfèrerait immédiatement les fonds.

Les comptes prestataires utilisent Accounts v2 avec la configuration `recipient`, la capacité `stripe_balance.stripe_transfers`, le tableau de bord Express et les responsabilités de frais/pertes côté plateforme. Cette architecture place le risque des soldes négatifs et la gestion des litiges côté plateforme : elle nécessite une validation juridique/financière et des procédures de risque avant tout usage réel.

## Module livré

`src/stripe-connect.js` fournit des primitives testables :
- garde stricte sandbox : `PAYMENT_ENV=sandbox`, `STRIPE_CONNECT_SANDBOX_ENABLED=true`, clé `sk_test_` ou `rk_test_` ;
- création idempotente d'un compte destinataire Accounts v2 ;
- création d'un lien d'onboarding à usage unique ;
- création d'un PaymentIntent EUR sur le compte plateforme, sans transfert automatique ;
- création d'un transfert séparé idempotent vers un compte connecté ;
- vérification HMAC du header Stripe-Signature avec tolérance temporelle.

Les primitives n'activent pas les routes métier. `paymentsConfigured()` reste volontairement à `false` jusqu'à l'implémentation et la recette complète du ledger, des webhooks Stripe natifs, des remboursements, des transferts et du parcours client.

## Configuration sandbox

À injecter uniquement dans les secrets Cloudflare du service Preview, jamais dans Git :
- `PAYMENT_ENV=sandbox`
- `STRIPE_CONNECT_SANDBOX_ENABLED=true`
- `STRIPE_SECRET_KEY=sk_test_...` (ou clé restreinte `rk_test_...`)
- `STRIPE_WEBHOOK_SECRET=whsec_...`
- `STRIPE_ONBOARDING_RETURN_URL=https://<preview>/...`
- `STRIPE_ONBOARDING_REFRESH_URL=https://<preview>/...`

Ne pas configurer ces valeurs en Production. Ne pas journaliser la clé, le secret webhook, les client secrets ou les Account Link URLs.

## Recette à terminer avant activation

1. Confirmer l'activation d'Accounts v2 et des comptes Connect sur le compte Stripe sandbox.
2. Tester création de comptes, onboarding, mise à jour des exigences et capacité de transfert active.
3. Implémenter et tester les événements Stripe natifs : `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`, `transfer.created`, `transfer.reversed` et les événements de compte v2.
4. Garantir idempotence atomique et ledger comptable en D1 avant tout crédit de portefeuille ou transfert.
5. Tester SCA/3DS, paiements refusés, doublons, retries, remboursements partiels/totaux, litiges, annulations, transfert différé, échec et réconciliation.
6. Valider que la libération d'argent correspond à une règle contractuelle licite. Le solde Stripe n'est pas un service d'entiercement ; ne pas présenter le mécanisme comme un escrow.
7. Revue indépendante sécurité/RGPD et validation de la responsabilité de la plateforme avant toute activation live.

## État de sécurité

Ce commit ajoute des primitives et leurs tests unitaires avec fetch simulé. Il ne crée aucun objet Stripe, ne touche aucune base distante, n'ajoute aucun secret et ne déploie rien. Les routes de paiement demeurent fermées.
