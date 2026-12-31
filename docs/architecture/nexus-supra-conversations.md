# NEXUS SUPRA — conversations Preview

Le Worker dédié reçoit maintenant des routes de conversation individuelle et collective, avec 16 profils stables, mémoire D1 par organisation + utilisateur + conversation + agent, audit append-only par événement et budget IA partagé avec le moteur existant.

Routes internes Worker : POST /agents/nexus-supra/{organization}/chat, POST /agents/nexus-supra/{organization}/collective, GET /agents/nexus-supra/{organization}/team, GET /agents/nexus-supra/{organization}/conversations, GET /agents/nexus-supra/{organization}/conversations/{id}.

Le Pages BFF expose ces routes sous /api/nexus-supra. L'autorisation est résolue depuis la session et l'adhésion OWNER côté serveur. Les identifiants de tenant envoyés par le navigateur ne suffisent jamais à autoriser l'accès. Les actions métier restent désactivées.

La migration 0036 est candidate Preview uniquement. Aucun déploiement Worker et aucune migration D1 ne sont exécutés dans cette PR.
