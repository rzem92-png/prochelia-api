# BELYBUZ — Prototype d'expérience : spécification écran par écran
Statut : cahier de prototype interactif, non implémenté dans l'application.

## Intention de conception
Le prototype doit démontrer une expérience complète sans reprendre les conventions d'un flux social vidéo. Son unité principale est le « projet vivant » : une intention que des personnes peuvent faire progresser ensemble et dont les étapes restent compréhensibles.

## Direction visuelle de référence
- Fond de scène clair et calme, avec grandes zones de respiration.
- Typographie éditoriale pour les titres, sans sacrifier la lisibilité des contrôles.
- Sillage graphique dessiné comme une trajectoire fine, qui se ramifie à chaque choix et se rassemble sur le résultat.
- Cartes de découverte asymétriques mais alignées sur une grille stable.
- Profondeur réservée aux espaces actifs : une couche d'arrière-plan, une surface de travail, un panneau de contexte.
- Contrôles denses regroupés dans des panneaux; pas de barre latérale surchargée.
- Accent coloré réservé à l'action principale, à la progression et aux états significatifs.
Les tokens définitifs seront testés sur appareils et en mode sombre avant adoption.

## Prototype A — BOUSSOLE (accueil)
### Composition
1. En-tête : signature BELYBUZ, sélecteur de pilier SERVICES/LIVE, profil et confidentialité.
2. Zone centrale : « Qu'aimerais-tu faire émerger ? » suivie d'un champ libre et de six intentions : apprendre, créer, résoudre, transmettre, collaborer, trouver un service.
3. Sillage de projets : deux ou trois projets actifs choisis par l'utilisateur, avec étape suivante.
4. Fenêtre de découverte : trois pistes éditorialisées maximum au premier écran, avec explication de leur pertinence.
5. Pied d'orientation : reprendre un projet, ouvrir le Carnet, gérer ses préférences.
### Interactions
- Choisir une intention ouvre un parcours contextualisé, sans lancer de lecture automatique.
- Saisir une demande affiche une reformulation et demande confirmation avant recherche.
- Chaque recommandation expose « Pourquoi cette piste ? » et « Ajuster mes découvertes ».
- Un bouton « Explorer sans personnalisation » reste accessible.
### États
Premier usage, retour avec projet actif, aucune suggestion, hors-ligne, compte protégé, préférence de personnalisation désactivée.

## Prototype B — CARTE DE RENCONTRE
### Composition
Une carte éditoriale décrit une personne, un savoir-faire, un atelier ou une expérience LIVE. Elle présente l'intention, ce qui sera possible, le format, la langue, les prérequis, les règles de participation et les preuves de confiance réellement disponibles.
### Interactions
- Observer sans rejoindre.
- Enregistrer dans le Carnet.
- Poser une question cadrée.
- Demander à rejoindre ou proposer une collaboration.
La demande n'est jamais envoyée avant confirmation; le refus et le retrait sont simples.

## Prototype C — ATELIER
### Composition
- Bandeau d'objectif et résultat attendu.
- Sillage d'étapes : cadrer, explorer, produire, relire, transmettre.
- Espace central de création adapté au type d'activité.
- Colonne participants et rôles, repliable.
- Ressources avec provenance et licences.
- Zone de décision avec historique et attribution consentie.
### Interactions
- Chaque participant peut contribuer selon son rôle et ses autorisations.
- Une proposition devient résultat seulement après validation requise.
- Les auteurs choisissent attribution, visibilité et licence.
- Quitter, mettre en pause ou clôturer n'entraîne pas de pénalité artificielle.

## Prototype D — SERVICES
### Composition
Parcours lisible en étapes :
1. Décrire le besoin.
2. Préciser le lieu, le calendrier et les contraintes strictement nécessaires.
3. Comparer les propositions sur périmètre, prix, disponibilité, conditions et éléments de confiance contrôlés.
4. Poser une question ou demander une clarification.
5. Accepter explicitement une offre.
6. Suivre la réalisation et les éventuels ajustements.
7. Confirmer, signaler un problème ou ouvrir un recours.
### Règles
- Les prix, frais, annulations et responsabilités sont visibles avant accord.
- Ne pas afficher « vérifié » sans contrôle réel, daté et traçable.
- Ne pas exposer les coordonnées privées avant le moment nécessaire et le consentement.
- Toute décision financière reste soumise aux contrôles backend et à l'approbation humaine appropriée.

## Prototype E — LIVE / STUDIO
### Avant le direct
L'hôte choisit l'intention, le format, les invités, les droits, la visibilité, les contrôles de participation et les options de modération.
### Pendant le direct
- Scène principale contextualisée, sans rail infini de miniatures.
- Participants disposés selon le format (atelier, musique, démonstration, transmission).
- Panneau de contribution : questions, ressources, propositions, co-création.
- Contrôles caméra/micro/partage, sous-titres, signalement et sortie toujours visibles.
- Les cadeaux éventuels ne modifient ni le classement ni le droit de parole.
### Studio immersif
Le créateur peut passer de caméra réelle à une scène 2D/2.5D/3D préparée, puis revenir à la caméra. Le détourage et la composition doivent être évalués sur les cheveux, mains, mouvements, éclairage, latence et appareils modestes. Fallback immédiat sur caméra réelle si la qualité se dégrade.
### Après le direct
L'hôte choisit ce qui est conservé, qui peut y accéder, les droits et la durée. Aucun enregistrement ou republication implicite.

## Prototype F — CARNET
Un espace privé regroupant projets, ressources, résultats et contributions. L'utilisateur contrôle visibilité, export, correction et suppression selon les obligations de conservation applicables. Aucune empreinte n'est publique par défaut.

## Principes de différenciation à éprouver
- Une navigation orientée intention et réalisation, plutôt que consommation continue.
- Des espaces de travail avec livrable possible, plutôt qu'une simple succession de contenus.
- Des preuves de confiance contextualisées et vérifiables.
- Des contributions attribuées par consentement.
- Des découvertes expliquées, diversifiées et réglables.
Ces principes constituent une hypothèse de produit; leur valeur doit être testée auprès d'utilisateurs.

## Plan de test prototype
### Entretiens et tâches
1. Nouvel utilisateur : trouver comment apprendre une compétence.
2. Créateur : démarrer un atelier et inviter un collaborateur.
3. Spectateur : rejoindre un LIVE comme observateur puis contribuer volontairement.
4. Hôte : basculer caméra réelle / scène immersive et revenir sans perte.
5. Client SERVICES : comparer deux offres et identifier prix, périmètre et recours.
6. Utilisateur : retrouver et contrôler une contribution dans le Carnet.
### Mesures
- Compréhension spontanée de la promesse et des libellés.
- Réussite des tâches, erreurs et demandes d'aide.
- Capacité à expliquer pourquoi une recommandation est proposée.
- Perception de contrôle, sécurité et pression.
- Accessibilité clavier/lecteur d'écran, contrastes et mouvement réduit.
- Temps de chargement, fluidité, mémoire et température sur appareils modestes.
- Reconnaissance de la grammaire visuelle sans logo, comparée à des interfaces de référence dans une revue anti-ressemblance.
### Critères de sortie
Aucune mise en production sur la seule base d'une maquette. Exiger revue UX, accessibilité, sécurité, conformité, droits des assets, tests multi-appareils et approbation produit humaine.

## Dépendances d'implémentation
- Frontend : composants design system, navigation, états et instrumentation.
- Backend : contrats d'intention, découverte, atelier, consentement, droits, services et LIVE.
- Médias : pipeline caméra, segmentation, rendu de scène, audio et fallback.
- Opérations : observabilité, signalements, modération, support, incidents et restauration.
Le frontend privé doit être inspecté et son mécanisme de Preview vérifié avant toute écriture. Ce document ne déclenche aucun build ni déploiement.
