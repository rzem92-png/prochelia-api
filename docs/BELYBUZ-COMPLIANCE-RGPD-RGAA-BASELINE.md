# BELYBUZ — Socle de conformité RGPD, accessibilité et gouvernance

> Statut : référentiel de travail et liste de contrôles. Ce document ne constitue ni une certification, ni un avis juridique, ni la preuve d'une conformité effective. Aucun traitement réel ne doit être ouvert sur la seule base de ce document.

## 1. Périmètre et règles de gouvernance

- Produit concerné : BELYBUZ (anciennement Prochelia), exclusivement.
- Environnements : Preview uniquement pour les essais ; Production reste verrouillée jusqu'à validation formelle.
- BUSY.N et NEXORA sont hors périmètre.
- Le responsable du traitement, les éventuels responsables conjoints, les sous-traitants, les finalités et les bases légales doivent être identifiés et validés avant ouverture.
- NEXUS SUPRA est un assistant technique consultatif : accès en lecture seule par défaut, cloisonné par organisation, journalisé et révocable. Il ne devient pas responsable de traitement, dirigeant légal, DPO ou mandataire financier du fait de son automatisation.
- Toute action qui modifie des données personnelles, des droits, des comptes, des prix, des paiements, des remboursements, des virements, des paramètres de sécurité ou un environnement nécessite une autorisation humaine explicite et une trace d'audit. Les transferts financiers et les paiements restent désactivés tant que leur gouvernance n'est pas validée.

## 2. RGPD — contrôles bloquants avant Production

### Gouvernance et transparence
- [ ] Identifier le responsable du traitement et documenter les rôles de chaque prestataire (Cloudflare, Stripe, outils d'analytique, support, e-mail, etc.).
- [ ] Cartographier chaque traitement : finalité, catégories de personnes, données, destinataires, base légale, durée, transferts et mesures de sécurité.
- [ ] Tenir le registre des activités de traitement lorsque requis.
- [ ] Rédiger et publier une politique de confidentialité exacte, accessible et cohérente avec les traitements réellement activés.
- [ ] Informer séparément clients, intervenants, représentants légaux le cas échéant, et prospects selon les traitements.
- [ ] Documenter les bases légales par finalité ; ne pas utiliser un consentement global ou précoché.
- [ ] Vérifier les règles applicables aux cookies/traceurs et recueillir le consentement préalable lorsqu'il est requis.

### Minimisation et cycle de vie
- [ ] Ne collecter que les données strictement nécessaires à chaque parcours.
- [ ] Définir une durée de conservation par catégorie et automatiser l'effacement ou l'anonymisation à échéance.
- [ ] Définir les procédures d'accès, rectification, effacement, opposition, limitation et portabilité, avec vérification proportionnée de l'identité.
- [ ] Prévoir l'export et la suppression contrôlée des données, y compris les copies et sous-traitants, sous réserve des obligations légales de conservation.
- [ ] Interdire les données médicales, données sensibles non nécessaires, mots de passe, clés et coordonnées bancaires dans les prompts, journaux applicatifs et outils d'assistance.

### Sécurité et sous-traitance
- [ ] Vérifier le cloisonnement strict entre organisations, clients, intervenants et administrateurs ; tester les accès croisés négatifs.
- [ ] Chiffrer les flux et les sauvegardes ; gérer les clés séparément ; tester réellement restauration et intégrité.
- [ ] Appliquer moindre privilège, MFA pour accès d'administration, rotation/révocation des secrets, sessions limitées et journalisation sans données sensibles.
- [ ] Conclure et contrôler les accords de sous-traitance requis ; documenter les lieux de traitement et les transferts hors EEE ainsi que leurs garanties.
- [ ] Mettre en place une procédure de violation : détection, qualification, registre, escalade au responsable du traitement et notification à l'autorité dans les délais légaux lorsque nécessaire (notamment 72 h si le risque le justifie), information des personnes si risque élevé.
- [ ] Réaliser une analyse d'impact (AIPD/DPIA) avant traitement lorsqu'il est susceptible d'engendrer un risque élevé ; documenter la décision même si elle n'est pas requise.

## 3. RGAA / accessibilité numérique — audit et périmètre juridique

Le RGAA 4.1.2 est le référentiel technique officiel actuellement publié au moment de la rédaction ; la version 5 est annoncée en préparation. L'applicabilité juridique du RGAA à BELYBUZ doit être déterminée selon le statut de l'entité, la nature du service et les textes applicables. Examiner également les exigences européennes applicables aux services de commerce électronique et leurs éventuelles exemptions, sans présumer que BELYBUZ en bénéficie.

- [ ] Faire qualifier le champ d'application juridique (RGAA, exigences européennes d'accessibilité, éventuelle exemption de microentreprise pour les services, autres obligations).
- [ ] Auditer un échantillon représentatif : accueil, inscription, connexion, recherche, réservation/mission, paiement, espace client, espace intervenant, assistance et gestion des préférences.
- [ ] Tester navigation clavier seule, focus visible et logique, lecteurs d'écran, zoom/réagencement, contrastes, alternatives textuelles, titres/landmarks, formulaires et messages d'erreur.
- [ ] Vérifier les composants dynamiques, modales, menus, tableaux, CAPTCHA, authentification et parcours de paiement.
- [ ] Corriger les défauts bloquants et ajouter des tests automatisés complémentaires aux vérifications manuelles.
- [ ] Si le régime applicable l'exige, publier une déclaration d'accessibilité exacte, le taux/état issu d'un audit valide, un mécanisme de retour et le plan de mise en conformité requis. Ne jamais afficher « totalement conforme » sans audit probant.

## 4. NEXUS SUPRA — limites d'autorité et données

- [ ] Connecteurs GitHub, Cloudflare et Stripe limités à la lecture au démarrage ; Stripe uniquement en mode test avec clé restreinte de lecture.
- [ ] Ne jamais exposer les secrets à l'interface, aux prompts, aux journaux ou aux réponses utilisateur.
- [ ] Séparer les données et preuves par organisation ; chaque requête doit vérifier l'adhésion et les droits côté serveur.
- [ ] Exclure les données personnelles non nécessaires des contextes d'IA ; privilégier des métriques agrégées et pseudonymisées.
- [ ] Documenter finalités, durée de conservation, sous-traitants IA, transferts et mécanismes de suppression associés à chaque flux IA.
- [ ] Afficher les sources, date, niveau de confiance et limites des recommandations ; prévoir validation humaine, arrêt d'urgence et journal d'audit.
- [ ] Aucun pouvoir autonome de paiement, virement, remboursement, modification de droits, suppression massive, migration ou déploiement Production.

## 5. Critères de sortie — aucun GO implicite

Une case cochée dans ce document ne vaut pas preuve. Chaque contrôle doit être accompagné d'une preuve vérifiable (test, rapport, configuration, contrat ou décision datée) et d'un responsable.

- [ ] Revue juridique RGPD / ePrivacy / accessibilité terminée.
- [ ] Cartographie, registre, bases légales, notices, durées et contrats validés.
- [ ] AIPD réalisée ou décision motivée de non-nécessité.
- [ ] Audit d'accessibilité du périmètre applicable réalisé et corrections prioritaires vérifiées.
- [ ] Tests d'isolation multi-tenant, authentification, autorisation, journaux et droits des personnes réussis.
- [ ] Sauvegarde chiffrée, restauration isolée et procédure d'incident testées.
- [ ] Recette Stripe Sandbox complète et rapprochement financier validés.
- [ ] Approbation humaine documentée avant toute ouverture Production.

## 6. Références officielles à maintenir à jour

- CNIL — violations de données : https://www.cnil.fr/fr/violations-de-donnees-personnelles-les-regles-suivre
- CNIL — RGPD, responsabilité et AIPD : https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4
- RGAA officiel, version et critères : https://accessibilite.numerique.gouv.fr/
- RGAA — évaluation de conformité : https://accessibilite.numerique.gouv.fr/obligations/evaluation-conformite/

Dernière révision : 2026-12-08.
