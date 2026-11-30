const SNAPSHOT_FIELDS = [
  "case_type","source","phase","priority","client_id","company_id",
  "intervenant_id","mission_id","impact_level","description","context_json",
  "proposed_solution_json"
];
const APPROVAL_PREFIX = "case-approval:";

function normalizeSnapshotValue(value) { return value === undefined ? null : value; }
function snapshotRecord(record) {
  const snapshot = { id: String(record?.id || "") };
  for (const field of SNAPSHOT_FIELDS) snapshot[field] = normalizeSnapshotValue(record?.[field]);
  return snapshot;
}
function snapshotBindings(record) { return SNAPSHOT_FIELDS.map(field => normalizeSnapshotValue(record?.[field])); }
function sha256Hex(bytes) {
  return crypto.subtle.digest("SHA-256", bytes).then(digest =>
    Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")
  );
}

export async function operationalCaseApprovalSnapshot(record) {
  const snapshot = JSON.stringify(snapshotRecord(record));
  const hash = await sha256Hex(new TextEncoder().encode(snapshot));
  return { snapshot, hash, approvalId: `${APPROVAL_PREFIX}${record.id}` };
}

export async function claimOperationalCaseApproval(db, record, approverId, approvedAt = new Date().toISOString()) {
  if (!db || typeof db.batch !== "function" || !record?.id || !approverId ||
      String(record.status || "").toUpperCase() !== "OPEN" || Number(record.requires_manager) !== 1) {
    return { claimed: false, error: "CASE_NOT_APPROVABLE" };
  }
  const { snapshot, hash, approvalId } = await operationalCaseApprovalSnapshot(record);
  const fields = snapshotBindings(record);
  const approvalPayload = JSON.stringify({ approval_protocol_version: 1, snapshot_sha256: hash });
  const metadata = JSON.stringify({ approval_protocol_version: 1, approver_id: String(approverId), approved_at: approvedAt, snapshot_sha256: hash });
  const insertApproval = db.prepare(`
    INSERT OR IGNORE INTO case_actions(id,case_id,action_code,mode,status,payload_json,result_json)
    SELECT ?,id,'MANAGER_APPROVAL','MANAGER','APPROVED',?,?
    FROM operational_cases WHERE id=? AND status='OPEN' AND requires_manager=1
      AND case_type IS ? AND source IS ? AND phase IS ? AND priority IS ?
      AND client_id IS ? AND company_id IS ? AND intervenant_id IS ? AND mission_id IS ?
      AND impact_level IS ? AND description IS ? AND context_json IS ? AND proposed_solution_json IS ?
  `).bind(approvalId, approvalPayload, metadata, record.id, ...fields);
  const transitionCase = db.prepare(`
    UPDATE operational_cases SET status='EXECUTING',requires_manager=0,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='OPEN' AND requires_manager=1
      AND case_type IS ? AND source IS ? AND phase IS ? AND priority IS ?
      AND client_id IS ? AND company_id IS ? AND intervenant_id IS ? AND mission_id IS ?
      AND impact_level IS ? AND description IS ? AND context_json IS ? AND proposed_solution_json IS ?
      AND EXISTS (SELECT 1 FROM case_actions WHERE id=? AND status='APPROVED' AND payload_json=?)
  `).bind(record.id, ...fields, approvalId, approvalPayload);
  const claimApproval = db.prepare(`
    UPDATE case_actions SET status='EXECUTING',result_json=?
    WHERE id=? AND case_id=? AND status='APPROVED' AND payload_json=?
      AND EXISTS (SELECT 1 FROM operational_cases WHERE id=? AND status='EXECUTING')
  `).bind(metadata, approvalId, record.id, approvalPayload, record.id);
  const results = await db.batch([insertApproval, transitionCase, claimApproval]);
  if (Number(results?.[1]?.meta?.changes) !== 1 || Number(results?.[2]?.meta?.changes) !== 1) {
    return { claimed: false, error: "CASE_APPROVAL_ALREADY_CLAIMED_OR_CHANGED", approvalId, hash };
  }
  return { claimed: true, approvalId, hash, snapshot, approvalPayload, metadata };
}

export async function finalizeOperationalCaseApproval(db, claim, caseId, executionResult) {
  if (!claim?.claimed || !claim.approvalId || !caseId) return { finalized: false, error: "APPROVAL_CLAIM_REQUIRED" };
  const status = executionResult?.ok ? (executionResult.pending ? "WAITING_PROVIDER" : "COMPLETED") : "FAILED";
  const resultJson = JSON.stringify({
    approval_protocol_version: 1, approval: claim.metadata ? JSON.parse(claim.metadata) : null,
    snapshot_sha256: claim.hash, execution_status: status, execution_result: executionResult || null
  });
  const result = await db.prepare(`
    UPDATE case_actions SET status=?,result_json=?,completed_at=CASE WHEN ? IN ('COMPLETED','FAILED') THEN CURRENT_TIMESTAMP ELSE NULL END
    WHERE id=? AND case_id=? AND status='EXECUTING' AND payload_json=?
  `).bind(status, resultJson, status, claim.approvalId, caseId, claim.approvalPayload).run();
  return { finalized: Number(result?.meta?.changes) === 1, status };
}


export async function claimOperationalCaseNotificationExecution(db, caseId, approvalId, approvalPayload) {
  if (!db || typeof db.batch !== "function" || !caseId || !approvalId || !approvalPayload) {
    return { claimed: false, error: "APPROVED_NOTIFICATION_CLAIM_REQUIRED" };
  }
  const claimCase = db.prepare(`
    UPDATE operational_cases SET status='EXECUTING',updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='WAITING_PROVIDER' AND requires_manager=0
      AND EXISTS (SELECT 1 FROM case_actions WHERE id=? AND case_id=? AND status='WAITING_PROVIDER' AND payload_json=?)
  `).bind(caseId, approvalId, caseId, approvalPayload);
  const claimApproval = db.prepare(`
    UPDATE case_actions SET status='EXECUTING'
    WHERE id=? AND case_id=? AND status='WAITING_PROVIDER' AND payload_json=?
      AND EXISTS (SELECT 1 FROM operational_cases WHERE id=? AND status='EXECUTING')
  `).bind(approvalId, caseId, approvalPayload, caseId);
  const results = await db.batch([claimCase, claimApproval]);
  if (Number(results?.[0]?.meta?.changes) !== 1 || Number(results?.[1]?.meta?.changes) !== 1) {
    return { claimed: false, error: "APPROVED_NOTIFICATION_ALREADY_CLAIMED_OR_CHANGED" };
  }
  return { claimed: true, approvalId, caseId, approvalPayload };
}
