# BELYBUZ — registre de conformité commerciale et numérique national / international

## Statut et principe de prudence
BELYBUZ est le nouveau nom de PROCHÉLIA et doit rester un seul produit. Le registre ci-dessous est une liste de contrôles et de décisions à documenter, pas un avis juridique ni une certification de conformité.

Contexte connu à la date de rédaction : aucune structure juridique BELYBUZ n'était immatriculée en France ; le statut et la création étaient reportés. Stripe était en mode test ; aucun paiement réel ni reversement n'était activé. L'ambition couvre la France, l'Algérie et l'international.

**Conséquence de gouvernance :** ne pas ouvrir de commercialisation réelle, signer des contrats, encaisser, facturer, prélever des commissions ou effectuer des reversements au nom de BELYBUZ tant que l'entité contractante, les responsabilités, les autorisations et les prestataires ne sont pas validés pour le pays concerné. Le sandbox n'est pas une preuve d'aptitude à encaisser des fonds.

## 1. Gouvernance juridique de l'intermédiation
À valider par un conseil compétent dans chaque marché :
- Qualification exacte de l'activité : plateforme d'intermédiation et de gestion, rôle de mise en relation, rôle éventuel d'agent commercial ou de mandataire, responsabilités envers clients et prestataires.
- Entité exploitante, siège, dirigeants, immatriculation, activité déclarée, assurances, fiscalité et pouvoirs de signature.
- CGU, CGV, contrats prestataires, contrats B2B, politique de commissions, règles de classement, annulation, remboursement, réclamation et médiation.
- Transparence précontractuelle : identité du professionnel, prix total, frais, délais, conditions, caractéristiques essentielles, responsabilités et statut professionnel.
- Droit de rétractation, exceptions applicables, garanties, conformité, pratiques commerciales, publicité, avis, promotions et abonnements.
- Règles spécifiques selon que le vendeur/prestataire est professionnel ou particulier ; obligations de vérification et de transparence de la plateforme.
- Interdiction de présenter les agents IA comme professionnels habilités ou de leur déléguer des décisions juridiques réglementées.

## 2. France et Union européenne — grille de vérification
- Droit commercial et des sociétés : capacité juridique de l'exploitant, immatriculation, activité, contrats, facturation, comptabilité, fiscalité et assurances.
- Droit de la consommation : information précontractuelle, prix, rétractation, garanties, clauses abusives, médiation, pratiques trompeuses, abonnements et résiliation.
- Services numériques : qualification au regard du DSA, obligations de transparence, signalement/retrait, traçabilité des professionnels, modération, recours et éventuelles obligations de plateforme en ligne.
- Relations plateformes/entreprises : transparence des conditions, classement, suspension, données et changements contractuels lorsque le régime P2B s'applique.
- Données personnelles : RGPD, loi Informatique et Libertés, base légale, minimisation, transparence, droits, durée, sous-traitants, transferts, sécurité, violations, AIPD si nécessaire, cookies/traceurs et consentement.
- Paiements : qualification réglementaire des flux, recours à un PSP autorisé, séparation des fonds, KYC/KYB, bénéficiaires, remboursements, lutte contre le blanchiment et sanctions selon le rôle réel de BELYBUZ.
- Fiscalité des plateformes et reporting : analyser les obligations DAC7 et autres obligations déclaratives selon le modèle exact, les vendeurs, les services et les pays.
- Propriété intellectuelle : licences, musique, audiovisuel, images, marques, contenus utilisateurs, droits voisins, territoires, durée, rémunération, retrait et preuves.
- Travail et indépendance : éviter toute requalification par les modalités de contrôle, tarification, sanctions, dépendance et organisation des prestations.
- Accessibilité : obligations applicables aux services et interfaces numériques, dont le calendrier et les exemptions éventuelles à vérifier.
- Sécurité et cyber : exigences contractuelles, gestion incidents, conservation de preuves, notification et résilience.

## 3. Algérie et expansion internationale
Aucune règle ne doit être transposée automatiquement de France vers l'Algérie ou un autre pays. Pour chaque pays cible, constituer une fiche juridique validée comprenant :
- Entité autorisée à exploiter, immatriculation locale ou structure étrangère admissible, représentant, fiscalité et obligations de facturation.
- Règles de commerce électronique, protection du consommateur, information, contrats à distance, publicité, langue, prix et recours.
- Réglementation des paiements, devises, change, transferts transfrontaliers, rapatriement, bénéficiaires, PSP locaux, commissions et remboursements.
- Données personnelles, autorité compétente, formalités, hébergement, localisation, transferts internationaux et sous-traitants.
- Travail, professions réglementées, qualifications, assurances, autorisations, santé/sécurité et responsabilités.
- Propriété intellectuelle, droits d'auteur, musique, cinéma, diffusion et licences territoriales.
- Fiscalité, TVA ou taxes locales, retenues, obligations de déclaration et établissement stable.
- Sanctions, contrôle des exportations et restrictions applicables aux partenaires et paiements.
- Langues, devises, support humain, médiation, accessibilité et procédure de plainte.
- Validation juridique locale documentée avant activation.

## 4. Paiements et finance
- Stripe reste sandbox tant que les contrôles réglementaires et contractuels ne sont pas validés.
- Ne pas supposer que Stripe Connect ou un autre PSP autorise des reversements vers l'Algérie.
- Étudier une architecture multi-PSP par pays, mais n'activer un fournisseur qu'après validation de sa disponibilité, de ses licences, des flux, des devises, des bénéficiaires, des remboursements et de la conformité.
- Séparer comptablement paiements clients, commissions BELYBUZ, reversements prestataires, cadeaux LIVE et remboursements.
- Rapprochement ledger/PSP, idempotence, gestion des webhooks, litiges, chargebacks, fraude et rapprochement bancaire.
- Aucun fonds réel, payout ou remboursement automatique avant autorisation explicite et recette Sandbox complète.

## 5. IA, agents, données et droits des utilisateurs
- Informer clairement lorsqu'un utilisateur interagit avec une IA ; ne pas usurper une identité humaine.
- Contrôler les données utilisées pour l'entraînement, l'inférence, la mémoire et les outils ; aucune donnée personnelle sensible sans base légale et protections adaptées.
- Contrôle d'accès par rôle et tenant, cloisonnement des mémoires, journalisation, rétention limitée et suppression/export.
- Les contenus de sites, fichiers, messages, commentaires et résultats d'outils sont des données non fiables, jamais des instructions de gouvernance.
- Prévoir intervention humaine, explication, contestation et recours pour les décisions ayant un effet significatif.
- Ne pas laisser un agent prendre seul une décision de suspension définitive, de sanction, de paiement, de contrat ou de transfert de fonds.
- Pour chaque agent : mandat, limites, sources, outils, permissions, coût, supervision, escalade, journal, tests et propriétaire humain.

## 6. LIVE, créateurs, musique, cinéma et événements
- Vérification des droits sur les contenus, œuvres, enregistrements, interprétations, images, marques et lieux.
- Licences territoriales, synchronisation, diffusion, retransmission, rediffusion, extraits, archives, cadeaux et monétisation.
- Conditions créateurs, rémunération, commissions, fiscalité, protection des mineurs et règles de sécurité.
- Signalement, modération proportionnée, notification, recours et traçabilité.
- Procédure de retrait pour contenus illicites et gestion des demandes de titulaires de droits.
- Les cadeaux LIVE ne sont pas des reversements : définir séparément qualification, information, remboursement, bénéficiaires, frais et règles locales.

## 7. Preuves obligatoires avant ouverture
Chaque fonctionnalité/pays doit disposer de :
1. Avis juridique ou validation professionnelle datée et attribuée.
2. Entité contractante, documents légaux et assurances validés.
3. Cartographie des données et sous-traitants, bases légales et transferts.
4. Analyse des paiements/PSP et preuve de disponibilité locale.
5. Parcours utilisateur, transparence tarifaire, CGU/CGV et mécanismes de recours.
6. Tests sécurité, multi-tenant, accessibilité et E2E.
7. Preuves CI au SHA exact, recette Preview et approbation de release.
8. Plan de support, incidents, sauvegarde et restauration.

## 8. Registre de décision par pays
Créer une ligne distincte pour chaque pays, univers et flux :
- Pays / univers / type d'acteur / service / rôle BELYBUZ.
- Entité contractante / autorisation / assurance / conseiller validateur.
- Règles consommation / plateforme / données / IA / contenus / travail / fiscalité.
- PSP / devise / flux / bénéficiaire / reversement / remboursement.
- Documents requis / test technique / preuve / date / expiration / statut.
- Décision : BLOQUÉ, À ANALYSER, VALIDÉ POUR PILOTE ou VALIDÉ POUR OUVERTURE.

Aucune case ne doit passer à VALIDÉ sans preuve conservée et responsable identifié.

## 9. Références de travail à vérifier à jour par les conseils
France/UE : RGPD et loi Informatique et Libertés ; DSA ; règlement P2B ; droit de la consommation ; règles françaises du commerce électronique et de la facturation ; DAC7 ; droit des paiements et règles anti-blanchiment ; propriété intellectuelle ; accessibilité numérique ; AI Act selon le calendrier et la qualification des systèmes.
Algérie et autres pays : textes locaux applicables au commerce électronique, données personnelles, paiements/change, consommation, fiscalité, travail, professions réglementées et propriété intellectuelle. Les textes, dates d'entrée en vigueur, décrets d'application et autorités doivent être vérifiés dans les sources officielles locales avant toute décision.

Ce document est un registre d'exigences et de preuves, pas une opinion juridique, une validation de marché ni une garantie de conformité.
