const REQUIRED=["table:system_config_checks","index:idx_system_config_checks_code","table:idempotency_records","table:background_jobs","index:idx_background_jobs_ready","table:security_rate_limits","table:integration_registry"];
export async function finalHardeningSchemaReady(db){
 if(!db)return false;
 try{
  const r=await db.prepare("SELECT type,name FROM sqlite_master WHERE (type='table' AND name IN ('system_config_checks','idempotency_records','background_jobs','security_rate_limits','integration_registry')) OR (type='index' AND name IN ('idx_system_config_checks_code','idx_background_jobs_ready'))").all();
  const found=new Set((r?.results||[]).map(x=>x.type+":"+x.name));
  return REQUIRED.every(x=>found.has(x));
 }catch{return false}
}