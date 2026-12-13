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


## 11. Filière LIVRES — auteurs, éditeurs, créateurs vidéo et LIVE (nouveau parcours stratégique)

Objectif: permettre à un auteur/éditeur de vendre et faire découvrir ses livres grâce aux vidéos publiées sur les comptes des créateurs/LIVE hosts, avec rémunération traçable et potentiellement supérieure aux offres concurrentes lorsque les résultats nets le démontrent. La rémunération ne repose pas sur une promesse de revenus ni sur les vues brutes seules.

### J23 — Auteur/éditeur : inscription et mise en catalogue
Auteur, agent ou éditeur crée un espace professionnel → vérification identité/entreprise et mandat → ajoute livre (ISBN si applicable, formats papier/ebook/audio, langues, prix, territoires, disponibilité, stock ou livraison numérique) → renseigne ayants droit, licences, métadonnées, couverture, description, extraits autorisés, durée et territoires → définit prix de gros/net, commission disponible, règles promotionnelles → soumet à vérification → publication dans le catalogue.
Critères: mandat et chaîne des droits vérifiés; droits distincts par format/territoire/langue; contrôle ISBN sans rendre l'ISBN obligatoire pour tous les ouvrages; preuve des droits sur couverture, extraits, illustrations, traduction et audio; conformité prix, taxes, TVA/livraison, droit de rétractation et règles de contenu; aucun livre mis en vente avant validation; versionnement des conditions et disponibilité réelle.

### J24 — Créateur/LIVE host : sélectionner et promouvoir un livre dans son compte
Créateur ouvre le catalogue livres → filtre par thème/langue/territoire/public → consulte fiche, commission nette estimée, conditions et droits promotionnels → demande accès à une campagne ou choisit une offre ouverte → accepte conditions → ajoute une fiche produit/lien/code/CTA dans son profil ou une vidéo → produit une vidéo originale, un LIVE ou une critique → associe le livre via balise produit → publie après contrôle des droits et mention publicitaire/affiliation → consulte les clics, commandes validées, retours, ventes nettes et rémunérations en attente.
Critères: le créateur n'est rémunéré que pour des actions attribuables et éligibles; les liens et codes sont signés, non falsifiables et révocables; la divulgation de la relation commerciale est visible; le créateur ne peut pas utiliser un extrait, une couverture, une musique ou une séquence protégée hors licence; les mentions « partenariat », « publicité » ou affiliation sont rendues selon les règles du pays; les avis doivent rester authentiques et ne peuvent être conditionnés à une note positive.

### J25 — Spectateur : découverte, achat et attribution à la vidéo
Spectateur regarde vidéo/profil/LIVE → ouvre la fiche livre associée → consulte formats, prix, livraison, disponibilité, auteur et conditions → achète dans BELYBUZ ou suit un lien partenaire identifié → paiement PSP confirmé → commande attribuée selon règle publiée → livraison → délai de retour/rétractation et litige éventuel → vente devient éligible au calcul de commission après déduction des annulations/retours/chargebacks et coûts applicables.
Critères: attribution first-party avec consentement lorsque requis; pas de fingerprinting caché; fenêtre d'attribution annoncée; règle de priorité entre code créateur, clic, dernier clic ou partage multi-touch versionnée; commandes test, auto-achats et trafic frauduleux exclus; statut de commande autoritatif côté serveur; remboursement annule ou ajuste la commission liée.

### J26 — Calcul et versement des rémunérations livres
Commande nette confirmée → calcul déterministe de la recette distribuable → ventilation selon contrat entre auteur/éditeur, créateur apporteur, droits/licences, coûts de vente/PSP, taxes et part plateforme → période de réserve retours → validation des fonds compensés → relevés détaillés → versement via PSP éligible → rapprochement et traitement des écarts.
Critères: aucune rémunération calculée sur le nombre brut de vues comme si celles-ci étaient des ventes; pas de double rémunération d'une même vente; calcul en unités mineures entières et devise; contrat et version du barème attachés à chaque commande; transparence du brut, remises, taxes, frais, retours, réserves, base commissionnable et net versé; aucun payout avant fonds disponibles et vérifications KYC/éligibilité; litige et correction auditables.

### Modèle de rémunération stratégique « Livre x Vidéo x Créateur »
BELYBUZ doit proposer plusieurs modèles combinables, choisis et acceptés par l'auteur/éditeur et le créateur avant publication:
1. **Commission de vente attribuée**: pourcentage ou montant fixe de la base nette définie au contrat, payé au créateur pour une vente éligible attribuée à sa vidéo/LIVE.
2. **Prime de campagne préfinancée**: budget plafonné versé pour livrables convenus (vidéo, LIVE, démonstration, entretien), financé à l'avance par l'éditeur ou par un budget promotionnel BELYBUZ explicitement approuvé; aucun engagement sans fonds disponibles.
3. **Bonus de performance plafonné**: palier supplémentaire selon ventes nettes, conversions qualifiées ou nouveaux lecteurs, jamais selon les seules vues; réserve et fenêtre de retours appliquées.
4. **Licence d'extrait / lecture / adaptation**: rémunération distincte si le créateur lit, affiche, narre, adapte ou utilise des passages, illustrations ou couvertures au-delà d'un usage autorisé; périmètre, durée, territoire, supports et droit de retrait définis.
5. **Co-création et affiliation récurrente**: pour séries, clubs de lecture, rencontres d'auteur, événements et ventes d'audiobooks, avec attribution et durée contractuelles.
6. **Répartition multi-créateurs**: si plusieurs vidéos/partages contribuent à une vente, répartition selon une règle de contribution annoncée, testée et non modifiable rétroactivement.

La base de commission doit être explicitée (ex. montant HT effectivement encaissé, après remises et remboursements, et selon traitement contractuel des taxes, frais et livraison). Ne jamais afficher une commission « jusqu'à X % » sans barème, conditions, exemples nets et plafond si applicable. Comparer les gains créateur aux plateformes concurrentes uniquement avec des données comparables, documentées et datées; viser une meilleure rémunération nette et un paiement plus transparent, sans affirmer être supérieur avant preuve.

### Anti-fraude, qualité et protection des auteurs/créateurs
- Détection des achats personnels, boucles de clics, bots, vues achetées, comptes liés, remboursements abusifs, auto-parrainage et trafic incité non divulgué.
- Les vues, likes et commentaires peuvent servir à analyser la qualité et découvrir des contenus, mais ne déclenchent pas seuls une dette de rémunération.
- Contrôles de similarité et de provenance médias; procédure de réclamation et contre-notification; blocage monétisation pendant litige de droits sérieux.
- Les recommandations ne doivent pas favoriser automatiquement les livres avec la plus forte commission; séparer pertinence éditoriale et taux commercial.
- Aucun paiement pour avis positif; interdiction de faux avis et de présentation trompeuse.
- Pour les mineurs, restrictions spécifiques sur publicité, profilage, achats et collecte de données; application du droit local.
- Les avances ou garanties de revenus sont interdites sauf budget préfinancé, plafonné, contractualisé et approuvé; aucune avance personnelle de la fondatrice.

### Éléments d'interface à intégrer dans le profil créateur
En plus des onglets vidéos et statistiques: vitrine « Mes livres recommandés », étagères thématiques, fiches livre attachées à chaque vidéo, bouton « Découvrir/acheter », indicateur partenariat/affiliation, page de transparence des revenus par campagne, historique des commandes attribuées et revenus confirmés/en attente. Côté auteur/éditeur: bibliothèque de campagnes, choix des créateurs, barèmes, licences, statistiques ventes/retours et relevés de paiements.

### Tests de démonstration obligatoires pour J23–J26
- Parcours heureux complet auteur → catalogue → sélection créateur → vidéo balisée → achat réel en Sandbox → webhook → attribution → commission → remboursement partiel/total → ajustement du ledger → relevé → payout Sandbox → rapprochement.
- Deux créateurs touchent le même acheteur: vérifier règle de priorité/partage et absence de double commission.
- Vente sans clic traçable, achat après expiration fenêtre, code partagé, auto-achat et commande annulée: résultat conforme aux règles publiées.
- Droits expirés/territoire interdit/extrait non autorisé: publication ou monétisation bloquée.
- Panne PSP/webhook dupliqué, retard livraison, retour, chargeback et indisponibilité D1: pas de double paiement; reprise idempotente et audit complet.
- Vérifier affichage de la rémunération estimée versus confirmée, sans présenter une estimation comme un solde payable.

## 12. Référence visuelle de profil créateur
La capture fournie illustre un profil social avec identité, compteurs de communauté, actions suivre/message, onglets de contenu et grille vidéo avec vues par publication. BELYBUZ peut reprendre les fonctions générales de navigation de profil, mais doit les dépasser par une vitrine commerciale intégrée: livres et autres produits liés à chaque vidéo, campagnes, rendez-vous LIVE, communauté, statistiques de conversion et tableau de rémunération net. Ne pas copier l'identité graphique ou les contenus d'un tiers. Les images de films, célébrités, musiques, couvertures et extraits visibles dans des vidéos ne sont monétisables que si les droits nécessaires sont détenus ou licenciés; le simple fait qu'un contenu soit visible sur une autre plateforme ne donne aucun droit de le réutiliser.

## 13. Mise à jour de la matrice de recette
Ajouter J23–J26 à la matrice J01–J22. Ils restent NOT_STARTED jusqu'à preuve sur commit exact. Aucun parcours Livres ne doit être déclaré VERIFIED par la seule présence d'une maquette, d'une fiche produit ou d'un lien affilié simulé.
