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
    ["GET","/api/support/cases"],
    ["GET","/api/support/cases?status=OPEN"],
    ["POST","/api/support/cases"],
    ["POST","/api/support/cases/resolve"],
    ["GET","/api/support/dashboard"]
  ];
  for(const [method,path] of cases){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"SUPPORT_TENANT_SCOPE_NOT_READY",method+" "+path);
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"support list/create/resolve/dashboard guard must execute before rate-limit D1, auth, schema DDL and handler queries");
});

test("normalized path aliases cannot bypass support containment",async()=>{
  const {statements,DB}=mockDb();
  const paths=[
    "/api//support/cases",
    "/api/%73upport/cases",
    "/api/%2573upport/cases",
    "/api/support/./cases",
    "/api/unsafe/../support/cases",
    "/api/support/cases/resolve/",
    "/api/%73upport/dashboard?filter=ignored"
  ];
  const methods=["GET","POST"];
  for(const path of paths){
    for(const method of methods){
      const target=path.includes("dashboard")||path.includes("resolve")?"GET":"GET";
      const response=await worker.fetch(new Request("https://example.test"+path,{method:target}),{DB});
      assert.equal(response.status,503,path+" "+target);
      assert.equal((await response.json()).error,"SUPPORT_TENANT_SCOPE_NOT_READY",path);
    }
  }
  assert.equal(statements.length,0,"encoded, repeated-slash and dot-segment aliases must remain blocked without SQL");
});

test("unsupported methods return 405 with the route's allowed methods before D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["/api/support/cases","PUT","GET, POST"],
    ["/api/support/cases/resolve","DELETE","POST"],
    ["/api/support/dashboard","PATCH","GET"]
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
