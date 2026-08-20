from pathlib import Path
import ast
import unittest

ROOT = Path(__file__).resolve().parents[1]
ADMIN = ROOT.parent.parent / "apps" / "admin" / "src"


class ProductionDebtClosureTest(unittest.TestCase):
    def test_historical_archives_convert_to_runtime_on_update(self):
        source = (ROOT / "kiveclair_teem/models/archive.py").read_text(encoding="utf-8")
        self.assertIn("Conversion contrôlée one-way", source)
        self.assertIn('for key in ("createdAt", "createdBy"):', source)
        self.assertIn("new_payload_sha = hashlib.sha256(canonical_runtime_payload(new_payload).encode(\"utf-8\")).hexdigest()", source)
        self.assertNotIn('raise AccessError("Une archive historique ne peut pas être réécrite par le runtime Teem.")', source)

    def test_client_preserves_creation_metadata_for_historical_updates(self):
        source = (ADMIN / "lib" / "odoo-teem.ts").read_text(encoding="utf-8")
        self.assertEqual(source.count('runtimePayloadFromArchive("teem_task", resolved.archive.payload, resolved.sourceId)'), 2)
        self.assertEqual(source.count('runtimePayloadFromArchive("teem_event", resolved.archive.payload, resolved.sourceId)'), 1)
        self.assertIn("const historical = resolved.archive.payload", source)
        self.assertNotIn('"task.delete", "event.delete"', source.split("ODOO_HANDLED_OPERATIONS")[1].split("]);")[0])

    def test_route_normalizes_task_comment_entity_to_canonical_uuid(self):
        source = (ADMIN / "pages" / "api" / "teem" / "[operation].ts").read_text(encoding="utf-8")
        self.assertIn('String(t.odooResId) === entityId', source)
        self.assertIn("values.entityId = canonical;", source)
        self.assertIn("requestIdempotencyKey ? { requestIdempotencyKey }", source)
        self.assertIn("const idempotencyKey = requestIdempotencyKey ?? sourceId;", source)

    def test_replay_is_exported_and_sql_filtered_by_operation(self):
        source = (ADMIN / "pages" / "api" / "teem" / "[operation].ts").read_text(encoding="utf-8")
        self.assertIn("export async function replayProjectionRetries", source)
        self.assertIn("sql`${schema.automationRun.input}->>'operation' = ${operation}`", source)

    def test_projection_replay_endpoint_is_secret_protected(self):
        source = (ADMIN / "pages" / "api" / "teem" / "projection-replay.ts").read_text(encoding="utf-8")
        self.assertIn("timingSafeEqual", source)
        self.assertIn("TEEM_PROJECTION_REPLAY_SECRET", source)
        self.assertIn("x-teem-replay-secret", source)

    def test_member_action_is_audited_and_rbac_protected(self):
        source = (ADMIN / "pages" / "api" / "membre" / "action.ts").read_text(encoding="utf-8")
        self.assertIn("canAssignMemberRole", source)
        self.assertIn('target.role === "hq" && locals.membre.role !== "hq"', source)
        self.assertIn("member.deleted", source)
        self.assertIn("member.role.updated", source)
        self.assertIn("member.statut.updated", source)
        self.assertIn(".returning()", source)

    def test_kanban_transition_sends_idempotency_key(self):
        source = (ADMIN / "pages" / "taches.astro").read_text(encoding="utf-8")
        self.assertIn('body.set("idempotencyKey", crypto.randomUUID());', source)

    def test_unmodeled_forms_are_gated_in_odoo_mode(self):
        for name, marker in [
            ("boite-a-idees.astro", "canWrite && !odooMode && <section"),
            ("documents.astro", "canWrite && !odooMode && ("),
            ("rapports.astro", "canWrite && !odooMode && ("),
            ("equipe.astro", "manager && !odooMode && ("),
        ]:
            source = (ADMIN / "pages" / name).read_text(encoding="utf-8")
            self.assertIn(marker, source, name)

    def test_settings_form_is_one_key_per_form(self):
        source = (ADMIN / "pages" / "profil.astro").read_text(encoding="utf-8")
        self.assertEqual(source.count('action="/api/teem/setting.update"'), 4)
        self.assertNotIn('name="remun"', source)
        self.assertIn('name="key" value="tresorerie_usdt"', source)

    def test_crm_persists_teem_scopes(self):
        source = (ADMIN / "lib" / "crm.ts").read_text(encoding="utf-8")
        self.assertIn('"tasks", "ideas", "documents", "comments"', source)

    def test_compose_declares_replay_secret(self):
        source = (ROOT.parent.parent / "docker-compose.prod.yml").read_text(encoding="utf-8")
        self.assertIn("TEEM_PROJECTION_REPLAY_SECRET", source)


if __name__ == "__main__":
    unittest.main()
