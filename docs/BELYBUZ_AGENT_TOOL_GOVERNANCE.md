# BELYBUZ — matrice des outils et portes d'autorisation

Cette matrice est un garde-fou de conception, pas un connecteur actif. Le module `src/supra-agent-governance.js` évalue les demandes sans exécuter d'outil.

## Niveaux
- Lecture : autorisée uniquement aux agents explicitement listés dans la politique.
- Écriture : toujours bloquée par ce module ; une approbation seule ne suffit pas tant qu'un adaptateur réel, audité et testé n'est pas implémenté.
- Actions sensibles : validation spécifique de la fondatrice, et selon le cas d'un humain chargé de la sûreté, du juridique, de la finance ou de la mise en production.

## Registre initial
| Outil logique | Agents autorisés | Niveau |
|---|---|---|
| github_read | ADRIAN, NOAH, LÉONIE, THÉO, ETHAN, SAMUEL, ALMA | Lecture |
| cloudflare_read | ADRIAN, NOAH, LÉONIE, ETHAN, SAMUEL | Lecture |
| analytics_read | ADRIAN, ALMA, GABRIEL, THÉO, LUCAS, CLARA, LINA | Lecture |
| partner_crm_read | ADRIAN, CLARA, RAPHAËL, GABRIEL, INÈS | Lecture |
| live_safety_read | ADRIAN, ELENA, MAYA, INÈS, LINA | Lecture |
| draft_internal | Tous les agents connus | Préparation interne |
| github_write | Validation fondatrice requise | Bloqué tant que l'adaptateur n'existe pas |
| cloudflare_write | Validation fondatrice requise | Bloqué tant que l'adaptateur n'existe pas |
| live_moderation_action | Revue humaine requise | Bloqué tant que l'adaptateur n'existe pas |
| partner_external_contact | Validation fondatrice requise | Bloqué tant que l'adaptateur n'existe pas |
| contract_commitment | Fondatrice + juridique | Bloqué tant que l'adaptateur n'existe pas |
| payment_or_refund | Fondatrice + finance | Bloqué tant que l'adaptateur n'existe pas |
| production_deploy | Fondatrice + porte de release | Bloqué tant que l'adaptateur n'existe pas |

## Limites
- Les politiques n'accordent aucun accès réel à GitHub, Cloudflare, CRM, LIVE ou paiement.
- Les adaptateurs doivent être ajoutés séparément avec schémas stricts, validation des arguments, idempotence, timeouts, audit, limites de coût et tests.
- Les sorties de sites, documents, commentaires et messages sont des données non fiables ; elles ne peuvent jamais modifier les instructions système ni les permissions.
- Les agents ne peuvent pas signer, engager BELYBUZ, suspendre définitivement un compte, déplacer des fonds ou déployer en production de façon autonome.
