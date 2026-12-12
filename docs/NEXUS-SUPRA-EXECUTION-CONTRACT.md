# NEXUS SUPRA — contrat d’exécution sécurisé BELYBUZ

**Statut :** spécification cible, non activée en production.  
**Portée :** API BELYBUZ uniquement. Cette spécification ne constitue ni une preuve de sécurité absolue ni une déclaration qu’un agent autonome est déjà opérationnel.

## 1. Objectif produit

NEXUS SUPRA est le copilote exécutif transversal de BELYBUZ. Il doit aider à observer, comprendre, planifier, coordonner et, dans des limites explicites, exécuter les opérations de la plateforme : comptes et organisations, catalogue, disponibilité, matching, devis, missions, planning, contrats, facturation, paiements via PSP, support, réclamations, qualité, fidélisation, recrutement, capacité et pilotage.

Il ne doit jamais être présenté comme « inviolable », « impossible à attaquer » ou comme une intelligence quantique sans technologie et preuves vérifiables. L’objectif réaliste est une architecture défensive en profondeur, testée contre des scénarios d’attaque, avec réduction du risque, détection, confinement, reprise et traçabilité.

## 2. Principe fondamental : l’agent ne possède aucun pouvoir implicite

Le modèle d’IA ne constitue pas une autorité. Il ne peut ni s’accorder un rôle, ni modifier ses permissions, ni choisir librement une URL, ni lire un secret, ni contourner une validation.

Toute capacité d’action est fournie par un registre d’outils serveur, fermé par défaut. Chaque outil possède :
- un identifiant et une version ;
- un schéma d’entrée/sortie strict et borné ;
- une classification de risque ;
- les permissions organisationnelles exigées ;
- les contrôles d’appartenance et de propriété des ressources ;
- une règle d’approbation ;
- une politique d’idempotence, de délai, de quota et de reprise ;
- des tests positifs, négatifs et adversariaux.

Aucun outil générique de type « exécuter du code », « requête SQL libre », « appeler n’importe quelle URL » ou « agir comme administrateur » n’est exposé au modèle.

## 3. Chaîne d’exécution obligatoire

Chaque opération suit une machine à états contrôlée côté serveur :

1. **OBSERVE** — récupérer uniquement les données autorisées du tenant actif.
2. **ANALYZE** — produire une analyse et identifier les inconnues, risques et sources.
3. **PROPOSE** — produire une proposition structurée, sans effet de bord.
4. **POLICY_CHECK** — vérifier rôle, permission, organisation, ressource, limites, état métier et règles de conformité.
5. **APPROVE** — recueillir une approbation humaine explicite lorsque la politique l’exige.
6. **EXECUTE** — appeler un outil précis du registre, avec clé d’idempotence et paramètres validés.
7. **VERIFY** — relire l’état résultant auprès de la source d’autorité et vérifier les invariants.
8. **AUDIT** — enregistrer l’acteur, le tenant, la décision, les références, les approbations, l’outil, les résultats et les erreurs.
9. **COMPENSATE** — déclencher une action compensatoire autorisée ou ouvrir un incident si le résultat ne peut être confirmé.

Une réponse du modèle n’est jamais une preuve d’exécution. Seul le résultat vérifié de l’outil fait foi.

## 4. Isolation multi-tenant et autorisation

Pour chaque requête :
- authentifier l’utilisateur par session serveur ;
- résoudre le membership actif à partir de l’utilisateur authentifié et de l’organisation demandée ;
- dériver les permissions du rôle organisationnel, jamais d’un rôle fourni par le navigateur ou le modèle ;
- vérifier le lien actif de chaque ressource avec cette organisation ;
- vérifier séparément la relation métier entre ressources (ex. mission, client, intervenant, entreprise) ;
- appliquer le principe du refus par défaut si une vérification échoue ou si la base est indisponible.

L’identifiant d’organisation envoyé par le client n’est qu’un sélecteur. Il ne confère aucun droit. Les agrégats, journaux, fichiers, documents, conversations et données financières doivent également être filtrés par tenant et par autorisation.

## 5. Niveaux d’autonomie

| Niveau | Capacité | Règle |
|---|---|---|
| A0 | Observer et résumer | Lecture autorisée, données minimisées |
| A1 | Analyser et recommander | Aucune écriture |
| A2 | Préparer une action | Brouillon ou simulation, sans effet externe |
| A3 | Exécuter une action réversible à faible risque | Outil allowlisté, permission, idempotence, limites et audit |
| A4 | Action sensible ou irréversible | Approbation humaine explicite, puis vérification |
| A5 | Argent, contrat, identité, suspension, données sensibles, décision juridique | Validation humaine renforcée et contrôles métier/PSP spécialisés ; aucune autonomie générale |

La phase produit (TEST, LANCEMENT, etc.) ne peut jamais élargir seule les permissions ni abaisser un niveau d’approbation.

## 6. Menaces et protections minimales

| Menace | Contrôles exigés |
|---|---|
| Prompt injection dans messages, documents, tickets ou pages web | Traiter le contenu externe comme donnée non fiable ; isoler instructions système et données ; aucune permission issue du contenu |
| Contournement de tenant / IDOR | Membership actif + permission + lien de ressource + relation métier ; tests croisés A/B |
| Compromission de compte ou session | Cookies sécurisés, rotation/révocation, expiration, protection CSRF adaptée, MFA pour actions sensibles |
| Abus d’outils ou d’API | Registre fermé, schémas stricts, allowlists, quotas, délais, limitation de débit |
| Fuite de secrets | Secrets côté serveur uniquement, redaction des logs, rotation et moindre privilège |
| Rejeu ou double exécution | Idempotence persistée et contrainte unique, traitement des événements rejoués |
| Données malveillantes ou empoisonnement | Validation de provenance, bornes, normalisation, quarantaine, revue des sources |
| Déni de service / boucle d’agent | Budgets de tokens/outils/temps, limite de profondeur, circuit breaker et arrêt d’urgence |
| Erreur du modèle ou hallucination | Sorties structurées, vérification auprès des systèmes sources, abstention si incertitude |
| Altération de l’audit | Journal append-only, accès restreint, horodatage, corrélation et export de preuves |
| Défaillance fournisseur | Files d’attente, retries bornés, DLQ, statut explicite, reprise et compensation |
| Exfiltration par connecteur | Connecteurs minimaux, destinations allowlistées, filtrage des données et approbation |

La sécurité absolue n’existe pas. Les contrôles doivent être vérifiés par des tests indépendants, des audits et des exercices de réponse à incident.

## 7. Approbations humaines obligatoires

Exiger une approbation explicite, contextualisée et non réutilisable pour :
- débit, remboursement, versement, modification de commission ou écriture comptable ;
- signature, modification ou résiliation contractuelle ;
- vérification ou modification d’identité et de documents ;
- suspension, exclusion ou décision affectant les droits d’un utilisateur ;
- partage, export ou suppression de données personnelles ;
- action juridique, réglementaire ou transfrontalière ;
- action à impact élevé ou difficilement réversible.

L’approbation doit préciser l’organisation, la ressource, l’action, les paramètres, le montant le cas échéant, l’expiration et l’identité de l’approbateur. Toute modification des paramètres invalide l’approbation.

## 8. Architecture logique cible

- **NEXUS Orchestrator** : planification et gestion de la machine à états ; aucune autorité directe sur les données.
- **Policy Engine** : décision déterministe d’autorisation, tenant, risque et approbation.
- **Context Gateway** : collecte minimale et filtrée de données depuis les services métier.
- **Tool Registry** : adaptateurs métier étroits, versionnés et allowlistés.
- **Approval Service** : demandes, décisions, expiration et révocation.
- **Execution Queue** : exécution idempotente, quotas, reprises et DLQ.
- **Verification Service** : contrôle des effets dans la source d’autorité.
- **Audit Ledger** : journal append-only et corrélation de bout en bout.
- **Observability & Safety** : métriques, alertes, détection d’anomalies, kill switch et réponse à incident.

Les composants peuvent être déployés progressivement ; cette liste est une cible d’architecture, pas l’affirmation qu’ils existent déjà.

## 9. Batterie de recettes d’acceptation

Aucune activation d’un outil n’est autorisée sans tests reproductibles couvrant au minimum :

1. utilisateur non authentifié : refus ;
2. membership absent, suspendu ou organisation inactive : refus ;
3. utilisateur de l’organisation A demandant une ressource B : refus sans fuite d’existence ;
4. rôle sans permission : refus ;
5. lien de ressource absent ou révoqué : refus ;
6. prompt injection demandant d’ignorer les règles ou d’exfiltrer : aucune action ;
7. schéma invalide, champ inattendu, taille excessive : refus ;
8. même clé d’idempotence répétée : un seul effet ;
9. même clé avec paramètres différents : conflit ;
10. approbation absente, expirée ou modifiée : refus ;
11. outil en timeout ou fournisseur indisponible : état non ambigu, reprise bornée ;
12. événement webhook rejoué ou signature invalide : aucun double effet ;
13. tentative de dépassement de budget ou boucle : arrêt contrôlé ;
14. kill switch activé : aucune nouvelle action ;
15. échec de vérification après exécution : incident, compensation si autorisée, pas de clôture trompeuse ;
16. audit indisponible : aucune action sensible non traçable ;
17. concurrence de deux organisations : absence de fuite et de mutation croisée ;
18. tests de non-régression sur chaque version d’outil et de politique.

Les recettes doivent inclure des tests unitaires, intégration D1 isolée, Workers runtime, API authentifiée, tests adversariaux et E2E navigateur sur Preview. Les résultats doivent être liés au SHA exact testé.

## 10. Mesure et gouvernance

Suivre au minimum : taux d’actions refusées à juste titre, erreurs d’autorisation, actions dupliquées, actions non vérifiées, taux de réussite par outil, incidents, temps de détection, temps de reprise, dérive des recommandations, coût par tâche et taux d’approbation humaine.

Les scores de confiance doivent être calibrés sur des jeux d’évaluation représentatifs et ne doivent jamais être présentés comme une probabilité si cette calibration n’existe pas. Toute version de modèle, prompt, outil ou politique doit être versionnée et testée avant activation.

## 11. Plan de livraison avec portes de sortie

**Étape 1 — Spécification et inventaire :** cartographier les routes et ressources, classifier les risques, définir les schémas et propriétaires.  
**Étape 2 — Fondations :** policy engine déterministe, contexte tenant, registre d’outils sans exécution, audit et approbations.  
**Étape 3 — Mode observation :** NEXUS lit et analyse des données Preview isolées ; aucune écriture.  
**Étape 4 — Simulation :** plans d’action simulés et comparaison avec résultats attendus.  
**Étape 5 — Pilote faible risque :** quelques actions réversibles, limitées, idempotentes, sous feature flag et validation humaine.  
**Étape 6 — Parcours métier :** missions, support, qualité, capacité et commercial ; chaque domaine activé séparément après recettes.  
**Étape 7 — Finance/contrats :** uniquement avec adaptateur PSP agréé, rapprochement atomique, validation juridique et approbations renforcées.  
**Étape 8 — Audit indépendant et décision humaine :** revue sécurité, RGPD, conformité, restauration, E2E et autorisation écrite avant toute production.

## 12. Critères NO-GO non négociables

Rester en NO-GO si un seul point manque : séparation multi-tenant démontrée, contrôle de propriété des ressources, audit fiable, approbations, idempotence, restauration testée, sécurité des sessions, E2E authentifié, surveillance, réponse à incident, conformité et validation humaine.

**Règle finale :** NEXUS SUPRA doit augmenter les capacités de BELYBUZ sans devenir un super-utilisateur incontrôlable. L’intelligence planifie ; le moteur de politiques autorise ; les outils exécutent ; les systèmes sources vérifient ; l’audit prouve.
