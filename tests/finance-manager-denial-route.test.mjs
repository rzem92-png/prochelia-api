import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";

const ALLOWED_ORIGIN="https://56b01f85.prochelia.pages.dev";
const ROLES=["FINANCE","GERANTE","ADMIN","SUPPORT","OWNER","MANAGER","CLIENT","CLIENT_SOCIAL","SOCIETE","COMPANY","INTERVENANT"];
const routes=[
  ["GET","/api/finance/dashboard"],
  ["GET","/api/finance/export"],
  ["POST","/api/finance/forecast",{}],
  ["GET","/api/finance/summary"],
  ["POST","/api/finance/entry",{}],
  ["POST","/api/finance/problem",{}],
  ["POST","/api/finance/problem/resolve",{}]
];

test("all finance workspace routes remain hard-stopped before D1 for every role until tenant ownership is reconciled",async()=>{
  for(const role of ROLES){
    for(const [method,path,body] of routes){
      const statements=[];
      const DB={prepare(sql){statements.push(sql);throw new Error("D1_MUST_NOT_BE_TOUCHED");}};
      const request=new Request("https://api.example.test"+path,{
        method,
        headers:{cookie:"prochelia_session=finance-test-token",origin:ALLOWED_ORIGIN,...(body===undefined?{}:{"content-type":"application/json"})},
        body:body===undefined?undefined:JSON.stringify(body)
      });
      const response=await worker.fetch(request,{DB});
      const payload=await response.json();
      assert.equal(response.status,503,role+" "+method+" "+path);
      assert.equal(payload.error,"OPERATIONAL_TENANT_SCOPE_NOT_READY");
      assert.equal(payload.read_enabled,false);
      assert.equal(payload.write_enabled,false);
      assert.equal(payload.tenant_scoped,false);
      assert.equal(statements.length,0,"finance route must be stopped before D1");
    }
  }
});

test("unsupported finance forecast methods return 405 before D1",async()=>{
  const statements=[];
  const DB={prepare(sql){statements.push(sql);throw new Error("D1_MUST_NOT_BE_TOUCHED");}};
  const response=await worker.fetch(new Request("https://api.example.test/api/finance/forecast",{method:"GET"}),{DB});
  assert.equal(response.status,405);
  assert.equal(response.headers.get("allow"),"POST");
  assert.equal(statements.length,0);
});

const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
test("every finance POST route remains explicitly mapped to an authenticated handler",()=>{
  const start=source.indexOf("async function handleFinanceWorkspace");
  const end=source.indexOf("\n/* ==================== FIN",start);
  assert.ok(start>=0&&end>start);
  const router=source.slice(start,end);
  const routes=[...router.matchAll(/u\.pathname==='([^']+)'&&request\.method==='POST'\)return (\w+)\(request,env\);/g)]
    .map(m=>[m[1],m[2]]).sort((a,b)=>a[0].localeCompare(b[0]));
  assert.deepEqual(routes,[
    ["/api/finance/entry","financeEntryCreate"],
    ["/api/finance/problem","financeProblemCreate"],
    ["/api/finance/problem/resolve","financeProblemResolve"]
  ].sort((a,b)=>a[0].localeCompare(b[0])));
});

test("finance POST handlers authorize before body parsing or side effects",()=>{
  for(const name of ["financeEntryCreate","financeProblemCreate","financeProblemResolve"]){
    const start=source.indexOf("async function "+name+"(");
    assert.ok(start>=0);
    const next=source.indexOf("\nasync function ",start+1);
    const block=source.slice(start,next<0?source.length:next);
    const auth=block.indexOf("financeAuth(request,env)");
    assert.ok(auth>=0);
    for(const sideEffect of [block.indexOf("readJson(request)"),block.indexOf("env.DB.prepare("),block.indexOf("journal(env,")].filter(x=>x>=0))assert.ok(auth<sideEffect,name+" must authorize first");
    assert.match(block,/if\(a\.response\)return a\.response;/);
  }
});
