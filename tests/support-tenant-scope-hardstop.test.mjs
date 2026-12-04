import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function mockDb(){
  const statements=[];
  return {statements,DB:{prepare(sql){statements.push(sql);return {bind(){return this;},all(){return {success:true,results:[]};},first(){return null;},run(){return {success:true};}};}}};
}

test("support cases, global dashboard and manager resolve fail closed before D1 or middleware",async()=>{
  const {statements,DB}=mockDb();
  const cases=[
    ["GET","/api/support/cases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/api/support/cases?status=OPEN","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["POST","/api/support/cases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["POST","/api/complaints","COMPLAINT_SCOPE_NOT_READY"],
    ["POST","/api/%63omplaints?retry=ignored","COMPLAINT_SCOPE_NOT_READY"],
    ["POST","/api/support/cases/resolve","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/api/support/dashboard","SUPPORT_TENANT_SCOPE_NOT_READY"]
  ];
  for(const [method,path,error] of cases){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,error,method+" "+path);
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"support list/create/resolve/dashboard guard must execute before rate-limit D1, auth, schema DDL and handler queries");
});

test("normalized path aliases cannot bypass support containment",async()=>{
  const {statements,DB}=mockDb();
  const cases=[
    ["GET","/api//support/cases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["POST","/api/%73upport/cases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/api/%2573upport/cases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/api/support/./cases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/api/unsafe/../support/cases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["POST","/api/%2563omplaints","COMPLAINT_SCOPE_NOT_READY"],
    ["POST","/api/support/cases/resolve/","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/api/%73upport/dashboard?filter=ignored","SUPPORT_TENANT_SCOPE_NOT_READY"]
  ];
  for(const [method,path,error] of cases){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path+" "+method);
    assert.equal((await response.json()).error,error,path);
  }
  assert.equal(statements.length,0,"encoded, repeated-slash and dot-segment aliases must remain blocked without SQL");
});

test("unsupported methods return 405 with the route's allowed methods before D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["/api/support/cases","PUT","GET, POST"],
    ["/api/support/cases/resolve","DELETE","POST"],
    ["/api/support/dashboard","PATCH","GET"],
    ["/api/complaints","PUT","POST"]
  ];
  for(const [path,method,allow] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,405);
    assert.equal(response.headers.get("allow"),allow);
    assert.equal((await response.json()).error,"METHOD_NOT_ALLOWED");
  }
  assert.equal(statements.length,0);
});

test("malformed and over-encoded mutating support paths fail before D1",async()=>{
  const {statements,DB}=mockDb();
  for(const path of ["/api/%ZZsupport/cases","/api/%2525252573upport/cases"]){
    const response=await worker.fetch(new Request("https://example.test"+path,{method:"POST"}),{DB});
    assert.equal(response.status,400,path);
    assert.equal((await response.json()).error,"INVALID_PATH_ENCODING",path);
  }
  assert.equal(statements.length,0);
});

test("support containment precedes origin and missing-database errors",async()=>{
  const {statements}=mockDb();
  const noDb={};
  const response=await worker.fetch(new Request("https://example.test/api/support/cases",{method:"POST",headers:{origin:"https://attacker.example","content-type":"application/json"},body:"{}"}),noDb);
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"SUPPORT_TENANT_SCOPE_NOT_READY");
  assert.equal(statements.length,0);
});

test("encoded path separators and case variants cannot evade support containment",async()=>{
  const {statements,DB}=mockDb();
  const cases=[
    ["GET","/api%2fsupport%2fcases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["POST","/api/support%2fcases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/api%252fsupport%252fcases","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["GET","/API/SUPPORT/CASES","SUPPORT_TENANT_SCOPE_NOT_READY"],
    ["POST","/api%2fcomplaints","COMPLAINT_SCOPE_NOT_READY"]
  ];
  for(const [method,path,error] of cases){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path+" "+method);
    assert.equal((await response.json()).error,error,path);
  }
  assert.equal(statements.length,0,"encoded slash and case aliases must be blocked before D1");
});

test("encoded backslash and NUL path characters are rejected before D1",async()=>{
  const {statements,DB}=mockDb();
  for(const path of ["/api/%5csupport/cases","/api/support%5ccases","/api/%00support/cases"]){
    const response=await worker.fetch(new Request("https://example.test"+path,{method:"POST"}),{DB});
    assert.equal(response.status,400,path);
    assert.equal((await response.json()).error,"INVALID_PATH_ENCODING",path);
  }
  assert.equal(statements.length,0);
});


test("support hard-stop V7 and Worker workflows use exact-head checkout and immutable actions", () => {
  for (const name of ["v7-security-tests.yml", "worker-build-validation.yml"]) {
    const workflow = readFileSync(new URL("../.github/workflows/" + name, import.meta.url), "utf8");
    assert.ok(workflow.includes("ref: ${{ github.event.pull_request.head.sha || github.sha }}"));
    assert.ok(workflow.includes("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09"));
    assert.ok(workflow.includes("actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444"));
    assert.ok(workflow.includes("persist-credentials: false"));
  }
});
