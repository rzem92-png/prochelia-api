import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const foundation = readFileSync(new URL("../migrations-preview-canonical/0023_tenant_workspace_foundation.sql", import.meta.url), "utf8");
const continuity = readFileSync(new URL("../migrations-preview-canonical/0033_tenant_owner_continuity_guard.sql", import.meta.url), "utf8");

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON;");
  db.exec("CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE sessions(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL);");
  db.exec("INSERT INTO users VALUES ('u1'),('u2'),('u3');");
  db.exec(foundation);
  db.exec(continuity);
  db.exec(`
    INSERT INTO tenants(id,kind,display_name,created_by_user_id)
      VALUES ('t1','ORGANIZATION','Tenant One','u1');
    INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at)
      VALUES ('m1','t1','u1','OWNER','ACTIVE',CURRENT_TIMESTAMP);
  `);
  return db;
}

test("active tenant cannot lose its last active OWNER by demotion, suspension or deletion", () => {
  const db = makeDb();
  try {
    assert.throws(() => db.exec("UPDATE tenant_memberships SET role='ADMIN' WHERE id='m1'"), /ACTIVE_TENANT_REQUIRES_ACTIVE_OWNER/);
    assert.throws(() => db.exec("UPDATE tenant_memberships SET status='SUSPENDED' WHERE id='m1'"), /ACTIVE_TENANT_REQUIRES_ACTIVE_OWNER/);
    assert.throws(() => db.exec("DELETE FROM tenant_memberships WHERE id='m1'"), /ACTIVE_TENANT_REQUIRES_ACTIVE_OWNER/);
    assert.equal(db.prepare("SELECT role,status FROM tenant_memberships WHERE id='m1'").get().role, "OWNER");
  } finally { db.close(); }
});

test("ownership transfer is allowed after a second active OWNER is established", () => {
  const db = makeDb();
  try {
    db.exec("INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES ('m2','t1','u2','OWNER','ACTIVE',CURRENT_TIMESTAMP)");
    db.exec("UPDATE tenant_memberships SET role='ADMIN' WHERE id='m1'");
    assert.equal(db.prepare("SELECT role FROM tenant_memberships WHERE id='m1'").get().role, "ADMIN");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM tenant_memberships WHERE tenant_id='t1' AND role='OWNER' AND status='ACTIVE'").get().n, 1);
    assert.throws(() => db.exec("DELETE FROM tenant_memberships WHERE id='m2'"), /ACTIVE_TENANT_REQUIRES_ACTIVE_OWNER/);
  } finally { db.close(); }
});

test("a suspended tenant cannot be reactivated without an active OWNER", () => {
  const db = makeDb();
  try {
    db.exec("UPDATE tenants SET status='SUSPENDED' WHERE id='t1'");
    db.exec("DELETE FROM tenant_memberships WHERE id='m1'");
    assert.throws(() => db.exec("UPDATE tenants SET status='ACTIVE' WHERE id='t1'"), /TENANT_REACTIVATION_REQUIRES_ACTIVE_OWNER/);
    assert.equal(db.prepare("SELECT status FROM tenants WHERE id='t1'").get().status, "SUSPENDED");
  } finally { db.close(); }
});

test("an active tenant may be suspended before its final OWNER is removed", () => {
  const db = makeDb();
  try {
    db.exec("UPDATE tenants SET status='SUSPENDED' WHERE id='t1'");
    db.exec("DELETE FROM tenant_memberships WHERE id='m1'");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM tenant_memberships WHERE tenant_id='t1' AND role='OWNER' AND status='ACTIVE'").get().n, 0);
    assert.equal(db.prepare("SELECT status FROM tenants WHERE id='t1'").get().status, "SUSPENDED");
  } finally { db.close(); }
});
