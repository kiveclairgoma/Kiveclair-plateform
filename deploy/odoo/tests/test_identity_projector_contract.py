from pathlib import Path
import ast
import importlib.util
import json
import re
import sys
import unittest
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
PROJECTOR = ROOT / "local_teem_projector.py"
MARKER = ROOT / "mark_teem_managed.py"
sys.path.insert(0, str(ROOT))
from local_teem_mapping import normalize_email, sha256_payload  # noqa: E402


def extracted_function(name: str):
    source = PROJECTOR.read_text(encoding="utf-8")
    tree = ast.parse(source)
    nodes = [item for item in tree.body if isinstance(item, ast.FunctionDef) and item.name in {"validate_legacy_identity_archive_source", name}]
    namespace = {
        "SOURCE_ID_RE": re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"),
        "normalize_email": normalize_email,
        "sha256_payload": sha256_payload,
    }
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(PROJECTOR), "exec"), namespace)
    return namespace[name]


class IdentityProjectorContractTest(unittest.TestCase):
    def test_projector_is_importable_under_odoo_19_contract(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        marker = MARKER.read_text(encoding="utf-8")
        self.assertIn("from odoo.addons.kiveclair_teem.models.managed import", source)
        self.assertIn("from odoo.addons.kiveclair_teem.models.managed import", marker)
        self.assertNotIn("env.with_company(company)", source)
        tree = ast.parse(source)
        assignment = next(
            node for node in tree.body
            if isinstance(node, ast.Assign)
            and any(isinstance(target, ast.Name) and target.id == "SENSITIVE_KEY_RE" for target in node.targets)
        )
        pattern = ast.literal_eval(assignment.value.args[0])
        compiled = re.compile(pattern)
        self.assertIsNone(compiled.search("projector"))
        self.assertIsNotNone(compiled.search("api_key"))

    def test_legacy_identity_promotion_accepts_only_matching_immutable_identity(self):
        validate = extracted_function("validate_legacy_identity_archive_for_promotion")
        source_id = "123e4567-e89b-42d3-a456-426614174000"
        legacy = {
            "id": source_id,
            "membre_id": "9",
            "email": "member@example.invalid",
            "name": "Membre Test",
        }
        expected = {
            **legacy,
            "nom": "Membre Test",
            "role": "membre",
            "statut": "approved",
            "_migration": {
                "projector": "local_teem_projector",
                "format_version": 1,
                "mode": "historical",
                "source_table": "teem_legacy_identity",
                "source_id": source_id,
            },
        }
        current = SimpleNamespace(
            payload=legacy,
            payload_sha256=sha256_payload(legacy),
            source_table="teem_legacy_identity",
            source_id=source_id,
            kind="profile",
            secret_status="not_secret",
            odoo_model=False,
            odoo_res_id=False,
            company_id=SimpleNamespace(id=1),
        )
        values = {
            "source_table": "teem_legacy_identity",
            "source_id": source_id,
            "company_id": 1,
            "kind": "profile",
            "odoo_model": "res.partner",
            "odoo_res_id": 42,
            "payload": expected,
        }
        validate(current, values)
        for key, bad in (("email", "other@example.invalid"), ("membre_id", "10"), ("name", "Autre")):
            tampered = dict(expected)
            tampered[key] = bad
            with self.assertRaises(ValueError):
                validate(current, {**values, "payload": tampered})

    def test_promotion_is_atomic_guarded_and_one_way(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        self.assertIn("with runtime_mutation_guard(env.company.id):", source)
        self.assertIn("UPDATE kiveclair_teem_archive", source)
        self.assertIn("COALESCE(odoo_model, '') = ''", source)
        self.assertIn("AND COALESCE(odoo_res_id, 0) = 0", source)
        self.assertIn("RETURNING id", source)
        self.assertIn("validate_archive_native_link(env, archive, actual)", source)
        self.assertIn("validate_legacy_identity_archive_source(current, values)", source)
        self.assertIn('"comment": comment,', source)
        self.assertIn('"kiveclair_teem_managed": True,', source)
        self.assertIn("promotion native non autorisée", source)
        self.assertNotIn("DELETE FROM kiveclair_teem_archive", source)

    def test_safe_field_bypass_does_not_disable_secret_detection(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        self.assertIn('"_migration"', source)
        self.assertIn("OPAQUE_SECRET_SAFE_KEYS", source)
        self.assertIn("allow_opaque=allow_opaque or key_text in OPAQUE_SECRET_SAFE_KEYS", source)
        self.assertIn("SENSITIVE_KEY_RE.search(key_text)", source)
        self.assertIn("SENSITIVE_VALUE_RE.search(value)", source)
        self.assertIn("CREDENTIAL_VALUE_RE.search(value)", source)
        self.assertIn("or (not allow_opaque and _looks_opaque_secret(value))", source)

    def test_safe_payload_allows_migration_marker_but_rejects_explicit_credentials(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        tree = ast.parse(source)
        names = {
            "SENSITIVE_KEY_RE", "SENSITIVE_VALUE_RE", "CREDENTIAL_VALUE_RE", "UUID_RE",
            "ENCRYPTED_VALUE_KEYS", "OPAQUE_SECRET_SAFE_KEYS",
        }
        nodes = []
        for node in tree.body:
            if isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id in names for target in node.targets):
                nodes.append(node)
            elif isinstance(node, ast.FunctionDef) and node.name in {"_looks_opaque_secret", "assert_safe_payload"}:
                nodes.append(node)
        namespace = {"re": re}
        exec(compile(ast.Module(body=nodes, type_ignores=[]), str(PROJECTOR), "exec"), namespace)
        validate = namespace["assert_safe_payload"]
        validate({"_migration": {"projector": "local_teem_projector", "mode": "historical"}})
        validate({"description": "kiveclair_tresorerie_usdt"})
        with self.assertRaises(ValueError):
            validate({"description": "Bearer abcdefghijklmnopqrstuvwxyz012345"})
        with self.assertRaises(ValueError):
            validate({"_migration": {"api_key": "not-allowed"}})

    def test_partner_resolution_prefers_provenance_over_email(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        self.assertIn('[("source_table", "=", "membre"), ("source_id", "=", member_id)], limit=2,', source)
        self.assertIn("provenance = model.browse(member_archives.odoo_res_id).exists()", source)
        self.assertIn("collision email/provenance", source)
        self.assertIn("partner = managed_matches[:1] or provenance[:1] or email_matches[:1]", source)
        self.assertIn('"kiveclair_teem_managed": True,', source)
        self.assertIn('"company_id": company.id,', source)

    def test_promotion_sql_matches_zero_or_null_native_link(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        self.assertIn("AND COALESCE(odoo_model, '') = ''", source)
        self.assertIn("AND COALESCE(odoo_res_id, 0) = 0", source)
        self.assertIn("RETURNING id", source)

    def test_canonical_profile_name_prefers_member_over_legacy_identity(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        self.assertIn('"nom": member.get("nom") or identity.get("name"),', source)

    def test_member_integer_ids_are_join_keys_not_archive_source_ids(self):
        source = PROJECTOR.read_text(encoding="utf-8")
        tree = ast.parse(source)
        node = next(item for item in tree.body if isinstance(item, ast.FunctionDef) and item.name == "validate_bundle")
        namespace = {
            "KIND_BY_TABLE": {"teem_legacy_identity": "profile"},
            "SECRET_TABLES": set(),
            "SOURCE_ID_RE": re.compile(r"^[0-9a-f-]{36}$"),
            "safe_payload": lambda row: row,
            "normalize_task_deadline": lambda row: row,
            "normalize_event_dates": lambda row: row,
            "normalized_transaction": lambda row: row,
            "exception_message": str,
        }
        exec(compile(ast.Module(body=[node], type_ignores=[]), str(PROJECTOR), "exec"), namespace)
        validate = namespace["validate_bundle"]
        self.assertEqual(validate({"tables": {"membre": [{"id": 9}]}}), [])
        self.assertTrue(validate({"tables": {"membre": [{"id": 0}]}}))
        self.assertTrue(validate({"tables": {"role_assignment": [{"id": 1}]}}))

    def test_role_assignments_are_explicitly_local_only(self):
        exporter = (ROOT / "local_teem_export.py").read_text(encoding="utf-8")
        tree = ast.parse(exporter)
        table_assignment = next(
            node for node in tree.body
            if isinstance(node, ast.Assign)
            and any(isinstance(target, ast.Name) and target.id == "TABLE_COLUMNS" for target in node.targets)
        )
        excluded_assignment = next(
            node for node in tree.body
            if isinstance(node, ast.Assign)
            and any(isinstance(target, ast.Name) and target.id == "EXCLUDED_TABLES" for target in node.targets)
        )
        table_source = ast.get_source_segment(exporter, table_assignment)
        excluded_source = ast.get_source_segment(exporter, excluded_assignment)
        self.assertNotIn('("role_assignment",', table_source)
        self.assertIn('"role_assignment"', excluded_source)
        self.assertIn("conservé dans PostgreSQL", excluded_source)


if __name__ == "__main__":
    unittest.main()
