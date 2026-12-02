import json, sqlite3, subprocess, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "audit-tenant-ownership.py"

class TenantOwnershipPreflightTests(unittest.TestCase):
    def make_database(self, path):
        db = sqlite3.connect(path)
        db.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE users (id TEXT PRIMARY KEY);
            CREATE TABLE tenants (id TEXT PRIMARY KEY);
            CREATE TABLE projects (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id));
            CREATE TABLE project_notes (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id));
            CREATE TABLE user_profiles (id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id));
            CREATE TABLE platform_catalog (id TEXT PRIMARY KEY);
            INSERT INTO users VALUES ('u1');
            INSERT INTO user_profiles VALUES ('profile1', 'u1');
            INSERT INTO tenants VALUES ('t1');
            INSERT INTO projects VALUES ('p1', 't1');
            INSERT INTO project_notes VALUES ('n1', 'p1');
            INSERT INTO platform_catalog VALUES ('c1');
        """)
        db.commit(); db.close()

    def make_manifest(self, path):
        path.write_text(json.dumps({"tables": {
            "users": {"classification": "PLATFORM_INTERNAL", "rationale": "Authentication identity registry"},
            "user_profiles": {"classification": "USER_PRIVATE", "owner_column": "owner_user_id"},
            "tenants": {"classification": "PLATFORM_INTERNAL", "rationale": "Tenant registry and membership boundary"},
            "projects": {"classification": "TENANT_OWNED", "tenant_column": "tenant_id"},
            "project_notes": {"classification": "PARENT_INHERITED", "parent_table": "projects", "child_fk": "project_id", "parent_key": "id"},
            "platform_catalog": {"classification": "GLOBAL", "rationale": "Approved public platform catalogue"}
        }}), encoding="utf-8")

    def run_audit(self, database, manifest=None):
        command = [sys.executable, str(SCRIPT), "--database", str(database)]
        if manifest: command += ["--manifest", str(manifest)]
        return subprocess.run(command, capture_output=True, text=True)

    def test_explicit_classification_and_relationships_pass_without_row_data(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database); self.make_manifest(manifest)
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            report = json.loads(result.stdout)
            self.assertTrue(report["read_only"]); self.assertTrue(report["no_row_values_emitted"])
            self.assertTrue(report["structural_preflight_passed"])
            self.assertEqual(report["database_tables"], 6); self.assertEqual(report["classified_tables"], 6)
            self.assertNotIn("u1", result.stdout); self.assertNotIn("t1", result.stdout)

    def test_unclassified_table_fails_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"; self.make_database(database)
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertFalse(report["structural_preflight_passed"])
            self.assertIn("TABLE_CLASSIFICATION_REQUIRED", {item["code"] for item in report["issues"]})

    def test_orphan_foreign_key_is_reported_without_disclosing_values(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database); self.make_manifest(manifest)
            db = sqlite3.connect(database); db.execute("PRAGMA foreign_keys=OFF")
            db.execute("INSERT INTO project_notes VALUES ('orphan-note', 'missing-project')")
            db.commit(); db.close()
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("FOREIGN_KEY_VIOLATIONS", {item["code"] for item in report["issues"]})
            self.assertNotIn("orphan-note", result.stdout); self.assertNotIn("missing-project", result.stdout)

    def test_tenant_owned_table_requires_real_tenant_foreign_key(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"
            db = sqlite3.connect(database)
            db.executescript("CREATE TABLE tenants (id TEXT PRIMARY KEY); CREATE TABLE records (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL);")
            db.close(); manifest = root / "manifest.json"
            manifest.write_text(json.dumps({"tables": {
                "tenants": {"classification": "PLATFORM_INTERNAL", "rationale": "Tenant identity registry"},
                "records": {"classification": "TENANT_OWNED", "tenant_column": "tenant_id"}
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest); self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("TENANT_FOREIGN_KEY_REQUIRED", {item["code"] for item in report["issues"]})

    def test_parent_inherited_table_requires_declared_parent_foreign_key(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"
            db = sqlite3.connect(database)
            db.executescript("CREATE TABLE parents (id TEXT PRIMARY KEY); CREATE TABLE children (id TEXT PRIMARY KEY, parent_id TEXT);")
            db.close(); manifest = root / "manifest.json"
            manifest.write_text(json.dumps({"tables": {
                "parents": {"classification": "PLATFORM_INTERNAL", "rationale": "Parent identity registry"},
                "children": {"classification": "PARENT_INHERITED", "parent_table": "parents", "child_fk": "parent_id"}
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest); self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("PARENT_FOREIGN_KEY_REQUIRED", {item["code"] for item in report["issues"]})

    def test_tenant_owned_column_must_be_not_null(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"
            db = sqlite3.connect(database)
            db.executescript("CREATE TABLE tenants (id TEXT PRIMARY KEY); CREATE TABLE records (id TEXT PRIMARY KEY, tenant_id TEXT REFERENCES tenants(id));")
            db.close(); manifest = root / "manifest.json"
            manifest.write_text(json.dumps({"tables": {
                "tenants": {"classification": "PLATFORM_INTERNAL", "rationale": "Tenant identity registry"},
                "records": {"classification": "TENANT_OWNED", "tenant_column": "tenant_id"}
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest); self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("TENANT_COLUMN_NOT_NULL_REQUIRED", {item["code"] for item in report["issues"]})

    def test_parent_inheritance_cycle_without_tenant_root_fails_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"
            db = sqlite3.connect(database)
            db.executescript("CREATE TABLE alpha (id TEXT PRIMARY KEY, beta_id TEXT NOT NULL REFERENCES beta(id)); CREATE TABLE beta (id TEXT PRIMARY KEY, alpha_id TEXT NOT NULL REFERENCES alpha(id));")
            db.close(); manifest = root / "manifest.json"
            manifest.write_text(json.dumps({"tables": {
                "alpha": {"classification": "PARENT_INHERITED", "parent_table": "beta", "child_fk": "beta_id"},
                "beta": {"classification": "PARENT_INHERITED", "parent_table": "alpha", "child_fk": "alpha_id"}
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest); self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            codes = {item["code"] for item in report["issues"]}
            self.assertIn("PARENT_CHAIN_CYCLE", codes)
            self.assertIn("PARENT_CHAIN_NO_TENANT_ROOT", codes)

    def test_duplicate_manifest_keys_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database)
            manifest.write_text(
                '{"tables":{"projects":{"classification":"GLOBAL","rationale":"first declaration"},'
                '"projects":{"classification":"TENANT_OWNED","tenant_column":"tenant_id"}}}',
                encoding="utf-8",
            )
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            error = json.loads(result.stderr)
            self.assertEqual(error["error"], "MANIFEST_DUPLICATE_KEY")

    def test_malformed_parent_graph_fails_closed_without_crashing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database)
            manifest.write_text(json.dumps({"tables": {
                "projects": {"classification": "TENANT_OWNED", "tenant_column": "tenant_id"},
                "project_notes": {"classification": "PARENT_INHERITED", "parent_table": [], "child_fk": "project_id", "parent_key": "id"},
                "users": {"classification": "PLATFORM_INTERNAL", "rationale": "Authentication identity registry"},
                "user_profiles": {"classification": "USER_PRIVATE", "owner_column": "owner_user_id"},
                "tenants": {"classification": "PLATFORM_INTERNAL", "rationale": "Tenant registry and membership boundary"},
                "platform_catalog": {"classification": "GLOBAL", "rationale": "Approved public platform catalogue"}
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("PARENT_RELATIONSHIP_REQUIRED", {item["code"] for item in report["issues"]})

    def test_non_object_manifest_table_entry_fails_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database)
            manifest.write_text(json.dumps({"tables": {
                "projects": ["TENANT_OWNED", "tenant_id"]
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            error = json.loads(result.stderr)
            self.assertEqual(error["error"], "MANIFEST_TABLE_ENTRY_INVALID")

    def test_non_string_classification_fails_closed_without_crashing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database)
            payload = {"tables": {}}
            payload["tables"] = {"projects": {"classification": ["TENANT_OWNED"]}}
            manifest.write_text(json.dumps(payload), encoding="utf-8")
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("TABLE_CLASSIFICATION_REQUIRED", {item["code"] for item in report["issues"]})

    def test_non_string_tenant_column_fails_closed_without_crashing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database); self.make_manifest(manifest)
            payload = json.loads(manifest.read_text(encoding="utf-8"))
            payload["tables"]["projects"]["tenant_column"] = ["tenant_id"]
            manifest.write_text(json.dumps(payload), encoding="utf-8")
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("TENANT_COLUMN_INVALID", {item["code"] for item in report["issues"]})

    def test_non_string_user_owner_column_fails_closed_without_crashing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            self.make_database(database); self.make_manifest(manifest)
            payload = json.loads(manifest.read_text(encoding="utf-8"))
            payload["tables"]["user_profiles"]["owner_column"] = ["owner_user_id"]
            manifest.write_text(json.dumps(payload), encoding="utf-8")
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("USER_OWNER_COLUMN_INVALID", {item["code"] for item in report["issues"]})

    def test_parent_inherited_child_tenant_requires_composite_foreign_key(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            db = sqlite3.connect(database)
            db.executescript("""
                PRAGMA foreign_keys=ON;
                CREATE TABLE tenants (id TEXT PRIMARY KEY);
                CREATE TABLE projects (
                    id TEXT PRIMARY KEY,
                    tenant_id TEXT NOT NULL REFERENCES tenants(id),
                    UNIQUE (id, tenant_id)
                );
                CREATE TABLE project_notes (
                    id TEXT PRIMARY KEY,
                    tenant_id TEXT NOT NULL REFERENCES tenants(id),
                    project_id TEXT NOT NULL REFERENCES projects(id)
                );
                INSERT INTO tenants VALUES ('t1'), ('t2');
                INSERT INTO projects VALUES ('p1', 't1');
                -- Both individual FKs are valid, but this note crosses tenants.
                INSERT INTO project_notes VALUES ('n1', 't2', 'p1');
            """)
            db.close()
            manifest.write_text(json.dumps({"tables": {
                "tenants": {"classification": "PLATFORM_INTERNAL", "rationale": "Tenant identity registry"},
                "projects": {"classification": "TENANT_OWNED", "tenant_column": "tenant_id"},
                "project_notes": {"classification": "PARENT_INHERITED", "parent_table": "projects",
                                  "child_fk": "project_id", "parent_key": "id", "tenant_column": "tenant_id"}
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertIn("PARENT_TENANT_COMPOSITE_FOREIGN_KEY_REQUIRED",
                          {item["code"] for item in report["issues"]})
            self.assertNotIn("n1", result.stdout)
            self.assertNotIn("t1", result.stdout)
            self.assertNotIn("t2", result.stdout)

            # An explicit null cannot disable detection of the physical tenant_id column.
            payload = json.loads(manifest.read_text(encoding="utf-8"))
            payload["tables"]["project_notes"]["tenant_column"] = None
            manifest.write_text(json.dumps(payload), encoding="utf-8")
            null_result = self.run_audit(database, manifest)
            self.assertEqual(null_result.returncode, 2)
            null_report = json.loads(null_result.stdout)
            self.assertIn("PARENT_TENANT_COLUMN_INVALID",
                          {item["code"] for item in null_report["issues"]})

    def test_parent_inherited_child_tenant_passes_with_composite_foreign_key(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); database = root / "snapshot.sqlite"; manifest = root / "manifest.json"
            db = sqlite3.connect(database)
            db.executescript("""
                PRAGMA foreign_keys=ON;
                CREATE TABLE tenants (id TEXT PRIMARY KEY);
                CREATE TABLE projects (
                    id TEXT PRIMARY KEY,
                    tenant_id TEXT NOT NULL REFERENCES tenants(id),
                    UNIQUE (id, tenant_id)
                );
                CREATE TABLE project_notes (
                    id TEXT PRIMARY KEY,
                    tenant_id TEXT NOT NULL,
                    project_id TEXT NOT NULL,
                    FOREIGN KEY (project_id, tenant_id) REFERENCES projects(id, tenant_id)
                );
                INSERT INTO tenants VALUES ('t1');
                INSERT INTO projects VALUES ('p1', 't1');
                INSERT INTO project_notes VALUES ('n1', 't1', 'p1');
            """)
            db.close()
            manifest.write_text(json.dumps({"tables": {
                "tenants": {"classification": "PLATFORM_INTERNAL", "rationale": "Tenant identity registry"},
                "projects": {"classification": "TENANT_OWNED", "tenant_column": "tenant_id"},
                "project_notes": {"classification": "PARENT_INHERITED", "parent_table": "projects",
                                  "child_fk": "project_id", "parent_key": "id", "tenant_column": "tenant_id"}
            }}), encoding="utf-8")
            result = self.run_audit(database, manifest)
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            report = json.loads(result.stdout)
            self.assertTrue(report["structural_preflight_passed"])
            self.assertTrue(report["no_row_values_emitted"])

if __name__ == "__main__":
    unittest.main()
