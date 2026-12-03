import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
function bodyOf(name, nextName) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.indexOf(`\nasync function ${nextName}(`, start + 1);
  assert.notEqual(start, -1, `${name} exists`);
  assert.notEqual(end, -1, `${nextName} boundary exists`);
  return source.slice(start, end);
}

test("operational actor scope is derived from the authenticated user and mission participants", () => {
  const helper = bodyOf("resolveOperationalActorScope", "createOperationalCase");
  assert.match(helper, /clients WHERE user_id=\?/);
  assert.match(helper, /missions WHERE id=\? AND client_id=\?/);
  assert.match(helper, /intervenants WHERE user_id=\?/);
  assert.match(helper, /missions WHERE id=\? AND intervenant_id=\?/);
  assert.match(helper, /business_profiles WHERE owner_user_id=\?/);
  assert.match(helper, /COMPANY_MISSION_LINK_NOT_VERIFIED/);
});

test("case creation never trusts caller party identifiers or auto-executes a case", () => {
  const create = bodyOf("createOperationalCase", "getTableColumns");
  assert.doesNotMatch(create, /body\.(client_id|company_id|intervenant_id)/);
  assert.match(create, /requiresManager=1/);
  assert.match(create, /status='OPEN'/);
  assert.doesNotMatch(create, /executeOperationalCase\(env,id,null,true\)/);
  assert.match(create, /execution_enabled:false/);
});

test("quality events use only the verified mission participant scope", () => {
  const quality = bodyOf("qualityCreate", "capacityDashboard");
  assert.match(quality, /resolveOperationalActorScope\(env,gate\.auth,missionId\)/);
  assert.match(quality, /scope\.client_id,scope\.company_id,scope\.intervenant_id/);
  assert.doesNotMatch(quality, /b\.(client_id|company_id|intervenant_id)/);
});

test("complaints derive tenant identity and mission from the authenticated scope", () => {
  const complaint = bodyOf("complaintCreate", "setPhase");
  assert.match(complaint, /resolveOperationalActorScope\(env,gate\.auth,missionId\)/);
  assert.match(complaint, /scope\.client_id,scope\.company_id,scope\.mission_id/);
  assert.match(complaint, /clientType=gate\.auth\.user\.role==='entreprise'\?'B2B':'B2C'/);
  assert.doesNotMatch(complaint, /b\.(client_id|company_id|intervenant_id)/);
});

test("complaint and linked operational case are persisted in one atomic D1 batch",()=>{
  const complaint=bodyOf("complaintCreate","setPhase");
  assert.match(complaint,/await ensureConsolidatedSchema\(env\); await ensureOperationalSchema\(env\)/);
  assert.match(complaint,/env\.DB\.batch\(\[/);
  assert.match(complaint,/INSERT INTO complaints\([\s\S]*resolution_case_id/);
  assert.match(complaint,/INSERT INTO operational_cases/);
  assert.match(complaint,/INSERT INTO copilot_log/);
  assert.match(complaint,/INSERT INTO activity_journal/);
  assert.doesNotMatch(complaint,/new Request\(/);
  assert.doesNotMatch(complaint,/UPDATE complaints SET resolution_case_id/);
  assert.match(complaint,/COMPLAINT_CASE_CREATION_ATOMIC_BATCH_FAILED/);
});
