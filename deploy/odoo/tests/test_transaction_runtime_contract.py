from pathlib import Path
import ast
import html
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]

class TransactionRuntimeContractTest(unittest.TestCase):
    def test_move_lines_honor_only_the_server_runtime_guard(self):
        source = (ROOT / "kiveclair_teem/models/managed.py").read_text(encoding="utf-8")
        block = source[source.index("def _move_line_mutation_blocked"):source.index("def _source_id")]
        self.assertIn("if runtime_mutation_allowed():\n        return False", block)
        self.assertIn("_assert_company_anchor(recordset)", block)

    def test_account_move_marker_is_applied_after_line_creation(self):
        source = (ROOT / "kiveclair_teem/models/archive.py").read_text(encoding="utf-8")
        block = source[source.index("def create_runtime_linked"):source.index("def update_runtime_linked")]
        marker_off = block.index('create_values["kiveclair_teem_managed"] = False')
        create = block.index("create(create_values)")
        marker_on = block.index('record.write({"kiveclair_teem_managed": True})')
        self.assertLess(marker_off, create)
        self.assertLess(create, marker_on)

    def test_runtime_narration_normalizer_handles_html_and_entities(self):
        source = (ROOT / "kiveclair_teem/models/archive.py").read_text(encoding="utf-8")
        tree = ast.parse(source)
        helpers = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in {"runtime_html_text", "runtime_narration_text"}]
        module = ast.Module(body=helpers, type_ignores=[])
        namespace = {"html": html, "re": re}
        exec(compile(module, "archive.py", "exec"), namespace)
        normalize = namespace["runtime_narration_text"]
        expected = "Dépense & audit\nCatégorie: Technique\nPar: Mosengo"
        self.assertEqual(normalize("<p>Dépense &amp; audit<br>Catégorie: Technique<br>Par: Mosengo</p>"), expected)
        self.assertEqual(normalize("<p>Dépense &amp; audit</p><p>Catégorie: Technique</p><p>Par: Mosengo</p>"), expected)
        self.assertEqual(normalize(expected), expected)

    def test_both_transaction_validation_stages_use_the_common_normalizer(self):
        source = (ROOT / "kiveclair_teem/models/archive.py").read_text(encoding="utf-8")
        self.assertIn("runtime_narration_text(record.narration)", source)
        self.assertIn('native_narration = runtime_narration_text(native_values.get("narration"))', source)
        self.assertIn("expected_narration = runtime_narration_text(runtime_transaction_narration(archive_payload))", source)

    def test_historical_partner_comment_uses_html_normalization(self):
        source = (ROOT / "kiveclair_teem/models/archive.py").read_text(encoding="utf-8")
        self.assertIn(
            "runtime_html_text(record.comment) != runtime_html_text(historical_profile_comment(payload))",
            source,
        )

    def test_historical_migration_metadata_is_not_treated_as_a_secret(self):
        source = (ROOT / "kiveclair_teem/models/archive.py").read_text(encoding="utf-8")
        self.assertIn('if isinstance(value, dict) and "_migration" in value:', source)
        self.assertIn('value = {k: v for k, v in value.items() if k != "_migration"}', source)

    def test_historical_task_and_event_descriptions_compare_decoded_html(self):
        source = (ROOT / "kiveclair_teem/models/archive.py").read_text(encoding="utf-8")
        comparison = "html.unescape(runtime_text(record.description)) != html.unescape(expected_description)"
        self.assertEqual(source.count(comparison), 2)

if __name__ == "__main__":
    unittest.main()
