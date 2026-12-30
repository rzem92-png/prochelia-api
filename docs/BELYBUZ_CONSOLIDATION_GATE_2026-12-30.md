# BELYBUZ — dossier de consolidation et portes de sortie
Date de contrôle : 2026-12-30
Périmètre : branche `belybuz/customer-invitation-onboarding-preview-20261228`, PR #1239.
Référence source observée avant ce dossier : `9425af07a25b6ac4ce367f9f3b07914cabed2caa`.

## Décision de sécurité

Ce dossier est un état de contrôle et une liste de critères d'acceptation. Il ne constitue ni une recette de production, ni une validation juridique/RGPD, ni une autorisation de mise en service. Aucun déploiement Production, changement de secret, migration distante, activation de paiement ou ouverture du parcours d'inscription n'est autorisé par ce dossier.

## 1. Inscription sur invitation

**État : protections et migrations présentes ; parcours positif distant non démontré.**

- La PR #1239 contient le durcissement de l'acceptation d'invitation, les contrôles d'appartenance tenant et les tests de profils existants, de jetons révoqués/expirés et de concurrence.
- Le workflow `.github/workflows/preview-directory-e2e-acceptance.yml` est appelé via `workflow_call`. Son scénario d'acceptance observe le refus fermé quand l'onboarding est désactivé ; il ne démontre pas une acceptation positive de bout en bout.
- Les tests positifs existants sont des tests automatisés locaux/in-memory. Ils ne remplacent pas une recette distante Preview avec deux rôles et données synthétiques.
- Pas de revue indépendante attestée à ce stade.

**Critères de sortie :** exécuter une recette Preview isolée avec CLIENT et PROVIDER, nouveau compte et profil existant sans tenant, confirmation adulte, invitation expirée/révoquée/rejouée, rôles OWNER/MANAGER, isolation inter-tenant, absence de fuite de jeton, nettoyage garanti et retour du flag d'onboarding à `false`. Faire examiner la PR par un mainteneur indépendant avant toute ouverture.

## 2. D1 Preview — migrations 0034 et 0035

**État : vérification distante en lecture seule effectuée.**

Base contrôlée : `prochelia-preview-eu-2026-11-17` (D1 Preview).
- `0034_organization_invitation_onboarding.sql` appliquée le 2026-12-28 à 19:29:41.
- `0035_invitation_acceptance_guard_hardening.sql` appliquée le 2026-12-29 à 06:16:32.
- Les 11 triggers `trg_org_invitation_*` attendus ont été observés.
- Les migrations ont été préservées comme historique ; ne pas réécrire une migration déjà appliquée sur la base distante.

**Point à documenter :** 0035 recrée le garde d'acceptation introduit par 0034 avec les mêmes prédicats métier. Cette vérification ne prouve pas à elle seule l'acceptation positive en trafic.

## 3. Pages → BFF → Worker → D1

**État : liaisons de configuration observées ; chemin de requête de bout en bout non certifié.**

- Le diagramme Cloudflare du Worker Preview confirme le déploiement Worker et ses liaisons déclarées vers D1 Preview et les buckets R2 Preview.
- La dernière Pages Preview connue est `https://701aeebb.prochelia.pages.dev`, commit `0294930b644cf403e3633aed5bd0d378a030a1f6`. Elle ne correspond pas au HEAD de la PR #1239.
- La configuration Pages Preview référence le service `prochelia-api-preview` et garde le mode fail-closed.
- Une liaison déclarée ne prouve ni le trafic effectif, ni que Pages, BFF, Worker et D1 exécutent tous le même commit/contrat.

**Critères de sortie :** déployer uniquement en Preview un candidat identifié, relever les SHA/versions de chaque couche, exécuter des sondes authentifiées et non authentifiées à travers le domaine Pages, vérifier les réponses BFF/Worker et la lecture D1, puis joindre les traces/corrélations expurgées. Aucun test ne doit exposer de données personnelles.

## 4. Sauvegardes et restauration

**État : objets R2 présents ; intégrité et restauration distante non prouvées.**

- 15 objets SQL chiffrés et 15 fichiers de checksum sont présents sous le préfixe Preview du bucket R2 verrouillé.
- La règle de rétention de 90 jours est activée.
- Les tables de suivi `backup_runs`, `backup_objects` et `backup_verifications` contiennent chacune zéro ligne.
- Le workflow de restauration est manuel et protège contre l'écrasement d'une base non vide. La cible de validation précédemment identifiée contient déjà 119 tables ; elle ne doit pas être utilisée comme cible de restauration.

**Critères de sortie :** provisionner une nouvelle D1 isolée et vide, vérifier provenance, déchiffrement et checksum d'un objet précis, restaurer uniquement dans cette cible, comparer les comptages et contrôles d'intégrité, puis consigner le résultat. Ne jamais restaurer sur Preview actif ou Production.

## 5. Paiements Stripe Sandbox

**État : primitives testées avec mocks ; intégration métier et test Stripe réel non terminés.**

- `src/stripe-connect.js` contient des primitives sandbox pour Accounts v2, liens d'onboarding, PaymentIntents EUR, transferts séparés et vérification de signature Stripe.
- `tests/stripe-connect-sandbox.test.mjs` utilise un fetch simulé ; ces tests ne prouvent pas qu'un compte Stripe Sandbox a accepté les appels.
- Dans `src/index.js`, `paymentsConfigured()` retourne volontairement `false`. Les routes métier ne sont donc pas activées par la seule présence de secrets.
- Le webhook métier existant utilise son propre contrat de signature et bloque les transitions financières exigeant un ledger atomique. Il n'est pas encore l'adaptateur natif Stripe prêt à l'emploi.

**Critères de sortie :** définir le contrat de ledger D1 atomique et idempotent, connecter les événements Stripe natifs avec vérification `Stripe-Signature`, gérer retries/doublons, SCA/3DS, échecs, remboursements, litiges, transferts différés et rapprochement. Exécuter des tests API avec de vraies clés `sk_test_` uniquement après configuration autorisée des secrets Preview. Garder toutes les routes et tous les transferts fermés jusque-là. Separate charges and transfers n'est pas un escrow.

## 6. Sécurité et RGPD

**État : CI de sécurité verte sur le HEAD contrôlé ; audit indépendant et conformité globale non établis.**

À examiner avant mise en service : minimisation des données, finalités et bases légales, information des personnes, durées de conservation, droits d'accès/export/effacement, sous-traitants et transferts, contrôle des accès, journaux expurgés, secrets, limitation de débit, protection CSRF/XSS, cloisonnement tenant, gestion des incidents et preuve de restauration. Les contrôles automatisés ne valent pas certification RGPD.

## 7. Intégration finale sans risque Production

**État : PR conservée en brouillon/non fusionnée ; déploiement Production non demandé.**

- HEAD de référence contrôlé : `9425af07a25b6ac4ce367f9f3b07914cabed2caa`.
- Les workflows worker-build, v7-security et migration-sql étaient verts pour ce HEAD au contrôle.
- Pages Production est désactivé côté déploiements automatiques dans la configuration observée.
- Les versions Pages/Worker actuellement déployées ne doivent pas être considérées comme une livraison du HEAD de la PR sans preuve de déploiement aligné.

**Ordre de sortie recommandé :** revue indépendante → tests positifs Preview isolés → alignement Preview par SHA → recette Pages/BFF/Worker/D1 → restauration isolée vérifiée → Stripe Sandbox réel et ledger → revue sécurité/RGPD → décision humaine de release. Fusion et Production restent des décisions séparées.

## Journal de vérification

- Contrôle D1 et configuration Cloudflare : lecture seule.
- Architecture Worker : diagramme Cloudflare consulté ; il décrit les liaisons déclarées, pas la preuve du trafic applicatif.
- Code paiement : lecture du code et des tests sur la branche PR.
- Aucune migration, restauration, création de compte Stripe, opération financière, activation de flag ou publication Production n'a été exécutée dans le cadre de ce dossier.


## Addendum de contrôle — 2026-12-30 après-midi

- Le commit du présent dossier `069ecf9eac6129462677d3e92d95e2afe6e924aa` a terminé avec succès les trois checks exact-HEAD : `worker-build`, `v7-security` et `migration-sql`. Cela valide les suites CI attachées à ce commit, pas les recettes distantes non exécutées.
- La PR #1243 a été fusionnée le 2026-12-29 dans la branche cible `belybuz/customer-invitation-onboarding-preview-20261228` (merge commit `e63b839a6fd1f6862e70e3b40f6fc0962d22dcc0`). Ses contrôles Preview ont réussi, mais le contrôle E2E est explicitement négatif/verrouillé : il vérifie que l'onboarding reste désactivé et reçoit 503 ; il ne valide pas le parcours positif.
- Au contrôle du 2026-12-30, la référence Git `refs/heads/belybuz/customer-invitation-onboarding-preview-20261228` et la tête de la PR #1239 indiquaient toujours `069ecf9eac6129462677d3e92d95e2afe6e924aa`, tandis que le merge commit #1243 est `e63b839a6fd1f6862e70e3b40f6fc0962d22dcc0`. Cette divergence de références doit être réconciliée avant de considérer la consolidation comme un candidat unique. Ne pas déplacer la branche à l'aveugle et ne pas fusionner #1239 tant que l'état n'est pas clarifié.
- Les revues visibles sur #1239 et #1243 proviennent du propriétaire du dépôt. Elles ne constituent pas une revue indépendante. Aucun reviewer indépendant n'est demandé ou attesté.
- Le check exact-HEAD sur `069ecf9...` est vert, mais ne couvre pas automatiquement les changements du merge commit `e63b839...`. Les contrôles du merge commit #1243 (Preview fail-closed, v7-security et migration-sql) sont verts ; ce sont des checks distincts.


## Addendum de reprise — contrôle GitHub du 2026-12-30

- La référence de branche `belybuz/customer-invitation-onboarding-preview-20261228` et la tête de la PR #1239 sont maintenant toutes deux alignées sur `4ba873b5865308f775e4486346e4d08bf0835931`. La divergence documentée dans l'addendum précédent est donc résolue pour la référence courante ; elle ne doit plus être présentée comme un blocage actif.
- Sur ce HEAD, `v7-security` et `migration-sql` sont terminés avec succès. `worker-build` était encore en cours lors du dernier relevé ; ne pas annoncer trois checks verts avant sa conclusion.
- La PR #1239 est toujours ouverte et en brouillon. Les revues affichées sont des commentaires du propriétaire du dépôt ; aucune approbation indépendante n'est attestée.
- Relecture du workflow `.github/workflows/preview-directory-e2e-acceptance.yml` : il est déclenché par `workflow_call`, pas par un déclenchement manuel autonome. Son scénario de garde vérifie le refus 503 `API_ROUTE_NOT_ENABLED` lorsque l'onboarding reste désactivé. Malgré la présence de fixtures synthétiques et de scripts de nettoyage, ce scénario ne prouve pas l'acceptation positive d'une invitation activée.
- Relecture de `src/index.js` : les routes de paiement restent conditionnées par `paymentsConfigured`; les primitives Stripe Sandbox ne suffisent donc pas à activer le parcours métier. Ne pas brancher ou ouvrir ces routes sans ledger atomique, traitement idempotent des webhooks et tests Stripe Sandbox réels.

**Suite immédiate sans risque :** attendre la conclusion de `worker-build`, puis conserver les portes fermées. Le prochain changement fonctionnel doit être un workflow Preview opt-in distinct, avec garde d'environnement, activation coordonnée Pages/BFF et Worker, données strictement synthétiques, scénarios CLIENT/PROVIDER et nettoyage contrôlé. Il ne doit pas être greffé au workflow actuel qui certifie uniquement le mode fermé.


## Addendum technique — état exact-HEAD et Pages/Worker au 2026-12-30 13:08 UTC

- Le commit précédent `c841eb39bcdb43faa6f76f74315875c2e75a6c78` a maintenant ses trois checks exact-HEAD terminés avec succès : `worker-build`, `migration-sql`, `v7-security`.
- Lecture SQL D1 en lecture seule : `0034_organization_invitation_onboarding.sql` appliquée le `2026-12-28 19:29:41`, `0035_invitation_acceptance_guard_hardening.sql` appliquée le `2026-12-29 06:16:32`.
- Inspection Cloudflare API du Worker `prochelia-api-preview` : version `8a15f00e-0cb5-4f8e-b490-d4cf68200d8f` à 100 %, binding D1 `DB` vers la base Preview épinglée, binding R2 de sauvegarde présent. Ceci décrit la configuration déployée, pas la preuve d'une requête utilisateur bout en bout.
- Inspection Cloudflare Pages : le dernier déploiement Preview réussi relevé est `701aeebb-5cac-47c6-886c-dc7b6ac010fe`, commit `0294930b644cf403e3633aed5bd0d378a030a1f6`, branche `fix/home-services-workbench-pagination-20261225`. Les services Pages déclarés pointent vers `prochelia-api-preview` et `belybuz-nexus-supra-preview`; le flag `BELYBUZ_CLIENT_ONBOARDING_ENABLED` reste `false`.
- **Blocage d'alignement confirmé :** le déploiement Pages Preview actuel n'est pas construit depuis le HEAD de la PR #1239 (`c841eb39...`). Ne pas déclarer la chaîne Pages → BFF → Worker → D1 intégralement validée, ni lancer le test d'invitation positive, avant un déploiement Preview contrôlé et épinglé sur le candidat exact.
- Aucun déploiement, changement de configuration, activation de flag, migration ou opération de paiement n'a été exécuté pendant cette vérification.


## Addendum sauvegardes / revue — 2026-12-30 (relecture en lecture seule)

- Le HEAD `75e7d1d32d65d7acb67a1f31028fa486cfd63276` a ses trois contrôles exact-HEAD réussis : `worker-build`, `migration-sql`, `v7-security`.
- D1 Preview : les tables de suivi `backup_runs`, `backup_verifications` et `backup_objects` contiennent chacune zéro ligne. Il n'existe donc pas de preuve de suivi applicatif d'une sauvegarde ou d'une vérification de restauration dans ces tables.
- R2 (juridiction EU), préfixe `preview-d1/prochelia-preview-eu-2026-11-17/` : inventaire API en lecture seule de 30 objets, soit 15 exports chiffrés `.sql.gpg` et 15 sidecars `.sha256`. Les deux objets les plus récents ont été déposés le 2026-12-29 vers 06:16 UTC. Leur présence et les sidecars ne prouvent pas à eux seuls que le déchiffrement et la restauration D1 ont été exécutés avec succès.
- La restauration reste non certifiée : le workflow existant cible une D1 isolée qui, lors du dernier contrôle connu, contenait déjà 119 tables applicatives et ne satisfaisait pas la garde de cible vide. Ne pas assouplir cette garde et ne pas restaurer sur la D1 Preview active.
- PR #1239 : les deux revues actuellement visibles sont des commentaires du propriétaire du dépôt ; aucun reviewer n'est demandé. La revue indépendante reste une condition de sortie, pas une tâche qu'on peut simuler.
- Aucune opération d'écriture Cloudflare, restauration, suppression R2, activation de flag, déploiement, opération Stripe ou action Production n'a été exécutée dans cette reprise.
