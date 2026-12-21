import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture(memberships) {
  const calls=[];
  const DB={
    prepare(sql){
      const q={sql,values:[],bind(...values){this.values=values;return this;},
        async first(){
          calls.push({sql,values:this.values,op:"first"});
          if(sql.includes("FROM sessions s")) return {
            id:"manager-1",role:"gerante",email:"manager@example.test",
            first_name:"Manager",last_name:"Test",phone:null,status:"active",
            created_at:"2026-01-01",updated_at:"2026-01-01",session_id:"session-1"
          };
          return null;
        },
        async all(){
          calls.push({sql,values:this.values,op:"all"});
          if(sql.includes("FROM organization_memberships")) return {results:memberships};
          if(sql.includes("FROM payment_transactions")) return {results:[]};
          if(sql.includes("FROM finance_workspace_entries")) return {results:[]};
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

test("manager finance reads are scoped to the single active organization",async()=>{
  const fx=fixture([membership("org-a")]);
  const response=await worker.fetch(req(),fx.env);
  assert.equal(response.status,200);
  const payment=fx.calls.find(x=>x.sql.includes("FROM payment_transactions"));
  const ledger=fx.calls.find(x=>x.sql.includes("FROM finance_workspace_entries"));
  const payout=fx.calls.find(x=>x.sql.includes("FROM payout_requests"));
  assert.match(payment.sql,/WHERE tenant_id=\?/);
  assert.match(ledger.sql,/WHERE tenant_id=\?/);
  assert.match(payout.sql,/WHERE tenant_id=\?/);
  assert.deepEqual(payment.values,["org-a"]);
  assert.deepEqual(ledger.values,["org-a"]);
  assert.deepEqual(payout.values,["org-a"]);
});

test("multiple active organizations require explicit selection",async()=>{
  const fx=fixture([membership("org-a"),membership("org-b")]);
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,409);
  assert.equal(body.error,"ORGANIZATION_SELECTION_REQUIRED");
  assert.equal(fx.calls.some(x=>x.sql.startsWith("CREATE TABLE")),false);
});

test("explicit organization selection is still checked against active membership",async()=>{
  const fx=fixture([]);
  const response=await worker.fetch(req({"x-organization-id":"org-not-member"}),fx.env);
  const body=await response.json();
  assert.equal(response.status,403);
  assert.equal(body.error,"ORGANIZATION_ACCESS_DENIED");
  assert.equal(fx.calls.some(x=>x.sql.includes("FROM payment_transactions")),false);
});

test("missing membership fails closed before finance schema access",async()=>{
  const fx=fixture([]);
  const response=await worker.fetch(req(),fx.env);
  const body=await response.json();
  assert.equal(response.status,403);
  assert.equal(body.error,"ACTIVE_ORGANIZATION_REQUIRED");
  assert.equal(fx.calls.some(x=>x.sql.startsWith("CREATE TABLE")),false);
});
