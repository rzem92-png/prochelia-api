# BELYBUZ — Authentification, e-mails transactionnels et passkeys

## Décision fournisseur

Le fournisseur initial retenu est Brevo Transactional Email, via son API HTTPS. Le forfait gratuit annoncé est de 300 envois par jour. Ce quota est une limite de démarrage, pas une garantie de capacité ni de disponibilité. Le domaine expéditeur doit être vérifié et ses enregistrements SPF/DKIM/DMARC configurés avant l'envoi réel.

L'adaptateur `src/belybuz/auth-email-provider.js` est volontairement indépendant du cycle d'authentification. Il n'invente ni OTP ni jeton, ne persiste aucun secret et ne journalise pas la réponse fournisseur. Il échoue fermé si les paramètres ne sont pas présents.

Configuration Preview à créer dans le gestionnaire de secrets Cloudflare, sans mettre les valeurs dans Git :
- `AUTH_EMAIL_PROVIDER=brevo`
- `BREVO_API_KEY` (secret)
- `AUTH_EMAIL_FROM_EMAIL` (adresse d'un domaine vérifié)
- `AUTH_EMAIL_FROM_NAME=BELYBUZ`

La disponibilité de l'adaptateur ne prouve pas qu'un e-mail a été délivré. Il faudra vérifier les événements de livraison, rebond et blocage, puis tester le parcours réel sur une boîte externe. Prévoir une file de reprise, une clé d'idempotence interne, une limite par destinataire/IP et des alertes de quota avant la montée en charge. Aucun code de connexion ne doit être envoyé par SMS à la place du canal e-mail sans consentement et contrôle adapté.

## Parcours de compte à terminer

1. Première activation du compte fondateur : bootstrap à usage unique, défi envoyé à l'adresse choisie dans une procédure sécurisée, vérification, création atomique de l'utilisateur + organisation + adhésion OWNER, puis choix du mot de passe dans l'interface HTTPS. Ne jamais intégrer l'adresse du fondateur ou un mot de passe dans le dépôt.
2. Invitations : OWNER/MANAGER autorisés selon RBAC, rôle explicite (CLIENT, PROVIDER, SUPPORT, FINANCE, MANAGER), jeton à usage unique, expiration, révocation, acceptation après vérification e-mail. Une invitation ne peut jamais attribuer OWNER.
3. Vérification d'adresse, connexion MFA adaptative, récupération et changement de mot de passe, fermeture de toutes les sessions, liste/révocation par appareil et alertes de connexion inhabituelle.
4. Réponses anti-énumération identiques, limitation par compte/IP, délais progressifs, défis hachés, expiration courte, maximum de tentatives, invalidation après usage, journal d'audit append-only et aucun secret dans les logs.
5. Les pannes e-mail doivent bloquer activation/récupération avec un message clair, sans créer de compte incomplet ni contourner la vérification.

## Passkeys et biométrie multi-appareils

Employer le standard FIDO2/WebAuthn (passkeys), et non une intégration Face ID propriétaire. Le site demande une passkey au navigateur; l'OS ou le gestionnaire de clés déclenche Face ID/Touch ID, Windows Hello, empreinte Android, reconnaissance faciale sécurisée ou code de déverrouillage disponible. Le serveur ne reçoit jamais les empreintes, le modèle facial ou le code appareil : il stocke uniquement l'identifiant de credential, la clé publique, les compteurs/métadonnées nécessaires et vérifie les signatures.

Prévoir :
- inscription d'une ou plusieurs passkeys depuis les paramètres du compte, après réauthentification forte ;
- authentification passkey avec challenge aléatoire côté serveur, lié à l'origine et au RP ID, TTL court et usage unique ;
- validation stricte de l'origine, du RP ID, du challenge, du type d'algorithme, de la présence et vérification utilisateur, et des signatures ;
- sauvegarde/synchronisation par les gestionnaires compatibles, et possibilité d'une clé matérielle ;
- plusieurs appareils par compte, noms de périphériques modifiables, date de dernière utilisation et révocation ;
- parcours de secours par mot de passe + MFA e-mail, récupération contrôlée et notifications ; jamais de verrouillage définitif si un appareil est perdu ;
- HTTPS obligatoire, domaines de production et Preview distincts, association de domaine native pour les applications iOS/Android si elles sont livrées comme applications natives ;
- tests iOS Safari, iPadOS, Android Chrome (Pixel/Samsung/autres), macOS Safari/Chrome, Windows Hello et clés FIDO2. Détecter la capacité réelle du navigateur, ne pas déduire la biométrie de la marque ou du modèle.

## Périmètre BELYBUZ

Le même socle sert BELYBUZ SERVICES et BELYBUZ LIVE, mais chaque organisation, rôle, appareil, session, invitation et dossier doit rester cloisonné côté serveur. Les rôles OWNER, MANAGER, FINANCE, SUPPORT, CLIENT et PROVIDER sont des adhésions organisationnelles, pas des rôles globaux interchangeables. NEXUS SUPRA ne reçoit aucun droit d'authentification ou de dépense implicite.

## Dépendances et critères de sortie

- Intégrer les routes API et leur validation transactionnelle avec la migration de cycle de vie déjà préparée.
- Ajouter les routes BFF Pages en liste blanche et les écrans première activation, vérification, mot de passe oublié, reset, MFA, passkeys, gestion des appareils et invitations.
- Prévoir le mode application installée/PWA et les associations natives si des apps iOS/Android dédiées sont publiées.
- Tester les codes expirés, réutilisés, invalides, abus de tentatives, énumération, quotas, rebonds, indisponibilité du fournisseur, révocation de session, changement d'adresse, perte d'appareil, origine malveillante, replay WebAuthn, credential révoqué, séparation de deux organisations et accès inter-tenant.
- Recette sur Preview uniquement. Aucun déploiement Production, aucune migration distante, aucun paiement ni merge sans validation explicite et preuves E2E.

## État honnête

Cette branche ajoute uniquement l'adaptateur Brevo et ses tests unitaires, ainsi que cette spécification. Elle ne crée pas de compte fournisseur, ne configure aucun secret, n'envoie aucun e-mail réel, n'ajoute pas encore les routes d'activation ou WebAuthn et ne rend pas la connexion biométrique disponible. Ces étapes restent à implémenter et à tester avant ouverture aux utilisateurs.
