"""Mark existing native records that belong to the migrated Teem archive."""

import hashlib
import json
import re
from datetime import date, datetime

from local_teem_mapping import html_description, normalize_event_dates, normalize_task_deadline, redact_payload, task_stage_name
from odoo.addons.kiveclair_teem.models.managed import runtime_mutation_guard


ARCHIVE_MODEL = "kiveclair.teem.archive"
FIELD = "kiveclair_teem_managed"
METADATA_FIELD = "kiveclair_teem_metadata"
SOURCE_ID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
SENSITIVE_VALUE_RE = re.compile(
    r"(?i)(?:-----BEGIN [^-]+ PRIVATE KEY-----|\bnsec1[0-9a-z]+\b|\bsk-[A-Za-z0-9_-]{16,}\b|\bbearer\s+[A-Za-z0-9._~+/=-]{16,}\b|(?:password|secret|token|api[_-]?key|private[_-]?key|authorization)\s*[:=])"
)
CREDENTIAL_VALUE_RE = re.compile(
    r"(?i)(?:\b(?:AKIA|ASIA|AROA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{20,}\b|\b(?:gh[pousr]_|github_pat_|xox[baprs]-|sk_(?:live|test)_|rk_(?:live|test)_|sq0atp-)[A-Za-z0-9_-]{12,}\b|\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|(?:access[_-]?token|refresh[_-]?token|client[_-]?secret|credential)\s*[:=])"
)
SENSITIVE_KEY_RE = re.compile(r"(?i)(?:password|passwd|secret|token|api[_-]?key|authorization|private[_-]?key|ciphertext|auth[_-]?tag|nsec)")
EXPECTED_KINDS = {"teem_task": "task", "teem_event": "event", "teem_transaction": "transaction"}


def source_text(value, label):
    if value is None or value is False:
        return ""
    if not isinstance(value, str):
        raise RuntimeError(f"{label} source doit être une chaîne")
    return value


def native_text(value, label):
    if value is None or value is False:
        return ""
    if not isinstance(value, str):
        raise RuntimeError(f"{label} natif doit être une chaîne")
    return value


def native_date(value, label):
    if value is None or value is False:
        return ""
    if isinstance(value, date) and not isinstance(value, datetime):
        return value.isoformat()
    raise RuntimeError(f"{label} natif doit être une date typée")


def native_datetime(value, label):
    if value is None or value is False:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    raise RuntimeError(f"{label} natif doit être une date/heure typée")


def payload_hash(payload):
    if not isinstance(payload, dict):
        raise RuntimeError("Payload historique absent ou non JSON")
    sanitized, redacted = redact_payload(payload)
    if redacted or sanitized != payload:
        raise RuntimeError("Payload historique contenant une donnée sensible")
    return hashlib.sha256(
        json.dumps(sanitized, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def looks_opaque_secret(value):
    compact = value.strip()
    if CREDENTIAL_VALUE_RE.search(compact):
        return True
    if (re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", compact)
            or re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:[T ][0-9:.+-]+Z?)?", compact)
            or re.fullmatch(r"-?\d+(?:\.\d+)?", compact)
            or re.fullmatch(r"https?://[^\s]+", compact, re.IGNORECASE)
            or re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", compact)
            or len(compact) < 20
            or any(char.isspace() for char in compact)):
        return False
    classes = sum(bool(re.search(pattern, compact)) for pattern in (r"[a-z]", r"[A-Z]", r"[0-9]", r"[^A-Za-z0-9]") )
    return classes >= 2 and len(set(compact)) >= 8


def assert_no_secret_values(value):
    if isinstance(value, dict):
        for key, child in value.items():
            if SENSITIVE_KEY_RE.search(str(key)):
                raise RuntimeError("Payload historique contenant un champ sensible")
            assert_no_secret_values(child)
        return
    if isinstance(value, list):
        for child in value:
            assert_no_secret_values(child)
        return
    if isinstance(value, str) and (SENSITIVE_VALUE_RE.search(value) or CREDENTIAL_VALUE_RE.search(value) or looks_opaque_secret(value)):
        raise RuntimeError("Payload historique contenant une valeur sensible")


def metadata_for(table, payload, source_id):
    payload = payload if isinstance(payload, dict) else {}
    if table == "teem_task":
        return {"responsable": source_text(payload.get("responsable"), "responsable"), "source_id": source_id, "statut": source_text(payload.get("statut"), "statut")}
    if table == "teem_event":
        return {"pole": source_text(payload.get("pole"), "pole"), "intervenant": source_text(payload.get("intervenant"), "intervenant"), "lieu": source_text(payload.get("lieu"), "lieu"), "statut": source_text(payload.get("statut"), "statut"), "source_id": source_id}
    return {"source_id": source_id, "type": source_text(payload.get("type"), "type"), "categorie": source_text(payload.get("categorie"), "categorie"), "par": source_text(payload.get("par"), "par")}


def validate_native_fields(archive, table, record, payload, source_id, project):
    metadata = metadata_for(table, payload, source_id)
    if table == "teem_task":
        normalized = normalize_task_deadline(payload)
        expected_title = source_text(payload.get("titre"), "titre") or f"Tâche Teem {source_id}"
        expected_description = html_description(expected_title, source_text(payload.get("detail"), "detail"), {"responsable source": source_text(payload.get("responsable"), "responsable"), "statut source": source_text(payload.get("statut"), "statut"), "date limite source": source_text(payload.get("deadline"), "deadline"), "date limite normalisée": normalized["date_deadline"], "année inférée": normalized["year_inferred"]})
        if not record.project_id == project or record.project_id.company_id != env.company or native_text(record.name, "name") != expected_title or native_text(record.description, "description") != expected_description or native_date(record.date_deadline, "date_deadline") != normalized["date_deadline"] or record.priority != ("1" if payload.get("urgent") else "0") or not record.stage_id or project.id not in record.stage_id.project_ids.ids or native_text(record.stage_id.name, "stage") != task_stage_name(payload):
            raise RuntimeError(f"Archive {table}/{source_id} : champs natifs tâche incohérents")
    elif table == "teem_event":
        normalized = normalize_event_dates(payload)
        expected_title = source_text(payload.get("sujet"), "sujet") or f"Événement Teem {source_id}"
        expected_description = html_description(expected_title, source_text(payload.get("intervenant"), "intervenant"), {"pôle source": source_text(payload.get("pole"), "pole"), "lieu source": source_text(payload.get("lieu"), "lieu"), "statut source": source_text(payload.get("statut"), "statut"), "date source": source_text(payload.get("date_str"), "date_str"), "durée inférée": normalized["duration_inferred"], "fuseau supposé": normalized["timezone_assumed"]})
        if record.company_id != env.company or native_text(record.name, "name") != expected_title or native_datetime(record.date_begin, "date_begin") != normalized["date_begin"] or native_datetime(record.date_end, "date_end") != normalized["date_end"] or native_text(record.description, "description") != expected_description:
            raise RuntimeError(f"Archive {table}/{source_id} : champs natifs événement incohérents")
    else:
        archive._validate_existing_move(record, payload, source_id)
    return metadata


counts = {}
archive = env[ARCHIVE_MODEL].sudo()
projects = env["project.project"].sudo().search([("name", "=", "Kiveclair — Teem historique"), ("company_id", "in", [False, env.company.id])], limit=2)
if len(projects) != 1:
    raise RuntimeError("Le projet Teem doit être unique avant son rattachement société")
project = projects[0]
if project.company_id and project.company_id != env.company:
    raise RuntimeError("Le projet Teem appartient à une autre société")
if not project.company_id:
    with runtime_mutation_guard(env.company.id):
        project.write({"company_id": env.company.id})
counts["teem_project_company"] = project.company_id.id

expected_models = {
    "teem_task": "project.task",
    "teem_event": "event.event",
    "teem_transaction": "account.move",
}
for table, model_name in expected_models.items():
    count = 0
    for row in archive.search([("company_id", "=", env.company.id), ("source_table", "=", table)]):
        if not isinstance(row.source_id, str) or not SOURCE_ID_RE.fullmatch(row.source_id) or row.source_id != row.source_id.lower():
            raise RuntimeError(f"Archive {table}/{row.source_id} : UUID source invalide")
        if row.kind != EXPECTED_KINDS[table] or row.odoo_model != model_name or not row.odoo_res_id:
            raise RuntimeError(f"Archive {table}/{row.source_id} : modèle ou ID natif incohérent")
        duplicate_native = archive.search(
            [
                ("id", "!=", row.id),
                ("company_id", "=", env.company.id),
                ("source_table", "=", table),
                ("odoo_model", "=", model_name),
                ("odoo_res_id", "=", row.odoo_res_id),
            ],
            limit=1,
        )
        if duplicate_native:
            raise RuntimeError(f"Archive {table}/{row.source_id} : record natif déjà lié à une autre archive")
        if row.secret_status != "not_secret":
            raise RuntimeError(f"Archive {table}/{row.source_id} : statut secret non autorisé pour un claim")
        payload = row.payload if isinstance(row.payload, dict) else {}
        if not isinstance(payload.get("_migration"), dict):
            raise RuntimeError(f"Archive {table}/{row.source_id} : marqueur _migration absent")
        assert_no_secret_values(payload)
        if row.payload_sha256 != payload_hash(payload):
            raise RuntimeError(f"Archive {table}/{row.source_id} : empreinte payload incohérente")
        payload_source_id = payload.get("source_id") or payload.get("sourceId") or payload.get("id")
        if payload_source_id != row.source_id:
            raise RuntimeError(f"Archive {table}/{row.source_id} : identité payload incohérente")
        record = env[model_name].sudo().browse(row.odoo_res_id).exists()
        if not record:
            raise RuntimeError(f"Archive {table}/{row.source_id} : record natif absent")
        native_metadata = record.kiveclair_teem_metadata if isinstance(record.kiveclair_teem_metadata, dict) else {}
        if native_metadata.get("source_id") != row.source_id:
            raise RuntimeError(f"Archive {table}/{row.source_id} : identité native incohérente")
        metadata = validate_native_fields(archive, table, record, payload, row.source_id, project)
        with runtime_mutation_guard(env.company.id):
            record.write({FIELD: True, METADATA_FIELD: metadata})
        count += 1
    counts[table] = count

env.cr.commit()
print(json.dumps({"marked": counts}, ensure_ascii=False))
