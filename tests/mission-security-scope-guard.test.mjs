import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { resolveMissionSecurityAssignment, signSecurityCodeWebhook, recordMissionSecurityFailure } from "../src/index.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function securityPrepareMission(request, env) {");
const end = source.indexOf("\nasync function securityPresence(", start);
const route = source.slice(start, end);

test("mission security preparation derives both participants from the canonical mission and active tenant links", () => {
  assert.ok(start >= 0, "securityPrepareMission must exist");
  assert.ok(end > start, "securityPrepareMission boundary must exist");
  assert.match(route, /resolveMissionSecurityTenant\(request, env, auth, 'missions:write'\)/);
  assert.match(route, /resolveMissionSecurityAssignment\(env\.DB, tenantResult\.tenant\.organization_id, missionId\)/);
  assert.match(route, /clientId !== assignment\.client_user_id/);
  assert.match(route, /intervenantId !== assignment\.intervenant_user_id/);
  assert.match(route, /requireVerifiedIntervenant\(env, assignment\.intervenant_user_id\)/);
  assert.match(route, /assignment\.client_user_id,assignment\.intervenant_user_id/);
  assert.doesNotMatch(route, /MISSION_ASSIGNMENT_SCOPE_UNVERIFIED/);
  assert.doesNotMatch(route, /body\?\.client_id[^\n]*INSERT/);
});

test("mission assignment resolver requires active mission, client, intervenant links and active participant memberships", async () => {
  let sql = "";
  let values = [];
  const assignment = {
    mission_id: "mission-1",
    client_profile_id: "client-profile-1",
    client_user_id: "client-user-1",
    intervenant_profile_id: "provider-profile-1",
    intervenant_user_id: "provider-user-1",
    mission_status: "accepted"
  };
  const db = {
    prepare(query) {
      sql = query;
      return { bind(...args) { values = args; return { async first() { return assignment; } }; } };
    }
  };
  const result = await resolveMissionSecurityAssignment(db, "org-1", "mission-1");
  assert.deepEqual(result, { ok: true, assignment });
  assert.deepEqual(values, ["org-1", "mission-1"]);
  assert.match(sql, /JOIN clients c ON c\.id = m\.client_id/);
  assert.match(sql, /JOIN intervenants i ON i\.id = m\.intervenant_id/);
  assert.match(sql, /resource_type = 'mission'/);
  assert.match(sql, /resource_type = 'client'/);
  assert.match(sql, /resource_type = 'intervenant'/);
  assert.match(sql, /cm\.role = 'CLIENT'/);
  assert.match(sql, /pm\.role = 'PROVIDER'/);
  assert.match(sql, /cm\.status = 'active'/);
  assert.match(sql, /pm\.status = 'active'/);
  assert.match(sql, /lower\(m\.status\) IN \('confirmed','accepted','in_progress'\)/);
});

test("mission assignment resolver accepts only confirmed, accepted or in-progress mission states", () => {
  assert.ok(source.includes("AND lower(m.status) IN ('confirmed','accepted','in_progress')"));
  assert.ok(!source.includes("AND lower(m.status) NOT IN"));
});

test("mission assignment resolver denies missing or unassigned mission without guessing", async () => {
  const db = { prepare() { return { bind() { return { async first() { return null; } }; } }; } };
  const result = await resolveMissionSecurityAssignment(db, "org-1", "mission-unknown");
  assert.deepEqual(result, { ok: false, status: 404, error: "MISSION_ASSIGNMENT_SCOPE_UNVERIFIED" });
});

test("mission assignment resolver fails closed on missing database context and query errors", async () => {
  assert.deepEqual(await resolveMissionSecurityAssignment(null, "org-1", "mission-1"), {
    ok: false, status: 400, error: "MISSION_ASSIGNMENT_SCOPE_INVALID"
  });
  const broken = { prepare() { throw new Error("schema unavailable"); } };
  assert.deepEqual(await resolveMissionSecurityAssignment(broken, "org-1", "mission-1"), {
    ok: false, status: 503, error: "MISSION_ASSIGNMENT_SCOPE_UNAVAILABLE"
  });
});

test("presence and code verification recheck tenant assignment before reading mission security", () => {
  const presenceStart = source.indexOf("async function securityPresence(request, env) {");
  const presenceEnd = source.indexOf("\nexport async function consumeMissionSecurityCode", presenceStart);
  const presence = source.slice(presenceStart, presenceEnd);
  const verifyStart = source.indexOf("async function securityVerifyCode(request, env) {");
  const verifyEnd = source.indexOf("\nasync function securityResendCodes", verifyStart);
  const verify = source.slice(verifyStart, verifyEnd);
  for (const handler of [presence, verify]) {
    assert.match(handler, /resolveMissionSecurityTenant\(request,env,auth,'missions:read'\)/);
    assert.match(handler, /resolveMissionSecurityAssignment\(env\.DB,tenantResult\.tenant\.organization_id,missionId\)/);
    assert.match(handler, /scope\.assignment\.intervenant_user_id!==auth\.user\.id/);
    assert.match(handler, /mission_security WHERE mission_id=\? AND client_id=\? AND intervenant_id=\?/);
  }
});

test("platform-wide security audit count is not exposed to ordinary tenant members", () => {
  const start = source.indexOf("async function securityStatus(request, env) {");
  const end = source.indexOf("\n\n/* ============================================================", start);
  const handler = source.slice(start, end);
  assert.ok(start >= 0, "securityStatus must exist");
  assert.match(handler, /getSessionUser\(request,env\)/);
  assert.match(handler, /requireRole\(auth,\['gerante'\]\)/);
  assert.match(handler, /error:'FORBIDDEN'.*403/);
  assert.match(handler, /SELECT COUNT\(\*\) AS total FROM security_audit/);
});

test("code resend remains disabled but first verifies active tenant and canonical participants", () => {
  const start = source.indexOf("async function securityResendCodes(request, env) {");
  const end = source.indexOf("\nasync function securityClientCode", start);
  const handler = source.slice(start, end);
  assert.match(handler, /resolveMissionSecurityTenant\(request,env,auth,permission\)/);
  assert.match(handler, /resolveMissionSecurityAssignment\(env\.DB,tenantResult\.tenant\.organization_id,missionId\)/);
  assert.match(handler, /scope\.assignment\.client_user_id!==auth\.user\.id/);
  assert.match(handler, /mission_security WHERE mission_id=\? AND client_id=\? AND intervenant_id=\?/);
  assert.match(handler, /SECURITY_CODE_RESEND_REQUIRES_REGENERATION_FLOW/);
});


test("mission security webhook uses HMAC-SHA-256 over timestamp, event id and exact body", async () => {
  const secret = "test-only-secret-with-at-least-32-characters";
  const body = JSON.stringify({ event: "PROCHELIA_SECURITY_CODES", mission_id: "mission-1" });
  const timestamp = 1796371200;
  const eventId = "6a5a1a1e-2c2d-4c3b-8a9d-4f5a6b7c8d9e";
  const canonical = `${timestamp}.${eventId}.${body}`;
  const expected = createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
  const actual = await signSecurityCodeWebhook(secret, body, timestamp, eventId);
  assert.equal(actual, expected);
  assert.notEqual(await signSecurityCodeWebhook(secret, body, timestamp + 1, eventId), actual);
  assert.notEqual(await signSecurityCodeWebhook(secret, body, timestamp, "7b6b2b2f-3d3e-5d4c-9b0e-5a6b7c8d9e0f"), actual);
  assert.notEqual(await signSecurityCodeWebhook(secret, body + " ", timestamp, eventId), actual);
});

test("mission security webhook signer rejects weak or malformed inputs", async () => {
  const secret = "test-only-secret-with-at-least-32-characters";
  await assert.rejects(() => signSecurityCodeWebhook("short", "{}", 1796371200, "6a5a1a1e-2c2d-4c3b-8a9d-4f5a6b7c8d9e"), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
  await assert.rejects(() => signSecurityCodeWebhook(secret, "{}", 1.5, "6a5a1a1e-2c2d-4c3b-8a9d-4f5a6b7c8d9e"), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
  await assert.rejects(() => signSecurityCodeWebhook(secret, "{}", 0, "6a5a1a1e-2c2d-4c3b-8a9d-4f5a6b7c8d9e"), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
  await assert.rejects(() => signSecurityCodeWebhook(secret, "{}", -1, "6a5a1a1e-2c2d-4c3b-8a9d-4f5a6b7c8d9e"), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
  await assert.rejects(() => signSecurityCodeWebhook(secret, "{}", 1796371200, "6a5a1a1e-2c2d-4c3b-8a9d-4f5a6b7c8d9"), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
  await assert.rejects(() => signSecurityCodeWebhook(secret, "{}", 1796371200, "not-an-event-id"), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
});

test("mission security webhook sender requires HTTPS, disables redirects and binds idempotency metadata", () => {
  const deliveryStart = source.indexOf("async function deliverSecurityCodes(env, payload) {");
  const deliveryEnd = source.indexOf("\nexport async function resolveMissionSecurityAssignment", deliveryStart);
  const delivery = source.slice(deliveryStart, deliveryEnd);
  assert.ok(delivery.includes("target.protocol !== 'https:'"));
  assert.ok(delivery.includes("target.username || target.password || target.hash"));
  assert.ok(delivery.includes("redirect:'error'"));
  assert.ok(delivery.includes("x-prochelia-timestamp"));
  assert.ok(delivery.includes("x-prochelia-event-id"));
  assert.ok(delivery.includes("idempotency-key"));
  assert.ok(delivery.includes("x-prochelia-signature':`v1=${signature}`"));
  assert.ok(!delivery.includes("sha256Base64url(secret + '.' + body)"));
});

test("mission security webhook fails closed for invalid URL and weak secret configuration", () => {
  const deliveryStart = source.indexOf("async function deliverSecurityCodes(env, payload) {");
  const deliveryEnd = source.indexOf("\nexport async function resolveMissionSecurityAssignment", deliveryStart);
  const delivery = source.slice(deliveryStart, deliveryEnd);
  assert.match(delivery, /SECURITY_CODE_WEBHOOK_SECRET_INVALID/);
  assert.match(delivery, /SECURITY_CODE_WEBHOOK_URL_INVALID/);
  assert.match(delivery, /NOTIFICATION_PROVIDER_UNREACHABLE/);
});

 
test("mission security webhook requires an exact approved DNS hostname and rejects local or IP destinations", () => {
  const deliveryStart = source.indexOf("async function deliverSecurityCodes(env, payload) {");
  const deliveryEnd = source.indexOf("\nexport async function resolveMissionSecurityAssignment", deliveryStart);
  const delivery = source.slice(deliveryStart, deliveryEnd);
  assert.ok(delivery.includes("SECURITY_CODE_WEBHOOK_HOSTS"));
  assert.ok(delivery.includes("(clean(env.SECURITY_CODE_WEBHOOK_HOSTS) || '')"));
  assert.ok(delivery.includes("allowlist.includes(hostname)"));
  assert.ok(delivery.includes("validDnsName"));
  assert.ok(delivery.includes("ipLiteral"));
  assert.ok(delivery.includes("forbiddenLocal"));
  assert.ok(!delivery.includes("allowlist.some("));
  assert.ok(source.includes("finalSecretConfigured(env,'SECURITY_CODE_WEBHOOK_HOSTS')"));
});


test("concurrent mission-code failures atomically persist attempts and lock at threshold", async () => {
  let failures = 0;
  let lockedUntil = null;
  // Serialize the fixture batches to model D1 transaction ordering under concurrency.
  let queue = Promise.resolve();
  const db = {
    prepare(sql) {
      return {
        sql,
        bind() { return this; },
        async first() {
          if (sql.includes("COUNT(*) AS total")) return { total: failures };
          throw new Error("Unexpected query in concurrency fixture");
        }
      };
    },
    batch(statements) {
      const run = queue.then(async () => {
        assert.equal(statements.length, 2);
        assert.match(statements[0].sql, /INSERT INTO mission_security_attempts/);
        assert.match(statements[1].sql, /UPDATE mission_security/);
        assert.match(statements[1].sql, /SELECT COUNT\(\*\) FROM mission_security_attempts/);
        failures += 1;
        if (failures >= 5 && !lockedUntil) lockedUntil = "locked";
        return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
      });
      queue = run.catch(() => {});
      return run;
    }
  };
  const env = { DB: db };
  const outcomes = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      recordMissionSecurityFailure(env, "mission-1", "ARRIVAL", "provider-1", `device-${i}`)
    )
  );
  assert.equal(failures, 12);
  assert.ok(lockedUntil);
  assert.ok(outcomes.some((outcome) => outcome.locked));
  assert.ok(outcomes.filter((outcome) => outcome.locked).length >= 8);
  assert.ok(outcomes.every((outcome) => outcome.count >= 1));
});

test("mission-code failure helper rejects invalid context instead of writing", async () => {
  await assert.rejects(
    () => recordMissionSecurityFailure({ DB: {} }, "mission-1", "ARRIVAL", "provider-1", "device-1"),
    /MISSION_SECURITY_FAILURE_INPUT_INVALID/
  );
});
