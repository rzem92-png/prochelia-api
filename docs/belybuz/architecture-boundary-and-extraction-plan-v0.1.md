# BELYBUZ — frontière d'architecture et plan d'extraction

Date : 2026-12-02  
Statut : décision cible documentée ; extraction non exécutée.  
Périmètre : BELYBUZ uniquement. PROCHÉLIA reste un produit et un système distinct.

## Décision d'architecture

BELYBUZ doit disposer d'un dépôt, d'un Worker/API, d'environnements, secrets, bases D1, buckets R2, pipelines CI/CD, domaines, journaux et procédures de sauvegarde/restauration propres. La présence de fichiers BELYBUZ dans `rzem92-png/prochelia-api` et dans la PR #739 ne prouve pas l'existence d'un backend BELYBUZ autonome.

Aucune ressource `prochelia-*` ne doit être renommée ou réutilisée pour simuler l'isolation BELYBUZ. Aucun code ni aucune donnée ne doit être déplacé avant inventaire des dépendances, secrets, migrations, données, licences et contrats.

## Principes obligatoires

1. **Infrastructure séparée :** compte/projet Cloudflare cible vérifié, Worker, D1, R2, secrets, domaines et environnements propres à BELYBUZ.
2. **Données séparées :** pas de partage D1, bucket, clé de chiffrement, session store, webhook secret ou identifiant de production avec PROCHÉLIA.
3. **CI/CD séparée :** workflows exécutés dans le dépôt BELYBUZ, permissions minimales, actions pinées, protections de branches et environnements Preview/Staging/Production distincts.
4. **Pas de migration implicite :** aucun import, backfill ou copie depuis PROCHÉLIA sans cartographie, base légale, minimisation, plan de rollback et approbation séparée.
5. **Intégrations explicites uniquement :** API versionnée, authentification service-à-service, audience/scope, idempotence, quotas, audit et révocation ; aucune jointure inter-bases.
6. **Nexus Supra gouverné :** analyse et recommandations permises ; actions financières, juridiques, accès aux données, publication, déploiement, suppression et changements de politiques soumis à permissions explicites, approbations humaines et journaux append-only.
7. **NO-GO par défaut :** aucun merge, déploiement, paiement, migration distante ou bascule de trafic avant preuves et approbation humaine.

## État observé au 2 décembre 2026

- La PR #739 est portée par `rzem92-png/prochelia-api`, branche `belybuz/consolidated-tenant-cursor-finance-backup-safety-clean-main-20261202`.
- Les fichiers BELYBUZ coexistent avec code, migrations et workflows PROCHÉLIA.
- L'inventaire `docs/security/BELYBUZ_TENANT_RESOURCE_INVENTORY_2026-12-02.md` se déclare initial et non exhaustif. Il indique que le helper tenant n'est pas branché aux routes métier.
- Le HEAD `aea2c716c9bfd050041b2909209c56faa059f509` a passé les quatre contrôles CI connus : tests BELYBUZ, V7, migrations SQL isolées et Worker build/dry-run. Cela ne prouve pas l'existence d'un backend BELYBUZ autonome ni son acceptation opérationnelle.
- Les workflows Preview de migration, sauvegarde, restauration et déploiement sont hard-stoppés jusqu'à réconciliation des ressources et preuve de reprise. Le dry-run précédent affichait des bindings PROCHÉLIA, pas un environnement BELYBUZ.
- Aucun déploiement, migration distante, paiement réel ou merge n'est autorisé par cette décision.

## Plan d'extraction contrôlé

### A — Inventaire et gel
- Figer le SHA source et la liste des chemins BELYBUZ.
- Cartographier imports, dépendances, migrations, variables, secrets, routes, tâches asynchrones, webhooks, stockage, domaines et licences.
- Classer chaque composant : BELYBUZ pur, PROCHÉLIA pur, abstrait partagé, ambigu/inconnu.
- Interdire le déplacement des éléments ambigus jusqu'à décision explicite.
- Produire SBOM et inventaire des données sans secrets ni données personnelles en clair.

### B — Socle indépendant
- Identifier ou créer le dépôt officiel BELYBUZ et vérifier son propriétaire/protections.
- Définir Worker/API, D1, R2 si requis, secrets, domaines et environnements dédiés.
- Installer CI, tests, SAST, dependency review, secret scanning, provenance d'artefacts et politiques de déploiement.
- Ajouter des tests anti-couplage qui échouent si une configuration BELYBUZ référence un identifiant, binding, secret, bucket, base, domaine ou workflow PROCHÉLIA.

### C — Extraction applicative
- Extraire uniquement les modules classés BELYBUZ pur.
- Remplacer les dépendances croisées par des interfaces versionnées.
- Vérifier authentification, rôles, permissions, idempotence, événements et journaux.
- Construire les migrations BELYBUZ depuis un schéma neuf ; toute migration reprise doit être revue ligne par ligne.
- Tester les parcours dans un environnement synthétique isolé.

### D — Sécurité et résilience
- Tests IDOR sur au moins deux tenants, plusieurs membres/rôles, sessions révoquées, ressources enfants, exports, jobs, webhooks et pièces jointes.
- Tests concurrence, rejeu, idempotence, approbations, séparation des tâches, révocation et rotation des clés.
- Snapshot cohérent, chiffrement, manifeste de provenance, restauration isolée et exercice de reprise.
- Charge, limites, observabilité, alerting, gestion d'incident et retour arrière.
- Revue indépendante sécurité, RGPD, contrats, fiscalité et obligations des marchés visés.

### E — Preview, Staging, Production
- Preview BELYBUZ avec ressources BELYBUZ et données synthétiques uniquement.
- Staging isolé et tests E2E authentifiés.
- Fermeture de tous les P0/P1 avec preuves.
- Autorisation humaine explicite et distincte pour Production ; CI verte seule insuffisante.

## Critères d'acceptation — séparation BELYBUZ

- [ ] Dépôt BELYBUZ identifié, propriétaire et protections vérifiés.
- [ ] Aucun binding, secret, base, bucket, domaine ou workflow PROCHÉLIA dans la configuration BELYBUZ.
- [ ] Aucune dépendance runtime/import croisé non approuvé.
- [ ] Migrations BELYBUZ indépendantes et reproductibles depuis une base vide.
- [ ] CI complète verte sur le HEAD exact du dépôt BELYBUZ.
- [ ] Tests IDOR multi-tenant authentifiés passés sur les routes réellement montées.
- [ ] Sauvegarde cohérente et restauration isolée prouvées.
- [ ] Finance, PSP et payouts certifiés séparément ; aucune activation implicite.
- [ ] Nexus Supra limité par politiques, permissions, approbations, révocation et audit.
- [ ] Revues sécurité/RGPD et tests de reprise approuvés.
- [ ] Décision Production signée par les personnes autorisées.

## Interdictions pendant l'extraction

- Renommer les ressources PROCHÉLIA en BELYBUZ pour simuler une séparation.
- Réutiliser secrets, bases, buckets ou domaines entre produits.
- Copier clients, paiements, dossiers ou journaux sans finalité, base légale et minimisation.
- Déployer avant contrôles de provenance, d'isolation et de reprise.
- Considérer qu'un helper tenant non monté sécurise déjà les routes.
- Confondre test SQLite local, Wrangler dry-run et preuve d'une opération Cloudflare réelle.
- Déclarer le GO sur la seule base de CI verte.

## Décision de release

**NO-GO** tant que les critères ci-dessus ne sont pas démontrés. Ce document fixe une cible et un ordre de travaux ; il ne certifie pas l'extraction, les ressources Cloudflare, la conformité ou la production.
