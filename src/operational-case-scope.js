const CASE_TYPES = new Set([
  "retard_leger","notification_non_envoyee","document_expire_non_critique",
  "facture_non_envoyee","rappel_commercial","rappel_document","absence_confirmation",
  "petit_ecart_tarifaire","reclamation_information","incident_technique_recoverable",
  "fraude","identite","securite_domicile","paiement_conteste","remboursement_important",
  "litige_juridique","suspension_intervenant","incident_majeur","violation_donnees",
  "decision_contractuelle","conflit_reglementaire","retard_intervenant","absence_intervenant",
  "aucun_profil_disponible","panne_application","incident_technique","reclamation_client","litige"
]);
const IMPACTS = new Set(["LOW","MEDIUM","HIGH","CRITICAL"]);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const CONTEXT_KEYS = new Set([
  "reason","notes","reference","source_reference","incident_date","complaint_id",
  "category","desired_outcome","desired_outcome_details","replacement_criteria"
]);
const OUTCOMES = new Set(["clarification","correction","reschedule","review","refund_request","other"]);
const HIGH_CASES = new Set([
  "fraude","identite","securite_domicile","paiement_conteste","remboursement_important",
  "litige_juridique","suspension_intervenant","incident_majeur","violation_donnees",
  "decision_contractuelle","conflit_reglementaire"
]);

function plainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function cleanText(value, max) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) return null;
  return text;
}
function idValue(value) {
  if (value == null || value === "") return null;
  return typeof value === "string" && ID_PATTERN.test(value) ? value : undefined;
}

export function validateOperationalCaseInput(input) {
  if (!plainObject(input)) return {ok:false,status:400,error:"JSON_OBJECT_REQUIRED"};
  const allowed = new Set(["case_type","impact_level","client_id","company_id","intervenant_id","mission_id","description","context"]);
  if (Object.keys(input).some(key => !allowed.has(key))) return {ok:false,status:400,error:"CASE_FIELD_NOT_ALLOWED"};
  const caseType = cleanText(input.case_type,64);
  if (!caseType || !CASE_TYPES.has(caseType)) return {ok:false,status:400,error:"CASE_TYPE_NOT_ALLOWED"};
  const impact = String(input.impact_level ?? "LOW").toUpperCase();
  if (!IMPACTS.has(impact)) return {ok:false,status:400,error:"IMPACT_LEVEL_INVALID"};
  const clientId = idValue(input.client_id);
  const companyId = idValue(input.company_id);
  const intervenantId = idValue(input.intervenant_id);
  const missionId = idValue(input.mission_id);
  if ([clientId,companyId,intervenantId,missionId].some(value => value === undefined)) return {ok:false,status:400,error:"CASE_SCOPE_ID_INVALID"};
  const description = input.description == null ? null : cleanText(input.description,3000);
  if (input.description != null && description === null) return {ok:false,status:400,error:"CASE_DESCRIPTION_INVALID"};
  if (description && description.length < 5) return {ok:false,status:400,error:"CASE_DESCRIPTION_TOO_SHORT"};
  const context = input.context == null ? {} : input.context;
  if (!plainObject(context)) return {ok:false,status:400,error:"CASE_CONTEXT_INVALID"};
  if (Object.keys(context).some(key => !CONTEXT_KEYS.has(key))) return {ok:false,status:400,error:"CASE_CONTEXT_FIELD_NOT_ALLOWED"};
  const normalizedContext = {};
  for (const [key,value] of Object.entries(context)) {
    if (value == null) { normalizedContext[key] = null; continue; }
    if (typeof value === "string") {
      const max = key === "desired_outcome_details" || key === "notes" || key === "reason" || key === "replacement_criteria" ? 500 : 128;
      const text = cleanText(value,max);
      if (text === null) return {ok:false,status:400,error:"CASE_CONTEXT_VALUE_INVALID"};
      if (key === "desired_outcome" && text && !OUTCOMES.has(text)) return {ok:false,status:400,error:"CASE_CONTEXT_OUTCOME_INVALID"};
      if (key === "incident_date" && text && (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(new Date(text+"T00:00:00.000Z").getTime()) || new Date(text+"T00:00:00.000Z").toISOString().slice(0,10)!==text)) return {ok:false,status:400,error:"CASE_CONTEXT_DATE_INVALID"};
      if (["complaint_id","reference","source_reference"].includes(key) && text && !ID_PATTERN.test(text)) return {ok:false,status:400,error:"CASE_CONTEXT_REFERENCE_INVALID"};
      normalizedContext[key] = text;
    } else if (typeof value === "number" && Number.isFinite(value)) normalizedContext[key] = value;
    else if (typeof value === "boolean") normalizedContext[key] = value;
    else return {ok:false,status:400,error:"CASE_CONTEXT_VALUE_INVALID"};
  }
  if (JSON.stringify(normalizedContext).length > 4000) return {ok:false,status:413,error:"CASE_CONTEXT_TOO_LARGE"};
  const safeImpact = HIGH_CASES.has(caseType) && ["LOW","MEDIUM"].includes(impact) ? "HIGH" : impact;
  return {ok:true,normalized:{caseType,impact:safeImpact,clientId,companyId,intervenantId,missionId,description,context:normalizedContext}};
}

export function resolveOperationalCaseScope(input, records = {}) {
  if (!input || typeof input !== "object") return {ok:false,status:400,error:"CASE_SCOPE_INPUT_INVALID"};
  let clientId = input.clientId || null;
  let companyId = input.companyId || null;
  let intervenantId = input.intervenantId || null;
  if (input.missionId) {
    const mission = records.mission;
    if (!mission || mission.id !== input.missionId) return {ok:false,status:404,error:"MISSION_NOT_FOUND"};
    if (input.clientId && input.clientId !== mission.client_id) return {ok:false,status:409,error:"MISSION_CLIENT_SCOPE_MISMATCH"};
    if (input.intervenantId && input.intervenantId !== (mission.intervenant_id || null)) return {ok:false,status:409,error:"MISSION_INTERVENANT_SCOPE_MISMATCH"};
    if (input.companyId && !Object.prototype.hasOwnProperty.call(mission,"company_id")) return {ok:false,status:409,error:"MISSION_COMPANY_SCOPE_UNVERIFIABLE"};
    if (input.companyId && input.companyId !== (mission.company_id || null)) return {ok:false,status:409,error:"MISSION_COMPANY_SCOPE_MISMATCH"};
    clientId = mission.client_id || null;
    intervenantId = mission.intervenant_id || null;
    companyId = mission.company_id || null;
    if (!clientId) return {ok:false,status:409,error:"MISSION_CLIENT_SCOPE_MISSING"};
  } else if (clientId && companyId) {
    return {ok:false,status:400,error:"CASE_SCOPE_CONFLICT"};
  }
  if (clientId && (!records.clientProfile || records.clientProfile.id !== clientId)) return {ok:false,status:404,error:"CLIENT_PROFILE_NOT_FOUND"};
  if (intervenantId && (!records.intervenantProfile || records.intervenantProfile.id !== intervenantId)) return {ok:false,status:404,error:"INTERVENANT_PROFILE_NOT_FOUND"};
  if (companyId && (!records.companyProfile || records.companyProfile.id !== companyId || records.companyProfile.status !== "active")) return {ok:false,status:403,error:"COMPANY_PROFILE_NOT_ACTIVE"};
  return {ok:true,scope:{client_id:clientId,company_id:companyId,intervenant_id:intervenantId,mission_id:input.missionId||null}};
}

export function operationalCaseActionsPending(results) {
  if (!Array.isArray(results)) return true;
  return results.some(result => !["EXECUTED","DONE","COMPLETED"].includes(String(result?.status || "").toUpperCase()));
}
