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
