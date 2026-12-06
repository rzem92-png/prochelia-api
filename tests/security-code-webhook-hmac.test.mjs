import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("mission-code webhook uses Web Crypto HMAC-SHA-256, not a secret-prefixed plain hash", () => {
  assert.match(source, /async function hmacSha256Base64url\(secret, value\)/);
  assert.match(source, /name: 'HMAC', hash: 'SHA-256'/);
  assert.match(source, /crypto\.subtle\.sign\('HMAC'/);
  const start = source.indexOf("async function deliverSecurityCodes(env, payload)");
  const end = source.indexOf("\nasync function securityPrepareMission", start);
  assert.ok(start >= 0 && end > start);
  const sender = source.slice(start, end);
  assert.match(sender, /hmacSha256Base64url\(secret, `\$\{timestamp\}\.\$\{eventId\}\.\$\{body\}`\)/);
  assert.doesNotMatch(sender, /sha256Base64url\(secret\s*\+/);
  assert.match(sender, /x-prochelia-timestamp/);
  assert.match(sender, /x-prochelia-event-id/);
  assert.match(sender, /x-prochelia-signature/);
});

test("mission-code webhook uses a stable persisted security-record ID for idempotency", () => {
  const start = source.indexOf("async function deliverSecurityCodes(env, payload)");
  const end = source.indexOf("\nasync function securityPrepareMission", start);
  const sender = source.slice(start, end);
  assert.match(sender, /const eventId = payload\.security_id/);
  assert.match(sender, /'idempotency-key':eventId/);
  const prepareStart = source.indexOf("async function securityPrepareMission");
  const prepareEnd = source.indexOf("\nasync function securityPresence", prepareStart);
  const prepare = source.slice(prepareStart, prepareEnd);
  assert.match(prepare, /security_id: id/);
});

test("mission-code webhook egress requires exact approved HTTPS host and rejects redirects", () => {
  assert.match(source, /function approvedSecurityWebhookUrl\(value, allowlistValue\)/);
  assert.match(source, /url\.protocol !== 'https:'/);
  assert.match(source, /allowed\.includes\(host\)/);
  assert.match(source, /url\.username \|\| url\.password \|\| url\.hash/);
  assert.match(source, /isIpLiteral/);
  const start = source.indexOf("async function deliverSecurityCodes(env, payload)");
  const end = source.indexOf("\nasync function securityPrepareMission", start);
  const sender = source.slice(start, end);
  assert.match(sender, /env\.SECURITY_CODE_WEBHOOK_HOSTS/);
  assert.match(sender, /redirect:'error'/);
  assert.match(sender, /AbortSignal\.timeout\(8000\)/);
});

test("security-code webhook secret must be at least 32 characters and errors do not disclose secrets or codes", () => {
  const start = source.indexOf("async function deliverSecurityCodes(env, payload)");
  const end = source.indexOf("\nasync function securityPrepareMission", start);
  const sender = source.slice(start, end);
  assert.match(sender, /secret\.length < 32/);
  assert.doesNotMatch(sender, /console\.(log|error).*secret|console\.(log|error).*arrival_code|console\.(log|error).*end_code/);
  assert.match(sender, /NOTIFICATION_PROVIDER_UNREACHABLE/);
  assert.match(sender, /NOTIFICATION_PROVIDER_REJECTED/);
});
