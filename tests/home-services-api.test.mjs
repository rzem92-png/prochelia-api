import test from "node:test";
import assert from "node:assert/strict";
import { homeServicesRequests } from "../src/index.js";

function membership(organization_id, membership_role = "MANAGER") {
  return { organization_id, organization_status:"active", membership_role, membership_status:"active" };
}
function fixture(memberships, options = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        sql, values:[],
        bind(...values) { this.values = values; return this; },
        async all() {
          calls.push({ op:"all", sql, values:this.values });
          if (sql.includes("FROM organization_memberships")) {
            const requested = this.values[1];
            return { results: memberships.filter(m => !requested || m.organization_id === requested).slice(0,2) };
          }
          if (sql.includes("FROM home_service_requests")) return { results: options.rows || [] };
          return { results:[] };
        },
        async first() {
          calls.push({ op:"first", sql, values:this.values });
          return options.existing || null;
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({ op:"batch", statements:statements.map(s=>({sql:s.sql,values:s.values})) });
      return statements.map(() => ({ success:true, meta:{changes:1} }));
    }
  };
  return { env:{ DB }, calls };
}
const manager = { user:{ id:"manager-1", role:"gerante" } };
const client = { user:{ id:"client-1", role:"client" } };
const session = auth => async () => auth;
function req(method, organizationId, body, headers = {}) {
  const url = new URL("https://api.example.test/api/home-services/requests");
  if (organizationId) url.searchParams.set("organization_id", organizationId);
  return new Request(url, {
    method, headers:{ ...(body ? {"content-type":"application/json"} : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
}

test("manager request listing is scoped to one active organization", async () => {
  const fx = fixture([membership("org-a")], { rows:[{id:"req-a",organization_id:"org-a"}] });
  const response = await homeServicesRequests(req("GET","org-a"), fx.env, session(manager));
  const body = await response.json();
  assert.equal(response.status,200);
  assert.equal(body.scope.organization_id,"org-a");
  const membershipRead = fx.calls.find(x=>x.sql?.includes("FROM organization_memberships"));
  assert.match(membershipRead.sql,/m\.role IN \('OWNER','MANAGER','CLIENT'\)/);
  assert.doesNotMatch(membershipRead.sql,/ADMIN|MEMBER|ENTREPRISE/);
  const read = fx.calls.find(x=>x.sql?.includes("FROM home_service_requests"));
  assert.deepEqual(read.values,["org-a",51,0]);
  assert.match(read.sql,/WHERE organization_id=\?/);
});

test("client request listing cannot see another user's requests", async () => {
  const fx = fixture([membership("org-a","CLIENT")], { rows:[] });
  const response = await homeServicesRequests(req("GET","org-a"), fx.env, session(client));
  const body = await response.json();
  assert.equal(response.status,200);
  const read = fx.calls.find(x=>x.sql?.includes("FROM home_service_requests"));
  assert.match(read.sql,/AND client_user_id=\?/);
  assert.deepEqual(read.values,["org-a","client-1",51,0]);
  assert.equal(body.scope.visibility,"OWN_REQUESTS");
});

test("request creation writes tenant-bound request and audit event atomically", async () => {
  const fx = fixture([membership("org-a","CLIENT")]);
  const response = await homeServicesRequests(
    req("POST","org-a",{service_code:"HOME_CLEAN",urgency:"NORMAL"},{ "idempotency-key":"request-0001" }),
    fx.env, session(client)
  );
  const body = await response.json();
  assert.equal(response.status,201);
  assert.equal(body.request.organization_id,"org-a");
  assert.equal(body.request.client_user_id,"client-1");
  assert.equal(body.request.status,"SUBMITTED");
  const batch = fx.calls.find(x=>x.op==="batch");
  assert.equal(batch.statements.length,2);
  assert.match(batch.statements[0].sql,/INSERT INTO home_service_requests/);
  assert.deepEqual(batch.statements[0].values.slice(1,4),["org-a","client-1","HOME_CLEAN"]);
  assert.match(batch.statements[1].sql,/INSERT INTO home_service_events/);
  assert.equal(batch.statements[1].values[1],"org-a");
  assert.equal(batch.statements[1].values[4],"REQUEST_SUBMITTED");
});

test("idempotent replay returns the existing request without a second write", async () => {
  const existing = { id:"req-existing", organization_id:"org-a", client_user_id:"client-1" };
  const fx = fixture([membership("org-a","CLIENT")], { existing });
  const response = await homeServicesRequests(
    req("POST","org-a",{service_code:"HOME_CLEAN"},{ "idempotency-key":"request-0001" }),
    fx.env, session(client)
  );
  const body = await response.json();
  assert.equal(response.status,200);
  assert.equal(body.idempotent_replay,true);
  assert.equal(body.request.id,"req-existing");
  assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});

test("request creation requires an idempotency key and validates urgency", async () => {
  for (const [body, headers, expected] of [
    [{service_code:"HOME_CLEAN"}, {}, "IDEMPOTENCY_KEY_REQUIRED"],
    [{service_code:"HOME_CLEAN",urgency:"UNSAFE"}, {"idempotency-key":"request-0001"}, "INVALID_URGENCY"]
  ]) {
    const fx = fixture([membership("org-a","CLIENT")]);
    const response = await homeServicesRequests(req("POST","org-a",body,headers),fx.env,session(client));
    assert.equal(response.status,400);
    assert.equal((await response.json()).error,expected);
    assert.equal(fx.calls.some(x=>x.op==="batch"),false);
  }
});

test("forged organization and ambiguous membership are rejected before request reads", async () => {
  const forged = fixture([membership("org-a")]);
  const denied = await homeServicesRequests(req("GET","org-b"),forged.env,session(manager));
  assert.equal(denied.status,403);
  assert.equal(forged.calls.some(x=>x.sql?.includes("FROM home_service_requests")),false);

  const ambiguous = fixture([membership("org-a"),membership("org-b")]);
  const conflict = await homeServicesRequests(req("GET",null),ambiguous.env,session(manager));
  assert.equal(conflict.status,409);
  assert.equal((await conflict.json()).error,"ORGANIZATION_SELECTION_REQUIRED");
  assert.equal(ambiguous.calls.some(x=>x.sql?.includes("FROM home_service_requests")),false);
});

test("unauthenticated request does not access D1", async () => {
  const fx = fixture([membership("org-a")]);
  const response = await homeServicesRequests(req("GET","org-a"),fx.env,async()=>null);
  assert.equal(response.status,401);
  assert.equal(fx.calls.length,0);
});

test("request creation rejects invalid or reversed date windows without writing", async () => {
  for (const body of [
    {service_code:"HOME_CLEAN",requested_start_at:"not-a-date"},
    {service_code:"HOME_CLEAN",requested_start_at:"2027-01-02T10:00:00Z",requested_end_at:"2027-01-02T09:00:00Z"}
  ]) {
    const fx = fixture([membership("org-a","CLIENT")]);
    const response = await homeServicesRequests(
      req("POST","org-a",body,{"idempotency-key":"request-0002"}),
      fx.env,session(client)
    );
    assert.equal(response.status,400);
    assert.equal((await response.json()).error,"INVALID_REQUEST_WINDOW");
    assert.equal(fx.calls.some(x=>x.op==="batch"),false);
  }
});

test("request listing enforces bounded pagination", async () => {
  const fx = fixture([membership("org-a")]);
  const response = await homeServicesRequests(
    new Request("https://api.example.test/api/home-services/requests?organization_id=org-a&limit=101"),
    fx.env,session(manager)
  );
  assert.equal(response.status,400);
  assert.equal((await response.json()).error,"INVALID_PAGINATION");
  assert.equal(fx.calls.some(x=>x.sql?.includes("FROM home_service_requests")),false);
});


test("only canonical CLIENT membership may create a service request", async () => {
  const fx = fixture([membership("org-a","MANAGER")]);
  const response = await homeServicesRequests(req("POST","org-a",{service_code:"HOME_CLEAN"},{ "idempotency-key":"request-0003" }),fx.env,session(manager));
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"REQUEST_CREATION_FORBIDDEN");
  assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});


test("a concurrent unique-key conflict replays the winning request instead of returning 409",async()=>{
 const existing={id:"req-race-winner",organization_id:"org-a",client_user_id:"client-1",service_code:"HOME_CLEAN",status:"SUBMITTED"};
 let idempotencyLookups=0;
 const calls=[];
 const DB={
  prepare(sql){
   const statement={sql,values:[],bind(...values){this.values=values;return this;},
    async all(){calls.push({op:"all",sql,values:this.values});if(sql.includes("FROM organization_memberships"))return {results:[membership("org-a","CLIENT")]};return {results:[]};},
    async first(){calls.push({op:"first",sql,values:this.values});if(sql.includes("FROM home_service_requests")&&sql.includes("idempotency_key")){idempotencyLookups+=1;return idempotencyLookups===1?null:existing;}return null;}
   };
   return statement;
  },
  async batch(){calls.push({op:"batch"});throw new Error("UNIQUE constraint failed: home_service_requests.idempotency_key");}
 };
 const response=await homeServicesRequests(req("POST","org-a",{service_code:"HOME_CLEAN"},{ "idempotency-key":"request-race-0001" }),{DB},session(client));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.idempotent_replay,true);
 assert.equal(body.request.id,"req-race-winner");
 assert.equal(idempotencyLookups,2);
});
