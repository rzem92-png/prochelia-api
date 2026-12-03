import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
function section(name,next){
  const start=source.indexOf(`async function ${name}(`);
  const candidates=[
    source.indexOf(`\nasync function ${next}(`,start+1),
    source.indexOf(`\nexport async function ${next}(`,start+1)
  ].filter(x=>x>start);
  const end=Math.min(...candidates);
  assert.notEqual(start,-1,`${name} exists`);
  assert.ok(Number.isFinite(end),`${next} boundary exists`);
  return source.slice(start,end);
}

test("mission security preparation derives parties and assignment from the canonical mission row",()=>{
  const prepare=section("securityPrepareMission","securityPresence");
  assert.match(prepare,/SELECT id,client_id,intervenant_id,status FROM missions WHERE id=\?/);
  assert.match(prepare,/SELECT id,user_id FROM intervenants WHERE id=\?/);
  assert.match(prepare,/requireVerifiedIntervenant\(env,assigned\.user_id\)/);
  assert.match(prepare,/MISSION_NOT_READY_FOR_SECURITY/);
  assert.doesNotMatch(prepare,/clean\(body\?\.client_id\)/);
  assert.doesNotMatch(prepare,/clean\(body\?\.intervenant_id\)/);
});

test("presence is bound to the authenticated user through the assigned intervenant profile",()=>{
  const presence=section("securityPresence","consumeMissionSecurityCode");
  assert.match(presence,/INNER JOIN intervenants i ON i\.id=ms\.intervenant_id AND i\.user_id=\?/);
  assert.match(presence,/m\.client_id=ms\.client_id AND m\.intervenant_id=ms\.intervenant_id/);
  assert.match(presence,/WHERE id=\? AND status IN \('prepared','in_progress'\)/);
  assert.match(presence,/meta\?\.changes/);
});

test("arrival and end code validation is bound to the same canonical mission assignment",()=>{
  const verify=section("securityVerifyCode","securityClientCode");
  assert.match(verify,/INNER JOIN intervenants i ON i\.id=ms\.intervenant_id AND i\.user_id=\?/);
  assert.match(verify,/m\.client_id=ms\.client_id AND m\.intervenant_id=ms\.intervenant_id/);
  assert.match(verify,/requireVerifiedIntervenant\(env,auth\.user\.id\)/);
  assert.match(verify,/consumeMissionSecurityCode\(env,sec\.id,purpose,expected\)/);
});

test("identity review is a one-time pending-to-decision transition with a rejection reason",()=>{
  const approval=section("securityIdentityApprove","deliverSecurityCodes");
  assert.match(approval,/\['verified','rejected'\]/);
  assert.match(approval,/IDENTITY_REJECTION_REASON_REQUIRED/);
  assert.match(approval,/WHERE id=\? AND status='pending'/);
  assert.match(approval,/const result = await env\.DB\.prepare/);
  assert.match(approval,/meta\?\.changes/);
  assert.match(approval,/IDENTITY_DECISION_ALREADY_RECORDED/);
});
