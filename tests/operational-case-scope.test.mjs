import test from "node:test";
import assert from "node:assert/strict";
import { validateOperationalCaseInput, resolveOperationalCaseScope, operationalCaseActionsPending } from "../src/operational-case-scope.js";

const valid = {case_type:"retard_leger",impact_level:"LOW",description:"Delayed service needs review",context:{reason:"provider delayed"}};
test("validates allowlisted case type and normalizes impact",()=>{
  const r=validateOperationalCaseInput(valid);
  assert.equal(r.ok,true);
  assert.equal(r.normalized.caseType,"retard_leger");
  assert.equal(r.normalized.impact,"LOW");
});
test("rejects unknown case types, invalid impact and extra action fields",()=>{
  assert.equal(validateOperationalCaseInput({...valid,case_type:"unknown_auto_action"}).error,"CASE_TYPE_NOT_ALLOWED");
  assert.equal(validateOperationalCaseInput({...valid,impact_level:"EXTREME"}).error,"IMPACT_LEVEL_INVALID");
  assert.equal(validateOperationalCaseInput({...valid,actions:[{type:"PAYOUT"}]}).error,"CASE_FIELD_NOT_ALLOWED");
});
test("high-risk case types are elevated to HIGH server-side",()=>{
  assert.equal(validateOperationalCaseInput({...valid,case_type:"fraude",impact_level:"LOW"}).normalized.impact,"HIGH");
  assert.equal(validateOperationalCaseInput({...valid,case_type:"fraude",impact_level:"CRITICAL"}).normalized.impact,"CRITICAL");
});
test("rejects malformed IDs, oversize description and action-bearing context",()=>{
  assert.equal(validateOperationalCaseInput({...valid,client_id:"bad id"}).error,"CASE_SCOPE_ID_INVALID");
  assert.equal(validateOperationalCaseInput({...valid,description:"x".repeat(3001)}).error,"CASE_DESCRIPTION_INVALID");
  assert.equal(validateOperationalCaseInput({...valid,context:{replacement_intervenant_id:"I-1"}}).error,"CASE_CONTEXT_FIELD_NOT_ALLOWED");
  assert.equal(validateOperationalCaseInput({...valid,context:{actions:[{type:"REFUND"}]}}).error,"CASE_CONTEXT_FIELD_NOT_ALLOWED");
});
test("accepts valid ISO incident date",()=>{
  assert.equal(validateOperationalCaseInput({...valid,context:{incident_date:"2026-11-29"}}).ok,true);
});
test("rejects non-object context and nested payloads",()=>{
  assert.equal(validateOperationalCaseInput({...valid,context:[]} ).error,"CASE_CONTEXT_INVALID");
  assert.equal(validateOperationalCaseInput({...valid,context:{reason:{action:"DELETE"}}}).error,"CASE_CONTEXT_VALUE_INVALID");
  assert.equal(validateOperationalCaseInput({...valid,context:{incident_date:"2026-02-30"}}).error,"CASE_CONTEXT_DATE_INVALID");
});
test("mission scope derives client/intervenant and rejects client mismatch",()=>{
  const input={...validateOperationalCaseInput({...valid,mission_id:"M-1"}).normalized};
  const mission={id:"M-1",client_id:"C-1",intervenant_id:"I-1"};
  const records={mission,clientProfile:{id:"C-1"},intervenantProfile:{id:"I-1"}};
  assert.deepEqual(resolveOperationalCaseScope(input,records),{ok:true,scope:{client_id:"C-1",company_id:null,intervenant_id:"I-1",mission_id:"M-1"}});
  assert.equal(resolveOperationalCaseScope({...input,clientId:"C-2"},records).error,"MISSION_CLIENT_SCOPE_MISMATCH");
});
test("mission scope rejects foreign intervenant and unverifiable company links",()=>{
  const input={...validateOperationalCaseInput({...valid,mission_id:"M-1",company_id:"B-1"}).normalized};
  const mission={id:"M-1",client_id:"C-1",intervenant_id:"I-1"};
  const records={mission,clientProfile:{id:"C-1"},intervenantProfile:{id:"I-1"},companyProfile:{id:"B-1",status:"active"}};
  assert.equal(resolveOperationalCaseScope({...input,intervenantId:"I-2"},records).error,"MISSION_INTERVENANT_SCOPE_MISMATCH");
  assert.equal(resolveOperationalCaseScope(input,records).error,"MISSION_COMPANY_SCOPE_UNVERIFIABLE");
});
test("requires validated active client, intervenant and company profiles",()=>{
  const client=validateOperationalCaseInput({...valid,client_id:"C-1"}).normalized;
  assert.equal(resolveOperationalCaseScope(client,{}).error,"CLIENT_PROFILE_NOT_FOUND");
  const worker=validateOperationalCaseInput({...valid,intervenant_id:"I-1"}).normalized;
  assert.equal(resolveOperationalCaseScope(worker,{}).error,"INTERVENANT_PROFILE_NOT_FOUND");
  const business=validateOperationalCaseInput({...valid,company_id:"B-1"}).normalized;
  assert.equal(resolveOperationalCaseScope(business,{companyProfile:{id:"B-1",status:"inactive"}}).error,"COMPANY_PROFILE_NOT_ACTIVE");
});
test("rejects ambiguous client/company scope without mission",()=>{
  const input=validateOperationalCaseInput({...valid,client_id:"C-1",company_id:"B-1"}).normalized;
  assert.equal(resolveOperationalCaseScope(input,{}).error,"CASE_SCOPE_CONFLICT");
});
test("mission company scope must match its persisted relationship",()=>{
  const input=validateOperationalCaseInput({...valid,mission_id:"M-1",company_id:"B-1"}).normalized;
  const mission={id:"M-1",client_id:"C-1",intervenant_id:null,company_id:"B-2"};
  assert.equal(resolveOperationalCaseScope(input,{mission,clientProfile:{id:"C-1"},companyProfile:{id:"B-1",status:"active"}}).error,"MISSION_COMPANY_SCOPE_MISMATCH");
  const withoutCompanyColumn={id:"M-1",client_id:"C-1",intervenant_id:null};
  assert.equal(resolveOperationalCaseScope(input,{mission:withoutCompanyColumn,clientProfile:{id:"C-1"},companyProfile:{id:"B-1",status:"active"}}).error,"MISSION_COMPANY_SCOPE_UNVERIFIABLE");
});


test("queued, failed, or unclassified case actions remain pending",()=>{
  assert.equal(operationalCaseActionsPending([]),false);
  assert.equal(operationalCaseActionsPending([{status:"PENDING"}]),true);
  assert.equal(operationalCaseActionsPending([{status:"WAITING_PROVIDER"}]),true);
  assert.equal(operationalCaseActionsPending([{status:"FAILED"}]),true);
  assert.equal(operationalCaseActionsPending([{}]),true);
  assert.equal(operationalCaseActionsPending(null),true);
});
test("only explicit execution evidence allows a case to resolve",()=>{
  assert.equal(operationalCaseActionsPending([{status:"EXECUTED"}]),false);
  assert.equal(operationalCaseActionsPending([{status:"DONE"}]),false);
  assert.equal(operationalCaseActionsPending([{status:"COMPLETED"}]),false);
  assert.equal(operationalCaseActionsPending([{status:"EXECUTED"},{status:"PENDING"}]),true);
});


import { operationalCaseApprovalSnapshot, claimOperationalCaseApproval, finalizeOperationalCaseApproval, claimOperationalCaseNotificationExecution } from "../src/operational-case-approval.js";

function approvalFixture(overrides={}) {
  return {id:"CASE-123",case_type:"retard_leger",source:"API",phase:"TEST",priority:10,status:"OPEN",requires_manager:1,
    client_id:"CLIENT-1",company_id:null,intervenant_id:"WORKER-1",mission_id:"MISSION-1",impact_level:"LOW",
    description:"A bounded operational review",context_json:'{"reason":"late"}',
    proposed_solution_json:'{"action":"ANALYZE_AND_PROPOSE","solution":{"automatic":false}}',updated_at:"2026-11-30T00:00:00Z",...overrides};
}
function approvalFieldsMatch(record,values) {
  const fields=["case_type","source","phase","priority","client_id","company_id","intervenant_id","mission_id","impact_level","description","context_json","proposed_solution_json"];
  return fields.every((field,i)=>(record[field]??null)===values[i]);
}
class ApprovalMockD1 {
  constructor(record){this.caseRecord={...record};this.approvals=new Map();}
  prepare(sql){return {sql,bind:(...args)=>({sql,args,run:async()=>this.runOne(sql,args)})};}
  async batch(statements){const results=[];for(const {sql,args} of statements){
    if(sql.includes("INSERT OR IGNORE INTO case_actions")){const [id,payload,metadata,caseId,...fields]=args;const c=this.caseRecord;const valid=c&&c.id===caseId&&c.status==="OPEN"&&Number(c.requires_manager)===1&&approvalFieldsMatch(c,fields);if(valid&&!this.approvals.has(id)){this.approvals.set(id,{id,case_id:caseId,status:"APPROVED",payload_json:payload,result_json:metadata});results.push({meta:{changes:1}});}else results.push({meta:{changes:0}});}
    else if(sql.includes("UPDATE operational_cases SET status='EXECUTING'")&&sql.includes("status='OPEN'")){const [id,...rest]=args;const fields=rest.slice(0,12),approvalId=rest[12],payload=rest[13],c=this.caseRecord,a=this.approvals.get(approvalId);const valid=c&&c.id===id&&c.status==="OPEN"&&Number(c.requires_manager)===1&&approvalFieldsMatch(c,fields)&&a?.status==="APPROVED"&&a.payload_json===payload;if(valid){c.status="EXECUTING";c.requires_manager=0;results.push({meta:{changes:1}});}else results.push({meta:{changes:0}});}
    else if(sql.includes("UPDATE case_actions SET status='EXECUTING'")&&sql.includes("status='APPROVED'")){const [metadata,id,caseId,payload,caseId2]=args,a=this.approvals.get(id);const valid=a&&a.case_id===caseId&&caseId===caseId2&&a.status==="APPROVED"&&a.payload_json===payload&&this.caseRecord?.status==="EXECUTING";if(valid){a.status="EXECUTING";a.result_json=metadata;results.push({meta:{changes:1}});}else results.push({meta:{changes:0}});}
    else if(sql.includes("UPDATE operational_cases SET status='EXECUTING'")&&sql.includes("status='WAITING_PROVIDER'")){const [caseId,approvalId,caseId2,payload]=args,a=this.approvals.get(approvalId);const valid=this.caseRecord?.id===caseId&&caseId===caseId2&&this.caseRecord.status==="WAITING_PROVIDER"&&Number(this.caseRecord.requires_manager)===0&&a?.case_id===caseId&&a.status==="WAITING_PROVIDER"&&a.payload_json===payload;if(valid){this.caseRecord.status="EXECUTING";results.push({meta:{changes:1}});}else results.push({meta:{changes:0}});}
    else if(sql.includes("UPDATE case_actions SET status='EXECUTING'")&&sql.includes("status='WAITING_PROVIDER'")){const [id,caseId,payload,caseId2]=args,a=this.approvals.get(id);const valid=a?.case_id===caseId&&caseId===caseId2&&a.status==="WAITING_PROVIDER"&&a.payload_json===payload&&this.caseRecord?.status==="EXECUTING";if(valid){a.status="EXECUTING";results.push({meta:{changes:1}});}else results.push({meta:{changes:0}});}
    else if(sql.includes("UPDATE operational_cases SET status='EXECUTING'")&&sql.includes("status='WAITING_PROVIDER'")){const [caseId,...rest]=args,fields=rest.slice(0,12),approvalId=rest[12],caseId2=rest[13],payload=rest[14],a=this.approvals.get(approvalId);const valid=this.caseRecord?.id===caseId&&caseId===caseId2&&this.caseRecord.status==="WAITING_PROVIDER"&&Number(this.caseRecord.requires_manager)===0&&approvalFieldsMatch(this.caseRecord,fields)&&a?.case_id===caseId&&a.status==="WAITING_PROVIDER"&&a.payload_json===payload;if(valid){this.caseRecord.status="EXECUTING";results.push({meta:{changes:1}});}else results.push({meta:{changes:0}});}
    else if(sql.includes("UPDATE case_actions SET status='EXECUTING'")&&sql.includes("status='WAITING_PROVIDER'")){const [id,caseId,payload,caseId2]=args,a=this.approvals.get(id);const valid=a?.case_id===caseId&&caseId===caseId2&&a.status==="WAITING_PROVIDER"&&a.payload_json===payload&&this.caseRecord?.status==="EXECUTING";if(valid){a.status="EXECUTING";results.push({meta:{changes:1}});}else results.push({meta:{changes:0}});}
    else throw new Error("Unexpected batch SQL: "+sql);
  }return results;}
  async runOne(sql,args){if(sql.includes("UPDATE case_actions SET status=?,result_json=?")){const [status,resultJson,completedAtStatus,id,caseId,payload]=args,a=this.approvals.get(id);if(a&&a.case_id===caseId&&a.status==="EXECUTING"&&a.payload_json===payload){a.status=status;a.result_json=resultJson;return {meta:{changes:1}};}}return {meta:{changes:0}};}
}
test("case approval snapshot is stable and excludes volatile status",async()=>{const a=await operationalCaseApprovalSnapshot(approvalFixture()),b=await operationalCaseApprovalSnapshot(approvalFixture({status:"EXECUTING",requires_manager:0,updated_at:"later"}));assert.equal(a.hash,b.hash);assert.equal(a.snapshot,b.snapshot);assert.match(a.hash,/^[a-f0-9]{64}$/);});
test("approval snapshot binds mission, action and context",async()=>{const base=await operationalCaseApprovalSnapshot(approvalFixture());assert.notEqual(base.hash,(await operationalCaseApprovalSnapshot(approvalFixture({mission_id:"MISSION-2"}))).hash);assert.notEqual(base.hash,(await operationalCaseApprovalSnapshot(approvalFixture({proposed_solution_json:'{"action":"REFUND"}'}))).hash);assert.notEqual(base.hash,(await operationalCaseApprovalSnapshot(approvalFixture({context_json:'{"reason":"other"}'}))).hash);});
test("approval claim is single-winner under concurrent retries",async()=>{const record=approvalFixture(),db=new ApprovalMockD1(record),[a,b]=await Promise.all([claimOperationalCaseApproval(db,record,"MANAGER-1","2026-11-30T00:00:00Z"),claimOperationalCaseApproval(db,record,"MANAGER-2","2026-11-30T00:00:01Z")]);assert.equal([a,b].filter(x=>x.claimed).length,1);assert.equal(db.caseRecord.status,"EXECUTING");assert.equal(db.approvals.size,1);assert.equal([...db.approvals.values()][0].status,"EXECUTING");});
test("approval claim fails closed when stored case differs",async()=>{const record=approvalFixture(),db=new ApprovalMockD1(approvalFixture({context_json:'{"reason":"tampered"}'})),claim=await claimOperationalCaseApproval(db,record,"MANAGER-1");assert.equal(claim.claimed,false);assert.equal(db.caseRecord.status,"OPEN");assert.equal(db.approvals.size,0);});
test("approval claim requires manager-review state",async()=>{const record=approvalFixture({requires_manager:0}),db=new ApprovalMockD1(record),claim=await claimOperationalCaseApproval(db,record,"MANAGER-1");assert.equal(claim.claimed,false);assert.equal(db.caseRecord.status,"OPEN");});
test("approval finalization is bound to claimed snapshot",async()=>{const record=approvalFixture(),db=new ApprovalMockD1(record),claim=await claimOperationalCaseApproval(db,record,"MANAGER-1"),result=await finalizeOperationalCaseApproval(db,claim,record.id,{ok:true,pending:true});assert.deepEqual(result,{finalized:true,status:"WAITING_PROVIDER"});assert.equal(db.approvals.get(claim.approvalId).status,"WAITING_PROVIDER");});

test("post-approval notification execution claim is single-winner",async()=>{const record=approvalFixture({status:"WAITING_PROVIDER",requires_manager:0}),db=new ApprovalMockD1(record),approvalId="case-approval:"+record.id,payload=JSON.stringify({approval_protocol_version:1,snapshot_sha256:"b".repeat(64)});db.approvals.set(approvalId,{id:approvalId,case_id:record.id,status:"WAITING_PROVIDER",payload_json:payload,result_json:"{}"});const [a,b]=await Promise.all([claimOperationalCaseNotificationExecution(db,record.id,approvalId,payload),claimOperationalCaseNotificationExecution(db,record.id,approvalId,payload)]);assert.equal([a,b].filter(x=>x.claimed).length,1);assert.equal(db.caseRecord.status,"EXECUTING");assert.equal(db.approvals.get(approvalId).status,"EXECUTING");});
