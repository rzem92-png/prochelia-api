import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { orbitToolRequestIntakePreflight as preflight } from "../src/belybuz/orbit/tool-request-intake-preflight.js";
const base=()=>({scope:{tenantId:"tenant-1",actorId:"creator-1",purpose:"orbit_tool_request_intake_preflight"},request:{text:"Need an accessible caption helper",inputMode:"text",context:{vertical:"video",desiredOutcome:"save editing time",constraints:["mobile","editable"],availabilityMinutes:120},reuseConsent:"ask_before_reusing",idempotencyKey:"idem-1",requestFingerprint:"a".repeat(64),submittedAtMs:999500},actor:{actorId:"creator-1",tenantId:"tenant-1",role:"creator",authenticationStatus:"authenticated",issuedAtMs:999000,expiresAtMs:1010000,revocationCheckedAtMs:999500,fingerprint:"b".repeat(64)},quota:{windowStartedAtMs:990000,windowEndsAtMs:1010000,requestsUsed:2,requestsLimit:10,dailyUnitsUsed:3,dailyUnitsLimit:10,lastRequestAtMs:990000},existingIdempotency:null,nowMs:1000000});
test("valid request is only a submission candidate and treats text as untrusted",()=>{const r=preflight(base());assert.equal(r.outcome,"request_submission_candidate");assert.equal(r.requestTextUntrusted,true);assert.equal(r.agentInstructionsAccepted,false);for(const k of ["existingRecordLookupPerformed","absenceVerified","quotaSnapshotAuthoritativelyVerified","quotaReservationPerformed","persistencePerformed","agentInvoked","buildTriggered","executionAllowed"])assert.equal(r[k],false,k);});
test("request text normalizes Unicode and bounds length/control characters",()=>{const x=base();x.request.text="  Need ＡＣＣＥＳＳＩＢＬＥ captions  ";assert.equal(preflight(x).normalizedTextLength,"Need ACCESSIBLE captions".length);const y=base();y.request.text="short";assert.equal(preflight(y).code,"REQUEST_TEXT_BOUNDS");const z=base();z.request.text="valid request\u0001 injection";assert.equal(preflight(z).code,"REQUEST_TEXT_BOUNDS");const q=base();q.request.text="x".repeat(4001);assert.equal(preflight(q).code,"REQUEST_TEXT_BOUNDS");});
test("input mode and reuse consent are allowlisted",()=>{const x=base();x.request.inputMode="binary";assert.equal(preflight(x).code,"REQUEST_POLICY_INVALID");const y=base();y.request.reuseConsent="auto_reuse";assert.equal(preflight(y).code,"REQUEST_POLICY_INVALID");const z=base();z.request.inputMode="voice_transcript";assert.equal(preflight(z).outcome,"request_submission_candidate");});
test("context is bounded and constraints are unique and dense",()=>{const x=base();x.request.context.constraints=Array(9).fill("a");assert.equal(preflight(x).code,"CONTEXT_INVALID");const y=base();y.request.context.constraints=["mobile","mobile"];assert.equal(preflight(y).code,"CONTEXT_INVALID");const z=base();z.request.context.availabilityMinutes=10081;assert.equal(preflight(z).code,"CONTEXT_INVALID");});
test("tenant, actor, purpose and creator role bind exactly",()=>{const x=base();x.scope.tenantId="tenant-other";assert.equal(preflight(x).code,"SCOPE_MISMATCH");const y=base();y.actor.role="admin";assert.equal(preflight(y).code,"SCOPE_MISMATCH");const z=base();z.actor.actorId="other";assert.equal(preflight(z).code,"SCOPE_MISMATCH");});
test("authentication and revocation snapshot freshness fail closed",()=>{const x=base();x.actor.authenticationStatus="anonymous";assert.equal(preflight(x).code,"IDENTITY_STALE");const y=base();y.actor.issuedAtMs=600000;assert.equal(preflight(y).code,"IDENTITY_STALE");const z=base();z.actor.revocationCheckedAtMs=1000001;assert.equal(preflight(z).code,"IDENTITY_STALE");});
test("quota window, limits and usage are bounded",()=>{const x=base();x.quota.requestsUsed=10;assert.equal(preflight(x).code,"QUOTA_EXHAUSTED");const y=base();y.quota.dailyUnitsUsed=10;assert.equal(preflight(y).code,"QUOTA_EXHAUSTED");const z=base();z.quota.windowEndsAtMs=base().nowMs+86400001;assert.equal(preflight(z).code,"QUOTA_WINDOW_INVALID");const q=base();q.quota.requestsLimit=21;assert.equal(preflight(q).code,"QUOTA_EXHAUSTED");});
test("cooldown blocks rapid submissions",()=>{const x=base();x.quota.lastRequestAtMs=x.nowMs-4999;assert.equal(preflight(x).code,"COOLDOWN");const y=base();y.quota.lastRequestAtMs=y.nowMs+1;assert.equal(preflight(y).code,"COOLDOWN");});
test("same key and fingerprint return a non-disclosing replay candidate",()=>{const x=base();x.existingIdempotency={tenantId:x.scope.tenantId,actorId:x.scope.actorId,idempotencyKey:x.request.idempotencyKey,requestFingerprint:x.request.requestFingerprint,requestId:"req-1",status:"received",createdAtMs:999000,expiresAtMs:1010000};const r=preflight(x);assert.equal(r.outcome,"idempotent_replay_candidate");assert.equal(r.requestId,"req-1");assert.equal(r.replayDisclosureAllowed,false);assert.equal(r.replayPerformed,false);assert.equal(r.persistencePerformed,false);});
test("same key with different fingerprint is a conflict",()=>{const x=base();x.existingIdempotency={tenantId:x.scope.tenantId,actorId:x.scope.actorId,idempotencyKey:x.request.idempotencyKey,requestFingerprint:"c".repeat(64),requestId:"req-1",status:"received",createdAtMs:999000,expiresAtMs:1010000};assert.equal(preflight(x).code,"IDEMPOTENCY_FINGERPRINT_CONFLICT");});
test("existing idempotency record must be tenant/actor/key scoped and live",()=>{const x=base();x.existingIdempotency={tenantId:"tenant-other",actorId:x.scope.actorId,idempotencyKey:x.request.idempotencyKey,requestFingerprint:x.request.requestFingerprint,requestId:"req-1",status:"received",createdAtMs:999000,expiresAtMs:1010000};assert.equal(preflight(x).code,"IDEMPOTENCY_SCOPE_CONFLICT");const y=base();y.existingIdempotency={tenantId:y.scope.tenantId,actorId:y.scope.actorId,idempotencyKey:y.request.idempotencyKey,requestFingerprint:y.request.requestFingerprint,requestId:"req-1",status:"received",createdAtMs:999000,expiresAtMs:999999};assert.equal(preflight(y).code,"IDEMPOTENCY_RECORD_EXPIRED");});
test("unknown fields, malformed fingerprint, accessors and hostile proxies reject",()=>{const x=base();x.request.extra=true;assert.equal(preflight(x).code,"SHAPE_INVALID");const y=base();y.request.requestFingerprint="bad";assert.equal(preflight(y).code,"VALUE_INVALID");const z=base();Object.defineProperty(z.request,"text",{enumerable:true,get(){throw Error("trap")}});assert.equal(preflight(z).code,"SHAPE_INVALID");const p=new Proxy(base(),{ownKeys(){throw Error("trap")}});assert.deepEqual(preflight(p),{outcome:"blocked",code:"INPUT_SHAPE"});});

test("context labels and constraints normalize and reject blank, control and normalized duplicates",()=>{
  const x=base();x.request.context.vertical="   ";
  assert.equal(preflight(x).code,"CONTEXT_INVALID");
  const y=base();y.request.context.desiredOutcome=String.fromCharCode(1)+"unsafe";
  assert.equal(preflight(y).code,"CONTEXT_INVALID");
  const z=base();z.request.context.constraints=["mobile"," mobile "];
  assert.equal(preflight(z).code,"CONTEXT_INVALID");
  const q=base();q.request.context.constraints=["mobile","editable"];q.request.context.vertical="  ＶＩＤＥＯ ";
  assert.equal(preflight(q).outcome,"request_submission_candidate");
});

test("BELYBUZ, V7 and Worker workflows validate the exact PR head with immutable actions",()=>{
  const files=[
    "../.github/workflows/belybuz-clean-trust-evidence-key-rotation.yml",
    "../.github/workflows/v7-security-tests.yml",
    "../.github/workflows/worker-build-validation.yml"
  ];
  for(const path of files){
    const source=readFileSync(new URL(path,import.meta.url),"utf8");
    assert.ok(source.includes("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09"));
    assert.ok(source.includes("ref: ${{ github.event.pull_request.head.sha || github.sha }}"));
    assert.ok(source.includes("persist-credentials: false"));
    assert.ok(source.includes("actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444"));
  }
});
