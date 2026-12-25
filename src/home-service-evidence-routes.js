import { scanAndPromoteHomeServiceEvidence } from "./home-service-evidence-lifecycle.js";

const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg","image/png","application/pdf"]);
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

function json(data,status=200,headers={}) {
  return new Response(JSON.stringify(data),{
    status,
    headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}
  });
}

function base64url(bytes) {
  let binary="";
  for(const byte of bytes) binary+=String.fromCharCode(byte);
  return btoa(binary).replaceAll("+","-").replaceAll("/","_").replace(/=+$/g,"");
}

function randomToken() {
  const bytes=new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

async function sha256Base64url(value) {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))));
}

async function sha256Hex(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))]
    .map(byte=>byte.toString(16).padStart(2,"0")).join("");
}

function constantTimeEqual(left,right) {
  if(typeof left!=="string"||typeof right!=="string"||left.length!==right.length) return false;
  let diff=0;
  for(let i=0;i<left.length;i++) diff|=left.charCodeAt(i)^right.charCodeAt(i);
  return diff===0;
}

function decodeBase64url(value) {
  const normalized=value.replaceAll("-","+").replaceAll("_","/");
  const binary=atob(normalized+"=".repeat((4-normalized.length%4)%4));
  return Uint8Array.from(binary,char=>char.charCodeAt(0));
}

// The stored upload-token digest is a per-intent 256-bit secret. Deriving a
// domain-separated HMAC reference from it avoids adding a new secret or schema
// column while keeping the D1 primary key out of the client inbox.
async function publicConsentReference(organizationId,row) {
  const key=await crypto.subtle.importKey(
    "raw",decodeBase64url(row.upload_token_hash),
    {name:"HMAC",hash:"SHA-256"},false,["sign"]
  );
  const payload=[
    "belybuz-home-service-consent:v1",
    organizationId,row.request_id,row.id,row.expires_at
  ].join("\\n");
  const signature=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(payload));
  return base64url(new Uint8Array(signature));
}

async function readBoundedBody(request,maxBytes) {
  const declared=Number(request.headers.get("content-length")||0);
  if(Number.isFinite(declared)&&declared>maxBytes) return {error:"EVIDENCE_TOO_LARGE"};
  if(!request.body) return {error:"EVIDENCE_BODY_REQUIRED"};
  const reader=request.body.getReader(),chunks=[];
  let total=0;
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done) break;
      total+=value.byteLength;
      if(total>maxBytes) {
        try{await reader.cancel();}catch{}
        return {error:"EVIDENCE_TOO_LARGE"};
      }
      chunks.push(value);
    }
  } catch {
    return {error:"EVIDENCE_BODY_READ_FAILED"};
  }
  if(total<1) return {error:"EVIDENCE_BODY_REQUIRED"};
  if(declared&&declared!==total) return {error:"EVIDENCE_CONTENT_LENGTH_MISMATCH"};
  const bytes=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return {bytes};
}

async function resolveTenant(request,env,user) {
  const organizationId=String(request.headers.get("x-organization-id")||new URL(request.url).searchParams.get("organization_id")||"").trim();
  try {
    const query="SELECT o.id AS organization_id,m.role AS membership_role FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND m.status='active' AND o.status='active' AND m.role IN ('OWNER','MANAGER','CLIENT','PROVIDER')"+(organizationId?" AND o.id=?":"")+" ORDER BY o.id LIMIT 2";
    const result=organizationId
      ? await env.DB.prepare(query).bind(user.id,organizationId).all()
      : await env.DB.prepare(query).bind(user.id).all();
    const rows=result.results||[];
    if(!rows.length) return {error:organizationId?"ORGANIZATION_ACCESS_DENIED":"ACTIVE_ORGANIZATION_REQUIRED",status:403};
    if(rows.length>1) return {error:"ORGANIZATION_SELECTION_REQUIRED",status:409};
    return {tenant:rows[0]};
  } catch {
    return {error:"TENANT_SCHEMA_NOT_READY",status:503};
  }
}

async function requestRow(db,organizationId,requestId) {
  return db.prepare("SELECT id,client_user_id,service_code,status FROM home_service_requests WHERE organization_id=? AND id=?")
    .bind(organizationId,requestId).first();
}

async function createEvidenceIntent(request,env,user,tenant) {
  let body;
  try{body=await request.json();}catch{return json({ok:false,error:"INVALID_JSON"},400);}
  const subject=String(body?.subject_type||"").toUpperCase();
  const evidenceType=String(body?.evidence_type||"").toUpperCase();
  const requestId=String(body?.request_id||"").trim();
  const mime=String(body?.declared_mime||"").toLowerCase();
  const maxBytes=body?.max_bytes===undefined?MAX_EVIDENCE_BYTES:Number(body.max_bytes);
  const expectedSha=body?.expected_sha256===undefined||body?.expected_sha256===null?null:String(body.expected_sha256).toLowerCase();
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(requestId)||!ALLOWED_MIME.has(mime)||
     !Number.isInteger(maxBytes)||maxBytes<1||maxBytes>MAX_EVIDENCE_BYTES||
     (expectedSha!==null&&!SHA256_PATTERN.test(expectedSha))) {
    return json({ok:false,error:"INVALID_EVIDENCE_INTENT"},400);
  }
  const req=await requestRow(env.DB,tenant.organization_id,requestId);
  if(!req) return json({ok:false,error:"REQUEST_NOT_FOUND"},404);

  let visitId=null,providerUserId=null,providerCheckType=null,disputeId=null,consentRequired=0;
  const manager=["OWNER","MANAGER"].includes(tenant.membership_role);
  const client=tenant.membership_role==="CLIENT"&&req.client_user_id===user.id;
  const now=new Date().toISOString();
  let consentAt=null,consentBy=null;

  if(subject==="PROVIDER_CHECK") {
    providerUserId=String(body?.provider_user_id||"").trim();
    providerCheckType=String(body?.provider_check_type||"").toUpperCase();
    if(!manager) return json({ok:false,error:"MANAGER_APPROVAL_REQUIRED"},403);
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(providerUserId)||
       !["SKILL","INSURANCE","IDENTITY","RIGHT_TO_WORK"].includes(providerCheckType)||
       evidenceType!==providerCheckType) return json({ok:false,error:"INVALID_PROVIDER_EVIDENCE_INTENT"},400);
    const provider=await env.DB.prepare("SELECT 1 AS ok FROM organization_memberships WHERE organization_id=? AND user_id=? AND role='PROVIDER' AND status='active'")
      .bind(tenant.organization_id,providerUserId).first();
    if(!provider) return json({ok:false,error:"ACTIVE_PROVIDER_REQUIRED"},404);
    if(providerCheckType==="SKILL"&&!req.service_code) return json({ok:false,error:"REQUEST_SERVICE_SCOPE_REQUIRED"},409);
  } else if(subject==="VISIT") {
    visitId=String(body?.visit_id||"").trim();
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(visitId)||
       !["BEFORE","AFTER","CLIENT_CONFIRMATION","PROVIDER_NOTE","OTHER"].includes(evidenceType)) {
      return json({ok:false,error:"INVALID_VISIT_EVIDENCE_INTENT"},400);
    }
    const visit=await env.DB.prepare("SELECT v.id,v.request_id,r.client_user_id,a.provider_user_id FROM home_service_visits v JOIN home_service_assignments a ON a.organization_id=v.organization_id AND a.id=v.assignment_id JOIN home_service_requests r ON r.organization_id=v.organization_id AND r.id=v.request_id WHERE v.organization_id=? AND v.id=? AND v.request_id=?")
      .bind(tenant.organization_id,visitId,requestId).first();
    const provider=tenant.membership_role==="PROVIDER"&&visit?.provider_user_id===user.id;
    if(!visit||(!client&&!provider&&!manager)) return json({ok:false,error:"EVIDENCE_ACCESS_DENIED"},403);
    if((evidenceType==="CLIENT_CONFIRMATION"&&!client)||(evidenceType==="PROVIDER_NOTE"&&!provider)) {
      return json({ok:false,error:"EVIDENCE_TYPE_ACTOR_MISMATCH"},403);
    }
    consentRequired=["BEFORE","AFTER","CLIENT_CONFIRMATION"].includes(evidenceType)?1:0;
    if(consentRequired&&client){consentAt=now;consentBy=user.id;}
  } else if(subject==="DISPUTE_DESCRIPTION"||subject==="DISPUTE_RESOLUTION") {
    disputeId=String(body?.dispute_id||"").trim();
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(disputeId)||
       evidenceType!==(subject==="DISPUTE_DESCRIPTION"?"DISPUTE_DESCRIPTION":"DISPUTE_RESOLUTION")) {
      return json({ok:false,error:"INVALID_DISPUTE_EVIDENCE_INTENT"},400);
    }
    const dispute=await env.DB.prepare("SELECT d.id,d.request_id,r.client_user_id,a.provider_user_id FROM home_service_disputes d JOIN home_service_requests r ON r.organization_id=d.organization_id AND r.id=d.request_id LEFT JOIN home_service_assignments a ON a.organization_id=d.organization_id AND a.request_id=d.request_id AND a.accepted_at IS NOT NULL WHERE d.organization_id=? AND d.id=? AND d.request_id=? ORDER BY a.created_at DESC LIMIT 1")
      .bind(tenant.organization_id,disputeId,requestId).first();
    const provider=tenant.membership_role==="PROVIDER"&&dispute?.provider_user_id===user.id;
    if(!dispute|| (subject==="DISPUTE_RESOLUTION"&&!manager) ||
       (subject==="DISPUTE_DESCRIPTION"&&!manager&&!client&&!provider)) {
      return json({ok:false,error:"DISPUTE_EVIDENCE_ACCESS_DENIED"},403);
    }
  } else {
    return json({ok:false,error:"INVALID_EVIDENCE_SUBJECT"},400);
  }

  const id=crypto.randomUUID(),token=randomToken(),tokenHash=await sha256Base64url(token);
  const expiresAt=new Date(Date.now()+15*60*1000).toISOString();
  try {
    await env.DB.prepare(`
      INSERT INTO home_service_evidence_intents
        (id,organization_id,request_id,subject_type,visit_id,provider_user_id,provider_check_type,
         dispute_id,evidence_type,declared_mime,max_bytes,expected_sha256,upload_token_hash,
         consent_required,consent_recorded_at,consent_recorded_by_user_id,expires_at,created_by_user_id)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).bind(
      id,tenant.organization_id,requestId,subject,visitId,providerUserId,providerCheckType,
      disputeId,evidenceType,mime,maxBytes,expectedSha,tokenHash,consentRequired,
      consentAt,consentBy,expiresAt,user.id
    ).run();
  } catch {
    return json({ok:false,error:"EVIDENCE_INTENT_CREATE_CONFLICT"},409);
  }
  return json({ok:true,intent:{id,subject_type:subject,evidence_type:evidenceType,status:"CREATED",expires_at:expiresAt,consent_required:Boolean(consentRequired),consent_recorded:Boolean(consentAt)},upload_token:token},201);
}

async function listEvidenceIntents(request,env,user,tenant) {
  const url=new URL(request.url);
  const requestId=String(url.searchParams.get("request_id")||"").trim();
  const limitRaw=url.searchParams.get("limit");
  const offsetRaw=url.searchParams.get("offset")||"0";
  const limit=limitRaw===null?50:Number(limitRaw);
  const offset=Number(offsetRaw);
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(requestId)||
     !Number.isInteger(limit)||limit<1||limit>100||
     !Number.isSafeInteger(offset)||offset<0) {
    return json({ok:false,error:"INVALID_EVIDENCE_LIST_QUERY"},400);
  }
  const req=await requestRow(env.DB,tenant.organization_id,requestId);
  if(!req) return json({ok:false,error:"REQUEST_NOT_FOUND"},404);
  const manager=["OWNER","MANAGER"].includes(tenant.membership_role);
  const client=tenant.membership_role==="CLIENT"&&req.client_user_id===user.id;
  const provider=tenant.membership_role==="PROVIDER";
  if(!manager&&!client&&!provider) return json({ok:false,error:"EVIDENCE_LIST_ACCESS_DENIED"},403);
  if(provider) {
    const owned=await env.DB.prepare("SELECT 1 AS ok FROM home_service_evidence_intents WHERE organization_id=? AND request_id=? AND created_by_user_id=? LIMIT 1")
      .bind(tenant.organization_id,requestId,user.id).first();
    if(!owned) return json({ok:false,error:"EVIDENCE_LIST_NOT_FOUND"},404);
  }
  const providerFilter=provider?"AND i.created_by_user_id=?":"";
  const bindings=provider
    ? [tenant.organization_id,requestId,user.id,limit+1,offset]
    : [tenant.organization_id,requestId,limit+1,offset];
  try {
    const result=await env.DB.prepare(`
      SELECT i.id,i.request_id,i.upload_token_hash,i.subject_type,i.evidence_type,i.status,i.consent_required,
             i.consent_recorded_at,i.expires_at,i.created_at,
             o.status AS object_status,o.scan_status
        FROM home_service_evidence_intents i
        LEFT JOIN home_service_evidence_objects o
          ON o.organization_id=i.organization_id AND o.intent_id=i.id
       WHERE i.organization_id=? AND i.request_id=? ${providerFilter}
       ORDER BY i.created_at DESC,i.id DESC
       LIMIT ? OFFSET ?
    `).bind(...bindings).all();
    const rows=result.results||[];
    const hasMore=rows.length>limit;
    return json({
      ok:true,request_id:requestId,
      scope:{tenant_scoped:true,visibility:manager?"ORGANIZATION":client?"OWN_REQUEST":"OWN_CREATED_EVIDENCE"},
      items:await Promise.all(rows.slice(0,limit).map(async row=>({
        // Keep the existing API field for frontend compatibility, but its
        // value is now an opaque, tenant/request/expiry-bound public reference.
        intent_id:row.consent_required
          ? await publicConsentReference(tenant.organization_id,row)
          : null,
        subject_type:row.subject_type,evidence_type:row.evidence_type,
        status:row.status,consent_required:Boolean(row.consent_required),
        consent_recorded:Boolean(row.consent_recorded_at),
        consent_recorded_at:row.consent_recorded_at,
        expires_at:row.expires_at,created_at:row.created_at,
        object_status:row.object_status||null,scan_status:row.scan_status||null
      }))),
      pagination:{limit,offset,returned:Math.min(rows.length,limit),has_more:hasMore,next_offset:hasMore?offset+limit:null}
    });
  } catch {
    return json({ok:false,error:"EVIDENCE_LIST_UNAVAILABLE"},503);
  }
}

async function recordEvidenceConsent(request,env,user,tenant,consentReference) {
  let body;
  try{body=await request.json();}catch{return json({ok:false,error:"INVALID_JSON"},400);}
  if(body?.confirmed!==true) return json({ok:false,error:"CLIENT_CONSENT_CONFIRMATION_REQUIRED"},400);
  if(tenant.membership_role!=="CLIENT") return json({ok:false,error:"CLIENT_EVIDENCE_CONSENT_OWNER_REQUIRED"},403);
  let candidates;
  try {
    candidates=await env.DB.prepare("SELECT i.id,i.request_id,i.upload_token_hash,i.expires_at,i.status,i.consent_required,i.consent_recorded_at,i.consent_recorded_by_user_id,r.client_user_id FROM home_service_evidence_intents i JOIN home_service_requests r ON r.organization_id=i.organization_id AND r.id=i.request_id WHERE i.organization_id=? AND r.client_user_id=? AND i.status='CREATED' AND i.consent_required=1 ORDER BY i.created_at DESC LIMIT 1001")
      .bind(tenant.organization_id,user.id).all();
  } catch {
    return json({ok:false,error:"EVIDENCE_CONSENT_LOOKUP_UNAVAILABLE"},503);
  }
  const rows=candidates.results||[];
  if(rows.length>1000) return json({ok:false,error:"EVIDENCE_CONSENT_LOOKUP_LIMIT"},503);
  let intent=null;
  for(const candidate of rows) {
    const expected=await publicConsentReference(tenant.organization_id,candidate);
    if(constantTimeEqual(expected,consentReference)) {
      intent=candidate;
      break;
    }
  }
  if(!intent) return json({ok:false,error:"EVIDENCE_INTENT_NOT_FOUND"},404);
  if(intent.status!=="CREATED"||intent.consent_required!==1) return json({ok:false,error:"EVIDENCE_CONSENT_NOT_RECORDABLE"},409);
  if(intent.consent_recorded_at) {
    if(intent.consent_recorded_by_user_id===user.id) {
      return json({ok:true,consent_recorded:true,idempotent:true});
    }
    return json({ok:false,error:"EVIDENCE_CONSENT_NOT_RECORDABLE"},409);
  }
  if(!Number.isFinite(Date.parse(intent.expires_at))||Date.parse(intent.expires_at)<=Date.now()) {
    return json({ok:false,error:"EVIDENCE_INTENT_EXPIRED"},410);
  }
  const intentId=intent.id;
  try {
    const update = await env.DB.prepare("UPDATE home_service_evidence_intents SET consent_recorded_at=?,consent_recorded_by_user_id=?,updated_by_user_id=?,updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND status='CREATED' AND consent_recorded_at IS NULL")
      .bind(new Date().toISOString(),user.id,user.id,tenant.organization_id,intentId).run();
    if (update?.meta?.changes === 1) {
      return json({ok:true,consent_recorded:true});
    }
    // A concurrent request may have won the conditional update. Only report
    // idempotent success after a fresh read proves that this same client owns
    // the recorded consent; unknown/zero-row writes are never treated as pass.
    const current = await env.DB.prepare("SELECT consent_recorded_at,consent_recorded_by_user_id FROM home_service_evidence_intents WHERE organization_id=? AND id=?")
      .bind(tenant.organization_id,intentId).first();
    if (current?.consent_recorded_at && current.consent_recorded_by_user_id === user.id) {
      return json({ok:true,consent_recorded:true,idempotent:true});
    }
    return json({ok:false,error:"EVIDENCE_CONSENT_CONFLICT"},409);
  } catch {
    return json({ok:false,error:"EVIDENCE_CONSENT_CONFLICT"},409);
  }
}

async function commitQuarantinedObject(env,tenant,intent,object) {
  const readState=()=>env.DB.prepare(
    "SELECT i.status AS intent_status,i.upload_token_hash,i.expires_at,o.id AS object_id FROM home_service_evidence_intents i LEFT JOIN home_service_evidence_objects o ON o.organization_id=i.organization_id AND o.intent_id=i.id WHERE i.organization_id=? AND i.id=?"
  ).bind(tenant.organization_id,intent.id).first();
  const reconcile=async()=>{
    let state;
    try{state=await readState();}catch{return {ok:false};}
    if(state?.intent_status==="UPLOADED"&&state.object_id) {
      return {ok:true,idempotent:true,objectId:state.object_id};
    }
    // A committed quarantine row with an unchanged CREATED intent can occur
    // when a D1 batch reports zero affected rows without throwing. Reconcile
    // only with the same one-time upload capability, then verify the joined
    // state again; never infer UPLOADED from an object row alone.
    if(state?.intent_status==="CREATED"&&Date.parse(state.expires_at)<=Date.now()) {
      return {ok:false,expired:true};
    }
    if(state?.intent_status==="CREATED"&&state.object_id&&state.upload_token_hash===intent.upload_token_hash) {
      try {
        await env.DB.prepare("UPDATE home_service_evidence_intents SET status='UPLOADED',updated_by_user_id=?,updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND status='CREATED' AND upload_token_hash=? AND julianday(expires_at)>julianday('now')")
          .bind(intent.created_by_user_id,tenant.organization_id,intent.id,intent.upload_token_hash).run();
        state=await readState();
      } catch {
        return {ok:false};
      }
      if(state?.intent_status==="UPLOADED"&&state.object_id) {
        return {ok:true,idempotent:true,objectId:state.object_id};
      }
    }
    return {ok:false};
  };
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO home_service_evidence_objects(id,organization_id,intent_id,object_key,byte_size,declared_mime,sha256,etag) VALUES(?,?,?,?,?,?,?,?)")
        .bind(object.objectId,tenant.organization_id,intent.id,object.objectKey,object.size,intent.declared_mime,object.sha256,object.etag),
      env.DB.prepare("UPDATE home_service_evidence_intents SET status='UPLOADED',updated_by_user_id=?,updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND status='CREATED' AND upload_token_hash=? AND julianday(expires_at)>julianday('now')")
        .bind(intent.created_by_user_id,tenant.organization_id,intent.id,intent.upload_token_hash)
    ]);
  } catch {
    return reconcile();
  }
  let state;
  try{state=await readState();}catch{return {ok:false};}
  if(state?.intent_status==="UPLOADED"&&state.object_id) {
    return {ok:true,idempotent:false,objectId:state.object_id};
  }
  return reconcile();
}

async function uploadEvidence(request,env,user,tenant,intentId) {
  const token=String(request.headers.get("x-home-service-upload-token")||"");
  if(!TOKEN_PATTERN.test(token)) return json({ok:false,error:"UPLOAD_CAPABILITY_INVALID"},403);
  const tokenHash=await sha256Base64url(token);
  const intent=await env.DB.prepare("SELECT * FROM home_service_evidence_intents WHERE organization_id=? AND id=?")
    .bind(tenant.organization_id,intentId).first();
  if(!intent) return json({ok:false,error:"EVIDENCE_INTENT_NOT_FOUND"},404);
  if(intent.created_by_user_id!==user.id||!constantTimeEqual(intent.upload_token_hash,tokenHash)) {
    return json({ok:false,error:"UPLOAD_CAPABILITY_INVALID"},403);
  }
  if(intent.status==="UPLOADED") {
    const existing=await env.DB.prepare("SELECT id,status FROM home_service_evidence_objects WHERE organization_id=? AND intent_id=?")
      .bind(tenant.organization_id,intentId).first();
    if(existing) return json({ok:true,idempotent:true,intent_id:intentId,object_id:existing.id,status:"UPLOADED"});
  }
  if(intent.status!=="CREATED") return json({ok:false,error:"EVIDENCE_INTENT_NOT_UPLOADABLE"},409);
  const expiresAt=Date.parse(intent.expires_at);
  if(!Number.isFinite(expiresAt)||expiresAt<=Date.now()) return json({ok:false,error:"EVIDENCE_INTENT_EXPIRED"},410);
  if(intent.consent_required===1&&!intent.consent_recorded_at) return json({ok:false,error:"CLIENT_CONSENT_REQUIRED"},409);
  const mime=String(request.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
  if(mime!==intent.declared_mime) return json({ok:false,error:"EVIDENCE_MIME_MISMATCH"},415);
  if(!env.HOME_SERVICE_EVIDENCE||typeof env.HOME_SERVICE_EVIDENCE.put!=="function"||
     typeof env.HOME_SERVICE_EVIDENCE.head!=="function") {
    return json({ok:false,error:"HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE"},503);
  }

  const objectKey=`quarantine/${tenant.organization_id}/${intent.id}/${intent.id}`;
  const existingObject=await env.HOME_SERVICE_EVIDENCE.head(objectKey).catch(()=>null);
  if(existingObject) {
    const metadata=existingObject.customMetadata||{};
    if(metadata.organization_id!==tenant.organization_id||metadata.intent_id!==intent.id||
       metadata.upload_token_hash!==intent.upload_token_hash||metadata.declared_mime!==intent.declared_mime||
       !SHA256_PATTERN.test(metadata.sha256||"")||!metadata.object_id||
       !/^[A-Za-z0-9_-]{1,128}$/.test(metadata.object_id)||
       !Number.isInteger(existingObject.size)||existingObject.size<1||existingObject.size>intent.max_bytes||
       !existingObject.etag||(intent.expected_sha256&&intent.expected_sha256!==metadata.sha256)) {
      return json({ok:false,error:"QUARANTINE_OBJECT_CONFLICT"},409);
    }
    const reconciled=await commitQuarantinedObject(env,tenant,intent,{
      objectId:metadata.object_id,objectKey,size:existingObject.size,etag:existingObject.etag,sha256:metadata.sha256
    });
    if(!reconciled.ok) return json({ok:false,error:reconciled.expired?"EVIDENCE_INTENT_EXPIRED":"EVIDENCE_METADATA_COMMIT_FAILED"},reconciled.expired?410:503);
    return json({ok:true,idempotent:true,intent_id:intent.id,object_id:reconciled.objectId,status:"UPLOADED"},200);
  }

  const body=await readBoundedBody(request,intent.max_bytes);
  if(body.error) return json({ok:false,error:body.error},body.error==="EVIDENCE_TOO_LARGE"?413:400);
  const digest=await sha256Hex(body.bytes);
  if(intent.expected_sha256&&intent.expected_sha256!==digest) return json({ok:false,error:"EVIDENCE_CHECKSUM_MISMATCH"},422);
  if(!Number.isFinite(expiresAt)||expiresAt<=Date.now()) return json({ok:false,error:"EVIDENCE_INTENT_EXPIRED"},410);
  const objectId=crypto.randomUUID();
  const customMetadata={
    organization_id:tenant.organization_id,
    intent_id:intent.id,
    object_id:objectId,
    upload_token_hash:intent.upload_token_hash,
    sha256:digest,
    declared_mime:intent.declared_mime
  };
  let savedObject;
  try {
    savedObject=await env.HOME_SERVICE_EVIDENCE.put(objectKey,body.bytes,{
      onlyIf:{etagDoesNotMatch:"*"},
      httpMetadata:{contentType:intent.declared_mime,cacheControl:"private, no-store"},
      customMetadata
    });
  } catch {
    return json({ok:false,error:"HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE"},503);
  }
  if(!savedObject) {
    const afterConflict=await env.HOME_SERVICE_EVIDENCE.head(objectKey).catch(()=>null);
    const metadata=afterConflict?.customMetadata||{};
    if(!afterConflict||metadata.organization_id!==tenant.organization_id||
       metadata.intent_id!==intent.id||metadata.upload_token_hash!==intent.upload_token_hash||
       metadata.declared_mime!==intent.declared_mime||metadata.sha256!==digest||
       !metadata.object_id||!/^[A-Za-z0-9_-]{1,128}$/.test(metadata.object_id)||
       !Number.isInteger(afterConflict.size)||afterConflict.size!==body.bytes.byteLength||
       !afterConflict.etag) {
      return json({ok:false,error:"QUARANTINE_OBJECT_CONFLICT"},409);
    }
    savedObject=afterConflict;
  }
  if(savedObject.size!==body.bytes.byteLength||typeof savedObject.etag!=="string"||!savedObject.etag) {
    return json({ok:false,error:"QUARANTINE_OBJECT_METADATA_INVALID"},503);
  }
  const committed=await commitQuarantinedObject(env,tenant,intent,{
    objectId:savedObject.customMetadata?.object_id||objectId,
    objectKey,size:savedObject.size,etag:savedObject.etag,sha256:digest
  });
  if(!committed.ok) return json({ok:false,error:committed.expired?"EVIDENCE_INTENT_EXPIRED":"EVIDENCE_METADATA_COMMIT_FAILED"},committed.expired?410:503);
  return json({ok:true,idempotent:committed.idempotent,intent_id:intent.id,object_id:committed.objectId,status:"UPLOADED"},committed.idempotent?200:201);
}

export async function homeServicesEvidenceRoutes(request,env,resolveSession) {
  const url=new URL(request.url);
  const method=request.method.toUpperCase();
  const evidenceIntentsPath=url.pathname==="/api/home-services/evidence-intents";
  const createMatch=evidenceIntentsPath&&method==="POST";
  const listMatch=evidenceIntentsPath&&method==="GET";
  const consentMatch=url.pathname.match(/^\/api\/home-services\/evidence-intents\/([A-Za-z0-9_-]{43})\/consent$/);
  const uploadMatch=url.pathname.match(/^\/api\/home-services\/evidence-intents\/([A-Za-z0-9_-]+)\/upload$/);
  const scanMatch=url.pathname.match(/^\/api\/home-services\/evidence-intents\/([A-Za-z0-9_-]+)\/scan$/);
  if(!evidenceIntentsPath&&!consentMatch&&!uploadMatch&&!scanMatch) return json({ok:false,error:"NOT_FOUND"},404);
  const auth=await resolveSession(request,env).catch(()=>null);
  if(!auth?.user?.id) return json({ok:false,error:"UNAUTHENTICATED"},401);
  if(!env?.DB) return json({ok:false,error:"DATABASE_UNAVAILABLE"},503);
  const resolved=await resolveTenant(request,env,auth.user);
  if(resolved.error) return json({ok:false,error:resolved.error},resolved.status);
  const tenant=resolved.tenant;
  if(evidenceIntentsPath) {
    if(createMatch) return createEvidenceIntent(request,env,auth.user,tenant);
    if(listMatch) return listEvidenceIntents(request,env,auth.user,tenant);
    return json({ok:false,error:"METHOD_NOT_ALLOWED"},405,{allow:"GET, POST"});
  }
  if(consentMatch) {
    if(request.method!=="POST") return json({ok:false,error:"METHOD_NOT_ALLOWED"},405,{allow:"POST"});
    return recordEvidenceConsent(request,env,auth.user,tenant,consentMatch[1]);
  }
  if(uploadMatch) {
    if(request.method!=="PUT") return json({ok:false,error:"METHOD_NOT_ALLOWED"},405,{allow:"PUT"});
    return uploadEvidence(request,env,auth.user,tenant,uploadMatch[1]);
  }
  if(scanMatch) {
    if(request.method!=="POST") return json({ok:false,error:"METHOD_NOT_ALLOWED"},405,{allow:"POST"});
    const intent=await env.DB.prepare("SELECT created_by_user_id FROM home_service_evidence_intents WHERE organization_id=? AND id=?")
      .bind(tenant.organization_id,scanMatch[1]).first();
    const manager=["OWNER","MANAGER"].includes(tenant.membership_role);
    if(!intent) return json({ok:false,error:"EVIDENCE_INTENT_NOT_FOUND"},404);
    if(!manager&&intent.created_by_user_id!==auth.user.id) return json({ok:false,error:"EVIDENCE_SCAN_ACCESS_DENIED"},403);
    const result=await scanAndPromoteHomeServiceEvidence({env,organizationId:tenant.organization_id,intentId:scanMatch[1]});
    return json({ok:result.ok,...result},result.status|| (result.ok?200:503));
  }
  return json({ok:false,error:"NOT_FOUND"},404);
}
