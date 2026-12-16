import test from 'node:test';
import assert from 'node:assert/strict';
import { enforceCyberShield, handleCyberShieldRoute } from '../src/cyber-shield.js';

function dbReturning(row){
  return {prepare(){return {bind(){return {first:async()=>row,all:async()=>({results:[]}),run:async()=>({meta:{changes:1}})}}}}};
}
const auth={user:{id:'admin-1',role:'gerante'}};

test('Cyber Shield is inert unless the explicit feature flag is enabled',async()=>{
  const result=await enforceCyberShield(new Request('https://example.test/api/anything'),{});
  assert.equal(result.ok,true);
});
test('enabled enforcement fails closed when its HMAC secret is missing',async()=>{
  const result=await enforceCyberShield(new Request('https://example.test/api/anything'),{CYBER_SHIELD_ENABLED:'true',DB:dbReturning(null)});
  assert.equal(result.ok,false);
  assert.equal(result.response.status,503);
});
test('untrusted forwarded headers are not used as client IP',async()=>{
  const req=new Request('https://example.test/api/anything',{headers:{'x-forwarded-for':'203.0.113.10'}});
  const result=await enforceCyberShield(req,{CYBER_SHIELD_ENABLED:'true',CYBER_SHIELD_HASH_KEY:'test-secret',DB:dbReturning(null)});
  assert.equal(result.ok,true);
});
test('active block denies the request with a retry-after value',async()=>{
  const req=new Request('https://example.test/api/anything',{headers:{'cf-connecting-ip':'203.0.113.10'}});
  const result=await enforceCyberShield(req,{CYBER_SHIELD_ENABLED:'true',CYBER_SHIELD_HASH_KEY:'test-secret',DB:dbReturning({reason_code:'BRUTE_FORCE',expires_at:new Date(Date.now()+60000).toISOString()})});
  assert.equal(result.ok,false);
  assert.equal(result.response.status,403);
  assert.ok(Number(result.response.headers.get('retry-after'))>0);
});
test('block management requires administrator authentication',async()=>{
  const req=new Request('https://example.test/api/security/cyber-shield/blocks');
  const result=await handleCyberShieldRoute(req,{CYBER_SHIELD_ENABLED:'true',DB:dbReturning(null)},null);
  assert.equal(result.status,401);
});
test('block management rejects malformed IPs and permanent/overlong bans',async()=>{
  const req=new Request('https://example.test/api/security/cyber-shield/blocks',{method:'POST',headers:{'content-type':'application/json','cf-connecting-ip':'198.51.100.2'},body:JSON.stringify({ip:'not-an-ip',duration_minutes:999999,reason_code:'BRUTE_FORCE'})});
  const result=await handleCyberShieldRoute(req,{CYBER_SHIELD_ENABLED:'true',CYBER_SHIELD_HASH_KEY:'test-secret',DB:dbReturning(null)},auth);
  assert.equal(result.status,400);
});
test('block management endpoint is exempt from its own IP gate for admin recovery',async()=>{
  const req=new Request('https://example.test/api/security/cyber-shield/blocks',{headers:{'cf-connecting-ip':'203.0.113.10'}});
  const result=await enforceCyberShield(req,{CYBER_SHIELD_ENABLED:'true',CYBER_SHIELD_HASH_KEY:'test-secret',DB:dbReturning({reason_code:'BRUTE_FORCE',expires_at:new Date(Date.now()+60000).toISOString()})});
  assert.equal(result.ok,true);
});
