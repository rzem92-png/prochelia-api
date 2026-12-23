import { sendAuthEmail } from "./auth-email-provider.js";

const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_STARTS_PER_15M = 3;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=UTF-8",
      "cache-control": "no-store",
      ...extraHeaders
    }
  });
}
function clean(v) { return typeof v === "string" ? v.trim() : ""; }
function normalizeEmail(v) { return clean(v).toLowerCase(); }
export function validEmail(v) { return EMAIL_RE.test(v) && v.length <= 254; }
export function validEmailCode(v) { return /^\d{8}$/.test(v); }
function randomBytes(n = 32) { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; }
export function b64url(bytes) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function digest(v) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return b64url(new Uint8Array(d));
}
function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function makeCode() {
  const n = new DataView(randomBytes(4).buffer).getUint32(0) % 100000000;
  return String(n).padStart(8, "0");
}
function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
}
async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), { name: "PBKDF2" }, false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, key, 256);
  return `pbkdf2$210000$${b64url(salt)}$${b64url(new Uint8Array(bits))}`;
}
async function audit(env, eventType, outcome, email, userId = null, orgId = null) {
  await env.DB.prepare(`INSERT INTO auth_audit_events
    (id,subject_user_id,organization_id,event_type,outcome,details_json)
    VALUES(?,?,?,?,?,?)`).bind(crypto.randomUUID(), userId, orgId, eventType, outcome,
      JSON.stringify({ email_hash: await digest(email) })).run();
}
function ipHash(request) {
  return digest(request.headers.get("cf-connecting-ip") || "unknown");
}
async function rateAllowed(env, email, ip) {
  const [emailCount, ipCount] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM auth_email_challenges
      WHERE email=? AND created_at > datetime('now','-15 minutes')`).bind(email).first(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM auth_email_challenges
      WHERE request_ip_hash=? AND created_at > datetime('now','-15 minutes')`).bind(ip).first()
  ]);
  return Number(emailCount?.n || 0) < MAX_STARTS_PER_15M &&
    Number(ipCount?.n || 0) < 10;
}
async function createChallenge(env, request, email, purpose, userId = null) {
  const ip = await ipHash(request);
  if (!(await rateAllowed(env, email, ip))) return { ok: false, limited: true };
  const id = crypto.randomUUID();
  const code = makeCode();
  const codeHash = await digest(`${id}:${code}`);
  await env.DB.prepare(`UPDATE auth_email_challenges SET consumed_at=CURRENT_TIMESTAMP
    WHERE email=? AND purpose=? AND consumed_at IS NULL`).bind(email, purpose).run();
  await env.DB.prepare(`INSERT INTO auth_email_challenges
    (id,purpose,email,user_id,code_hash,expires_at,max_attempts,delivery_status,request_ip_hash)
    VALUES(?,?,?,?,?,datetime('now',?),?,'PENDING',?)`)
    .bind(id, purpose, email, userId, codeHash, `+${CODE_TTL_MINUTES} minutes`, MAX_ATTEMPTS, ip).run();
  return { ok: true, id, code };
}
async function deliverChallenge(env, challenge, email, purpose) {
  const labels = {
    OWNER_ACTIVATION: "Activation de votre compte fondateur BELYBUZ",
    PASSWORD_RESET: "Réinitialisation de votre mot de passe BELYBUZ",
    LOGIN_MFA: "Votre code de connexion BELYBUZ",
    EMAIL_VERIFICATION: "Vérification de votre adresse e-mail BELYBUZ"
  };
  const subject = labels[purpose];
  const html = `<!doctype html><html lang="fr"><body><h1>BELYBUZ</h1><p>Votre code de sécurité :</p><p style="font-size:28px;font-weight:bold;letter-spacing:5px">${escapeHtml(challenge.code)}</p><p>Ce code expire dans 10 minutes et ne peut être utilisé qu'une fois.</p><p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p></body></html>`;
  const result = await sendAuthEmail(env, {
    to: email, subject, kind: purpose, text: `Votre code BELYBUZ : ${challenge.code}. Il expire dans 10 minutes et ne peut être utilisé qu'une fois.`, html
  });
  await env.DB.prepare("UPDATE auth_email_challenges SET delivery_status=? WHERE id=?")
    .bind(result.ok ? "SENT" : "FAILED", challenge.id).run();
  return result;
}
async function ownerActivationStart(request, env) {
  if (!env.DB || !env.OWNER_ACTIVATION_EMAIL) {
    return json({ ok:false, error:"OWNER_ACTIVATION_NOT_CONFIGURED" }, 503);
  }
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  if (!validEmail(email) || email !== normalizeEmail(env.OWNER_ACTIVATION_EMAIL)) {
    return json({ ok:true, accepted:true, expires_in_seconds:CODE_TTL_MINUTES*60 });
  }
  const existing = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
  if (Number(existing?.n || 0) !== 0) return json({ ok:true, accepted:true, expires_in_seconds:CODE_TTL_MINUTES*60 });
  const challenge = await createChallenge(env, request, email, "OWNER_ACTIVATION");
  if (!challenge.ok) return json({ ok:false, error:"RATE_LIMITED" }, 429);
  const sent = await deliverChallenge(env, challenge, email, "OWNER_ACTIVATION");
  if (!sent.ok) return json({ ok:false, error:"EMAIL_DELIVERY_UNAVAILABLE" }, 503);
  return json({ ok:true, accepted:true, expires_in_seconds:CODE_TTL_MINUTES*60 });
}
async function ownerActivationVerify(request, env) {
  if (!env.DB || !env.OWNER_ACTIVATION_EMAIL) return json({ ok:false,error:"ACTIVATION_NOT_CONFIGURED" },503);
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const code = clean(body?.code);
  const firstName = clean(body?.first_name);
  const lastName = clean(body?.last_name);
  const password = body?.password;
  if (email !== normalizeEmail(env.OWNER_ACTIVATION_EMAIL) || !validEmailCode(code) ||
      firstName.length < 1 || firstName.length > 80 || lastName.length < 1 || lastName.length > 80 ||
      typeof password !== "string" || password.length < 12 || password.length > 200) {
    return json({ ok:false,error:"INVALID_ACTIVATION" },400);
  }
  const challenge = await env.DB.prepare(`SELECT id,code_hash FROM auth_email_challenges
    WHERE email=? AND purpose='OWNER_ACTIVATION' AND delivery_status='SENT'
      AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP AND failed_attempts<max_attempts
    ORDER BY created_at DESC LIMIT 1`).bind(email).first();
  if (!challenge) return json({ ok:false,error:"INVALID_OR_EXPIRED_CODE" },400);
  const candidate = await digest(`${challenge.id}:${code}`);
  if (!constantTimeEqual(candidate, challenge.code_hash)) {
    await env.DB.prepare("UPDATE auth_email_challenges SET failed_attempts=failed_attempts+1 WHERE id=? AND consumed_at IS NULL")
      .bind(challenge.id).run();
    return json({ ok:false,error:"INVALID_OR_EXPIRED_CODE" },400);
  }
  const userId = crypto.randomUUID();
  const orgId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const consumeMarker = `OWNER:${crypto.randomUUID()}`;
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE auth_email_challenges SET consumed_at=?
        WHERE id=? AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP AND failed_attempts<max_attempts`).bind(consumeMarker,challenge.id),
      env.DB.prepare(`INSERT INTO users
        (id,role,email,first_name,last_name,status,password_hash,email_verified_at,password_changed_at,must_reset_password)
        SELECT ?,'gerante',?,?,?,'active',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,0
        WHERE EXISTS(SELECT 1 FROM auth_email_challenges WHERE id=? AND consumed_at=?)
          AND NOT EXISTS(SELECT 1 FROM users)`)
        .bind(userId,email,firstName,lastName,passwordHash,challenge.id,consumeMarker),
      env.DB.prepare(`INSERT INTO organizations(id,legal_name,display_name,country_code,status,created_by_user_id)
        SELECT ?, 'BELYBUZ', 'BELYBUZ', 'FR', 'active', ?
        WHERE EXISTS(SELECT 1 FROM users WHERE id=?)`).bind(orgId,userId,userId),
      env.DB.prepare(`INSERT INTO organization_memberships
        (id,organization_id,user_id,role,status,activated_at)
        SELECT ?,?,?,'OWNER','active',CURRENT_TIMESTAMP
        WHERE EXISTS(SELECT 1 FROM organizations WHERE id=?)
          AND EXISTS(SELECT 1 FROM users WHERE id=?)`).bind(membershipId,orgId,userId,orgId,userId)
    ]);
  } catch {
    return json({ ok:false,error:"ACTIVATION_CONFLICT" },409);
  }
  const membership = await env.DB.prepare("SELECT id FROM organization_memberships WHERE id=? AND role='OWNER' AND status='active'").bind(membershipId).first();
  if (!membership) return json({ ok:false,error:"ACTIVATION_NOT_COMMITTED" },503);
  await audit(env,"OWNER_ACCOUNT_ACTIVATED","SUCCESS",email,userId,orgId);
  return json({ ok:true,activated:true,login_required:true },201);
}
export async function startLoginEmailChallenge(env, request, user) {
  const purpose = user.email_verified_at ? "LOGIN_MFA" : "EMAIL_VERIFICATION";
  const challenge = await createChallenge(env, request, user.email, purpose, user.id);
  if (!challenge.ok) return { ok:false, limited:true };
  const sent = await deliverChallenge(env, challenge, user.email, purpose);
  return sent.ok ? { ok:true, purpose } : { ok:false, deliveryFailed:true };
}

async function completeLoginEmailChallenge(request, env) {
  if (!env.DB) return json({ok:false,error:"SERVICE_UNAVAILABLE"},503);
  const body = await request.json().catch(()=>null);
  const email = normalizeEmail(body?.email);
  const code = clean(body?.code);
  if (!validEmail(email) || !validEmailCode(code)) return json({ok:false,error:"INVALID_OR_EXPIRED_CODE"},400);
  const challenge = await env.DB.prepare(`SELECT id,user_id,purpose,code_hash FROM auth_email_challenges
    WHERE email=? AND purpose IN ('LOGIN_MFA','EMAIL_VERIFICATION') AND delivery_status='SENT'
      AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP AND failed_attempts<max_attempts
    ORDER BY created_at DESC LIMIT 1`).bind(email).first();
  if (!challenge?.user_id) return json({ok:false,error:"INVALID_OR_EXPIRED_CODE"},400);
  const user = await env.DB.prepare(`SELECT id,email,first_name,last_name,role,status,email_verified_at,disabled_at,must_reset_password
    FROM users WHERE id=? AND email=? LIMIT 1`).bind(challenge.user_id,email).first();
  if (!user || user.status!=="active" || user.disabled_at || user.must_reset_password) {
    return json({ok:false,error:"INVALID_OR_EXPIRED_CODE"},400);
  }
  const candidate = await digest(`${challenge.id}:${code}`);
  if (!constantTimeEqual(candidate,challenge.code_hash)) {
    await env.DB.prepare("UPDATE auth_email_challenges SET failed_attempts=failed_attempts+1 WHERE id=? AND consumed_at IS NULL")
      .bind(challenge.id).run();
    return json({ok:false,error:"INVALID_OR_EXPIRED_CODE"},400);
  }
  const marker = `LOGIN:${crypto.randomUUID()}`;
  const token = b64url(randomBytes(32));
  const tokenHash = await digest(token);
  const sessionId = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare("UPDATE auth_email_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP AND failed_attempts<max_attempts")
        .bind(marker,challenge.id),
      env.DB.prepare(`UPDATE users SET email_verified_at=COALESCE(email_verified_at,CURRENT_TIMESTAMP)
        WHERE id=? AND email=? AND status='active' AND disabled_at IS NULL AND must_reset_password=0
          AND EXISTS(SELECT 1 FROM auth_email_challenges WHERE id=? AND consumed_at=?)`)
        .bind(user.id,email,challenge.id,marker),
      env.DB.prepare(`INSERT INTO sessions(id,user_id,token_hash,expires_at)
        SELECT ?,?,?,datetime('now',?)
        WHERE EXISTS(SELECT 1 FROM auth_email_challenges WHERE id=? AND consumed_at=?)
          AND EXISTS(SELECT 1 FROM users WHERE id=? AND status='active' AND disabled_at IS NULL AND must_reset_password=0)`)
        .bind(sessionId,user.id,tokenHash,`+${7*24*60*60} seconds`,challenge.id,marker,user.id)
    ]);
  } catch {
    return json({ok:false,error:"LOGIN_VERIFICATION_UNAVAILABLE"},503);
  }
  const session = await env.DB.prepare("SELECT id FROM sessions WHERE id=? AND token_hash=?").bind(sessionId,tokenHash).first();
  if (!session) return json({ok:false,error:"INVALID_OR_EXPIRED_CODE"},400);
  await audit(env,"EMAIL_MFA_LOGIN","SUCCESS",email,user.id);
  return json({ok:true,authenticated:true,user:{id:user.id,email:user.email,first_name:user.first_name,last_name:user.last_name,role:user.role},session:{authenticated:true,expires_in:7*24*60*60}},200,{
    "set-cookie":`prochelia_session=${encodeURIComponent(token)}; Max-Age=${7*24*60*60}; Path=/; HttpOnly; Secure; SameSite=Lax`
  });
}

async function passwordResetStart(request, env) {
  if (!env.DB) return json({ ok:false,error:"SERVICE_UNAVAILABLE" },503);
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  if (validEmail(email)) {
    const user = await env.DB.prepare("SELECT id FROM users WHERE email=? AND status='active' AND disabled_at IS NULL LIMIT 1").bind(email).first().catch(() => null);
    if (user) {
      const challenge = await createChallenge(env,request,email,"PASSWORD_RESET",user.id).catch(() => null);
      if (challenge?.ok) await deliverChallenge(env,challenge,email,"PASSWORD_RESET");
    }
  }
  return json({ ok:true,accepted:true,message:"Si cette adresse est associée à un compte actif, un message de récupération sera envoyé." });
}
async function passwordResetComplete(request, env) {
  if (!env.DB) return json({ ok:false,error:"SERVICE_UNAVAILABLE" },503);
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const code = clean(body?.code);
  const password = body?.password;
  if (!validEmail(email) || !validEmailCode(code) || typeof password !== "string" || password.length < 12 || password.length > 200) {
    return json({ ok:false,error:"INVALID_OR_EXPIRED_CODE" },400);
  }
  const challenge = await env.DB.prepare(`SELECT id,user_id,code_hash FROM auth_email_challenges
    WHERE email=? AND purpose='PASSWORD_RESET' AND delivery_status='SENT'
      AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP AND failed_attempts<max_attempts
    ORDER BY created_at DESC LIMIT 1`).bind(email).first();
  if (!challenge?.user_id) return json({ ok:false,error:"INVALID_OR_EXPIRED_CODE" },400);
  const candidate = await digest(`${challenge.id}:${code}`);
  if (!constantTimeEqual(candidate,challenge.code_hash)) {
    await env.DB.prepare("UPDATE auth_email_challenges SET failed_attempts=failed_attempts+1 WHERE id=? AND consumed_at IS NULL")
      .bind(challenge.id).run();
    return json({ ok:false,error:"INVALID_OR_EXPIRED_CODE" },400);
  }
  const passwordHash = await hashPassword(password);
  const consumeMarker = `RESET:${crypto.randomUUID()}`;
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE auth_email_challenges SET consumed_at=?
        WHERE id=? AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP AND failed_attempts<max_attempts`).bind(consumeMarker,challenge.id),
      env.DB.prepare(`UPDATE users SET password_hash=?,password_changed_at=CURRENT_TIMESTAMP,must_reset_password=0
        WHERE id=? AND email=? AND status='active' AND disabled_at IS NULL
          AND EXISTS(SELECT 1 FROM auth_email_challenges WHERE id=? AND consumed_at=?)`).bind(passwordHash,challenge.user_id,email,challenge.id,consumeMarker),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(challenge.user_id),
      env.DB.prepare("UPDATE auth_session_families SET revoked_at=CURRENT_TIMESTAMP,revoke_reason='PASSWORD_RESET' WHERE user_id=? AND revoked_at IS NULL").bind(challenge.user_id)
    ]);
  } catch { return json({ ok:false,error:"RESET_NOT_COMMITTED" },503); }
  const user = await env.DB.prepare("SELECT id FROM users WHERE id=? AND password_hash=?").bind(challenge.user_id,passwordHash).first();
  if (!user) return json({ ok:false,error:"RESET_NOT_COMMITTED" },503);
  await audit(env,"PASSWORD_RESET","SUCCESS",email,challenge.user_id);
  return json({ ok:true,password_changed:true,login_required:true });
}

export async function handleAuthLifecycleRoute(request, env) {
  const path = new URL(request.url).pathname;
  try {
    if (path === "/api/auth/owner/activation/start" && request.method === "POST") return await ownerActivationStart(request,env);
    if (path === "/api/auth/owner/activation/verify" && request.method === "POST") return await ownerActivationVerify(request,env);
    if (path === "/api/auth/login/verify" && request.method === "POST") return await completeLoginEmailChallenge(request,env);
    if (path === "/api/auth/password/forgot" && request.method === "POST") return await passwordResetStart(request,env);
    if (path === "/api/auth/password/reset" && request.method === "POST") return await passwordResetComplete(request,env);
    return null;
  } catch {
    return json({ ok:false, error:"AUTH_LIFECYCLE_UNAVAILABLE" },503);
  }
}
