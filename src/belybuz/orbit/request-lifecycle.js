const STATUSES = new Set(["received", "withdrawn", "triage", "discovery", "candidate_gap", "product_spec", "approved_prototype", "sandbox_build", "release_review", "available"]);
const RELEASE_FIELDS = ["implemented", "tests", "security", "privacy", "accessibility", "cost_review", "documentation", "rollback"];
const USER_EDITABLE = new Set(["request_text", "input_mode", "reuse_consent", "context"]);

function record(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const output = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") return null;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !Object.hasOwn(d, "value") || !d.enumerable) return null;
      output[key] = d.value;
    }
    return output;
  } catch { return null; }
}

function arrayValues(value, max = 12) {
  if (!Array.isArray(value)) return null;
  try {
    if (Object.getPrototypeOf(value) !== Array.prototype) return null;
    const keys = Reflect.ownKeys(value);
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    const length = lengthDescriptor?.value;
    if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, "value") ||
        !Number.isSafeInteger(length) || length < 0 || length > max || keys.length !== length + 1) return null;
    const values = [];
    for (const key of keys) {
      if (key === "length") continue;
      if (typeof key !== "string" || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length) return null;
    }
    for (let index = 0; index < length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable) return null;
      values.push(descriptor.value);
    }
    return values;
  } catch { return null; }
}

function freezeCopy(value, depth = 0) {
  if (depth > 5) throw new Error("CONTEXT_TOO_DEEP");
  if (Array.isArray(value)) {
    const values = arrayValues(value);
    if (!values) throw new Error("CONTEXT_INVALID");
    return Object.freeze(values.map(item => item && typeof item === "object" ? freezeCopy(item, depth + 1) : item));
  }
  const input = record(value);
  if (!input) throw new Error("CONTEXT_INVALID");
  const output = Object.create(null);
  for (const [key, item] of Object.entries(input)) output[key] = item && typeof item === "object" ? freezeCopy(item, depth + 1) : item;
  return Object.freeze(output);
}

function validText(value, max) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
}

function validateContext(value) {
  if (value === undefined) return { ok: true, context: Object.freeze(Object.create(null)) };
  const input = record(value);
  if (!input) return { ok: false, error: "context invalid" };
  const unexpected = Object.keys(input).filter(key => !["desired_outcome", "constraints"].includes(key));
  if (unexpected.length) return { ok: false, error: "unexpected context fields" };
  if (input.desired_outcome !== undefined && !validText(input.desired_outcome, 240)) return { ok: false, error: "desired_outcome invalid" };
  if (input.constraints !== undefined) {
    const constraints = arrayValues(input.constraints);
    if (!constraints || !constraints.every(item => validText(item, 100))) return { ok: false, error: "constraints invalid" };
    input.constraints = constraints;
  }
  try { return { ok: true, context: freezeCopy(input) }; }
  catch { return { ok: false, error: "context invalid" }; }
}

export function userEditableFields(input) {
  const value = record(input);
  if (!value) return { ok: false, unexpected: ["<invalid>"] };
  const unexpected = Object.keys(value).filter(key => !USER_EDITABLE.has(key)).sort();
  return { ok: unexpected.length === 0, unexpected };
}

export function canUserEditRequest(request) {
  const value = record(request);
  return Boolean(value && ["received", "triage", "discovery", "candidate_gap", "product_spec"].includes(value.status));
}

export function createToolRequest(payload, trustedIdentity, now = new Date()) {
  const input = record(payload);
  const identity = record(trustedIdentity);
  const errors = [];
  if (!input) return { ok: false, errors: ["payload invalid"] };
  if (!identity || !validText(identity.ownerId, 128) || !validText(identity.tenantId, 128)) errors.push("trusted owner and tenant required");
  const allowed = new Set(["request_text", "input_mode", "reuse_consent", "context"]);
  const unexpected = Object.keys(input).filter(key => !allowed.has(key));
  if (unexpected.length) errors.push("unexpected fields: " + unexpected.sort().join(","));
  if (!validText(input.request_text, 2000)) errors.push("request_text invalid");
  if (input.input_mode !== undefined && !["text", "voice_transcript"].includes(input.input_mode)) errors.push("input_mode invalid");
  if (input.reuse_consent !== undefined && !["allow_reuse", "do_not_reuse"].includes(input.reuse_consent)) errors.push("reuse_consent invalid");
  const context = validateContext(input.context);
  if (!context.ok) errors.push(context.error);
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) errors.push("timestamp invalid");
  if (errors.length) return { ok: false, errors };
  const request = Object.freeze({
    request_id: null,
    owner_id: identity.ownerId,
    tenant_id: identity.tenantId,
    request_text: input.request_text.trim(),
    input_mode: input.input_mode || "text",
    reuse_consent: input.reuse_consent || "do_not_reuse",
    context: context.context,
    status: "received",
    version: 1,
    created_at: now.toISOString()
  });
  return { ok: true, request };
}

export function transitionToolRequest(request, nextStatus, actor, options = {}) {
  const current = record(request), identity = record(actor), opts = record(options) || Object.create(null);
  const blocked = reason => ({ ok: false, reason });
  if (!current || !STATUSES.has(current.status) || !Number.isSafeInteger(current.version) || current.version < 1 ||
      !validText(current.owner_id, 128) || !validText(current.tenant_id, 128)) return blocked("REQUEST_SCOPE_REQUIRED");
  if (!identity || !validText(identity.role, 64) || !validText(identity.actorId, 128) || !validText(identity.tenantId, 128)) return blocked("TRUSTED_ACTOR_REQUIRED");
  if (identity.tenantId !== current.tenant_id) return blocked("TENANT_MISMATCH");
  if (current.version >= Number.MAX_SAFE_INTEGER) return blocked("INVALID_REQUEST_VERSION");
  if (!STATUSES.has(nextStatus)) return blocked("TRANSITION_NOT_ALLOWED");
  if (current.status === "withdrawn" || current.status === "available") return blocked("TERMINAL_STATE");
  if (nextStatus === "withdrawn") {
    if (identity.role !== "user" || !validText(identity.userId, 128) || identity.userId !== current.owner_id || identity.actorId !== current.owner_id) return blocked("OWNER_ONLY_WITHDRAWAL");
  } else {
    const allowed = {
      received: { triage: ["orbit"] },
      triage: { discovery: ["orbit"] },
      discovery: { candidate_gap: ["orbit"] },
      candidate_gap: { product_spec: ["product_agent"] },
      product_spec: { approved_prototype: ["release_reviewer"] },
      approved_prototype: { sandbox_build: ["developer_agent"] },
      sandbox_build: { release_review: ["developer_agent"] },
      release_review: { available: ["release_approver"] }
    };
    if (!allowed[current.status]?.[nextStatus]) return blocked("TRANSITION_NOT_ALLOWED");
    if (!allowed[current.status][nextStatus].includes(identity.role)) return blocked("ACTOR_NOT_AUTHORIZED");
    if (nextStatus === "available") {
      const evidence = record(opts.releaseEvidence);
      if (!evidence) return blocked("RELEASE_EVIDENCE_INCOMPLETE");
      const keys = Object.keys(evidence).sort();
      if (keys.length !== RELEASE_FIELDS.length || RELEASE_FIELDS.some(key => !Object.hasOwn(evidence, key) || evidence[key] !== true) ||
          keys.some(key => !RELEASE_FIELDS.includes(key))) return blocked("RELEASE_EVIDENCE_INVALID");
    }
  }
  const updated = Object.freeze({ ...current, status: nextStatus, version: current.version + 1 });
  const event = Object.freeze({ request_id: current.request_id || null, tenant_id: current.tenant_id, from: current.status, to: nextStatus, version: updated.version });
  return { ok: true, request: updated, event };
}
