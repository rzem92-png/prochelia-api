# NEXUS SUPRA CYBER SHIELD — gouvernance et périmètre préproduction

## Objectif
Défense technique de la plateforme contre brute force, credential stuffing, automatisation abusive et récidives. Ce dispositif est une sécurité privée de plateforme, pas un service de police et ne réalise aucune attribution d'identité.

## Ce qui est ajouté dans cette première tranche
- Liste de blocage IP à durée limitée (5 minutes à 24 heures), réservée au rôle administrateur.
- IP transformée en empreinte HMAC-SHA-256 avec le secret CYBER_SHIELD_HASH_KEY ; aucune IP brute n'est conservée dans les tables du module.
- Événements d'administration journalisés.
- Contrôle d'accès basé uniquement sur CF-Connecting-IP, jamais sur X-Forwarded-For non fiable.
- Pas de bannissement définitif ni de blocage automatique fondé sur la seule IP.
- Migration D1 explicite : aucun schéma créé automatiquement par le middleware.

## Conditions d'exploitation
1. Le Worker doit être servi derrière Cloudflare et le chemin d'entrée doit garantir l'authenticité de CF-Connecting-IP. Définir CYBER_SHIELD_ENABLED=true uniquement après migration et recette, et configurer CYBER_SHIELD_HASH_KEY comme secret fort.
2. Appliquer la migration uniquement sur une base Preview/staging après sauvegarde et vérification.
3. Tester IPv4/IPv6, absence d'en-tête fiable, IP partagée, expiration, révocation, contrôle RBAC, concurrence et comportement si D1 est indisponible.
4. Ajouter ensuite les signaux comportementaux multi-facteurs, alertes, interface d'investigation, procédure de contestation et purge automatique.
5. Ne jamais publier une règle WAF globale ou une liste de blocage sur la seule base d'un signal faible.

## Cadre juridique à valider
- RGPD : une adresse IP et une empreinte stable peuvent rester des données personnelles/pseudonymisées. Définir une base légale, finalités précises, information, accès restreint, sécurité, durée documentée, purge, exercice des droits et analyse d'impact si le risque le justifie.
- France : appliquer les recommandations CNIL/ANSSI sur la journalisation et la sécurité ; ne pas conserver les journaux indéfiniment.
- UE : si BELYBUZ relève du DSA comme service intermédiaire/plateforme, prévoir les motifs des décisions de restriction, les voies de recours et les mécanismes applicables au service.
- IA : le règlement européen sur l'IA s'applique progressivement. Toute décision automatisée qui affecte les utilisateurs doit être conçue avec transparence, supervision appropriée et examen des risques ; ce module n'utilise pas d'IA pour décider d'un bannissement définitif.
- International : aucune conformité universelle ne peut être promise. Avant ouverture d'un pays, vérifier droit local, transferts internationaux de données, conservation, notification d'incident, demandes des autorités et règles de sanctions.

## Durées et décisions
- Blocage IP manuel : 5 minutes à 24 heures, avec motif et expiration.
- Aucun blocage permanent IP.
- Sanction de compte durable : revue humaine, preuve documentée, notification et voie de contestation.
- Empreintes et événements : durée de conservation à fixer dans la politique de conservation avant production ; purge automatique obligatoire avant mise en service. La rotation de CYBER_SHIELD_HASH_KEY doit être planifiée, car elle invalide les empreintes existantes.

## Statut
Préproduction uniquement. Le code n'est pas une validation juridique, une certification, ni une preuve de conformité. Aucun déploiement, merge ou activation en production n'est autorisé par ce changement.
