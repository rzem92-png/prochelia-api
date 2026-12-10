const REQUIRED=["table:brand_identity","table:brand_assets","table:brand_clearance_log","table:interface_profiles","table:support_cases","table:support_case_events","table:copilot_resolution_rules","index:idx_support_cases_status","index:idx_support_case_events_case","index:idx_brand_assets_type","index:idx_clearance_term"];
const ROLES=["CLIENT","SOCIETE","INTERVENANT","GERANTE"];
const SCENARIOS=["DELAY_LIGHT","NOTIFICATION_FAILED","DOCUMENT_REMINDER","SIMPLE_REFUND_CHECK","DUPLICATE_PAYMENT","IDENTITY_SECURITY","DATA_INCIDENT","LEGAL_DISPUTE","INTERVENANT_ABSENT","CLIENT_COMPLAINT"];
export async function masterComplementSchemaReady(db){
 if(!db)return false;
 try{
  const found=await db.prepare("SELECT type,name FROM sqlite_master WHERE (type='table' AND name IN ('brand_identity','brand_assets','brand_clearance_log','interface_profiles','support_cases','support_case_events','copilot_resolution_rules')) OR (type='index' AND name IN ('idx_support_cases_status','idx_support_case_events_case','idx_brand_assets_type','idx_clearance_term'))").all();
  const present=new Set((found?.results||[]).map(x=>x.type+":"+x.name));
  if(REQUIRED.some(x=>!present.has(x)))return false;
  const brand=await db.prepare("SELECT 1 AS ok FROM brand_identity WHERE brand_key='PROCHELIA' LIMIT 1").first();if(!brand?.ok)return false;
  const roles=await db.prepare("SELECT role FROM interface_profiles WHERE role IN ('CLIENT','SOCIETE','INTERVENANT','GERANTE')").all();
  const roleSet=new Set((roles?.results||[]).map(x=>x.role));if(ROLES.some(x=>!roleSet.has(x)))return false;
  const scenarios=await db.prepare("SELECT scenario_key FROM copilot_resolution_rules WHERE scenario_key IN ('DELAY_LIGHT','NOTIFICATION_FAILED','DOCUMENT_REMINDER','SIMPLE_REFUND_CHECK','DUPLICATE_PAYMENT','IDENTITY_SECURITY','DATA_INCIDENT','LEGAL_DISPUTE','INTERVENANT_ABSENT','CLIENT_COMPLAINT')").all();
  const scenarioSet=new Set((scenarios?.results||[]).map(x=>x.scenario_key));return SCENARIOS.every(x=>scenarioSet.has(x));
 }catch{return false}
}