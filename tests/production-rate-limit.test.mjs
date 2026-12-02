import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { productionRateLimit } from "../src/production-rate-limit.js";

function json(data, status=200, headers={}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
}
function request(method="POST", path="/api/mission", headers={}) {
  return new Request("https://belybuz.test"+path, { method, headers: {"CF-Connecting-IP":"203.0.113.10", ...headers} });
}
class SqliteD1 {
  constructor() {
    this.db = new DatabaseSync(":memory:");
    this.db.exec(`CREATE TABLE security_rate_limits (
      id TEXT PRIMARY KEY, bucket TEXT NOT NULL, subject_hash TEXT NOT NULL,
      window_start TEXT NOT NULL, request_count INTEGER NOT NULL DEFAULT 0 CHECK(request_count >= 0),
      UNIQUE(bucket,subject_hash,window_start)
    );`);
    this.statements = [];
  }
  prepare(sql) {
    this.statements.push(sql);
    const db=this.db;
    return { bind(...params) { return { first() { return db.prepare(sql).get(...params) || null; }, all() { return {results: db.prepare(sql).all(...params)}; } }; } };
  }
  close(){this.db.close();}
}
const TEST_HASH_SECRET = "test-only-rate-limit-hash-secret-32-bytes";

async function run(req,db,now=120,jsonFn=json,secret=TEST_HASH_SECRET) {
  return productionRateLimit(req,{DB:db,RATE_LIMIT_HASH_SECRET:secret},jsonFn,"TEST",now);
}

test("GET/HEAD bypass the limiter without touching D1", async()=>{
  const db=new SqliteD1();
  assert.deepEqual(await run(request("GET"),db),{ok:true});
  assert.deepEqual(await run(request("HEAD"),db),{ok:true});
  assert.equal(db.statements.length,0);
  db.close();
});

test("ignores X-Forwarded-For and fails closed when Cloudflare IP is absent",async()=>{
  const db=new SqliteD1();
  const result=await run(new Request("https://belybuz.test/api/auth/login",{method:"POST",headers:{"X-Forwarded-For":"198.51.100.1"}}),db);
  assert.equal(result.ok,false);assert.equal(result.response.status,503);
  assert.equal((await result.response.json()).error,"RATE_LIMIT_TRUSTED_IP_UNAVAILABLE");
  assert.equal(db.statements.length,0);
  db.close();
});

test("only hashes CF-Connecting-IP, never the spoofable XFF value",async()=>{
  const db=new SqliteD1();
  const req=request("POST","/api/auth/login",{"CF-Connecting-IP":"203.0.113.10","X-Forwarded-For":"198.51.100.1"});
  assert.equal((await run(req,db)).ok,true);
  const stored=db.db.prepare("SELECT subject_hash FROM security_rate_limits LIMIT 1").get();
  const otherReq=request("POST","/api/auth/login",{"CF-Connecting-IP":"203.0.113.10","X-Forwarded-For":"203.0.113.99"});
  assert.equal((await run(otherReq,db)).ok,true);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='SENSITIVE:AUTH'").get().request_count,2);
  assert.equal(stored.subject_hash.length,64);
  db.close();
});

test("atomic sensitive-route counter permits 20 and blocks the 21st with Retry-After",async()=>{
  const db=new SqliteD1(), req=request("POST","/api/complaints",{"CF-Connecting-IP":"203.0.113.10"});
  for(let i=1;i<=20;i++) assert.equal((await run(req,db,120)).ok,true);
  const blocked=await run(req,db,120);
  assert.equal(blocked.ok,false);assert.equal(blocked.response.status,429);
  assert.equal(blocked.response.headers.get("retry-after"),"60");
  assert.equal((await blocked.response.json()).error,"RATE_LIMITED");
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='SENSITIVE:COMPLAINTS'").get().request_count,21);
  db.close();
});

test("general route limit is 120; window resets atomically",async()=>{
  const db=new SqliteD1(), req=request("POST","/api/mission",{"CF-Connecting-IP":"203.0.113.10"});
  for(let i=1;i<=120;i++) assert.equal((await run(req,db,120)).ok,true);
  assert.equal((await run(req,db,120)).response.status,429);
  assert.equal((await run(req,db,180)).ok,true);
  assert.equal(db.db.prepare("SELECT COUNT(DISTINCT window_start) AS n FROM security_rate_limits WHERE bucket='GENERAL'").get().n,2);
  db.close();
});

test("parallel calls increment a single unique bucket without lost updates",async()=>{
  const db=new SqliteD1(), req=request("POST","/api/mission",{"CF-Connecting-IP":"203.0.113.10"});
  const results=await Promise.all(Array.from({length:80},()=>run(req,db,120)));
  assert.equal(results.filter(r=>r.ok).length,80);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='GENERAL'").get().request_count,80);
  db.close();
});

test("sensitive family counter aggregates across multiple security routes",async()=>{
  const db=new SqliteD1();
  const verify=request("POST","/api/security/code/verify",{"CF-Connecting-IP":"203.0.113.10"});
  const resend=request("POST","/api/security/resend",{"CF-Connecting-IP":"203.0.113.10"});
  for(let i=0;i<10;i++) assert.equal((await run(verify,db,120)).ok,true);
  for(let i=0;i<10;i++) assert.equal((await run(resend,db,120)).ok,true);
  const blocked=await run(resend,db,120);
  assert.equal(blocked.response.status,429);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='SENSITIVE:SECURITY'").get().request_count,21);
  db.close();
});

test("general aggregate counter prevents path rotation across unclassified routes",async()=>{
  const db=new SqliteD1();
  const mission=request("POST","/api/mission",{"CF-Connecting-IP":"203.0.113.10"});
  const availability=request("POST","/api/availability",{"CF-Connecting-IP":"203.0.113.10"});
  for(let i=0;i<60;i++) assert.equal((await run(mission,db,120)).ok,true);
  for(let i=0;i<60;i++) assert.equal((await run(availability,db,120)).ok,true);
  const blocked=await run(mission,db,120);
  assert.equal(blocked.response.status,429);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='GENERAL'").get().request_count,121);
  db.close();
});

test("missing or failing limiter storage returns 503 and never fails open",async()=>{
  const missing=await productionRateLimit(request("POST","/api/mission",{"CF-Connecting-IP":"203.0.113.10"}),{RATE_LIMIT_HASH_SECRET:TEST_HASH_SECRET},json,"TEST",120);
  assert.equal(missing.response.status,503);
  const failing={prepare(){throw new Error("database unavailable");}};
  const result=await productionRateLimit(request("POST","/api/mission",{"CF-Connecting-IP":"203.0.113.10"}),{DB:failing,RATE_LIMIT_HASH_SECRET:TEST_HASH_SECRET},json,"TEST",120);
  assert.equal(result.response.status,503);
  assert.equal((await result.response.json()).error,"RATE_LIMIT_STORAGE_UNAVAILABLE");
});

test("limiter executes only a single atomic INSERT/UPSERT statement; no runtime DDL",async()=>{
  const db=new SqliteD1();
  await run(request("POST","/api/mission",{"CF-Connecting-IP":"203.0.113.10"}),db);
  assert.equal(db.statements.length,1);
  assert.match(db.statements[0],/^INSERT INTO security_rate_limits/i);
  assert.match(db.statements[0],/ON CONFLICT\(bucket,subject_hash,window_start\)\s*DO UPDATE/i);
  assert.match(db.statements[0],/RETURNING bucket,request_count/i);
  assert.match(db.statements[0],/VALUES\(\?,\?,\?,\?,1\)/i);
  assert.doesNotMatch(db.statements[0],/CREATE|ALTER|DROP|INSERT OR IGNORE/i);
  db.close();
});

test("rejects malformed or non-IP CF-Connecting-IP values fail-closed",async()=>{
  const db=new SqliteD1();
  for (const ip of ["garbage","999.1.1.1","192.168.001.1","203.0.113.1,198.51.100.2","2001:::1","2001:db8::gg","[2001:db8::1]","fe80::1%eth0","1.2.3"]) {
    const result=await run(request("POST","/api/mission",{"CF-Connecting-IP":ip}),db);
    assert.equal(result.ok,false,ip);
    assert.equal(result.response.status,503,ip);
    assert.equal((await result.response.json()).error,"RATE_LIMIT_TRUSTED_IP_UNAVAILABLE",ip);
  }
  assert.equal(db.statements.length,0);
  db.close();
});

test("normalizes equivalent IPv6 spellings to the same rate-limit subject",async()=>{
  const db=new SqliteD1();
  const first=request("POST","/api/mission",{"CF-Connecting-IP":"2001:0db8:0000:0000:0000:0000:0000:0001"});
  const second=request("POST","/api/mission",{"CF-Connecting-IP":"2001:db8::1"});
  assert.equal((await run(first,db)).ok,true);
  assert.equal((await run(second,db)).ok,true);
  assert.equal(db.db.prepare("SELECT COUNT(DISTINCT subject_hash) AS n FROM security_rate_limits").get().n,1);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='GENERAL'").get().request_count,2);
  db.close();
});

test("IPv4-mapped IPv6 shares limiter identity with native IPv4",async()=>{
  const db=new SqliteD1();
  const mapped=request("POST","/api/mission",{"CF-Connecting-IP":"::ffff:192.0.2.10"});
  const native=request("POST","/api/mission",{"CF-Connecting-IP":"192.0.2.10"});
  assert.equal((await run(mapped,db)).ok,true);
  assert.equal((await run(native,db)).ok,true);
  assert.equal(db.db.prepare("SELECT COUNT(DISTINCT subject_hash) AS n FROM security_rate_limits").get().n,1);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='GENERAL'").get().request_count,2);
  db.close();
});


test("unique path flooding cannot create unbounded route bucket rows",async()=>{
  const db=new SqliteD1();
  const ip={"CF-Connecting-IP":"203.0.113.10"};
  for(let i=0;i<300;i++){
    const sensitive=request("POST",`/api/security/unknown/${i}/${"x".repeat(i%20)}`,ip);
    const general=request("POST",`/unknown-route/${i}`,ip);
    await run(sensitive,db,120);
    await run(general,db,120);
  }
  const total=db.db.prepare("SELECT COUNT(*) AS n FROM security_rate_limits").get().n;
  assert.equal(total,2,"one stable key per family regardless of path cardinality");
  assert.equal(db.db.prepare("SELECT COUNT(DISTINCT bucket) AS n FROM security_rate_limits").get().n,2);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='SENSITIVE:SECURITY'").get().request_count,300);
  assert.equal(db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket='GENERAL'").get().request_count,300);
  db.close();
});


test("missing or weak HMAC secret fails closed before D1",async()=>{
  const db=new SqliteD1();
  for (const secret of [undefined,"","too-short"]) {
    const result=await productionRateLimit(
      request("POST","/api/mission",{"CF-Connecting-IP":"203.0.113.10"}),
      {DB:db,RATE_LIMIT_HASH_SECRET:secret},json,"TEST",120
    );
    assert.equal(result.ok,false);
    assert.equal(result.response.status,503);
    assert.equal((await result.response.json()).error,"RATE_LIMIT_HASH_KEY_UNAVAILABLE");
  }
  assert.equal(db.statements.length,0);
  db.close();
});

test("canonical path aliases stay in the sensitive family bucket",async()=>{
  const db=new SqliteD1();
  const paths=[
    "/api/auth/login",
    "/api//auth/login",
    "/api/%61uth/login",
    "/api/auth/./login",
    "/api/auth/%256cogin"
  ];
  for(const path of paths){
    const result=await run(request("POST",path,{"CF-Connecting-IP":"203.0.113.10"}),db,120);
    assert.equal(result.ok,true,path);
  }
  const row=db.db.prepare("SELECT bucket,request_count FROM security_rate_limits").get();
  assert.equal(row.bucket,"SENSITIVE:AUTH");
  assert.equal(row.request_count,5);
  db.close();
});

test("malformed and over-encoded paths fail closed before D1",async()=>{
  const db=new SqliteD1();
  for(const path of ["/api/auth/%","/api/auth/%2525252525252525252525252525252525252flogin",
    "/api/auth/%5Clogin"]){
    const result=await run(request("POST",path,{"CF-Connecting-IP":"203.0.113.10"}),db,120);
    assert.equal(result.ok,false,path);
    assert.equal(result.response.status,503,path);
    assert.equal((await result.response.json()).error,"RATE_LIMIT_INVALID_PATH",path);
  }
  assert.equal(db.statements.length,0);
  db.close();
});


test("high-risk operational, finance, commercial, configuration and personal-data writes use dedicated sensitive buckets",async()=>{
  const db=new SqliteD1();
  const routes=[
    ["/api/cases","SENSITIVE:OPERATIONS"],
    ["/api/cases/approve","SENSITIVE:OPERATIONS"],
    ["/api/ops/case/execute","SENSITIVE:OPERATIONS"],
    ["/api/ops/outbox/process","SENSITIVE:OPERATIONS"],
    ["/api/finance/forecast","SENSITIVE:FINANCE"],
    ["/api/finance/export","SENSITIVE:FINANCE"],
    ["/api/finance/entry","SENSITIVE:FINANCE"],
    ["/api/finance/problem","SENSITIVE:FINANCE"],
    ["/api/finance/problem/resolve","SENSITIVE:FINANCE"],
    ["/api/pricing/quote","SENSITIVE:COMMERCIAL"],
    ["/api/strategic/promotions","SENSITIVE:COMMERCIAL"],
    ["/api/strategic/promotions/recommend","SENSITIVE:COMMERCIAL"],
    ["/api/strategic/promotions/activate","SENSITIVE:COMMERCIAL"],
    ["/api/settings/phase","SENSITIVE:CONFIGURATION"],
    ["/api/metiers/suggest","SENSITIVE:CONFIGURATION"],
    ["/api/clients/score","SENSITIVE:PERSONAL_DATA"],
    ["/api/loyalty/update","SENSITIVE:PERSONAL_DATA"],
    ["/api/quality","SENSITIVE:PERSONAL_DATA"],
    ["/api/copilot/commercial/prospect","SENSITIVE:PERSONAL_DATA"],
    ["/api/copilot/commercial/prospect-sheet","SENSITIVE:PERSONAL_DATA"],
    ["/api/copilot/recruitment/candidate","SENSITIVE:PERSONAL_DATA"]
  ];
  for(const [path] of routes){
    const result=await run(request("POST",path,{"CF-Connecting-IP":"203.0.113.44"}),db,120);
    assert.equal(result.ok,true,path);
  }
  const expected=new Map([
    ["SENSITIVE:OPERATIONS",4],
    ["SENSITIVE:FINANCE",5],
    ["SENSITIVE:COMMERCIAL",4],
    ["SENSITIVE:CONFIGURATION",2],
    ["SENSITIVE:PERSONAL_DATA",6]
  ]);
  for(const [bucket,count] of expected){
    const row=db.db.prepare("SELECT request_count FROM security_rate_limits WHERE bucket=?").get(bucket);
    assert.equal(row.request_count,count,bucket);
  }
  db.close();
});
