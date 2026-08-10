"""Production verification script for Odoo shell; env is provided by Odoo."""

from datetime import datetime, timezone
import json


def model_count(model_name, domain=None):
    return env[model_name].sudo().search_count(domain or [])


modules = env["ir.module.module"].sudo().search(
    [("name", "in", ["account", "kiveclair_teem"])], order="name"
)
module_state = [
    {"name": row.name, "state": row.state, "version": row.latest_version}
    for row in modules
]

archive_model = env["kiveclair.teem.archive"].sudo()
archives = archive_model.search([])
archive_keys = [(row.source_table, row.source_id) for row in archives]
source_tables = {}
for row in archives:
    source_tables[row.source_table] = source_tables.get(row.source_table, 0) + 1

moves = env["account.move"].sudo().search([("ref", "like", "TEEM/")])
move_checks = []
for move in moves:
    debit = round(sum(move.line_ids.mapped("debit")), 2)
    credit = round(sum(move.line_ids.mapped("credit")), 2)
    move_checks.append(
        {
            "id": move.id,
            "lines": len(move.line_ids),
            "debit": debit,
            "credit": credit,
            "state": move.state,
        }
    )

api_group = env.ref("kiveclair_teem.group_kiveclair_teem_api", raise_if_not_found=False)
api_users = (
    env["res.users"].sudo().search([("group_ids", "in", api_group.id)])
    if api_group
    else env["res.users"].sudo().browse()
)
api_user_data = [
    {
        "id": user.id,
        "active": user.active,
        "groups": sorted(user.group_ids.mapped("name")),
    }
    for user in api_users
]

acl_results = {}
probe_result = {"ran": False, "created": {}, "error": None, "persisted_after_rollback": {}}
if api_users:
    api = api_users[0]
    for model_name, operation in [
        ("res.partner", "read"),
        ("project.task", "read"),
        ("project.task", "create"),
        ("project.task", "write"),
        ("project.task", "unlink"),
        ("event.event", "read"),
        ("event.event", "create"),
        ("account.move", "read"),
        ("account.move", "create"),
    ]:
        key = f"{model_name}:{operation}"
        acl_results[key] = env[model_name].with_user(api).check_access_rights(
            operation, raise_exception=False
        )

    env.cr.execute("SAVEPOINT kiveclair_acl_probe")
    try:
        now = datetime.now(timezone.utc).replace(tzinfo=None).strftime("%Y-%m-%d %H:%M:%S")
        task = env["project.task"].with_user(api).create(
            {"name": "__KIVECLAIR_ACL_PROBE__"}
        )
        event = env["event.event"].with_user(api).create(
            {
                "name": "__KIVECLAIR_ACL_PROBE__",
                "date_begin": now,
                "date_end": now,
            }
        )
        journal = env["account.journal"].sudo().search(
            [("type", "in", ["bank", "cash"])], order="id", limit=1
        )
        cash_account = journal.default_account_id
        expense_account = env["account.account"].sudo().search(
            [("account_type", "=", "expense"), ("company_ids", "in", env.company.id)],
            order="code",
            limit=1,
        )
        move = env["account.move"].with_user(api).create(
            {
                "move_type": "entry",
                "journal_id": journal.id,
                "date": datetime.now(timezone.utc).date(),
                "ref": "__KIVECLAIR_ACL_PROBE__",
                "line_ids": [
                    (
                        0,
                        0,
                        {
                            "name": "ACL probe",
                            "account_id": expense_account.id,
                            "debit": 1.0,
                            "credit": 0.0,
                        },
                    ),
                    (
                        0,
                        0,
                        {
                            "name": "ACL probe",
                            "account_id": cash_account.id,
                            "debit": 0.0,
                            "credit": 1.0,
                        },
                    ),
                ],
            }
        )
        probe_result["ran"] = True
        probe_result["created"] = {"task": task.id, "event": event.id, "move": move.id}
    except Exception as error:  # noqa: BLE001 - report the real ACL failure
        probe_result["ran"] = True
        probe_result["error"] = type(error).__name__ + ": " + str(error).splitlines()[0]
    finally:
        env.cr.execute("ROLLBACK TO SAVEPOINT kiveclair_acl_probe")
        env.invalidate_all()
        probe_result["persisted_after_rollback"] = {
            "tasks": model_count("project.task", [("name", "=", "__KIVECLAIR_ACL_PROBE__")]),
            "events": model_count("event.event", [("name", "=", "__KIVECLAIR_ACL_PROBE__")]),
            "moves": model_count("account.move", [("ref", "=", "__KIVECLAIR_ACL_PROBE__")]),
        }

result = {
    "modules": module_state,
    "archive_count": len(archives),
    "archive_tables": source_tables,
    "archive_duplicate_keys": len(archive_keys) - len(set(archive_keys)),
    "native": {
        "partners": len([row for row in archives if row.source_table == "membre" and row.odoo_model == "res.partner"]),
        "tasks": len([row for row in archives if row.source_table == "teem_task" and row.odoo_model == "project.task"]),
        "events": len([row for row in archives if row.source_table == "teem_event" and row.odoo_model == "event.event"]),
        "moves": len(moves),
        "move_lines": sum(row["lines"] for row in move_checks),
        "two_line_moves": sum(row["lines"] == 2 for row in move_checks),
        "balanced_moves": sum(row["debit"] == row["credit"] for row in move_checks),
        "posted_moves": sum(row["state"] == "posted" for row in move_checks),
        "total_amount": round(sum(float(move.amount_total) for move in moves), 2),
    },
    "secrets": {
        "encrypted_archives": archive_model.search_count([("secret_status", "=", "encrypted")]),
        "quarantined_archives": archive_model.search_count([("secret_status", "=", "blocked_plaintext")]),
    },
    "api_group_found": bool(api_group),
    "api_users": api_user_data,
    "acl": acl_results,
    "acl_probe": probe_result,
}
print(json.dumps(result, ensure_ascii=False, sort_keys=True))
env.cr.rollback()
