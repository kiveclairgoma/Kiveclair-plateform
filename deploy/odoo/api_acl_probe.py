"""Rollbacked ACL probe for the dedicated Kiveclair Odoo API user."""

import json
import os

from odoo.exceptions import AccessError


group = env.ref("kiveclair_teem.group_kiveclair_teem_api")
raw_user_id = os.environ.get("KIVECLAIR_ODOO_API_USER_ID", "").strip()
if not raw_user_id.isdigit() or int(raw_user_id) <= 0:
    raise RuntimeError("KIVECLAIR_ODOO_API_USER_ID doit identifier explicitement l'utilisateur API")
user = env["res.users"].sudo().browse(int(raw_user_id)).exists()
if not user:
    raise RuntimeError("Utilisateur API Odoo introuvable")
if group.id not in user.group_ids.ids:
    raise RuntimeError("L'utilisateur API ne possède pas le groupe Teem API; le probe ne modifie jamais les ACL")

before = {
    "tasks": env["project.task"].sudo().search_count([["name", "=", "__KIVECLAIR_FINAL_ACL_TASK__"]]),
    "events": env["event.event"].sudo().search_count([["name", "=", "__KIVECLAIR_FINAL_ACL_EVENT__"]]),
    "archives": env["kiveclair.teem.archive"].sudo().search_count(
        [["source_id", "=", "__KIVECLAIR_FINAL_ACL_ARCHIVE__"]]
    ),
}
projects = env["project.project"].sudo().search([("name", "=", "Kiveclair — Teem historique")], limit=2)
if len(projects) != 1:
    raise RuntimeError("Projet Odoo Teem introuvable")
project = projects[0]
api_task = env["project.task"].with_user(user).create(
    {"name": "__KIVECLAIR_FINAL_ACL_TASK__", "project_id": project.id}
)
api_event = env["event.event"].with_user(user).create(
    {
        "name": "__KIVECLAIR_FINAL_ACL_EVENT__",
        "date_begin": "2026-08-10 09:00:00",
        "date_end": "2026-08-10 10:00:00",
    }
)
api_archive = env["kiveclair.teem.archive"].with_user(user).create(
    {
        "source_table": "teem_setting",
        "source_id": "__KIVECLAIR_FINAL_ACL_ARCHIVE__",
        "kind": "setting",
        "payload": {"key": "acl_probe", "value": "rollback"},
        "payload_sha256": "rollback",
        "secret_status": "not_secret",
    }
)

delete_error = None
try:
    api_task.unlink()
except AccessError:
    delete_error = "AccessError"
except Exception as error:  # pragma: no cover - only used in the remote shell
    delete_error = type(error).__name__

env.cr.rollback()
after_rollback = {
    "tasks": env["project.task"].sudo().search_count([["name", "=", "__KIVECLAIR_FINAL_ACL_TASK__"]]),
    "events": env["event.event"].sudo().search_count([["name", "=", "__KIVECLAIR_FINAL_ACL_EVENT__"]]),
    "archives": env["kiveclair.teem.archive"].sudo().search_count(
        [["source_id", "=", "__KIVECLAIR_FINAL_ACL_ARCHIVE__"]]
    ),
}
if delete_error != "AccessError":
    raise RuntimeError(f"La suppression de la tâche API n'a pas été refusée: {delete_error}")
if after_rollback != before:
    raise RuntimeError(f"Le rollback ACL n'a pas restauré l'état initial: {before} != {after_rollback}")
print(
    json.dumps(
        {
            "user_id": user.id,
            "group_present": group.id in user.group_ids.ids,
            "created": {"task": api_task.id, "event": api_event.id, "archive": api_archive.id},
            "delete_error": delete_error,
            "before": before,
            "after_rollback": after_rollback,
        }
    )
)
