# BELYBUZ — Décision d’architecture : marketplace d’intermédiation

- **Statut :** décision de modèle produit à appliquer ; intégration technique soumise aux contrôles et revues habituels.
- **Date :** 22 décembre 2026
- **Périmètre :** BELYBUZ (anciennement Prochelia), API et frontend des dépôts dédiés.
- **Décision :** BELYBUZ est une plateforme de mise en relation entre clients et prestataires indépendants. BELYBUZ n’achète pas puis ne revend pas les prestations et n’agit pas comme le fournisseur principal du service.

## Relations contractuelles

1. Le client choisit un prestataire indépendant via la plateforme.
2. Le contrat portant sur l’exécution de la prestation est conclu directement entre le client et le prestataire, selon les conditions présentées avant la commande.
3. Le prestataire reste responsable de l’exécution, de ses obligations professionnelles, de ses assurances, de ses déclarations et de la facturation de sa prestation au client, sous réserve des règles applicables.
4. BELYBUZ fournit les fonctions de plateforme : référencement, recherche, mise en relation, réservation, messagerie, suivi, avis et assistance selon les fonctionnalités effectivement activées.
5. La rémunération de BELYBUZ est une commission/frais de plateforme définie contractuellement et affichée de façon transparente. Son assiette, son débiteur, son fait générateur, son traitement TVA et son mode de facturation doivent être documentés.

## Paiements — règle de sécurité

- L'encaissement, la conservation, la répartition ou le transfert de fonds pour le compte de tiers ne sont activés qu'après validation du montage juridique et opérationnel et intégration d'un prestataire de services de paiement autorisé avec onboarding/KYC, gestion des remboursements, litiges, chargebacks et rapprochement.
- Ne pas présenter BELYBUZ comme établissement de paiement ou prestataire de paiement.
- Ne pas activer Stripe Live, les transferts ou les paiements réels tant que les contrôles requis et l'autorisation de mise en production ne sont pas obtenus.
- Les états financiers doivent distinguer au minimum le montant dû au prestataire, la commission BELYBUZ, les frais du PSP, les remboursements, les annulations et les sommes en attente. Aucun solde client/prestataire ne doit être confondu avec le chiffre d'affaires de BELYBUZ.

## Conséquences produit et techniques

- Les entités et contrats doivent distinguer clairement la plateforme, le client et le prestataire.
- Une mission/réservation référence le client et le prestataire contractants ; les conditions acceptées, le prix de la prestation, la commission et les événements de paiement sont historisés.
- Les écrans, reçus, notifications, CGU/CGV et parcours de commande doivent identifier sans ambiguïté le prestataire qui réalise la prestation et la partie qui facture.
- Les rôles, adhésions et données opérationnelles restent isolés par organisation/tenant. Aucun accès global ne doit être déduit du seul rôle d'un utilisateur.
- Nexus Supra peut assister les opérations et détecter les anomalies, mais ne peut pas modifier la nature des relations contractuelles, autoriser un paiement réel ni contourner les contrôles de sécurité.
- Toute fonctionnalité nouvelle doit préserver le modèle d'intermédiation et être vérifiée contre les règles d'accès, d'audit, de facturation et de paiement.

## Obligations et limites

Le qualificatif « marketplace » ne suffit pas à lui seul à déterminer le régime juridique. Les obligations applicables (information précontractuelle, droit de la consommation, fiscalité/TVA, obligations des opérateurs de plateforme, DSA le cas échéant, protection des données, lutte contre la fraude et réglementation des paiements) dépendent des fonctionnalités réellement opérées, des flux financiers, des contrats et des territoires. Une revue juridique et fiscale avant lancement commercial est obligatoire.

## Garde-fous de livraison

Cette décision ne vaut ni validation juridique finale ni autorisation de production. Elle ne permet pas de fusionner automatiquement des PR empilées, d'exécuter des migrations distantes, de modifier les bases Cloudflare, de déployer en production ou d'activer des paiements. Les contrôles D1/Preview, isolation multi-tenant, sauvegarde/restauration, tests runtime et revue indépendante restent des prérequis.

## Critères d'acceptation

- Le parcours client identifie le prestataire contractant avant confirmation.
- Le prestataire accepte les conditions applicables et reste identifié comme exécutant.
- Le document de facturation de la prestation est émis par la partie juridiquement responsable de celle-ci ; les frais de plateforme sont traités séparément et correctement.
- Les flux de fonds, commissions, remboursements et reversements sont traçables et rapprochables.
- Les tests prouvent l'isolation des clients, prestataires et entreprises.
- Aucun parcours ne peut activer des paiements ou reversements réels sans les garde-fous explicitement validés.
