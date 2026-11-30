import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import worker from "../src/index.js";

const RATE_WINDOW=900;
const RATE_LIMIT_HASH_KEY="test-only-secret-key-that-is-at-least-32-bytes-long";
function windowStart(){return Math.floor(Date.now()/1000/RATE_WINDOW)*RATE_WINDOW;}
function sha(value){return createHmac("sha256",RATE_LIMIT_HASH_KEY).update(value).digest("base64url");}
function hmacHex(value){return createHmac("sha256",RATE_LIMIT_HASH_KEY).update(value).digest("hex");}
function makeD1({withAuthLimiter=true,withGlobalLimiter=true}={}){
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec("PRAGMA foreign_keys=ON;");
 sqlite.exec(`
  CREATE TABLE users(
   id TEXT PRIMARY KEY, role TEXT NOT NULL, email TEXT UNIQUE, first_name TEXT, last_name TEXT, phone TEXT,
   status TEXT NOT NULL, password_hash TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),token_hash TEXT NOT NULL,expires_at TEXT NOT NULL);
  CREATE TABLE production_security_events(id TEXT PRIMARY KEY,event_type TEXT NOT NULL,route TEXT,subject_hash TEXT,decision TEXT NOT NULL,details_json TEXT DEFAULT '{}',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE security_audit(id TEXT PRIMARY KEY,event_type TEXT NOT NULL,mission_id TEXT,user_id TEXT,actor_role TEXT,result TEXT NOT NULL,metadata_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 `);
 if(withGlobalLimiter)sqlite.exec(`CREATE TABLE security_rate_limits(id TEXT PRIMARY KEY,bucket TEXT NOT NULL,subject_hash TEXT NOT NULL,window_start TEXT NOT NULL,request_count INTEGER NOT NULL DEFAULT 0,UNIQUE(bucket,subject_hash,window_start));`);
 if(withAuthLimiter)sqlite.exec(`CREATE TABLE auth_login_rate_limits(id TEXT PRIMARY KEY,bucket TEXT NOT NULL,subject_hash TEXT NOT NULL,window_start INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(bucket,subject_hash,window_start));`);
 const statements=[];
 const d1={
  prepare(sql){
   let params=[];
   statements.push(sql);
   return{
    bind(...values){params=values;return this;},
    first(){return sqlite.prepare(sql).get(...params)??null;},
    all(){return{results:sqlite.prepare(sql).all(...params)};},
    run(){const r=sqlite.prepare(sql).run(...params);return{meta:{changes:Number(r.changes)}};}
   };
  },
  async batch(batch){
   sqlite.exec("BEGIN IMMEDIATE;");
   try{const r=batch.map(s=>s.run());sqlite.exec("COMMIT;");return r;}
   catch(e){sqlite.exec("ROLLBACK;");throw e;}
  }
 };
 return{sqlite,d1,statements};
}
function req(body,ip="203.0.113.20",contentType="application/json"){
 return new Request("https://api.example/api/auth/login",{method:"POST",headers:{"content-type":contentType,"cf-connecting-ip":ip},body});
}
function body(email,password="incorrect-password"){return JSON.stringify({email,password});}
async function passwordHash(password){
 const salt=Uint8Array.from({length:16},(_,i)=>i+1);
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),{name:"PBKDF2"},false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:100000,hash:"SHA-256"},key,256);
 const b64=x=>Buffer.from(x).toString("base64url");
 return `pbkdf2$100000$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

test("login fails closed when auth limiter migration is absent without request-time DDL",async()=>{
 const{d1,statements}=makeD1({withAuthLimiter:false});
 const response=await worker.fetch(req(body("missing@example.test")), {DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,"LOGIN_RATE_LIMIT_UNAVAILABLE");
 assert.doesNotMatch(statements.join("\n"),/CREATE TABLE|CREATE INDEX|ALTER TABLE/i);
});

test("login body is bounded and malformed requests count only the IP bucket",async()=>{
 const{sqlite,d1,statements}=makeD1();
 const oversized=await worker.fetch(req(JSON.stringify({email:"large@example.test",password:"x".repeat(9000)})),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(oversized.status,413);
 const malformed=await worker.fetch(req("{"),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(malformed.status,400);
 const wrongType=await worker.fetch(req("{}", "203.0.113.20","text/plain"),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(wrongType.status,415);
 const row=sqlite.prepare("SELECT attempts FROM auth_login_rate_limits WHERE bucket='ip' AND subject_hash=? AND window_start=?").get(sha("ip:203.0.113.20"),windowStart());
 assert.equal(row.attempts,3);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits WHERE bucket='email'").get().n,0);
 assert.doesNotMatch(statements.join("\n"),/CREATE TABLE|CREATE INDEX|ALTER TABLE/i);
});

test("five failed attempts for one email block the sixth and set Retry-After",async()=>{
 const{sqlite,d1}=makeD1(),email="person@example.test",ip="203.0.113.21";
 for(let i=0;i<5;i++){
  const r=await worker.fetch(req(body(email),ip),{DB:d1,RATE_LIMIT_HASH_KEY});
  assert.equal(r.status,401);
 }
 const blocked=await worker.fetch(req(body(email),ip),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(blocked.status,429);
 assert.ok(Number(blocked.headers.get("retry-after"))>=1);
 assert.equal((await blocked.json()).error,"LOGIN_RATE_LIMITED");
 assert.equal(sqlite.prepare("SELECT attempts FROM auth_login_rate_limits WHERE bucket='email' AND subject_hash=? AND window_start=?").get(sha("email:"+email),windowStart()).attempts,6,"the blocked sixth reservation is also recorded");
});

test("IP bucket counts failures across distinct email addresses",async()=>{
 const{sqlite,d1}=makeD1(),ip="203.0.113.22";
 for(let i=0;i<20;i++){
  const r=await worker.fetch(req(body(`person${i}@example.test`),ip),{DB:d1,RATE_LIMIT_HASH_KEY});
  assert.equal(r.status,401);
 }
 const ipRow=sqlite.prepare("SELECT attempts FROM auth_login_rate_limits WHERE bucket='ip' AND subject_hash=? AND window_start=?").get(sha("ip:"+ip),windowStart());
 assert.equal(ipRow.attempts,20);
 const blocked=await worker.fetch(req(body("another@example.test"),ip),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(blocked.status,429);
});

test("successful login clears email failures but preserves IP history",async()=>{
 const{sqlite,d1}=makeD1(),email="valid@example.test",ip="203.0.113.23",password="correct-password-123";
 const hash=await passwordHash(password);
 sqlite.prepare("INSERT INTO users(id,role,email,first_name,last_name,status,password_hash) VALUES(?,?,?,?,?,?,?)").run("u1","client",email,"Test","User","active",hash);
 for(let i=0;i<4;i++)await worker.fetch(req(body(email),ip),{DB:d1,RATE_LIMIT_HASH_KEY});
 const success=await worker.fetch(req(body(email,password),ip),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(success.status,200);
 assert.ok(success.headers.get("set-cookie")?.includes("HttpOnly"));
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits WHERE bucket='email' AND subject_hash=?").get(sha("email:"+email)).n,0);
 assert.equal(sqlite.prepare("SELECT attempts FROM auth_login_rate_limits WHERE bucket='ip' AND subject_hash=? AND window_start=?").get(sha("ip:"+ip),windowStart()).attempts,5,"IP limiter counts login attempts, including a successful login");
});

test("global mutating rate limiter also fails closed if its migration is missing",async()=>{
 const{d1,statements}=makeD1({withGlobalLimiter:false});
 const response=await worker.fetch(req(body("person@example.test")), {DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,"RATE_LIMIT_STORAGE_UNAVAILABLE");
 assert.doesNotMatch(statements.join("\n"),/CREATE TABLE|CREATE INDEX|ALTER TABLE/i);
});

test("concurrent same-email attempts cannot exceed the five-attempt reservation limit",async()=>{
 const{sqlite,d1}=makeD1();
 const email="parallel@example.test";
 const responses=await Promise.all(Array.from({length:6},(_,i)=>worker.fetch(req(body(email),"203.0.113."+(30+i)),{DB:d1,RATE_LIMIT_HASH_KEY})));
 const statuses=responses.map(r=>r.status).sort((a,b)=>a-b);
 assert.deepEqual(statuses,[401,401,401,401,401,429]);
 assert.equal(sqlite.prepare("SELECT attempts FROM auth_login_rate_limits WHERE bucket='email' AND subject_hash=? AND window_start=?").get(sha("email:"+email),windowStart()).attempts,6);
});

test("concurrent same-IP attempts cannot exceed the twenty-attempt reservation limit",async()=>{
 const{sqlite,d1}=makeD1();
 const ip="203.0.113.50";
 const responses=await Promise.all(Array.from({length:21},(_,i)=>worker.fetch(req(body("parallel"+i+"@example.test"),ip),{DB:d1,RATE_LIMIT_HASH_KEY})));
 const statuses=responses.map(r=>r.status).sort((a,b)=>a-b);
 assert.deepEqual(statuses,[...Array(20).fill(401),429]);
 assert.equal(sqlite.prepare("SELECT COALESCE(SUM(attempts),0) AS attempts FROM auth_login_rate_limits WHERE bucket='ip' AND subject_hash=?").get(sha("ip:"+ip)).attempts,20,"the generic sensitive-route limiter rejects request 21 before the login limiter reserves it");
});

test("concurrent login requests cannot race past the atomic global sensitive-route limiter",async()=>{
 const{sqlite,d1}=makeD1(),ip="203.0.113.70";
 const responses=await Promise.all(Array.from({length:21},(_,i)=>worker.fetch(req(body("global"+i+"@example.test"),ip),{DB:d1,RATE_LIMIT_HASH_KEY})));
 const statuses=responses.map(r=>r.status).sort((a,b)=>a-b);
 assert.deepEqual(statuses,[...Array(20).fill(401),429]);
 const subject=hmacHex(ip);
 const globalCount=sqlite.prepare("SELECT COALESCE(SUM(request_count),0) AS n FROM security_rate_limits WHERE bucket='SENSITIVE:AUTH' AND subject_hash=?").get(subject).n;
 assert.equal(globalCount,21,"blocked reservation must be recorded, and concurrency must not bypass the 20-request limit");
 const authIpCount=sqlite.prepare("SELECT COALESCE(SUM(attempts),0) AS n FROM auth_login_rate_limits WHERE bucket='ip' AND subject_hash=?").get(sha("ip:"+ip)).n;
 assert.equal(authIpCount,20,"the global gate rejects the final request before the login limiter");
 const additional=await Promise.all([21,22].map(i=>worker.fetch(req(body("extra"+i+"@example.test"),ip),{DB:d1,RATE_LIMIT_HASH_KEY})));
 assert.deepEqual(additional.map(r=>r.status),[429,429]);
 const capped=sqlite.prepare("SELECT COALESCE(SUM(request_count),0) AS n FROM security_rate_limits WHERE bucket='SENSITIVE:AUTH' AND subject_hash=?").get(subject).n;
 assert.equal(capped,21,"family counter stops at limit plus one and remains bounded");
});

test("invalid email format returns credential error and still counts the trusted IP",async()=>{
 const{sqlite,d1}=makeD1();
 const ip="203.0.113.60";
 const response=await worker.fetch(req(body("not-an-email"),ip),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,"INVALID_CREDENTIALS");
 assert.equal(sqlite.prepare("SELECT attempts FROM auth_login_rate_limits WHERE bucket='ip' AND subject_hash=? AND window_start=?").get(sha("ip:"+ip),windowStart()).attempts,1);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits WHERE bucket='email'").get().n,0);
});
test("unknown, inactive and malformed-hash accounts still perform one PBKDF2 verification",async()=>{
 const original=crypto.subtle.deriveBits;
 let calls=0;
 crypto.subtle.deriveBits=async function(...args){calls++;return original.apply(this,args);};
 try {
  const cases=[
   {email:"unknown@example.test",insert:null},
   {email:"inactive@example.test",insert:["u-inactive","inactive@example.test","inactive",null]},
   {email:"corrupt@example.test",insert:["u-corrupt","corrupt@example.test","active","not-a-pbkdf2-hash"]}
  ];
  for(const [index,item] of cases.entries()){
   const{sqlite,d1}=makeD1();
   if(item.insert){
    sqlite.prepare("INSERT INTO users(id,role,email,first_name,last_name,status,password_hash) VALUES(?,?,?,?,?,?,?)")
      .run(item.insert[0],"client",item.insert[1],"Test","User",item.insert[2],item.insert[3]);
   }
   calls=0;
   const response=await worker.fetch(req(body(item.email,"wrong-password-123"),"203.0.113."+String(80+index)),{DB:d1,RATE_LIMIT_HASH_KEY});
   assert.equal(response.status,401);
   assert.equal(calls,1, item.email+" must perform one PBKDF2 verification using the account hash or dummy hash");
  }
 } finally {
  crypto.subtle.deriveBits=original;
 }
});


test("login limiter fails closed when HMAC privacy secret is missing",async()=>{
 const{d1,statements}=makeD1();
 const response=await worker.fetch(req(body("person@example.test")), {DB:d1});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,"RATE_LIMIT_HASH_KEY_UNAVAILABLE");
 assert.doesNotMatch(statements.join("\\n"),/CREATE TABLE|CREATE INDEX|ALTER TABLE/i);
});
test("missing trusted CF-Connecting-IP never falls back to X-Forwarded-For",async()=>{
 const{sqlite,d1}=makeD1();
 const response=await worker.fetch(new Request("https://api.example/api/auth/login",{
  method:"POST",
  headers:{"content-type":"application/json","x-forwarded-for":"198.51.100.77"},
  body:body("forwarded@example.test")
 }),{DB:d1,RATE_LIMIT_HASH_KEY});
 assert.equal(response.status,503,"missing trusted edge IP fails closed; spoofed XFF is not accepted");
 assert.equal((await response.json()).error,"RATE_LIMIT_TRUSTED_IP_UNAVAILABLE");
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits").get().n,0,"no untrusted IP/email bucket is reserved without a trusted edge IP");
});


// Scheduled retention cleanup is opt-in, bounded, and never part of an HTTP request.
test("auth login limiter retention cleanup is disabled by default and ignores other cron events",async()=>{
 const{d1,statements}=makeD1();
 const tasks=[];
 const ctx={waitUntil(p){tasks.push(p);}};
 await worker.scheduled({cron:"0 * * * *"},{DB:d1},ctx);
 await worker.scheduled({cron:"0 5 * * *"},{DB:d1,AUTH_LOGIN_RATE_LIMIT_CLEANUP_ENABLED:"true"},ctx);
 assert.equal(tasks.length,0);
 assert.equal(statements.length,0);
});

test("scheduled retention cleanup deletes at most 500 expired rows per run and keeps the 24h cutoff",async()=>{
 const{sqlite,d1,statements}=makeD1();
 const nowSeconds=Math.floor(Date.now()/1000);
 const cutoff=nowSeconds-24*60*60;
 const oldStart=cutoff-900;
 const insert=sqlite.prepare("INSERT INTO auth_login_rate_limits(id,bucket,subject_hash,window_start,attempts) VALUES(?,?,?,?,1)");
 for(let i=0;i<501;i++)insert.run("expired-"+i,"ip","expired-subject-"+i,oldStart);
 insert.run("at-cutoff","ip","cutoff-subject",cutoff);
 insert.run("recent","ip","recent-subject",cutoff+900);
 const originalNow=Date.now;
 Date.now=()=>nowSeconds*1000;
 try{
  const tasks=[];
  const ctx={waitUntil(p){tasks.push(p);}};
  await worker.scheduled({cron:"0 * * * *"},{DB:d1,AUTH_LOGIN_RATE_LIMIT_CLEANUP_ENABLED:"true"},ctx);
  await Promise.all(tasks);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits WHERE window_start < ?").get(cutoff).n,1,"one expired row remains after the first bounded batch");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits WHERE window_start >= ?").get(cutoff).n,2,"cutoff and recent windows are retained");
  assert.equal(statements.filter(sql=>/^\s*DELETE\s+FROM\s+auth_login_rate_limits/i.test(sql)).length,1);
  assert.match(statements.find(sql=>/^\s*DELETE\s+FROM\s+auth_login_rate_limits/i.test(sql)),/LIMIT\s*\?/i);
  assert.doesNotMatch(statements.join("\n"),/CREATE TABLE|CREATE INDEX|ALTER TABLE/i);
  const second=[];
  await worker.scheduled({cron:"0 * * * *"},{DB:d1,AUTH_LOGIN_RATE_LIMIT_CLEANUP_ENABLED:"true"},{waitUntil(p){second.push(p);}});
  await Promise.all(second);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits WHERE window_start < ?").get(cutoff).n,0,"the next scheduled batch drains the remaining expired row");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM auth_login_rate_limits WHERE window_start >= ?").get(cutoff).n,2);
 }finally{
  Date.now=originalNow;
 }
});

test("scheduled retention cleanup fails visibly when storage or migration is missing without runtime DDL",async()=>{
 const{d1,statements}=makeD1({withAuthLimiter:false});
 const tasks=[];
 await worker.scheduled({cron:"0 * * * *"},{DB:d1,AUTH_LOGIN_RATE_LIMIT_CLEANUP_ENABLED:"true"},{waitUntil(p){tasks.push(p);}});
 await assert.rejects(Promise.all(tasks));
 assert.doesNotMatch(statements.join("\n"),/CREATE TABLE|CREATE INDEX|ALTER TABLE/i);
});
