"""Rollbacked ACL probe for the dedicated Kiveclair Odoo API user."""

import json

from odoo.exceptions import AccessError


group = env.ref("kiveclair_teem.group_kiveclair_teem_api")
user = env["res.users"].sudo().browse(5)
user.write({"group_ids": [(4, group.id)]})
env.cr.commit()
user = env["res.users"].sudo().browse(5)

before = {
    "tasks": env["project.task"].sudo().search_count([["name", "=", "__KIVECLAIR_FINAL_ACL_TASK__"]]),
    "events": env["event.event"].sudo().search_count([["name", "=", "__KIVECLAIR_FINAL_ACL_EVENT__"]]),
    "archives": env["kiveclair.teem.archive"].sudo().search_count(
        [["source_id", "=", "__KIVECLAIR_FINAL_ACL_ARCHIVE__"]]
    ),
}
project = env["project.project"].sudo().search([], limit=1)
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
