# BELYBUZ — Décision d’architecture : écosystème social + marketplace d’intermédiation

- **Statut :** décision produit à appliquer ; intégration technique soumise aux contrôles et revues habituels.
- **Date :** 22 décembre 2026
- **Périmètre :** BELYBUZ (anciennement Prochelia), API et frontend des dépôts dédiés.
- **Décision complète :** BELYBUZ n'est pas une simple marketplace. C'est un écosystème numérique unifié qui combine **BELYBUZ SERVICES** (mise en relation clients / prestataires indépendants) et **BELYBUZ LIVE** (réseau social adulte, créateurs, communautés, contenus, événements et collaborations). Les deux univers partagent identité, profils, gouvernance, confiance et objets métier canoniques ; ils ne doivent pas devenir deux applications ni deux systèmes de comptes, catalogues, missions ou paiements séparés.

## Vision produit et différenciation

BELYBUZ vise à dépasser les plateformes existantes par l'utilité concrète et la continuité entre découverte sociale, démonstration de compétences, opportunité et résultat — sans copier leurs mécaniques ni promettre une supériorité non démontrée.

- **LIVE-TO-BUSINESS / LIVE-TO-ACTION :** une diffusion peut, avec consentement, déclencher une demande qualifiée, un devis, une réservation, un événement ou une collaboration.
- **SKILL PROOF / SKILL GRAPH :** relier les démonstrations, portfolios, expériences et validations à des compétences dont le niveau de preuve est explicite. Une vidéo ou un avis ne remplace jamais un diplôme, une habilitation, une qualification ou une assurance obligatoire.
- **LIVE COLLAB :** permettre aux créateurs et professionnels de collaborer autour d'un projet, d'un événement ou d'une prestation, avec rôles, consentements et partage contrôlé.
- **SMART CONTENT / BUSINESS STUDIO :** outils de création et de gestion pour développer une activité, préparer des contenus, suivre les demandes et mesurer les résultats sans multiplier les outils ou les données.
- **GIFT & IMPACT :** cadeaux virtuels non monétaires d'abord ; soutiens monétaires, pourboires et contributions à des projets restent des flux distincts et désactivés jusqu'aux validations juridiques, PSP et techniques.
- **IMPACT LOOP :** parcours différenciant : Découvrir → Démontrer → Relier → Qualifier → S'engager → Réaliser → Prouver → Reconnaître → Progresser. Les preuves restent proportionnées, privées par défaut et contrôlées par les personnes concernées.
- **COMMUNITY & EVENTS :** communautés, événements, échanges et collaborations reliés aux profils et aux opportunités, avec modération, règles de visibilité et recours.
- **PRO AUTONOMIE / ONE-REQUEST ENGINE :** une demande saisie une fois peut être orientée vers le bon parcours (service, devis, LIVE, événement ou collaboration) sans duplication ni ressaisie.
- **TRUST 360 :** confiance explicable, vérifications proportionnées selon les métiers, avis liés à des interactions réelles, signalements, recours et contrôle humain ; aucun classement acheté ou score opaque.

Ces éléments constituent la vision et la roadmap ; ils ne doivent pas être présentés comme opérationnels tant que l'API, la persistance, les tests et le déploiement ne le démontrent pas.

## Modèle de plateforme : deux univers, un socle

### BELYBUZ SERVICES — marketplace d'intermédiation

BELYBUZ met en relation clients et prestataires indépendants. BELYBUZ ne vend pas elle-même la prestation et n'agit pas comme fournisseur principal du service.

1. Le client choisit un prestataire via la plateforme.
2. Le contrat portant sur l'exécution est conclu directement entre client et prestataire, selon les conditions présentées avant engagement.
3. Le prestataire reste responsable de l'exécution, de ses obligations professionnelles, assurances, déclarations et de la facturation de sa prestation, sous réserve du droit applicable.
4. BELYBUZ fournit les fonctions de référencement, recherche, mise en relation, réservation, messagerie, suivi, avis et assistance selon les fonctionnalités effectivement activées.
5. La rémunération BELYBUZ est une commission/frais de plateforme définie contractuellement et affichée de façon transparente. Assiette, débiteur, fait générateur, TVA et facturation doivent être documentés.

### BELYBUZ LIVE — réseau social et économie des créateurs

BELYBUZ LIVE permet aux adultes de créer et découvrir des contenus, diffuser en direct, suivre des créateurs, participer à des communautés et événements et collaborer. Les contenus et interactions ne doivent pas être réduits à des annonces commerciales : la valeur sociale, créative, éducative et communautaire est un pilier autonome, relié aux opportunités seulement lorsque l'utilisateur le choisit.

Le créateur contrôle la diffusion, la visibilité, les droits et la réutilisation de ses contenus, les interactions commerciales et les données de son profil. Les recommandations doivent être explicables et ne pas garantir audience, viralité ou revenus. Les mesures de succès privilégient la qualité, la confiance, les interactions utiles et les résultats réels plutôt que le temps passé ou les compteurs artificiels.

### Socle commun sans duplication

- Un profil et une identité unifiés avec rôles, permissions et préférences de visibilité.
- Un catalogue de services, des demandes, devis, réservations et missions canoniques, réutilisés depuis LIVE et SERVICES.
- Un seul système de confiance, signalement, modération, consentement et recours.
- Un seul ledger financier et un seul parcours PSP, avec séparation stricte des natures d'opérations.
- Des événements d'audit et une isolation tenant cohérente entre API, BFF, D1 et interface.

## Relations contractuelles et facturation des services

Le contrat de prestation est conclu entre client et prestataire. Le prestataire facture sa prestation au client selon les règles applicables. BELYBUZ facture séparément sa commission/frais de plateforme à la partie contractuellement redevable. Le parcours et les documents doivent identifier clairement chaque partie et chaque montant. La réalité opérationnelle doit correspondre à ce modèle ; une simple mention contractuelle ne suffit pas à écarter une éventuelle requalification.

## Paiements — règle de sécurité

- L'encaissement, la conservation, la répartition ou le transfert de fonds pour le compte de tiers ne sont activés qu'après validation du montage juridique et opérationnel et intégration d'un prestataire de services de paiement autorisé avec onboarding/KYC, gestion des remboursements, litiges, chargebacks et rapprochement.
- Ne pas présenter BELYBUZ comme établissement de paiement ou prestataire de paiement.
- Ne pas activer Stripe Live, les transferts ou les paiements réels tant que les contrôles requis et l'autorisation de mise en production ne sont pas obtenus.
- Les états financiers distinguent montant dû au prestataire, commission BELYBUZ, frais PSP, remboursements, annulations, cadeaux virtuels, soutiens monétaires éventuels et sommes en attente. Aucun solde tiers ne doit être confondu avec le chiffre d'affaires BELYBUZ.
- Cadeau virtuel, pourboire/soutien, contribution à un projet et paiement d'une prestation sont des opérations distinctes.

## Gouvernance et protection

- **Accès réservé aux adultes (18+)** : aucun compte mineur, aucun LIVE de mineur, aucune fonctionnalité destinée aux mineurs. Prévoir une assurance d'âge proportionnée, minimisant les données, avec refus prudent, recours et contrôles humains ; ne pas conserver de pièce d'identité si ce n'est pas strictement nécessaire.
- Modération proportionnée, prévention du harcèlement, fraude, manipulation d'engagement et usurpation ; sanctions lourdes ou contestées avec revue humaine et recours.
- Droits sur les contenus, consentement des personnes filmées, licences musicales/images, réutilisation IA et retrait doivent être gérés explicitement.
- Les données privées de clients, famille, identité, paiements et prestations ne sont jamais exposées dans un LIVE ou profil public par défaut.
- Les agents IA ne prennent aucune décision juridique/financière engageante et n'exécutent aucune action externe sans permissions, journalisation et validation appropriées. NEXUS SUPRA coordonne ; ÉLÉNA apporte l'expertise LIVE, qualité et Trust & Safety ; les décisions à fort impact restent soumises à contrôle humain.

## Portée internationale

Marchés initiaux : France et Algérie, avec lancement pays par pays et non simultané par défaut. Socle technologique commun, mais configurations juridictionnelles séparées : catalogue, contrats, fiscalité, devise, moyens de paiement, obligations, langues, conservation et transferts de données. Ne jamais supposer que les mêmes règles s'appliquent dans les deux pays.

## Obligations et limites

Le qualificatif « marketplace » ou « réseau social » ne suffit pas à déterminer le régime juridique. Les obligations (information précontractuelle, droit de la consommation, fiscalité/TVA, obligations des opérateurs de plateforme, DSA le cas échéant, protection des données, droits des contenus, modération et réglementation des paiements) dépendent des fonctionnalités réellement opérées, des flux, contrats et territoires. Une revue juridique et fiscale locale avant lancement est obligatoire.

## Conséquences produit et techniques

- Les entités et contrats distinguent plateforme, client, prestataire, créateur et spectateur sans créer des identités dupliquées.
- Une mission/réservation référence le client et le prestataire contractants ; les conditions acceptées, prix, commission et événements sont historisés.
- Les cartes LIVE réutilisent les objets métier canoniques ; aucune copie parallèle de catalogue, profil, demande, réservation ou paiement.
- Les écrans, reçus, notifications, CGU/CGV et parcours identifient sans ambiguïté le prestataire qui réalise la prestation et la partie qui facture.
- Les rôles, adhésions et données opérationnelles restent isolés par organisation/tenant. Aucun accès global ne doit être déduit du seul rôle d'un utilisateur.
- Nexus Supra peut assister les opérations et détecter les anomalies, mais ne peut pas modifier la nature des relations contractuelles, autoriser un paiement réel ni contourner les contrôles de sécurité.
- Toute fonctionnalité nouvelle doit préserver le modèle d'intermédiation et l'architecture sociale unifiée, puis être vérifiée contre les règles d'accès, d'audit, de facturation, de contenu et de paiement.

## Reprise des audits existants — sources de vérité

- **API PR #966** : registre central d'alignement API, frontend, D1, authentification/tenant, parcours transactionnels, NEXUS SUPRA, paiements et preuves de release. Son état documente les limites des tests et ne constitue pas une validation de production.
- **Frontend issue #167** : réconciliation de l'écosystème France–Algérie sans reconstruire ni dupliquer. Elle définit BELYBUZ SERVICES et BELYBUZ LIVE, IMPACT LOOP, l'expérience 18+, les modules existants, les équipes, la gouvernance et l'ordre de livraison.
- **API PR #1107** : isolation financière multi-tenant et audit scoping ; CI et tests runtime isolés restent à prouver, le schéma E2E plus ancien échoue volontairement en 503 tant que la réconciliation/migration n'est pas faite.
- Les actifs existants à inventorier et réconcilier incluent notamment les fondations API multi-tenant, frontend/BFF, NEXUS SUPRA, LIVE Lab, Studio créateur/entreprise, VTC/Mobility et infrastructure E2E. Ne pas créer de doublons ni annoncer comme opérationnel ce qui reste prototype ou Draft.

## Ordre obligatoire de reprise

1. Inventorier toutes les PR ouvertes, dépendances, branches empilées et SHA dans les deux dépôts ; identifier doublons et chaîne canonique. Aucun merge automatique.
2. Cartographier routes API, tables D1, rôles/permissions, écrans, actions BFF et états réels (prototype, Preview, opérationnel).
3. Prouver l'isolation multi-tenant avant toute ouverture de routes métier.
4. Réconcilier identité, profils, catalogue, demandes, devis, réservation, contrats, factures, réclamations et preuves sur les modèles canoniques.
5. Auditer séparément BELYBUZ SERVICES : recherche, mise en relation, réservation, exécution, commission, facturation et support.
6. Auditer BELYBUZ LIVE : création, diffusion, découverte, communautés, événements, LIVE-to-Action, droits contenus, modération, recours et outils créateurs.
7. Prouver le parcours IMPACT LOOP de bout en bout sur un cas pilote, sans exposer de données privées.
8. Auditer GIFT & IMPACT : commencer par cadeaux virtuels sans valeur monétaire ; tous flux monétaires restent désactivés jusqu'aux validations pays, PSP, juridique et Sandbox E2E.
9. Vérifier NEXUS SUPRA et ÉLÉNA : distinguer fonctions réellement déployées des architectures/prototypes ; permissions minimales, file durable, journaux, quotas, approbation humaine, supervision, reprise et arrêt d'urgence.
10. Exécuter E2E authentifiés multi-organisations et par rôle, sur Preview isolé ; tests mobile/desktop, sécurité, accessibilité, modération, paiements Sandbox, idempotence, remboursements et litiges.
11. Vérifier sauvegarde chiffrée, restauration prouvée, audit sécurité/RGPD et validation réglementaire locale France puis Algérie.
12. Décision de lancement distincte par pays, après preuves et approbation humaine.

## Critères d'acceptation et garde-fous

- Aucun doublon de module, route, table, compte, catalogue ou pipeline métier.
- Chaque fonctionnalité activée est reliée à une API réelle, une persistance vérifiée et des tests E2E ; les maquettes locales sont explicitement étiquetées.
- Isolation multi-tenant démontrée ; données privées jamais exposées dans les flux sociaux par défaut.
- Contrôles 18+ et recours testés ; aucun compte ou LIVE de mineur.
- Droits contenus, consentements, modération et appels testés.
- Chaque flux financier est traçable, idempotent, rapproché et explicite ; aucun paiement réel avant validation.
- Tableau de traçabilité : vision/exigence → PR/commit → écran/API/table → tests → preuve.
- Cette décision ne vaut ni validation juridique finale ni autorisation de production. Elle ne permet pas de fusionner automatiquement des PR empilées, d'exécuter des migrations distantes, de modifier les bases Cloudflare, de déployer en production ou d'activer des paiements.
- **Production = NO-GO** jusqu'à validation des prérequis, sauvegarde/restauration, tests runtime isolés, revue indépendante et autorisation humaine explicite.
