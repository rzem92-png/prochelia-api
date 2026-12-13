# BELYBUZ — Parcours de bout en bout et critères d'acceptation

Status: contrat produit et plan de recette. Ce document ne constitue pas une preuve d'implémentation ni d'acceptation production.
Date: 2026-12-13.

## 1. Règle de livraison
Aucun parcours n'est considéré complet parce qu'un écran ou un bouton existe. Un parcours est accepté seulement si son interface, son API authentifiée, ses contrôles d'autorisation, ses écritures persistées, ses notifications, ses erreurs, ses journaux d'audit, son accessibilité et ses tests automatisés fonctionnent ensemble en Preview puis en staging. Les simulations locales sont explicitement marquées DEMO et ne doivent jamais ressembler à une transaction réelle.

Chaque parcours doit prouver: succès nominal; données invalides; utilisateur non authentifié; utilisateur authentifié sans droit; isolation inter-tenant; double clic/rejeu/idempotence; timeout et indisponibilité dépendance; reprise après interruption; annulation/retour arrière lorsque possible; journalisation sans secret ni données personnelles excessives.

## 2. Parcours transversaux d'identité et de confiance

### J01 — Inscription, connexion et récupération
Découverte → choix langue/pays → inscription → vérification email/téléphone selon risque → consentements distincts → création de session → onboarding → tableau de bord. Connexion avec mot de passe/passkey si disponible, renouvellement/expiration de session, déconnexion de tous appareils, récupération de compte avec preuve renforcée, notification des changements sensibles.
Critères: session HttpOnly/Secure/SameSite; rotation et révocation; limitation des tentatives; anti-énumération; CSRF/origine contrôlée; récupération qui ne révèle pas l'existence d'un compte; journal d'événements; aucune authentification basée sur la seule voix.

### J02 — Profil, rôles, entreprise et espaces
Créer profil → créer/rejoindre organisation → vérifier invitation → accepter/refuser/expiration → sélectionner espace actif → gérer rôles et permissions → quitter/révoquer accès. Une identité peut avoir plusieurs espaces sans mélange de données.
Critères: membership tenant vérifié côté serveur à chaque route; aucun tenant_id fourni par le client n'est cru sans contrôle d'appartenance; tests négatifs cross-tenant sur lecture/écriture/export/fichiers/notifications; RBAC + permissions de ressource; changement d'espace invalide les caches et contextes précédents.

### J03 — Confidentialité, consentements et droits
Centre de confidentialité → consentement granulaire (caméra, micro, traduction audio, IA, analytics, marketing) → retrait → export → rectification → suppression/anonymisation lorsque légalement possible → conservation légale documentée.
Critères: finalités et durées versionnées; preuve de consentement; minimisation; suppression propagée aux systèmes et sous-traitants selon politique; conservation des pièces comptables/litiges légalement requises; aucune promesse de suppression incompatible avec obligations.

## 3. Parcours créateur et publication

### J04 — Onboarding créateur adaptatif
Choix du profil (jeu, événement, film, musique, entreprise, formation, maker, projet libre) → objectifs → compétences/outils → vérification identité/âge/entreprise selon activité → droits → choix des modules → espace adapté → checklist de lancement.
Critères: modules accessibles selon permissions/pays/âge; explication des exigences; onboarding reprenable; aucun revenu garanti; données persistées côté serveur.

### J05 — Création et gestion de contenu
Créer brouillon → importer médias → traitement/transcodage/modération pré-publication → titre/description/tags/langues/accessibilité → contrôle des droits et licences → prévisualisation → programmer ou publier → modifier/retirer → versionner.
Critères: antivirus/validation type/limite fichiers; URL signées; droits d'accès; traitement asynchrone avec statut; quotas et coûts; suppression contrôlée; licence/consentement des personnes représentées; sous-titres et traduction audio seulement avec consentement et signalement clair.

### J06 — Catalogue, découverte et recherche
Explorer catégories → recherche → filtres langue/pays/format/accessibilité → fiche créateur/contenu → suivre/enregistrer/signaler → recommandations configurables.
Critères: classement transparent et testable; protections anti-spam/fraude; contrôles mineurs; pas de dark patterns; préférences et blocages respectés; pagination/latence mesurées; mécanismes d'appel sur décisions de visibilité.

### J07 — Événement, billetterie et précommande
Créer événement → définir capacité, horaires, fuseau, conditions, droits, prix et taxes → vérification disponibilité → publier → achat → confirmation/QR signé → contrôle entrée → annulation/report → remboursement selon règles applicables → rapprochement.
Critères: capacité atomique/anti-survente; disponibilité et fonds vérifiés avant engagement; frais et conditions affichés; QR non prédictible et anti-rejeu; annulation et remboursement testés; événements gratuits distincts des ventes; droits musicaux/lieux/participants documentés.

## 4. Parcours LIVE et communauté

### J08 — Préparation et lancement LIVE
Créer session → choisir visibilité/public/capacité → vérifier droits et équipement → planifier segments/scènes → inviter équipe → test audio/vidéo/réseau → avertissements et règles → démarrer → diffuser → terminer → archiver selon consentements.
Critères: flux média réel distinct du chat/signaling; autorisations caméra/micro; statut serveur faisant foi; reprise réseau; région/qualité adaptatives; capacité testée; mode dégradé; consentement des invités; enregistrement désactivé par défaut si non autorisé.

### J09 — Inviter et gérer des invités
Choisir personne → invitation authentifiée et notification → acceptation/refus/expiration → salle d'attente → approbation hôte → permissions scène limitées → entrée/sortie → révocation immédiate.
Critères: anti-spam; aucun bouton simulé en production; permission hôte/éditeur; liens d'invitation à durée limitée et révocables; invité peut quitter/signaler; journal d'audit.

### J10 — Chat, interactions et modération ÉLÉNA
Recevoir message → filtrage contextuel → afficher/masquer/quarantainer → hôte peut demander mute/blocage sur son propre espace → motif et durée → historique/annulation → signalement → escalade Trust humaine et appel.
Critères: commandes réservées à l'hôte authentifié; paroles des invités/du public/replay jamais prises pour commandes; voix non suffisante comme authentification; distinction critique/citation/banter/harcèlement; aucune sanction globale automatique; voies d'appel; modération en panne = règles sûres et contrôle humain.

### J11 — Communauté et messagerie
Suivre → commenter → mentionner → envoyer message selon paramètres → bloquer/muter → signaler → gérer notifications et préférences.
Critères: consentement et contrôle anti-harcèlement; blocage effectif sur tous les canaux définis; rate limits; signalements traçables; conservation proportionnée; filtrage des liens et pièces jointes.

## 5. Parcours commerce et finance

### J12 — Offre, commande et paiement
Créateur configure offre → contrôle droits/éligibilité → prix, devise, taxes, frais et remboursement affichés → panier/checkout PSP hébergé ou tokenisé → authentification forte selon réglementation → webhook PSP signé et idempotent → commande confirmée seulement après statut autoritatif → livraison.
Critères: jamais de statut payé sur simple retour navigateur; webhooks signés, rejouables et idempotents; montant/devise côté serveur; rapprochement; séparation fonds collectés, fonds restreints, réserves, sommes dues et trésorerie disponible; mode Sandbox E2E complet avant production; PSP et pays autorisés.

### J13 — Solde créateur et versement
Calcul du montant net → taxes/frais/remboursements/chargebacks/réserves → vérification KYC/éligibilité et coordonnées via PSP → disponibilité des fonds compensés → approbation selon seuils → demande de payout → statut PSP → rapprochement et relevé.
Critères: ledger immuable à écritures équilibrées; monnaie en unités mineures entières; aucune avance personnelle fondatrice; aucun payout de fonds non compensés; changement de compte bancaire renforcé et revu; aucun transfert déclenché par agent IA; rapprochement quotidien et traitement des écarts.

### J14 — Abonnement, adhésion et catalogue
Choisir plan → conditions renouvellement et annulation → paiement → accès → changement de plan → prorata si prévu → résiliation → fin d'accès → facturation/avoir.
Critères: prix/renouvellement/essai explicites; résiliation simple; webhooks idempotents; droits d'accès cohérents après échec de paiement; règles de remboursement publiées.

### J15 — Litige, remboursement et chargeback
Réclamation → catégorisation → collecte pièces → suspension ciblée si risque → enquête → décision humaine selon seuil → remboursement PSP ou contestation → notification → appel → clôture et rapprochement.
Critères: dossier horodaté; preuve minimisée; délais; aucune décision irréversible par agent; double validation pour remboursements sensibles; ledger et PSP réconciliés.

### J16 — Sponsoring et campagnes
Marque vérifiée → brief et droits → offre/contreparties → devis et limites → financement sponsor confirmé → validation créateur → publication → preuve de livraison → facture/rapport → clôture.
Critères: aucune campagne promise sans fonds disponibles et obligations budgétées; mentions publicitaires; conflits d'intérêts; protection mineurs; critères transparents; aucun fonds d'investisseurs ou promesse de rendement.

## 6. Agents IA et opérations

### J17 — Mission ÉLÉNA
Créateur formule demande dans contexte authentifié → ÉLÉNA identifie l'espace, les permissions et les outils → clarifie si nécessaire → propose plan et impacts → exécute uniquement actions autorisées → vérifie état réel → rapporte preuves → annule/révise si possible.
Critères: catalogue d'outils source de vérité; hôte/acteur autorisé seulement; injection prompt et contenu non fiable isolés; confirmations graduées; coût/token/time budgets; journal d'actions; aucun accès inventé; fallback sans IA.

### J18 — Arbitrage NEXUS SUPRA
Demande financière/stratégique → données sourcées et datées → hypothèses et scénarios → calcul déterministe → analyse risques/liquidité/marge → GO / CONDITIONAL GO / NO-GO → validation humaine pour décision réservée → suivi des résultats et rapprochement.
Critères: ne déplace pas l'argent, ne modifie pas les payouts, n'émet pas de remboursement, ne signe pas; refuse financement non vérifié, avance personnelle fondatrice et engagements non couverts; modèle ne remplace pas le ledger.

### J19 — Incidents, crise et continuité
Détection → classification gravité → limitation périmètre → arrêt d'urgence → communication → restauration/reprise → post-mortem → actions correctives.
Critères: astreinte et propriétaires nommés; runbooks; sauvegarde chiffrée et restauration prouvée; objectifs RPO/RTO mesurés; rotation secrets; mode lecture seule/maintenance; preuves d'exercices de reprise.

### J20 — Support, Trust et appels
Aide contextuelle → ticket → identité et consentement → triage → SLA → enquête → décision → notification → appel → clôture.
Critères: accès support minimal et audité; aucune exposition cross-tenant; procédure d'urgence; délais et voies de recours publiés; suppression des données non nécessaires.

### J21 — Administration et gouvernance
Tableau de bord → comptes/espaces/roles → modération et signalements → paiements/rapprochement → paramètres et feature flags → incidents → exports d'audit.
Critères: MFA/passkeys pour rôles sensibles; séparation des tâches; journal inviolable/append-only; actions critiques double contrôle; accès temporaire; aucune interface admin exposée publiquement.

## 7. Parcours internationaux et conformité
### J22 — Déploiement d'un pays et d'une devise
Pays activé après analyse juridique/fiscale/PSP → devise et affichage prix → langues → droits de contenu → âge/consentement → taxes/factures → remboursements → sanctions/embargos et restrictions → support local.
Critères: pays désactivé tant que PSP, fiscalité, protection consommateurs, confidentialité, droits et support ne sont pas validés. Pas d'avis juridique automatisé présenté comme décision professionnelle.

## 8. Architecture et non-fonctionnel obligatoires
- API: authentification, tenant/workspace, RBAC/ABAC, validation de schéma, limites de corps, idempotency keys, versionnement, quotas.
- Données: D1 pour enregistrements transactionnels adaptés; ledger financier distinct, immuable et équilibré; R2 privé pour médias/artefacts; chiffrement et rétention.
- Temps réel: signalisation/chat/présence séparés du transport vidéo; fournisseur média adapté (ex. Cloudflare Stream pour VOD/ingest, SFU/TURN pour interaction temps réel) après preuve de coût, qualité et résidence.
- Agents: Durable Objects/Agents SDK pour identité et état durable; Workflows pour missions longues et approbations; Queues pour tampon asynchrone; aucune activation sans bindings, auth et tests réels.
- Résilience: timeouts, retries bornés, backoff, dead-letter, circuit breaker, idempotence, dégradation contrôlée.
- Sécurité: threat modeling, SAST/DAST, dépendances/SBOM, secrets, WAF, anti-bot, rate limits, tests cross-tenant, audit et réponse incident.
- Accessibilité: navigation clavier, lecteur écran, contrastes, sous-titres, réduction mouvement, mobile et faible bande passante.
- Observabilité: logs structurés sans secrets/PII excessive, traces, métriques SLO, coûts par parcours, alertes et tableaux de bord.
- Capacité: tests charge, soak, spike, failover, récupération, quotas et coûts par utilisateur/heure; aucun chiffre de capacité promis sans preuve.
- Produit: analytics consentis, anti-fraude, sécurité mineurs, transparence recommandations, export et suppression.
- International: i18n/l10n, formats date/heure/devise, fuseaux, taxes, langues RTL, droits et règles pays.

## 9. Conditions de mise en production — toutes obligatoires
P0: tenant/auth/permissions; vulnérabilités critiques nulles; migrations testées sur copie et restauration démontrée; paiements Sandbox E2E + ledger + webhooks + refunds + chargebacks + reconciliation; fonds et obligations préfinancés; parcours LIVE réels et contrôles Trust; consentement et droits; monitoring/alerting/runbooks; tests charge et reprise; conformité et contrats; validation humaine écrite.
Rollout: Preview → staging réaliste → pilote fermé et limité → canary avec kill switch → montée progressive après métriques stables. Rollback documenté à chaque étape.
Interdictions jusqu'à approbation explicite: merge des PR draft, production deploy, activation paiements réels, migrations distantes, changement secrets, opérations destructives, payouts/remboursements réels.

## 10. Matrice de preuve exigée pour chaque parcours
Chaque J01–J22 doit posséder: owner; lien écran; endpoints; schéma/migrations; permission; tests unitaires; tests API; tests navigateur; tests sécurité; tests accessibilité; tests résilience; preuve Preview/staging; métriques; statut (NOT_STARTED / IN_PROGRESS / BLOCKED / VERIFIED); date et commit.
Un statut VERIFIED requiert des preuves attachées au commit exact. Documentation, mock, test structurel ou simulation locale ne suffisent pas.


## 11. Monétisation des VIDÉOS publiées sur les comptes des créateurs LIVE — parcours stratégique

**Correction de vocabulaire validée : il s'agit bien des LIVES / créateurs LIVE et des vidéos publiées sur leur compte, et non d'une filière de livres.** Les sections J23–J26 ci-dessous remplacent intégralement l'ancienne interprétation « livres ». La capture fournie sert de référence fonctionnelle pour un profil créateur avec grille vidéo, compteurs de vues, abonnés et interactions. BELYBUZ doit enrichir cette expérience sans copier l'identité visuelle ni les contenus d'une autre plateforme.

Objectif produit : rémunérer les créateurs pour la valeur réelle et durable de leurs vidéos publiées sur leur compte LIVE, y compris les extraits de LIVE, replays, formats courts, tutoriels, performances, créations et contenus originaux. Ne pas limiter les revenus aux cadeaux reçus pendant une diffusion en direct ni obliger les créateurs à rester connectés des heures. La vidéo continue de créer de la valeur après le LIVE.

### J23 — Créateur LIVE : activer la monétisation vidéo
Créateur crée/valide son compte → complète profil et pays → accepte les conditions de monétisation et de droits → vérifie identité/âge/coordonnées fiscales ou professionnelles selon pays et activité → connecte le compte de versement via PSP → choisit les catégories de contenu et les formats éligibles → consulte les règles, seuils et exemples de calcul → active la monétisation → publie une vidéo ou transforme un LIVE en replay/extraits → associe la vidéo à une catégorie et à des droits → suit son statut (en examen, éligible, limité, refusé, monétisé).
Critères: conditions compréhensibles avant activation; aucune monétisation automatique d'un contenu litigieux; contrôles droits d'auteur, musique, image et consentement; règles par pays et âge; statut et motif consultables; appel possible; aucune promesse de revenu garanti.

### J24 — Vidéo publiée : calcul de la valeur monétisable
Vidéo éligible → collecte de métriques fiables → détection vues invalides/bots/rejeu → mesure de la consommation qualifiée et de la valeur commerciale réellement financée → attribution des recettes publicitaires/sponsoring/abonnements/achats liés → calcul de la part créateur selon barème versionné → estimation visible → période de validation contre fraude, annulations et litiges → montant confirmé.
Critères: distinguer vues brutes, vues qualifiées, durée regardée, complétion, engagement authentique, conversions et recettes effectivement encaissées; pas de paiement fondé sur likes seuls; pas de tarif universel par vue annoncé avant financement et données de marché; calcul reproductible, explicable et auditable; les métriques peuvent être corrigées avec historique en cas de fraude détectée.

### J25 — Plusieurs sources de revenus attachées à une vidéo ou à un compte LIVE
Une vidéo peut activer, si le créateur le souhaite et si les droits/territoires le permettent :
1. **Partage de recettes publicitaires** : part contractuelle des recettes publicitaires réellement encaissées et attribuables à la vidéo, après déductions clairement annoncées.
2. **Pool de rémunération vidéo financé** : enveloppe de campagne plafonnée, alimentée par des budgets BELYBUZ approuvés et préfinancés ou par des partenaires; répartition selon une formule publiée mêlant consommation qualifiée, qualité/intégrité, audience utile et contribution à la plateforme.
3. **Sponsoring vidéo/LIVE** : brief, livrables, durée, mentions commerciales et budget sponsor confirmé avant engagement.
4. **Conversions et commerce** : commission sur commandes réellement payées et non annulées provenant des produits/services associés à la vidéo.
5. **Abonnements et accès premium** : part des revenus d'adhésion attribuée selon consommation réelle et règles de répartition explicites.
6. **Replay, extraits et catalogue** : vente ou accès payant à des replays, séries, packs ou contenus premium, avec répartition selon droits et contribution.
7. **Licences et réutilisation** : rémunération distincte si une marque ou un tiers obtient le droit de réutiliser une vidéo, un extrait, une performance ou une création.
8. **Bonus de performance** : paliers plafonnés sur résultats qualifiés et financés (rétention réelle, conversions, ventes nettes, satisfaction vérifiée), jamais sur des vues artificielles.
9. **Programme de fidélité créateur** : avantages non financiers ou primes financées, attribués selon règles publiques, sans mécanisme assimilable à une loterie ou à un investissement.
Les sources peuvent se cumuler uniquement si les contrats, budgets, droits et règles d'attribution évitent les doubles paiements.

### J26 — Relevé, confirmation et versement des revenus vidéo
Métriques et recettes clôturées → contrôle anti-fraude → calcul selon version de barème applicable à la période → relevé par vidéo et par source → déductions (taxes, frais, remboursements, réserves et chargebacks selon contrat) → montant confirmé → disponibilité des fonds compensés → demande/planification de payout → PSP → rapprochement comptable → contestation/rectification.
Critères: séparer estimation, montant en attente, montant confirmé et montant payable; aucune somme payable sur recette non encaissée ou budget non financé; ledger immuable et équilibré; devise et unités mineures entières; versement via PSP autorisé; relevé exportable; correction traçable; aucune avance personnelle de la fondatrice.

### Stratégie de différenciation : « une vidéo, plusieurs revenus, même après le LIVE »
- Le créateur peut gagner sur la vidéo elle-même, son replay, ses extraits, ses ventes liées, ses abonnements, ses sponsors et ses licences, sans dépendre uniquement des cadeaux en direct.
- Une vidéo de niche à audience plus petite mais fidèle peut être valorisée via la consommation qualifiée, la rétention, les ventes nettes, les abonnements et la satisfaction; les vues brutes ne doivent pas être le seul critère.
- Le créateur dispose d'un tableau de bord par vidéo : vues brutes/qualifiées, durée regardée, taux de complétion, audience récurrente, conversions, recettes par source, frais/déductions, montant net estimé, confirmé et payable.
- Le créateur choisit les sources activées, les partenariats acceptés et les droits concédés; aucune exclusivité cachée ni réutilisation sans licence.
- BELYBUZ vise une rémunération nette compétitive et transparente, potentiellement supérieure aux alternatives lorsque les chiffres comparables le prouvent. Aucune affirmation « meilleure plateforme » ou « meilleur taux » ne sera publiée sans benchmarks indépendants, datés et comparables.
- Le slogan « Travailler plus pour gagner plus » signifie valoriser davantage les compétences, la qualité, les créations et les résultats; il ne doit jamais pousser à diffuser sans limite ni à sacrifier le sommeil/la santé.

### Formule de rémunération — principes obligatoires
Pour chaque source, la base distribuable est définie contractuellement et calculée séparément. Exemple de principe (pas un tarif fixé) :
- recettes publicitaires nettes effectivement encaissées et attribuables;
- recettes sponsor réellement reçues, moins coûts expressément convenus;
- ventes nettes payées moins annulations/retours/chargebacks, avec frais et taxes traités selon contrat;
- pool vidéo = budget plafonné et préfinancé, réparti selon formule publiée, éligibilité et garde-fous anti-fraude.
Le pourcentage créateur, la période, le seuil, les réserves, les frais, les taxes, la fenêtre d'attribution et les cas d'exclusion sont visibles avant activation et versionnés. Aucun changement rétroactif. Les fonds réservés à une campagne ne financent pas une autre obligation.

### Anti-fraude, droits et équité
- Détection vues achetées, bots, boucles, farms d'engagement, clics invalides, faux comptes, auto-visionnage abusif, collusion et achats remboursés.
- Ne pas pénaliser mécaniquement une vidéo éducative, culturelle, accessible ou de niche parce que sa durée/son engagement diffère d'un divertissement court.
- Ne pas favoriser automatiquement le contenu le plus controversé ou le plus rémunérateur; expliquer les critères de distribution.
- Vérification des droits musique, images, films, extraits, marques, voix, personnes représentées et contenus tiers; l'upload ou la présence sur une autre plateforme ne confère aucun droit.
- Signalement, contre-notification, appel et réexamen humain pour restrictions de monétisation; pas de sanction globale automatisée.
- Protection renforcée des mineurs et restrictions publicitaires/transactionnelles selon les pays.
- Aucun paiement pour avis positif, faux engagement, contenu trompeur ou publicité non divulguée.
- Pas de programme d'investissement, de rendement garanti, de crédit ou d'avance non financée.

### Écrans à livrer
**Profil public LIVE** : identité, bio, abonnés, suivre/message, onglets vidéos/LIVE/replays/séries, grille vidéo, vues et interactions, vitrine de contenus premium/produits si activée.
**Studio créateur** : bibliothèque vidéo, calendrier, droits et licences, statut de monétisation, sources de revenus activées, campagnes, partenariats, paramètres d'audience.
**Analytics par vidéo** : vues brutes et qualifiées, durée, complétion, rétention, audience, conversion, revenus par source, déductions et historique de correction.
**Wallet créateur** : estimé/en attente/confirmé/payable, relevés, historique, seuils, statut PSP, réserves, litiges et exports.
**Espace partenaire/annonceur** : campagne, ciblage autorisé, budget préfinancé, livrables, preuve de diffusion, résultats agrégés et facture.
**Console Trust/Admin** : fraude, droits, réclamations, décisions, appels, rapprochements et audit à accès restreint.

### Tests de démonstration obligatoires pour J23–J26
- Créateur s'inscrit, active la monétisation, valide les droits, publie une vidéo, vérifie les métriques et consulte l'estimation.
- Recette publicitaire Sandbox ou campagne sponsor test financée → attribution vidéo → calcul de part → confirmation → relevé → payout Sandbox → rapprochement.
- LIVE terminé → replay et extraits publiés → revenus séparés par source, sans double comptage.
- Vente issue d'une vidéo → commande payée → commission → remboursement total/partiel → correction du montant et du ledger.
- Vues artificielles/bots/auto-visionnage → exclusion motivée, procédure d'appel et journal d'audit.
- Droits expirés, musique non licenciée, territoire interdit ou retrait de consentement → monétisation suspendue selon politique et contestation possible.
- Deux vidéos/créateurs contribuent à une conversion → attribution selon règle publiée, aucune double rémunération non financée.
- Webhook PSP dupliqué, retard, chargeback, panne provider/D1 → aucune double écriture ni payout; reprise idempotente.
- Affichage distinct du revenu estimé, en attente, confirmé et payable.
- Test de cohérence des montants en devise, taxes, frais, réserves et clôture comptable.

## 12. Référence visuelle de profil créateur
La capture fournie illustre un profil social avec identité, compteurs de communauté, actions suivre/message, onglets de contenu et grille vidéo avec vues par publication. BELYBUZ doit enrichir cette expérience avec des replays et séries, la monétisation de chaque vidéo, des sources de revenus détaillées, des partenariats, des contenus premium et un tableau de rémunération nette. Ne pas copier l'identité graphique ou les contenus d'un tiers. Les images de films, célébrités, musiques et extraits visibles dans des vidéos ne sont monétisables que si les droits nécessaires sont détenus ou licenciés.

## 13. Mise à jour de la matrice de recette
Ajouter J23–J26 à la matrice J01–J22. Ils restent NOT_STARTED jusqu'à preuve sur commit exact. Aucun parcours de monétisation LIVE ne doit être déclaré VERIFIED par la seule présence d'une maquette, d'un compteur de vues ou d'un revenu simulé.


## 14. ÉLÉNA — disponibilité opérationnelle 7j/7, 24h/24

### Ce que signifie H24/7 en pratique
- Entrée des demandes disponible en continu, avec accusé de réception et identifiant de mission.
- Missions persistées côté serveur, indépendantes de la durée de vie d'une requête HTTP ou d'une instance Worker.
- Orchestration durable, délais, reprises bornées, backoff, idempotence, file d'échec et reprise après interruption.
- État et historique consultables par le créateur; notifications selon ses préférences.
- Surveillance technique, alertes et escalade humaine selon gravité et plages de support réellement couvertes.
- Si modèle IA, fournisseur média, réseau ou stockage indisponible: réponse honnête, mode dégradé, mise en attente ou transfert humain; aucune fausse confirmation d'exécution.
- Objectifs de disponibilité, délais de réponse et SLA publiés seulement après mesures réelles; « H24 » ne signifie pas présence humaine 24h/24 ni disponibilité absolue garantie.

### Architecture d'exécution à livrer
1. Authentifier l'acteur et construire le contexte tenant/workspace à partir des appartenances vérifiées côté serveur.
2. Enregistrer mission, acteur, espace, permissions, contexte minimal, idempotency key, version de politique et budget.
3. Placer les tâches asynchrones dans un moteur durable; utiliser Durable Objects/Agents SDK pour identité/état de l'agent et Workflows pour missions longues et approbations; Queues pour absorber les événements si nécessaire.
4. Appeler les modèles via une passerelle avec secrets serveur, budget par mission/tenant, timeouts, filtrage et journalisation minimisée.
5. N'autoriser que les outils présents dans un catalogue serveur, selon rôle, tenant, consentement et grant; aucun outil ajouté par prompt.
6. Suspendre les actions sensibles jusqu'à confirmation humaine explicite; confirmation liée au détail exact de l'action, à l'expiration et à l'acteur.
7. Vérifier l'état réel du système après chaque action; enregistrer preuve, résultat, coût, latence, version de modèle/politique et éventuel rollback.
8. Mesurer disponibilité, erreurs, backlog, temps de reprise, coûts IA/média et taux de missions réussies; déclencher coupe-circuit si seuils dépassés.

### Limites actuelles à ne pas masquer
Le module src/belybuz/agent-company.js est un noyau de gouvernance déterministe et ne se connecte pas à un modèle. Le calculateur src/belybuz/video-monetization.js calcule des montants à partir de recettes nettes déjà encaissées et d'un contrat versionné; il ne collecte pas de recettes, ne vérifie pas les webhooks PSP, n'écrit pas dans le ledger et ne déclenche aucun versement. Les tests unitaires associés ne prouvent pas le parcours complet. Aucun runtime H24 durable ni SLA n'est considéré comme opérationnel tant que les bindings, les routes authentifiées, les modèles, les outils, les tests de reprise et la supervision n'ont pas été acceptés en environnement isolé.

### Preuves H24 exigées
- Test de mission acceptée pendant une interruption Worker puis reprise sans doublon.
- Redémarrage/éviction Durable Object et reprise d'état.
- Workflow bloqué sur approbation puis reprise après confirmation valide; refus/expiration testés.
- Modèle indisponible, dépassement de budget, provider lent, queue saturée: mode dégradé et alertes vérifiés.
- Test cross-tenant négatif pour chaque outil et chaque lecture de contexte.
- Kill switch qui empêche tout nouvel appel outil et toute nouvelle action.
- Tableau de bord d'uptime, backlog, taux d'échec, latence, coûts et alertes.
- Simulation d'incident et restauration avec RPO/RTO mesurés.

## 15. État de preuve des nouveaux éléments de code
- src/belybuz/video-monetization.js: calculateur pur et déterministe de parts créateur sur recettes nettes déjà collectées, en unités monétaires mineures entières, par source et contrat versionné; les montants restent non payables tant que ledger, rapprochement et disponibilité des fonds ne sont pas prouvés.
- tests/belybuz-video-monetization.test.mjs: tests unitaires pour répartition, réserve, source non éligible, doublons, dépassement d'allocation, devise, montants et taux invalides.
- Ces fichiers sont une première brique testable, pas un service commercial branché. Les tests doivent être exécutés par CI sur le commit exact puis complétés par tests API, PSP Sandbox, ledger, navigateur et reprise.


## 16. Première brique de cycle de vie des missions ÉLÉNA — code ajouté
Les modules `src/belybuz/mission-lifecycle.js` et `tests/belybuz-mission-lifecycle.test.mjs` ajoutent une politique pure de cycle de vie : vérification du contexte utilisateur/espace, transitions autorisées, approbation explicite avant attente, résultat vérifié avant succès, reprise après échec uniquement avec autorisation et grants d'action limités par tenant/utilisateur/mission/action/expiration. Les actions réservées restent interdites aux agents.

Cette brique n'est pas le runtime H24 persistant : elle n'écrit pas en D1/DO, n'ordonnance pas les missions, ne fait aucun appel modèle ou outil et n'expose aucune route. L'adaptateur durable devra effectuer les vérifications atomiquement et fournir le contexte authentifié depuis le serveur.

Le workflow `.github/workflows/belybuz-unit-tests.yml` inclut désormais les tests agent, rémunération vidéo et cycle de vie des missions. Le résultat CI doit être vérifié sur le commit exact avant d'accepter cette brique.
