# PROCHÉLIA — Cadrage produit et périmètre du premier lancement

**Statut :** proposition de cadrage produit — candidat de travail, non déployé.  
**Référence :** chantier BELYBUZ / PROCHÉLIA.  
**Règle de livraison :** un périmètre court, testable et réellement exploitable vaut mieux qu'une accumulation de modules déclarés « prêts ».

## 1. Vision et résultat attendu

PROCHÉLIA est une plateforme de mise en relation et de coordination de prestations de services. Elle doit permettre à un client de formuler un besoin, à un intervenant qualifié de recevoir et traiter une mission, et à l'équipe de gestion de superviser le parcours avec une traçabilité vérifiable.

Le premier objectif n'est pas de livrer toutes les ambitions de Nexus Supra. Il est de démontrer un parcours métier complet, fiable et mesurable, avec des droits correctement séparés et sans fausse confirmation d'une action.

**Résultat du premier pilote :** un client peut créer une demande, obtenir une proposition tarifaire calculée côté serveur, suivre son dossier, et une équipe habilitée peut vérifier les intervenants, affecter la mission, suivre son exécution et traiter les incidents. Les paiements réels restent désactivés tant que l'adaptateur PSP, le rapprochement et les contrôles financiers ne sont pas validés.

## 2. Cible et séquencement géographique

### Phase pilote
- Un périmètre opérationnel initial en France.
- Une seule devise et un seul jeu de règles métier activés pour le pilote.
- Paramétrage pays conçu pour être extensible, mais aucune règle fiscale ou contractuelle étrangère activée par simple configuration non vérifiée.

### Extension Algérie
- Préparer le modèle de données et les interfaces pour une extension internationale.
- Ne pas ouvrir les opérations algériennes avant validation locale des contrats, obligations d'immatriculation, fiscalité, facturation, données personnelles, paiements, transferts et gestion des litiges.
- France et Algérie ne doivent jamais partager implicitement les mêmes règles juridiques, fiscales ou de paiement.

## 3. Utilisateurs et responsabilités

| Profil | Capacités du premier pilote | Limites |
|---|---|---|
| Client particulier | Compte, profil, demande, devis, suivi, réclamation | Ne choisit ni ne modifie les identifiants internes des autres parties |
| Intervenant | Profil, justificatifs, disponibilités, consultation et traitement de ses missions | Pas d'accès aux dossiers d'autres intervenants |
| Entreprise cliente | Profil organisation, demandes et suivi de ses propres dossiers | Accès borné à l'organisation et aux missions dont le lien est prouvé |
| Gestionnaire / Gérante | Contrôle des profils, validation, affectation, supervision, traitement des incidents | Toute action sensible doit être autorisée, journalisée et vérifiable |
| Finance | Consultation et préparation des opérations autorisées | Aucun mouvement de fonds réel sans PSP et contrôles financiers validés |
| Support | Suivi des demandes et escalade | Le déclarant ne peut pas auto-certifier la résolution |

Les droits sont déterminés par la session authentifiée, les profils vérifiés et les relations en base. Les identifiants fournis par le navigateur ne constituent jamais une preuve d'appartenance.

## 4. Périmètre fonctionnel P0 — indispensable au pilote

1. **Identité et accès**
   - Inscription / connexion / déconnexion.
   - Gestion de session, expiration et révocation.
   - Rôles explicites et refus par défaut.
   - Récupération de compte sécurisée avant ouverture publique.

2. **Profils et qualification**
   - Profil client, intervenant et entreprise.
   - Documents requis selon le type de prestation.
   - États distincts : reçu, à vérifier, vérifié, refusé, expiré.
   - Seul un contrôle habilité peut faire passer un justificatif à « vérifié ».

3. **Catalogue et demande**
   - Catalogue initial limité à des prestations réellement opérables.
   - Formulaire de demande avec données minimales nécessaires.
   - Adresse et informations sensibles accessibles uniquement aux rôles qui en ont besoin.
   - Historique horodaté des changements.

4. **Prix et proposition**
   - Calcul exclusivement côté serveur à partir de politiques versionnées.
   - Montants en centimes entiers, devise explicite, détail des frais.
   - Devis daté, expirant et non modifiable par le navigateur.
   - Aucun prix final annoncé si les paramètres nécessaires sont absents.

5. **Mission et affectation**
   - Cycle de vie explicite : demande, qualification, proposition, confirmation, affectation, acceptation, en cours, terminée, annulée ou rejetée.
   - Transitions contrôlées côté serveur.
   - Affectation manuelle par un gestionnaire au lancement.
   - Disponibilité, compétence et justificatifs vérifiés avant affectation.
   - Preuve distincte de l'acceptation et de l'exécution.

6. **Suivi, support et qualité**
   - Historique de mission et notifications dont l'état d'envoi est réel.
   - Signalement, réclamation et escalade.
   - Une action mise en file d'attente n'est jamais présentée comme exécutée.
   - Clôture uniquement après preuve vérifiable et journalisée.

7. **Administration minimale**
   - Tableau de bord des demandes, missions, dossiers à vérifier et incidents.
   - Journal d'audit non modifiable par les utilisateurs ordinaires.
   - Recherche limitée par rôle et périmètre de tenant.
   - Export contrôlé des données nécessaires à l'exploitation.

## 5. Hors périmètre du premier pilote

Ces fonctions ne doivent pas retarder le premier parcours fiable :

- Paiements, remboursements et virements réels tant que le PSP et le cycle financier complet ne sont pas validés.
- Affectation automatique, replanification automatique ou résolution autonome de litiges.
- Comptabilité et fiscalité complètes, facturation légale multi-pays et TVA automatisée.
- Extension Algérie en exploitation.
- Tarification dynamique autonome, ajustement de marge sans approbation.
- Nexus Supra en qualité de décideur autonome sur les sujets financiers, juridiques, RH ou de sécurité.
- Application mobile native, programme de fidélité avancé, scoring automatisé et fonctionnalités marketing non indispensables.

Les composants déjà présents dans le dépôt sont des candidats techniques : leur présence dans le code ne signifie pas qu'ils sont intégrés, testés de bout en bout, conformes ou prêts à être activés.

## 6. Conditions de sécurité non négociables

- Isolation client / intervenant / entreprise / gestionnaire vérifiée sur chaque route et chaque requête de données.
- Contrôles d'autorisation côté serveur ; jamais de confiance dans un rôle ou un tenant transmis par le client.
- Validation des entrées, limites de taille, protection contre les abus et journalisation sans secrets ni données excessives.
- Secrets uniquement dans le gestionnaire de secrets, jamais dans le dépôt ou les journaux.
- Actions sensibles idempotentes, conditionnelles et auditables.
- Pas de mutation métier par un moteur générique non spécialisé.
- Pas de clôture d'un dossier sur la seule déclaration de l'auteur.
- Sauvegarde chiffrée, restauration testée sur environnement isolé et preuve d'intégrité avant toute migration risquée.
- Données personnelles minimisées, durées de conservation et droits des personnes documentés avant ouverture publique.
- Aucun déploiement ni aucune migration distante sur la seule base d'une compilation verte.

## 7. Paiements et comptabilité : frontière claire

Le premier pilote peut valider la demande, le devis et le parcours opérationnel sans encaisser. Les paiements ne seront ouverts qu'après validation de tous les éléments suivants :

1. PSP choisi et contrat / compte marchand vérifiés.
2. Adaptateur serveur avec vérification cryptographique des webhooks et protection anti-rejeu.
3. Paiement, capture, annulation, remboursement et versement couverts par des tests de bout en bout en sandbox.
4. Ledger en partie double, idempotence, rapprochement PSP et banque, gestion des écarts et audit.
5. Tests de concurrence, rejeu, panne partielle et reprise.
6. Validation des obligations réglementaires et contractuelles par les personnes compétentes.

Le module de grand livre candidat ne constitue pas à lui seul une comptabilité complète ni une autorisation d'encaisser.

## 8. Architecture et méthode de construction

- **Cloudflare Worker :** API métier et contrôles serveur.
- **D1 :** données relationnelles et migrations versionnées.
- **R2 :** documents et sauvegardes privés, chiffrés et soumis à politique de rétention.
- **GitHub Actions :** tests, validation des migrations et construction reproductible.
- **Stripe / autre PSP :** sandbox uniquement tant que les validations ne sont pas terminées.

Ordre de travail :
1. Cartographier les routes, tables, rôles, parcours et dépendances existants.
2. Définir les contrats d'API et les états métier canoniques.
3. Consolider le socle identité / tenant / profils.
4. Terminer un parcours demande → devis → mission → suivi.
5. Tester chaque parcours avec plusieurs tenants et des cas négatifs.
6. Préparer l'exploitation, la supervision, les sauvegardes et la reprise.
7. Ouvrir séparément les paiements après leur propre recette.

Une seule branche d'intégration contrôlée doit porter les changements du périmètre P0. Les PR anciennes empilées ne sont pas fusionnées automatiquement ; chaque changement doit être rebasé, dédoublonné et revu.

## 9. Critères d'acceptation du pilote

Le pilote n'est recevable que si tous les critères suivants sont démontrés :

- Un client ne peut pas lire ou modifier les données d'un autre client.
- Un intervenant ne peut accéder qu'à ses propres profils et missions autorisées.
- Une entreprise ne peut accéder qu'aux dossiers rattachés à son profil et à une relation métier vérifiée.
- Un gestionnaire peut contrôler et affecter une mission avec une piste d'audit.
- Un devis est reproductible à partir de la politique tarifaire enregistrée.
- Une mission ne peut pas passer à un état impossible ou être terminée sans preuve prévue.
- Les réclamations ne sont pas clôturées par une simple déclaration du demandeur.
- Les notifications indiquent correctement leur état : créée, en attente, envoyée ou en échec.
- Les migrations passent sur une copie isolée et la restauration a été testée.
- Les tests automatisés sont verts sur le SHA exact destiné à la revue.
- Une revue de sécurité indépendante ne relève aucun défaut P0/P1 non traité.
- Les responsables métier, juridique et protection des données ont validé le périmètre réellement exploité.

## 10. Indicateurs de réussite

- Taux de demandes complètes au premier envoi.
- Délai entre demande et première réponse.
- Délai de qualification d'un intervenant.
- Taux d'affectation réussie.
- Taux de missions terminées avec preuve conforme.
- Nombre de réclamations et délai de traitement.
- Taux d'échec des notifications.
- Nombre de défauts d'isolation ou d'autorisation : objectif zéro.
- Nombre d'incidents financiers non rapprochés : objectif zéro avant activation des paiements.

## 11. Décisions de cadrage retenues pour avancer

- Priorité à un pilote France, avec architecture préparée pour une extension Algérie distincte.
- Priorité à un parcours métier complet plutôt qu'à la multiplication des modules.
- Affectation et décisions sensibles manuelles au premier lancement.
- Paiements réels désactivés tant que le cycle PSP/ledger n'est pas validé.
- Nexus Supra agit d'abord comme assistant d'analyse, de détection et de recommandation ; il ne prend pas de décision irréversible sans autorisation humaine.
- La production reste NO-GO jusqu'à satisfaction de la recette et validation explicite.

## 12. Prochain lot technique à exécuter

1. Cartographier toutes les routes exposées et les classer par profil, tenant, données lues/écrites et niveau de risque.
2. Identifier les routes réellement nécessaires au parcours P0 et les routes à désactiver ou laisser en 503.
3. Établir la matrice de permissions et les tests négatifs croisés.
4. Vérifier la cohérence du modèle de mission et des transitions d'état.
5. Construire un parcours de test automatisé client → gestionnaire → intervenant → clôture vérifiée.
6. Faire valider les écarts avant toute activation externe.

**Aucune durée de livraison n'est promise par ce document.** La réduction du délai doit venir de la réduction du périmètre, de la suppression des doublons et de l'automatisation des tests, pas de la suppression des contrôles.
