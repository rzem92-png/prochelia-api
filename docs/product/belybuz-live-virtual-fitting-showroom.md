# BELYBUZ — Essayage vivant et commerce de démonstration

Statut : proposition produit/technique, non déployée. Cette spécification prépare un vertical slice BELYBUZ LIVE × SERVICES. Elle ne prétend pas qu'un moteur d'essayage, une intégration de paiement ou une expérience commerciale sont déjà opérationnels.

## 1. Le problème à résoudre

Un vendeur LIVE ne doit pas être condamné à montrer les articles un par un devant la caméra. Le direct devient une séance de présentation et d'essai pilotée par l'intention du spectateur. La vidéo reste le lien humain ; les articles, variantes et démonstrations deviennent manipulables dans un espace de travail partagé.

Exemple : une créatrice présente une collection de robes. Elle ouvre sa « cabine vivante », sélectionne une robe depuis sa collection, puis invite les spectatrices à l'essayer virtuellement sur leur propre photo ou sur un avatar local. Chacune peut changer de modèle/couleur, comparer deux silhouettes, examiner les détails et poser une question à la vendeuse sans interrompre le direct.

## 2. Signature d'expérience : la CABINE VIVANTE

La CABINE VIVANTE n'est pas un clone de boutique vidéo ni un simple filtre caméra. C'est un espace de démonstration co-piloté par le vendeur et le visiteur.

- **La scène** : le direct du vendeur et son contexte restent visibles.
- **La collection** : un nuancier spatial des pièces disponibles, avec tailles, couleurs, matières, prix, disponibilité et informations vendeur.
- **Le miroir** : aperçu d'essayage contrôlé par le visiteur, avec comparaison côte à côte et retour immédiat à la pièce réelle.
- **La conversation** : questions contextualisées sur l'article actuellement essayé.
- **La décision** : sauvegarder une sélection, demander un conseil, partager un comparatif ou poursuivre vers un panier lorsque les fonctions commerciales sont autorisées.
- **La trace** : récapitulatif privé des articles consultés et des réponses utiles, effaçable par l'utilisateur.

La grammaire visuelle suit « Le Sillage vivant » : les pièces se déploient depuis la scène en trajectoires courtes et lisibles ; le miroir devient un espace de projection calme, pas un carrousel infini. Les commandes prioritaires restent accessibles au pouce.

## 3. Parcours vendeur

1. Créer une session de démonstration depuis son espace vendeur.
2. Ajouter des produits à une collection : photos originales, vidéo facultative, description, matière, guide de tailles, variantes, prix et état de disponibilité.
3. Vérifier la provenance et les droits des médias ; confirmer qu'il est autorisé à commercialiser les produits.
4. Démarrer le LIVE puis ouvrir la CABINE VIVANTE.
5. Épingler une pièce ou laisser le visiteur parcourir toute la collection sans changer la scène.
6. Répondre aux questions associées à un article précis.
7. Corriger immédiatement une information de taille, matière ou disponibilité ; l'historique de correction est conservé.
8. Clore la session et retrouver les demandes/sélections, sans transformer automatiquement les visiteurs en contacts marketing.

## 4. Parcours visiteur

1. Entrer dans le LIVE sans créer de profil public obligatoire.
2. Ouvrir la CABINE VIVANTE et choisir un article.
3. Choisir l'une des expériences disponibles :
   - aperçu 2D à partir d'une photo du vêtement ;
   - essayage assisté sur photo personnelle, uniquement après consentement explicite ;
   - avatar stylisé local, si le visiteur ne souhaite pas transmettre de photo ;
   - aperçu produit seul si l'appareil ne supporte pas l'essayage.
4. Ajuster couleur et variante uniquement si le vendeur les a réellement déclarées disponibles.
5. Comparer les pièces, consulter le guide de tailles et les limites de l'estimation.
6. Poser une question liée à la pièce, sauvegarder ou supprimer sa sélection.
7. Si la vente est activée et validée, passer au panier puis au paiement hébergé par le PSP. Sinon, proposer uniquement une demande d'information ou une liste de souhaits non transactionnelle.

## 5. Vérité produit et limites de l'essayage

- L'aperçu généré est une simulation visuelle, pas une preuve de taille, de coupe, de tombé, de couleur fidèle ou de disponibilité.
- Ne jamais afficher « taille garantie », « rendu exact » ou une recommandation corporelle présentée comme certaine.
- Afficher la méthode utilisée (photo produit, avatar, photo personnelle), la date, les limites et un lien vers les mesures réelles.
- Ne pas modifier le visage, la morphologie ou l'apparence de façon dévalorisante ; pas de notation du corps, diagnostic morphologique ou inférence sensible.
- Pas de génération sexualisée, dénudée, ni d'essayage impliquant un mineur. Pour les comptes mineurs, désactiver le traitement de photo corporelle et fournir uniquement l'aperçu produit/avatar non réaliste selon politique dédiée.
- Prévoir une voie manuelle : guide de tailles, mesures du vêtement, matière, photos non générées et conseil du vendeur.

## 6. Confidentialité et sécurité des médias

- Consentement explicite, granulaire, révocable, avant toute capture, téléversement ou inférence sur une photo personnelle.
- Traitement local privilégié lorsqu'il est techniquement viable ; sinon transfert chiffré, accès temporaire, URL signée, taille/type validés et protection contre les fichiers actifs.
- Photo d'essayage non publique par défaut, jamais ajoutée au profil ou au LIVE sans action distincte.
- Durée de conservation courte et annoncée ; suppression vérifiable des originaux, dérivés et caches selon le cycle de vie documenté. Aucun usage d'entraînement par défaut.
- Séparation stricte par tenant pour les médias vendeur, produits, sessions et commandes ; ne jamais faire confiance à un tenant_id envoyé par le navigateur.
- Contrôles de droits d'accès, journal d'audit sans stocker inutilement les images, limites de débit, quotas et protection contre l'abus.
- Revue RGPD/DPIA et revue juridique requises avant tout traitement réel de photos corporelles.

## 7. Contrats de domaine proposés

- `ShowroomSession` : id, tenant_id, host_user_id, live_session_id, status, locale, policy_version, created_at, closed_at.
- `ShowroomCollectionItem` : id, session_id, product_id, sort_order, pinned_at.
- `CommerceProduct` : id, tenant_id, seller_id, title, description, media_refs, material, size_guide_ref, status.
- `ProductVariant` : id, product_id, sku, color, size_label, availability_state, price_amount, currency.
- `TryOnConsent` : id, actor_id, purpose, media_scope, processing_mode, policy_version, granted_at, revoked_at.
- `TryOnJob` : id, tenant_id, actor_id, product_variant_id, input_media_ref, output_media_ref, provider, status, expires_at, error_code.
- `TryOnDisclosure` : method, simulation_notice, limitations_version, displayed_at.
- `ProductQuestion` : id, session_id, product_id, actor_id, body, status, answered_by, answered_at.
- `SavedSelection` : id, actor_id, session_id, product_variant_id, created_at, deleted_at.
- `CommerceOrder` : futur objet transactionnel, strictement séparé de la sélection et désactivé tant que l'adaptateur PSP et les tests E2E ne sont pas validés.

Les identifiants sont opaques ; toute lecture/écriture est autorisée par le contexte de session et l'adhésion active résolus côté serveur. Les opérations sensibles sont idempotentes. Les transitions d'état sont explicites et auditables.

## 8. API candidate — à implémenter après audit du routeur existant

- `POST /api/live/showrooms` — ouvrir une cabine liée à une session LIVE autorisée.
- `POST /api/live/showrooms/:id/items` — ajouter/retirer un produit de la collection.
- `GET /api/live/showrooms/:id` — obtenir la scène et la collection visibles par le visiteur.
- `POST /api/live/showrooms/:id/questions` — poser une question contextualisée.
- `POST /api/try-on/consents` et `DELETE /api/try-on/consents/:id` — consentement et révocation.
- `POST /api/try-on/jobs` — demander un rendu via un adaptateur de fournisseur allowlisté.
- `GET /api/try-on/jobs/:id` — consulter uniquement son propre rendu.
- `DELETE /api/try-on/jobs/:id` — supprimer le travail et ses médias associés.
- Aucun endpoint de commande ou de paiement n'est ouvert dans ce premier vertical slice.

Les routes doivent refuser par défaut si session, tenant, membership, droits produit, consentement ou stockage sécurisé sont absents. Ne pas exposer de proxy générique vers un fournisseur d'IA.

## 9. Plan de livraison vertical slice

**S0 — Démo sans données personnelles ni paiement**
- Collection de produits fictifs et cabine interactive avec vidéo simulée.
- Sélection d'un vêtement, variations, comparatif et questions contextuelles.
- Miroir 2D/2.5D sur assets de démonstration explicitement licenciés.
- Parcours complet testable sur mobile et desktop.

**S1 — Essayage privé contrôlé**
- Comparer les fournisseurs et méthodes sur jeux de données autorisés.
- Consentement, suppression, isolation, mesures de qualité et tests de biais.
- Avatar local et photo personnelle uniquement après revue privacy/safety.
- Tests sur appareils modestes, latence, chauffe et fallback.

**S2 — Commerce fiable**
- Stock/variantes et prix vérifiés côté serveur.
- Panier et commandes idempotents, politique de remboursement et support.
- PSP Sandbox E2E, isolation multi-tenant, audit et revue indépendante.
- Paiement réel seulement après autorisation séparée et critères de production validés.

## 10. Critères d'acceptation bloquants

- Un vendeur peut présenter une collection sans interrompre son LIVE.
- Un visiteur peut sélectionner, comparer et questionner un article sans quitter le direct.
- Aucun utilisateur ne peut lire les produits privés, médias, jobs ou sélections d'un autre tenant/utilisateur.
- Une photo personnelle ne peut être traitée sans consentement actif ; révocation et suppression sont testées de bout en bout.
- Le mode de simulation et ses limites sont visibles avant et pendant l'usage.
- Le refus du traitement photo ne bloque jamais l'accès aux informations produit.
- Aucun prix, variante, stock ou paiement n'est cru depuis le client.
- Aucun paiement, transfert, commande réelle ou publication automatique dans ce premier slice.
- Les erreurs fournisseur, absence de caméra, réseau faible et appareils modestes déclenchent un fallback compréhensible.
- Les tests couvrent permissions, tenant A/B, IDOR, upload malveillant, abus de débit, consentement révoqué, suppression, idempotence et accessibilité clavier/lecteur d'écran.

## 11. Mesures de réussite

Mesurer la valeur métier plutôt que le temps de visionnage : taux d'articles compris, questions résolues, comparaisons terminées, retours vendeur, abandons techniques, satisfaction après essai, demandes d'information qualifiées, taux d'erreurs de taille déclarées et incidents privacy. Ne pas optimiser par défaut le temps passé, les achats impulsifs ou la pression sociale.

## 12. Dépendances et interdictions

Avant runtime : auditer le routeur, le modèle tenant canonique, les migrations et le stockage média déjà présents. Réutiliser les briques existantes seulement après preuve de compatibilité. Les blocages multi-tenant et finance historiques restent des gates ; aucune route transactionnelle ne doit les contourner.

Cette proposition ne crée ni moteur d'essayage, ni traitement d'image, ni paiement, ni écran frontend. Elle définit le premier produit à construire et les conditions vérifiables pour le livrer sans tromper l'utilisateur ni exposer ses données.
