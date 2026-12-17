const MANAGEMENT_ROLES = new Set(["OWNER", "ADMIN", "MANAGER", "FINANCE", "READ_ONLY"]);

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

const VTC_OVERVIEW_SCHEMA = {
  vtc_operator_compliance: ["organization_id", "revtc_status", "revtc_valid_until", "professional_liability_expires_at"],
  vtc_operator_vigilance_checks: ["organization_id", "outcome"],
  vtc_driver_profiles: ["organization_id", "onboarding_status"],
  vtc_vehicles: ["organization_id", "status"],
  vtc_bookings: ["organization_id", "booking_status"]
};

async function vtcSchemaReady(DB) {
  try {
    const checks = await Promise.all(Object.entries(VTC_OVERVIEW_SCHEMA).map(async ([table, required]) => {
      const result = await DB.prepare(`PRAGMA table_info(${table})`).all();
      const columns = new Set((result?.results || []).map((row) => row.name));
      return required.every((column) => columns.has(column));
    }));
    return checks.every(Boolean);
  } catch {
    return false;
  }
}

/**
 * Read-only tenant overview. The tenant must come from resolveTenantContext;
 * never trust an organization identifier supplied only by the browser.
 */
export async function handleVtcRoute(request, env, tenant) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/vtc/overview") return null;
  if (request.method.toUpperCase() !== "GET") {
    return reply({ ok: false, error: "METHOD_NOT_ALLOWED", allow: ["GET"] }, 405);
  }
  if (!env?.DB?.prepare || !tenant?.id) {
    return reply({ ok: false, error: "TENANT_CONTEXT_REQUIRED" }, 403);
  }
  if (!MANAGEMENT_ROLES.has(String(tenant.role || "").toUpperCase())) {
    return reply({ ok: false, error: "FORBIDDEN" }, 403);
  }
  if (!(await vtcSchemaReady(env.DB))) {
    return reply({
      ok: false,
      error: "VTC_SCHEMA_UNAVAILABLE",
      read_enabled: false,
      write_enabled: false
    }, 503);
  }

  try {
    const counts = await env.DB.prepare(
      "SELECT " +
      "(SELECT COUNT(*) FROM vtc_driver_profiles WHERE organization_id = ?) AS drivers_total, " +
      "(SELECT COUNT(*) FROM vtc_driver_profiles WHERE organization_id = ? AND onboarding_status = 'PENDING') AS drivers_pending, " +
      "(SELECT COUNT(*) FROM vtc_driver_profiles WHERE organization_id = ? AND onboarding_status = 'APPROVED') AS drivers_approved, " +
      "(SELECT COUNT(*) FROM vtc_vehicles WHERE organization_id = ?) AS vehicles_total, " +
      "(SELECT COUNT(*) FROM vtc_vehicles WHERE organization_id = ? AND status = 'APPROVED') AS vehicles_approved, " +
      "(SELECT COUNT(*) FROM vtc_bookings WHERE organization_id = ?) AS bookings_total, " +
      "(SELECT COUNT(*) FROM vtc_bookings WHERE organization_id = ? AND booking_status IN ('REQUESTED','ACCEPTED','DRIVER_ARRIVING','IN_PROGRESS')) AS bookings_active, " +
      "(SELECT COUNT(*) FROM vtc_operator_vigilance_checks WHERE organization_id = ? AND outcome = 'PENDING') AS vigilance_pending, " +
      "(SELECT COUNT(*) FROM vtc_operator_vigilance_checks WHERE organization_id = ? AND outcome = 'FAIL') AS vigilance_failed"
    ).bind(
      tenant.id, tenant.id, tenant.id, tenant.id, tenant.id,
      tenant.id, tenant.id, tenant.id, tenant.id
    ).first();

    const compliance = await env.DB.prepare(
      "SELECT revtc_status, " +
      "CASE WHEN revtc_status = 'ACTIVE' AND revtc_valid_until >= date('now') THEN 1 ELSE 0 END AS revtc_valid, " +
      "CASE WHEN professional_liability_expires_at >= date('now') THEN 1 ELSE 0 END AS insurance_valid " +
      "FROM vtc_operator_compliance WHERE organization_id = ? LIMIT 1"
    ).bind(tenant.id).first();

    return reply({
      ok: true,
      mode: "READ_ONLY_TENANT_OVERVIEW",
      write_enabled: false,
      organization_id: tenant.id,
      summary: {
        drivers: {
          total: Number(counts?.drivers_total || 0),
          pending: Number(counts?.drivers_pending || 0),
          approved: Number(counts?.drivers_approved || 0)
        },
        vehicles: {
          total: Number(counts?.vehicles_total || 0),
          approved: Number(counts?.vehicles_approved || 0)
        },
        bookings: {
          total: Number(counts?.bookings_total || 0),
          active: Number(counts?.bookings_active || 0)
        },
        compliance: {
          operator_record: compliance ? "CONFIGURED" : "NOT_CONFIGURED",
          revtc_status: compliance?.revtc_status || "NOT_CONFIGURED",
          revtc_valid: Number(compliance?.revtc_valid || 0) === 1,
          insurance_valid: Number(compliance?.insurance_valid || 0) === 1,
          vigilance_pending: Number(counts?.vigilance_pending || 0),
          vigilance_failed: Number(counts?.vigilance_failed || 0)
        }
      }
    });
  } catch {
    return reply({ ok: false, error: "VTC_OVERVIEW_UNAVAILABLE" }, 503);
  }
}
