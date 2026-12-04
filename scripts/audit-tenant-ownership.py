#!/usr/bin/env python3
"""Read-only tenant-ownership preflight for an exported SQLite/D1 snapshot.

Never assigns tenants, changes schema, updates rows, or emits row data. Every
table must be explicitly classified in a reviewed JSON manifest before the
snapshot can be reported ready for a separate ownership-reconciliation phase.
"""
from __future__ import annotations
import argparse, json, sqlite3, sys
from collections import Counter
from pathlib import Path
from urllib.parse import quote

CLASSES = {"GLOBAL", "TENANT_OWNED", "PARENT_INHERITED", "USER_PRIVATE", "PLATFORM_INTERNAL"}

class DuplicateManifestKey(ValueError):
    pass

def reject_duplicate_object_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise DuplicateManifestKey("MANIFEST_DUPLICATE_KEY")
        result[key] = value
    return result

def ident(value: str) -> str:
    return '"' + value.replace('"', '""') + '"'

def load_manifest(path: Path | None) -> dict:
    if path is None:
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=reject_duplicate_object_keys)
    except DuplicateManifestKey:
        raise
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError("MANIFEST_READ_FAILED") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("tables", {}), dict):
        raise ValueError("MANIFEST_SHAPE_INVALID")
    tables = payload.get("tables", {})
    if any(not isinstance(table, str) or not isinstance(entry, dict)
           for table, entry in tables.items()):
        raise ValueError("MANIFEST_TABLE_ENTRY_INVALID")
    return tables

def inspect_database(database: Path, manifest: dict) -> dict:
    if not database.is_file():
        raise ValueError("DATABASE_FILE_REQUIRED")
    uri = "file:" + quote(str(database.resolve()), safe="/:") + "?mode=ro"
    connection = sqlite3.connect(uri, uri=True)
    connection.row_factory = sqlite3.Row
    issues = []
    try:
        connection.execute("PRAGMA query_only=ON")
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("BEGIN")
        tables = [row["name"] for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )]
        table_set = set(tables)
        for missing in sorted(set(manifest) - table_set):
            issues.append({"code": "MANIFEST_TABLE_MISSING", "table": missing})
        reports, unclassified = [], []
        for table in tables:
            column_info = {row["name"]: row for row in connection.execute(f"PRAGMA table_info({ident(table)})")}
            columns = set(column_info)
            foreign_keys = [{"id": row["id"], "seq": row["seq"], "from": row["from"], "table": row["table"], "to": row["to"]}
                for row in connection.execute(f"PRAGMA foreign_key_list({ident(table)})")]
            count = int(connection.execute(f"SELECT COUNT(*) FROM {ident(table)}").fetchone()[0])
            entry = manifest.get(table)
            classification = entry.get("classification") if isinstance(entry, dict) else None
            if not isinstance(classification, str) or classification not in CLASSES:
                classification = "UNCLASSIFIED"
                unclassified.append(table)
                issues.append({"code": "TABLE_CLASSIFICATION_REQUIRED", "table": table})
            if classification == "TENANT_OWNED":
                column = entry.get("tenant_column", "tenant_id")
                if not isinstance(column, str) or not column:
                    issues.append({"code": "TENANT_COLUMN_INVALID", "table": table})
                elif column not in columns:
                    issues.append({"code": "TENANT_COLUMN_MISSING", "table": table, "column": column})
                else:
                    if not column_info[column]["notnull"]:
                        issues.append({"code": "TENANT_COLUMN_NOT_NULL_REQUIRED", "table": table, "column": column})
                    if not any(fk["from"] == column and fk["table"] == "tenants" and fk["to"] == "id" for fk in foreign_keys):
                        issues.append({"code": "TENANT_FOREIGN_KEY_REQUIRED", "table": table, "column": column})
            elif classification == "PARENT_INHERITED":
                parent, child_fk, parent_key = entry.get("parent_table"), entry.get("child_fk"), entry.get("parent_key", "id")
                if not all(isinstance(value, str) and value for value in (parent, child_fk, parent_key)):
                    issues.append({"code": "PARENT_RELATIONSHIP_REQUIRED", "table": table})
                elif parent not in table_set or child_fk not in columns:
                    issues.append({"code": "PARENT_RELATIONSHIP_COLUMN_MISSING", "table": table})
                else:
                    parent_columns = {row["name"] for row in connection.execute(f"PRAGMA table_info({ident(parent)})")}
                    relation = any(fk["from"] == child_fk and fk["table"] == parent and fk["to"] == parent_key for fk in foreign_keys)
                    if parent_key not in parent_columns or not relation:
                        issues.append({"code": "PARENT_FOREIGN_KEY_REQUIRED", "table": table, "parent_table": parent})
                    if child_fk in column_info and not column_info[child_fk]["notnull"]:
                        issues.append({"code": "PARENT_COLUMN_NOT_NULL_REQUIRED", "table": table, "column": child_fk})
                    parent_entry = manifest.get(parent, {})
                    if not isinstance(parent_entry, dict):
                        parent_entry = {}
                    parent_classification = parent_entry.get("classification")
                    if parent_classification not in ("TENANT_OWNED", "PARENT_INHERITED"):
                        issues.append({"code": "PARENT_NOT_TENANT_SCOPED", "table": table, "parent_table": parent})

                    # If an inherited child redundantly stores tenant identity, a
                    # separate FK to tenants plus a parent-id FK is insufficient:
                    # it permits a child tenant to disagree with its parent tenant.
                    # Require one composite FK so SQLite enforces the pair atomically.
                    child_tenant_declared = "tenant_column" in entry or "tenant_id" in columns
                    parent_tenant_declared = "tenant_column" in parent_entry or "tenant_id" in parent_columns
                    child_tenant_column = (
                        entry.get("tenant_column") if "tenant_column" in entry
                        else ("tenant_id" if "tenant_id" in columns else None)
                    )
                    parent_tenant_column = (
                        parent_entry.get("tenant_column") if "tenant_column" in parent_entry
                        else ("tenant_id" if "tenant_id" in parent_columns else None)
                    )
                    if child_tenant_declared:
                        if not isinstance(child_tenant_column, str) or not child_tenant_column:
                            issues.append({"code": "PARENT_TENANT_COLUMN_INVALID", "table": table})
                        elif child_tenant_column not in columns:
                            issues.append({"code": "PARENT_TENANT_COLUMN_MISSING", "table": table, "column": child_tenant_column})
                        elif not parent_tenant_declared or not isinstance(parent_tenant_column, str) or not parent_tenant_column:
                            issues.append({"code": "PARENT_TENANT_SCOPE_COLUMN_REQUIRED", "table": table, "parent_table": parent})
                        elif parent_tenant_column not in parent_columns:
                            issues.append({"code": "PARENT_TENANT_PARENT_COLUMN_MISSING", "table": table, "parent_table": parent, "column": parent_tenant_column})
                        else:
                            if not column_info[child_tenant_column]["notnull"]:
                                issues.append({"code": "PARENT_TENANT_COLUMN_NOT_NULL_REQUIRED", "table": table, "column": child_tenant_column})
                            parent_tenant_info = {row["name"]: row for row in connection.execute(
                                f"PRAGMA table_info({ident(parent)})"
                            )}
                            if not parent_tenant_info[parent_tenant_column]["notnull"]:
                                issues.append({"code": "PARENT_TENANT_PARENT_COLUMN_NOT_NULL_REQUIRED", "table": table, "parent_table": parent})

                            grouped_foreign_keys = {}
                            for foreign_key in foreign_keys:
                                if foreign_key["table"] == parent:
                                    grouped_foreign_keys.setdefault(foreign_key["id"], []).append(foreign_key)
                            composite_relation = any(
                                [row["from"] for row in sorted(group, key=lambda item: item["seq"])] ==
                                    [child_fk, child_tenant_column] and
                                [row["to"] for row in sorted(group, key=lambda item: item["seq"])] ==
                                    [parent_key, parent_tenant_column]
                                for group in grouped_foreign_keys.values()
                            )
                            if not composite_relation:
                                issues.append({"code": "PARENT_TENANT_COMPOSITE_FOREIGN_KEY_REQUIRED", "table": table, "parent_table": parent})

                            parent_pair_unique = False
                            for index in connection.execute(f"PRAGMA index_list({ident(parent)})"):
                                if index["unique"]:
                                    index_columns = [row["name"] for row in connection.execute(
                                        f"PRAGMA index_info({ident(index['name'])})"
                                    )]
                                    if index_columns == [parent_key, parent_tenant_column]:
                                        parent_pair_unique = True
                                        break
                            if not parent_pair_unique:
                                issues.append({"code": "PARENT_TENANT_COMPOSITE_KEY_REQUIRED", "table": table, "parent_table": parent})
            elif classification == "USER_PRIVATE":
                column = entry.get("owner_column", "user_id")
                if not isinstance(column, str) or not column:
                    issues.append({"code": "USER_OWNER_COLUMN_INVALID", "table": table})
                elif column not in columns:
                    issues.append({"code": "USER_OWNER_COLUMN_MISSING", "table": table, "column": column})
                else:
                    if not column_info[column]["notnull"]:
                        issues.append({"code": "USER_OWNER_NOT_NULL_REQUIRED", "table": table, "column": column})
                    if not any(fk["from"] == column and fk["table"] == "users" and fk["to"] == "id" for fk in foreign_keys):
                        issues.append({"code": "USER_OWNER_FOREIGN_KEY_REQUIRED", "table": table, "column": column})
            elif classification in {"GLOBAL", "PLATFORM_INTERNAL"}:
                rationale = entry.get("rationale", "")
                if not isinstance(rationale, str) or len(rationale.strip()) < 12:
                    issues.append({"code": "CLASSIFICATION_RATIONALE_REQUIRED", "table": table})
            reports.append({"table": table, "classification": classification, "row_count": count,
                "columns": sorted(columns), "foreign_keys": foreign_keys})
        parent_links = {}
        for table in tables:
            entry = manifest.get(table, {})
            if (isinstance(entry, dict) and entry.get("classification") == "PARENT_INHERITED"
                    and isinstance(entry.get("parent_table"), str) and entry.get("parent_table")):
                parent_links[table] = entry["parent_table"]
        for start in sorted(parent_links):
            seen, current = set(), start
            while current in parent_links:
                if current in seen:
                    issues.append({"code": "PARENT_CHAIN_CYCLE", "table": start})
                    break
                seen.add(current)
                current = parent_links[current]
            root = manifest.get(current, {})
            if not isinstance(root, dict) or root.get("classification") != "TENANT_OWNED":
                issues.append({"code": "PARENT_CHAIN_NO_TENANT_ROOT", "table": start})

        fk_violations = Counter()
        for row in connection.execute("PRAGMA foreign_key_check"):
            fk_violations[row["table"]] += 1
        for table, count in sorted(fk_violations.items()):
            issues.append({"code": "FOREIGN_KEY_VIOLATIONS", "table": table, "count": count})
        quick = [row[0] for row in connection.execute("PRAGMA quick_check")]
        if quick != ["ok"]:
            issues.append({"code": "SQLITE_QUICK_CHECK_FAILED", "result": quick[:10]})
        return {"format": "BELYBUZ_TENANT_OWNERSHIP_PREFLIGHT_V1", "read_only": True,
            "no_row_values_emitted": True, "database_tables": len(tables),
            "classified_tables": len(tables) - len(unclassified), "unclassified_tables": sorted(unclassified),
            "foreign_key_violation_tables": len(fk_violations), "quick_check": "ok" if quick == ["ok"] else "failed",
            "tables": reports, "issues": issues, "structural_preflight_passed": not issues and not unclassified,
            "limitations": ["Does not prove historical tenant ownership or resolve ambiguous records.",
                "Does not prove route authorization, lawful basis, retention, or authenticated IDOR isolation.",
                "Does not mutate the snapshot or assign tenant IDs."]}
    finally:
        try: connection.rollback()
        finally: connection.close()

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path, help="Local exported SQLite/D1 snapshot; opened read-only")
    parser.add_argument("--manifest", type=Path, help="Reviewed JSON table-classification manifest")
    args = parser.parse_args()
    try:
        report = inspect_database(args.database, load_manifest(args.manifest))
    except (OSError, ValueError, sqlite3.Error) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        return 2
    print(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2))
    return 0 if report["structural_preflight_passed"] else 2

if __name__ == "__main__":
    raise SystemExit(main())
