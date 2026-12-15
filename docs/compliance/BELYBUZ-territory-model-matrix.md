# BELYBUZ — Matrice de conformité territoriale et par modèle d'activité

**Version de travail : 29 novembre 2026 — DRAFT / NOT A LEGAL OPINION**  
**État global : NO-GO lancement et activation commerciale dans tout territoire non validé.**  
Aucune ligne ci-dessous ne constitue une déclaration de conformité. Le statut `SOURCE-IDENTIFIED` signifie seulement qu'une source officielle a été retrouvée; il ne prouve pas que BELYBUZ satisfait la règle.

## Gouvernance et statut

| Élément | Responsable proposé | Statut | Preuve attendue |
|---|---|---|---|
| Qualification juridique du rôle BELYBUZ (intermédiaire, marketplace, prestataire, mandataire, employeur) | Fondateur + avocat local | PENDING_COUNSEL | Mémo par parcours, territoire et flux contractuel |
| Cartographie des modèles (B2C/B2B, professionnels/particuliers, lead-gen vs réservation/paiement, travail via plateforme) | Produit + juridique | OPEN | Diagrammes de contrats, flux, facturation, contrôle, paiement |
| Sources, dates, champ, responsable et preuve pour chaque obligation | Compliance owner | OPEN | Registre versionné avec revue trimestrielle et changement de loi |
| Déploiement / paiements / pays | Fondateur + responsable conformité | BLOCKED | Autorisation écrite et critères de GO validés |

**Légende :** `SOURCE-IDENTIFIED` = source officielle repérée; `PENDING_COUNSEL` = qualification/interprétation à valider; `OPEN` = preuve produit/organisationnelle absente; `BLOCKED` = activation interdite avant validation.

## 1. France et Union européenne

| Domaine / modèle | Applicabilité à examiner | Contrôles produit et organisationnels à prévoir | Statut / responsable / preuve |
|---|---|---|---|
| Marketplace de services B2C (professionnels) | Code conso, information loyale, statut d'intermédiaire et responsabilités du contrat | Identité de chaque partie, rôle de BELYBUZ, service exact, prix total, frais/commission, modalités de classement, rémunération influençant le classement, conditions de réservation, CGU/CGV distinctes, confirmation et preuve de contrat | PENDING_COUNSEL; Fondateur/Juriste; mémo + parcours capturé |
| Comparaison, classement, référencement, publicité | L.111-7; transparence des liens/rémunérations et critères de classement | Expliquer classement principal, filtres, sponsoring/paid placement et liens capitalistiques; ne pas présenter un classement payant comme neutre | OPEN; Produit/Compliance; notice + tests UI |
| Avis et notation | L.111-7-2 si activité de collecte/modération/diffusion d'avis consommateurs | Date et mise à jour; contrôle d'authenticité (ou absence); modalités; motifs de rejet; signalement gratuit d'avis douteux; modération et preuve | OPEN; Produit/Moderation; politique + test |
| Information précontractuelle / prix | L.221-5 (version en vigueur depuis 19 juin 2026) et L.111-1/L.112; contrats à distance | Caractéristiques, identité/coordonnées, prix et frais complets, taxes si applicables, délais, conditions, litiges, médiateur, rétractation/exceptions, frais de début anticipé; informer si prix personnalisé automatisé | OPEN; Juriste/Produit; contrats versionnés + parcours checkout |
| Annulation, rétractation, remboursement | Droit de rétractation selon nature du contrat et exceptions; prestations commencées avec consentement et règles de frais; règles contractuelles de réservation | Règles par type de prestation, calendrier, consentement, preuve, prorata, remboursement, no-show, litige et charge de preuve; ne pas généraliser l'exception | PENDING_COUNSEL; Juriste/Finance; arbre de règles + tests |
| Réclamations / médiation | L.612-1 (conditions de médiation) et L.616-1 (obligation de communiquer les coordonnées du médiateur) | Médiateur compétent/adhésion; coordonnées et procédure dans CGV et réponse aux réclamations; SLA, dossier, escalade, preuve | OPEN; Opérations/Juriste; contrat médiateur + parcours |
| Pratiques loyales / DGCCRF | Pratiques commerciales trompeuses, omissions, prix, urgence artificielle, faux avis, frais cachés, identité ambiguë | Audit des messages marketing, promotions, prix de référence, frais, badges, avis et promesses; procédure correction/rappel | OPEN; Marketing/Compliance; audit claims |
| DSA — qualification et seuils | BELYBUZ peut être service intermédiaire, hébergement et/ou plateforme en ligne selon fonctionnalités; obligations varient; exemptions micro/petites entreprises ne sont pas générales | Qualification documentée; conditions de service, contact, notice/action, traitement des contenus illicites, motifs de décisions, transparence, reporting; Art. 19 exemption Section 3 (hors Art. 24(3)) à qualifier; évaluer marketplace/traceability si contrats à distance entre consommateurs et professionnels | PENDING_COUNSEL; Juriste; mémo DSA + seuils |
| DSA — marketplace / traçabilité professionnelle | Art. 30/31/32 pour plateformes permettant aux consommateurs de conclure à distance avec des professionnels; exemption Art. 29 pour micro/petites entreprises sous conditions, sauf VLOP | Vérification et collecte des données nécessaires du professionnel, auto-certification, contrôle raisonnable, conformité-by-design, informations consommateur; minimiser et sécuriser les pièces d'identité | PENDING_COUNSEL; Compliance; matrice DSA + workflow KYC |
| DAC7 / DPI | Potentiellement applicable aux ventes, locations ou services personnels facilités par plateforme; champ dépend du modèle et de l'opérateur | Déterminer vendeur/prestataire déclarable, due diligence, identité, résidence, TIN, compte, transactions, exclusions/seuils, déclarations, communication aux utilisateurs et calendrier | PENDING_COUNSEL; Fiscaliste; avis DAC7 + plan déclaratif |
| Travail via plateforme | Directive (UE) 2024/2831, transposition avant 2 décembre 2026; qualification du contrôle/direction, statut et gestion algorithmique | Cartographier prix, affectation, disponibilité, notation, surveillance, pénalités, suspension/désactivation, recours; transparence et décisions humaines; éviter le faux statut indépendant | P0 PENDING_COUNSEL; Juriste social; mémo + mapping Nexus Supra |
| Nexus Supra / AI Act | Annex III point 4(a)/(b) peut viser recrutement, accès à l'auto-emploi, décisions sur conditions, affectation selon comportement/caractéristiques, suivi/évaluation; classification dépend de l'usage réel et des exceptions Art. 6(3) | Inventaire des systèmes/usages; risk management, données, documentation, logs, transparence, contrôle humain compétent, override/stop, incidents; FRIA/AIPD si requise; recours; aucun score/affectation/suspension/paiement déterminant sans revue humaine avant qualification | P0 PENDING_COUNSEL; AI owner/Juriste; registre d'usage + évaluation de classification |
| AI Act application timeline / generated-content transparency / prohibited practices | Règlement (UE) 2026/1744 en vigueur : Annex III high-risk (Art. 6(2)) à partir du 2 déc. 2027; Annex I product high-risk (Art. 6(1)) à partir du 2 août 2028. Art. 5(1)(ba)/(bb) et 5(1a)/(1b) — interdictions liées aux deepfakes intimes non consensuels et matériel d’abus sexuel d’enfants — s’appliquent à partir du 2 déc. 2026. Art. 50(2) marking transition for generative systems placed before 2 août 2026 ends 2 déc. 2026. Rôle provider/deployer et dates système à qualifier | Évaluer rôle de Nexus Supra, marquage machine-readable/detectable, disclosures, prévention de génération/manipulation abusive, notice-action, obligations déjà applicables; dates retardées ne sont pas une exemption générale | P1/P0 PENDING_COUNSEL; AI owner/Juriste; mémo rôle + test marquage + safeguard + calendrier |
| RGPD/CNIL | Traitements de clients, intervenants, pièces KYC, localisation, communications, évaluations, paiements, profilage | Bases juridiques par finalité, information art. 13/14, minimisation, droits, limitation de conservation, registre art. 30, contrats sous-traitants art. 28, sécurité art. 32, violations art. 33/34, privacy by design; AIPD avant traitement à risque élevé | OPEN; DPO/Privacy; registre, notices, ROPA, AIPD |
| Transferts internationaux | Transferts hors UE/EEE; Algérie n'est pas dans la liste actuelle des pays/territoires adéquats de la Commission dans la source consultée | Inventaire de flux et accès; SCC/garanties appropriées, évaluation du transfert et mesures complémentaires si nécessaire; aucun transfert non évalué | P0 OPEN; DPO/Juriste; TIA + SCC/mesures |
| PSP / paiements / fonds | Rôle de BELYBUZ et PSP, paiement de prestation, commission, remboursements, payout, éventuel escrow/custody | PSP autorisé; KYC/KYB; éviter de détenir/contrôler des fonds sans qualification; settlement, chargeback, fraude, réconciliation, refunds, autorisations et journaux; sandbox E2E | P0 BLOCKED; Finance/PSP/Juriste; avis + sandbox E2E |
| Fiscalité / TVA / facturation | Opérateur, prestataires, commission, France/EU et activité transfrontalière | Déterminer qui facture quoi, TVA, factures, commissions, retenues, obligations fiscales des prestataires, DAC7, comptabilité et conservation | PENDING_COUNSEL; Fiscaliste; matrice fiscale |
| Professions, assurances, sécurité | Activités réglementées ou à risques (ex. santé, garde, travaux, transport) | Filtrage des catégories, autorisations/diplômes, assurance RC pro, conditions d'intervention, consentements, sécurité, responsabilité et procédures incident | OPEN; Opérations/Juriste; matrice métier + vérification documentaire |

### France — état de transposition « platform-work » (recherche officielle du 29/11/2026)

- Directive (UE) 2024/2831 : échéance de transposition **2 décembre 2026**.
- La mission gouvernementale a publié son rapport le **3 novembre 2026**; l'Assemblée nationale affiche une proposition de loi n°3081 déposée le **23 juillet 2026**. Le 21 octobre, le ministre a indiqué qu'un projet gouvernemental était en rédaction. Aucune loi de transposition adoptée n'a été identifiée dans cette recherche; cela n'est pas une vérification exhaustive du JORF.
- Status: `NOT_VERIFIED / PENDING_COUNSEL`. Rechercher JORF/Légifrance après l'échéance et avant toute activation de modèle pouvant relever du travail via plateforme.

## 2. Algérie

| Domaine / modèle | Applicabilité à examiner | Contrôles produit et organisationnels à prévoir | Statut / responsable / preuve |
|---|---|---|---|
| E-commerce et marketplace | Loi 18-05 (commerce électronique) | Inscription registre commerce/artisanat selon activité; exigences de site/hébergement et nom de domaine .com.dz; authentification; e-offre visible/lisible; contrat électronique, commande/confirmation, prix, livraison/prestation, facture, preuve et responsabilité du fournisseur | P0 PENDING_COUNSEL; Juriste local; mémo + inscription/domain/contrat |
| Consumer / pratiques loyales | Loi 09-03 modifiée notamment par loi 18-09; règles commerciales et sectorielles | Prix/frais, informations, sécurité, réclamations, publicité, garantie et responsabilité; confirmer textes d'application et règles spécifiques aux services | PENDING_COUNSEL; Juriste local; matrice consumer |
| Données personnelles | Loi 18-07 modifiée par loi 25-11 du 24 juillet 2025 | Vérifier formalités/autorisation préalables, bases, notices et droits, minimisation, conservation, sécurité, violations, DPO, registres et carnets automatisés des opérations; obligations nouvelles à mapper précisément | P0 OPEN; DPO/Juriste local; registre + formalités + DPO nommé |
| Transferts vers l'étranger | Loi 18-07, art. 44–45; modification 25-11 à vérifier dans le texte consolidé | Art. 44 : transfert vers un État étranger sous autorisation de l'autorité nationale et niveau de protection suffisant; art. 45 prévoit des exceptions à qualifier. Cartographier Algérie→EU/Cloudflare/PSP/support. Le stockage UE n'autorise pas seul le transfert. | P0 BLOCKED; DPO/Juriste local; autorisation/avis + preuve |
| PSP, banque, monnaie et règlements | Règles algériennes de commerce électronique, paiement, change et établissements autorisés | PSP/banque locale et autorisations; devises, conversion, payout, commission, remboursement, chargeback; aucune collecte/custody de fonds sans qualification | P0 BLOCKED; Finance/Juriste local; avis banque/PSP |
| Prestataires et professions | Registre, statut, agréments, activité artisanale/professionnelle, assurance | Vérifier identité/statut, inscriptions, licences, assurance et catégories interdites/regulated; conditions et responsabilités | OPEN; Ops/Juriste; workflow |
| Marketing et avis | Loi e-commerce et consumer; prospection électronique | Consentement préalable requis pour prospection directe selon art. 31 de la loi 18-05; politique avis, publicité identifiable, signalement et modération | OPEN; Marketing/Compliance; consent logs + policy |
| Fiscalité / contrats | Impôts, facturation, TVA, activité et commissions; contrat de plateforme et contrat prestation | Établir qui facture, taxes, obligations déclaratives, contrats bilingues si nécessaire, juridiction, litiges, médiation/recours locaux | PENDING_COUNSEL; Fiscaliste/Juriste; memo |

### Algérie — changement législatif confirmé

La loi **25-11 du 24 juillet 2025** modifie la loi 18-07. Le texte officiel consulté ajoute notamment:
- désignation d'un délégué à la protection des données pour le responsable du traitement (art. 41 bis);
- registre des activités (responsable, art. 41 bis 2; sous-traitant pour ses opérations, même article);
- carnet automatisé des opérations (responsable et sous-traitant, art. 41 bis 3).

Le nouveau Titre V bis (art. 45 bis et suivants) porte expressément sur les traitements à des fins de prévention/détection d'infractions et procédures pénales. Ses dispositions AIPD/consultation (art. 45 bis 6/11) ne doivent pas être transposées automatiquement à BELYBUZ; le juriste local doit qualifier le champ et les formalités générales.

Aucune formalité n'est déclarée satisfaite.

## 3. Modèles d'activité — décisions de qualification à prendre

| Modèle | Qualification/risques à confirmer | Gate |
|---|---|---|
| Marketplace B2C de services professionnels | BELYBUZ intermédiaire vs partie au contrat; DSA, consumer, DAC7, trader traceability | Mémo juridique + CGU/CGV + parcours |
| Services de particuliers non professionnels | Statut des prestataires, sécurité, responsabilité, fiscalité, DAC7, règles de service personnel | Règles d'éligibilité + vérifications |
| Lead-generation sans réservation ni paiement | DSA, consumer, publicité/ranking, données, DAC7 selon facilitation réelle | Décrire flux/contrat et qualification |
| Réservation, commission et paiement | Consumer, paiement/PSP, responsabilité, refunds, DAC7, TVA | PSP autorisé + E2E sandbox + réconciliation |
| Managed-service / contrôle opérationnel | Risque de qualification d'employeur, travail via plateforme, social/tax/insurance | Avis droit social + organisation et contrôle |
| B2B | Contrats, factures, TVA, responsabilité, données | CGV B2B + fiscal |
| Avis, messages, UGC | DSA/hosting, notice-action, modération, review law, privacy, retention | Policy + workflow + logs + appeals |
| Nexus Supra | AI Act, plateforme-work, GDPR, non-discrimination, décisions ayant effet sur accès/revenu/statut | Usage inventory, classification, human oversight, FRIA/AIPD, audit/appeal |
| Funds/escrow/payout | Réglementation PSP, custody, KYC, AML, chargebacks | Avis PSP/banque + sandbox + autorisation |

## 4. Futurs pays — fiche obligatoire avant ouverture

Pour chaque nouveau pays, créer une fiche dédiée: (1) société/établissement et licences; (2) marketplace/intermédiaire et travail; (3) consumer, prix, taxes, contrats, rétractation/refund et médiation; (4) DSA/équivalent, contenus/avis; (5) données, autorité, localisation, transfert, DPO/AIPD; (6) PSP, devise, AML/KYC; (7) professions, licences et assurances; (8) fiscalité/DAC7 ou équivalent; (9) sanctions, plaintes et autorités; (10) sources officielles datées; (11) avis avocat local; (12) test parcours, incident, preuve et approbation humaine.

**Règle de lancement :** un pays, une activité ou une fonctionnalité reste désactivé tant que ses obligations et preuves sont `OPEN`, `PENDING_COUNSEL` ou `BLOCKED`. Aucune conformité ne peut être déduite d'un test CI, d'une documentation ou d'une configuration technique.

## Sources officielles — consultées le 29 novembre 2026

### France / UE
- Code de la consommation L111-7 (plateformes/comparateurs): https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049571125
- Code de la consommation L111-7-2 (avis en ligne): https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049571119
- Code de la consommation L221-5 (version en vigueur depuis 19 juin 2026): https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032221331/2026-06-19/
- Code de la consommation L612-1 (médiation): https://www.legifrance.gouv.fr/codes/id/LEGISCTA000032224807
- Code de la consommation L616-1 (coordonnées du médiateur à communiquer): https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224762
- AI Act Art. 5 prohibitions added by Regulation (EU) 2026/1744; application 2 Dec 2026: https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng/pdf
- DSA Regulation (EU) 2022/2065, Arts. 19, 29–32: https://eur-lex.europa.eu/eli/reg/2022/2065 (Art. 19 exemption Section 3; Art. 29 exemption Section 4; Art. 30 trader traceability; Art. 31 compliance by design; Art. 32 consumer information)
- DPI-DAC7 (impots.gouv.fr): https://www.impots.gouv.fr/transfert-dinformations-en-application-des-dispositifs-dpi-dac7-plateformes-deconomie-collaborative
- Directive (EU) 2024/2831, Art. 29 deadline: https://eur-lex.europa.eu/eli/dir/2024/2831
- Rapport gouvernemental platform-work, 3 Nov 2026 (recommendations, not enacted law): https://www.entreprises.gouv.fr/la-dge/publications/rapport-de-la-mission-sur-la-transposition-de-la-directive-europeenne-dite
- Assemblée nationale proposition de loi n°3081, 23 Jul 2026 (bill pending, not enacted): https://www.assemblee-nationale.fr/dyn/17/textes/l17b3081_proposition-loi
- AI Act Annex III, 4(a)/(b): https://ai-act-service-desk.ec.europa.eu/en/ai-act/annex-3
- Regulation (EU) 2026/1744 Digital Omnibus on AI (in force; high-risk dates and transition): https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng/pdf
- AI Act consolidated text as of 27 July 2026 (amended by Regulation (EU) 2026/1744): https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727
- AI Act employment examples / official guidance (interpretive, not binding legislation): https://ai-act-service-desk.ec.europa.eu/fr/node/464
- CNIL AIPD: https://www.cnil.fr/fr/RGPD-analyse-impact-protection-des-donnees-aipd
- CNIL international transfers: https://www.cnil.fr/fr/transferts-de-donnees-hors-ue-le-cadre-general-prevu-par-le-rgpd
- CNIL transfers outside EU: https://www.cnil.fr/fr/les-outils-de-la-conformite/transferer-des-donnees-hors-de-lue
- EU Commission adequacy list: https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en

### Algérie
- Journal officiel, loi 18-05 e-commerce (JO 28, 16 May 2018), art. 8–9 registration/domain/hosting, art. 10–14 offer/contract/order: https://www.joradp.dz/FTP/JO-FRANCAIS/2018/F2018028.pdf
- Journal officiel, loi 18-07 données personnelles (JO 34, 10 Jun 2018), art. 44–45 transfer: https://www.joradp.dz/FTP/jo-francais/2018/F2018034.pdf
- Journal officiel, loi 25-11 modifiant 18-07 (JO 48, 24 Jul 2025): https://www.joradp.dz/FTP/JO-FRANCAIS/2025/F2025048.pdf
- Journal officiel, loi 09-03 consumer (JO 15, 8 Mar 2009): https://www.joradp.dz/FTP/jo-francais/2009/F2009015.pdf
- Journal officiel, loi 18-09 modifiant 09-03 (JO 35, 13 Jun 2018): https://www.joradp.dz/FTP/jo-francais/2018/F2018035.pdf
- ANPDP: https://anpdp.dz/ and https://plaintes.anpdp.dz/

## Revue et mises à jour
- Revue mensuelle minimale; immédiate à chaque changement de pays, modèle de contrôle, paiement, catégories de services, AI/Nexus Supra, PSP, stockage/transfert ou loi.
- Owner, date, territoire, modèle, source, statut, preuve, risque résiduel et reviewer doivent être renseignés à chaque ligne.
- Juriste local doit valider les interprétations, exemptions, contrats et obligations; fondateur approuve le GO commercial/production.


## Fresh official-source recheck — 30 November 2026

**Review status:** monitoring update only; no legal qualification, launch authorization or compliance conclusion. Counsel must re-check primary sources immediately before launch and whenever a law changes.

### France — digital-platform work deadline is imminent

- Directive (EU) 2024/2831 sets the transposition deadline **2 December 2026**. The Directive was published in the Official Journal and is listed on Légifrance.
- The Ministry of Labour published the transposition mission report on **3 November 2026**; it was delivered on 2 November. The report describes options, not enacted law.
- In the National Assembly record of **21 October 2026**, Minister Jean-Pierre Farandou stated that the government was drafting a bill and was uncertain whether it could complete the legislative process by the deadline. A private-member bill n°3081 was deposited **23 July 2026** and referred to the Social Affairs Committee.
- This targeted recheck found no enacted French transposition text. Treat this as **NOT VERIFIED / PENDING COUNSEL**, not a definitive statement that no law exists; check JORF/Légifrance daily after the deadline.
- The same parliamentary record says the platform social-contribution precompte will be generalized from **1 January 2027**. Applicability to BELYBUZ must be determined by the actual activity, legal role and statutory scope; do not assume a generic marketplace is excluded.

**BELYBUZ gate:** before any model with allocation, supervision, ratings, pricing, monitoring, sanctions, suspension or work-like services is activated, counsel must assess worker classification, algorithmic management, occupational safety, social contributions, platform status and appeal/human review.

Official sources:
- Directive 2024/2831 (Légifrance): https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000050487902
- Ministry mission report (3 Nov 2026): https://travail-emploi.gouv.fr/rapport-de-la-mission-sur-la-transposition-de-la-directive-plateformes
- National Assembly session (21 Oct 2026; minister's statement): https://www.assemblee-nationale.fr/dyn/17/comptes-rendus/seance/session-ordinaire-de-2026-2027/deuxieme-seance-du-mercredi-21-octobre-2026
- PPL n°3081 dossier (23 Jul 2026): https://www.assemblee-nationale.fr/dyn/17/textes/l17b3081_proposition-loi
- Social contributions phase-in decree: https://www.legifrance.gouv.fr/loda/id/JORFTEXT000054238585

### France — consumer pre-contract disclosure

Article L.221-5 of the Code de la consommation is in force in its amended version from **19 June 2026** (Ordonnance n°2026-2 du 5 janvier 2026). It includes disclosure of personalized pricing based on automated decision-making where applicable. Recheck the actual journey and applicable service/contract classification; capture durable evidence of price, fees, identity, terms, withdrawal exceptions and automated personalization disclosures.

Official version: https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032221331/2026-06-23/

### EU AI Act — timeline update

Regulation (EU) **2026/1744** (Digital Omnibus on AI) is an enacted amendment. The general AI Act application date remains 2 August 2026; specified prohibitions in Article 5(1), points b bis/b ter, and paragraphs 1 bis/1 ter apply from **2 December 2026**; Annex III high-risk rules apply from **2 December 2027**; Annex I product-related high-risk rules apply from **2 August 2028**. Article 50(2) marking transition for generative systems marketed before 2 August 2026 ends 2 December 2026. These delays do not suspend all AI Act obligations.

**BELYBUZ gate:** classify Nexus Supra use cases and provider/deployer role; inventory generation, recommendation/ranking, work allocation, evaluation, access, performance and suspension decisions; enforce human oversight, traceability, appeals, prohibited-practice safeguards and required content disclosures before enabling them.

Official source: https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=OJ:L_202601744

### Algeria — Law 25-11 amendments rechecked against Official Journal

Official Journal n°48, **24 July 2025**, Law n°25-11 amending Law n°18-07:
- Article 41 bis adds a DPO designation/contact obligation for the controller (and competent authorities in its scope).
- Article 41 bis 2 adds controller and processor records of processing activities.
- Article 41 bis 3 adds an automated operations journal with purpose, date/time and, where possible, user/recipient identification, covering processing operations; maintain access and minimization controls.
- The new Title V bis is expressly about law-enforcement/criminal-justice processing. Its impact-study provisions (45 bis 6) and five-day breach-notification rule (45 bis 8) **must not automatically be applied to ordinary BELYBUZ platform processing** without legal qualification. Counsel must determine the general-law duties and the exact consolidated text.
- The original Law 18-07 Article 44/45 transfer rules and the 2025 amendments must be reviewed in consolidated form by local counsel before any Algeria-to-EU/third-country processing, support access, PSP or Cloudflare hosting. EU residency does not by itself satisfy Algerian transfer requirements.

Official sources:
- Law 25-11, Official Journal n°48 (24 Jul 2025): https://www.joradp.dz/FTP/JO-FRANCAIS/2025/F2025048.pdf
- Law 18-07, Official Journal n°34 (10 Jun 2018): https://www.joradp.dz/FTP/jo-francais/2018/F2018034.pdf
- ANPDP information portal (current references to both laws): https://plaintes.anpdp.dz/notice.php

**Territory status remains BLOCKED.** Sources verified does not mean controls implemented; no cross-border processing, payment, user onboarding or commercial launch in Algeria is authorized by this matrix.


### AI Act — scope of the 2 December 2026 prohibitions (qualification required)

Regulation 2026/1744 inserts Article 5(1), points b bis and b ter, and paragraphs 1 bis/1 ter. The targeted prohibitions concern systems generating/manipulating realistic material representing identifiable persons' intimate parts or sexually explicit activity without the required explicit consent, and material/spectacles within Directive 2011/93/UE; the amended Article 5 distinguishes provider/system marketing or deployment where the capability is intended or reasonably foreseeable/reproducible without reasonable safeguards, from use by a deployer for the prohibited purpose. This summary is not exhaustive and must be legally qualified.

**BELYBUZ gate:** before LIVE, media generation, remix, AI assistant or user-uploaded media features, implement risk inventory, consent and safety checks, reporting/removal, age/safety controls and a documented provider/deployer assessment; do not treat the delayed high-risk-system dates as delaying these specific prohibitions.

## Official-source recheck — 30 November 2026 (platform-work deadline)

This is monitoring only, not legal qualification or launch approval.

- Directive (EU) 2024/2831 transposition deadline is **2 December 2026**.
- The Ministry's mission report was published **3 November 2026** (report delivered 2 November); its recommendations are not enacted law.
- In the National Assembly record of **21 October 2026**, the Minister said the government was drafting a bill and could not confirm it would finish the legislative process before the deadline.
- PPL n°3081 was deposited **23 July 2026**; it is a bill, not enacted law.
- A targeted official-source search as of 30 Nov found no enacted French transposition text. This is **NOT VERIFIED / PENDING_COUNSEL**, not a guarantee that no text exists; counsel must check JORF/Légifrance again before and after 2 Dec.
- Existing French Code du travail Article **L7342-1** states that when a platform determines characteristics of the service and fixes its price, it has social responsibility toward the workers concerned under the chapter. This is already in-force national law and is distinct from the Directive's future transposition.

**BELYBUZ P0 gate:** the actual operating model must be assessed for control over price, allocation, availability, ratings, monitoring, access/suspension, performance, payout and appeals. Before activating any work-like service, require local counsel classification and a human-review/appeal model; do not rely on the label “marketplace” or “independent provider.”

Official sources checked:
- Ministry mission report, 3 Nov 2026: https://travail-emploi.gouv.fr/rapport-de-la-mission-sur-la-transposition-de-la-directive-plateformes
- National Assembly, minister statement, 21 Oct 2026: https://www.assemblee-nationale.fr/dyn/17/comptes-rendus/seance/session-ordinaire-de-2026-2027/deuxieme-seance-du-mercredi-21-octobre-2026
- PPL n°3081 (deposited 23 Jul 2026; status is a bill): https://www.assemblee-nationale.fr/dyn/17/textes/l17b3081_proposition-loi
- Directive (EU) 2024/2831 (deadline Art. 29): https://eur-lex.europa.eu/eli/dir/2024/2831
- Code du travail L7342-1, current text: https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000033013014/


## Official transposition-register snapshot — 30 November 2026 (urgent monitoring)

- EUR-Lex's national-transposition-measures register for Directive (EU) 2024/2831 has an indexed snapshot showing **France: 0 notified transposition measures**. The snapshot was crawled approximately five days before this review; opening the live page was blocked by the site's anti-bot challenge, so this is **not a live, exhaustive JORF check**.
- The legal transposition deadline is **2 December 2026** (Directive Article 29). At this review, two days remain.
- Classification: **NOT VERIFIED / P0 PENDING COUNSEL**. Do not conclude either that France has transposed or definitively failed to transpose solely from this snapshot. Re-check EUR-Lex, JORF and Légifrance on/after 2 Dec, and retain the enacted text or official notification as evidence.
- BELYBUZ's work-like model remains blocked for every market until counsel assesses control over price, assignment, availability, ratings, monitoring, suspension, performance, payout, algorithmic decisions and appeals against current national law and the Directive.

Official monitoring link: https://eur-lex.europa.eu/legal-content/ES/NIM/?uri=CELEX%3A32024L2831  
Official Directive/deadline: https://eur-lex.europa.eu/eli/dir/2024/2831/oj  
DGE mission report (published 3 Nov 2026; recommendations, not enacted law): https://www.entreprises.gouv.fr/la-dge/publications/rapport-de-la-mission-sur-la-transposition-de-la-directive-europeenne-dite


## Official-source cross-check — 30 November 2026 (platform-work transposition)

- Directive (EU) 2024/2831 Article 29 deadline remains **2 December 2026**. The EUR-Lex national-measures register's indexed snapshot showed France with zero notified measures; live access was challenged and this is not an exhaustive JORF check.
- The Senate Commission on European Affairs account of 25 June 2026 records that a second draft had been sent to social partners on 5 June and reports a Government hope for adoption by year-end and implementation from 1 January 2028. This is a parliamentary report of draft/planning, not enacted law and does not change the transposition deadline.
- The National Assembly's written-question response published 21 July 2026 confirms the Government's mission and identifies algorithmic management, transparency and remedies among the subjects; its mission conclusions were expected before end-Q3 2026. It is not a statutory transposition instrument.
- No enacted transposition text was located in this run. Status remains **NOT VERIFIED / P0 PENDING_COUNSEL**; do not infer legal absence from search. Re-check EUR-Lex, JORF and Légifrance on/after 2 December and record the actual instrument/notification if found.

Sources:
- Senate Commission account (25 June 2026): https://intranet.senat.fr/compte-rendu-commissions/20260622/euro.html
- National Assembly Question 14781 response (21 July 2026): https://questions.assemblee-nationale.fr/q17/17-14781QE.htm
- Directive (EU) 2024/2831: https://eur-lex.europa.eu/eli/dir/2024/2831/oj
- EUR-Lex transposition register: https://eur-lex.europa.eu/legal-content/ES/NIM/?uri=CELEX%3A32024L2831
