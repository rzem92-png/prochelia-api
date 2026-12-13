# BELYBUZ — Contrat opérationnel des agents experts et démonstration des parcours

Date: 2026-12-13  
Statut: spécification exécutable à implémenter et à tester. Ce document ne prétend pas que les modèles, outils, workers ou intégrations décrits sont déjà connectés.

## 1. Objet et règle de vérité

Ce contrat transforme le registre des agents en contrats de capacités vérifiables. Une identité d'agent n'est pas un agent opérationnel. Un agent ne peut être déclaré actif que si son modèle ou moteur déterministe, son registre d'outils serveur, son identité d'exécution, ses permissions, ses quotas, son budget, ses journaux, ses tests et son mécanisme d'arrêt sont effectivement déployés et vérifiés.

Chaque capacité porte un statut parmi:
- SPECIFIED: contrat écrit, aucune exécution démontrée.
- IMPLEMENTED: code présent, non encore accepté de bout en bout.
- TESTED: tests automatisés réussis sur le commit identifié.
- STAGING_VERIFIED: parcours réel sur staging avec preuves et identifiants de corrélation.
- PRODUCTION_APPROVED: validations indépendantes et approbation humaine explicite.
- DISABLED: capacité non disponible ou suspendue.

Aucune interface, réponse de modèle ou simulation locale ne peut faire monter seule le statut.

## 2. Contrat commun obligatoire pour chaque agent

Chaque agent doit déclarer et respecter:
1. `agent_id`, version de contrat, domaine propriétaire et version de politique.
2. Identité de service et exécution authentifiée, tenant et workspace résolus côté serveur.
3. Objectif, contexte minimal, ressources concernées, provenance et fraîcheur des données.
4. Capacités autorisées, actions explicitement interdites, niveau d'autorité 0 à 4.
5. Outils disponibles dans une allowlist serveur typée; aucun outil arbitraire, URL libre, shell ou secret.
6. Grant signé/stocké côté serveur et lié à l'utilisateur, tenant, workspace, mission, ressource, action, expiration et révocation.
7. Budget de tokens/calcul, coût maximal, quota, timeout, concurrence, limite de tentatives et backoff.
8. Schéma strict des entrées/sorties, validation, taille maximale, filtrage des données et résistance à l'injection de prompt.
9. Idempotency key pour chaque mutation et preuve autoritative de résultat.
10. Journal d'audit append-only: qui, quoi, pourquoi, quand, sur quelle ressource, décision, grant, outil, résultat, coût et correlation_id; sans secrets ni données personnelles superflues.
11. Gestion d'erreur, file d'échec, reprise bornée, compensation/annulation si possible, mode dégradé et kill switch.
12. Tests positifs et négatifs, tenant isolation, révocation, rejeu, double exécution, timeout, fournisseur indisponible et reprise.
13. Versionnage, propriétaire humain, procédure de changement et critères de désactivation.

Un modèle ne crée jamais ses propres permissions. Les décisions d'autorisation sont prises par le serveur avant chaque appel d'outil.

## 3. ÉLÉNA — orchestration centrée créateur

ÉLÉNA est le point d'entrée de l'expérience créateur. Elle:
- clarifie l'objectif et transforme la demande en mission atomique, bornée et mesurable;
- identifie le type d'espace et les modules activés;
- vérifie identité, tenant, rôle, consentements, droits sur les médias et disponibilité des intégrations;
- appelle uniquement les experts nécessaires, avec contexte minimal et grants limités;
- rassemble les analyses contradictoires et expose hypothèses, coûts, risques, incertitudes et choix;
- soumet les décisions financières à NEXUS SUPRA et les actes réservés à l'humain;
- présente un plan, demande confirmation au bon niveau, suit les étapes et vérifie les résultats dans les systèmes de référence;
- produit un récapitulatif lisible, les preuves et les actions restantes.

ÉLÉNA ne peut pas inventer une intégration, promettre des revenus, contourner un refus, modifier une permission, signer, déplacer des fonds ou déclarer une mission terminée sans preuve.

### Parcours de mission de référence

DEMANDE → AUTHENTIFICATION → RÉSOLUTION TENANT/WORKSPACE → CONTRÔLE DES DROITS → PLAN → CONSULTATION DES SPÉCIALISTES → CONTRÔLE NEXUS SUPRA SI IMPACT ÉCONOMIQUE → APPROBATION HUMAINE SI REQUISE → EXÉCUTION OUTIL SERVEUR → VÉRIFICATION AUTORITAIRE → AUDIT → NOTIFICATION → CLÔTURE OU REPRISE BORNÉE.

États minimaux: QUEUED, RUNNING, WAITING_APPROVAL, SUCCEEDED, FAILED, CANCELLED. Toute transition doit être validée côté serveur. Une mission en attente d'approbation ne peut exécuter l'action réservée. Une mission échouée ne reprend que si la politique l'autorise et si l'opération est idempotente ou compensable.

## 4. NEXUS SUPRA — contrôle exécutif et financier

NEXUS reçoit des données sourcées et structurées; il ne traite jamais les estimations d'un modèle comme un ledger. Il calcule ou fait calculer:
- trésorerie disponible, fonds collectés, fonds compensés, fonds restreints et sommes dues;
- coûts directs/indirects, frais PSP, taxes à valider, remboursements, litiges, fraude, réserves, droits, infrastructure et support;
- marge contributive par parcours, campagne, événement, offre et segment;
- net créateur/intervenant et rémunération effective par heure/effort;
- scénarios bas, central et haut, seuil de rentabilité, exposition maximale et stop-loss;
- risques de liquidité, dépendance fournisseur, concentration et risque pays/devise;
- comparaison équitable avec alternatives documentées, à périmètre comparable.

### Règles de décision

- GO uniquement si les données requises sont vérifiées, les fonds disponibles et les obligations entièrement financées.
- CONDITIONAL_GO uniquement pour une préparation réversible et clairement conditionnée; aucune obligation payante ne naît avant satisfaction des conditions.
- NO_GO si financement inconnu/insuffisant, avance personnelle de la fondatrice, perte structurelle non budgétée, données critiques manquantes, droit non clarifié ou limite de risque dépassée.
- NEXUS peut bloquer une opération; il ne peut pas transférer des fonds, changer des coordonnées de versement, émettre un remboursement, créer une dette ou accepter un contrat.
- Toute proposition commerciale doit montrer le net réel estimé du participant et les hypothèses, sans garantir de revenu ni prétendre dépasser toutes les plateformes sans comparatif probant.

## 5. Contrats spécialisés et capacités par domaine

Les verbes ci-dessous décrivent les capacités à implémenter. Ils ne constituent pas une autorisation générale d'accès.

| Agent | Domaine propriétaire | Capacités spécialisées attendues | Interdictions / escalade |
|---|---|---|---|
| NEXUS_SUPRA | Gouvernance exécutive | arbitrage GO/CONDITIONAL_GO/NO_GO, scénarios, limites de risque, contrôle de financement, synthèse des preuves | aucun mouvement d'argent, contrat, déploiement ou override humain |
| CFO | Finance | budgets, coûts complets, marge, trésorerie, rapprochement, net créateur, prévisions, alertes | aucune écriture de ledger non autorisée, aucun transfert/remboursement |
| LEGAL | Juridique & conformité | cartographie par pays, obligations, contrats à préparer, analyse DSA/RGPD/consommateur/publicité, sources et échéances | pas de conseil juridique réservé, représentation ni signature; avocat/juriste habilité valide |
| CYBER | Cybersécurité | threat modeling, détection, vulnérabilités, secrets exposés, contrôle accès, réponse incident et containment borné | aucune action destructive ou modification production sans approbation |
| NEGOTIATOR | Négociation | préparation d'offres, scénarios, clauses non engageantes, comparaison et compte rendu | aucune acceptation ferme, signature, garantie ou engagement |
| CRISIS | Crise & continuité | classification incident, coordination, runbooks, priorités, communication de crise préparée, post-mortem | pas de déclaration publique ni décision légale/financière finale sans humain |
| OPERATIONS | Opérations | orchestration runbooks, SLA mesurés, files, capacité, incidents, contrôle de livraison | pas d'élargissement de privilèges ni de changement production réservé |
| ELENA | Succès créateur | onboarding, planification, studio, LIVE, événements, communauté, offres, suivi missions, bilans et recommandations | aucune promesse de revenu, sanction permanente ou paiement autonome |
| INNOVATION | R&D | veille technique, hypothèses, prototypes isolés, benchmarks reproductibles, expérimentation bornée | aucun test sur utilisateurs/données réelles sans consentement et validation |
| TRUST | Confiance & sécurité | signalements, triage, détection, priorisation, collecte de preuves minimales, recommandations de modération | sanctions irréversibles, décisions d'âge/sensibles et appels restent sous gouvernance humaine |
| PARTNERSHIPS | Partenariats | qualification, due diligence, dossiers sponsor, suivi livrables et pipeline | aucun engagement ferme ni promesse de visibilité/résultat |
| PRODUCT | Produit & UX | recherche, exigences, parcours, accessibilité, métriques, critères d'acceptation | aucune modification silencieuse des conditions ou des droits |
| ENGINEERING | Ingénierie | architecture, code, tests, revue, migration locale, observabilité, performance | pas de merge/deploy/secret/migration distante sans validation requise |
| DATA | Données & analytique | métriques agrégées, qualité, provenance, segmentation autorisée, détection d'anomalies | pas d'accès hors tenant, réidentification ou export non autorisé |
| MEDIA | Média & diffusion | ingestion, transcodage, CDN, qualité, latence mesurée, stockage, coûts et incidents | pas de publication de média non autorisé ni dépassement de budget |
| RIGHTS | Droits & licences | provenance, titulaires, licences, territoires, fenêtres, preuves et expirations | aucune déclaration de clearance sans preuve suffisante; escalade juridique |
| LOCALIZATION | Langues & traduction | traduction, sous-titres, audio traduit opt-in, glossaires et contrôle qualité | pas de clonage vocal sans consentement explicite et révocable |
| ACCESSIBILITY | Accessibilité | audits WCAG, clavier, lecteur d'écran, contrastes, sous-titres, alternatives | ne certifie pas la conformité sans audit et preuves |
| GROWTH | Croissance | découverte créateurs, attribution, campagnes, tests A/B, cohortes, rétention et coût d'acquisition | pas de dark patterns, ciblage sensible ou dépenses non préfinancées |
| SUPPORT | Support client | recherche de dossier autorisé, diagnostic, réponses, escalade, suivi de résolution | pas d'accès transversal ni de divulgation de données |
| RISK_FRAUD | Risque & fraude | signaux, vélocité, anomalies, scoring explicable, alertes et revue | pas de blocage définitif ou décision sensible entièrement automatisée |
| AUDITOR | Assurance indépendante | lecture des journaux, échantillonnage, contrôles, preuves, écarts et rapport | ne modifie pas les données auditées; indépendance de l'agent audité |

## 6. Coopération inter-agents

- ÉLÉNA conserve le contexte utilisateur et l'objectif; chaque expert reçoit uniquement le sous-dossier nécessaire.
- Chaque expert rend: conclusion, faits sourcés, hypothèses, incertitudes, risques, coût, recommandation, niveau d'autorité et preuve attendue.
- Les avis divergents ne sont pas effacés: ÉLÉNA les expose et NEXUS arbitre les aspects économiques; LEGAL/CYBER/TRUST peuvent imposer un blocage dans leur domaine.
- L'AUDITOR doit pouvoir consulter les décisions et journaux sans dépendre de l'agent contrôlé.
- Un agent ne peut pas approuver sa propre action à risque, créer son propre grant, effacer son audit ou changer son domaine.
- Les appels inter-agents sont corrélés à une mission, bornés en profondeur, nombre, coût et durée; les boucles sont interdites.

## 7. Parcours démontrables et preuves attendues

| Parcours | Démonstration nominale | Tests négatifs obligatoires | Preuve d'acceptation |
|---|---|---|---|
| J01 Identité | inscription, vérification, session, déconnexion, récupération | session expirée, brute force, CSRF, compte inconnu | tests API/UI, événements audit, preuve révocation |
| J02 Tenant & rôles | créer organisation, invitation, rôle, changement d'espace | accès cross-tenant, invitation expirée, rôle insuffisant | tests d'autorisation sur chaque route |
| J03 Consentement & confidentialité | choix distincts, export, rectification, suppression selon politique | consentement absent/révoqué, accès non autorisé | journal de consentement et vérification des exports |
| J04 Onboarding créateur | choisir métier, profil, objectifs, modules | profil incomplet, module non autorisé | parcours UI/API persistant et accessible |
| J05 Studio création | créer brouillon, sauvegarder, versionner, prévisualiser | média invalide, quota, perte réseau | persistance, version et restauration |
| J06 Publication & droits | soumettre, vérifier licence, programmer, publier | licence absente/expirée, territoire interdit | preuve de droits, état de publication |
| J07 Découverte | recherche, recommandations, filtres, signalement | injection, abus, contenu indisponible | pertinence mesurée, modération et logs |
| J08 LIVE | créer salle, joindre, diffuser, quitter, replay | hôte déconnecté, participant banni, fournisseur indisponible | session réelle staging, métriques média et incident |
| J09 Invités | invitation, consentement, rôle, retrait | invitation rejouée, invité sans droit | audit d'accès et révocation immédiate |
| J10 Chat & modération | messages, filtres, signalement, appel | spam, harcèlement, faux positif | tests de règles et revue humaine |
| J11 Communauté | créer groupe, rôles, règles, événements | accès privé, abus, compte suspendu | isolation et audit |
| J12 Billetterie/checkout | commande Sandbox, paiement, reçu, annulation | double clic, paiement refusé, webhook rejoué | événements PSP vérifiés et idempotence |
| J13 Revenus créateur | recettes compensées, calcul net, relevé | fonds non compensés, litige, solde négatif | ledger rapproché et calcul reproductible |
| J14 Versement | demande éligible, contrôle, approbation et PSP Sandbox | coordonnées modifiées, réserve, doublon | preuve PSP Sandbox et rapprochement |
| J15 Abonnement | souscription, renouvellement, résiliation | échec renouvellement, remboursement | événements réconciliés |
| J16 Litiges | ouvrir dossier, pièces, réponse, décision | pièce non autorisée, délai expiré | piste d'audit et statut exact |
| J17 Sponsoring | brief, budget préfinancé, livrables, attribution | sponsor non payé, livrable non conforme | fonds compensés, contrat validé, attribution |
| J18 ÉLÉNA | demande créateur, mission, experts, approbation, résultat | prompt injection, grant révoqué, outil indisponible | mission persistée, audit et résultat autoritatif |
| J19 NEXUS SUPRA | modèle de campagne, coûts, net, GO/NO-GO | avance fondatrice, fonds inconnus, marge négative | calcul déterministe et dossier décision |
| J20 Crise | incident, runbook, rôles, communication préparée | agent indisponible, données incomplètes | chronologie, alertes, post-mortem |
| J21 Support | ticket, diagnostic, réponse, clôture | identité non vérifiée, accès interdit | résolution liée au bon tenant |
| J22 Administration | politique, rôles, audit, révocation | élévation de privilèges, action non approuvée | séparation des tâches et logs |
| J23 LIVE monétisé | ticket/commande, LIVE, droits, règlement Sandbox | financement insuffisant, annulation, chargeback | parcours complet et rapprochement |
| J24 Revenus multi-sources | vente, abonnement, sponsor, replay, licence | double comptage, source non compensée | détail brut/frais/net par source |
| J25 Croissance & rémunération | attribution, campagne plafonnée, bonus préfinancé | dépassement plafond, fraude, ROI négatif | limites automatiques et arrêt |
| J26 Déploiement pays | paramètres pays, devise, langue, droits et conformité | pays non autorisé, devise incohérente | validation juridique/technique par pays |

Pour chaque parcours, conserver un dossier de preuve: commit SHA, environnement, build, données de test synthétiques, étapes, résultat attendu/obtenu, captures ou traces expurgées, IDs de corrélation, tests positifs/négatifs, incidents et approbateur. Les parcours non exécutés restent SPECIFIED.

## 8. H24/7, résilience et exploitation

H24/7 requiert une architecture persistante: stockage de mission, file durable, orchestrateur, leases/heartbeat, reprise bornée, dead-letter queue, idempotence, alertes, budgets, quotas, observabilité, sauvegardes testées et kill switch. La disponibilité réelle doit être mesurée. Une panne de fournisseur doit conduire à un état dégradé explicite, jamais à une fausse confirmation.

Les objectifs de disponibilité, RTO/RPO, temps de réponse et SLA sont à définir, mesurer et publier seulement après essais de charge et restauration. Aucun chiffre n'est présumé.

## 9. Conditions de passage en production

NO-GO tant que l'un des points suivants manque:
- authentification et appartenance tenant/workspace vérifiées côté serveur sur toutes les routes;
- persistance et orchestration durables des missions, permissions et approbations;
- agents réellement connectés, isolés, budgétés et auditables;
- parcours J01–J26 testés au niveau requis, avec preuves de staging;
- LIVE, modération, droits et sécurité démontrés;
- paiements Sandbox E2E, ledger, remboursements/litiges et rapprochement validés;
- financement compensé, aucune avance personnelle, limites et stop-loss vérifiés;
- conformité par pays, protection des données et contrats validés par professionnels compétents;
- charge, résilience, backup/restore, alertes et rollback testés;
- approbations humaines explicites, revue indépendante et plan de retour arrière.

La validation de ce document ou la réussite de tests unitaires ne vaut ni validation réglementaire, ni audit de sécurité indépendant, ni autorisation de mise en production.
