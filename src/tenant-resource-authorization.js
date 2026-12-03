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
const reflectApply = Reflect.apply;
const regexpTest = RegExp.prototype.test;
const arrayIsArray = Array.isArray;
const numberIsInteger = Number.isInteger;
const objectHasOwn = Object.hasOwn;
const objectGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const stringTrim = String.prototype.trim;
const stringStartsWith = String.prototype.startsWith;
const ROLES = ["OWNER", "ADMIN", "MANAGER", "BILLING", "MEMBER", "VIEWER"];

function hasRole(role) {
  for (let i = 0; i < ROLES.length; i++) if (ROLES[i] === role) return true;
  return false;
}

function containsValue(values, expected) {
  for (let i = 0; i < values.length; i++) if (values[i] === expected) return true;
  return false;
}
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_COLUMNS = 20;
const MAX_PAGE_SIZE = 50;

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("TENANT_RESOURCE_DB_REQUIRED");
}

function validateIdentifier(value, code) {
  if (typeof value !== "string" || !reflectApply(regexpTest, IDENTIFIER, [value])) throw new Error(code);
  return value;
}

function validateColumns(columns) {
  if (!arrayIsArray(columns) || columns.length < 2 || columns.length > MAX_COLUMNS) {
    throw new Error("TENANT_RESOURCE_COLUMNS_INVALID");
  }
  let hasId = false;
  let hasTenantId = false;
  for (let i = 0; i < columns.length; i++) {
    const column = columns[i];
    if (typeof column !== "string" ||
        !reflectApply(regexpTest, IDENTIFIER, [column]) ||
        reflectApply(stringStartsWith, column, ["__tenant_"]) ||
        containsValue(["__proto__", "prototype", "constructor"], column)) {
      throw new Error("TENANT_RESOURCE_COLUMNS_INVALID");
    }
    if (column === "id") hasId = true;
    if (column === "tenant_id") hasTenantId = true;
    for (let j = 0; j < i; j++) {
      if (columns[j] === column) throw new Error("TENANT_RESOURCE_COLUMNS_INVALID");
    }
  }
  if (!hasId || !hasTenantId) throw new Error("TENANT_RESOURCE_COLUMNS_INVALID");
  return columns;
}

function validateRolePolicy(requiredRoles) {
  if (requiredRoles === undefined) return null;
  if (!arrayIsArray(requiredRoles) || requiredRoles.length === 0) {
    throw new Error("TENANT_RESOURCE_ROLE_POLICY_INVALID");
  }
  const normalized = [];
  for (let i = 0; i < requiredRoles.length; i++) {
    const role = requiredRoles[i];
    if (typeof role !== "string" || !hasRole(role) || containsValue(normalized, role)) {
      throw new Error("TENANT_RESOURCE_ROLE_POLICY_INVALID");
    }
    normalized[normalized.length] = role;
  }
  return normalized;
}

function validateIdentity(sessionId, userId) {
  if (typeof sessionId !== "string" || !reflectApply(stringTrim, sessionId, []) || sessionId.length > 128 ||
      typeof userId !== "string" || !reflectApply(stringTrim, userId, []) || userId.length > 128) {
    throw new Error("TENANT_RESOURCE_AUTH_IDENTITY_REQUIRED");
  }
}

function validateResourceId(resourceId, code = "TENANT_RESOURCE_ID_REQUIRED") {
  if (typeof resourceId !== "string" || !reflectApply(stringTrim, resourceId, []) || resourceId.length > 128) throw new Error(code);
}

function validatePageSize(limit) {
  if (!numberIsInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) throw new Error("TENANT_RESOURCE_LIMIT_INVALID");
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
  let projection = "";
  for (let i = 0; i < columns.length; i++) projection += (i ? ", " : "") + 'r."' + columns[i] + '"';
  const internal = 't.id AS "__tenant_id", m.role AS "__tenant_role"';
  let roleGuard = "";
  if (allowedRoles) {
    let placeholders = "";
    for (let i = 0; i < allowedRoles.length; i++) placeholders += (i ? ", " : "") + "?";
    roleGuard = " AND m.role IN (" + placeholders + ")";
  }
  const cursorGuard = list ? ' AND (? = \'\' OR EXISTS (SELECT 1 FROM "' + table + '" AS cursor_r WHERE cursor_r.id = ? AND cursor_r.tenant_id = r.tenant_id))' : "";
  return "SELECT " + projection + ", " + internal + "\n    FROM \"" + table + "\" AS r\n    " + TENANT_AUTH_JOIN + "\n    WHERE " + (list ? "r.id > ?" : "r.id = ?") + roleGuard + cursorGuard + "\n    " + (list ? "ORDER BY r.id ASC LIMIT ?" : "LIMIT 1");
}

function readOwnDataProperty(object, key) {
  const descriptor = reflectApply(objectGetOwnPropertyDescriptor, Object, [object, key]);
  if (!descriptor || !objectHasOwn(descriptor, "value")) {
    throw new Error("TENANT_RESOURCE_RESULT_INVALID");
  }
  return descriptor.value;
}

function validateReturnedRow(row, columns) {
  try {
    if (!row || typeof row !== "object" || arrayIsArray(row)) {
      throw new Error("TENANT_RESOURCE_RESULT_INVALID");
    }
    const tenantId = readOwnDataProperty(row, "__tenant_id");
    const tenantRole = readOwnDataProperty(row, "__tenant_role");
    const id = readOwnDataProperty(row, "id");
    const rowTenantId = readOwnDataProperty(row, "tenant_id");
    if (typeof tenantId !== "string" || !tenantId ||
        !hasRole(tenantRole) ||
        typeof id !== "string" || !id ||
        typeof rowTenantId !== "string" || rowTenantId !== tenantId) {
      throw new Error("TENANT_RESOURCE_RESULT_INVALID");
    }
    const output = {};
    for (let i = 0; i < columns.length; i++) {
      output[columns[i]] = readOwnDataProperty(row, columns[i]);
    }
    return output;
  } catch {
    throw new Error("TENANT_RESOURCE_RESULT_INVALID");
  }
}

async function queryTenantResources(db, sql, params, columns, maxRows) {
  let result;
  try {
    const statement = db.prepare(sql);
    const bound = reflectApply(statement.bind, statement, params);
    result = await reflectApply(bound.all, bound, []);
  } catch {
    throw new Error("TENANT_RESOURCE_QUERY_FAILED");
  }
  let success;
  let results;
  try {
    success = readOwnDataProperty(result, "success");
    results = readOwnDataProperty(result, "results");
    if (success !== true || !arrayIsArray(results)) {
      throw new Error("TENANT_RESOURCE_QUERY_FAILED");
    }
    // Snapshot the array length through its own data descriptor. Reading
    // results.length directly can invoke a hostile Proxy get trap or observe
    // a changing value between the bound check and iteration.
    const resultCount = readOwnDataProperty(results, "length");
    if (!numberIsInteger(resultCount) || resultCount < 0 || resultCount > maxRows) {
      throw new Error("TENANT_RESOURCE_QUERY_FAILED");
    }
    const rows = [];
    for (let i = 0; i < resultCount; i++) {
      let row;
      try {
        row = readOwnDataProperty(results, String(i));
      } catch {
        throw new Error("TENANT_RESOURCE_QUERY_FAILED");
      }
      rows[rows.length] = validateReturnedRow(row, columns);
    }
    return rows;
  } catch (error) {
    if (error?.message === "TENANT_RESOURCE_QUERY_FAILED" ||
        error?.message === "TENANT_RESOURCE_RESULT_INVALID") throw error;
    throw new Error("TENANT_RESOURCE_QUERY_FAILED");
  }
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
  const params = [sessionId, userId, resourceId];
  if (allowedRoles) for (let i = 0; i < allowedRoles.length; i++) params[params.length] = allowedRoles[i];
  const rows = await queryTenantResources(db, sql, params, columns, 1);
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
  const params = [sessionId, userId, cursor];
  if (allowedRoles) for (let i = 0; i < allowedRoles.length; i++) params[params.length] = allowedRoles[i];
  params[params.length] = cursor;
  params[params.length] = cursor;
  params[params.length] = limit + 1;
  const rows = await queryTenantResources(db, sql, params, columns, limit + 1);
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < i; j++) {
      if (rows[j].id === rows[i].id) throw new Error("TENANT_RESOURCE_RESULT_INVALID");
    }
  }
  const hasMore = rows.length > limit;
  const items = [];
  const itemCount = hasMore ? limit : rows.length;
  for (let i = 0; i < itemCount; i++) items[items.length] = rows[i];
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
