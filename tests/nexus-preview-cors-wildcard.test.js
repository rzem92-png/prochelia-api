import test from "node:test";
import assert from "node:assert/strict";
import { securityOriginAllowed } from "../src/index.js";

const env = {
  CORS_ORIGIN: "https://belybuz-fail-closed-pages-se.prochelia.pages.dev,https://*.prochelia.pages.dev"
};
const request = (origin) => new Request("https://api.example.test/api/nexus-supra/executive/status", {
  headers: origin ? { origin } : {}
});

test("NEXUS Preview CORS accepts the exact stable Pages origin", () => {
  assert.equal(securityOriginAllowed(request("https://belybuz-fail-closed-pages-se.prochelia.pages.dev"), env), true);
});

test("NEXUS Preview CORS accepts immutable and branch deployment subdomains of its own Pages project", () => {
  assert.equal(securityOriginAllowed(request("https://201fac7e.prochelia.pages.dev"), env), true);
  assert.equal(securityOriginAllowed(request("https://integration-belybuz-frontend.prochelia.pages.dev"), env), true);
  assert.equal(securityOriginAllowed(request("https://preview-123.prochelia.pages.dev"), env), true);
});

test("NEXUS Preview CORS rejects the Pages project root unless it is explicitly listed", () => {
  assert.equal(securityOriginAllowed(request("https://prochelia.pages.dev"), env), false);
});

test("NEXUS Preview CORS rejects arbitrary pages.dev projects and DNS lookalikes", () => {
  assert.equal(securityOriginAllowed(request("https://attacker.pages.dev"), env), false);
  assert.equal(securityOriginAllowed(request("https://prochelia.pages.dev.attacker.example"), env), false);
  assert.equal(securityOriginAllowed(request("https://evilprochelia.pages.dev"), env), false);
});

test("NEXUS Preview CORS rejects non-HTTPS and malformed origins", () => {
  assert.equal(securityOriginAllowed(request("http://preview-123.prochelia.pages.dev"), env), false);
  assert.equal(securityOriginAllowed(request("not-an-origin"), env), false);
});

test("NEXUS Preview CORS preserves exact-origin matching and non-browser requests", () => {
  assert.equal(securityOriginAllowed(request("https://unrelated.example"), { CORS_ORIGIN: "https://unrelated.example" }), true);
  assert.equal(securityOriginAllowed(request(null), env), true);
});
