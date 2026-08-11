"""Mark existing native records that belong to the migrated Teem archive."""

import json


ARCHIVE_MODEL = "kiveclair.teem.archive"
FIELD = "kiveclair_teem_managed"
METADATA_FIELD = "kiveclair_teem_metadata"


def metadata_for(table, payload):
    payload = payload if isinstance(payload, dict) else {}
    if table == "teem_task":
        return {key: payload.get(key) for key in ("responsable", "source_id", "statut") if payload.get(key) not in (None, "")}
    if table == "teem_event":
        return {key: payload.get(key) for key in ("pole", "intervenant", "lieu", "statut", "source_id") if payload.get(key) not in (None, "")}
    return {key: payload.get(key) for key in ("source_id", "type") if payload.get(key) not in (None, "")}


counts = {}
archive = env[ARCHIVE_MODEL].sudo()
projects = env["project.project"].sudo().search([("name", "=", "Kiveclair — Teem historique")], limit=2)
if len(projects) != 1:
    raise RuntimeError("Le projet Teem doit être unique avant son rattachement société")
project = projects[0]
if project.company_id and project.company_id != env.company:
    raise RuntimeError("Le projet Teem appartient à une autre société")
if not project.company_id:
    project.write({"company_id": env.company.id})
counts["teem_project_company"] = project.company_id.id
for table, model_name in {
    "teem_task": "project.task",
    "teem_event": "event.event",
    "teem_transaction": "account.move",
}.items():
    count = 0
    for row in archive.search([("source_table", "=", table), ("odoo_model", "=", model_name)]):
        record = env[model_name].sudo().browse(row.odoo_res_id).exists()
        if not record:
            continue
        record.write({FIELD: True, METADATA_FIELD: metadata_for(table, row.payload)})
        count += 1
    counts[table] = count

env.cr.commit()
print(json.dumps({"marked": counts}, ensure_ascii=False))
