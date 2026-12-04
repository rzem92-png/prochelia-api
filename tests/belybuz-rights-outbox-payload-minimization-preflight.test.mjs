import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsOutboxPayloadMinimizationPreflight as preflight } from "../src/belybuz/orbit/creator-data-rights-outbox-payload-minimization-preflight.js";
const base=()=>({scope:{tenantId:"t-1",eventId:"e-1",consumer:"consumer-1",purpose:"creator_data_rights_outbox_payload_minimization_preflight"},payload:{schemaVersion:1,tenantId:"t-1",eventId:"e-1",consumer:"consumer-1",resourceType:"rights_request",resourceId:"r-1",action:"review_requested",occurredAtMs:900,correlationId:"c-1",requestFingerprint:"a".repeat(64)},nowMs:1000});
test("valid allowlisted payload yields non-delivery candidate without exposing content",()=>{const r=preflight(base());assert.equal(r.outcome,"minimized_payload_candidate");assert.equal(r.payloadContentReturned,false);assert.equal(r.dispatchAttempted,false);assert.equal(r.executionAllowed,false);assert.equal(Object.hasOwn(r,"payload"),false);});
test("rejects extra keys including free text or personal data",()=>{const x=base();x.payload.note="sensitive text";assert.equal(preflight(x).code,"SHAPE_INVALID");});
test("strictly binds tenant, event, and consumer",()=>{for(const key of ["tenantId","eventId","consumer"]){const x=base();x.payload[key]="other";assert.equal(preflight(x).code,"SCOPE_BINDING_INVALID");}});
test("rejects malformed fingerprints and invalid version/time",()=>{let x=base();x.payload.requestFingerprint="bad";assert.equal(preflight(x).code,"VALUE_INVALID");x=base();x.payload.schemaVersion=2;assert.equal(preflight(x).code,"VALUE_INVALID");x=base();x.payload.occurredAtMs=1001;assert.equal(preflight(x).code,"FUTURE_EVENT");});
test("rejects wrong purpose and malformed input",()=>{const x=base();x.scope.purpose="wrong";assert.equal(preflight(x).code,"PURPOSE_INVALID");assert.equal(preflight(null).code,"INPUT_SHAPE");});

test("payload workflow uses exact-head checkout and immutable actions", () => {
  const workflow = readFileSync(new URL("../.github/workflows/belybuz-clean-trust-evidence-key-rotation.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("ref: ${{ github.event.pull_request.head.sha || github.sha }}"));
  assert.ok(workflow.includes("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09"));
  assert.ok(workflow.includes("actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444"));
  assert.ok(workflow.includes("persist-credentials: false"));
});

test("V7 and Worker workflows use exact-head checkout and immutable actions", () => {
  for (const name of ["v7-security-tests.yml", "worker-build-validation.yml"]) {
    const workflow = readFileSync(new URL("../.github/workflows/" + name, import.meta.url), "utf8");
    assert.ok(workflow.includes("ref: ${{ github.event.pull_request.head.sha || github.sha }}"));
    assert.ok(workflow.includes("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09"));
    assert.ok(workflow.includes("actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444"));
    assert.ok(workflow.includes("persist-credentials: false"));
  }
});

test("accessor properties are rejected without invoking getters", () => {
  const x = base();
  let called = false;
  Object.defineProperty(x.payload, "resourceId", {
    enumerable: true,
    configurable: true,
    get() { called = true; return "r-1"; },
  });
  assert.equal(preflight(x).code, "SHAPE_INVALID");
  assert.equal(called, false);
});

test("null-prototype JSON-shaped records are accepted", () => {
  const x = base();
  x.payload = Object.assign(Object.create(null), x.payload);
  assert.equal(preflight(x).outcome, "minimized_payload_candidate");
});

test("proxy reflection exceptions fail closed; proxy traps are outside the input contract", () => {
  const x = base();
  let trapCalls = 0;
  x.payload = new Proxy(x.payload, {
    getPrototypeOf() {
      trapCalls += 1;
      throw new Error("hostile getPrototypeOf trap");
    },
  });
  const result = preflight(x);
  assert.equal(result.outcome, "blocked");
  assert.equal(result.code, "SHAPE_INVALID");
  assert.equal(result.payloadReturned, false);
  assert.equal(result.executionAllowed, false);
  assert.equal(trapCalls, 1);
});
