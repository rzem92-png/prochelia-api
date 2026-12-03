# PROCHÉLIA — Inventaire initial des routes API

**Statut :** inventaire statique initial, non exhaustif.  
**Source inspectée :** `src/index.js` sur la branche de travail BELYBUZ.  
**Règle de lecture :** la présence d'un chemin dans le code ne prouve ni son exposition effective, ni son autorisation, ni sa recette fonctionnelle. Chaque route doit être vérifiée par méthode HTTP, rôle, tenant, données touchées et tests négatifs.

## 1. Identité et accès — P0
- `/api/auth/bootstrap`
- `/api/auth/login`
- `/api/auth/logout`
- `/api/auth/me`
- `/api/auth/status`
- Préfixe `/api/auth/` : vérifier les routes dynamiques et les méthodes autorisées.

## 2. Parcours client et intervenant — P0 candidat
- `/api/clients`
- `/api/intervenants`
- `/api/metiers`
- `/api/metiers/suggest`
- `/api/prestations`
- `/api/pricing/quote`
- `/api/missions`
- `/api/missions/schema`
- `/api/missions/validate`

Contrôles attendus : session, profil lié à l'utilisateur, propriété de la mission, transition d'état, prix calculé côté serveur, données personnelles minimisées et absence d'identifiants de tiers imposés par le navigateur.

## 3. Sécurité et présence — P0 critique
- `/api/security/client-code`
- `/api/security/code/verify`
- `/api/security/identity/approve`
- `/api/security/identity/start`
- `/api/security/mission/prepare`
- `/api/security/presence`
- `/api/security/resend`
- `/api/security/status`
- Préfixe `/api/security/` : vérifier les routes dynamiques.

Contrôles attendus : mission et parties dérivées de D1, codes à usage unique et durée limitée, protection contre essais et rejeu, transitions atomiques, preuve de présence distincte d'une simple déclaration, journalisation sans divulgation de codes.

## 4. Qualité, incidents et support — P0 candidat
- `/api/cases`
- `/api/cases/approve`
- `/api/complaints`
- `/api/quality`
- `/api/support/cases`
- `/api/support/cases/resolve`
- `/api/support/dashboard`
- Préfixe `/api/support/` : vérifier les routes dynamiques.

Contrôles attendus : scope du dossier vérifié, validation manager pour les décisions sensibles, aucune clôture sur déclaration non vérifiée, preuve aval avant résolution et piste d'audit.

## 5. Paiements et finance — désactivés / bloqués tant que non validés
- `/api/payments/mission/create`
- `/api/payments/mission/finalize`
- `/api/payments/onboard`
- `/api/payments/payout`
- `/api/payments/status`
- `/api/payments/webhook`
- `/api/payments/dispute`
- `/api/payments/dispute/resolve`
- `/api/finance/dashboard`
- `/api/finance/entry`
- `/api/finance/export`
- `/api/finance/forecast`
- `/api/finance/problem`
- `/api/finance/problem/resolve`
- `/api/finance/summary`

Contrôles attendus : PSP authentifié, signature et anti-rejeu des webhooks, idempotence, ledger, séparation des tâches, rapprochement, autorisation par tenant et aucun mouvement financier réel sans validation complète.

## 6. Administration et exploitation — interne / accès restreint
- `/api/ops/case/execute`
- `/api/ops/dashboard`
- `/api/ops/outbox/process`
- `/api/jobs/process`
- `/api/journal`
- `/api/system/audit`
- `/api/system/backup/run`
- `/api/system/backups`
- `/api/system/final-audit`
- `/api/system/production-check`
- `/api/system/scale`
- `/api/settings/phase`
- `/api/core/schema`
- `/api/consolidated/info`
- `/api/readiness`
- `/api/health`
- `/api/info`

Contrôles attendus : rôle d'administration explicite, séparation lecture/écriture, interdiction d'exposer schéma, secrets ou données internes, opérations distantes manuelles et protégées, aucune route de diagnostic qui divulgue des données sensibles.

## 7. Fonctions différables après le pilote
- `/api/capacity/dashboard`
- `/api/clients/score`
- `/api/copilot/briefing`
- `/api/copilot/commercial/playbook`
- `/api/copilot/commercial/prospect`
- `/api/copilot/commercial/prospect-sheet`
- `/api/copilot/growth-dashboard`
- `/api/copilot/next-actions`
- `/api/copilot/recruitment/candidate`
- `/api/copilot/recruitment/sheet`
- `/api/loyalty/update`
- `/api/strategic/dashboard`
- `/api/strategic/promotions`
- `/api/strategic/promotions/activate`
- `/api/strategic/promotions/recommend`
- `/api/brand/clearance`
- `/api/brand/identity`
- `/api/ui/config`
- `/api/v7/status` et préfixe `/api/v7/`

Ces routes ne sont pas déclarées inutiles ; elles ne sont simplement pas nécessaires pour démontrer le parcours P0. Elles doivent rester soumises à leurs propres contrôles et ne pas être activées au détriment du parcours principal.

## 8. Limites de cet inventaire

- Inventaire construit par extraction statique des chemins présents dans `src/index.js`.
- Les routes construites dynamiquement, les dispatchers importés et les méthodes conditionnelles peuvent ne pas être exhaustivement représentés.
- Les chemins ci-dessus ne sont pas tous nécessairement actifs ni accessibles publiquement.
- Aucune conclusion de sécurité n'est tirée de la seule présence d'un contrôle dans un fichier.
- La suite doit établir, pour chaque route : méthode, handler réel, rôle, source d'identité, tenant, tables lues/écrites, statut fonctionnel, tests d'autorisation positifs/négatifs et décision pilote (activer, corriger, désactiver).

## 9. Ordre d'audit à suivre

1. Authentification et gestion de session.
2. Création et lecture des profils clients / intervenants / entreprises.
3. Demande de prestation, devis et création de mission.
4. Validation des parties, affectation et transitions de mission.
5. Codes, présence et preuve d'exécution.
6. Réclamations, support et clôture vérifiée.
7. Routes finance et paiement : confirmer leur blocage effectif.
8. Routes admin, diagnostic et outbox : vérifier l'accès strict et l'absence de mutation implicite.

**Aucune route ne sera déclarée « prête » sans preuve par tests sur le handler réel et sur au moins deux tenants distincts.**
