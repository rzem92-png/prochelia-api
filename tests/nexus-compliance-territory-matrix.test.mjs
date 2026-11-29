import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../src/nexus-compliance-territory-matrix.js";
const api=globalThis.ProcheliaNexusTerritoryActivityMatrix;
const matrix=JSON.parse(await readFile(new URL("../docs/compliance/territory-activity-matrix-2026-11-28.json",import.meta.url),"utf8"));
const register=JSON.parse(await readFile(new URL("../docs/compliance/official-source-register-2026-11-28.json",import.meta.url),"utf8"));
const now="2026-11-29";
const expected=["FR","EU","DZ","BE","CH","LU","CA","MA","TN","ES","IT","DE","GB","US","AE","OTHER"];
const categories=matrix.requiredCategories;
const activities=matrix.activityModels;

test("territory/activity matrix validates as metadata only and keeps every market closed",()=>{
 const result=api.evaluate(matrix,register,now);
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.status,"MATRIX_METADATA_VALID");
 assert.equal(result.marketActivationAllowed,false);
 assert.equal(result.legalReviewRequired,true);
 assert.equal(result.controlImplementationVerified,false);
 assert.equal(result.territoryCount,16);
 assert.equal(result.notResearchedTerritories.length,13);
 assert.equal(result.categoryCount,20);
 assert.equal(result.activityModelCount,5);
});

test("matrix covers all required territories, categories and business models",()=>{
 assert.deepEqual(matrix.territories.map(t=>t.code),expected);
 for(const territory of matrix.territories){
  assert.deepEqual(Object.keys(territory.categories).sort(),categories.slice().sort());
  assert.deepEqual(Object.keys(territory.activityAssessments).sort(),activities.slice().sort());
  assert.equal(territory.marketActivationAllowed,false);
  assert.ok(territory.reviewDueAt);
  for(const category of categories)assert.equal(territory.categories[category].controlImplementationStatus,"UNVERIFIED");
  for(const activity of activities){assert.equal(territory.activityAssessments[activity].status,"UNVERIFIED");assert.equal(territory.activityAssessments[activity].marketActivationAllowed,false);}
 }
});

test("France, EU and Algeria reference only source-register entries and remain pending legal review",()=>{
 const sourceIds=new Set(register.sources.map(s=>s.sourceId));
 for(const code of ["FR","EU","DZ"]){
  const t=matrix.territories.find(x=>x.code===code);
  assert.equal(t.coverageStatus,"PARTIAL_SOURCE_REGISTER");
  assert.ok(t.sourceIds.length>0);
  assert.ok(t.sourceIds.every(id=>sourceIds.has(id)));
  assert.ok(["PENDING_COUNSEL","PENDING_LOCAL_COUNSEL"].includes(t.legalReviewStatus));
 }
 assert.equal(matrix.territories.find(x=>x.code==="FR").categories.pricing_fees.status,"SOURCE_REGISTERED");
 assert.equal(matrix.territories.find(x=>x.code==="EU").categories.DSA.status,"SOURCE_REGISTERED");
 assert.equal(matrix.territories.find(x=>x.code==="DZ").categories.local_licensing.status,"SOURCE_REGISTERED");
});

test("future markets are explicitly NOT_RESEARCHED with no source or control claim",()=>{
 for(const code of matrix.territoriesNotResearched){
  const t=matrix.territories.find(x=>x.code===code);
  assert.equal(t.coverageStatus,"NOT_RESEARCHED");
  assert.equal(t.legalReviewStatus,"NOT_RESEARCHED");
  assert.deepEqual(t.sourceIds,[]);
  for(const category of categories)assert.equal(t.categories[category].status,"NOT_RESEARCHED");
 }
});

test("matrix fails closed if a territory is activated or claims compliance",()=>{
 const opened=structuredClone(matrix);
 opened.territories[0].marketActivationAllowed=true;
 assert.equal(api.evaluate(opened,register,now).ok,false);
 const claimed=structuredClone(matrix);
 claimed.territories[0].categories.pricing_fees.status="COMPLIANT";
 assert.equal(api.evaluate(claimed,register,now).ok,false);
});

test("matrix fails closed when review date expires or a source reference is invented",()=>{
 const stale=structuredClone(matrix);
 stale.reviewDueAt="2026-11-27";
 assert.equal(api.evaluate(stale,register,now).ok,false);
 const invalid=structuredClone(matrix);
 invalid.territories[0].categories.pricing_fees.sourceIds=["FAKE_SOURCE"];
 invalid.territories[0].sourceIds.push("FAKE_SOURCE");
 assert.equal(api.evaluate(invalid,register,now).ok,false);
});

test("matrix validator rejects a missing unresearched-territory index instead of throwing",()=>{
 const malformed=structuredClone(matrix);
 delete malformed.territoriesNotResearched;
 assert.equal(api.evaluate(malformed,register,now).ok,false);
});

test("ISO date parser accepts real dates and rejects malformed dates",()=>{
 assert.equal(api.date("2026-11-28"),true);
 assert.equal(api.date("2026-02-30"),false);
 assert.equal(api.date("not-a-date"),false);
});

test("territory-level review expiry is enforced",()=>{
 const expired=structuredClone(matrix);
 expired.territories[0].reviewDueAt="2026-11-27";
 assert.equal(api.evaluate(expired,register,now).ok,false);
});

test("matrix rejects orphan territory-level source references",()=>{
 const orphan=structuredClone(matrix);
 orphan.territories[0].sourceIds.push(register.sources[0].sourceId);
 assert.equal(api.evaluate(orphan,register,now).ok,false);
});

test("malformed source register fails closed without throwing",()=>{
 for(const badRegister of [{...register,sources:{}},{...register,sources:[null]},{...register,sources:[{sourceId:"X"},{sourceId:"X"}]}]){
  assert.doesNotThrow(()=>api.evaluate(matrix,badRegister,now));
  assert.equal(api.evaluate(matrix,badRegister,now).ok,false);
 }
});

test("FR/EU/DZ current-law source coverage is expanded but launch stays blocked",()=>{const required={FR:["FR_L22121_WITHDRAWAL_FUNCTIONALITY","FR_DAC7_FOREIGN_PLATFORM_REGISTRATION","EU_PLATFORM_WORK_2024_2831","EU_PLATFORM_WORK_NATIONAL_TRANSPOSITION_REGISTER","EU_AI_ACT_2024_1689","EU_AI_ACT_ARTICLE_50_TRANSPARENCY_2026","FR_PLATFORM_WORK_RESOLUTION_3187_2026"],EU:["EU_CONSUMER_RIGHTS_2011_83","EU_ADR_2013_11","EU_PSD2_2015_2366","EU_PLATFORM_WORK_2024_2831","EU_PLATFORM_WORK_NATIONAL_TRANSPOSITION_REGISTER","EU_AI_ACT_2024_1689","EU_AI_ACT_ARTICLE_50_TRANSPARENCY_2026"],DZ:["DZ_PRIVACY_AMENDMENT_25_11","DZ_PSP_REGULATION_25_02","DZ_PSP_INSTRUCTION_03_25","DZ_PSP_INSTRUCTION_06_2025"]};for(const [code,ids] of Object.entries(required)){const t=matrix.territories.find(x=>x.code===code);assert.ok(ids.every(id=>t.sourceIds.includes(id)),code);assert.equal(t.marketActivationAllowed,false);assert.equal(t.controlImplementationStatus,"UNVERIFIED");}assert.equal(matrix.sourceRegisterVersion,register.registerVersion);for(const code of ["FR","EU"])assert.equal(matrix.territories.find(t=>t.code===code).categories.labor_platform_work.reviewDueAt,"2026-12-01");});

test("France platform-work evidence, social precompte and AI Act dates are linked while activation remains blocked",()=>{const fr=matrix.territories.find(t=>t.code==="FR"),eu=matrix.territories.find(t=>t.code==="EU");for(const id of ["FR_PLATFORM_WORK_MISSION_REPORT_2026","FR_PLATFORM_WORK_PROPOSITION_3081_2026","FR_PLATFORM_WORK_PRECOMPTE_SOCIAL_2027","FR_PLATFORM_WORK_TRANSPOSE_STATUS_2026_10_21","FR_PLATFORM_WORK_RESOLUTION_3187_2026","EU_AI_OMNIBUS_2026_1744"])assert.ok(fr.sourceIds.includes(id),id);assert.ok(eu.sourceIds.includes("EU_AI_OMNIBUS_2026_1744"));for(const id of ["FR_PLATFORM_WORK_MISSION_REPORT_2026","FR_PLATFORM_WORK_PROPOSITION_3081_2026","FR_PLATFORM_WORK_PRECOMPTE_SOCIAL_2027","FR_PLATFORM_WORK_TRANSPOSE_STATUS_2026_10_21","FR_PLATFORM_WORK_RESOLUTION_3187_2026"])assert.ok(fr.categories.labor_platform_work.sourceIds.includes(id));assert.ok(fr.categories.AI_governance.sourceIds.includes("EU_AI_OMNIBUS_2026_1744"));assert.ok(eu.categories.AI_governance.sourceIds.includes("EU_AI_OMNIBUS_2026_1744"));assert.ok(fr.categories.AI_governance.sourceIds.includes("EU_AI_ACT_ARTICLE_50_TRANSPARENCY_2026"));assert.ok(eu.categories.AI_governance.sourceIds.includes("EU_AI_ACT_ARTICLE_50_TRANSPARENCY_2026"));assert.equal(fr.categories.AI_governance.reviewDueAt,"2026-12-01");assert.equal(eu.categories.AI_governance.reviewDueAt,"2026-12-01");assert.equal(fr.categories.labor_platform_work.checkedAt,"2026-11-29");assert.equal(fr.categories.labor_platform_work.reviewDueAt,"2026-12-01");assert.equal(fr.marketActivationAllowed,false);assert.equal(fr.controlImplementationStatus,"UNVERIFIED");assert.equal(eu.categories.labor_platform_work.checkedAt,"2026-11-29");assert.equal(eu.marketActivationAllowed,false);});


test("Article 50 transparency source and Algeria amendment are linked with no compliance claim",()=>{const fr=matrix.territories.find(t=>t.code==="FR"),eu=matrix.territories.find(t=>t.code==="EU"),dz=matrix.territories.find(t=>t.code==="DZ");const aiId="EU_AI_ACT_ARTICLE_50_TRANSPARENCY_2026";assert.ok(fr.sourceIds.includes(aiId));assert.ok(eu.sourceIds.includes(aiId));for(const t of [fr,eu]){const c=t.categories.AI_governance;assert.ok(c.sourceIds.includes(aiId));assert.equal(c.status,"SOURCE_REGISTERED");assert.equal(c.legalReviewStatus,"PENDING_COUNSEL");assert.equal(c.controlImplementationStatus,"UNVERIFIED");assert.equal(t.marketActivationAllowed,false);}assert.equal(dz.categories.AI_governance.status,"SOURCE_REGISTERED");assert.deepEqual(dz.categories.AI_governance.sourceIds,["DZ_PRIVACY_AMENDMENT_25_11"]);assert.equal(dz.categories.AI_governance.legalReviewStatus,"PENDING_LOCAL_COUNSEL");assert.equal(dz.categories.AI_governance.controlImplementationStatus,"UNVERIFIED");for(const k of ["privacy","retention_rights","processor_contracts_transfers","DPIA","security"])assert.ok(dz.categories[k].controlIds.length>0,k);assert.equal(dz.marketActivationAllowed,false);});
