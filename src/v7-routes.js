/// =====================================================
// PROCHÉLIA V7 - ROUTES ADDITIVES
// =====================================================
// Ces routes sont isolées.
// Elles ne remplacent aucune route existante.
// =====================================================

import { procheliaV7 } from "./v7.js";

export async function handleV7Route(
  request,
  env,
  path,
  auth = null
) {

  try {

    const method =
      request.method.toUpperCase();


    // =================================================
    // STATUT V7
    // =================================================

    if (
      path === "/api/v7/status" &&
      method === "GET"
    ) {

      return Response.json({

        ok: true,

        version:
          procheliaV7.version,

        module:
          "PROCHÉLIA V7",

        mode:
          "additif",

        destructif:
          false,

        status:
          "ready"

      });
    }


    // =================================================
    // CONTRÔLE E-MAIL
    // =================================================

    if (
      path === "/api/v7/check/email" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const valid =
        procheliaV7.isValidEmail(
          body.email
        );

      return Response.json(

        valid

          ? {
              ok: true,

              email:
                procheliaV7.normalizeEmail(
                  body.email
                )
            }

          : {
              ok: false,

              error:
                "E-mail invalide"
            },

        {
          status:
            valid
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE COMPTE
    // =================================================

    if (
      path === "/api/v7/check/account" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkAccount(
          body.account
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE PERMISSIONS
    // =================================================

    if (
      path === "/api/v7/check/permissions" &&
      method === "POST"
    ) {

      // Authorization must use the authenticated session, not caller-supplied role/permissions.
      if (!auth?.user) {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "UNAUTHENTICATED" },
          { status: 401 }
        );
      }
      if (auth.user.role !== "gerante") {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "FORBIDDEN" },
          { status: 403 }
        );
      }

      const body = await request.json();
      const result = procheliaV7.checkPermissions({
        role: auth.user.role,
        permission: body?.permission,
        permissions: {}
      });

      return Response.json(result, { status: result.ok ? 200 : 403 });
    }


    // =================================================
    // CONTRÔLE PROFIL INTERVENANT
    // =================================================

    if (
      path === "/api/v7/check/intervenant" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkIntervenantProfile(
          body.profile
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE DOCUMENT
    // =================================================

    if (
      path === "/api/v7/check/document" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkDocument(
          body.document
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE EXPIRATION
    // =================================================

    if (
      path === "/api/v7/check/expiration" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkExpiration(
          body.date
        );

      return Response.json({

        ok: true,

        version:
          procheliaV7.version,

        ...result

      });
    }


    // =================================================
    // CONTRÔLE TRANSPORT
    // =================================================

    if (
      path === "/api/v7/check/transport" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkTransport(
          body.profile
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE MISSION
    // =================================================

    if (
      path === "/api/v7/check/mission" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkMission(
          body.mission
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // TRANSITION DE STATUT
    // =================================================

    if (
      path === "/api/v7/check/mission-transition" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkMissionTransition(

          body.currentStatus,

          body.nextStatus

        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE DISPONIBILITÉ
    // =================================================

    if (
      path === "/api/v7/check/availability" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkAvailability(
          body
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE CONFLIT
    // =================================================

    if (
      path === "/api/v7/check/conflict" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkConflict(
          body
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 409
        }
      );
    }


    // =================================================
    // CONTRÔLE TARIFICATION
    // =================================================

    if (
      path === "/api/v7/check/pricing" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkPricing(
          body
        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // CONTRÔLE QR
    // =================================================

    if (path === "/api/v7/check/qr" && method === "POST") {
      return Response.json(
        { ok: false, version: procheliaV7.version, error: "QR_SIGNATURE_VERIFICATION_REQUIRED" },
        { status: 503 }
      );
    }

    // =================================================
    // CONTRÔLE PAIEMENT
    // =================================================

    if (path === "/api/v7/check/payment" && method === "POST") {
      return Response.json(
        { ok: false, version: procheliaV7.version, error: "PAYMENT_PROVIDER_VERIFICATION_REQUIRED" },
        { status: 503 }
      );
    }

    // =================================================
    // CALCUL FINANCIER
    // =================================================

    if (
      path === "/api/v7/finance/calculate" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.calculateFinance(
          body
        );

      return Response.json(
        result
      );
    }


    // =================================================
    // CONTRÔLE GLOBAL AVANT MISSION
    // =================================================

    if (path === "/api/v7/check/pre-mission" && method === "POST") {
      if (!auth?.user) {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "UNAUTHENTICATED" },
          { status: 401 }
        );
      }
      const body = await request.json();
      const result = procheliaV7.preMissionCheck(body);
      return Response.json(
        { ...result, missionAuthorized: false, advisoryOnly: true },
        { status: result.ok ? 200 : 400 }
      );
    }

    // =================================================
    // IDEMPOTENCE
    // =================================================

    if (
      path === "/api/v7/security/idempotency" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.checkIdempotency(

          body.idempotencyKey

        );

      return Response.json(

        result,

        {
          status:
            result.ok
              ? 200
              : 400
        }
      );
    }


    // =================================================
    // AUDIT
    // =================================================

    if (path === "/api/v7/security/audit" && method === "POST") {
      if (!auth?.user) {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "UNAUTHENTICATED" },
          { status: 401 }
        );
      }
      if (auth.user.role !== "gerante") {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "FORBIDDEN" },
          { status: 403 }
        );
      }
      if (!env?.DB) {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "AUDIT_STORAGE_UNAVAILABLE" },
          { status: 503 }
        );
      }

      const organizationId = String(
        request.headers.get("x-belybuz-organization-id") || ""
      ).trim();
      if (!organizationId || organizationId.length > 128) {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "ORGANIZATION_SCOPE_REQUIRED" },
          { status: 400 }
        );
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "INVALID_AUDIT_EVENT" },
          { status: 400 }
        );
      }
      const action = String(body?.action || "").trim().toUpperCase();
      const entityType = body?.entityType == null ? null : String(body.entityType).trim().toUpperCase();
      const entityId = body?.entityId == null ? null : String(body.entityId).trim();
      const result = String(body?.result || "OK").trim().toUpperCase();
      if (
        !/^[A-Z0-9_.:-]{1,80}$/.test(action) ||
        (entityType !== null && !/^[A-Z0-9_.:-]{1,80}$/.test(entityType)) ||
        (entityId !== null && (!entityId || entityId.length > 128)) ||
        !["OK", "DENIED", "ERROR"].includes(result)
      ) {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "INVALID_AUDIT_EVENT" },
          { status: 400 }
        );
      }

      try {
        const membership = await env.DB.prepare(
          "SELECT id FROM organization_memberships WHERE organization_id=? AND user_id=? AND status='active' AND lower(role) IN ('gerante','owner','admin') LIMIT 1"
        ).bind(organizationId, auth.user.id).first();
        if (!membership) {
          return Response.json(
            { ok: false, version: procheliaV7.version, error: "ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED" },
            { status: 403 }
          );
        }

        const auditId = crypto.randomUUID();
        const metadata = JSON.stringify({
          organization_id: organizationId,
          entity_type: entityType,
          entity_id: entityId
        });
        await env.DB.prepare(
          "INSERT INTO security_audit (id,event_type,mission_id,user_id,actor_role,result,metadata_json) VALUES (?,?,NULL,?,?,?,?)"
        ).bind(auditId, action, auth.user.id, auth.user.role, result, metadata).run();

        return Response.json({
          ok: true,
          version: procheliaV7.version,
          persisted: true,
          audit: {
            id: auditId,
            action,
            actorId: auth.user.id,
            actorRole: auth.user.role,
            organizationId,
            result
          }
        }, { status: 201 });
      } catch {
        return Response.json(
          { ok: false, version: procheliaV7.version, error: "AUDIT_PERSISTENCE_FAILED" },
          { status: 503 }
        );
      }
    }

    // =================================================
    // INDICATEURS STRATÉGIQUES
    // =================================================

    if (
      path === "/api/v7/strategy/indicators" &&
      method === "POST"
    ) {

      const body =
        await request.json();

      const result =
        procheliaV7.strategicIndicators(
          body
        );

      return Response.json({

        ok: true,

        version:
          procheliaV7.version,

        ...result

      });
    }


    // =================================================
    // AUCUNE ROUTE V7 CORRESPONDANTE
    // =================================================

    return null;

  } catch (error) {

    return Response.json(

      {
        ok: false,

        version:
          procheliaV7.version,

        error:
          error?.message ||
          "Erreur V7"
      },

      {
        status: 500
      }
    );
  }
}
