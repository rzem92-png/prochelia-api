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

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("TENANT_RESOURCE_DB_REQUIRED");
}

function validateIdentifier(value, code) {
  if (typeof value !== "string" || !IDENTIFIER.test(value)) throw new Error(code);
  return value;
}

function validateColumns(columns, requiredColumns = ["id", "tenant_id"]) {
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > MAX_COLUMNS ||
      columns.some(column => typeof column !== "string" || !IDENTIFIER.test(column) || column.startsWith("__tenant_")) ||
      new Set(columns).size !== columns.length || requiredColumns.some(required => !columns.includes(required))) {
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

function tenantAuthJoin(scopeTenantExpression) {
  return `
    JOIN sessions AS s
      ON s.id = ? AND s.user_id = ? AND s.expires_at > CURRENT_TIMESTAMP
    JOIN users AS u
      ON u.id = s.user_id AND u.status = 'active'
    JOIN tenant_session_context AS c
      ON c.session_id = s.id AND c.tenant_id = ${scopeTenantExpression}
    JOIN tenants AS t
      ON t.id = c.tenant_id AND t.status = 'ACTIVE'
    JOIN tenant_memberships AS m
      ON m.tenant_id = t.id AND m.user_id = s.user_id AND m.status = 'ACTIVE'
  `;
}

function buildTenantResourceSql(table, columns, list = false, roleCount = 0) {
  const projection = columns.map(column => `r."${column}"`).join(", ");
  const internal = `r.tenant_id AS "__tenant_id", t.id AS "__tenant_context_id", m.role AS "__tenant_role"`;
  const roleGuard = roleCount > 0 ? ` AND m.role IN (${Array(roleCount).fill("?").join(", ")})` : "";
  const cursorGuard = list
    ? ` AND (? = '' OR EXISTS (SELECT 1 FROM "${table}" AS cursor_r WHERE cursor_r.id = ? AND cursor_r.tenant_id = r.tenant_id))`
    : "";
  return `SELECT ${projection}, ${internal}
    FROM "${table}" AS r
    ${tenantAuthJoin("r.tenant_id")}
    WHERE ${list ? "r.id > ?" : "r.id = ?"}${roleGuard}${cursorGuard}
    ${list ? "ORDER BY r.id ASC LIMIT ?" : "LIMIT 2"}`;
}

function validateReturnedRow(row, columns, allowedRoles) {
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      typeof row.__tenant_id !== "string" || !row.__tenant_id ||
      typeof row.__tenant_context_id !== "string" || row.__tenant_context_id !== row.__tenant_id ||
      !ROLES.has(row.__tenant_role) ||
      typeof row.id !== "string" || !row.id ||
      (Object.hasOwn(row, "tenant_id") && row.tenant_id !== row.__tenant_id) ||
      columns.some(column => !Object.hasOwn(row, column))) {
    throw new Error("TENANT_RESOURCE_RESULT_INVALID");
  }
  if (allowedRoles && !allowedRoles.has(row.__tenant_role)) return null;
  const output = {};
  for (const column of columns) output[column] = row[column];
  return output;
}

async function queryTenantResources(db, sql, params, columns, allowedRoles, maxRows) {
  let result;
  try {
    result = await db.prepare(sql).bind(...params).all();
  } catch {
    throw new Error("TENANT_RESOURCE_QUERY_FAILED");
  }
  if (result?.success !== true || !Array.isArray(result.results) || result.results.length > maxRows) {
    throw new Error("TENANT_RESOURCE_QUERY_FAILED");
  }
  return result.results.map(row => validateReturnedRow(row, columns, allowedRoles));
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
  const sql = buildTenantResourceSql(table, columns, false, allowedRoles?.size ?? 0);
  const rows = await queryTenantResources(db, sql, [sessionId, userId, resourceId, ...(allowedRoles ?? [])], columns, allowedRoles, 1);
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
  const sql = buildTenantResourceSql(table, columns, true, allowedRoles?.size ?? 0);
  const rows = await queryTenantResources(db, sql, [sessionId, userId, cursor, ...(allowedRoles ?? []), cursor, cursor, limit + 1], columns, allowedRoles, limit + 1);
  if (rows.some(row => row === null)) return { items: [], nextCursor: null };
  const ids = new Set();
  for (const row of rows) {
    if (ids.has(row.id)) throw new Error("TENANT_RESOURCE_RESULT_INVALID");
    ids.add(row.id);
  }
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}


function buildTenantChildResourceSql(table, parentTable, parentIdColumn, parentKeyColumn, parentTenantColumn, columns, list = false, roleCount = 0) {
  const projection = columns.map(column => `r."${column}"`).join(", ");
  const internal = `p."${parentTenantColumn}" AS "__tenant_id", t.id AS "__tenant_context_id", m.role AS "__tenant_role"`;
  const parentJoin = `JOIN "${parentTable}" AS p ON p."${parentKeyColumn}" = r."${parentIdColumn}"`;
  const roleGuard = roleCount > 0 ? ` AND m.role IN (${Array(roleCount).fill("?").join(", ")})` : "";
  const cursorGuard = list
    ? ` AND (? = '' OR EXISTS (SELECT 1 FROM "${table}" AS cursor_r JOIN "${parentTable}" AS cursor_p ON cursor_p."${parentKeyColumn}" = cursor_r."${parentIdColumn}" WHERE cursor_r.id = ? AND cursor_p."${parentTenantColumn}" = p."${parentTenantColumn}"))`
    : "";
  return `SELECT ${projection}, ${internal}
    FROM "${table}" AS r
    ${parentJoin}
    ${tenantAuthJoin(`p."${parentTenantColumn}"`)}
    WHERE ${list ? "r.id > ?" : "r.id = ?"}${roleGuard}${cursorGuard}
    ${list ? "ORDER BY r.id ASC LIMIT ?" : "LIMIT 2"}`;
}

/**
 * Read a child resource whose tenant ownership is inherited from a parent row.
 * All relation/table/column names must be fixed by trusted route code; none
 * may be sourced from request data. The parent tenant is checked in the same
 * SELECT as the child read and the authenticated session/membership.
 */
export async function readTenantChildResource(db, {
  table, parentTable, parentIdColumn, parentKeyColumn = "id", parentTenantColumn = "tenant_id",
  resourceId, sessionId, userId, columns = ["id"], requiredRoles
} = {}) {
  requireDb(db);
  validateIdentifier(table, "TENANT_RESOURCE_TABLE_INVALID");
  validateIdentifier(parentTable, "TENANT_RESOURCE_PARENT_TABLE_INVALID");
  validateIdentifier(parentIdColumn, "TENANT_RESOURCE_PARENT_FK_INVALID");
  validateIdentifier(parentKeyColumn, "TENANT_RESOURCE_PARENT_KEY_INVALID");
  validateIdentifier(parentTenantColumn, "TENANT_RESOURCE_PARENT_TENANT_COLUMN_INVALID");
  validateColumns(columns, ["id"]);
  validateIdentity(sessionId, userId);
  validateResourceId(resourceId);
  const allowedRoles = validateRolePolicy(requiredRoles);
  const sql = buildTenantChildResourceSql(table, parentTable, parentIdColumn, parentKeyColumn, parentTenantColumn, columns, false, allowedRoles?.size ?? 0);
  const rows = await queryTenantResources(db, sql, [sessionId, userId, resourceId, ...(allowedRoles ?? [])], columns, allowedRoles, 1);
  return rows[0] ?? null;
}

/**
 * Bounded child-resource list with tenant scope inherited through its parent.
 * This prevents unscoped child IDs, joins, and pagination from leaking across
 * selected tenant boundaries.
 */
export async function listTenantChildResources(db, {
  table, parentTable, parentIdColumn, parentKeyColumn = "id", parentTenantColumn = "tenant_id",
  sessionId, userId, columns = ["id"], requiredRoles, limit = 20, cursor = ""
} = {}) {
  requireDb(db);
  validateIdentifier(table, "TENANT_RESOURCE_TABLE_INVALID");
  validateIdentifier(parentTable, "TENANT_RESOURCE_PARENT_TABLE_INVALID");
  validateIdentifier(parentIdColumn, "TENANT_RESOURCE_PARENT_FK_INVALID");
  validateIdentifier(parentKeyColumn, "TENANT_RESOURCE_PARENT_KEY_INVALID");
  validateIdentifier(parentTenantColumn, "TENANT_RESOURCE_PARENT_TENANT_COLUMN_INVALID");
  validateColumns(columns, ["id"]);
  validateIdentity(sessionId, userId);
  validatePageSize(limit);
  if (typeof cursor !== "string" || cursor.length > 128) throw new Error("TENANT_RESOURCE_CURSOR_INVALID");
  const allowedRoles = validateRolePolicy(requiredRoles);
  const sql = buildTenantChildResourceSql(table, parentTable, parentIdColumn, parentKeyColumn, parentTenantColumn, columns, true, allowedRoles?.size ?? 0);
  const rows = await queryTenantResources(db, sql, [sessionId, userId, cursor, ...(allowedRoles ?? []), cursor, cursor, limit + 1], columns, allowedRoles, limit + 1);
  if (rows.some(row => row === null)) return { items: [], nextCursor: null };
  const ids = new Set();
  for (const row of rows) {
    if (ids.has(row.id)) throw new Error("TENANT_RESOURCE_RESULT_INVALID");
    ids.add(row.id);
  }
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
