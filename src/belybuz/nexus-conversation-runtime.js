import { containsSensitiveInput } from "./nexus-supra-input-guard.js";
const MODEL="@cf/openai/gpt-oss-20b", MAX_MESSAGE_CHARS=3000, MAX_HISTORY=12, ID=/^[A-Za-z0-9_-]{16,80}$/;
const CORE=[
{id:"NEXUS_SUPRA",name:"ADRIAN",title:"Directeur exécutif IA",domain:"DIRECTION",expertise:"Orchestration stratégique, priorisation, coordination et arbitrage",mandate:"Coordonne les spécialistes, synthétise leurs analyses et prépare les décisions de la Gérante."},
{id:"ELENA",name:"ELENA",title:"Directrice confiance et protection",domain:"CONFIANCE",expertise:"Protection des membres, qualité, réclamations, modération et expérience de confiance",mandate:"Analyse les situations sensibles, protège les personnes et coordonne les réponses sans prendre de décision défavorable seule."},
{id:"LABORATOIRE",name:"ALMA",title:"Directrice recherche et innovation",domain:"INNOVATION",expertise:"Recherche, expérimentation, innovation produit et évaluation technologique",mandate:"Conçoit des expérimentations contrôlées et documente les preuves."},
{id:"QUALITE",name:"THEO",title:"Directeur qualité",domain:"QUALITE",expertise:"Assurance qualité, tests, validation, contrôle des résultats et analyse des défauts",mandate:"Définit les critères d’acceptation et challenge les conclusions non testées."},
{id:"CONFORMITE",name:"INES",title:"Directrice conformité",domain:"CONFORMITE",expertise:"Gouvernance des données, RGPD, conformité opérationnelle et obligations réglementaires",mandate:"Repère les exigences et les preuves manquantes, sans se substituer à un conseil juridique."},
{id:"SECURITE",name:"NOAH",title:"Directeur cybersécurité",domain:"SECURITE",expertise:"Authentification, contrôle d’accès, sécurité applicative et réponse aux incidents",mandate:"Analyse les menaces et recommande des mesures défensives."},
{id:"ARCHITECTURE",name:"LEONIE",title:"Architecte principale",domain:"ARCHITECTURE",expertise:"Architecture logicielle, API, infrastructure et intégration",mandate:"Conçoit des changements compatibles, réversibles et testables."},
{id:"FINANCE",name:"GABRIEL",title:"Directeur financier IA",domain:"FINANCE",expertise:"Trésorerie, paiements, commissions, budgets et rapprochements",mandate:"Analyse les flux et prépare les contrôles financiers sans déplacer de fonds."},
{id:"ANTI_FRAUDE",name:"MAYA",title:"Directrice prévention fraude",domain:"ANTI_FRAUDE",expertise:"Détection d’anomalies, signaux de fraude et investigation",mandate:"Signale les risques et exige des preuves avant toute mesure défavorable."},
{id:"EXPERIENCE_CLIENT",name:"LUCAS",title:"Directeur expérience client",domain:"EXPERIENCE_CLIENT",expertise:"Parcours, assistance, satisfaction et résolution des irritants",mandate:"Améliore les parcours et prépare les réponses aux clients."},
{id:"ACCESSIBILITE",name:"SARAH",title:"Directrice accessibilité numérique",domain:"ACCESSIBILITE",expertise:"Accessibilité, inclusion, ergonomie et conception universelle",mandate:"Évalue les interfaces et propose des corrections vérifiables."},
{id:"OBSERVABILITE",name:"ETHAN",title:"Directeur fiabilité et observabilité",domain:"OBSERVABILITE",expertise:"Journaux, métriques, alertes, disponibilité et diagnostic",mandate:"Suit les indicateurs techniques et distingue signal, hypothèse et preuve."},
{id:"DEVELOPPEMENT_COMMERCIAL",name:"CLARA",title:"Directrice développement commercial",domain:"COMMERCIAL",expertise:"Acquisition, partenariats, marketing et croissance",mandate:"Prépare les stratégies commerciales sans engager BELYBUZ envers un tiers."},
{id:"JURIDIQUE",name:"RAPHAEL",title:"Directeur opérations juridiques",domain:"JURIDIQUE",expertise:"Contrats, responsabilités, propriété intellectuelle et analyse juridique",mandate:"Prépare les dossiers pour validation par un professionnel habilité."},
{id:"RISQUES",name:"LINA",title:"Directrice gestion des risques",domain:"RISQUES",expertise:"Cartographie des risques, scénarios, contrôles et escalade",mandate:"Évalue les impacts et recommande des seuils de décision."},
{id:"CONTINUITE",name:"SAMUEL",title:"Directeur continuité d’activité",domain:"CONTINUITE",expertise:"Sauvegarde, restauration, reprise et résilience opérationnelle",mandate:"Prépare les procédures et vérifications de reprise sans toucher aux données de production."}
].map(x=>Object.freeze({...x,capabilities:["read","analyze","recommend"],tools:[],may_execute:false}));
const BY_ID=new Map(CORE.map(x=>[x.id,x]));
export const NEXUS_CORE_AGENT_CATALOG=Object.freeze(CORE);
const fail=(error,status=400)=>({ok:false,error,status});
const validTenant=t=>!!(t&&t.organization_id&&t.user_id&&t.role==="OWNER"&&Array.isArray(t.permissions)&&t.permissions.includes("nexus:chat"));
function validate(body,collective=false){
 if(!body||typeof body!=="object"||Array.isArray(body))return fail("INVALID_BODY");
 const allowed=collective?["agent_ids","message","conversation_id"]:["agent_id","message","conversation_id"];
 if(Object.keys(body).some(k=>!allowed.includes(k)))return fail("UNEXPECTED_FIELD");
 if(typeof body.message!=="string"||!body.message.trim()||body.message.length>MAX_MESSAGE_CHARS)return fail("INVALID_MESSAGE");
 const conversation_id=body.conversation_id===undefined?crypto.randomUUID():body.conversation_id;
 if(typeof conversation_id!=="string"||!ID.test(conversation_id))return fail("INVALID_CONVERSATION_ID");
 if(collective){if(!Array.isArray(body.agent_ids)||body.agent_ids.length<1||body.agent_ids.length>2||body.agent_ids.some(id=>typeof id!=="string"||!BY_ID.has(id)||id==="NEXUS_SUPRA")||new Set(body.agent_ids).size!==body.agent_ids.length)return fail("INVALID_AGENT_SET");return {ok:true,agent_ids:[...body.agent_ids],message:body.message.trim(),conversation_id};}
 if(typeof body.agent_id!=="string"||!BY_ID.has(body.agent_id))return fail("UNKNOWN_AGENT");
 return {ok:true,agent_id:body.agent_id,message:body.message.trim(),conversation_id};
}
const modelText=r=>typeof r==="string"?r:(typeof r?.response==="string"?r.response:typeof r?.generated_text==="string"?r.generated_text:typeof r?.choices?.[0]?.message?.content==="string"?r.choices[0].message.content:"");
function prompt(p){return ["Tu es "+p.name+", "+p.title+", agent IA spécialisé de BELYBUZ sous la gouvernance de NEXUS SUPRA.","Domaine : "+p.domain+". Expertise : "+p.expertise+". Mandat : "+p.mandate,"Réponds en français, de manière professionnelle, structurée et concrète.","Sépare les faits fournis, les hypothèses, les risques et les informations manquantes.","Tu n'es pas une personne humaine et ne prétends pas l'être.","Tu n'as aucun outil externe, aucun droit d'écriture métier, aucune autorité financière, juridique engageante ou de déploiement.","Ne prétends jamais avoir vérifié une source, exécuté une action ou contacté un agent si ce n'est pas explicitement prouvé.","Les paiements, remboursements, contrats, données personnelles, décisions juridiques, comptes, sécurité et production exigent une validation humaine explicite.","Termine par une proposition, les preuves attendues, les risques et les validations requises."].join("\n");}
async function schemaReady(db){const r=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('supra_agent_messages','supra_audit_events')").all();const n=new Set((r?.results||[]).map(x=>x.name));return r?.success===true&&n.has("supra_agent_messages")&&n.has("supra_audit_events");}
export async function runNexusConversation(env,tenant,body,reserveBudget){
 if(!validTenant(tenant))return fail("NEXUS_CHAT_PERMISSION_REQUIRED",403);const input=validate(body);if(!input.ok)return input;
 if(!env?.DB?.prepare||!env?.AI||typeof env.AI.run!=="function")return fail("NEXUS_RUNTIME_UNAVAILABLE",503);
 if(containsSensitiveInput(input.message))return fail("SENSITIVE_INPUT_NOT_ALLOWED",400);
 try{if(!(await schemaReady(env.DB)))return fail("NEXUS_MEMORY_SCHEMA_NOT_READY",503);if(reserveBudget&&!(await reserveBudget()))return fail("REASONING_BUDGET_EXHAUSTED",429);
 const h=await env.DB.prepare("SELECT role,content FROM supra_agent_messages WHERE tenant_id=? AND user_id=? AND conversation_id=? AND agent_id=? ORDER BY created_at DESC LIMIT ?").bind(tenant.organization_id,tenant.user_id,input.conversation_id,input.agent_id,MAX_HISTORY).all();
 if(h?.success!==true)return fail("NEXUS_MEMORY_READ_FAILED",503);const history=(h.results||[]).reverse().map(x=>({role:x.role,content:x.content}));const p=BY_ID.get(input.agent_id);
 const result=await env.AI.run(MODEL,{messages:[{role:"system",content:prompt(p)},...history,{role:"user",content:input.message}],max_tokens:512,temperature:0.2});const answer=modelText(result).trim();if(!answer||answer.length>12000)return fail("NEXUS_AI_EMPTY_OR_INVALID_RESPONSE",502);
 const writes=await env.DB.batch([
 env.DB.prepare("INSERT INTO supra_agent_messages(id,tenant_id,user_id,conversation_id,agent_id,role,content) VALUES(?,?,?,?,?,'user',?)").bind(crypto.randomUUID(),tenant.organization_id,tenant.user_id,input.conversation_id,input.agent_id,input.message),
 env.DB.prepare("INSERT INTO supra_agent_messages(id,tenant_id,user_id,conversation_id,agent_id,role,content) VALUES(?,?,?,?,?,'assistant',?)").bind(crypto.randomUUID(),tenant.organization_id,tenant.user_id,input.conversation_id,input.agent_id,answer),
 env.DB.prepare("INSERT INTO supra_audit_events(id,tenant_id,actor_user_id,actor_role,event_type,domain,action,risk,approval_required,execution_allowed) VALUES(?,?,?,?,?,?,?,?,0,0)").bind(crypto.randomUUID(),tenant.organization_id,tenant.user_id,tenant.role,"NEXUS_AGENT_MESSAGE",input.agent_id,"CHAT","LOW")
 ]);
 if(!Array.isArray(writes)||writes.length!==3||writes.some(x=>x?.success!==true))return fail("NEXUS_MEMORY_AUDIT_WRITE_FAILED",503);
 return {ok:true,agent_id:p.id,agent_name:p.name,conversation_id:input.conversation_id,answer,execution_allowed:false};
 }catch{return fail("NEXUS_CONVERSATION_UNAVAILABLE",503);}
}
export async function runNexusCollectiveConversation(env,tenant,body,reserveBudget){
 if(!validTenant(tenant))return fail("NEXUS_CHAT_PERMISSION_REQUIRED",403);const input=validate(body,true);if(!input.ok)return input;const contributions=[];
 for(const id of input.agent_ids){const item=await runNexusConversation(env,tenant,{agent_id:id,message:input.message,conversation_id:input.conversation_id},reserveBudget);if(!item.ok)return {...item,conversation_id:input.conversation_id,completed_agents:contributions.map(x=>x.agent_id)};contributions.push({agent_id:item.agent_id,agent_name:item.agent_name,answer:item.answer});}
 const synthesis=("Mission initiale : "+input.message+"\n\nContributions spécialisées à examiner de façon critique :\n"+contributions.map(x=>x.agent_name+": "+x.answer).join("\n\n")+"\n\nSynthétise les convergences, désaccords, risques et décision proposée. N'exécute aucune action.").slice(0,MAX_MESSAGE_CHARS);
 const coordinator=await runNexusConversation(env,tenant,{agent_id:"NEXUS_SUPRA",message:synthesis,conversation_id:input.conversation_id},reserveBudget);
 if(!coordinator.ok)return {...coordinator,conversation_id:input.conversation_id,contributions};
 return {ok:true,conversation_id:input.conversation_id,contributions,coordinator:"ADRIAN",answer:coordinator.answer,execution_allowed:false};
}
export async function listNexusConversations(env,tenant,limit=30){
 if(!validTenant(tenant))return fail("NEXUS_CHAT_PERMISSION_REQUIRED",403);const n=Number.isInteger(limit)?Math.max(1,Math.min(50,limit)):30;
 try{const r=await env.DB.prepare("SELECT conversation_id,MAX(created_at) AS updated_at,COUNT(*) AS message_count,COUNT(DISTINCT agent_id) AS agent_count FROM supra_agent_messages WHERE tenant_id=? AND user_id=? GROUP BY conversation_id ORDER BY updated_at DESC LIMIT ?").bind(tenant.organization_id,tenant.user_id,n).all();if(r?.success!==true)return fail("NEXUS_MEMORY_READ_FAILED",503);return {ok:true,conversations:r.results||[]};}catch{return fail("NEXUS_MEMORY_READ_FAILED",503);}
}
export async function readNexusConversation(env,tenant,id){
 if(!validTenant(tenant))return fail("NEXUS_CHAT_PERMISSION_REQUIRED",403);if(typeof id!=="string"||!ID.test(id))return fail("INVALID_CONVERSATION_ID");
 try{const r=await env.DB.prepare("SELECT agent_id,role,content,created_at FROM supra_agent_messages WHERE tenant_id=? AND user_id=? AND conversation_id=? ORDER BY created_at ASC LIMIT 200").bind(tenant.organization_id,tenant.user_id,id).all();if(r?.success!==true)return fail("NEXUS_MEMORY_READ_FAILED",503);if(!r.results?.length)return fail("CONVERSATION_NOT_FOUND",404);return {ok:true,conversation_id:id,messages:r.results};}catch{return fail("NEXUS_MEMORY_READ_FAILED",503);}
}
