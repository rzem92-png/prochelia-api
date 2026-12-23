const SESSION_COOKIE = "prochelia_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const CHALLENGE_TTL_MINUTES = 5;
const utf8 = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=UTF-8", "cache-control": "no-store", ...headers }
  });
}
function randomBytes(n = 32) { const bytes = new Uint8Array(n); crypto.getRandomValues(bytes); return bytes; }
function base64url(bytes) {
  let binary = ""; for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
}
function fromBase64url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function sha256(value) {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(value))));
}
function cookieToken(request) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0 || part.slice(0,index).trim() !== SESSION_COOKIE) continue;
    try { return decodeURIComponent(part.slice(index+1).trim()); } catch { return null; }
  }
  return null;
}
function sessionCookie(token) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Max-Age=${SESSION_TTL_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}
function config(env) {
  const rpID = typeof env?.WEBAUTHN_RP_ID === "string" ? env.WEBAUTHN_RP_ID.trim().toLowerCase() : "";
  const origin = typeof env?.WEBAUTHN_ORIGIN === "string" ? env.WEBAUTHN_ORIGIN.trim() : "";
  try {
    const parsed = new URL(origin);
    if (!rpID || parsed.protocol !== "https:" || parsed.origin !== origin || parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
  } catch { return null; }
  return { rpID, origin };
}
async function library() {
  return import("@simplewebauthn/server");
}
async function authenticatedUser(request, env, requireRecent = false) {
  const token = cookieToken(request);
  if (!token || !env?.DB) return null;
  const tokenHash = await sha256(token);
  return env.DB.prepare(`SELECT u.id,u.email,u.first_name,u.last_name,u.role,u.status,u.email_verified_at,
      s.id AS session_id,s.family_id
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>CURRENT_TIMESTAMP
      AND u.status='active' AND u.disabled_at IS NULL AND u.email_verified_at IS NOT NULL
      AND (?=0 OR s.created_at>datetime('now','-15 minutes'))
    LIMIT 1`).bind(tokenHash,requireRecent ? 1 : 0).first();
}
async function storeChallenge(env, request, purpose, userId, challenge) {
  const ipHash = await sha256(request.headers.get("cf-connecting-ip") || "unknown");
  const count = await env.DB.prepare(`SELECT COUNT(*) AS n FROM auth_webauthn_challenges
    WHERE request_ip_hash=? AND created_at>datetime('now','-15 minutes')`).bind(ipHash).first();
  if (Number(count?.n || 0) >= 12) return null;
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO auth_webauthn_challenges
    (id,purpose,user_id,challenge,expires_at,request_ip_hash)
    VALUES(?,?,?,?,datetime('now',?),?)`)
    .bind(id,purpose,userId,challenge,`+${CHALLENGE_TTL_MINUTES} minutes`,ipHash).run();
  return id;
}
async function audit(env, eventType, outcome, userId) {
  await env.DB.prepare(`INSERT INTO auth_audit_events(id,actor_user_id,subject_user_id,event_type,outcome,details_json)
    VALUES(?,?,?,?,?,'{}')`).bind(crypto.randomUUID(),userId,userId,eventType,outcome).run();
}
function publicUser(user) {
  return { id:user.id,email:user.email,first_name:user.first_name,last_name:user.last_name,role:user.role };
}

async function registrationOptions(request, env, cfg) {
  const user = await authenticatedUser(request,env);
  if (!user) return json({ok:false,error:"UNAUTHENTICATED_OR_EMAIL_UNVERIFIED"},401);
  const { generateRegistrationOptions } = await library();
  const existing = await env.DB.prepare("SELECT credential_id,transports_json FROM auth_passkeys WHERE user_id=? AND revoked_at IS NULL")
    .bind(user.id).all();
  const options = await generateRegistrationOptions({
    rpName:"BELYBUZ",
    rpID:cfg.rpID,
    userID:utf8.encode(user.id),
    userName:user.email,
    userDisplayName:[user.first_name,user.last_name].filter(Boolean).join(" ") || user.email,
    attestationType:"none",
    timeout:60000,
    authenticatorSelection:{ residentKey:"required", userVerification:"required" },
    excludeCredentials:(existing.results || []).map(row=>({id:row.credential_id,transports:JSON.parse(row.transports_json || "[]")}))
  });
  const challengeId = await storeChallenge(env,request,"REGISTRATION",user.id,options.challenge);
  if (!challengeId) return json({ok:false,error:"WEBAUTHN_RATE_LIMITED"},429);
  return json({ok:true,challenge_id:challengeId,options});
}
async function registrationVerify(request, env, cfg) {
  const user = await authenticatedUser(request,env);
  if (!user) return json({ok:false,error:"UNAUTHENTICATED_OR_EMAIL_UNVERIFIED"},401);
  const body = await request.json().catch(()=>null);
  if (!body?.challenge_id || !body?.credential || typeof body.display_name !== "string") return json({ok:false,error:"INVALID_PASSKEY_RESPONSE"},400);
  const challenge = await env.DB.prepare(`SELECT id,challenge FROM auth_webauthn_challenges
    WHERE id=? AND user_id=? AND purpose='REGISTRATION' AND consumed_at IS NULL
      AND expires_at>CURRENT_TIMESTAMP LIMIT 1`).bind(body.challenge_id,user.id).first();
  if (!challenge) return json({ok:false,error:"WEBAUTHN_CHALLENGE_EXPIRED"},400);
  try {
    const { verifyRegistrationResponse } = await library();
    const verification = await verifyRegistrationResponse({
      response:body.credential,
      expectedChallenge:challenge.challenge,
      expectedOrigin:cfg.origin,
      expectedRPID:cfg.rpID,
      requireUserVerification:true
    });
    if (!verification.verified || !verification.registrationInfo?.credential) return json({ok:false,error:"PASSKEY_VERIFICATION_FAILED"},400);
    const info = verification.registrationInfo;
    const credential = info.credential;
    const transports = body.credential.response?.transports || credential.transports || [];
    const marker = `REG:${crypto.randomUUID()}`;
    const displayName = body.display_name.trim().slice(0,80) || "Mon appareil";
    await env.DB.batch([
      env.DB.prepare("UPDATE auth_webauthn_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP").bind(marker,challenge.id),
      env.DB.prepare(`INSERT INTO auth_passkeys
        (credential_id,user_id,public_key,counter,transports_json,device_type,backed_up,display_name)
        SELECT ?,?,?,?,?,?,?,?
        WHERE EXISTS(SELECT 1 FROM auth_webauthn_challenges WHERE id=? AND consumed_at=?)`)
        .bind(credential.id,user.id,base64url(credential.publicKey),credential.counter,JSON.stringify(transports),
          info.credentialDeviceType || "unknown",info.credentialBackedUp ? 1 : 0,displayName,challenge.id,marker)
    ]);
    const saved = await env.DB.prepare("SELECT credential_id FROM auth_passkeys WHERE credential_id=? AND user_id=? AND revoked_at IS NULL")
      .bind(credential.id,user.id).first();
    if (!saved) return json({ok:false,error:"PASSKEY_SAVE_FAILED"},503);
    await audit(env,"PASSKEY_REGISTERED","SUCCESS",user.id);
    return json({ok:true,registered:true,display_name:displayName});
  } catch {
    return json({ok:false,error:"PASSKEY_VERIFICATION_FAILED"},400);
  }
}
async function authenticationOptions(request, env, cfg) {
  const { generateAuthenticationOptions } = await library();
  const options = await generateAuthenticationOptions({ rpID:cfg.rpID, userVerification:"required", timeout:60000 });
  const challengeId = await storeChallenge(env,request,"AUTHENTICATION",null,options.challenge);
  if (!challengeId) return json({ok:false,error:"WEBAUTHN_RATE_LIMITED"},429);
  return json({ok:true,challenge_id:challengeId,options});
}
async function authenticationVerify(request, env, cfg) {
  const body = await request.json().catch(()=>null);
  if (!body?.challenge_id || !body?.credential?.id || !body?.credential?.response) return json({ok:false,error:"INVALID_PASSKEY_RESPONSE"},400);
  const challenge = await env.DB.prepare(`SELECT id,challenge FROM auth_webauthn_challenges
    WHERE id=? AND user_id IS NULL AND purpose='AUTHENTICATION' AND consumed_at IS NULL
      AND expires_at>CURRENT_TIMESTAMP LIMIT 1`).bind(body.challenge_id).first();
  if (!challenge) return json({ok:false,error:"INVALID_OR_EXPIRED_PASSKEY_CHALLENGE"},401);
  const passkey = await env.DB.prepare(`SELECT p.credential_id,p.user_id,p.public_key,p.counter,p.transports_json,
      u.email,u.first_name,u.last_name,u.role,u.status,u.email_verified_at,u.disabled_at
    FROM auth_passkeys p JOIN users u ON u.id=p.user_id
    WHERE p.credential_id=? AND p.revoked_at IS NULL LIMIT 1`).bind(body.credential.id).first();
  if (!passkey || passkey.status !== "active" || passkey.disabled_at || !passkey.email_verified_at) {
    return json({ok:false,error:"INVALID_OR_EXPIRED_PASSKEY_CHALLENGE"},401);
  }
  const userHandle = body.credential.response.userHandle;
  if (!userHandle || userHandle !== base64url(utf8.encode(passkey.user_id))) return json({ok:false,error:"PASSKEY_USER_HANDLE_MISMATCH"},401);
  try {
    const { verifyAuthenticationResponse } = await library();
    const verification = await verifyAuthenticationResponse({
      response:body.credential,
      expectedChallenge:challenge.challenge,
      expectedOrigin:cfg.origin,
      expectedRPID:cfg.rpID,
      requireUserVerification:true,
      credential:{
        id:passkey.credential_id,
        publicKey:fromBase64url(passkey.public_key),
        counter:Number(passkey.counter),
        transports:JSON.parse(passkey.transports_json || "[]")
      }
    });
    if (!verification.verified) return json({ok:false,error:"PASSKEY_AUTHENTICATION_FAILED"},401);
    const newCounter = verification.authenticationInfo.newCounter;
    const marker = `AUTH:${crypto.randomUUID()}`;
    const token = base64url(randomBytes(32));
    const tokenHash = await sha256(token);
    const familyId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("UPDATE auth_webauthn_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP").bind(marker,challenge.id),
      env.DB.prepare(`UPDATE auth_passkeys SET counter=?,last_used_at=CURRENT_TIMESTAMP
        WHERE credential_id=? AND user_id=? AND counter=? AND revoked_at IS NULL
          AND EXISTS(SELECT 1 FROM auth_webauthn_challenges WHERE id=? AND consumed_at=?)`)
        .bind(newCounter,passkey.credential_id,passkey.user_id,Number(passkey.counter),challenge.id,marker),
      env.DB.prepare("INSERT INTO auth_session_families(id,user_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM auth_webauthn_challenges WHERE id=? AND consumed_at=?)")
        .bind(familyId,passkey.user_id,challenge.id,marker),
      env.DB.prepare(`INSERT INTO sessions(id,user_id,token_hash,expires_at,family_id,last_seen_at,idle_expires_at)
        SELECT ?,?,?,datetime('now',?),?,CURRENT_TIMESTAMP,datetime('now',?)
        WHERE EXISTS(SELECT 1 FROM auth_webauthn_challenges WHERE id=? AND consumed_at=?)
          AND EXISTS(SELECT 1 FROM auth_passkeys WHERE credential_id=? AND counter=? AND revoked_at IS NULL)`)
        .bind(sessionId,passkey.user_id,tokenHash,`+${SESSION_TTL_SECONDS} seconds`,familyId,
          `+${SESSION_TTL_SECONDS} seconds`,challenge.id,marker,passkey.credential_id,newCounter)
    ]);
    const session = await env.DB.prepare("SELECT id FROM sessions WHERE id=? AND token_hash=?").bind(sessionId,tokenHash).first();
    if (!session) return json({ok:false,error:"PASSKEY_AUTHENTICATION_FAILED"},401);
    await audit(env,"PASSKEY_AUTHENTICATED","SUCCESS",passkey.user_id);
    return json({ok:true,authenticated:true,user:publicUser(passkey),session:{authenticated:true,expires_in:SESSION_TTL_SECONDS}},200,{"set-cookie":sessionCookie(token)});
  } catch {
    return json({ok:false,error:"PASSKEY_AUTHENTICATION_FAILED"},401);
  }
}
async function listPasskeys(request,env) {
  const user=await authenticatedUser(request,env);
  if(!user) return json({ok:false,error:"UNAUTHENTICATED_OR_EMAIL_UNVERIFIED"},401);
  const result=await env.DB.prepare(`SELECT credential_id,display_name,device_type,backed_up,created_at,last_used_at
    FROM auth_passkeys WHERE user_id=? AND revoked_at IS NULL ORDER BY created_at DESC`).bind(user.id).all();
  return json({ok:true,passkeys:(result.results||[]).map(row=>({
    id:row.credential_id,name:row.display_name,device_type:row.device_type,backed_up:!!row.backed_up,
    created_at:row.created_at,last_used_at:row.last_used_at
  }))});
}
async function revokePasskey(request,env,credentialId) {
  const user=await authenticatedUser(request,env);
  if(!user) return json({ok:false,error:"UNAUTHENTICATED_OR_EMAIL_UNVERIFIED"},401);
  const active=await env.DB.prepare("SELECT credential_id FROM auth_passkeys WHERE credential_id=? AND user_id=? AND revoked_at IS NULL")
    .bind(credentialId,user.id).first();
  if(!active) return json({ok:false,error:"PASSKEY_NOT_FOUND"},404);
  const remaining=await env.DB.prepare("SELECT COUNT(*) AS n FROM auth_passkeys WHERE user_id=? AND revoked_at IS NULL")
    .bind(user.id).first();
  if(Number(remaining?.n||0)<=1) return json({ok:false,error:"LAST_PASSKEY_CANNOT_BE_REVOKED",message:"Ajoutez d'abord une autre méthode de connexion."},409);
  await env.DB.prepare("UPDATE auth_passkeys SET revoked_at=CURRENT_TIMESTAMP WHERE credential_id=? AND user_id=? AND revoked_at IS NULL")
    .bind(credentialId,user.id).run();
  await audit(env,"PASSKEY_REVOKED","SUCCESS",user.id);
  return json({ok:true,revoked:true});
}

export async function handleWebAuthnRoute(request,env) {
  const path=new URL(request.url).pathname;
  const cfg=config(env);
  if(path === "/api/auth/passkeys" || path.startsWith("/api/auth/passkeys/") || path.startsWith("/api/auth/passkey/")) {
    if(!env.DB) return json({ok:false,error:"DATABASE_UNAVAILABLE"},503);
    if(!cfg) return json({ok:false,error:"WEBAUTHN_NOT_CONFIGURED"},503);
    try {
      if(path==="/api/auth/passkeys/registration/options" && request.method==="POST") return await registrationOptions(request,env,cfg);
      if(path==="/api/auth/passkeys/registration/verify" && request.method==="POST") return await registrationVerify(request,env,cfg);
      if(path==="/api/auth/passkey/authentication/options" && request.method==="POST") return await authenticationOptions(request,env,cfg);
      if(path==="/api/auth/passkey/authentication/verify" && request.method==="POST") return await authenticationVerify(request,env,cfg);
      if(path==="/api/auth/passkeys" && request.method==="GET") return await listPasskeys(request,env);
      const match=path.match(/^\\/api\\/auth\\/passkeys\\/([A-Za-z0-9_-]{16,512})$/);
      if(match && request.method==="DELETE") return await revokePasskey(request,env,match[1]);
      return null;
    } catch {
      return json({ok:false,error:"WEBAUTHN_SERVICE_UNAVAILABLE"},503);
    }
  }
  return null;
}
