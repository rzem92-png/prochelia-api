import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function mockDb(){
  const statements=[];
  return {statements,DB:{prepare(sql){statements.push(sql);return {bind(){return this;},all(){return {success:true,results:[]};},first(){return null;},run(){return {success:true};}};}}};
}

test("unscoped operational case and global read routes fail closed before D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["POST","/api/cases"],
    ["POST","/api/cases/approve"],
    ["GET","/api/ops/dashboard"],
    ["GET","/api/journal?type=operational_cases"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"guard must run before D1 schema setup, rate limiting, auth or route dispatch");
});

test("operational path aliases remain contained",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["POST","/api//cases"],
    ["POST","/api/%63ases/approve"],
    ["POST","/api/%2563ases"],
    ["GET","/api/ops/./dashboard"],
    ["GET","/api/unsafe/../ops/dashboard"],
    ["GET","/api%2fjournal"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});

test("unsupported operational route methods return 405 before D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["/api/cases","GET","POST"],
    ["/api/cases/approve","PUT","POST"],
    ["/api/ops/dashboard","POST","GET"],
    ["/api/journal","DELETE","GET"]
  ];
  for(const [path,method,allow] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,405,path+" "+method);
    assert.equal(response.headers.get("allow"),allow);
  }
  assert.equal(statements.length,0);
});

test("operational containment runs before origin and missing database checks",async()=>{
  const response=await worker.fetch(new Request("https://example.test/api/cases",{method:"POST",headers:{origin:"https://attacker.example","content-type":"application/json"},body:"{}"}),{});
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
});

test("global operations, loyalty, quality and finance routes fail closed before D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["POST","/api/ops/case/execute"],
    ["POST","/api/ops/outbox/process"],
    ["GET","/api/copilot/briefing"],
    ["POST","/api/clients/score"],
    ["POST","/api/loyalty/update"],
    ["POST","/api/quality"],
    ["GET","/api/capacity/dashboard"],
    ["POST","/api/finance/forecast"],
    ["GET","/api/system/audit"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"global operations and finance routes must be contained before schema DDL and SQL");
});

test("global operations and finance aliases cannot bypass containment",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["POST","/api/ops//case/execute"],
    ["POST","/api/%6coyalty/update"],
    ["POST","/api/%2571uality"],
    ["GET","/api/copilot/./briefing"],
    ["GET","/api/unsafe/../capacity/dashboard"],
    ["POST","/api/finance%2fforecast"],
    ["GET","/api/system%2faudit"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});

test("finance workspace reads and writes fail closed before authentication or D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/finance/dashboard"],
    ["GET","/api/finance/export?format=csv"],
    ["POST","/api/finance/entry"],
    ["POST","/api/finance/problem"],
    ["POST","/api/finance/problem/resolve"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"finance workspace containment must precede auth, DDL, rate limit and SQL");
});

test("finance workspace aliases cannot bypass tenant containment",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/finance//dashboard"],
    ["GET","/api/%66inance/export"],
    ["POST","/api/%2566inance/entry"],
    ["POST","/api/finance/problem/./resolve"],
    ["POST","/api/finance%2fproblem"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});

test("global finance summary and pricing and promotion controls fail closed before D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/finance/summary"],
    ["POST","/api/pricing/quote"],
    ["POST","/api/strategic/promotions/recommend"],
    ["POST","/api/strategic/promotions"],
    ["GET","/api/strategic/promotions"],
    ["POST","/api/strategic/promotions/activate"],
    ["GET","/api/strategic/dashboard"],
    ["POST","/api/settings/phase"],
    ["POST","/api/metiers/suggest"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"global finance/pricing/promotions must be blocked before D1");
});

test("global finance and commercial paths cannot bypass canonical route containment",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/finance//summary"],
    ["POST","/api/%70ricing/quote"],
    ["POST","/api/strategic/promotions/./activate"],
    ["GET","/api/strategic//dashboard"],
    ["POST","/api/settings%2fphase"],
    ["POST","/api/metiers/%2573uggest"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});

test("global personal-data directories and privileged security operations fail closed",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/clients"],
    ["GET","/api/intervenants"],
    ["POST","/api/security/identity/approve"],
    ["POST","/api/security/mission/prepare"],
    ["GET","/api/security/status"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"personal-data and privileged security routes must not touch D1 before tenant scope");
});

test("personal-data and security routes remain blocked through path aliases",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api//clients"],
    ["GET","/api/%69ntervenants"],
    ["POST","/api/security/identity/%2561pprove"],
    ["POST","/api/security%2fmission/prepare"],
    ["GET","/api/security/./status"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});

test("global Copilot actions and commercial/recruitment personal data routes fail closed",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/copilot/next-actions"],
    ["POST","/api/copilot/commercial/prospect"],
    ["POST","/api/copilot/commercial/prospect-sheet"],
    ["POST","/api/copilot/recruitment/candidate"],
    ["GET","/api/copilot/growth-dashboard"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"global prospect/candidate data and Copilot action feeds must be contained before D1");
});

test("commercial and recruitment routes cannot bypass path normalization",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/copilot//next-actions"],
    ["POST","/api/copilot/commercial/%70rospect"],
    ["POST","/api/copilot/commercial/prospect-sheet/./"],
    ["POST","/api/copilot/recruitment/%2563andidate"],
    ["GET","/api/copilot/./growth-dashboard"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});

test("global operational execution, quality, loyalty and audit routes fail closed",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["POST","/api/ops/case/execute"],
    ["POST","/api/ops/outbox/process"],
    ["GET","/api/ops/dashboard"],
    ["POST","/api/cases"],
    ["POST","/api/cases/approve"],
    ["GET","/api/journal"],
    ["POST","/api/clients/score"],
    ["POST","/api/loyalty/update"],
    ["POST","/api/quality"],
    ["GET","/api/capacity/dashboard"],
    ["POST","/api/finance/forecast"],
    ["GET","/api/copilot/briefing"],
    ["GET","/api/system/audit"],
    ["POST","/api/jobs/process"],
    ["GET","/api/system/final-audit"],
    ["GET","/api/system/production-check"],
    ["GET","/api/consolidated/info"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:method==="POST"?{"content-type":"application/json"}:{}}),{DB});
    assert.equal(response.status,503,method+" "+path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  assert.equal(statements.length,0,"global operations and audits must be contained before D1");
});

test("operational routes cannot bypass canonical path containment",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["POST","/api/ops//case/execute"],
    ["POST","/api/ops/outbox/%2570rocess"],
    ["GET","/api//ops/dashboard"],
    ["POST","/api/cases/%61pprove"],
    ["GET","/api/journal/./"],
    ["POST","/api/clients/%2573core"],
    ["POST","/api/loyalty%2fupdate"],
    ["POST","/api/quality/./"],
    ["GET","/api/capacity//dashboard"],
    ["POST","/api/finance/%66orecast"],
    ["GET","/api/copilot/briefing/./"],
    ["GET","/api/system/%61udit"],
    ["POST","/api/jobs/%2570rocess"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});


test("platform audit, production-status and consolidated-info aliases cannot bypass containment",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["GET","/api/system/%66inal-audit"],
    ["GET","/api/system/production%2dcheck"],
    ["GET","/api/consolidated/./info"],
    ["GET","/api//consolidated/info"]
  ];
  for(const [method,path] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"OPERATIONAL_TENANT_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0);
});

test("job and platform audit/info endpoints enforce method allowlists before D1",async()=>{
  const {statements,DB}=mockDb();
  const checks=[
    ["/api/jobs/process","GET","POST"],
    ["/api/system/final-audit","POST","GET"],
    ["/api/system/production-check","POST","GET"],
    ["/api/consolidated/info","POST","GET"]
  ];
  for(const [path,method,allow] of checks){
    const response=await worker.fetch(new Request("https://example.test"+path,{method}),{DB});
    assert.equal(response.status,405,path+" "+method);
    assert.equal(response.headers.get("allow"),allow);
  }
  assert.equal(statements.length,0);
});


test("global finance export is contained, alias-safe and method-restricted before D1",async()=>{
  const {statements,DB}=mockDb();
  for(const path of ["/api/finance/export","/api/finance/%65xport","/api/finance/./export"]){
    const response=await worker.fetch(new Request("https://example.test"+path,{method:"GET"}),{DB});
    assert.equal(response.status,503,path);
    const payload=await response.json();
    assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled,false);
    assert.equal(payload.write_enabled,false);
    assert.equal(payload.tenant_scoped,false);
  }
  const denied=await worker.fetch(new Request("https://example.test/api/finance/export",{method:"POST"}),{DB});
  assert.equal(denied.status,405);
  assert.equal(denied.headers.get("allow"),"GET");
  assert.equal(statements.length,0);
});
