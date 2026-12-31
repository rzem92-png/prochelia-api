import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREVIEW = ROOT / "migrations-preview-belybuz-trace"
SOURCE = ROOT / "migrations"

files = ["0036_supra_agent_messages.sql", "0037_experience_missions_and_evidence.sql"]
for name in files:
    assert (PREVIEW / name).read_bytes() == (SOURCE / name).read_bytes(), f"Preview copy diverges from reviewed migration: {name}"

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for name in files:
    db.executescript((PREVIEW / name).read_text(encoding="utf-8"))

tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
indexes = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='index'")}
assert {"supra_agent_messages", "experience_missions", "experience_evidence"} <= tables
assert {
    "idx_supra_agent_messages_scope",
    "idx_experience_missions_tenant_status",
    "idx_experience_missions_owner",
    "idx_experience_evidence_scope",
} <= indexes

db.execute("""INSERT INTO supra_agent_messages
(id, tenant_id, user_id, conversation_id, agent_id, role, content)
VALUES ('a1','tenant-a','user-a','conversation-a','NEXUS_SUPRA','user','Contrôler le parcours')""")
try:
    db.execute("""INSERT INTO supra_agent_messages
    (id, tenant_id, user_id, conversation_id, agent_id, role, content)
    VALUES ('a2','tenant-a','user-a','conversation-a','UNKNOWN_AGENT','user','Interdit')""")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Unknown NEXUS agent identifier was accepted")

db.execute("""INSERT INTO experience_missions
(id, tenant_id, owner_user_id, title, objective, status, success_criteria_json)
VALUES ('m1','tenant-a','user-a','Mission TRACE','Déposer une preuve','in_progress','["preuve vérifiée"]')""")
db.execute("""INSERT INTO experience_evidence
(id, tenant_id, mission_id, submitted_by_user_id, kind, reference)
VALUES ('e1','tenant-a','m1','user-a','deliverable','quarantine/trace/tenant-a/m1/e1.pdf')""")
assert db.execute(
    "SELECT visibility, review_status FROM experience_evidence WHERE id='e1'"
).fetchone() == ("private", "pending")

try:
    db.execute("""INSERT INTO experience_evidence
    (id, tenant_id, mission_id, submitted_by_user_id, kind, reference)
    VALUES ('e2','tenant-b','m1','user-b','deliverable','cross-tenant')""")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Cross-tenant evidence reference was accepted")

try:
    db.execute("""INSERT INTO experience_missions
    (id, tenant_id, owner_user_id, title, objective, status, success_criteria_json)
    VALUES ('m2','tenant-a','user-a','Invalid','Invalid','unknown','[]')""")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Invalid mission status was accepted")

assert not db.execute("PRAGMA foreign_key_check").fetchall()
print("PASS: exact 0036/0037 Preview migration copies, agent allowlist, private pending evidence, tenant FK and indexes.")
