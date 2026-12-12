from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
config_text = (ROOT / "wrangler.production-backup.jsonc").read_text()
workflow = (ROOT / ".github/workflows/backup-production-d1-to-r2.yml").read_text()

# Preserve the immutable target identity even while execution is disabled.
config = json.loads("\n".join(
    line for line in config_text.splitlines()
    if not line.lstrip().startswith("//")
))
databases = config.get("d1_databases")
assert isinstance(databases, list) and len(databases) == 1, "Exactly one production D1 target must remain pinned"
database = databases[0]
assert database.get("binding") == "DB", "Production backup binding must remain DB"
assert database.get("database_name") == "prochelia-db", "Unexpected production D1 name"
assert database.get("database_id") == "04f52830-ef5a-4f17-a640-42bbc2381bba", "Unexpected production D1 UUID"

# The old export workflow is deliberately inert until a consistent snapshot
# provider and independently accepted recovery chain are available.
assert "HARD STOP" in workflow
assert "exit 1" in workflow
assert "No Cloudflare, D1 or R2 credentials are loaded" in workflow
assert "consistent point-in-time snapshot" in workflow
for forbidden in [
    "secrets.",
    "wrangler@4 d1 export",
    "aws s3 cp",
    "BACKUP_ENCRYPTION_KEY",
    "R2_PROD_ACCESS_KEY_ID",
]:
    assert forbidden not in workflow, f"Disabled production backup still contains executable capability: {forbidden}"
assert "schedule:" not in workflow, "Production backup must not have a scheduled trigger"

print("PASS: production D1 identity remains pinned and backup execution is hard-stopped without credentials or remote operations.")
