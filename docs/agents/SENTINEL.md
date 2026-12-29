# SENTINEL BELYBUZ — fondation défensive

## Statut
Cette PR fournit uniquement un contrat de permissions défensives et ses tests. SENTINEL n'est pas encore un agent déployé, ne surveille aucun système en continu et ne constitue pas un DPO, un juriste, un service SOC ni une certification de conformité.

## Principes de sécurité
- Refus par défaut ; Preview uniquement.
- Lecture limitée aux métadonnées GitHub des deux dépôts BELYBUZ autorisés et aux métadonnées/agrégats des Workers Preview explicitement listés.
- Frontend strictement en lecture seule.
- Aucun accès aux données clients, intervenants, paiements, dossiers, secrets, clés privées, journaux bruts ou exports métier.
- Aucune action sur Production, aucune fusion, aucun déploiement, aucune migration, aucun changement de permission ou de secret.
- Aucun remboursement, versement, transfert de fonds, verrouillage de compte ou modification de compte.
- Aucun engagement juridique, visa DPO ou certification de conformité par l'agent.
- Les seules écritures permises par la politique sont internes : création d'un constat de sécurité borné et ajout d'un événement d'audit. Elles ne sont pas encore raccordées à un stockage/runtime.

## Contrat de politique
Fichier : `src/sentinel/policy.js`.

Actions de lecture autorisées :
- `read_repository_metadata`
- `read_ci_status`
- `read_preview_worker_metadata`
- `read_preview_security_aggregates`

Actions internes prévues :
- `record_security_finding`
- `append_sentinel_audit_event`

Tout autre nom d'action est refusé. Les constats limitent sévérité, catégorie, longueur, références d'évidence et filtrent les motifs de secrets/données personnelles. Les événements d'audit n'acceptent pas de charge utile arbitraire.

## Limites et prochaines étapes
1. Cartographier les sources réellement disponibles et les limites de couverture, sans accès aux données métier.
2. Concevoir un runtime Preview isolé avec heartbeat, queue, reprise, kill switch et journal append-only.
3. Définir alerting/escalade humaine avec un fournisseur approuvé ; aucun canal d'alerte n'est connecté actuellement.
4. Ajouter tests d'isolation, injection de prompt, falsification d'évidence, rétention, reprise et restauration.
5. Obtenir revue indépendante cybersécurité, validation DPO/RGPD et avis juridique France/UE/Algérie.
6. Mesurer la disponibilité réelle avant toute affirmation H24/7.

Production reste NO-GO. Toute activation Preview, liaison de secrets, migration ou déploiement doit faire l'objet d'une autorisation distincte et d'une revue.


## Trusted runtime boundary for internal writes

A caller-supplied `actor: "sentinel"` field is not authentication and must never authorize a finding or audit write. `evaluateSentinelAction(input, trustedContext)` now requires the private runtime adapter to supply `trustedContext.authenticatedService === "sentinel-runtime"`; the context must be constructed only after authenticating the private service invocation and must never be copied from an HTTP request. Caller-controlled `actor` fields are rejected as unexpected input. This remains a policy contract: until the private adapter exists, there is no deployed or authenticated SENTINEL writer.


## Internal writes remain hard-disabled

The policy now uses a module-private `WeakSet` of trusted runtime capabilities. No capability factory or runtime adapter is exported or present, so even a caller-supplied object claiming `authenticatedService: "sentinel-runtime"` cannot authorize a finding or audit write. Internal writes therefore remain denied until a separately reviewed private adapter is implemented and can register an authenticated capability without accepting caller-controlled identity. This is intentionally fail-closed; the current tests assert that all plain-object claims are rejected.
