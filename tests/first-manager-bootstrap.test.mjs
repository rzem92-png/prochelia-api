import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fakeDb() {
  const calls = [];
  let userCreated = false;
  return {
    calls,
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() { calls.push({ kind:"first", sql, values:this.values }); if (sql.includes("RETURNING request_count")) return { request_count:1 }; if (sql.includes("security_rate_limits")) return { ready:1 }; return null; },
        async all() { calls.push({ kind:"all", sql, values:this.values }); return { results:[] }; },
        async run() {
          calls.push({ kind:"run", sql, values:this.values });
          if (sql.includes("INSERT INTO users")) {
            if (userCreated) return { meta:{ changes:0 } };
            userCreated = true;
            return { meta:{ changes:1 } };
          }
          return { meta:{ changes:1 } };
        }
      };
      return statement;
    }
  };
}

const token = "preview-one-time-bootstrap-secret";

test("first-manager bootstrap is unavailable unless a one-time token is configured", async () => {
  const db = fakeDb();
  const response = await worker.fetch(new Request("https://api.example.test/api/auth/bootstrap", {
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({email:"owner@example.test",first_name:"Owner",last_name:"Test",password:"long-password-123"})
  }), { DB:db });
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"BOOTSTRAP_NOT_CONFIGURED");
  assert.equal(db.calls.some(x=>x.sql?.includes("INSERT INTO users")),false);
});

test("first-manager bootstrap requires the exact bearer token and never creates a user on failure", async () => {
  const db = fakeDb();
  const response = await worker.fetch(new Request("https://api.example.test/api/auth/bootstrap", {
    method:"POST",
    headers:{"content-type":"application/json",authorization:"Bearer wrong-token"},
    body:JSON.stringify({email:"owner@example.test",first_name:"Owner",last_name:"Test",password:"long-password-123"})
  }), { DB:db, BOOTSTRAP_TOKEN:token });
  assert.equal(response.status,401);
  assert.equal((await response.json()).error,"UNAUTHORIZED");
  assert.equal(db.calls.some(x=>x.sql?.includes("INSERT INTO users")),false);
});

test("first-manager bootstrap creates exactly one active gerante account with a hashed password", async () => {
  const db = fakeDb();
  const payload = {email:" OWNER@EXAMPLE.TEST ",first_name:"Owner",last_name:"Test",phone:"+33123456789",password:"long-password-123"};
  const request = () => new Request("https://api.example.test/api/auth/bootstrap", {
    method:"POST",
    headers:{"content-type":"application/json",authorization:"Bearer "+token},
    body:JSON.stringify(payload)
  });
  const first = await worker.fetch(request(), { DB:db, BOOTSTRAP_TOKEN:token });
  assert.equal(first.status,201);
  const body = await first.json();
  assert.equal(body.created,true);
  assert.equal(body.user.role,"gerante");
  assert.equal(body.user.email,"owner@example.test");
  const insert = db.calls.find(x=>x.sql?.includes("INSERT INTO users"));
  assert.ok(insert);
  assert.match(insert.sql,/SELECT \?, 'gerante'/);
  assert.match(insert.sql,/WHERE NOT EXISTS \(SELECT 1 FROM users\)/);
  assert.notEqual(insert.values[5],payload.password);
  assert.match(insert.values[5],/^pbkdf2\$/);

  const second = await worker.fetch(request(), { DB:db, BOOTSTRAP_TOKEN:token });
  assert.equal(second.status,409);
  assert.equal((await second.json()).error,"BOOTSTRAP_ALREADY_USED");
  assert.equal(db.calls.filter(x=>x.sql?.includes("INSERT INTO users")).length,2);
});

test("first-manager bootstrap rejects invalid and oversized JSON before user creation", async () => {
  const db = fakeDb();
  const invalid = await worker.fetch(new Request("https://api.example.test/api/auth/bootstrap", {
    method:"POST",
    headers:{"content-type":"application/json",authorization:"Bearer "+token},
    body:JSON.stringify({email:"owner@example.test",first_name:"",last_name:"Test",password:"short"})
  }), { DB:db, BOOTSTRAP_TOKEN:token });
  assert.equal(invalid.status,400);
  assert.equal((await invalid.json()).error,"INVALID_BOOTSTRAP_DATA");

  const oversized = await worker.fetch(new Request("https://api.example.test/api/auth/bootstrap", {
    method:"POST",
    headers:{"content-type":"application/json",authorization:"Bearer "+token},
    body:JSON.stringify({email:"owner@example.test",first_name:"x".repeat(9000),last_name:"Test",password:"long-password-123"})
  }), { DB:db, BOOTSTRAP_TOKEN:token });
  assert.equal(oversized.status,413);
  assert.equal((await oversized.json()).error,"PAYLOAD_TOO_LARGE");
  assert.equal(db.calls.some(x=>x.sql?.includes("INSERT INTO users")),false);
});
