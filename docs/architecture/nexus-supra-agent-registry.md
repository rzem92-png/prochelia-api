# NEXUS SUPRA — registre canonique des 16 identités et garde-fous

**Statut :** registre de rôles exécutable et contrat de politique ; ne prouve pas l'activation des 16 agents en production.
**Base d'intégration :** branche créée depuis main au commit 105978ba8e528d3b26a0c2813958ff90a57fa572.
**Périmètre :** code applicatif et tests locaux uniquement. Aucun binding Cloudflare, aucune migration, aucune donnée D1, aucun secret et aucun déploiement.

## Les 16 identités

| ID | Identité | Responsabilité |
|---|---|---|
| NEXUS_SUPRA | ADRIAN | orchestration exécutive et arbitrage |
| ELENA | ELENA | confiance, protection et escalade |
| LABORATOIRE | ALMA | recherche et innovation en environnement isolé |
| QUALITE | THEO | tests, critères d'acceptation et blocage qualité |
| CONFORMITE | INES | obligations, RGPD et preuves de conformité |
| SECURITE | NOAH | cybersécurité et contrôle d'accès |
| ARCHITECTURE | LEONIE | architecture, API, BFF, Workers et D1 |
| FINANCE | GABRIEL | contrôles financiers et rapprochements |
| ANTI_FRAUDE | MAYA | détection d'anomalies et fraude |
| EXPERIENCE_CLIENT | LUCAS | parcours et assistance |
| ACCESSIBILITE | SARAH | accessibilité et inclusion |
| OBSERVABILITE | ETHAN | journaux, métriques et diagnostic |
| DEVELOPPEMENT_COMMERCIAL | CLARA | acquisition et partenariats |
| JURIDIQUE | RAPHAEL | préparation documentaire juridique |
| RISQUES | LINA | cartographie et réduction des risques |
| CONTINUITE | SAMUEL | sauvegarde, restauration et reprise |

NEXUS SUPRA est inclus dans le compte des 16 comme coordinateur, et non comme spécialiste métier.

## Contrôles actuellement codés

- Identifiants stables, noms distincts, missions et domaines bornés.
- tools vide, may_execute false et ADVISORY_ONLY pour les 16 identités.
- NEXUS SUPRA et QUALITE sont affectés à chaque domaine routé.
- CONFORMITE est affecté aux domaines réglementaires, juridiques, financiers, clients et services.
- Le précontrôle d'exécution refuse systématiquement : le runtime exécutable n'est pas encore intégré sur la base canonique actuelle.
- Les actions sensibles déclarées (paiement, remboursement, mouvement d'argent, déploiement production, export/changement de données personnelles, suspension, engagement juridique, changement de sécurité) indiquent une exigence de deux approbations humaines, mais ne deviennent jamais exécutables via ce module.

## Écarts non masqués

Le registre ne crée pas à lui seul des agents autonomes, des sessions de conversation, une mémoire D1, une connexion Workers AI, des files de tâches, des identités d'exécution ou des accès individuels dans l'espace Gérante. Ces composants doivent être intégrés à partir de la base canonique et testés avec l'autorité tenant dérivée de la session authentifiée. Les modules runtime observés sur les branches empilées ne sont pas copiés aveuglément : ils dépendent d'une lignée de tenant/migrations absente de main et leur migration conversationnelle ne doit pas être rejouée sur une base distante sans revue.

## Portes de validation suivantes

1. Rebaser et auditer les contrats de tenant/session sur main.
2. Brancher le registre à un endpoint Gérante protégé par session et tenant résolu côté serveur.
3. Définir permissions/outils par action et non par prompt ; conserver le refus par défaut.
4. Ajouter le runtime individuel/collectif avec budgets, injection guard, mémoire strictement tenant-scoped et audit.
5. Tests d'intégration Workers AI + D1 Preview isolée, sans toucher à la production.
6. Revue indépendante QUALITE/CONFORMITE et approbation humaine avant toute action sensible.

**Statut de sortie :** registre et précontrôles de politique prêts pour revue ; activation runtime et mise en production NON VALIDÉES.
