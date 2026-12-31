import sqlite3
from pathlib import Path

supra_sql = Path("migrations-preview-canonical/0041_supra_agent_messages.sql").read_text(encoding="utf-8")
experience_sql = Path("migrations-preview-canonical/0042_experience_missions_and_evidence.sql").read_text(encoding="utf-8")
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript(supra_sql)
db.executescript(experience_sql)

db.execute("""INSERT INTO supra_agent_messages
(id, tenant_id, user_id, conversation_id, agent_id, role, content)
VALUES ('a1','t1','u1','c1','NEXUS_SUPRA','user','Valider le parcours')""")
try:
    db.execute("""INSERT INTO supra_agent_messages
    (id, tenant_id, user_id, conversation_id, agent_id, role, content)
    VALUES ('a2','t1','u1','c1','UNKNOWN_AGENT','user','Interdit')""")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("unknown agent identifier was accepted")

db.execute("""INSERT INTO experience_missions
(id, tenant_id, owner_user_id, title, objective, status, success_criteria_json)
VALUES ('m1','t1','u1','Mission','Objectif','draft','["Livrable"]')""")
db.execute("""INSERT INTO experience_evidence
(id, tenant_id, mission_id, submitted_by_user_id, kind, reference)
VALUES ('e1','t1','m1','u1','deliverable','sha256:abc')""")
assert db.execute("SELECT visibility, review_status FROM experience_evidence WHERE id='e1'").fetchone() == ("private", "pending")
try:
    db.execute("""INSERT INTO experience_evidence
    (id, tenant_id, mission_id, submitted_by_user_id, kind, reference)
    VALUES ('e2','t2','m1','u2','deliverable','ref')""")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("cross-tenant evidence reference was accepted")
try:
    db.execute("""INSERT INTO experience_missions
    (id, tenant_id, owner_user_id, title, objective, status, success_criteria_json)
    VALUES ('m2','t1','u1','Bad','Bad','unknown','[]')""")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("invalid mission status was accepted")
print("0036/0037 migration chain, agent allowlist, evidence defaults, tenant FK and status constraints: PASS")
