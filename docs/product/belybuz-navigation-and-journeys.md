# BELYBUZ — Architecture de navigation et de parcours
Statut : spécification produit, non implémentée dans le frontend.

## Navigation racine proposée
- BOUSSOLE : choisir une intention, retrouver ses cercles et reprendre un projet.
- DÉCOUVRIR : explorer des pistes finies, diversifiées et expliquées.
- ATELIER : espace de réalisation, collaboration et transmission.
- SERVICES : exprimer un besoin, comparer les propositions et suivre une intervention.
- LIVE : entrer dans une expérience en direct avec une intention claire.
- CARNET : retrouver ses projets, résultats et empreintes privées.

La navigation doit rester courte, cohérente et testée sur petit écran. Les libellés sont provisoires.

## Écran d'accueil — Boussole
1. Une question d'orientation non intrusive : « Qu'aimerais-tu faire émerger aujourd'hui ? »
2. Des intentions sous forme de cartes distinctes : apprendre, créer, résoudre, transmettre, collaborer, trouver un service.
3. Un espace « Reprendre le fil » pour les projets choisis par la personne.
4. Quelques découvertes éditorialisées et justifiées, avec possibilité d'explorer sans personnalisation.
5. Un accès clair aux préférences, à la confidentialité et à l'aide.

Aucun scroll infini par défaut. La page présente un point d'arrêt naturel.

## Fiche de découverte
- Pourquoi cette proposition apparaît.
- Ce que la personne pourra y faire ou apprendre.
- Niveau, langue, format, accessibilité et prérequis.
- Qui participe et selon quelles règles.
- Action principale explicite : observer, rejoindre, demander une rencontre ou enregistrer.
- Alternatives et contrôle « moins de propositions comme celle-ci ».

## Espace Atelier
- Intention et résultat attendu en tête.
- Participants, rôles et consentements visibles.
- Étapes courtes et état du projet.
- Contributions attribuées uniquement selon les choix des auteurs.
- Zone de ressources avec provenance et licences.
- Fin d'atelier : résultat, suite proposée ou clôture; aucune relance insistante.

## Parcours SERVICES
Besoin → précisions nécessaires → options admissibles → devis détaillé → consentement/accord → planification → intervention → validation → suivi/réclamation.
Chaque étape explique les données utilisées, les coûts, les responsabilités et les recours. Les vérifications de compétence, identité, assurance ou habilitation sont affichées seulement si elles ont été réellement contrôlées.

## Parcours LIVE
Intention → découverte → salle d'attente/consentement → session → contributions → résultat → transmission/archivage choisi.
Le créateur définit les règles et les droits. Les spectateurs contrôlent caméra, micro, notifications et participation. Les cadeaux ou paiements ne donnent pas de priorité algorithmique.

## États à concevoir pour chaque écran
Chargement, vide, erreur, hors-ligne, accès refusé, contenu supprimé, signalement, compte mineur/protégé le cas échéant, connexion faible, mode accessibilité, et retour après interruption. Chaque état doit proposer une sortie claire et non punitive.

## Design system à livrer côté frontend
Tokens sémantiques couleur/typographie/espacement/rayon/profondeur/mouvement; composants accessibles; variantes SERVICES/LIVE; états et erreurs; règles responsive; motion guidelines; tests visuels et de régression. Le dépôt frontend n'est pas modifié dans cette PR.

## Critères d'acceptation des prototypes
- Un utilisateur comprend l'action principale en moins de quelques secondes lors de tests qualitatifs, sans imposer de seuil comme vérité universelle.
- Le parcours peut être terminé et quitté à chaque étape.
- Navigation clavier et lecteur d'écran vérifiés.
- Mouvement réduit respecté.
- Contrastes et tailles de cible mesurés.
- Les explications de recommandation correspondent réellement aux facteurs utilisés.
- Les états d'erreur, de sécurité et de faible connectivité sont testés.
- Aucune ressemblance involontaire avec une interface concurrente n'est retenue sans revue comparative documentée.
