// NEXUS SUPRA CYBER SHIELD — conservative IP enforcement.
const REASONS = new Set(['BRUTE_FORCE','AUTOMATED_ABUSE','CREDENTIAL_STUFFING','SECURITY_INCIDENT','OTHER']);
function json(data,status=200,headers={}) {
  return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=UTF-8','cache-control':'no-store',...headers}});
}
function clean(v){ return typeof v==='string' ? v.trim() : ''; }
function validIp(value){
  const ip=clean(value);
  if(ip.length>45 || !ip) return false;
  if(ip.includes(':')){
    try { new URL('http://['+ip+']/'); return /^[0-9a-fA-F:]+$/.test(ip); }
    catch { return false; }
  }
  const p=ip.split('.');
  return p.length===4 && p.every(x=>/^\d{1,3}$/.test(x) && Number(x)>=0 && Number(x)<=255);
}
async function digestIp(ip,env){
  const secret=clean(env?.CYBER_SHIELD_HASH_KEY);
  if(!secret) throw new Error('CYBER_SHIELD_HASH_KEY_NOT_CONFIGURED');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ip));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function clientIp(request){
  // Cloudflare Workers must be the trusted edge. Never trust X-Forwarded-For supplied by clients.
  return clean(request.headers.get('CF-Connecting-IP'));
}
async function writeEvent(env,type,ipHash,route,reason,actor,details={}){
  await env.DB.prepare(`INSERT INTO cyber_security_events
    (id,event_type,ip_hash,route,reason_code,actor_user_id,details_json)
    VALUES(?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(),type,ipHash||null,route||null,reason||null,actor||null,JSON.stringify(details)).run();
}
export async function handleCyberShieldRoute(request,env,auth){
  const url=new URL(request.url);
  if(url.pathname!=='/api/security/cyber-shield/blocks') return null;
  if(env?.CYBER_SHIELD_ENABLED!=='true') return json({ok:false,error:'CYBER_SHIELD_DISABLED'},503);
  if(!auth?.user) return json({ok:false,error:'UNAUTHENTICATED'},401);
  if(auth.user.role!=='gerante') return json({ok:false,error:'FORBIDDEN'},403);
  if(!env?.DB) return json({ok:false,error:'DATABASE_UNAVAILABLE'},503);
  if(!clean(env?.CYBER_SHIELD_HASH_KEY)) return json({ok:false,error:'CYBER_SHIELD_HASH_KEY_NOT_CONFIGURED'},503);
  if(request.method==='GET'){
    const rows=await env.DB.prepare(`SELECT ip_hash,reason_code,status,created_at,expires_at,revoked_at
      FROM cyber_ip_blocks WHERE status='ACTIVE' AND datetime(expires_at)>CURRENT_TIMESTAMP
      ORDER BY created_at DESC LIMIT 200`).all();
    return json({ok:true,blocks:rows.results||[],ip_values:'NEVER_STORED',version:'CYBER-SHIELD-0.1'});
  }
  if(request.method==='POST'){
    const body=await request.json().catch(()=>null);
    const ip=clean(body?.ip);
    const minutes=Number(body?.duration_minutes);
    const reason=clean(body?.reason_code);
    if(!validIp(ip) || !Number.isInteger(minutes) || minutes<5 || minutes>1440 || !REASONS.has(reason))
      return json({ok:false,error:'INVALID_BLOCK_PARAMETERS',allowed_duration_minutes:'5..1440',allowed_reason_codes:[...REASONS]},400);
    const ipHash=await digestIp(ip,env);
    const currentIp=clientIp(request);
    if(validIp(currentIp) && ipHash===await digestIp(currentIp,env)) return json({ok:false,error:'SELF_BLOCK_FORBIDDEN'},409);
    const expiresAt=new Date(Date.now()+minutes*60000).toISOString();
    await env.DB.prepare(`INSERT INTO cyber_ip_blocks(ip_hash,reason_code,status,created_by,expires_at)
      VALUES(?,?,'ACTIVE',?,?)
      ON CONFLICT(ip_hash) DO UPDATE SET reason_code=excluded.reason_code,status='ACTIVE',
      created_by=excluded.created_by,created_at=CURRENT_TIMESTAMP,expires_at=excluded.expires_at,revoked_at=NULL`)
      .bind(ipHash,reason,auth.user.id,expiresAt).run();
    await writeEvent(env,'IP_BLOCK_CREATED',ipHash,url.pathname,reason,auth.user.id,{duration_minutes:minutes});
    return json({ok:true,status:'ACTIVE',ip_hash:ipHash,expires_at:expiresAt,permanent:false},201);
  }
  if(request.method==='DELETE'){
    const body=await request.json().catch(()=>null);
    const ip=clean(body?.ip);
    if(!validIp(ip)) return json({ok:false,error:'INVALID_IP'},400);
    const ipHash=await digestIp(ip,env);
    await env.DB.prepare(`UPDATE cyber_ip_blocks SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP
      WHERE ip_hash=? AND status='ACTIVE'`).bind(ipHash).run();
    await writeEvent(env,'IP_BLOCK_REVOKED',ipHash,url.pathname,'ADMIN_UNBLOCK',auth.user.id);
    return json({ok:true,status:'REVOKED'});
  }
  return json({ok:false,error:'METHOD_NOT_ALLOWED'},405,{'allow':'GET, POST, DELETE'});
}
export async function enforceCyberShield(request,env){
  if(new URL(request.url).pathname==='/api/security/cyber-shield/blocks') return {ok:true};
  if(env?.CYBER_SHIELD_ENABLED!=='true') return {ok:true};
  if(!env?.DB) return {ok:false,response:json({ok:false,error:'DATABASE_UNAVAILABLE'},503)};
  if(!clean(env?.CYBER_SHIELD_HASH_KEY)) return {ok:false,response:json({ok:false,error:'CYBER_SHIELD_HASH_KEY_NOT_CONFIGURED'},503)};
  const ip=clientIp(request);
  // Without a trusted Cloudflare edge address, skip IP decisions rather than trust spoofable headers.
  if(!validIp(ip)) return {ok:true};
  const ipHash=await digestIp(ip,env);
  const block=await env.DB.prepare(`SELECT reason_code,expires_at FROM cyber_ip_blocks
    WHERE ip_hash=? AND status='ACTIVE' AND datetime(expires_at)>CURRENT_TIMESTAMP LIMIT 1`).bind(ipHash).first();
  if(!block) return {ok:true};
  const retry=Math.max(1,Math.ceil((Date.parse(block.expires_at)-Date.now())/1000));
  return {ok:false,response:json({ok:false,error:'IP_TEMPORARILY_BLOCKED',reason_code:block.reason_code,retry_after_seconds:retry},403,{'retry-after':String(retry)})};
}
