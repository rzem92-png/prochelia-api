/**
 * Tenant-scoped resource reads for the candidate tenant foundation.
 *
 * The caller must pass session/user IDs from a verified authentication result.
 * The selected tenant and active membership are resolved inside the same SQL
 * statement as the resource read. Never pass a request-supplied tenant ID.
 *
 * This primitive is intentionally not wired to business routes yet: existing
 * production/preview resources do not have a reconciled tenant_id/backfill.
 */
const ROLES = new Set(["OWNER", "ADMIN", "MANAGER", "BILLING", "MEMBER", "VIEWER"]);
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_COLUMNS = 20;
const MAX_PAGE_SIZE = 50;
const RESERVED_COLUMNS = new Set(["__proto__", "prototype", "constructor"]);

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("TENANT_RESOURCE_DB_REQUIRED");
}

function validateIdentifier(value, code) {
  if (typeof value !== "string" || !IDENTIFIER.test(value)) throw new Error(code);
  return value;
}

function validateColumns(columns) {
  if (!Array.isArray(columns) || columns.length < 2 || columns.length > MAX_COLUMNS ||
      columns.some(column => typeof column !== "string" || !IDENTIFIER.test(column) || column.startsWith("__tenant_") || RESERVED_COLUMNS.has(column)) ||
      new Set(columns).size !== columns.length || !columns.includes("id") || !columns.includes("tenant_id")) {
    throw new Error("TENANT_RESOURCE_COLUMNS_INVALID");
  }
  return columns;
}

function validateRolePolicy(requiredRoles) {
  if (requiredRoles === undefined) return null;
  if (!Array.isArray(requiredRoles) || requiredRoles.length === 0 ||
      requiredRoles.some(role => typeof role !== "string" || !ROLES.has(role)) ||
      new Set(requiredRoles).size !== requiredRoles.length) {
    throw new Error("TENANT_RESOURCE_ROLE_POLICY_INVALID");
  }
  return new Set(requiredRoles);
}

function validateIdentity(sessionId, userId) {
  if (typeof sessionId !== "string" || !sessionId.trim() || sessionId.length > 128 ||
      typeof userId !== "string" || !userId.trim() || userId.length > 128) {
    throw new Error("TENANT_RESOURCE_AUTH_IDENTITY_REQUIRED");
  }
}

function validateResourceId(resourceId, code = "TENANT_RESOURCE_ID_REQUIRED") {
  if (typeof resourceId !== "string" || !resourceId.trim() || resourceId.length > 128) throw new Error(code);
}

function validatePageSize(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) throw new Error("TENANT_RESOURCE_LIMIT_INVALID");
}

const TENANT_AUTH_JOIN = `
  JOIN sessions AS s
    ON s.id = ? AND s.user_id = ? AND s.expires_at > CURRENT_TIMESTAMP
  JOIN users AS u
    ON u.id = s.user_id AND u.status = 'active'
  JOIN tenant_session_context AS c
    ON c.session_id = s.id AND c.tenant_id = r.tenant_id
  JOIN tenants AS t
    ON t.id = c.tenant_id AND t.status = 'ACTIVE'
  JOIN tenant_memberships AS m
    ON m.tenant_id = t.id AND m.user_id = s.user_id AND m.status = 'ACTIVE'
`;

function buildTenantResourceSql(table, columns, list = false, allowedRoles = null) {
  const projection = columns.map(column => 'r."' + column + '"' ).join(", ");
  const internal = 't.id AS "__tenant_id", m.role AS "__tenant_role"';
  const roleGuard = allowedRoles ? " AND m.role IN (" + Array.from(allowedRoles).map(() => "?").join(", ") + ")" : "";
  const cursorGuard = list ? ' AND (? = \'\' OR EXISTS (SELECT 1 FROM "' + table + '" AS cursor_r WHERE cursor_r.id = ? AND cursor_r.tenant_id = r.tenant_id))' : "";
  return "SELECT " + projection + ", " + internal + "\n    FROM \"" + table + "\" AS r\n    " + TENANT_AUTH_JOIN + "\n    WHERE " + (list ? "r.id > ?" : "r.id = ?") + roleGuard + cursorGuard + "\n    " + (list ? "ORDER BY r.id ASC LIMIT ?" : "LIMIT 1");
}

function validateReturnedRow(row, columns) {
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      typeof row.__tenant_id !== "string" || !row.__tenant_id ||
      !ROLES.has(row.__tenant_role) ||
      typeof row.id !== "string" || !row.id ||
      typeof row.tenant_id !== "string" || row.tenant_id !== row.__tenant_id ||
      columns.some(column => !Object.hasOwn(row, column))) {
    throw new Error("TENANT_RESOURCE_RESULT_INVALID");
  }
  const output = {};
  for (const column of columns) output[column] = row[column];
  return output;
}

async function queryTenantResources(db, sql, params, columns, maxRows) {
  let result;
  try {
    result = await db.prepare(sql).bind(...params).all();
  } catch {
    throw new Error("TENANT_RESOURCE_QUERY_FAILED");
  }
  if (result?.success !== true || !Array.isArray(result.results) || result.results.length > maxRows) {
    throw new Error("TENANT_RESOURCE_QUERY_FAILED");
  }
  return result.results.map(row => validateReturnedRow(row, columns));
}

/**
 * Read one resource by ID, scoped by the session's selected ACTIVE tenant and
 * active membership. Cross-tenant, missing, role-denied, stale-session and
 * unselected-context cases all return null (404-style, non-disclosing result).
 */
export async function readTenantResource(db, {
  table, resourceId, sessionId, userId, columns = ["id", "tenant_id"], requiredRoles
} = {}) {
  requireDb(db);
  validateIdentifier(table, "TENANT_RESOURCE_TABLE_INVALID");
  validateColumns(columns);
  validateIdentity(sessionId, userId);
  validateResourceId(resourceId);
  const allowedRoles = validateRolePolicy(requiredRoles);
  const sql = buildTenantResourceSql(table, columns, false, allowedRoles);
  const roleParams = allowedRoles ? [...allowedRoles] : [];
  const rows = await queryTenantResources(db, sql, [sessionId, userId, resourceId, ...roleParams], columns, 1);
  return rows[0] ?? null;
}

/**
 * Bounded, tenant-scoped list read with an ID cursor. A tenant context/membership
 * join is part of the SELECT; caller-supplied tenant IDs are not accepted.
 */
export async function listTenantResources(db, {
  table, sessionId, userId, columns = ["id", "tenant_id"], requiredRoles, limit = 20, cursor = ""
} = {}) {
  requireDb(db);
  validateIdentifier(table, "TENANT_RESOURCE_TABLE_INVALID");
  validateColumns(columns);
  validateIdentity(sessionId, userId);
  validatePageSize(limit);
  if (typeof cursor !== "string" || cursor.length > 128) throw new Error("TENANT_RESOURCE_CURSOR_INVALID");
  const allowedRoles = validateRolePolicy(requiredRoles);
  const sql = buildTenantResourceSql(table, columns, true, allowedRoles);
  const roleParams = allowedRoles ? [...allowedRoles] : [];
  const rows = await queryTenantResources(db, sql, [sessionId, userId, cursor, ...roleParams, cursor, cursor, limit + 1], columns, limit + 1);
  const ids = new Set();
  for (const row of rows) {
    if (ids.has(row.id)) throw new Error("TENANT_RESOURCE_RESULT_INVALID");
    ids.add(row.id);
  }
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
