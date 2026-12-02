const REQUIRED_TABLES = [
  "accounting_entities",
  "accounting_accounts",
  "accounting_journals",
  "accounting_journal_lines"
];

const READ_ROLES = ["OWNER", "ADMIN", "MANAGER", "BILLING", "VIEWER"];
const WRITE_ROLES = ["OWNER", "ADMIN", "BILLING"];
const POST_ROLES = ["OWNER", "ADMIN"];
const ACCOUNT_TYPES = new Set(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"]);
const NORMAL_BALANCES = new Set(["DEBIT", "CREDIT"]);
const SOURCE_TYPES = new Set(["MANUAL", "ADJUSTMENT", "REVERSAL"]);

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function roleAllowed(auth, roles) {
  return Boolean(auth?.user?.id && roles.includes(String(auth?.tenant?.role || "").toUpperCase()));
}

function cleanText(value, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validCurrency(value) {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value);
}

function validCountry(value) {
  return typeof value === "string" && /^[A-Z]{2}$/.test(value);
}

async function boundedJson(request, maxBytes = 65536) {
  const declared = request.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    return { ok: false, tooLarge: true };
  }
  if (!request.body) return { ok: false, tooLarge: false };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, tooLarge: true };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, tooLarge: false };
    return { ok: true, value };
  } catch {
    return { ok: false, tooLarge: false };
  } finally {
    try { reader.releaseLock(); } catch {}
  }
}

export function validateJournalPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "INVALID_BODY" };
  const entityId = cleanText(body.entity_id, 128);
  const idempotencyKey = cleanText(body.idempotency_key, 200);
  const journalDate = body.journal_date;
  const currency = body.currency;
  const sourceType = String(body.source_type || "MANUAL").toUpperCase();
  const description = cleanText(body.description, 500);
  const sourceId = cleanText(body.source_id || idempotencyKey, 200);
  if (!entityId) return { ok: false, error: "ENTITY_ID_REQUIRED" };
  if (!idempotencyKey) return { ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" };
  if (!validIsoDate(journalDate)) return { ok: false, error: "JOURNAL_DATE_INVALID" };
  if (!validCurrency(currency)) return { ok: false, error: "CURRENCY_INVALID" };
  if (!SOURCE_TYPES.has(sourceType) || sourceType === "REVERSAL") return { ok: false, error: "SOURCE_TYPE_INVALID" };
  if (!sourceId) return { ok: false, error: "SOURCE_ID_REQUIRED" };
  if (!Array.isArray(body.lines) || body.lines.length < 2 || body.lines.length > 100) {
    return { ok: false, error: "JOURNAL_LINES_INVALID" };
  }
  const lines = [];
  let debit = 0;
  let credit = 0;
  for (const item of body.lines) {
    const accountId = cleanText(item?.account_id, 128);
    const side = String(item?.side || "").toUpperCase();
    const amount = item?.amount_cents;
    if (!accountId || !["DEBIT", "CREDIT"].includes(side) ||
        !Number.isSafeInteger(amount) || amount <= 0) {
      return { ok: false, error: "JOURNAL_LINE_INVALID" };
    }
    if (side === "DEBIT") debit += amount;
    else credit += amount;
    if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit)) {
      return { ok: false, error: "JOURNAL_TOTAL_OUT_OF_RANGE" };
    }
    lines.push({
      account_id: accountId,
      side,
      amount_cents: amount,
      currency,
      description: cleanText(item.description, 300) || null
    });
  }
  if (debit !== credit) return { ok: false, error: "JOURNAL_NOT_BALANCED", debit_cents: debit, credit_cents: credit };
  return {
    ok: true,
    value: { entityId, idempotencyKey, journalDate, currency, sourceType, sourceId, description, lines, debit, credit }
  };
}

export function validateAccountPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "INVALID_BODY" };
  const entityId = cleanText(body.entity_id, 128);
  const idempotencyKey = cleanText(body.idempotency_key, 200);
  const accountCode = cleanText(body.account_code, 40);
  const accountName = cleanText(body.account_name, 200);
  const accountType = String(body.account_type || "").toUpperCase();
  const normalBalance = String(body.normal_balance || "").toUpperCase();
  if (!entityId) return { ok: false, error: "ENTITY_ID_REQUIRED" };
  if (!idempotencyKey) return { ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" };
  if (!accountCode || !accountName) return { ok: false, error: "ACCOUNT_IDENTITY_REQUIRED" };
  if (!ACCOUNT_TYPES.has(accountType)) return { ok: false, error: "ACCOUNT_TYPE_INVALID" };
  if (!NORMAL_BALANCES.has(normalBalance)) return { ok: false, error: "NORMAL_BALANCE_INVALID" };
  return { ok: true, value: { entityId, idempotencyKey, accountCode, accountName, accountType, normalBalance } };
}

async function deterministicId(prefix, input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
  return prefix + hex.slice(0, 32);
}

async function schemaReadiness(env) {
  if (!env?.DB?.prepare || typeof env.DB.batch !== "function") {
    return { ok: false, response: reply({ ok: false, error: "ACCOUNTING_DATABASE_UNAVAILABLE", write_enabled: false }, 503) };
  }
  try {
    const result = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?,?,?)"
    ).bind(...REQUIRED_TABLES).all();
    if (result?.success !== true || !Array.isArray(result.results) ||
        result.results.some(row => !row || typeof row.name !== "string" || !REQUIRED_TABLES.includes(row.name))) {
      return { ok: false, response: reply({ ok: false, error: "ACCOUNTING_SCHEMA_UNAVAILABLE", write_enabled: false }, 503) };
    }
    const found = new Set(result.results.map(row => row.name));
    const missing = REQUIRED_TABLES.filter(name => !found.has(name));
    if (missing.length) {
      return { ok: false, response: reply({
        ok: false, error: "ACCOUNTING_SCHEMA_NOT_MIGRATED", missing, write_enabled: false
      }, 503) };
    }
    return { ok: true };
  } catch {
    return { ok: false, response: reply({ ok: false, error: "ACCOUNTING_SCHEMA_UNAVAILABLE", write_enabled: false }, 503) };
  }
}

async function getEntity(env, tenantId, entityId) {
  return env.DB.prepare(
    "SELECT id,tenant_id,legal_name,country_code,base_currency,status,created_at,updated_at FROM accounting_entities WHERE id=? AND tenant_id=? LIMIT 1"
  ).bind(entityId, tenantId).first();
}

function publicEntityRow(entity) {
  return {
    id: entity.id,
    legal_name: entity.legal_name,
    country_code: entity.country_code,
    base_currency: entity.base_currency,
    status: entity.status,
    created_at: entity.created_at,
    updated_at: entity.updated_at
  };
}

async function requireEntity(env, tenantId, entityId) {
  const entity = await getEntity(env, tenantId, entityId);
  if (!entity) return { ok: false, response: reply({ ok: false, error: "ACCOUNTING_ENTITY_NOT_FOUND" }, 404) };
  if (entity.status !== "ACTIVE") return { ok: false, response: reply({ ok: false, error: "ACCOUNTING_ENTITY_INACTIVE" }, 409) };
  return { ok: true, entity };
}

async function listEntities(env, tenantId) {
  try {
    const result = await env.DB.prepare(
      "SELECT id,legal_name,country_code,base_currency,status,created_at,updated_at FROM accounting_entities WHERE tenant_id=? ORDER BY legal_name,id LIMIT 100"
    ).bind(tenantId).all();
    if (result?.success !== true || !Array.isArray(result.results) ||
        result.results.some(row => !row || typeof row.id !== "string" || !row.id ||
          typeof row.legal_name !== "string" || typeof row.country_code !== "string" ||
          typeof row.base_currency !== "string" || !validCurrency(row.base_currency) ||
          !["ACTIVE", "SUSPENDED", "CLOSED"].includes(row.status))) {
      return reply({ ok: false, error: "ACCOUNTING_ENTITIES_UNAVAILABLE" }, 503);
    }
    return reply({ ok: true, entities: result.results });
  } catch {
    return reply({ ok: false, error: "ACCOUNTING_ENTITIES_UNAVAILABLE" }, 503);
  }
}

async function createEntity(request, env, auth) {
  if (!roleAllowed(auth, ["OWNER", "ADMIN"])) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const parsed = await boundedJson(request, 8192);
  if (!parsed.ok) return reply({ ok: false, error: parsed.tooLarge ? "BODY_TOO_LARGE" : "INVALID_JSON" }, parsed.tooLarge ? 413 : 400);
  const body = parsed.value;
  const legalName = cleanText(body.legal_name, 200);
  const countryCode = body.country_code;
  const baseCurrency = body.base_currency;
  const idempotencyKey = cleanText(body.idempotency_key, 200);
  if (legalName.length < 2) return reply({ ok: false, error: "LEGAL_NAME_REQUIRED" }, 400);
  if (!validCountry(countryCode)) return reply({ ok: false, error: "COUNTRY_CODE_INVALID" }, 400);
  if (!validCurrency(baseCurrency)) return reply({ ok: false, error: "BASE_CURRENCY_INVALID" }, 400);
  if (!idempotencyKey) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);
  const tenantId = auth.tenant.id;
  const id = await deterministicId("acctent_", tenantId + "\0" + idempotencyKey);
  const existing = await getEntity(env, tenantId, id);
  if (existing) {
    const same = existing.id === id && existing.tenant_id === tenantId &&
      existing.legal_name === legalName && existing.country_code === countryCode &&
      existing.base_currency === baseCurrency &&
      ["ACTIVE", "SUSPENDED", "CLOSED"].includes(existing.status);
    return same
      ? reply({ ok: true, entity: publicEntityRow(existing), idempotent_replay: true })
      : reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
  }
  try {
    const inserted = await env.DB.prepare(
      "INSERT INTO accounting_entities(id,tenant_id,legal_name,country_code,base_currency,status) VALUES(?,?,?,?,?,'ACTIVE')"
    ).bind(id, tenantId, legalName, countryCode, baseCurrency).run();
    if (inserted?.success !== true || Number(inserted?.meta?.changes || 0) !== 1) {
      return reply({ ok: false, error: "ACCOUNTING_ENTITY_CREATE_UNCONFIRMED", write_enabled: false }, 503);
    }
    const entity = await getEntity(env, tenantId, id);
    if (!entity || entity.id !== id || entity.tenant_id !== tenantId ||
        entity.legal_name !== legalName || entity.country_code !== countryCode ||
        entity.base_currency !== baseCurrency || entity.status !== "ACTIVE") {
      return reply({ ok: false, error: "ACCOUNTING_ENTITY_CREATE_READBACK_UNAVAILABLE", write_enabled: false }, 503);
    }
    return reply({ ok: true, entity: publicEntityRow(entity), idempotent_replay: false }, 201);
  } catch {
    // INSERT and readback failures can have an ambiguous persisted outcome.
    // The caller must retry with the same idempotency key for reconciliation.
    return reply({ ok: false, error: "ACCOUNTING_ENTITY_CREATE_UNCONFIRMED", write_enabled: false }, 503);
  }
}

async function listAccounts(request, env, auth) {
  if (!roleAllowed(auth, READ_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const url = new URL(request.url);
  const entityId = cleanText(url.searchParams.get("entity_id"), 128);
  if (!entityId) return reply({ ok: false, error: "ENTITY_ID_REQUIRED" }, 400);
  const entity = await requireEntity(env, auth.tenant.id, entityId);
  if (!entity.ok) return entity.response;
  try {
    const result = await env.DB.prepare(
      "SELECT id,entity_id,account_code,account_name,account_type,normal_balance,is_active,created_at FROM accounting_accounts WHERE tenant_id=? AND entity_id=? ORDER BY account_code,id LIMIT 500"
    ).bind(auth.tenant.id, entityId).all();
    if (result?.success !== true || !Array.isArray(result.results) ||
        result.results.some(row => !row || typeof row.id !== "string" || !row.id ||
          row.entity_id !== entityId || typeof row.account_code !== "string" ||
          typeof row.account_name !== "string" || !ACCOUNT_TYPES.has(row.account_type) ||
          !NORMAL_BALANCES.has(row.normal_balance) || !Number.isSafeInteger(row.is_active) ||
          ![0, 1].includes(row.is_active))) {
      return reply({ ok: false, error: "ACCOUNTING_ACCOUNTS_UNAVAILABLE" }, 503);
    }
    return reply({ ok: true, accounts: result.results });
  } catch {
    return reply({ ok: false, error: "ACCOUNTING_ACCOUNTS_UNAVAILABLE" }, 503);
  }
}

async function createAccount(request, env, auth) {
  if (!roleAllowed(auth, WRITE_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const parsed = await boundedJson(request, 8192);
  if (!parsed.ok) return reply({ ok: false, error: parsed.tooLarge ? "BODY_TOO_LARGE" : "INVALID_JSON" }, parsed.tooLarge ? 413 : 400);
  const validated = validateAccountPayload(parsed.value);
  if (!validated.ok) return reply({ ok: false, error: validated.error }, 400);
  const v = validated.value;
  const entity = await requireEntity(env, auth.tenant.id, v.entityId);
  if (!entity.ok) return entity.response;
  const id = await deterministicId("acctacc_", auth.tenant.id + "\0" + v.entityId + "\0" + v.idempotencyKey);
  const existing = await env.DB.prepare(
    "SELECT id,entity_id,account_code,account_name,account_type,normal_balance,is_active FROM accounting_accounts WHERE id=? AND tenant_id=? LIMIT 1"
  ).bind(id, auth.tenant.id).first();
  if (existing) {
    const same = existing.id === id && existing.entity_id === v.entityId && existing.is_active === 1 &&
      existing.account_code === v.accountCode && existing.account_name === v.accountName &&
      existing.account_type === v.accountType && existing.normal_balance === v.normalBalance;
    return same ? reply({ ok: true, account: {
      id: existing.id, entity_id: existing.entity_id, account_code: existing.account_code,
      account_name: existing.account_name, account_type: existing.account_type,
      normal_balance: existing.normal_balance, is_active: existing.is_active
    }, idempotent_replay: true }) :
      reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
  }
  try {
    const inserted = await env.DB.prepare(
      "INSERT INTO accounting_accounts(id,tenant_id,entity_id,account_code,account_name,account_type,normal_balance,is_active) VALUES(?,?,?,?,?,?,?,1)"
    ).bind(id, auth.tenant.id, v.entityId, v.accountCode, v.accountName, v.accountType, v.normalBalance).run();
    if (inserted?.success !== true || Number(inserted?.meta?.changes || 0) !== 1) {
      return reply({ ok: false, error: "ACCOUNTING_ACCOUNT_CREATE_UNCONFIRMED", write_enabled: false }, 503);
    }
    const account = await env.DB.prepare(
      "SELECT id,tenant_id,entity_id,account_code,account_name,account_type,normal_balance,is_active FROM accounting_accounts WHERE id=? AND tenant_id=? AND entity_id=? LIMIT 1"
    ).bind(id, auth.tenant.id, v.entityId).first();
    if (!account || account.id !== id || account.tenant_id !== auth.tenant.id ||
        account.entity_id !== v.entityId || account.account_code !== v.accountCode ||
        account.account_name !== v.accountName || account.account_type !== v.accountType ||
        account.normal_balance !== v.normalBalance || account.is_active !== 1) {
      return reply({ ok: false, error: "ACCOUNTING_ACCOUNT_CREATE_READBACK_UNAVAILABLE", write_enabled: false }, 503);
    }
    return reply({ ok: true, account: {
      id: account.id, entity_id: account.entity_id, account_code: account.account_code,
      account_name: account.account_name, account_type: account.account_type,
      normal_balance: account.normal_balance, is_active: account.is_active
    }, idempotent_replay: false }, 201);
  } catch {
    // The insert or readback may have an ambiguous outcome; never classify an
    // unverified database failure as a definite uniqueness conflict.
    return reply({ ok: false, error: "ACCOUNTING_ACCOUNT_CREATE_UNCONFIRMED", write_enabled: false }, 503);
  }
}

async function accountRowsForLines(env, tenantId, entityId, lines) {
  const ids = [...new Set(lines.map(line => line.account_id))];
  const expected = new Set(ids);
  const placeholders = ids.map(() => "?").join(",");
  let result;
  try {
    result = await env.DB.prepare(
      `SELECT id,is_active FROM accounting_accounts WHERE tenant_id=? AND entity_id=? AND id IN (${placeholders})`
    ).bind(tenantId, entityId, ...ids).all();
  } catch {
    return { ok: false, error: "ACCOUNT_LOOKUP_UNAVAILABLE", status: 503 };
  }
  if (result?.success !== true || !Array.isArray(result.results) ||
      result.results.some(row => !row || typeof row.id !== "string" ||
        !expected.has(row.id) || !Number.isSafeInteger(row.is_active) ||
        ![0, 1].includes(row.is_active)) ||
      new Set(result.results.map(row => row.id)).size !== result.results.length) {
    return { ok: false, error: "ACCOUNT_LOOKUP_UNAVAILABLE", status: 503 };
  }
  const rows = result.results;
  if (rows.length !== ids.length) return { ok: false, error: "ACCOUNT_NOT_FOUND_OR_TENANT_MISMATCH", status: 409 };
  if (rows.some(row => row.is_active !== 1)) return { ok: false, error: "ACCOUNT_INACTIVE", status: 409 };
  return { ok: true };
}

function batchWritesConfirmed(results, expectedCount) {
  return Array.isArray(results) && results.length === expectedCount &&
    results.every(result => result && typeof result === "object" &&
      result.success === true && Number.isSafeInteger(result.meta?.changes) &&
      result.meta.changes === 1);
}

async function findJournalByIdempotency(env, tenantId, key) {
  return env.DB.prepare(
    "SELECT * FROM accounting_journals WHERE tenant_id=? AND idempotency_key=? LIMIT 1"
  ).bind(tenantId, key).first();
}

async function getJournal(env, tenantId, journalId) {
  return env.DB.prepare(
    "SELECT * FROM accounting_journals WHERE id=? AND tenant_id=? LIMIT 1"
  ).bind(journalId, tenantId).first();
}

// Public journal responses intentionally omit tenant IDs, idempotency tokens and
// source-system references. Those values remain server-side for authorization,
// replay detection and reconciliation.
function publicJournalRow(journal) {
  return {
    id: journal.id,
    entity_id: journal.entity_id,
    journal_code: journal.journal_code,
    journal_date: journal.journal_date,
    currency: journal.currency,
    source_type: journal.source_type,
    description: journal.description,
    status: journal.status,
    created_by: journal.created_by,
    created_at: journal.created_at,
    posted_by: journal.posted_by,
    posted_at: journal.posted_at,
    reversal_of_journal_id: journal.reversal_of_journal_id
  };
}

async function getJournalLines(env, tenantId, journalId, entityId = null) {
  const result = await env.DB.prepare(
    "SELECT id,journal_id,tenant_id,entity_id,account_id,line_number,side,amount_cents,currency,description FROM accounting_journal_lines WHERE journal_id=? AND tenant_id=? ORDER BY line_number"
  ).bind(journalId, tenantId).all();
  if (result?.success !== true || !Array.isArray(result.results) ||
      result.results.length < 2 || result.results.length > 100) {
    throw new Error("ACCOUNTING_JOURNAL_LINES_UNAVAILABLE");
  }
  const ids = new Set();
  const lineNumbers = new Set();
  for (let index = 0; index < result.results.length; index++) {
    const row = result.results[index];
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        typeof row.id !== "string" || !row.id || ids.has(row.id) ||
        row.journal_id !== journalId || row.tenant_id !== tenantId ||
        typeof row.entity_id !== "string" || (entityId !== null && row.entity_id !== entityId) ||
        typeof row.account_id !== "string" || !row.account_id ||
        !Number.isSafeInteger(row.line_number) || row.line_number !== index + 1 || lineNumbers.has(row.line_number) ||
        !["DEBIT", "CREDIT"].includes(row.side) ||
        !Number.isSafeInteger(row.amount_cents) || row.amount_cents <= 0 ||
        !validCurrency(row.currency) ||
        (row.description !== null && typeof row.description !== "string")) {
      throw new Error("ACCOUNTING_JOURNAL_LINES_UNAVAILABLE");
    }
    ids.add(row.id);
    lineNumbers.add(row.line_number);
  }
  return result.results;
}

// Reversal creation/replay is financially sensitive: unlike ordinary display
// reads, it must never treat an unsuccessful or partial D1 result as a valid
// empty/short line set. Validate the complete immutable posted source before
// deriving or acknowledging an inverse journal.
async function getJournalLinesForReversal(env, tenantId, journal) {
  let result;
  try {
    result = await env.DB.prepare(
      "SELECT id,journal_id,tenant_id,entity_id,account_id,line_number,side,amount_cents,currency,description FROM accounting_journal_lines WHERE journal_id=? AND tenant_id=? ORDER BY line_number"
    ).bind(journal.id, tenantId).all();
  } catch {
    throw new Error("REVERSAL_LINES_UNAVAILABLE");
  }
  if (result?.success !== true || !Array.isArray(result.results) ||
      result.results.length < 2 || result.results.length > 100) {
    throw new Error("REVERSAL_LINES_UNAVAILABLE");
  }
  const ids = new Set();
  for (let index = 0; index < result.results.length; index++) {
    const line = result.results[index];
    if (!line || typeof line !== "object" || Array.isArray(line) ||
        typeof line.id !== "string" || !line.id || ids.has(line.id) ||
        line.journal_id !== journal.id ||
        line.tenant_id !== tenantId ||
        line.entity_id !== journal.entity_id ||
        typeof line.account_id !== "string" || !line.account_id ||
        !Number.isSafeInteger(line.line_number) || line.line_number !== index + 1 ||
        !["DEBIT", "CREDIT"].includes(line.side) ||
        !Number.isSafeInteger(line.amount_cents) || line.amount_cents <= 0 ||
        line.currency !== journal.currency ||
        (line.description !== null && typeof line.description !== "string")) {
      throw new Error("REVERSAL_LINES_UNAVAILABLE");
    }
    ids.add(line.id);
  }
  return result.results;
}

async function sameJournalPayload(env, tenantId, existing, value) {
  const lines = await getJournalLines(env, tenantId, existing.id, value.entityId);
  const sameHeader = existing.entity_id === value.entityId &&
    existing.journal_date === value.journalDate && existing.currency === value.currency &&
    existing.source_type === value.sourceType && existing.source_id === value.sourceId &&
    (existing.description || "") === value.description;
  const sameLines = lines.length === value.lines.length && lines.every((line, i) =>
    line.entity_id === value.entityId && line.account_id === value.lines[i].account_id &&
    line.side === value.lines[i].side && line.amount_cents === value.lines[i].amount_cents &&
    line.currency === value.currency && (line.description || "") === (value.lines[i].description || "")
  );
  return sameHeader && sameLines;
}

async function createJournal(request, env, auth) {
  if (!roleAllowed(auth, WRITE_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const parsed = await boundedJson(request, 65536);
  if (!parsed.ok) return reply({ ok: false, error: parsed.tooLarge ? "BODY_TOO_LARGE" : "INVALID_JSON" }, parsed.tooLarge ? 413 : 400);
  const validated = validateJournalPayload(parsed.value);
  if (!validated.ok) return reply({ ok: false, error: validated.error, ...(validated.debit_cents !== undefined ? { debit_cents: validated.debit_cents, credit_cents: validated.credit_cents } : {}) }, 400);
  const v = validated.value;
  const tenantId = auth.tenant.id;
  const entity = await requireEntity(env, tenantId, v.entityId);
  if (!entity.ok) return entity.response;
  if (entity.entity.base_currency !== v.currency) {
    return reply({ ok: false, error: "FOREIGN_CURRENCY_REQUIRES_APPROVED_FX_MODULE" }, 409);
  }
  const accounts = await accountRowsForLines(env, tenantId, v.entityId, v.lines);
  if (!accounts.ok) return reply({ ok: false, error: accounts.error }, accounts.status || 409);
  const existing = await findJournalByIdempotency(env, tenantId, v.idempotencyKey);
  if (existing) {
    if (await sameJournalPayload(env, tenantId, existing, v)) {
      return reply({ ok: true, journal: publicJournalRow(existing), idempotent_replay: true });
    }
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
  }
  const journalId = crypto.randomUUID();
  const statements = [
    env.DB.prepare(
      "INSERT INTO accounting_journals(id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,description,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,'DRAFT',?)"
    ).bind(journalId, tenantId, v.entityId, v.sourceType, v.journalDate, v.currency, v.sourceType, v.sourceId, v.idempotencyKey, v.description || null, auth.user.id)
  ];
  for (let i = 0; i < v.lines.length; i++) {
    const line = v.lines[i];
    statements.push(env.DB.prepare(
      "INSERT INTO accounting_journal_lines(id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency,description) VALUES(?,?,?,?,?,?,?,?,?,?)"
    ).bind(crypto.randomUUID(), tenantId, v.entityId, journalId, line.account_id, i + 1, line.side, line.amount_cents, line.currency, line.description));
  }
  let batchResults = null;
  try {
    batchResults = await env.DB.batch(statements);
  } catch {
    // A thrown batch result is ambiguous; reconcile the idempotency key below.
  }
  if (batchWritesConfirmed(batchResults, statements.length)) {
    try {
      const journal = await getJournal(env, tenantId, journalId);
      if (journal && journal.id === journalId && journal.tenant_id === tenantId &&
          await sameJournalPayload(env, tenantId, journal, v)) {
        return reply({ ok: true, journal: publicJournalRow(journal), idempotent_replay: false }, 201);
      }
    } catch {
      // Do not acknowledge until the complete persisted draft can be verified.
    }
  }

  // Batch metadata alone is insufficient: reconcile an ambiguous result against
  // the exact persisted header and every persisted line before returning success.
  try {
    const raced = await findJournalByIdempotency(env, tenantId, v.idempotencyKey);
    if (raced) {
      if (await sameJournalPayload(env, tenantId, raced, v)) {
        return reply({ ok: true, journal: publicJournalRow(raced), idempotent_replay: true });
      }
      return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
    }
  } catch {
    return reply({ ok: false, error: "ACCOUNTING_DRAFT_REPLAY_VALIDATION_UNAVAILABLE" }, 503);
  }
  return reply({ ok: false, error: "ACCOUNTING_JOURNAL_CREATE_UNCONFIRMED", write_enabled: false }, 503);
}

async function listJournals(request, env, auth) {
  if (!roleAllowed(auth, READ_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const url = new URL(request.url);
  const entityId = cleanText(url.searchParams.get("entity_id"), 128);
  if (!entityId) return reply({ ok: false, error: "ENTITY_ID_REQUIRED" }, 400);
  const entity = await requireEntity(env, auth.tenant.id, entityId);
  if (!entity.ok) return entity.response;
  const status = url.searchParams.get("status");
  if (status && !["DRAFT", "POSTED"].includes(status)) return reply({ ok: false, error: "JOURNAL_STATUS_INVALID" }, 400);
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") || 50)));
  const offset = Math.max(0, Math.min(10000, Number(url.searchParams.get("offset") || 0)));
  const sql = status
    ? "SELECT id,entity_id,journal_code,journal_date,currency,source_type,description,status,created_by,created_at,posted_by,posted_at,reversal_of_journal_id FROM accounting_journals WHERE tenant_id=? AND entity_id=? AND status=? ORDER BY journal_date DESC,id DESC LIMIT ? OFFSET ?"
    : "SELECT id,entity_id,journal_code,journal_date,currency,source_type,description,status,created_by,created_at,posted_by,posted_at,reversal_of_journal_id FROM accounting_journals WHERE tenant_id=? AND entity_id=? ORDER BY journal_date DESC,id DESC LIMIT ? OFFSET ?";
  try {
    const result = status
      ? await env.DB.prepare(sql).bind(auth.tenant.id, entityId, status, limit, offset).all()
      : await env.DB.prepare(sql).bind(auth.tenant.id, entityId, limit, offset).all();
    if (result?.success !== true || !Array.isArray(result.results) ||
        result.results.some(row => !row || typeof row.id !== "string" || !row.id ||
          row.entity_id !== entityId || typeof row.journal_code !== "string" ||
          !validIsoDate(row.journal_date) || !validCurrency(row.currency) ||
          !SOURCE_TYPES.has(row.source_type) ||
          !["DRAFT", "POSTED"].includes(row.status) ||
          typeof row.created_by !== "string" || !row.created_by ||
          (row.description !== null && typeof row.description !== "string"))) {
      return reply({ ok: false, error: "ACCOUNTING_JOURNALS_UNAVAILABLE" }, 503);
    }
    return reply({ ok: true, journals: result.results.map(publicJournalRow), limit, offset });
  } catch {
    return reply({ ok: false, error: "ACCOUNTING_JOURNALS_UNAVAILABLE" }, 503);
  }
}

async function readJournal(request, env, auth, journalId) {
  if (!roleAllowed(auth, READ_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const journal = await getJournal(env, auth.tenant.id, journalId);
  if (!journal) return reply({ ok: false, error: "JOURNAL_NOT_FOUND" }, 404);
  if (journal.id !== journalId || journal.tenant_id !== auth.tenant.id ||
      typeof journal.entity_id !== "string" || !journal.entity_id) {
    return reply({ ok: false, error: "ACCOUNTING_JOURNAL_UNAVAILABLE" }, 503);
  }
  const lines = await getJournalLines(env, auth.tenant.id, journalId, journal.entity_id);
  const publicLines = lines.map(({ id, account_id, line_number, side, amount_cents, currency, description }) => ({
    id, account_id, line_number, side, amount_cents, currency, description
  }));
  return reply({ ok: true, journal: publicJournalRow(journal), lines: publicLines });
}

async function postJournal(request, env, auth, journalId) {
  if (!roleAllowed(auth, POST_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const journal = await getJournal(env, auth.tenant.id, journalId);
  if (!journal) return reply({ ok: false, error: "JOURNAL_NOT_FOUND" }, 404);
  if (journal.status !== "DRAFT") return reply({ ok: false, error: "JOURNAL_NOT_DRAFT" }, 409);
  if (journal.created_by === auth.user.id) {
    return reply({ ok: false, error: "SEGREGATION_OF_DUTIES_REQUIRED" }, 409);
  }

  // Revalidate the persisted draft at the posting boundary; never trust that
  // create-time validation is still true when an independent approver posts it.
  try {
    const entity = await requireEntity(env, auth.tenant.id, journal.entity_id);
    if (!entity.ok) return entity.response;
    if (entity.entity.base_currency !== journal.currency) {
      return reply({ ok: false, error: "JOURNAL_CURRENCY_REQUIRES_APPROVED_FX_MODULE" }, 409);
    }
    const lineResult = await env.DB.prepare(
      "SELECT id,tenant_id,entity_id,account_id,side,amount_cents,currency FROM accounting_journal_lines WHERE journal_id=? AND tenant_id=? ORDER BY line_number"
    ).bind(journalId, auth.tenant.id).all();
    if (lineResult?.success !== true || !Array.isArray(lineResult.results)) {
      return reply({ ok: false, error: "JOURNAL_POSTING_VALIDATION_UNAVAILABLE" }, 503);
    }
    const lines = lineResult.results;
    if (lines.length < 2 || lines.length > 100 ||
        lines.some(line => line.tenant_id !== auth.tenant.id ||
          line.entity_id !== journal.entity_id ||
          !["DEBIT", "CREDIT"].includes(line.side) ||
          !Number.isSafeInteger(line.amount_cents) || line.amount_cents <= 0 ||
          line.currency !== journal.currency)) {
      return reply({ ok: false, error: "JOURNAL_POSTING_LINES_INVALID" }, 409);
    }
    let debit = 0;
    let credit = 0;
    for (const line of lines) {
      if (line.side === "DEBIT") debit += line.amount_cents;
      else credit += line.amount_cents;
      if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit)) {
        return reply({ ok: false, error: "JOURNAL_POSTING_TOTAL_OUT_OF_RANGE" }, 409);
      }
    }
    if (debit !== credit) {
      return reply({ ok: false, error: "JOURNAL_NOT_BALANCED_AT_POSTING" }, 409);
    }
    const accounts = await accountRowsForLines(env, auth.tenant.id, journal.entity_id, lines);
    if (!accounts.ok) return reply({ ok: false, error: "JOURNAL_POSTING_" + accounts.error }, accounts.status || 409);
  } catch {
    return reply({ ok: false, error: "JOURNAL_POSTING_VALIDATION_UNAVAILABLE" }, 503);
  }

  try {
    const result = await env.DB.prepare(`
      UPDATE accounting_journals AS j
         SET status='POSTED',posted_by=?,posted_at=CURRENT_TIMESTAMP
       WHERE j.id=? AND j.tenant_id=? AND j.status='DRAFT' AND j.created_by<>?
         AND EXISTS (
           SELECT 1 FROM accounting_entities e
            WHERE e.id=j.entity_id AND e.tenant_id=j.tenant_id
              AND e.status='ACTIVE' AND e.base_currency=j.currency
         )
         AND (SELECT COUNT(*) FROM accounting_journal_lines l WHERE l.journal_id=j.id) BETWEEN 2 AND 100
         AND NOT EXISTS (
           SELECT 1
             FROM accounting_journal_lines l
             LEFT JOIN accounting_accounts a
               ON a.id=l.account_id AND a.tenant_id=l.tenant_id AND a.entity_id=l.entity_id
            WHERE l.journal_id=j.id
              AND (
                l.tenant_id<>j.tenant_id OR l.entity_id<>j.entity_id OR
                l.side IS NULL OR l.side NOT IN ('DEBIT','CREDIT') OR
                typeof(l.amount_cents)<>'integer' OR l.amount_cents<=0 OR
                l.currency IS NULL OR l.currency<>j.currency OR
                a.id IS NULL OR a.is_active IS NULL OR a.is_active<>1
              )
         )
         AND (
           SELECT COALESCE(SUM(CASE WHEN l.side='DEBIT' THEN l.amount_cents ELSE 0 END),0)
             FROM accounting_journal_lines l WHERE l.journal_id=j.id
         ) = (
           SELECT COALESCE(SUM(CASE WHEN l.side='CREDIT' THEN l.amount_cents ELSE 0 END),0)
             FROM accounting_journal_lines l WHERE l.journal_id=j.id
         )
    `).bind(auth.user.id, journalId, auth.tenant.id, auth.user.id).run();
    if (result?.success !== true || Number(result?.meta?.changes || 0) !== 1) {
      return reply({ ok: false, error: "JOURNAL_POSTING_NOT_CONFIRMED" }, 503);
    }
    return reply({ ok: true, status: "POSTED", journal_id: journalId });
  } catch {
    return reply({ ok: false, error: "JOURNAL_POSTING_REJECTED", write_enabled: false }, 409);
  }
}

async function exactReversalReplayResponse(env, tenantId, original, journalId, reason, idempotencyKey, prior) {
  if (!prior) return null;
  const headerMatches = typeof prior.id === "string" && prior.id.length > 0 &&
    prior.tenant_id === tenantId &&
    typeof prior.created_by === "string" && prior.created_by.length > 0 &&
    prior.idempotency_key === idempotencyKey &&
    prior.journal_code === "REVERSAL" &&
    prior.source_type === "REVERSAL" &&
    prior.source_id === journalId &&
    prior.reversal_of_journal_id === journalId &&
    prior.entity_id === original.entity_id &&
    prior.currency === original.currency &&
    (prior.description || "") === reason &&
    ["DRAFT", "POSTED"].includes(prior.status);
  if (!headerMatches) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);

  let priorLines;
  let originalLines;
  try {
    [priorLines, originalLines] = await Promise.all([
      getJournalLinesForReversal(env, tenantId, prior),
      getJournalLinesForReversal(env, tenantId, original)
    ]);
  } catch {
    return reply({ ok: false, error: "REVERSAL_REPLAY_VALIDATION_UNAVAILABLE" }, 503);
  }

  const exactReplay = priorLines.length === originalLines.length &&
    priorLines.every((line, index) =>
      line.line_number === originalLines[index].line_number &&
      line.account_id === originalLines[index].account_id &&
      line.side === (originalLines[index].side === "DEBIT" ? "CREDIT" : "DEBIT") &&
      line.amount_cents === originalLines[index].amount_cents &&
      line.currency === original.currency &&
      line.description === "Reversal of " + journalId
    );
  if (!exactReplay) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);

  return reply({
    ok: true,
    reversal_journal_id: prior.id,
    status: prior.status,
    requires_separate_posting: prior.status === "DRAFT",
    idempotent_replay: true
  });
}
async function reverseJournal(request, env, auth, journalId) {
  if (!roleAllowed(auth, WRITE_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const parsed = await boundedJson(request, 8192);
  if (!parsed.ok) return reply({ ok: false, error: parsed.tooLarge ? "BODY_TOO_LARGE" : "INVALID_JSON" }, parsed.tooLarge ? 413 : 400);
  const reason = cleanText(parsed.value.reason, 500);
  const idempotencyKey = cleanText(parsed.value.idempotency_key, 200);
  if (!reason || !idempotencyKey) return reply({ ok: false, error: "REVERSAL_REASON_AND_IDEMPOTENCY_REQUIRED" }, 400);
  let original;
  try {
    original = await getJournal(env, auth.tenant.id, journalId);
  } catch {
    return reply({ ok: false, error: "REVERSAL_SOURCE_UNAVAILABLE" }, 503);
  }
  if (!original) return reply({ ok: false, error: "JOURNAL_NOT_FOUND" }, 404);
  if (original.id !== journalId || original.tenant_id !== auth.tenant.id ||
      typeof original.entity_id !== "string" || !original.entity_id ||
      !validCurrency(original.currency)) {
    return reply({ ok: false, error: "REVERSAL_SOURCE_UNAVAILABLE" }, 503);
  }
  if (original.status !== "POSTED") return reply({ ok: false, error: "ONLY_POSTED_JOURNALS_CAN_BE_REVERSED" }, 409);

  let prior;
  try {
    prior = await findJournalByIdempotency(env, auth.tenant.id, idempotencyKey);
  } catch {
    return reply({ ok: false, error: "REVERSAL_IDEMPOTENCY_LOOKUP_UNAVAILABLE" }, 503);
  }
  if (prior) return exactReversalReplayResponse(env, auth.tenant.id, original, journalId, reason, idempotencyKey, prior);

  let already;
  try {
    already = await env.DB.prepare(
      "SELECT id FROM accounting_journals WHERE tenant_id=? AND reversal_of_journal_id=? LIMIT 1"
    ).bind(auth.tenant.id, journalId).first();
  } catch {
    return reply({ ok: false, error: "REVERSAL_INTENT_LOOKUP_UNAVAILABLE" }, 503);
  }
  if (already) return reply({ ok: false, error: "REVERSAL_ALREADY_EXISTS" }, 409);

  let originalLines;
  try {
    originalLines = await getJournalLinesForReversal(env, auth.tenant.id, original);
  } catch {
    return reply({ ok: false, error: "ORIGINAL_JOURNAL_LINES_UNAVAILABLE" }, 503);
  }
  const reversalId = crypto.randomUUID();
  const today = new Date().toISOString().slice(0, 10);
  const statements = [
    env.DB.prepare(
      "INSERT INTO accounting_journals(id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,description,status,created_by,reversal_of_journal_id) VALUES(?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?)"
    ).bind(reversalId, auth.tenant.id, original.entity_id, "REVERSAL", today, original.currency, "REVERSAL", journalId, idempotencyKey, reason, auth.user.id, journalId)
  ];
  for (let i = 0; i < originalLines.length; i++) {
    const line = originalLines[i];
    statements.push(env.DB.prepare(
      "INSERT INTO accounting_journal_lines(id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency,description) VALUES(?,?,?,?,?,?,?,?,?,?)"
    ).bind(crypto.randomUUID(), auth.tenant.id, original.entity_id, reversalId, line.account_id, i + 1,
      line.side === "DEBIT" ? "CREDIT" : "DEBIT", Number(line.amount_cents), original.currency, "Reversal of " + journalId));
  }
  let batchResults = null;
  try {
    batchResults = await env.DB.batch(statements);
  } catch {
    // A thrown batch result is ambiguous: reconcile below before acknowledging.
  }
  if (batchWritesConfirmed(batchResults, statements.length)) {
    return reply({ ok: true, reversal_journal_id: reversalId, status: "DRAFT", requires_separate_posting: true, idempotent_replay: false }, 201);
  }

  // D1 batch results must be inspected, not merely awaited. An unsuccessful,
  // incomplete or thrown result is not proof of commit. Reconcile by the
  // idempotency key first, then by the one-reversal constraint, and only
  // acknowledge a replay after validating the exact persisted header and lines.
  let raced = null;
  let existingReversal = null;
  try {
    raced = await findJournalByIdempotency(env, auth.tenant.id, idempotencyKey);
    if (raced) return exactReversalReplayResponse(env, auth.tenant.id, original, journalId, reason, idempotencyKey, raced);
    existingReversal = await env.DB.prepare(
      "SELECT id FROM accounting_journals WHERE tenant_id=? AND reversal_of_journal_id=? LIMIT 1"
    ).bind(auth.tenant.id, journalId).first();
  } catch {
    return reply({ ok: false, error: "REVERSAL_REPLAY_VALIDATION_UNAVAILABLE" }, 503);
  }
  if (existingReversal) return reply({ ok: false, error: "REVERSAL_ALREADY_EXISTS" }, 409);
  return reply({ ok: false, error: "REVERSAL_DRAFT_CREATE_UNCONFIRMED", write_enabled: false }, 503);
}

async function trialBalance(request, env, auth) {
  if (!roleAllowed(auth, READ_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const url = new URL(request.url);
  const entityId = cleanText(url.searchParams.get("entity_id"), 128);
  const asOf = url.searchParams.get("as_of") || new Date().toISOString().slice(0, 10);
  if (!entityId) return reply({ ok: false, error: "ENTITY_ID_REQUIRED" }, 400);
  if (!validIsoDate(asOf)) return reply({ ok: false, error: "AS_OF_DATE_INVALID" }, 400);
  const entity = await requireEntity(env, auth.tenant.id, entityId);
  if (!entity.ok) return entity.response;
  let result;
  try {
    result = await env.DB.prepare(`
      SELECT a.id AS account_id,a.account_code,a.account_name,a.account_type,a.normal_balance,
             COALESCE(SUM(CASE WHEN j.id IS NOT NULL AND l.side='DEBIT' THEN l.amount_cents ELSE 0 END),0) AS debit_cents,
             COALESCE(SUM(CASE WHEN j.id IS NOT NULL AND l.side='CREDIT' THEN l.amount_cents ELSE 0 END),0) AS credit_cents
        FROM accounting_accounts a
        LEFT JOIN accounting_journal_lines l
          ON l.account_id=a.id AND l.tenant_id=a.tenant_id AND l.entity_id=a.entity_id
        LEFT JOIN accounting_journals j
          ON j.id=l.journal_id AND j.tenant_id=l.tenant_id AND j.entity_id=l.entity_id
         AND j.status='POSTED' AND j.journal_date<=?
       WHERE a.tenant_id=? AND a.entity_id=?
       GROUP BY a.id,a.account_code,a.account_name,a.account_type,a.normal_balance
       ORDER BY a.account_code,a.id LIMIT 501
    `).bind(asOf, auth.tenant.id, entityId).all();
  } catch {
    return reply({ ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE" }, 503);
  }
  if (result?.success !== true || !Array.isArray(result.results) || result.results.length > 500) {
    return reply({ ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE" }, 503);
  }
  const accounts = [];
  const accountIds = new Set();
  let debitTotal = 0;
  let creditTotal = 0;
  for (const row of result.results) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        typeof row.account_id !== "string" || !row.account_id || accountIds.has(row.account_id) ||
        typeof row.account_code !== "string" || !row.account_code ||
        typeof row.account_name !== "string" || !row.account_name ||
        !ACCOUNT_TYPES.has(row.account_type) || !NORMAL_BALANCES.has(row.normal_balance) ||
        !Number.isSafeInteger(row.debit_cents) || row.debit_cents < 0 ||
        !Number.isSafeInteger(row.credit_cents) || row.credit_cents < 0) {
      return reply({ ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE" }, 503);
    }
    const balance = row.normal_balance === "DEBIT"
      ? row.debit_cents - row.credit_cents
      : row.credit_cents - row.debit_cents;
    if (!Number.isSafeInteger(balance)) {
      return reply({ ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE" }, 503);
    }
    debitTotal += row.debit_cents;
    creditTotal += row.credit_cents;
    if (!Number.isSafeInteger(debitTotal) || !Number.isSafeInteger(creditTotal)) {
      return reply({ ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE" }, 503);
    }
    accountIds.add(row.account_id);
    accounts.push({ ...row, balance_cents: balance });
  }
  if (debitTotal !== creditTotal) {
    return reply({ ok: false, error: "ACCOUNTING_TRIAL_BALANCE_INTEGRITY_FAILED" }, 503);
  }
  return reply({ ok: true, entity_id: entityId, as_of: asOf, accounts, totals: {
    debit_cents: debitTotal, credit_cents: creditTotal, balanced: true
  }});
}

async function handleAccountingRouteInternal(request, env, auth) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/accounting/")) return null;
  if (!auth?.user?.id || !auth?.tenant?.id) return reply({ ok: false, error: "TENANT_CONTEXT_REQUIRED" }, 403);
  const readiness = await schemaReadiness(env);
  if (!readiness.ok) return readiness.response;

  if (url.pathname === "/api/accounting/health" && request.method === "GET") {
    return reply({ ok: true, schema_ready: true, scope: "TENANT_SCOPED_DOUBLE_ENTRY_LEDGER", money_movement: false });
  }
  if (url.pathname === "/api/accounting/entities") {
    if (request.method === "GET") {
      if (!roleAllowed(auth, READ_ROLES)) return reply({ ok: false, error: "FORBIDDEN" }, 403);
      return listEntities(env, auth.tenant.id);
    }
    if (request.method === "POST") return createEntity(request, env, auth);
    return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (url.pathname === "/api/accounting/accounts") {
    if (request.method === "GET") return listAccounts(request, env, auth);
    if (request.method === "POST") return createAccount(request, env, auth);
    return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (url.pathname === "/api/accounting/journals") {
    if (request.method === "GET") return listJournals(request, env, auth);
    if (request.method === "POST") return createJournal(request, env, auth);
    return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (url.pathname === "/api/accounting/trial-balance" && request.method === "GET") {
    return trialBalance(request, env, auth);
  }
  const postMatch = url.pathname.match(/^\/api\/accounting\/journals\/([^/]+)\/post$/);
  if (postMatch && request.method === "POST") return postJournal(request, env, auth, postMatch[1]);
  const reverseMatch = url.pathname.match(/^\/api\/accounting\/journals\/([^/]+)\/reverse$/);
  if (reverseMatch && request.method === "POST") return reverseJournal(request, env, auth, reverseMatch[1]);
  const detailMatch = url.pathname.match(/^\/api\/accounting\/journals\/([^/]+)$/);
  if (detailMatch && request.method === "GET") return readJournal(request, env, auth, detailMatch[1]);
  return reply({ ok: false, error: "ACCOUNTING_ROUTE_NOT_FOUND" }, 404);
}

export async function handleAccountingRoute(request, env, auth) {
  try {
    return await handleAccountingRouteInternal(request, env, auth);
  } catch {
    return reply({ ok: false, error: "ACCOUNTING_UNAVAILABLE", write_enabled: false }, 503);
  }
}
