# BELYBUZ — Système de design « Le Sillage vivant »
Statut : fondation de design à prototyper et valider. Les valeurs sont des propositions initiales, non des tokens déjà intégrés au frontend.

## Intention visuelle
L'interface doit évoquer un espace vivant et éditorial, pas un clone de feed social. La composition s'organise autour d'une trajectoire : point d'intention, zones de découverte, espace de rencontre, résultat. La ligne de sillage est un repère de navigation et de progression, jamais un ornement permanent.

## Palette sémantique initiale
Les couleurs exactes devront être calibrées par tests de contraste en modes clair/sombre et par tests sur écrans réels.
- Encre profonde : fonds et textes forts.
- Craie chaude : surfaces de lecture et espaces calmes.
- Prisme : accent d'action principal, réservé aux décisions et à la progression.
- Corail vivant : présence, contribution et invitation.
- Sauge : réussite, validation et confiance.
- Ambre : attention, attente et état à vérifier.
- Rouge signal : erreur, danger et action irréversible.
Chaque couleur doit avoir une fonction sémantique. Aucun sens ne doit dépendre de la couleur seule.

## Typographie
- Une famille d'interface lisible, neutre et complète en latin/arabe.
- Une famille d'expression pour les titres, utilisée avec parcimonie.
- Échelle responsive avec tailles fluides et limites explicites.
- Hauteur de ligne généreuse, longueurs de ligne maîtrisées.
- Chiffres tabulaires pour prix, durées et données comparables.
- RTL natif : ordre, icônes directionnelles, alignements et composants doivent être testés en arabe.

## Géométrie et composition
- Grille fluide, espaces respirants, alignements constants.
- Cartes de découverte non uniformes mais fondées sur une même grille.
- Profondeur limitée à trois niveaux : fond, surface, élément actif.
- Les plans spatiaux ne doivent pas nuire au contraste ni à la hiérarchie.
- Pas de carrousel automatique obligatoire, pas de swipe vertical comme seule navigation.

## Composants fondateurs
1. IntentCard : intention, bénéfice, durée/prérequis éventuels, action claire.
2. SillagePath : étapes et état d'un projet, avec libellés accessibles.
3. DiscoveryTile : raison de suggestion, format, contexte, contrôles.
4. AtelierFrame : objectif, participants, rôles, ressources, livrable.
5. ContributionMark : attribution consentie, type de contribution, provenance.
6. TrustPanel : vérifications réellement effectuées, limites et recours.
7. ServiceOffer: périmètre, prix, disponibilité, conditions, statut de vérification.
8. LivePresence: état de la session, règles, contrôles audio/vidéo et participation.
9. QuietEmptyState: aide utile sans pousser à consommer.
10. SafeActionDialog: confirmation claire pour actions sensibles, conséquences et annulation.

## Motion language
- Les transitions suivent le mouvement du sillage : révéler, relier, achever.
- Durées courtes et cohérentes, jamais de mouvement sans fonction.
- Respect systématique de prefers-reduced-motion et d'un réglage interne.
- Aucun mouvement clignotant, parallaxe forcée ou animation qui retarde une action.
- Audio-réactivité et effets 3D seulement dans les expériences LIVE où ils sont demandés et techniquement soutenables.

## Modes d'expression
SERVICES : confiance, précision, transparence, étapes et responsabilités.
LIVE : présence, énergie, co-création, profondeur et contrôle du créateur.
Les deux partagent tokens, typographie et langage de progression; leurs compositions répondent à leurs usages propres.

## Accessibilité et robustesse
- WCAG 2.2 AA comme cible de conception, à vérifier par tests automatisés et manuels.
- Clavier, lecteur d'écran, focus visible, zoom, contraste, cibles tactiles.
- États de chargement, erreur, vide, hors-ligne et permissions explicites.
- Pas de texte dans les images comme unique source d'information.
- Performance progressive : image fixe et interface utile avant effets coûteux; fallback 2D avant 2.5D/3D.
- Mesurer temps de chargement, mémoire, température, consommation et fluidité sur appareils modestes.

## Direction d'illustration et iconographie
- Système d'icônes dessiné sur une grille propriétaire, métaphores cohérentes avec orientation, passage, collaboration et résultat.
- Illustrations éditoriales et objets visuels originaux, jamais reprises d'une bibliothèque concurrente sans licence.
- Traçabilité de chaque asset : auteur, source, licence, restrictions et date.
- Pas de génération d'assets finaux sans revue de droits et contrôle qualité.

## Validation
Avant adoption : audit d'antériorité visuelle, comparaison concurrentielle documentée pour éviter les ressemblances, tests de reconnaissance sans logo, tests de compréhension, accessibilité, performance, RTL et retours utilisateurs.
Une signature distinctive ne se décrète pas : elle se démontre par la cohérence et les tests.
