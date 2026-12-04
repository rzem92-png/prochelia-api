import test from "node:test";import assert from "node:assert/strict";
import {creatorDataRightsOutboxTransactionOutcomeReconciliationPreflight as preflight} from "../src/belybuz/orbit/creator-data-rights-outbox-transaction-outcome-reconciliation-preflight.js";
import {canonicalJson} from "../src/belybuz/orbit/canonical-json-preflight.js";
const wc=globalThis.crypto??(await import("node:crypto")).webcrypto,enc=new TextEncoder();
const canonical=r=>JSON.stringify({receiptId:r.receiptId,transactionId:r.transactionId,tenantId:r.tenantId,eventId:r.eventId,consumer:r.consumer,requestFingerprint:r.requestFingerprint,idempotencyFingerprint:r.idempotencyFingerprint,planFingerprint:r.planFingerprint,outcome:r.outcome,recordedAtMs:r.recordedAtMs,commitMarker:r.commitMarker,rollbackMarker:r.rollbackMarker,issuerId:r.issuerId});
const planCanonical=p=>JSON.stringify({transactionId:p.transactionId,requestFingerprint:p.requestFingerprint,idempotencyFingerprint:p.idempotencyFingerprint,plannedAtMs:p.plannedAtMs,deadlineMs:p.deadlineMs,operations:[0,1,2].map(i=>{const o=p.operations[i];return {operation:o.operation,transactionId:o.transactionId,tenantId:o.tenantId,eventId:o.eventId,consumer:o.consumer,requestFingerprint:o.requestFingerprint,idempotencyFingerprint:o.idempotencyFingerprint,order:o.order}})});
const sha=async v=>[...new Uint8Array(await wc.subtle.digest("SHA-256",v))].map(x=>x.toString(16).padStart(2,"0")).join("");
const b=async()=>{const p={transactionId:"tx1",requestFingerprint:"a".repeat(64),idempotencyFingerprint:"b".repeat(64),plannedAtMs:100,deadlineMs:1000,operations:[]};["compare_and_swap_claim","insert_retry_request_unique","append_audit_record"].forEach((operation,i)=>p.operations.push({operation,transactionId:p.transactionId,tenantId:"t1",eventId:"e1",consumer:"c1",requestFingerprint:p.requestFingerprint,idempotencyFingerprint:p.idempotencyFingerprint,order:i+1}));const receipt={receiptId:"rcpt1",transactionId:"tx1",tenantId:"t1",eventId:"e1",consumer:"c1",requestFingerprint:p.requestFingerprint,idempotencyFingerprint:p.idempotencyFingerprint,planFingerprint:await sha(enc.encode(planCanonical(p))),outcome:"committed",recordedAtMs:150,commitMarker:true,rollbackMarker:false,issuerId:"issuer1",receiptFingerprint:"0".repeat(64)};receipt.receiptFingerprint=await sha(enc.encode(canonical(receipt)));return {scope:{tenantId:"t1",eventId:"e1",consumer:"c1",purpose:"creator_data_rights_outbox_transaction_outcome_reconciliation_preflight"},plan:p,receipt,nowMs:200}};
test("valid committed receipt yields candidate only; verifies digest consistency but never storage",async()=>{const r=await preflight(await b());assert.equal(r.outcome,"transaction_outcome_candidate");assert.equal(r.receiptFingerprintConsistent,true);assert.equal(r.storageOutcomeVerified,false);assert.equal(r.receiptAuthenticityVerified,false);assert.equal(r.retryPermitted,false);assert.equal(r.executionAllowed,false);});
test("unknown outcome fails closed",async()=>{const x=await b();x.receipt.outcome="unknown";x.receipt.commitMarker=false;assert.equal((await preflight(x)).code,"OUTCOME_AMBIGUOUS");});
test("rejects contradictory markers and invalid outcome",async()=>{let x=await b();x.receipt.rollbackMarker=true;assert.equal((await preflight(x)).code,"CONTRADICTORY_MARKERS");x=await b();x.receipt.outcome="maybe";assert.equal((await preflight(x)).code,"OUTCOME_INVALID");});
test("rejects cross-scope, transaction and fingerprint mismatch",async()=>{let x=await b();x.receipt.tenantId="t2";assert.equal((await preflight(x)).code,"SCOPE_OR_TRANSACTION_BINDING_INVALID");x=await b();x.receipt.transactionId="tx2";assert.equal((await preflight(x)).code,"SCOPE_OR_TRANSACTION_BINDING_INVALID");x=await b();x.receipt.idempotencyFingerprint="d".repeat(64);assert.equal((await preflight(x)).code,"SCOPE_OR_TRANSACTION_BINDING_INVALID");});
test("rejects malformed or reordered plan and stale deadline",async()=>{let x=await b();x.plan.operations[0].order=2;assert.equal((await preflight(x)).code,"OPERATION_PLAN_INVALID");x=await b();x.plan.deadlineMs=400000;assert.equal((await preflight(x)).code,"TIME_INVALID");x=await b();x.plan.deadlineMs=150;x.plan.plannedAtMs=160;assert.equal((await preflight(x)).code,"TIME_INVALID");x=await b();x.plan.deadlineMs=x.plan.plannedAtMs;assert.equal((await preflight(x)).code,"TIME_INVALID");x=await b();x.receipt.recordedAtMs=90;assert.equal((await preflight(x)).code,"TIME_INVALID");x=await b();x.receipt.extra=true;assert.equal((await preflight(x)).code,"SHAPE_INVALID");});
test("rejects unsafe values",async()=>{assert.equal((await preflight(null)).code,"INPUT_SHAPE");const x=await b();x.receipt.commitMarker="yes";assert.equal((await preflight(x)).code,"VALUE_INVALID");});
test("rejects operation arrays with accessor indexes without invoking them",async()=>{const x=await b();let invoked=false;Object.defineProperty(x.plan.operations,"0",{get(){invoked=true;return {}}});assert.equal((await preflight(x)).code,"VALUE_INVALID");assert.equal(invoked,false);});
test("rejects operation arrays with nonstandard prototype",async()=>{const x=await b();Object.setPrototypeOf(x.plan.operations,null);assert.equal((await preflight(x)).code,"VALUE_INVALID");});
test("rejects sparse or extra-key operation arrays",async()=>{let x=await b();delete x.plan.operations[1];assert.equal((await preflight(x)).code,"VALUE_INVALID");x=await b();x.plan.operations.extra=true;assert.equal((await preflight(x)).code,"VALUE_INVALID");});
test("rejects operation object accessors without invoking getter",async()=>{const x=await b();let called=false;Object.defineProperty(x.plan.operations[1],"tenantId",{get(){called=true;return "t1"},enumerable:true});assert.equal((await preflight(x)).code,"OPERATION_PLAN_INVALID");assert.equal(called,false);});
test("rejects operation objects with unexpected prototype",async()=>{const x=await b();Object.setPrototypeOf(x.plan.operations[2],{unexpected:true});assert.equal((await preflight(x)).code,"OPERATION_PLAN_INVALID");});
test("rejects non-enumerable required plan data",async()=>{const x=await b();Object.defineProperty(x.plan.operations[0],"order",{value:1,enumerable:false});assert.equal((await preflight(x)).code,"OPERATION_PLAN_INVALID");});
test("rejects unsafe Proxy traps fail-closed",async()=>{const x=await b();x.plan.operations=new Proxy(x.plan.operations,{ownKeys(){throw new Error("trap")}});assert.equal((await preflight(x)).code,"VALUE_INVALID");});
test("rejects invalid time integer overflow and marker mismatch",async()=>{let x=await b();x.nowMs=Number.MAX_SAFE_INTEGER+1;assert.equal((await preflight(x)).code,"VALUE_INVALID");x=await b();x.receipt.outcome="rolled_back";assert.equal((await preflight(x)).code,"ROLLBACK_MARKER_INVALID");});
test("descriptor snapshot never invokes root Proxy get trap",async()=>{const x=await b();let called=false;const proxy=new Proxy(x,{get(){called=true;throw new Error("get trap")}});assert.equal((await preflight(proxy)).outcome,"transaction_outcome_candidate");assert.equal(called,false);});
test("descriptor snapshot never invokes operation-array Proxy get trap",async()=>{const x=await b();let called=false;x.plan.operations=new Proxy(x.plan.operations,{get(){called=true;throw new Error("array get trap")}});assert.equal((await preflight(x)).outcome,"transaction_outcome_candidate");assert.equal(called,false);});
test("descriptor snapshot never invokes operation-object Proxy get trap",async()=>{const x=await b();let called=false;x.plan.operations[0]=new Proxy(x.plan.operations[0],{get(){called=true;throw new Error("operation get trap")}});assert.equal((await preflight(x)).outcome,"transaction_outcome_candidate");assert.equal(called,false);});
test("wrong receipt fingerprint is blocked",async()=>{const x=await b();x.receipt.receiptFingerprint="c".repeat(64);assert.equal((await preflight(x)).code,"RECEIPT_FINGERPRINT_INVALID");});
test("digest detects receipt field tampering",async()=>{const x=await b();x.receipt.issuerId="other";assert.equal((await preflight(x)).code,"RECEIPT_FINGERPRINT_INVALID");});
test("receipt Proxy get traps are never invoked",async()=>{const x=await b();let called=false;x.receipt=new Proxy(x.receipt,{get(){called=true;throw new Error("receipt get trap")}});assert.equal((await preflight(x)).outcome,"transaction_outcome_candidate");assert.equal(called,false);});

test("rejects a forged plan fingerprint even when the attacker recomputes the receipt digest",async()=>{const x=await b();x.receipt.planFingerprint="e".repeat(64);x.receipt.receiptFingerprint=await sha(enc.encode(canonical(x.receipt)));assert.equal((await preflight(x)).code,"PLAN_FINGERPRINT_MISMATCH");});
test("rejects extra own properties on the operation array",async()=>{const x=await b();x.plan.operations.extra="ignored";assert.equal((await preflight(x)).code,"VALUE_INVALID");});
test("rejects a non-writable operation-array length descriptor",async()=>{const x=await b();Object.defineProperty(x.plan.operations,"length",{writable:false});assert.equal((await preflight(x)).code,"VALUE_INVALID");});

test("canonical JSON ignores inherited Object and Array toJSON accessors",()=>{
 const previousObject=Object.getOwnPropertyDescriptor(Object.prototype,"toJSON");
 const previousArray=Object.getOwnPropertyDescriptor(Array.prototype,"toJSON");
 let invoked=0,output,error;
 try{
  Object.defineProperty(Object.prototype,"toJSON",{configurable:true,get(){invoked++;throw new Error("Object.prototype.toJSON invoked")}});
  Object.defineProperty(Array.prototype,"toJSON",{configurable:true,get(){invoked++;throw new Error("Array.prototype.toJSON invoked")}});
  output=canonicalJson({record:{value:"x"},list:[{value:"y"}]});
 }catch(e){error=e}finally{
  if(previousObject)Object.defineProperty(Object.prototype,"toJSON",previousObject);else delete Object.prototype.toJSON;
  if(previousArray)Object.defineProperty(Array.prototype,"toJSON",previousArray);else delete Array.prototype.toJSON;
 }
 assert.equal(error,undefined);
 assert.equal(output,'{"record":{"value":"x"},"list":[{"value":"y"}]}');
 assert.equal(invoked,0);
});
test("canonical JSON rejects accessors, sparse arrays, extra array keys and cycles without invoking getters",()=>{
 let invoked=false;
 const record=Object.create(null);
 Object.defineProperty(record,"value",{enumerable:true,get(){invoked=true;return "x"}});
 assert.throws(()=>canonicalJson(record),TypeError);
 assert.equal(invoked,false);
 const sparse=[];sparse.length=1;
 assert.throws(()=>canonicalJson({sparse}),TypeError);
 const extra=["x"];extra.extra=true;
 assert.throws(()=>canonicalJson({extra}),TypeError);
 const cyclic={};cyclic.self=cyclic;
 assert.throws(()=>canonicalJson(cyclic),TypeError);
});


test("post-load intrinsic tampering cannot turn transaction reconciliation into an allowed outcome",async()=>{
 const x=await b();
 const targets=[[Object,"getPrototypeOf"],[Object,"getOwnPropertyDescriptor"],[Object,"hasOwn"],[Object,"create"],[Reflect,"ownKeys"],[Array,"isArray"],[Array.prototype,"every"],[Array.prototype,"includes"],[Array.prototype,"some"],[Array.prototype,"map"],[Array.prototype,"push"],[Number,"isSafeInteger"],[RegExp.prototype,"test"]];
 const saved=targets.map(([object,key])=>[object,key,Object.getOwnPropertyDescriptor(object,key)]);
 let result;
 try{
  for(const [object,key] of targets)Object.defineProperty(object,key,{configurable:true,writable:true,value(){throw new Error("tampered intrinsic")}});
  result=await preflight(x);
 }finally{
  for(const [object,key,descriptor] of saved)Object.defineProperty(object,key,descriptor);
 }
 assert.equal(result?.outcome,"blocked");
 assert.equal(result?.executionAllowed,false);
 assert.equal(result?.retryPermitted,false);
});
