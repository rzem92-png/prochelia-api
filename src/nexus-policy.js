const HIGH_RISK = new Set(["MONEY_MOVEMENT","REFUND","CONTRACT","LEGAL","IDENTITY","SUSPENSION","SENSITIVE_DATA","SAFETY","SECURITY","CRISIS"]);
const CATEGORIES = new Set(["READ","ANALYSIS","DRAFT","OPERATIONS","FINANCE",...HIGH_RISK]);
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const validExpiry = (value, now) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && Date.parse(value) > now;
const deny = code => Object.freeze({ decision: "deny", code, executable: false });

/** Pure NEXUS policy gate. All context objects must be resolved by trusted server code. No storage, network or execution side effects. */
export function evaluateNexusIntent({ intent, tenant, mandate, approval = null, now = Date.now(), killSwitch = false, usedIdempotencyKeys = [] } = {}) {
  if (killSwitch) return deny("NEXUS_KILL_SWITCH_ACTIVE");
  if (!Number.isFinite(now)) return deny("INVALID_POLICY_CLOCK");
  if (!intent || typeof intent !== "object" || Array.isArray(intent)) return deny("INVALID_INTENT");
  const required = ["action_id","tenant_id","actor_id","category","resource_type","resource_id","idempotency_key","expires_at"];
  if (required.some(key => typeof intent[key] !== "string" || !intent[key])) return deny("INVALID_INTENT_SCHEMA");
  if ([intent.action_id,intent.tenant_id,intent.actor_id,intent.resource_type,intent.resource_id,intent.idempotency_key].some(value => !ID.test(value))) return deny("INVALID_INTENT_IDENTIFIER");
  if (!CATEGORIES.has(intent.category)) return deny("UNKNOWN_ACTION_CATEGORY");
  if (!validExpiry(intent.expires_at, now)) return deny("INTENT_EXPIRED_OR_INVALID");
  if (intent.risk !== undefined && !["LOW","MEDIUM","HIGH","CRITICAL"].includes(intent.risk)) return deny("INVALID_RISK_LEVEL");
  if (intent.amount_minor !== undefined && (!Number.isSafeInteger(intent.amount_minor) || intent.amount_minor < 0)) return deny("INVALID_AMOUNT");
  if (intent.amount_minor !== undefined && (typeof intent.currency !== "string" || !/^[A-Z]{3}$/.test(intent.currency))) return deny("INVALID_CURRENCY");
  if (!tenant || tenant.active !== true || !ID.test(tenant.organization_id || "") || !ID.test(tenant.user_id || "") || !Array.isArray(tenant.permissions)) return deny("VERIFIED_TENANT_CONTEXT_REQUIRED");
  if (intent.tenant_id !== tenant.organization_id) return deny("TENANT_MISMATCH");
  if (intent.actor_id !== tenant.user_id) return deny("ACTOR_MISMATCH");
  if (!tenant.permissions.includes("nexus:execute")) return deny("NEXUS_PERMISSION_REQUIRED");
  if (!mandate || mandate.status !== "active" || !ID.test(mandate.id || "") || mandate.tenant_id !== tenant.organization_id || mandate.actor_id !== tenant.user_id || !Array.isArray(mandate.allowed_categories) || !mandate.allowed_categories.includes(intent.category) || !validExpiry(mandate.expires_at, now)) return deny("VALID_EXPLICIT_MANDATE_REQUIRED");
  if (!Array.isArray(mandate.resource_scope) || !mandate.resource_scope.some(resource => resource?.type === intent.resource_type && resource?.id === intent.resource_id)) return deny("MANDATE_RESOURCE_SCOPE_DENIED");
  if (intent.amount_minor !== undefined) {
    if (!Number.isSafeInteger(mandate.max_amount_minor) || mandate.max_amount_minor < 0 || intent.amount_minor > mandate.max_amount_minor) return deny("MANDATE_AMOUNT_LIMIT_EXCEEDED");
    if (mandate.currency !== intent.currency) return deny("MANDATE_CURRENCY_MISMATCH");
  }
  const replay = usedIdempotencyKeys instanceof Set ? usedIdempotencyKeys.has(intent.idempotency_key) : Array.isArray(usedIdempotencyKeys) && usedIdempotencyKeys.includes(intent.idempotency_key);
  if (replay) return deny("IDEMPOTENCY_REPLAY");
  // Every finance-category action requires independent human approval, even when mislabeled LOW and even when it only prepares a financial operation.
  const sensitive = intent.category === "FINANCE" || HIGH_RISK.has(intent.category) || intent.risk === "HIGH" || intent.risk === "CRITICAL";
  if (sensitive && !approval) return Object.freeze({ decision:"approval_required", code:"HUMAN_APPROVAL_REQUIRED", executable:false, approval_binding:Object.freeze({tenant_id:intent.tenant_id,actor_id:intent.actor_id,action_id:intent.action_id,mandate_id:mandate.id,idempotency_key:intent.idempotency_key}) });
  if (sensitive && (approval.status !== "approved" || approval.tenant_id !== intent.tenant_id || approval.actor_id !== intent.actor_id || approval.action_id !== intent.action_id || approval.mandate_id !== mandate.id || approval.idempotency_key !== intent.idempotency_key || approval.approver_id === intent.actor_id || !ID.test(approval.approver_id || "") || approval.approver_active !== true || !Array.isArray(approval.approver_permissions) || !approval.approver_permissions.includes("nexus:approve") || !validExpiry(approval.expires_at, now))) return deny("APPROVAL_INVALID_OR_STALE");
  return Object.freeze({decision:"allow",code:"POLICY_CHECK_PASSED",executable:false,requires_human_approval:sensitive,audit:Object.freeze({tenant_id:intent.tenant_id,actor_id:intent.actor_id,action_id:intent.action_id,mandate_id:mandate.id,category:intent.category,idempotency_key:intent.idempotency_key})});
}
