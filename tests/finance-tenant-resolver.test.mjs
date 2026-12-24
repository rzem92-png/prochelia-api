// Legacy tenant-resolution behavior tests are retained as skipped while the
// finance dashboard is blocked before auth/D1 by #1118. Re-enable after approved
// Worker/D1 tenant A/B E2E and removal of the temporary hard-stop.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture(memberships, { failFinanceRead = false, globalRole = "gerante", missingJournalTenant = false } = {}) {
  const calls=[];
  const DB={
    prepare(sql){
      const q={sql,values:[],bind(...values){this.values=values;return this;},
        async first(){
          calls.push({sql,values:this.values,op:"first"});
          if(sql.includes("FROM sessions s")) return {
            id:"manager-1",role:globalRole,email:"manager@example.test",
            first_name:"Manager",last_name:"Test",phone:null,status:"active",
            created_at:"2026-01-01",updated_at:"2026-01-01",session_id:"session-1"
          };
          return null;
        },
        async all(){
          calls.push({sql,values:this.values,op:"all"});
          if(sql.startsWith("PRAGMA table_info(")) {
            const cols={
              finance_workspace_entries:["id","user_id","role","entry_type","direction","amount_cents","currency","label","reference_type","reference_id","status","metadata_json","created_at","updated_at","tenant_id"],
              finance_export_log:["id","user_id","role","format","period_start","period_end","row_count","created_at","tenant_id"],
              finance_resolution_cases:["id","user_id","role","issue_type","status","severity","description","proposed_solution","resolution","amount_cents","reference_id","metadata_json","created_at","resolved_at","tenant_id"],
              payment_transactions:["id","client_id","intervenant_id","tenant_id"],
              payment_wallet_ledger:["id","user_id","entry_type","available_delta_cents","pending_delta_cents","reserved_delta_cents","paid_delta_cents","tenant_id"],
              payout_requests:["id","user_id","tenant_id"],
              activity_journal:missingJournalTenant?["id","actor_type","actor_id","action"]:["id","actor_type","actor_id","action","tenant_id"]
            };
            const table=sql.slice("PRAGMA table_info(".length,-1);
            return {results:(cols[table]||[]).map(name=>({name}))};
          }
          if(sql.includes("FROM organization_memberships")) {
            let rows=memberships.filter(m=>m.membership_status==="active"&&m.organization_status==="active"&&["OWNER","MANAGER","FINANCE"].includes(m.membership_role));
            if(this.values.length>1) rows=rows.filter(m=>m.organization_id===this.values[1]);
            return {results:rows};
          }
          if(sql.includes("FROM payment_transactions")) { if(failFinanceRead) throw new Error("simulated D1 read failure"); return {results:[]}; }
          if(sql.includes("FROM finance_workspace_entries")) return {results:[]};
          if(sql.includes("FROM payment_wallet_ledger")) return {results:[]};
          if(sql.includes("FROM payout_requests")) return {results:[]};
          return {results:[]};
        },
        async run(){calls.push({sql,values:this.values,op:"run"});return {success:true,meta:{changes:1}};}
      };
      return q;
    }
  };
  return {env:{DB},calls};
}
function req(headers={}) {
  return new Request("https://api.example.test/api/finance/dashboard",{
    headers:{cookie:"prochelia_session=valid-session-token",...headers}
  });
}
const membership=(id)=>({organization_id:id,organization_status:"active",membership_role:"MANAGER",membership_status:"active"});

test.skip("manager finance reads are scoped to the single active organization",async()=>{
  const fx=fixture([membership("org-a")]);
  const response=await worker.fetch(req(),fx.env);
  assert.equal(response.status,200);
  const payment=fx.calls.find(x=>x.sql.includes("FROM payment_transactions"));
  const ledger=fx.calls.find(x=>x.sql.includes("FROM finance_workspace_entries"));
  const wallet=fx.calls.find(x=>x.sql.includes("FROM payment_wallet_ledger"));
  const payout=fx.calls.find(x=>x.sql.includes("FROM payout_requests"));
  assert.match(payment.sql,/WHERE tenant_id=\?/);
  assert.match(ledger.sql,/WHERE tenant_id=\?/);
  assert.match(wallet.sql,/WHERE tenant_id=\?/);
  assert.match(payout.sql,/WHERE tenant_id=\?/);
  assert.deepEqual(payment.values,["org-a"]);
  assert.deepEqual(ledger.values,["org-a"]);
  assert.deepEqual(wallet.values,["org-a"]);
  assert.deepEqual(payout.values,["org-a"]);
});

test.skip("multiple active organizations require explicit selection",async()=>{
  const fx=fixture([membership("org-a"),membership("org-b")]);
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,409);
  assert.equal(body.error,"ORGANIZATION_SELECTION_REQUIRED");
  assert.equal(fx.calls.some(x=>x.sql.startsWith("CREATE TABLE")),false);
});

test.skip("explicit organization selection is still checked against active membership",async()=>{
  const fx=fixture([]);
  const response=await worker.fetch(req({"x-organization-id":"org-not-member"}),fx.env);
  const body=await response.json();
  assert.equal(response.status,403);
  assert.equal(body.error,"ORGANIZATION_ACCESS_DENIED");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM payment_transactions")),false);
});

test.skip("missing membership fails closed before finance schema access",async()=>{
  const fx=fixture([]);
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,403);
  assert.equal(body.error,"ACTIVE_ORGANIZATION_REQUIRED");
  assert.equal(fx.calls.some(x=>x.sql.startsWith("CREATE TABLE")),false);
});


test.skip("explicit selection among multiple active organizations scopes every finance read to the selected tenant",async()=>{
  const fx=fixture([membership("org-a"),membership("org-b")]);
  const response=await worker.fetch(req({"x-organization-id":"org-b"}),fx.env);
  assert.equal(response.status,200);
  for(const table of ["payment_transactions","finance_workspace_entries","payment_wallet_ledger","payout_requests"]){
    const read=fx.calls.find(x=>x.sql.includes(`FROM ${table}`));
    assert.ok(read,`expected ${table} read`);
    assert.match(read.sql,/WHERE tenant_id=\?/);
    assert.deepEqual(read.values,["org-b"]);
  }
});

test.skip("suspended organizations are excluded even when membership status is active",async()=>{
  const fx=fixture([{...membership("org-suspended"),organization_status:"suspended"}]);
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,403);
  assert.equal(body.error,"ACTIVE_ORGANIZATION_REQUIRED");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM payment_transactions")),false);
});

test.skip("unsupported membership roles cannot obtain finance tenant context",async()=>{
  const fx=fixture([{...membership("org-client"),membership_role:"CLIENT"}]);
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,403);
  assert.equal(body.error,"ACTIVE_ORGANIZATION_REQUIRED");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM payment_transactions")),false);
});


test.skip("finance dashboard fails closed when a tenant-scoped D1 read fails", async () => {
  const fx=fixture([membership("org-a")], { failFinanceRead: true });
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,500);
  assert.equal(body.error,"INTERNAL_ERROR");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM finance_workspace_entries")),false);
});


test.skip("legacy finance summary route uses the authenticated tenant scope", async () => {
  const fx=fixture([membership("org-a")]);
  const response=await worker.fetch(new Request("https://api.example.test/api/finance/summary",{
    headers:{cookie:"prochelia_session=valid-session-token"}
  }),fx.env);
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.scope.tenant_scoped,true);
  assert.equal(body.scope.organization_id,"org-a");
  for(const table of ["payment_transactions","finance_workspace_entries","payment_wallet_ledger","payout_requests"]){
    const read=fx.calls.find(x=>x.sql.includes("FROM "+table));
    assert.ok(read, "expected tenant-scoped "+table+" read");
    assert.match(read.sql,/WHERE tenant_id=\?/);
    assert.deepEqual(read.values,["org-a"]);
  }
});


test.skip("finance workspace refuses schema without required tenant columns", async () => {
  const fx=fixture([membership("org-a")]);
  const original=fx.env.DB.prepare;
  fx.env.DB.prepare=function(sql) {
    const q=original.call(this,sql);
    if(sql==="PRAGMA table_info(finance_workspace_entries)") q.all=async()=>({results:[{name:"id"},{name:"user_id"}]});
    return q;
  };
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,503);
  assert.equal(body.error,"FINANCE_SCHEMA_NOT_MIGRATED");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM payment_transactions")),false);
});


test.skip("active organization membership role grants tenant scope regardless of stale global user role", async () => {
  const fx=fixture([membership("org-a")], { globalRole: "client" });
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.workspace.owner.role,"MANAGER");
  assert.equal(body.workspace.summary.role,"MANAGER");
  for(const table of ["payment_transactions","finance_workspace_entries","payment_wallet_ledger","payout_requests"]){
    const read=fx.calls.find(x=>x.sql.includes("FROM "+table));
    assert.ok(read);
    assert.match(read.sql,/WHERE tenant_id=\?/);
    assert.deepEqual(read.values,["org-a"]);
  }
});

test.skip("global manager role without active organization membership is denied", async () => {
  const fx=fixture([], { globalRole: "gerante" });
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,403);
  assert.equal(body.error,"ACTIVE_ORGANIZATION_REQUIRED");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM payment_transactions")),false);
});

test.skip("personal client access remains limited to the authenticated user without membership", async () => {
  const fx=fixture([], { globalRole: "client" });
  const response=await worker.fetch(req(),fx.env);
  assert.equal(response.status,200);
  const payment=fx.calls.find(x=>x.sql.includes("FROM payment_transactions"));
  const wallet=fx.calls.find(x=>x.sql.includes("FROM payment_wallet_ledger"));
  assert.match(payment.sql,/WHERE client_id=\?/);
  assert.deepEqual(payment.values,["manager-1"]);
  assert.match(wallet.sql,/WHERE user_id=\?/);
  assert.deepEqual(wallet.values,["manager-1"]);
});


test.skip("finance access fails closed when tenant-scoped audit schema is absent", async () => {
  const fx=fixture([membership("org-a")], { missingJournalTenant: true });
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,503);
  assert.equal(body.error,"FINANCE_SCHEMA_NOT_MIGRATED");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM payment_transactions")),false);
});

import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture() {
  const calls = [];
  return {
    calls,
    env: { DB: { prepare(sql) { calls.push(sql); throw new Error("finance hard-stop must run before D1"); } } }
  };
}

test("finance tenant resolver stays unreachable while the dashboard hard-stop is active", async () => {
  for (const headers of [
    {},
    { "x-organization-id": "org-a" },
    { "x-organization-id": "org-b" }
  ]) {
    for (const search of ["", "?organization_id=org-a", "?organization_id=org-b"]) {
      const fx = fixture();
      const response = await worker.fetch(new Request(
        "https://api.example.test/api/finance/dashboard" + search,
        { headers: { cookie: "prochelia_session=valid-session-token", ...headers } }
      ), fx.env);
      const body = await response.json();
      assert.equal(response.status, 503);
      assert.equal(body.error, "TENANT_SCOPED_FINANCE_DASHBOARD_NOT_READY");
      assert.equal(body.read_enabled, false);
      assert.equal(body.write_enabled, false);
      assert.deepEqual(fx.calls, [], "organization selection must not bypass the pre-auth hard-stop");
    }
  }
});

test("finance hard-stop remains effective when D1 is unavailable", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/finance/dashboard"), {});
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_SCOPED_FINANCE_DASHBOARD_NOT_READY");
  assert.equal(body.read_enabled, false);
  assert.equal(body.write_enabled, false);
});

