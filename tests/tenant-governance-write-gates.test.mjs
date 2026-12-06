import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

function functionBody(name, nextName) {
  const start = source.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `missing function ${name}`);
  const end = source.indexOf(`\nasync function ${nextName}(`, start + 1);
  assert.notEqual(end, -1, `missing next function after ${name}`);
  return source.slice(start, end);
}

test("new operational cases remain proposals until tenant governance is enforced", () => {
  const body = functionBody("createOperationalCase", "getTableColumns");
  assert.match(body, /rec\.action='ANALYZE_AND_PROPOSE'/);
  assert.match(body, /rec\.mode='TENANT_GOVERNANCE_HOLD'/);
  assert.match(body, /const requiresManager=1/);
  assert.match(body, /status:'WAITING_GOVERNANCE'/);
  assert.doesNotMatch(body, /executeOperationalCase\(env,id,null,true\)/);
});

test("case approval fails closed until tenant and resource authorization are atomic", () => {
  const body = functionBody("approveOperationalCase", "getOperationsDashboard");
  assert.match(body, /TENANT_GOVERNANCE_NOT_READY/);
  assert.match(body, /write_enabled:false/);
  assert.doesNotMatch(body, /executeOperationalCase\(/);
});

test("direct operational execution fails closed before any queue or database mutation", () => {
  const body = functionBody("operationalExecute", "copilotBriefing");
  assert.match(body, /TENANT_GOVERNANCE_NOT_READY/);
  assert.match(body, /write_enabled:false/);
  assert.doesNotMatch(body, /queueAction\(/);
  assert.doesNotMatch(body, /executeQueuedAction\(/);
});
