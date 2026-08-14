"""Sonde ACL Odoo Teem strictement rollbackée pour l'utilisateur API dédié."""

import hashlib
import json
import os

from odoo.exceptions import AccessError


ARCHIVE_MODEL = "kiveclair.teem.archive"
PROJECT_NAME = "Kiveclair — Teem historique"
PROBE_SOURCE_ID = "f0000000-0000-4000-8000-000000000001"
PROBE_TASK_SOURCE_ID = "f0000000-0000-4000-8000-000000000002"
PROBE_EVENT_SOURCE_ID = "f0000000-0000-4000-8000-000000000003"
PROBE_UNKNOWN_SOURCE_ID = "f0000000-0000-4000-8000-000000000004"
PROBE_TRANSACTION_SOURCE_ID = "f0000000-0000-4000-8000-000000000005"
PROBE_TASK_NAME = "__KIVECLAIR_FINAL_ACL_TASK__"
PROBE_EVENT_NAME = "__KIVECLAIR_FINAL_ACL_EVENT__"
PROBE_TRANSACTION_NAME = "__KIVECLAIR_FINAL_ACL_TRANSACTION__"
PROBE_PARTNER_NAME = "__KIVECLAIR_FINAL_ACL_PARTNER__"
PROBE_IDS = [
    PROBE_SOURCE_ID,
    PROBE_TASK_SOURCE_ID,
    PROBE_EVENT_SOURCE_ID,
    PROBE_UNKNOWN_SOURCE_ID,
    PROBE_TRANSACTION_SOURCE_ID,
]


def payload_hash(payload):
    return hashlib.sha256(
        json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def expect_access_error(label, callback):
    try:
        callback()
    except AccessError:
        return {"operation": label, "result": "AccessError"}
    except Exception as error:  # pragma: no cover - remote Odoo shell diagnostics
        return {"operation": label, "result": type(error).__name__}
    return {"operation": label, "result": "NOT_BLOCKED"}


def probe_counts():
    managed_moves = env["account.move"].sudo().search(
        [("company_id", "=", env.company.id), ("kiveclair_teem_managed", "=", True)]
    )
    return {
        "tasks": env["project.task"].sudo().search_count([
            ("name", "=", PROBE_TASK_NAME),
            ("project_id.company_id", "=", env.company.id),
        ]),
        "events": env["event.event"].sudo().search_count([
            ("name", "=", PROBE_EVENT_NAME),
            ("company_id", "=", env.company.id),
        ]),
        "partners": env["res.partner"].sudo().search_count([
            ("name", "=", PROBE_PARTNER_NAME),
            ("company_id", "=", env.company.id),
        ]),
        "archives": env[ARCHIVE_MODEL].sudo().search_count([
            ("source_id", "in", PROBE_IDS),
            ("company_id", "=", env.company.id),
        ]),
        "moves": len(managed_moves),
        "move_lines": env["account.move.line"].sudo().search_count([("move_id", "in", managed_moves.ids)]),
    }


def run_probe():
    group = env.ref("kiveclair_teem.group_kiveclair_teem_api")
    raw_user_id = os.environ.get("KIVECLAIR_ODOO_API_USER_ID", "").strip()
    if not raw_user_id.isdigit() or int(raw_user_id) <= 0:
        raise RuntimeError("KIVECLAIR_ODOO_API_USER_ID doit identifier explicitement l'utilisateur API")
    user = env["res.users"].sudo().browse(int(raw_user_id)).exists()
    if not user:
        raise RuntimeError("Utilisateur API Odoo introuvable")
    if group.id not in user.group_ids.ids:
        raise RuntimeError("L'utilisateur API ne possède pas le groupe Teem API")
    runtime_capability = os.environ.get("ODOO_RUNTIME_CAPABILITY", "")
    if not runtime_capability:
        raise RuntimeError("ODOO_RUNTIME_CAPABILITY doit être injectée hors dépôt pour le probe")

    before = probe_counts()
    if before["tasks"] or before["events"] or before["partners"] or before["archives"]:
        raise RuntimeError(f"Les marqueurs du probe existent déjà: {before}")
    before_groups = set(user.group_ids.ids)
    projects = env["project.project"].sudo().search([("name", "=", PROJECT_NAME)], limit=2)
    if len(projects) != 1 or projects.company_id != env.company:
        raise RuntimeError("Projet Odoo Teem introuvable, ambigu ou hors société courante")
    project = projects[0]
    task_stage = env["project.task.type"].sudo().search([("name", "=", "Later"), ("project_ids", "in", [project.id])], order="sequence,id", limit=1)
    if not task_stage:
        raise RuntimeError("Étape Odoo Later introuvable pour le probe")
    api_archive = env[ARCHIVE_MODEL].with_user(user)
    refusals = []
    result = None
    other_company = env["res.company"].sudo().search([("id", "!=", env.company.id)], limit=1)
    forged_company_id = other_company.id if other_company else env.company.id + 1000000

    try:
        task_payload = {
            "titre": PROBE_TASK_NAME,
            "detail": "",
            "responsable": "",
            "deadline": "",
            "statut": "todo",
            "urgent": False,
            "sourceId": PROBE_TASK_SOURCE_ID,
        }
        event_payload = {
            "sujet": PROBE_EVENT_NAME,
            "dateStr": "2026-08-10",
            "pole": "ia",
            "intervenant": "",
            "lieu": "",
            "statut": "planned",
            "sourceId": PROBE_EVENT_SOURCE_ID,
        }
        transaction_payload = {
            "dateStr": "2026-08-10",
            "description": PROBE_TRANSACTION_NAME,
            "montant": "1",
            "type": "debit",
            "categorie": "probe",
            "par": "probe",
            "sourceId": PROBE_TRANSACTION_SOURCE_ID,
        }
        forged_task_payload = {**task_payload, "sourceId": PROBE_UNKNOWN_SOURCE_ID}
        forged_task_native = {
            "name": PROBE_TASK_NAME,
            "description": False,
            "date_deadline": False,
            "priority": "0",
            "project_id": project.id,
            "stage_id": task_stage.id,
            "kiveclair_teem_managed": True,
            "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID, "responsable": "", "statut": "todo"},
        }
        forged_task_archive = {
            "source_id": PROBE_UNKNOWN_SOURCE_ID,
            "payload": forged_task_payload,
            "payload_sha256": payload_hash(forged_task_payload),
            "secret_status": "not_secret",
        }
        task_result = api_archive.create_runtime_linked(
            "teem_task",
            {
                "name": PROBE_TASK_NAME,
                "description": False,
                "date_deadline": False,
                "priority": "0",
                "project_id": project.id,
                "stage_id": task_stage.id,
                "kiveclair_teem_managed": True,
                "kiveclair_teem_metadata": {"source_id": PROBE_TASK_SOURCE_ID, "responsable": "", "statut": "todo"},
            },
            {"source_id": PROBE_TASK_SOURCE_ID, "payload": task_payload, "payload_sha256": payload_hash(task_payload), "secret_status": "not_secret"},
            runtime_capability,
        )
        event_result = api_archive.create_runtime_linked(
            "teem_event",
            {
                "name": PROBE_EVENT_NAME,
                "date_begin": "2026-08-10 09:00:00",
                "date_end": "2026-08-10 10:00:00",
                "description": "Pôle: ia\nStatut: planned",
                "company_id": env.company.id,
                "kiveclair_teem_managed": True,
                "kiveclair_teem_metadata": {"source_id": PROBE_EVENT_SOURCE_ID, "pole": "ia", "intervenant": "", "lieu": "", "statut": "planned"},
            },
            {"source_id": PROBE_EVENT_SOURCE_ID, "payload": event_payload, "payload_sha256": payload_hash(event_payload), "secret_status": "not_secret"},
            runtime_capability,
        )
        refusals.append(expect_access_error(
            "task.direct_create_forged_context",
            lambda: env["project.task"].with_user(user).with_context(kiveclair_teem_runtime_link=True).create({
                "name": PROBE_TASK_NAME,
                "project_id": project.id,
                "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID},
            }),
        ))
        refusals.append(expect_access_error(
            "event.direct_create_forged_context",
            lambda: env["event.event"].with_user(user).with_context(kiveclair_teem_runtime_link=True).create({
                "name": PROBE_EVENT_NAME,
                "date_begin": "2026-08-10 09:00:00",
                "date_end": "2026-08-10 10:00:00",
                "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID},
            }),
        ))
        refusals.extend([
            expect_access_error(
                "task.direct_create_forged_allowed_company_ids",
                lambda: env["project.task"].with_user(user).with_context(allowed_company_ids=[forged_company_id]).create({
                    "name": PROBE_TASK_NAME,
                    "project_id": project.id,
                    "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID},
                }),
            ),
            expect_access_error(
                "task.direct_create_forged_force_company",
                lambda: env["project.task"].with_user(user).with_context(force_company=forged_company_id).create({
                    "name": PROBE_TASK_NAME,
                    "project_id": project.id,
                    "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID},
                }),
            ),
            expect_access_error(
                "runtime.forged_allowed_company_ids",
                lambda: api_archive.with_context(allowed_company_ids=[forged_company_id]).create_runtime_linked(
                    "teem_task", forged_task_native, forged_task_archive, runtime_capability
                ),
            ),
            expect_access_error(
                "runtime.forged_force_company",
                lambda: api_archive.with_context(force_company=forged_company_id).create_runtime_linked(
                    "teem_task", forged_task_native, forged_task_archive, runtime_capability
                ),
            ),
        ])
        refusals.append(expect_access_error(
            "runtime.payload_native_mismatch",
            lambda: api_archive.create_runtime_linked(
                "teem_task",
                {"name": "__KIVECLAIR_NATIVE_A__", "description": False, "date_deadline": False, "priority": "0", "project_id": project.id, "kiveclair_teem_managed": True, "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID, "responsable": "", "statut": "todo"}},
                {"source_id": PROBE_UNKNOWN_SOURCE_ID, "payload": {**task_payload, "sourceId": PROBE_UNKNOWN_SOURCE_ID, "titre": "__KIVECLAIR_PAYLOAD_B__"}, "payload_sha256": payload_hash({**task_payload, "sourceId": PROBE_UNKNOWN_SOURCE_ID, "titre": "__KIVECLAIR_PAYLOAD_B__"}), "secret_status": "not_secret"},
                runtime_capability,
            ),
        ))

        transaction_journal = env["account.journal"].sudo().search(
            [("company_id", "=", env.company.id), ("type", "in", ["bank", "cash"]), ("default_account_id", "!=", False)], limit=1
        )
        transaction_other_account = env["account.account"].sudo().search(
            [("company_ids", "in", [env.company.id]), ("account_type", "in", ["expense", "expense_depreciation"])], limit=1
        )
        if not transaction_journal or not transaction_journal.default_account_id or transaction_journal.default_account_id.account_type != "asset_cash" or not transaction_other_account:
            raise RuntimeError("Référentiel comptable probe incomplet")
        transaction_result = api_archive.create_runtime_linked(
            "teem_transaction",
            {
                "move_type": "entry",
                "date": "2026-08-10",
                "ref": f"TEEM/{PROBE_TRANSACTION_SOURCE_ID}",
                "journal_id": transaction_journal.id,
                "company_id": env.company.id,
                "narration": f"{PROBE_TRANSACTION_NAME}\nCatégorie: probe\nPar: probe",
                "kiveclair_teem_managed": True,
                "kiveclair_teem_metadata": {"source_id": PROBE_TRANSACTION_SOURCE_ID, "type": "debit", "categorie": "probe", "par": "probe"},
                "line_ids": [
                    [0, 0, {"name": PROBE_TRANSACTION_NAME, "account_id": transaction_journal.default_account_id.id, "debit": 0, "credit": 1}],
                    [0, 0, {"name": PROBE_TRANSACTION_NAME, "account_id": transaction_other_account.id, "debit": 1, "credit": 0}],
                ],
            },
            {"source_id": PROBE_TRANSACTION_SOURCE_ID, "payload": transaction_payload, "payload_sha256": payload_hash(transaction_payload), "secret_status": "not_secret"},
            runtime_capability,
        )
        transaction_validated = api_archive.validate_runtime_link("teem_transaction", PROBE_TRANSACTION_SOURCE_ID, runtime_capability)
        api_task = env["project.task"].with_user(user).browse(task_result["odoo_res_id"])
        api_event = env["event.event"].with_user(user).browse(event_result["odoo_res_id"])
        refusals.extend([
            expect_access_error("task.direct_write", lambda: api_task.write({"name": "__KIVECLAIR_FORBIDDEN__"})),
            expect_access_error("event.direct_write", lambda: api_event.write({"name": "__KIVECLAIR_FORBIDDEN__"})),
            expect_access_error("task.unlink", api_task.unlink),
            expect_access_error("event.unlink", api_event.unlink),
        ])
        setting_payload = {"key": "budget_annuel", "value": "1", "sourceId": PROBE_SOURCE_ID}
        setting_result = api_archive.create_runtime_linked(
            "teem_setting",
            {},
            {"source_id": PROBE_SOURCE_ID, "payload": setting_payload, "payload_sha256": payload_hash(setting_payload), "secret_status": "not_secret"},
            runtime_capability,
        )
        api_setting = env[ARCHIVE_MODEL].with_user(user).browse(setting_result["archive_id"])
        refusals.extend([
            expect_access_error("archive.write", lambda: api_setting.write({"payload": {"key": "budget_annuel", "value": "2", "sourceId": PROBE_SOURCE_ID}})),
            expect_access_error("archive.unlink", api_setting.unlink),
            expect_access_error("archive.native_direct_create_forged_context", lambda: api_archive.with_context(kiveclair_teem_link_creation=True).create({"source_table": "teem_task", "source_id": PROBE_UNKNOWN_SOURCE_ID, "company_id": env.company.id, "kind": "task", "odoo_model": "project.task", "odoo_res_id": task_result["odoo_res_id"], "payload": {**task_payload, "sourceId": PROBE_UNKNOWN_SOURCE_ID}, "payload_sha256": payload_hash({**task_payload, "sourceId": PROBE_UNKNOWN_SOURCE_ID}), "secret_status": "not_secret"})),
            expect_access_error("runtime.native_unknown_field", lambda: api_archive.create_runtime_linked("teem_task", {"unexpected": True}, {"source_id": PROBE_UNKNOWN_SOURCE_ID, "payload": {**task_payload, "sourceId": PROBE_UNKNOWN_SOURCE_ID}, "payload_sha256": payload_hash({**task_payload, "sourceId": PROBE_UNKNOWN_SOURCE_ID}), "secret_status": "not_secret"}, runtime_capability)),
        ])
        move = env["account.move"].sudo().browse(transaction_result["odoo_res_id"]).exists()
        line = move.line_ids[:1]
        if not move or not line:
            raise RuntimeError("Écriture ou ligne comptable du probe absente")
        refusals.extend([
            expect_access_error("account.move.direct_create_forged_context", lambda: env["account.move"].with_user(user).with_context(kiveclair_teem_runtime_link=True).create({"move_type": "entry", "ref": f"TEEM/{PROBE_UNKNOWN_SOURCE_ID}"})),
            expect_access_error("account.move.write", lambda: move.with_user(user).write({"narration": move.narration})),
            expect_access_error("account.move.unlink", move.with_user(user).unlink),
            expect_access_error("account.move.line.create", lambda: env["account.move.line"].with_user(user).create({"move_id": move.id, "account_id": line.account_id.id, "name": "__KIVECLAIR_FINAL_ACL_LINE__", "debit": 1, "credit": 0})),
            expect_access_error("account.move.line.write", lambda: line.with_user(user).write({"name": line.name})),
            expect_access_error("account.move.line.unlink", line.with_user(user).unlink),
        ])
        refusals.extend([
            expect_access_error(
                "superuser.task.direct_create",
                lambda: env["project.task"].sudo().create({
                    "name": PROBE_TASK_NAME,
                    "project_id": project.id,
                    "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID},
                }),
            ),
            expect_access_error(
                "superuser.event.direct_create",
                lambda: env["event.event"].sudo().create({
                    "name": PROBE_EVENT_NAME,
                    "date_begin": "2026-08-10 09:00:00",
                    "date_end": "2026-08-10 10:00:00",
                    "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID},
                }),
            ),
            expect_access_error(
                "superuser.partner.direct_create",
                lambda: env["res.partner"].sudo().create({
                    "name": PROBE_PARTNER_NAME,
                    "company_id": env.company.id,
                    "kiveclair_teem_managed": True,
                    "kiveclair_teem_metadata": {"source_id": PROBE_UNKNOWN_SOURCE_ID},
                }),
            ),
            expect_access_error(
                "superuser.account.move.direct_create",
                lambda: env["account.move"].sudo().create({
                    "move_type": "entry",
                    "company_id": env.company.id,
                    "journal_id": transaction_journal.id,
                    "ref": f"TEEM/{PROBE_UNKNOWN_SOURCE_ID}",
                }),
            ),
            expect_access_error(
                "superuser.account.move.line.direct_create",
                lambda: env["account.move.line"].sudo().create({
                    "move_id": move.id,
                    "account_id": line.account_id.id,
                    "name": "__KIVECLAIR_FINAL_ACL_LINE__",
                    "debit": 1,
                    "credit": 0,
                }),
            ),
            expect_access_error(
                "superuser.archive.direct_create",
                lambda: env[ARCHIVE_MODEL].sudo().create({
                    "source_table": "teem_task",
                    "source_id": PROBE_UNKNOWN_SOURCE_ID,
                    "company_id": env.company.id,
                    "kind": "task",
                    "odoo_model": "project.task",
                    "odoo_res_id": task_result["odoo_res_id"],
                    "payload": forged_task_payload,
                    "payload_sha256": forged_task_archive["payload_sha256"],
                    "secret_status": "not_secret",
                }),
            ),
            expect_access_error("superuser.task.write", lambda: api_task.sudo().write({"name": "__KIVECLAIR_FORBIDDEN__"})),
            expect_access_error("superuser.event.write", lambda: api_event.sudo().write({"name": "__KIVECLAIR_FORBIDDEN__"})),
            expect_access_error("superuser.account.move.write", lambda: move.sudo().write({"narration": move.narration})),
            expect_access_error("superuser.account.move.line.write", lambda: line.sudo().write({"name": line.name})),
            expect_access_error("superuser.archive.write", lambda: api_setting.sudo().write({"last_seen_at": api_setting.last_seen_at})),
            expect_access_error(
                "superuser.runtime.create_runtime_linked",
                lambda: env[ARCHIVE_MODEL].sudo().create_runtime_linked(
                    "teem_task",
                    forged_task_native,
                    forged_task_archive,
                    runtime_capability,
                ),
            ),
            expect_access_error(
                "superuser.runtime.update_runtime_linked",
                lambda: env[ARCHIVE_MODEL].sudo().update_runtime_linked(
                    "teem_task",
                    forged_task_native,
                    {**forged_task_archive, "expected_payload_sha256": forged_task_archive["payload_sha256"]},
                    runtime_capability,
                ),
            ),
            expect_access_error(
                "superuser.runtime.validate_runtime_link",
                lambda: env[ARCHIVE_MODEL].sudo().validate_runtime_link(
                    "teem_task",
                    PROBE_TASK_SOURCE_ID,
                    runtime_capability,
                ),
            ),
            expect_access_error("superuser.task.unlink", lambda: api_task.sudo().unlink()),
            expect_access_error("superuser.event.unlink", lambda: api_event.sudo().unlink()),
            expect_access_error("superuser.account.move.unlink", lambda: move.sudo().unlink()),
            expect_access_error("superuser.account.move.line.unlink", lambda: line.sudo().unlink()),
            expect_access_error("superuser.archive.unlink", lambda: api_setting.sudo().unlink()),
        ])
        if any(item["result"] != "AccessError" for item in refusals):
            raise RuntimeError(f"Une opération protégée n'a pas été refusée: {refusals}")
        result = {"user_id": user.id, "group_present": group.id in before_groups, "refusals": refusals, "created": {"task": api_task.id, "event": api_event.id, "transaction": transaction_result["odoo_res_id"], "transaction_validated": transaction_validated, "archive": api_setting.id}}
    finally:
        env.cr.rollback()
        user.invalidate_recordset(["group_ids"])
        after_rollback = probe_counts()
        after_groups = set(user.group_ids.ids)
        if after_groups != before_groups:
            user.sudo().write({"groups_id": [(6, 0, sorted(before_groups))]})
            env.cr.rollback()
            user.invalidate_recordset(["group_ids"])
            after_groups = set(user.group_ids.ids)
        if after_rollback != before:
            raise RuntimeError(f"Le rollback ACL n'a pas restauré l'état initial: {before} != {after_rollback}")
        if after_groups != before_groups:
            raise RuntimeError("Le probe a modifié les groupes de l'utilisateur API")

    result.update({"groups_unchanged": True, "before": before, "after_rollback": after_rollback})
    return result


print(json.dumps(run_probe(), ensure_ascii=False))
