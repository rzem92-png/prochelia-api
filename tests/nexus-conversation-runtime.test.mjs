import test from "node:test";
import assert from "node:assert/strict";
import { NEXUS_CORE_AGENT_CATALOG, runNexusConversation, runNexusCollectiveConversation, listNexusConversations, readNexusConversation } from "../src/belybuz/nexus-conversation-runtime.js";

function fakeEnv(){
 const calls=[];let aiCalls=0;
 const DB={
  prepare(sql){return {bind(...args){calls.push({sql,args});return this;},async all(){if(sql.includes("sqlite_master"))return {success:true,results:[{name:"supra_agent_messages"},{name:"supra_audit_events"}]};if(sql.includes("GROUP BY conversation_id"))return {success:true,results:[]};if(sql.includes("SELECT agent_id,role,content"))return {success:true,results:[{agent_id:"ELENA",role:"assistant",content:"Réponse",created_at:"2026-12-31"}]};return {success:true,results:[]};}};},
  async batch(statements){calls.push({batch:statements.length});return statements.map(()=>({success:true,meta:{changes:1}}));}
 };
 return {env:{DB,AI:{async run(){aiCalls++;return {response:"Analyse vérifiable et recommandation prudente."};}}},calls,aiCalls:()=>aiCalls};
}
const tenant={organization_id:"org-a",user_id:"user-a",role:"OWNER",permissions:["nexus:chat"]};

test("the Gérante catalog exposes exactly 16 non-executing profiles",()=>{
 assert.equal(NEXUS_CORE_AGENT_CATALOG.length,16);
 assert.deepEqual(NEXUS_CORE_AGENT_CATALOG.map(x=>x.id),[
  "NEXUS_SUPRA","ELENA","LABORATOIRE","QUALITE","CONFORMITE","SECURITE",
  "ARCHITECTURE","FINANCE","ANTI_FRAUDE","EXPERIENCE_CLIENT","ACCESSIBILITE",
  "OBSERVABILITE","DEVELOPPEMENT_COMMERCIAL","JURIDIQUE","RISQUES","CONTINUITE"
 ]);
 assert.deepEqual(NEXUS_CORE_AGENT_CATALOG.map(x=>x.name),[
  "ADRIAN","ELENA","ALMA","THEO","INES","NOAH","LEONIE","GABRIEL",
  "MAYA","LUCAS","SARAH","ETHAN","CLARA","RAPHAEL","LINA","SAMUEL"
 ]);
 assert.equal(new Set(NEXUS_CORE_AGENT_CATALOG.map(x=>x.id)).size,16);
 assert.ok(NEXUS_CORE_AGENT_CATALOG.every(x=>x.tools.length===0&&x.may_execute===false));
});

test("individual conversation persists messages and audit with tenant and user scope",async()=>{
 const f=fakeEnv();
 const r=await runNexusConversation(f.env,tenant,{agent_id:"ELENA",message:"Analyse ce parcours client."});
 assert.equal(r.ok,true);assert.equal(r.agent_name,"ELENA");assert.equal(f.aiCalls(),1);
 const scoped=f.calls.find(x=>x.sql?.includes("WHERE tenant_id=? AND user_id=?"));
 assert.deepEqual(scoped.args.slice(0,2),["org-a","user-a"]);
 const audit=f.calls.find(x=>x.sql?.includes("INSERT INTO supra_audit_events"));
 assert.deepEqual(audit.args.slice(1,4),["org-a","user-a","OWNER"]);
});

test("tenant spoofing and missing chat permission are rejected",async()=>{
 const f=fakeEnv();
 assert.equal((await runNexusConversation(f.env,{...tenant,permissions:[]},{agent_id:"ELENA",message:"Bonjour"})).status,403);
 assert.equal((await runNexusConversation(f.env,tenant,{agent_id:"ELENA",message:"Bonjour",tenant_id:"org-b"})).error,"UNEXPECTED_FIELD");
});

test("collective mission runs two specialists then ADRIAN within the shared budget",async()=>{
 const f=fakeEnv();let budget=0;
 const r=await runNexusCollectiveConversation(f.env,tenant,{agent_ids:["ELENA","FINANCE"],message:"Évalue ce scénario."},async()=>++budget<=3);
 assert.equal(r.ok,true);assert.equal(r.contributions.length,2);assert.equal(r.coordinator,"ADRIAN");assert.equal(budget,3);
});

test("conversation history reads are scoped to the same tenant and user",async()=>{
 const f=fakeEnv();
 await listNexusConversations(f.env,tenant,10);
 await readNexusConversation(f.env,tenant,"conversation-12345678");
 const list=f.calls.find(x=>x.sql?.includes("GROUP BY conversation_id"));
 const read=f.calls.find(x=>x.sql?.includes("SELECT agent_id,role,content"));
 assert.deepEqual(list.args.slice(0,2),["org-a","user-a"]);
 assert.deepEqual(read.args,["org-a","user-a","conversation-12345678"]);
});
