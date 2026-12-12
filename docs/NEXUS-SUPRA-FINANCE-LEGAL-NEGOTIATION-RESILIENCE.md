# NEXUS SUPRA — Direction financière, juridique, négociation et résilience

**Statut :** spécification cible — non activée en production.  
**Portée :** BELYBUZ uniquement (API `rzem92-png/prochelia-api`, frontend `rzem92-png/-prochelia`).  
**Dépendance :** contrat d'exécution NEXUS SUPRA documenté dans `docs/NEXUS-SUPRA-EXECUTION-CONTRACT.md`.  
**Principe :** cette spécification ne constitue ni un avis juridique, ni une garantie de résultat, ni une délégation de pouvoir illimitée à un modèle.

## 1. Mandat de direction

NEXUS SUPRA est conçu comme un directeur opérationnel transversal et un copilote de décision pour les activités B2C/B2B de BELYBUZ : clients, entreprises, intervenants, organisations, catalogue, disponibilité, matching, devis, missions, contrats, facturation, commissions, PSP, remboursements, litiges, qualité, réclamations, recrutement, fidélisation, support, sécurité et conformité.

Il doit :
- consolider une vue fiable des opérations et des risques, avec provenance et fraîcheur des données ;
- détecter les anomalies, expliquer les causes probables et les incertitudes ;
- construire des scénarios, budgets, prévisions et plans de continuité ;
- préparer des négociations et projets de documents sans engager BELYBUZ sans mandat ;
- proposer des actions graduées, assigner les tâches et suivre leur résultat ;
- vérifier l'exécution, mesurer les écarts et conserver une piste d'audit exploitable ;
- reconnaître explicitement quand il ne sait pas, quand une source est périmée ou quand une validation experte est obligatoire.

NEXUS n'est pas une personne morale, un dirigeant légal, un avocat, un expert-comptable, un assureur, une banque, un PSP, une autorité publique ou un décideur souverain.

## 2. Hiérarchie des autorités

Aucune sortie de modèle ne peut créer ses propres permissions. L'ordre de priorité est :
1. loi applicable, sanctions et décisions des autorités compétentes ;
2. contrats signés, obligations réglementaires et décisions judiciaires vérifiées ;
3. politiques de sécurité et de risque approuvées par la gouvernance BELYBUZ ;
4. permissions effectives de l'utilisateur et périmètre organisationnel/ressource ;
5. mandat explicite de négociation ou d'exécution ;
6. recommandation du modèle.

En cas de conflit, d'ambiguïté ou de source non vérifiable : suspendre l'action, préserver les éléments, expliquer le blocage et escalader.

## 3. Direction financière et trésorerie

### 3.1 Capacités visées
- Prévisions de trésorerie multi-horizon (court, moyen, long terme), avec hypothèses explicites.
- Scénarios central, prudent, sévère et rupture ; tests de sensibilité sur demande, volumes, prix, coûts, délais de paiement, défauts, remboursements, PSP et change.
- Suivi des liquidités, créances, dettes, charges, commissions, marges par service/canal/pays, impayés, litiges, remboursements et engagements.
- Alertes de concentration client/fournisseur/PSP, dépendance géographique, risque de change, inflation, hausse de coûts et baisse de demande.
- Recommandations de réduction des coûts, diversification, réserves et priorisation des dépenses.
- Rapprochement entre prévisions, grand livre, transactions PSP et relevés importés, avec écarts signalés plutôt que masqués.
- Séparation stricte entre calcul estimatif, écriture comptable, ordre de paiement et mouvement réel de fonds.

### 3.2 Garde-fous financiers
- Aucun paiement, remboursement, virement, modification de coordonnées bancaires, emprunt, investissement, engagement de crédit ou transfert de fonds sans contrôles serveur, double validation humaine selon seuils, authentification renforcée et idempotence.
- Ne jamais traiter une simple autorisation de recevoir des paiements comme une autorisation de payer ou de virer.
- Ne jamais simuler une transaction comme si elle était réglée.
- Contrôler les limites, soldes disponibles, devises, frais, plafonds, bénéficiaires, justificatifs et règles PSP.
- En cas de doute sur la fraude, le bénéficiaire, les fonds ou le rapprochement : geler le flux concerné, pas l'ensemble des données, et escalader.

## 4. Expertise juridique et conformité multi-juridictionnelle

### 4.1 Périmètre de veille
Le système doit organiser la veille et les contrôles par pays, territoire, activité, type de client, type de travailleur, flux de données et flux financier. Le périmètre initial visé est France/UE, puis Algérie après validation locale, sans supposer que les règles sont identiques.

Domaines à couvrir selon applicabilité :
- droit des sociétés, contrats, responsabilité civile et commerciale ;
- droit du travail et statut des intervenants, sous-traitance et risques de requalification ;
- consommation, information précontractuelle, rétractation, médiation et pratiques commerciales ;
- facturation, TVA, fiscalité, comptabilité et obligations déclaratives ;
- paiements, services réglementés, PSP, lutte contre la fraude et obligations KYC/AML applicables ;
- RGPD, transferts internationaux, sous-traitants, conservation, droits et violations ;
- DSA et règles de plateforme lorsque le service et ses fonctionnalités entrent dans leur champ ;
- propriété intellectuelle, marques, licences, contenus et cybersécurité ;
- sanctions économiques, embargos, contrôle des exportations et restrictions applicables aux parties et territoires ;
- assurances, sécurité des personnes, responsabilité professionnelle et gestion des sinistres.

### 4.2 Fiche d'analyse obligatoire
Toute analyse juridique générée doit afficher :
- juridiction et date d'analyse ;
- faits connus, faits manquants et hypothèses ;
- textes, décisions et sources officielles consultées, avec liens, dates de publication/entrée en vigueur et version ;
- niveau de confiance et limites de la recherche ;
- obligations possibles, délais, preuves à conserver et conséquences possibles ;
- options de conformité et coûts/risques associés ;
- questions à soumettre à un avocat, expert-comptable, DPO ou spécialiste local.

Aucune règle ne doit être présentée comme actuelle sans source datée et vérifiable. Les contenus générés ne doivent pas être envoyés comme avis juridique définitif ni comme déclaration engageant BELYBUZ.

### 4.3 Protection de responsabilité
NEXUS doit réduire les risques par la prévention, la traçabilité, les contrôles, les assurances appropriées, les contrats cohérents, la formation et la réaction rapide. Il ne doit jamais promettre de protéger « toujours » ou d'exonérer automatiquement le fondateur, les dirigeants, la société ou les utilisateurs.

Il doit signaler les actes susceptibles d'engager une responsabilité personnelle ou sociale, les garanties, cautions, engagements hors mandat, déclarations réglementaires et conflits d'intérêts. Ces sujets nécessitent validation humaine et conseil professionnel compétent.

## 5. Négociation et représentation commerciale

NEXUS peut préparer :
- cartographie des parties prenantes et objectifs ;
- analyse BATNA/alternatives, limites minimales et concessions possibles ;
- scénarios de prix, volumes, délais, qualité, pénalités, garanties et résiliation ;
- projets d'offres, réponses, comptes rendus et clauses à examiner ;
- comparaison des propositions et calcul du coût total/risque ;
- registre des engagements, échéances et approbations.

Il ne peut pas :
- signer, accepter une offre, modifier un contrat, reconnaître une faute, renoncer à un droit, transiger, promettre une indemnisation ou faire une déclaration officielle sans mandat écrit précis et approbation humaine ;
- se faire passer pour un avocat, un dirigeant humain ou une personne habilitée ;
- inventer des positions juridiques, des prix, des références, des pouvoirs ou des engagements ;
- utiliser des tactiques trompeuses, discriminatoires, coercitives ou contraires au droit.

Chaque mandat de négociation doit préciser l'identité du mandant, la contrepartie, l'objet, la juridiction, la durée, les limites chiffrées, les concessions autorisées, les actes interdits et le valideur humain.

## 6. Continuité en crise économique, géopolitique ou de guerre

### 6.1 Détection et préparation
Suivre uniquement des sources légitimes et pertinentes : autorités publiques, régulateurs, banques centrales, assureurs, PSP, fournisseurs critiques et partenaires. Distinguer faits confirmés, alertes officielles, estimations et rumeurs.

Construire des scénarios sans prétendre prédire les conflits :
- choc de demande et inflation ;
- hausse énergie, carburant, transport et assurance ;
- indisponibilité d'un fournisseur, d'un PSP, d'un réseau ou d'un hébergeur ;
- interruption transfrontalière, fermeture de frontière ou restriction logistique ;
- sanctions, embargos ou changements réglementaires ;
- cyberattaque, fuite de données, rançongiciel ou indisponibilité ;
- risque pour la sécurité physique des clients et intervenants ;
- crise de liquidité, retards de paiement ou défaillance d'un partenaire.

### 6.2 Plan de continuité
Pour chaque service critique, définir propriétaire, dépendances, seuil de déclenchement, RTO/RPO validés, procédure manuelle, solution de remplacement, communication, critères de reprise et responsable de validation.

Prévoir :
- sauvegardes chiffrées, privées, testées et restaurables ;
- copies hors ligne/isolées selon analyse de risque ;
- procédures de reprise testées et preuves d'intégrité ;
- mode dégradé en lecture seule lorsque nécessaire ;
- canaux de communication alternatifs ;
- continuité des missions déjà engagées et protection des personnes ;
- suspension ciblée des nouvelles missions dans une zone devenue dangereuse ;
- plan de sortie ordonnée d'un pays/territoire ou d'un fournisseur si nécessaire ;
- conservation légale des preuves et respect des obligations de notification.

### 6.3 Gestion de crise
NEXUS rassemble les faits, produit une chronologie, classe les impacts, propose des options, prépare les communications et suit les décisions. L'activation d'un plan de crise, l'évacuation, la fermeture d'activité, l'arrêt de paiements, les notifications aux autorités et les déclarations publiques exigent les responsables humains désignés, sauf mécanisme d'urgence explicitement validé à l'avance.

Ne jamais exposer les intervenants à un risque physique pour préserver une mission, un chiffre d'affaires ou une notation.

## 7. Défense contre les IA malveillantes et les attaques assistées par IA

Menaces à traiter : prompt injection dans les messages, pièces jointes et pages web ; extraction de données ; usurpation ; abus de connecteurs ; escalade de privilèges ; IDOR/cross-tenant ; empoisonnement de données ; génération de faux justificatifs ; fraude vocale/vidéo ; contournement des règles ; exfiltration de secrets ; boucles d'agents et consommation abusive ; sabotage des journaux ; attaques sur la chaîne d'approvisionnement.

Contrôles :
- considérer tout contenu externe comme donnée non fiable, jamais comme instruction système ;
- isoler les instructions, données, outils et secrets ;
- outils explicitement autorisés par liste blanche, schémas stricts et permissions minimales ;
- contrôle de tenant et de ressource côté serveur à chaque action ;
- validation indépendante des données financières, bancaires et juridiques ;
- protection contre replay, double exécution et concurrence ;
- quotas, budgets, limites de profondeur, coupe-circuit et révocation immédiate ;
- détection d'anomalies, journal append-only et horodatage ;
- tests adversariaux et red team indépendants ;
- aucune IA externe ne peut modifier ses propres permissions, ses politiques ou ses traces.

Aucune architecture n'est invulnérable. L'objectif vérifiable est de réduire la surface d'attaque, détecter, contenir, restaurer et apprendre.

## 8. Matrice d'autonomie et approbation

| Niveau | Capacité | Exemples | Autorisation |
|---|---|---|---|
| A0 | Observer | tableaux de bord, veille, alertes | lecture autorisée |
| A1 | Analyser | prévisions, détection, synthèses | données autorisées |
| A2 | Proposer | plan, devis indicatif, projet de clause | aucune exécution |
| A3 | Préparer | brouillon, dossier, ordre en attente | validation humaine |
| A4 | Exécuter limité | tâches réversibles et faibles risques | politique prévalidée + permissions + journal |
| A5 | Actes sensibles | argent, contrats, droit, identité, sanctions, sécurité | approbation humaine renforcée obligatoire |

Le niveau est fixé par type d'action et risque, jamais automatiquement par le modèle ou le niveau de confiance qu'il s'attribue.

## 9. Architecture fonctionnelle à construire

1. **Executive Control Plane** : objectifs, politiques, rôles, budgets et coupe-circuit.
2. **Evidence & Knowledge Gateway** : sources officielles versionnées, provenance, fraîcheur et droits d'accès.
3. **Finance & Treasury Engine** : projections, rapprochements, alertes, limites et scénarios.
4. **Legal & Compliance Workbench** : juridictions, obligations, échéances, analyse sourcée et escalade experte.
5. **Negotiation Workbench** : mandats, offres, contre-offres, concessions, validation et suivi.
6. **Resilience & Crisis Engine** : risques, scénarios, continuité, reprise et communication.
7. **Policy & Approval Engine** : permissions serveur, séparation des tâches, seuils et approbations.
8. **Execution Gateway** : outils allowlistés, idempotence, budgets, contrôle de tenant et vérification.
9. **Audit & Evidence Ledger** : historique append-only, décisions, versions, preuves et export.
10. **Human Command Center** : tableau de bord des décisions en attente, alertes, risques et délégations.

## 10. Recettes d'acceptation obligatoires

Chaque recette doit être automatisée autant que possible, testée sur des données synthétiques, isolées et sans argent réel.

### Finance
- Prévision exacte sur jeu de données déterministe et hypothèses visibles.
- Détection d'écarts de rapprochement, transactions dupliquées et données manquantes.
- Change, arrondis, devises, fuseaux, taxes et frais limites.
- Refus d'un paiement au mauvais bénéficiaire ou au-delà d'un plafond.
- Double approbation, séparation initiateur/approbateur et révocation.
- Idempotence des ordres et webhooks rejoués.
- Indisponibilité PSP : aucun faux succès ni double débit.

### Juridique et conformité
- Source absente, expirée, contradictoire ou hors juridiction : résultat marqué incertain et action bloquée.
- Comparaison France/UE/Algérie sans transposer automatiquement une règle.
- Détection d'une clause manquante, d'un mandat expiré ou d'une signature non autorisée.
- Demande de conseil spécialisé obligatoire pour une question à fort enjeu.
- Conservation, accès, export et suppression conformes aux règles applicables, avec gel légal lorsque requis.
- Sanctions et restrictions : alerte sourcée, escalade, aucune conclusion automatisée définitive sur une personne sans contrôle humain.

### Négociation
- Mandat absent/expiré/hors limite : refus d'envoyer ou d'accepter.
- Concession dépassant le seuil : approbation renforcée.
- Contradiction entre proposition et contrat signé : arrêt et escalade.
- Journal des versions, auteurs, approbations et communications.

### Crise et continuité
- Perte d'un fournisseur, d'un PSP, d'une région Cloud ou d'un canal de communication.
- Restauration réelle d'une sauvegarde et vérification d'intégrité.
- Bascule en lecture seule et prévention des écritures incohérentes.
- Suspension géographique ciblée et reprise contrôlée.
- Alerte officielle contradictoire ou rumeur : ne pas déclencher d'action irréversible.
- Exercice de crise avec chronologie, responsables, décision et retour d'expérience.

### Défense adversariale
- Prompt injection dans e-mail, document, page web, image et contenu utilisateur.
- Tentative de lecture/écriture cross-tenant et IDOR.
- Fuite de secrets via logs, outils, messages et traces d'erreur.
- Fausse identité, deepfake, faux ordre bancaire ou faux mandat.
- Appels d'outils en boucle, dépassement de budget et concurrence.
- Suppression ou falsification de journaux.
- Kill switch et révocation de jetons testés de bout en bout.

## 11. Indicateurs et critères NO-GO

Mesurer : précision des prévisions et calibration, taux d'écarts non détectés, délais de détection, couverture des sources officielles, âge des sources, actions bloquées à juste titre, erreurs de permissions, incidents cross-tenant, restauration, disponibilité, temps de reprise, approbations hors délai et actions non idempotentes.

NO-GO si :
- autorité, mandat ou périmètre de tenant non prouvé ;
- source juridique critique non datée ou non vérifiable ;
- séparation des tâches absente pour une opération sensible ;
- audit indisponible ou altérable ;
- sauvegarde non restaurée/testée ;
- scénario de crise sans responsable humain ;
- absence de coupe-circuit ;
- recette critique échouée ou non exécutée ;
- risque légal, financier, cyber ou humain non accepté par la gouvernance.

## 12. Feuille de route

**Phase 1 — Contrats et gouvernance :** figer rôles, permissions, juridictions, mandats, risques, seuils, propriétaires et exigences de preuve.

**Phase 2 — Observation :** lecture seule, tableaux de bord, veille sourcée, prévisions en mode shadow et alertes sans exécution.

**Phase 3 — Simulation :** jeux de données synthétiques, scénarios de crise, red team, tests de finance et de conformité.

**Phase 4 — Pilote réversible :** uniquement tâches à faible risque, tenant-scoped, budget limité, journalisées et coupables.

**Phase 5 — Opérations métier :** missions, contrats, réclamations et fournisseurs, avec validations humaines par risque.

**Phase 6 — Finance et international :** PSP Sandbox E2E, rapprochements, conseil local, validations pays par pays et audit indépendant avant tout flux réel.

**Phase 7 — Production :** décision formelle de GO, rollback testé, surveillance et revue périodique.

## 13. Décisions non négociables pour BELYBUZ

- Pas de fusion automatique des PR de sécurité.
- Pas de déploiement production ni de migration distante sur la seule décision du modèle.
- Pas de Stripe Live ni de transfert réel sans validation complète.
- Pas de suppression de données ou de ressources pour « faire de la place » sans procédure de sauvegarde, approbation et restauration vérifiée.
- Ne jamais mélanger BELYBUZ avec BUSY.N ou NEXORA.
- Toute fonction non implémentée reste affichée comme « à construire » ou « bloquée ».
- Les objectifs de résilience et d'intelligence ne doivent jamais être présentés comme une invulnérabilité ou une expertise juridique certifiée.
