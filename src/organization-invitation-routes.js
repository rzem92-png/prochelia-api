const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=UTF-8","cache-control":"no-store"}});
const emailOf=v=>typeof v==="string"?v.trim().toLowerCase():"";
const roles=["CLIENT","PROVIDER"];
const tokenBytes=()=>{const b=new Uint8Array(32);crypto.getRandomValues(b);return b;};
const b64url=b=>{let s="";for(const x of b)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");};
async function digest(v){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return b64url(new Uint8Array(d));}
const id=()=>crypto.randomUUID();
async function manager(db,org,user){return db.prepare("SELECT o.id FROM organizations o JOIN organization_memberships m ON m.organization_id=o.id WHERE o.id=? AND o.status='active' AND m.user_id=? AND m.status='active' AND m.role IN ('OWNER','MANAGER')").bind(org,user).first();}
async function linkedProfile(db,org,email,role){
 const table=role==="CLIENT"?"clients":"intervenants",type=role==="CLIENT"?"client":"intervenant",userRole=role==="CLIENT"?"client":"intervenant";
 return db.prepare(`SELECT u.id FROM users u JOIN ${table} p ON p.user_id=u.id JOIN organization_resource_links l ON l.resource_id=p.id AND l.resource_type=? AND l.organization_id=? AND l.status='active' WHERE lower(trim(u.email))=? AND u.role=? AND u.status='active' AND u.adult_confirmed_at IS NOT NULL LIMIT 1`).bind(type,org,email,userRole).first();
}
export async function handleOrganizationInvitationRoute(request,env,auth){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(path!=="/api/invitations/accept"&&!/^\/api\/organizations\/[^/]+\/invitations(?:\/[^/]+\/revoke)?$/.test(path))return null;
 if(!auth?.user?.id)return json({ok:false,error:"AUTH_REQUIRED"},401);
 if(!env?.DB)return json({ok:false,error:"DATABASE_UNAVAILABLE"},503);
 if(method==="POST"&&/^\/api\/organizations\/[^/]+\/invitations$/.test(path)){
  const org=decodeURIComponent(path.split("/")[3]),body=await request.json().catch(()=>null);
  const email=emailOf(body?.email),role=String(body?.role||"").toUpperCase(),key=String(body?.idempotency_key||"");
  if(!org||!/^\S+@\S+\.\S+$/.test(email)||!roles.includes(role)||key.length<8||key.length>128)return json({ok:false,error:"INVALID_INVITATION_INPUT"},400);
  if(!await manager(env.DB,org,auth.user.id))return json({ok:false,error:"ORGANIZATION_MANAGER_REQUIRED"},403);
  const prior=await env.DB.prepare("SELECT id,email_normalized,intended_role,status,expires_at FROM organization_invitations WHERE organization_id=? AND idempotency_key=? LIMIT 1").bind(org,key).first();
  if(prior){
   if(prior.email_normalized!==email||prior.intended_role!==role)return json({ok:false,error:"IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INPUT"},409);
   return json({ok:true,invitation_id:prior.id,status:prior.status,expires_at:prior.expires_at,token:null,token_delivery:"TOKEN_WAS_RETURNED_ONLY_ONCE"},200);
  }
  const profile=await linkedProfile(env.DB,org,email,role);
  if(!profile)return json({ok:false,error:"CONFIRMED_LINKED_PROFILE_REQUIRED",message:"Le compte doit déjà exister, être confirmé et posséder un profil relié à cette organisation."},409);
  const existing=await env.DB.prepare("SELECT id,status,role FROM organization_memberships WHERE organization_id=? AND user_id=?").bind(org,profile.id).first();
  if(existing&&existing.status!=="invited")return json({ok:false,error:"MEMBERSHIP_ALREADY_EXISTS"},409);
  if(existing&&existing.role!==role)return json({ok:false,error:"MEMBERSHIP_ROLE_CONFLICT"},409);
  const raw=b64url(tokenBytes()),hash=await digest(raw),inv=id(),membership=existing?.id||id(),expires=new Date(Date.now()+7*86400000).toISOString().replace("T"," ").replace("Z","");
  try{
   const results=await env.DB.batch([
    env.DB.prepare("INSERT INTO organization_memberships(id,organization_id,user_id,role,status,invited_by_user_id) VALUES(?,?,?,?, 'invited',?) ON CONFLICT(organization_id,user_id) DO NOTHING").bind(membership,org,profile.id,role,auth.user.id),
    env.DB.prepare("INSERT INTO organization_invitations(id,organization_id,email_normalized,intended_role,token_sha256,idempotency_key,invited_by_user_id,expires_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM organization_memberships WHERE organization_id=? AND user_id=? AND role=? AND status='invited')").bind(inv,org,email,role,hash,key,auth.user.id,expires,org,profile.id,role),
    env.DB.prepare("INSERT INTO organization_invitation_events(id,invitation_id,organization_id,actor_user_id,event_type,reason_code) SELECT ?,?,?,?,'CREATED','MANAGER_CREATED' WHERE changes()=1").bind(id(),inv,org,auth.user.id)
   ]);
   if(!Array.isArray(results)||!results[1]?.meta||Number(results[1].meta.changes)!==1)return json({ok:false,error:"MEMBERSHIP_INVITATION_CONFLICT"},409);
  }catch{return json({ok:false,error:"INVITATION_CREATE_CONFLICT"},409);}
  return json({ok:true,invitation_id:inv,status:"PENDING",expires_at:expires,token:raw,token_delivery:"RETURNED_ONCE_PRIVATE_CHANNEL_REQUIRED"},201);
 }
 if(method==="POST"&&path==="/api/invitations/accept"){
  const body=await request.json().catch(()=>null),token=String(body?.token||"");
  if(token.length<40||token.length>64)return json({ok:false,error:"INVALID_OR_EXPIRED_TOKEN"},400);
  const hash=await digest(token),row=await env.DB.prepare("SELECT * FROM organization_invitations WHERE token_sha256=? LIMIT 1").bind(hash).first();
  if(!row||row.status!=="PENDING"||emailOf(auth.user.email)!==row.email_normalized)return json({ok:false,error:"INVALID_OR_EXPIRED_TOKEN"},400);
  if(Date.parse(row.expires_at.replace(" ","T")+"Z")<=Date.now()){
   try{
    await env.DB.batch([
     env.DB.prepare("UPDATE organization_invitations SET status='EXPIRED',revoked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(row.id),
     env.DB.prepare("INSERT INTO organization_invitation_events(id,invitation_id,organization_id,actor_user_id,event_type,reason_code) SELECT ?,?,?,NULL,'EXPIRED','TOKEN_EXPIRED' WHERE changes()=1").bind(id(),row.id,row.organization_id)
    ]);
   }catch{return json({ok:false,error:"INVITATION_EXPIRY_RECORD_FAILED"},409);}
   return json({ok:false,error:"INVALID_OR_EXPIRED_TOKEN"},400);
  }
  const profile=await linkedProfile(env.DB,row.organization_id,row.email_normalized,row.intended_role);
  if(!profile||profile.id!==auth.user.id)return json({ok:false,error:"CONFIRMED_LINKED_PROFILE_REQUIRED"},403);
  const membership=await env.DB.prepare("SELECT id,role,status FROM organization_memberships WHERE organization_id=? AND user_id=?").bind(row.organization_id,auth.user.id).first();
  if(!membership||membership.role!==row.intended_role||membership.status!=="invited")return json({ok:false,error:"INVITED_MEMBERSHIP_REQUIRED"},403);
  try{
   const results=await env.DB.batch([
    env.DB.prepare("UPDATE organization_memberships SET status='active',activated_at=CURRENT_TIMESTAMP WHERE id=? AND status='invited'").bind(membership.id),
    env.DB.prepare("UPDATE organization_invitations SET status='ACCEPTED',accepted_user_id=?,accepted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING' AND changes()=1").bind(auth.user.id,row.id),
    env.DB.prepare("INSERT INTO organization_invitation_events(id,invitation_id,organization_id,actor_user_id,event_type,reason_code) SELECT ?,?,?,?,'ACCEPTED','INVITEE_ACCEPTED' WHERE changes()=1").bind(id(),row.id,row.organization_id,auth.user.id)
   ]);
   if(!Array.isArray(results)||!results[1]?.meta||Number(results[1].meta.changes)!==1)return json({ok:false,error:"INVITATION_ACCEPTANCE_CONFLICT"},409);
  }catch{return json({ok:false,error:"INVITATION_ACCEPTANCE_REJECTED"},409);}
  return json({ok:true,status:"ACCEPTED",organization_id:row.organization_id,role:row.intended_role});
 }
 if(method==="POST"&&/^\/api\/organizations\/[^/]+\/invitations\/[^/]+\/revoke$/.test(path)){
  const parts=path.split("/"),org=decodeURIComponent(parts[3]),inv=decodeURIComponent(parts[5]);
  if(!await manager(env.DB,org,auth.user.id))return json({ok:false,error:"ORGANIZATION_MANAGER_REQUIRED"},403);
  const row=await env.DB.prepare("SELECT id,status,email_normalized,intended_role FROM organization_invitations WHERE id=? AND organization_id=?").bind(inv,org).first();
  if(!row||row.status!=="PENDING")return json({ok:false,error:"PENDING_INVITATION_NOT_FOUND"},404);
  const eventId=id();
  try{
   const results=await env.DB.batch([
    env.DB.prepare("UPDATE organization_invitations SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(inv),
    env.DB.prepare("INSERT INTO organization_invitation_events(id,invitation_id,organization_id,actor_user_id,event_type,reason_code) SELECT ?,?,?,?,'REVOKED','MANAGER_REVOKED' WHERE changes()=1").bind(eventId,inv,org,auth.user.id),
    env.DB.prepare("UPDATE organization_memberships SET status='revoked',revoked_at=CURRENT_TIMESTAMP WHERE organization_id=? AND user_id=(SELECT id FROM users WHERE lower(trim(email))=?) AND status='invited' AND EXISTS (SELECT 1 FROM organization_invitation_events WHERE id=?)").bind(org,row.email_normalized,eventId)
   ]);
   if(!Array.isArray(results)||!results[0]?.meta||Number(results[0].meta.changes)!==1)return json({ok:false,error:"INVITATION_REVOCATION_CONFLICT"},409);
  }catch{return json({ok:false,error:"INVITATION_REVOKE_REJECTED"},409);}
  return json({ok:true,status:"REVOKED"});
 }
 return json({ok:false,error:"METHOD_NOT_ALLOWED"},405);
}
