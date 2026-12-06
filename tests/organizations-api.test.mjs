import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fakeDb({ user = null, organizations = [], tables = true, count = 0, initialManagerId = user?.id || null } = {}) {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ kind:"first", sql, values:this.values });
          if (sql.includes("FROM sessions s")) return user;
          if (sql.includes("FROM users WHERE lower(role) = 'gerante'")) return initialManagerId ? { id:initialManagerId } : null;
          if (sql.includes("sqlite_master")) return tables ? { name:"present" } : null;
          if (sql.includes("COUNT(*) AS total FROM organizations")) return { total:count };
          return null;
        },
        async all() {
          calls.push({ kind:"all", sql, values:this.values });
          if (sql.includes("FROM organization_memberships om")) return { results:organizations };
          return { results:[] };
        },
        async run() { calls.push({ kind:"run", sql, values:this.values }); return { meta:{changes:1} }; }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({ kind:"batch", statements:statements.map(x=>({sql:x.sql,values:x.values})) });
      return statements.map(()=>({meta:{changes:1}}));
    }
  };
  return db;
}

const sessionUser = {
  id:"user-owner", role:"gerante", email:"owner@example.test",
  first_name:"Owner", last_name:"Test", phone:null, status:"active",
  created_at:"2026-01-01", updated_at:"2026-01-01", session_id:"session-1"
};
const cookie = "prochelia_session=synthetic-session";

test("GET organizations requires an active session and returns only active memberships", async () => {
  const db = fakeDb({user:sessionUser,organizations:[{id:"org-a",display_name:"BELYBUZ France",status:"active",role:"OWNER"}]});
  const response = await worker.fetch(new Request("https://api.example.test/api/organizations",{headers:{cookie}}),{DB:db});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.organizations.length,1);
  assert.equal(body.organizations[0].id,"org-a");
  assert.equal(body.organizations[0].role,"OWNER");
  const query=db.calls.find(x=>x.kind==="all").sql;
  assert.match(query,/om\.user_id = \?/);
  assert.match(query,/om\.status = 'active'/);
  assert.match(query,/o\.status = 'active'/);
  assert.deepEqual(db.calls.find(x=>x.kind==="all").values,["user-owner"]);
});

test("POST organizations atomically creates the first organization and OWNER membership", async () => {
  const db=fakeDb({user:sessionUser,count:0});
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",headers:{cookie,"content-type":"application/json"},
    body:JSON.stringify({display_name:"BELYBUZ France",legal_name:"BELYBUZ SAS",country_code:"FR",role:"ADMIN",owner_user_id:"attacker"})
  }),{DB:db});
  assert.equal(response.status,201);
  const body=await response.json();
  assert.equal(body.organization.membership_role,"OWNER");
  assert.equal(body.organization.id,"belybuz-initial-organization");
  const batch=db.calls.find(x=>x.kind==="batch");
  assert.ok(batch);
  assert.equal(batch.statements.length,2);
  assert.match(batch.statements[0].sql,/INSERT INTO organizations/);
  assert.match(batch.statements[1].sql,/INSERT INTO organization_memberships/);
  assert.match(batch.statements[1].sql,/'OWNER'/);
  assert.ok(batch.statements.every(x=>!x.values.includes("attacker")));
});

test("POST organizations rejects a later platform manager", async () => {
  const laterManager={...sessionUser,id:"user-later"};
  const db=fakeDb({user:laterManager,initialManagerId:"user-owner",count:0});
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",headers:{cookie,"content-type":"application/json"},
    body:JSON.stringify({display_name:"BELYBUZ"})
  }),{DB:db});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"INITIAL_MANAGER_REQUIRED");
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});

test("POST organizations rejects a second bootstrap", async () => {
  const db=fakeDb({user:sessionUser,count:1});
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",headers:{cookie,"content-type":"application/json"},
    body:JSON.stringify({display_name:"Another organization"})
  }),{DB:db});
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,"INITIAL_ORGANIZATION_ALREADY_EXISTS");
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});

test("POST organizations fails closed when migration 0023 tables are absent", async () => {
  const db=fakeDb({user:sessionUser,tables:false,count:0});
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",headers:{cookie,"content-type":"application/json"},
    body:JSON.stringify({display_name:"BELYBUZ"})
  }),{DB:db});
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"ORGANIZATION_MIGRATION_REQUIRED");
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});

test("organization bootstrap rejects unauthenticated callers before organization data access", async () => {
  const db=fakeDb({user:null});
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{method:"POST",body:"{}"}),{DB:db});
  assert.equal(response.status,401);
  assert.equal(db.calls.some(x=>/FROM organizations|FROM organization_memberships|INSERT INTO organizations|INSERT INTO organization_memberships/.test(x.sql || x.statements?.map(y=>y.sql).join(" "))),false);
});

test("organization bootstrap rejects hostile browser Origin before D1 access", async () => {
  let touched=false;
  const db={prepare(){touched=true;throw new Error("unexpected D1 access");}};
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",headers:{cookie,origin:"https://evil.example","content-type":"application/json"},body:"{}"
  }),{DB:db,APP_ENV:"preview",CORS_ORIGIN:"https://preview.example"});
  assert.equal(response.status,403);
  assert.equal(touched,false);
});

test("POST organizations requires JSON content type before reading the body", async () => {
  const db=fakeDb({user:sessionUser,count:0});
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",headers:{cookie,"content-type":"text/plain"},body:"not-json"
  }),{DB:db});
  assert.equal(response.status,415);
  assert.equal((await response.json()).error,"JSON_CONTENT_TYPE_REQUIRED");
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});

test("POST organizations enforces the 8 KiB limit on streamed bodies without Content-Length", async () => {
  const db=fakeDb({user:sessionUser,count:0});
  const payload=JSON.stringify({display_name:"BELYBUZ",padding:"x".repeat(9000)});
  const stream=new ReadableStream({
    start(controller){
      controller.enqueue(new TextEncoder().encode(payload));
      controller.close();
    }
  });
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",headers:{cookie,"content-type":"application/json"},body:stream,duplex:"half"
  }),{DB:db});
  assert.equal(response.status,413);
  assert.equal((await response.json()).error,"PAYLOAD_TOO_LARGE");
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
  assert.equal(db.calls.some(x=>x.sql?.includes("FROM organizations")),false);
});

test("POST organizations accepts a valid numeric Content-Length", async () => {
  const db=fakeDb({user:sessionUser,count:0});
  const payload=JSON.stringify({display_name:"BELYBUZ France"});
  const response=await worker.fetch(new Request("https://api.example.test/api/organizations",{
    method:"POST",
    headers:{cookie,"content-type":"application/json","content-length":String(new TextEncoder().encode(payload).byteLength)},
    body:payload
  }),{DB:db});
  assert.equal(response.status,201);
  assert.equal((await response.json()).organization.display_name,"BELYBUZ France");
});
