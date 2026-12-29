# FORGE — raccordement GitHub App (Preview uniquement)

## Identité et installation

Créer une GitHub App dédiée à FORGE, puis l'installer exclusivement sur `rzem92-png/prochelia-api`.
Ne jamais utiliser de Personal Access Token ni installer l'application sur tous les dépôts.

Permissions maximales demandées par l'adaptateur :
- `Metadata: read` (requis par GitHub).
- `Contents: write` (branches de travail et commits sur `forge/*`).
- `Pull requests: write` (ouverture de PR Draft uniquement).

Ne pas accorder `Administration`, `Actions`, `Secrets`, `Environments`, `Deployments`, `Checks`, `Workflows`, `Issues` ou des permissions d'organisation.
Les permissions effectives du jeton d'installation sont bornées par les permissions accordées à l'installation.

## Configuration Cloudflare

Sur le Worker API Preview uniquement :
- Variable non secrète `FORGE_GITHUB_APP_ID` : identifiant numérique de la GitHub App.
- Variable non secrète `FORGE_GITHUB_INSTALLATION_ID` : identifiant numérique de l'installation sur le dépôt API.
- Secret `FORGE_GITHUB_PRIVATE_KEY` : clé privée PEM téléchargée depuis les paramètres de la GitHub App.

Ne jamais placer la clé privée dans Git, une issue, un prompt, un log, un fichier `.env` commité ou une conversation.
Ne pas configurer ces valeurs sur le Worker Production. Ne pas activer les bindings ou déployer sans approbation explicite.

## Contrôles de l'adaptateur

- Hôte GitHub fixé à `api.github.com` et dépôt fixé dans le code à `rzem92-png/prochelia-api`.
- Jeton d'installation demandé avec `repository_names: [prochelia-api]` et permissions minimales.
- JWT App à durée courte ; jeton d'installation à durée limitée ; aucun jeton n'est persisté.
- Branches d'écriture limitées à `forge/<slug>` et SHA parent immuable.
- Écriture Git Data API en commit enfant du SHA attendu, puis mise à jour non forcée de la référence : un changement concurrent fait échouer la mise à jour.
- PR limitée à `base=main` et `draft=true`.
- Refus des chemins workflows, configuration Worker, secrets, migrations, authentification, identité, finance et paiements.
- Aucun endpoint de merge, de déploiement, de modification de permissions ou de secrets.

## Activation et recette

1. Faire relire indépendamment le diff et les tests de sécurité.
2. Créer l'application et l'installer uniquement sur le dépôt API.
3. Après autorisation, injecter les trois valeurs dans l'environnement Preview via les contrôles sécurisés Cloudflare.
4. Après approbation distincte, appliquer la migration Durable Object Preview et déployer le Worker Preview.
5. Vérifier les refus hors dépôt, sur `main`, sur le frontend, sur les chemins sensibles, avec un SHA obsolète et lors d'une course d'écriture.
6. Réaliser une PR Draft de test, vérifier le SHA et les journaux d'audit, puis révoquer l'installation de test si nécessaire.

## Limites

L'adaptateur ne prouve pas une disponibilité H24/7. Alerting, reprise, charge, incident, budget et revue humaine restent à valider. Production demeure NO-GO.
