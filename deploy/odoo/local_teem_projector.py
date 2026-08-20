"""Odoo-shell projector for a local Teem export bundle.

The script is executed inside Odoo 19 with ``env`` available. It is designed
for a single transaction: callers commit only after the complete run succeeds.
"""

from __future__ import annotations

import html
import json
import os
import re
from collections import OrderedDict
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from local_teem_mapping import (
    html_description,
    normalize_email,
    normalize_event_dates,
    normalize_task_deadline,
    normalized_transaction,
    sha256_payload,
    task_stage_name,
)
from odoo.addons.kiveclair_teem.models.managed import (
    RUNTIME_ARCHIVE_CREATE_TOKEN,
    RUNTIME_COMPANY_CONTEXT_KEY,
    RUNTIME_USER_COMPANY_CONTEXT_KEY,
    runtime_archive_create_guard,
    runtime_mutation_guard,
)

PROJECT_NAME = "Kiveclair — Teem historique"
ARCHIVE_MODEL = "kiveclair.teem.archive"
SOURCE_ID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
SECRET_TABLES = {"teem_vault_entry", "teem_google_token"}
SENSITIVE_KEY_RE = re.compile(r"(?i)(?:\bpassword\b|\bpasswd\b|\bsecret\b|\btoken\b|\bapi[_-]?key\b|\bauthorization\b|\bprivate[_-]?key\b|\bciphertext\b|\bauth[_-]?tag\b|\bnsec\b)")
SENSITIVE_VALUE_RE = re.compile(
    r"(?i)(?:-----BEGIN [^-]+ PRIVATE KEY-----|\bnsec1[0-9a-z]+\b|\bsk-[A-Za-z0-9_-]{16,}\b|\bbearer\s+[A-Za-z0-9._~+/=-]{16,}\b|(?:password|secret|token|api[_-]?key|private[_-]?key|authorization)\s*[:=])"
)
CREDENTIAL_VALUE_RE = re.compile(
    r"(?i)(?:\b(?:AKIA|ASIA|AROA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{20,}\b|\b(?:gh[pousr]_|github_pat_|xox[baprs]-|sk_(?:live|test)_|rk_(?:live|test)_|sq0atp-)[A-Za-z0-9_-]{12,}\b|\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|(?:access[_-]?token|refresh[_-]?token|client[_-]?secret|credential)\s*[:=])"
)
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
ENCRYPTED_VALUE_KEYS = {
    "ciphertext", "iv", "authTag", "auth_tag", "encrypted_key", "key_version",
    "access_token_ciphertext", "access_token_iv", "access_token_auth_tag",
    "refresh_token_ciphertext", "refresh_token_iv", "refresh_token_auth_tag",
}

KIND_BY_TABLE = {
    "membre": "profile",
    "account": "other",
    "teem_legacy_identity": "profile",
    "teem_task": "task",
    "teem_event": "event",
    "teem_transaction": "transaction",
    "teem_swap": "swap",
    "teem_setting": "setting",
    "teem_vault_entry": "vault",
    "teem_document": "document",
    "teem_signed_document": "document",
    "teem_invitation": "invitation",
    "teem_proposition": "proposition",
    "teem_comment": "comment",
    "teem_google_token": "google_token",
    "role_assignment": "other",
}


def source_text(value, label):
    if value in (None, False):
        return ""
    if not isinstance(value, str):
        raise ValueError(f"{label} doit être une chaîne")
    return value


def native_text(value, label):
    if value in (None, False):
        return ""
    if not isinstance(value, str):
        raise ValueError(f"{label} natif doit être une chaîne")
    return value


def native_html_text(value, label):
    normalized = html.unescape(re.sub(r"<[^>]+>", "\n", native_text(value, label)))
    return "\n".join(line.strip() for line in normalized.splitlines() if line.strip())


def native_date(value, label):
    if value in (None, False):
        return ""
    if isinstance(value, date) and not isinstance(value, datetime):
        return value.isoformat()
    raise ValueError(f"{label} natif doit être une date typée")


def native_datetime(value, label):
    if value in (None, False):
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    raise ValueError(f"{label} natif doit être une date/heure typée")


def exception_message(error):
    if error.args and isinstance(error.args[0], str):
        return error.args[0]
    return error.__class__.__name__


def _looks_opaque_secret(value: str) -> bool:
    compact = value.strip()
    if CREDENTIAL_VALUE_RE.search(compact):
        return True
    if (UUID_RE.fullmatch(compact)
            or re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:[T ][0-9:.+-]+Z?)?", compact)
            or re.fullmatch(r"-?\d+(?:\.\d+)?", compact)
            or re.fullmatch(r"https?://[^\s]+", compact, re.IGNORECASE)
            or re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", compact)
            or len(compact) < 20
            or any(char.isspace() for char in compact)):
        return False
    classes = sum(bool(re.search(pattern, compact)) for pattern in (r"[a-z]", r"[A-Z]", r"[0-9]", r"[^A-Za-z0-9]") )
    return classes >= 2 and len(set(compact)) >= 8


OPAQUE_SECRET_SAFE_KEYS = {
    "secret_status", "_migration", "key", "file_path", "file_name", "uploaded_by",
    "visible_to", "category", "poles", "badges", "bio", "legacy_role", "initials",
    "title", "name", "scope", "role", "active", "description", "categorie", "montant",
    "type", "date_str", "par", "dateStr", "btcAmount", "usdtAmount", "budget_annuel",
    "tresorerie_btc", "fonds_operationnel", "value",
}


def assert_safe_payload(value, *, allow_encrypted=False, path="", allow_opaque=False):
    if isinstance(value, dict):
        for key, child in value.items():
            key_text = str(key)
            encrypted_key = key_text in ENCRYPTED_VALUE_KEYS or key_text.replace("-", "_") in ENCRYPTED_VALUE_KEYS
            if allow_encrypted and encrypted_key:
                continue
            if SENSITIVE_KEY_RE.search(key_text):
                raise ValueError(f"payload sensible interdit: {path}{key_text}")
            assert_safe_payload(
                child,
                allow_encrypted=allow_encrypted,
                path=f"{path}{key_text}.",
                allow_opaque=allow_opaque or key_text in OPAQUE_SECRET_SAFE_KEYS,
            )
        return
    if isinstance(value, list):
        for index, child in enumerate(value):
            assert_safe_payload(
                child,
                allow_encrypted=allow_encrypted,
                path=f"{path}{index}.",
                allow_opaque=allow_opaque,
            )
        return
    if isinstance(value, str) and (
        SENSITIVE_VALUE_RE.search(value)
        or CREDENTIAL_VALUE_RE.search(value)
        or (not allow_opaque and _looks_opaque_secret(value))
    ):
        raise ValueError(f"valeur payload sensible interdite: {path or '<root>'}")


def safe_payload(row: dict) -> dict:
    status = row.get("secret_status")
    payload = dict(row)
    assert_safe_payload(payload, allow_encrypted=status == "encrypted")
    return payload


def native_amount(value, label):
    if isinstance(value, Decimal):
        return value
    if isinstance(value, int):
        return Decimal(value)
    if isinstance(value, float):
        if value != value or value in (float("inf"), float("-inf")):
            raise ValueError(f"{label} natif doit être un montant fini")
        return Decimal(str(value))
    raise ValueError(f"{label} natif doit être un montant numérique")


def load_bundle(path: str) -> dict:
    bundle = json.loads(Path(path).read_text(encoding="utf-8"))
    if bundle.get("format_version") != 1:
        raise ValueError("bundle local Teem incompatible")
    if bundle.get("errors"):
        raise ValueError(f"bundle source contient {len(bundle['errors'])} erreur(s)")
    return bundle


def validate_bundle(bundle: dict) -> list[dict]:
    errors = []
    tables = bundle.get("tables", {})
    allowed_tables = set(KIND_BY_TABLE.keys()) | {"membre"}
    for table, rows in tables.items():
        if table not in allowed_tables:
            errors.append({"table": table, "error": f"table source non supportée: {table}"})
            continue
        seen = set()
        for row in rows:
            source_id = row.get("id")
            source_key = str(source_id or "")
            if table == "membre":
                if isinstance(source_id, bool) or not source_key.isdigit() or int(source_key) <= 0:
                    errors.append({"table": table, "error": "id membre entier positif requis"})
                    continue
            elif source_id in (None, "") or not isinstance(source_id, str) or not SOURCE_ID_RE.fullmatch(source_id) or source_id != source_id.lower():
                errors.append({"table": table, "error": "id source UUID absent ou invalide"})
                continue
            if source_key in seen:
                errors.append({"table": table, "error": "id source dupliqué"})
            else:
                seen.add(source_key)
            if table in SECRET_TABLES and row.get("secret_status") != "encrypted":
                errors.append({"table": table, "source_id": source_id, "error": "statut secret chiffré obligatoire"})
            try:
                safe_payload(row)
            except ValueError as error:
                errors.append({"table": table, "source_id": source_id, "error": exception_message(error)})
        if table == "teem_task":
            for row in rows:
                try:
                    normalize_task_deadline(row)
                except ValueError as error:
                    errors.append({"table": table, "source_id": row.get("id"), "error": exception_message(error)})
        elif table == "teem_event":
            for row in rows:
                try:
                    normalize_event_dates(row)
                except ValueError as error:
                    errors.append({"table": table, "source_id": row.get("id"), "error": exception_message(error)})
        elif table == "teem_transaction":
            for row in rows:
                try:
                    normalized_transaction(row)
                except ValueError as error:
                    errors.append({"table": table, "source_id": row.get("id"), "error": exception_message(error)})
    return errors


def source_id(row) -> str:
    value = row.get("id")
    if not isinstance(value, str) or not SOURCE_ID_RE.fullmatch(value) or value != value.lower():
        raise ValueError("identité source UUID invalide")
    return value


def validate_existing_native_link(env, table: str, archive_row, record, project, row, refs=None, normalized=None):
    expected_model = {
        "teem_task": "project.task",
        "teem_event": "event.event",
        "teem_transaction": "account.move",
    }[table]
    source = source_id(row)
    expected_payload = archive_payload(row, normalized, table)
    expected_secret_status = archive_status(row)
    if not archive_row or archive_row.company_id != env.company or archive_row.kind != KIND_BY_TABLE[table] or archive_row.odoo_model != expected_model or not archive_row.odoo_res_id:
        raise ValueError(f"archive {table}/{source} : modèle, type, société ou ID natif incohérent")
    if archive_row.secret_status != expected_secret_status or archive_row.payload != expected_payload or archive_row.payload_sha256 != sha256_payload(expected_payload):
        raise ValueError(f"archive {table}/{source} : payload, statut secret ou empreinte incohérents")
    if not record or not record.exists() or not record.kiveclair_teem_managed:
        raise ValueError(f"archive {table}/{source} : record natif non géré")
    metadata = record.kiveclair_teem_metadata if isinstance(record.kiveclair_teem_metadata, dict) else {}
    if metadata.get("source_id") != source:
        raise ValueError(f"archive {table}/{source} : identité native absente ou incohérente")
    if table == "teem_task":
        expected_stage = task_stage_name(row)
        expected_deadline = normalized["date_deadline"] if normalized else False
        expected_title = source_text(row.get("titre"), "titre") or f"Tâche Teem {source}"
        expected_detail = source_text(row.get("detail"), "detail")
        expected_deadline_value = native_date(record.date_deadline, "date_deadline")
        expected_description = html_description(expected_title, expected_detail, {"responsable source": source_text(row.get("responsable"), "responsable"), "statut source": source_text(row.get("statut"), "statut"), "date limite source": source_text(row.get("deadline"), "deadline"), "date limite normalisée": expected_deadline, "année inférée": normalized["year_inferred"] if normalized else False})
        if not project or record.project_id != project or record.project_id.company_id != env.company or native_text(record.name, "name") != expected_title or native_text(record.description, "description") != expected_description or expected_deadline_value != (expected_deadline or "") or record.priority != ("1" if row.get("urgent") else "0") or not record.stage_id or native_text(record.stage_id.name, "stage") != expected_stage:
            raise ValueError(f"archive {table}/{source} : champs natifs tâche incohérents")
        if metadata.get("responsable", "") != source_text(row.get("responsable"), "responsable") or metadata.get("statut", "") != source_text(row.get("statut"), "statut"):
            raise ValueError(f"archive {table}/{source} : metadata tâche incohérente")
    elif table == "teem_event":
        event_dates = normalized or normalize_event_dates(row)
        expected_description = html_description(row.get("sujet"), row.get("intervenant"), {"pôle source": row.get("pole"), "lieu source": row.get("lieu"), "statut source": row.get("statut"), "date source": row.get("date_str"), "durée inférée": event_dates["duration_inferred"], "fuseau supposé": event_dates["timezone_assumed"]})
        if record.company_id != env.company or native_text(record.name, "name") != (source_text(row.get("sujet"), "sujet") or f"Événement Teem {source}") or native_datetime(record.date_begin, "date_begin") != event_dates["date_begin"] or native_datetime(record.date_end, "date_end") != event_dates["date_end"] or native_text(record.description, "description") != expected_description:
            raise ValueError(f"archive {table}/{source} : champs natifs événement incohérents")
        if any(metadata.get(key, "") != source_text(row.get(source_key), source_key) for key, source_key in (("pole", "pole"), ("intervenant", "intervenant"), ("lieu", "lieu"), ("statut", "statut"))):
            raise ValueError(f"archive {table}/{source} : metadata événement incohérente")
    else:
        if record.company_id != env.company or native_text(record.ref, "ref") != f"TEEM/{source}" or record.state != "draft" or record.move_type != "entry":
            raise ValueError(f"archive {table}/{source} : écriture comptable hors périmètre")
        if not refs or not normalized or record.journal_id != refs["journal"] or refs["cash"].account_type != "asset_cash" or env.company not in refs["cash"].company_ids:
            raise ValueError(f"archive {table}/{source} : journal comptable incohérent")
        expected_narration = "\n".join([source_text(row.get("description"), "description"), *([f"Catégorie: {source_text(row.get('categorie'), 'categorie')}" ] if row.get("categorie") else []), *([f"Par: {source_text(row.get('par'), 'par')}" ] if row.get("par") else [])])
        if metadata.get("type") != normalized["type"] or metadata.get("categorie", "") != source_text(row.get("categorie"), "categorie") or metadata.get("par", "") != source_text(row.get("par"), "par") or native_text(record.narration, "narration") != expected_narration:
            raise ValueError(f"archive {table}/{source} : metadata ou narration comptable incohérente")
        if len(record.line_ids) != 2:
            raise ValueError(f"archive {table}/{source} : nombre de lignes comptables incohérent")
        expected_amount = Decimal(normalized["amount"])
        cash_account = refs["cash"].id
        other_account = refs["expense"].id if normalized["type"] == "debit" else refs["income"].id
        cash_lines = [line for line in record.line_ids if line.account_id.id == cash_account]
        other_lines = [line for line in record.line_ids if line.account_id.id == other_account]
        if len(cash_lines) != 1 or len(other_lines) != 1 or env.company not in other_lines[0].account_id.company_ids:
            raise ValueError(f"archive {table}/{source} : comptes comptables incohérents")
        cash_line, other_line = cash_lines[0], other_lines[0]
        allowed_other_types = {"income", "income_other"} if normalized["type"] == "credit" else {"expense", "expense_depreciation"}
        if other_line.account_id.account_type not in allowed_other_types:
            raise ValueError(f"archive {table}/{source} : type de compte métier incohérent")
        if normalized["type"] == "debit":
            valid_lines = native_amount(other_line.debit, "debit") == expected_amount and native_amount(cash_line.credit, "credit") == expected_amount and native_amount(other_line.credit, "credit") == Decimal("0") and native_amount(cash_line.debit, "debit") == Decimal("0")
        else:
            valid_lines = native_amount(cash_line.debit, "debit") == expected_amount and native_amount(other_line.credit, "credit") == expected_amount and native_amount(cash_line.credit, "credit") == Decimal("0") and native_amount(other_line.debit, "debit") == Decimal("0")
        if not valid_lines:
            raise ValueError(f"archive {table}/{source} : montants ou sens comptables incohérents")


def source_created_at(row):
    for key in ("created_at", "date_adhesion", "updated_at"):
        if row.get(key):
            return row[key]
    return False


def odoo_datetime(value):
    if not value:
        return False
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, date) and not isinstance(value, datetime):
        return value.isoformat()
    if not isinstance(value, str):
        raise ValueError("date source doit être une chaîne ou une date typée")
    text = value.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return text[:19].replace("T", " ")
    return parsed.strftime("%Y-%m-%d %H:%M:%S")


def archive_payload(row: dict, normalized: dict | None = None, source_table: str | None = None) -> dict:
    payload = safe_payload(row)
    migration = dict(normalized or {})
    migration.setdefault("projector", "local_teem_projector")
    migration.setdefault("format_version", 1)
    migration.setdefault("source_id", source_id(row))
    if source_table:
        migration.setdefault("source_table", source_table)
    migration.setdefault("mode", "historical")
    payload["_migration"] = migration
    assert_safe_payload(payload, allow_encrypted=row.get("secret_status") == "encrypted")
    return payload


def archive_status(row: dict) -> str:
    status = row.get("secret_status")
    if status == "encrypted":
        return status
    if status == "blocked_plaintext":
        raise ValueError("secret plaintext interdit")
    return "not_secret"


def validate_archive_payload_identity(table: str, source: str, payload: dict, secret_status: str, payload_sha: str, odoo_model: str | None, odoo_res_id: int | None):
    if not isinstance(payload, dict) or not isinstance(payload.get("_migration"), dict):
        raise ValueError(f"archive historique {table}/{source} sans marqueur _migration")
    migration = payload["_migration"]
    if (
        migration.get("projector") != "local_teem_projector"
        or migration.get("format_version") != 1
        or migration.get("mode") != "historical"
        or migration.get("source_table") != table
        or migration.get("source_id") != source
    ):
        raise ValueError(f"archive historique {table}/{source} avec marqueur _migration incohérent")
    payload_source_id = payload.get("sourceId") or payload.get("source_id") or payload.get("id")
    if payload_source_id != source:
        raise ValueError(f"archive {table}/{source} avec identité payload divergente")
    if secret_status in {"blocked_plaintext", "not_secret"}:
        assert_safe_payload(payload)
    if payload_sha != sha256_payload(payload):
        raise ValueError(f"archive {table}/{source} avec empreinte payload divergente")
    expected_native = {"teem_legacy_identity": "res.partner", "teem_task": "project.task", "teem_event": "event.event", "teem_transaction": "account.move"}.get(table)
    if expected_native and (odoo_model != expected_native or not odoo_res_id):
        raise ValueError(f"archive {table}/{source} sans lien natif exact")
    if not expected_native and (odoo_model or odoo_res_id):
        raise ValueError(f"archive archive-only {table}/{source} liée à un record natif")


def company_model(env, model_name: str):
    company = env.company
    model = env[model_name].sudo().with_context(
        allowed_company_ids=[company.id],
        force_company=company.id,
        **{
            RUNTIME_COMPANY_CONTEXT_KEY: company.id,
            RUNTIME_USER_COMPANY_CONTEXT_KEY: company.id,
        },
    )
    if model.env.company.id != company.id:
        raise ValueError("la société effective diverge de la société capturée")
    return model


def validate_archive_native_link(env, archive, values):
    model_name = values.get("odoo_model")
    expected_model = {
        "teem_legacy_identity": "res.partner",
        "teem_task": "project.task",
        "teem_event": "event.event",
        "teem_transaction": "account.move",
    }.get(values.get("source_table"))
    if expected_model:
        if model_name != expected_model or not values.get("odoo_res_id"):
            raise ValueError("archive historique liée sans modèle ou ID natif exact")
    elif model_name or values.get("odoo_res_id"):
        raise ValueError("archive-only historique liée à un record natif inattendu")
    if not expected_model:
        return
    company_id = env.company.id
    scoped = archive.with_context(
        allowed_company_ids=[company_id],
        force_company=company_id,
        _kiveclair_teem_api_company_id=company_id,
        _kiveclair_teem_user_company_id=company_id,
    )
    if isinstance(values.get("payload"), dict) and isinstance(values["payload"].get("_migration"), dict):
        scoped._validate_managed_native_identity(values)
    else:
        scoped._validate_runtime_link(values)


def validate_legacy_identity_archive_source(current, values):
    """Validate the immutable source side of a legacy identity promotion."""
    payload = current.payload if isinstance(current.payload, dict) else None
    expected = values.get("payload") if isinstance(values.get("payload"), dict) else None
    source = str(values.get("source_id") or "")
    current_source = (payload or {}).get("sourceId") or (payload or {}).get("source_id") or (payload or {}).get("id")
    migration = (payload or {}).get("_migration")
    if (
        values.get("source_table") != "teem_legacy_identity"
        or current.company_id.id != values.get("company_id")
        or current.source_table != "teem_legacy_identity"
        or current.source_id != source
        or current.kind != "profile"
        or current.secret_status != "not_secret"
        or current.odoo_model
        or current.odoo_res_id
        or not SOURCE_ID_RE.fullmatch(source)
        or not payload
        or not expected
        or current_source != source
        or current.payload_sha256 != sha256_payload(payload)
    ):
        raise ValueError("archive d'identité legacy non promouvable")
    if migration is not None and (
        not isinstance(migration, dict)
        or migration.get("projector") != "local_teem_projector"
        or migration.get("format_version") != 1
        or migration.get("mode") != "historical"
        or migration.get("source_table") != "teem_legacy_identity"
        or migration.get("source_id") != source
    ):
        raise ValueError("marqueur historique d'identité incohérent")
    for key in ("id", "membre_id"):
        if str(payload.get(key) or "") != str(expected.get(key) or ""):
            raise ValueError(f"champ d'identité legacy divergent: {key}")
    if normalize_email(payload.get("email")) != normalize_email(expected.get("email")):
        raise ValueError("email d'identité legacy divergent")
    if str(payload.get("name") or "").strip() != str(expected.get("name") or "").strip():
        raise ValueError("nom d'identité legacy divergent")


def validate_legacy_identity_archive_for_promotion(current, values):
    if values.get("odoo_model") != "res.partner" or not values.get("odoo_res_id"):
        raise ValueError("cible native d'identité absente ou invalide")
    validate_legacy_identity_archive_source(current, values)


def promote_legacy_identity_archive(archive, current, values):
    """Atomically bind a validated pre-migration identity archive to its partner."""
    validate_legacy_identity_archive_for_promotion(current, values)
    env = archive.env
    with runtime_mutation_guard(env.company.id):
        env.cr.execute(
            """
            UPDATE kiveclair_teem_archive
               SET odoo_model = %s,
                   odoo_res_id = %s,
                   payload = %s::jsonb,
                   payload_sha256 = %s,
                   last_seen_at = %s
             WHERE id = %s
               AND company_id = %s
               AND COALESCE(odoo_model, '') = ''
               AND COALESCE(odoo_res_id, 0) = 0
         RETURNING id
            """,
            (
                values["odoo_model"], values["odoo_res_id"],
                json.dumps(values["payload"], ensure_ascii=False), values["payload_sha256"],
                values["last_seen_at"], current.id, env.company.id,
            ),
        )
        promoted_id = env.cr.fetchone()
        if not promoted_id or promoted_id[0] != current.id:
            raise ValueError("promotion concurrente ou ambiguë de l'archive d'identité")
    env.invalidate_all()
    promoted = archive.browse(current.id).exists()
    if len(promoted) != 1:
        raise ValueError("archive d'identité promue introuvable")
    actual = {
        "source_table": promoted.source_table,
        "source_id": promoted.source_id,
        "company_id": promoted.company_id.id,
        "kind": promoted.kind,
        "odoo_model": promoted.odoo_model,
        "odoo_res_id": promoted.odoo_res_id,
        "payload": promoted.payload,
        "payload_sha256": promoted.payload_sha256,
        "secret_status": promoted.secret_status,
    }
    validate_archive_native_link(env, archive, actual)
    return promoted


def upsert_archive(archive, table: str, row: dict, odoo_model: str | None = None, odoo_res_id: int | None = None, normalized=None):
    env = archive.env
    payload = archive_payload(row, normalized, table)
    source = source_id(row)
    values = {
        "source_table": table,
        "source_id": source,
        "company_id": env.company.id,
        "kind": KIND_BY_TABLE.get(table, "other"),
        "odoo_model": odoo_model or False,
        "odoo_res_id": odoo_res_id or False,
        "payload": payload,
        "payload_sha256": sha256_payload(payload),
        "secret_status": archive_status(row),
        "source_created_at": odoo_datetime(source_created_at(row)),
        "last_seen_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"),
    }
    validate_archive_payload_identity(table, source, payload, values["secret_status"], values["payload_sha256"], odoo_model, odoo_res_id)
    validate_archive_native_link(env, archive, values)
    current = archive.search(
        [("company_id", "=", env.company.id), ("source_table", "=", table), ("source_id", "=", source)],
        limit=2,
    )
    if len(current) > 1:
        raise ValueError(f"plusieurs archives pour {table}/{source}")
    if odoo_model and odoo_res_id:
        duplicate_native = archive.search(
            [("company_id", "=", env.company.id), ("source_table", "=", table), ("odoo_model", "=", odoo_model), ("odoo_res_id", "=", odoo_res_id)],
            limit=2,
        )
        if any(row.id != current.id for row in duplicate_native):
            raise ValueError(f"record natif déjà lié à une autre archive pour {table}/{source}")
    if current:
        current = current[0]
        if not current.odoo_model and table == "teem_legacy_identity" and odoo_model == "res.partner" and odoo_res_id:
            return promote_legacy_identity_archive(archive, current, values), False
        if current.kind != values["kind"] or current.secret_status != values["secret_status"] or current.payload_sha256 != values["payload_sha256"] or current.payload != values["payload"]:
            raise ValueError(f"archive existante divergente pour {table}/{source}")
        if current.odoo_model and (current.odoo_model != (odoo_model or current.odoo_model) or current.odoo_res_id != (odoo_res_id or current.odoo_res_id)):
            raise ValueError(f"rebinding natif interdit pour {table}/{source}")
        if odoo_model and odoo_res_id and not current.odoo_model:
            raise ValueError(f"promotion native non autorisée pour {table}/{source}")
        with runtime_mutation_guard(env.company.id):
            current.write({"last_seen_at": values["last_seen_at"]})
        return current, False
    with runtime_mutation_guard(env.company.id):
        with runtime_archive_create_guard(RUNTIME_ARCHIVE_CREATE_TOKEN):
            return archive.create(values), True


def ensure_project(env, apply: bool):
    company = env.company
    model = company_model(env, "project.project")
    projects = model.search(
        [("name", "=", PROJECT_NAME), ("company_id", "in", [False, company.id])],
        order="id",
        limit=2,
    )
    if len(projects) > 1:
        raise ValueError("plusieurs projets Teem portent le même nom")
    project = projects[:1]
    if project and project.company_id and project.company_id.id != company.id:
        raise ValueError("le projet Teem appartient à une autre société")
    if project and not project.company_id:
        if apply:
            with runtime_mutation_guard(env.company.id):
                project.write({"company_id": env.company.id})
            if project.company_id.id != company.id:
                raise ValueError("le projet Teem n'est pas resté dans la société capturée")
        else:
            return project
    if project or not apply:
        return project
    with runtime_mutation_guard(env.company.id):
        project = model.create({"name": PROJECT_NAME, "company_id": company.id, "privacy_visibility": "employees"})
    if project.company_id.id != company.id:
        raise ValueError("le projet Teem créé est hors société")
    return project


def ensure_stage(env, name: str, apply: bool, project=None):
    model = company_model(env, "project.task.type")
    if not project:
        return model.browse()
    if project.company_id and project.company_id.id != env.company.id:
        raise ValueError("l'étape Teem est demandée pour un projet d'une autre société")
    stage = model.search([("name", "=", name), ("project_ids", "in", [project.id])], order="sequence,id", limit=2)
    if len(stage) > 1:
        raise ValueError(f"plusieurs étapes {name} pour le projet Teem")
    if stage or not apply:
        return stage
    with runtime_mutation_guard(env.company.id):
        return model.create({"name": name, "sequence": 50, "project_ids": [(4, project.id)]})


def ensure_partner(env, archive, row: dict, apply: bool):
    company = env.company
    model = company_model(env, "res.partner")
    source = source_id(row)
    email = normalize_email(row.get("email"))
    role = row.get("role") or "membre"
    status = row.get("statut") or "pending"
    comment = f"Membre Kiveclair source locale — rôle: {role}; statut: {status}."
    expected_metadata = {"source_id": source, "role": role, "statut": status}
    expected_name = row.get("nom") or email or f"Membre {row.get('id')}"
    managed_matches = model.search(
        [("company_id", "=", company.id), ("kiveclair_teem_managed", "=", True)],
    ).filtered(lambda candidate: isinstance(candidate.kiveclair_teem_metadata, dict) and candidate.kiveclair_teem_metadata.get("source_id") == source)
    if len(managed_matches) > 1:
        raise ValueError(f"plusieurs profils natifs portent l'identité {source}")
    provenance = model.browse()
    member_id = str(row.get("membre_id") or "")
    if member_id:
        member_archives = archive.search(
            [("source_table", "=", "membre"), ("source_id", "=", member_id)], limit=2,
        )
        if len(member_archives) > 1:
            raise ValueError(f"plusieurs archives membre pour le membre {member_id}")
        if len(member_archives) == 1 and member_archives.odoo_model == "res.partner" and member_archives.odoo_res_id:
            provenance = model.browse(member_archives.odoo_res_id).exists()
    email_matches = model.search([("email", "=", email)], order="id", limit=2) if email else model.browse()
    if len(email_matches) > 1:
        raise ValueError(f"plusieurs profils natifs portent l'email {email}")
    if provenance and email_matches and provenance.id != email_matches.id:
        raise ValueError(f"collision email/provenance pour {source}")
    partner = managed_matches[:1] or provenance[:1] or email_matches[:1]
    if partner:
        metadata = partner.kiveclair_teem_metadata if isinstance(partner.kiveclair_teem_metadata, dict) else {}
        if partner.company_id and partner.company_id.id != company.id:
            raise ValueError(f"profil natif existant hors société pour {source}")
        if partner.kiveclair_teem_managed and metadata != expected_metadata:
            raise ValueError(f"profil natif géré divergent pour {source}")
        if native_text(partner.name, "name") != native_text(expected_name, "nom"):
            raise ValueError(f"profil natif existant avec nom divergent pour {source}")
        if normalize_email(partner.email) != email:
            raise ValueError(f"profil natif existant avec email divergent pour {source}")
        if not apply:
            return partner
        with runtime_mutation_guard(company.id):
            partner.write(
                {
                    "company_id": company.id,
                    "comment": comment,
                    "kiveclair_teem_managed": True,
                    "kiveclair_teem_metadata": expected_metadata,
                }
            )
        if partner.company_id.id != company.id:
            raise ValueError("le partenaire Teem réutilisé est hors société")
        return partner
    if not apply:
        return model.browse()
    with runtime_mutation_guard(company.id):
        partner = model.create(
            {
                "name": expected_name,
                "email": email or False,
                "comment": comment,
                "company_type": "person",
                "is_company": False,
                "company_id": company.id,
                "kiveclair_teem_managed": True,
                "kiveclair_teem_metadata": expected_metadata,
            }
        )
    if partner.company_id.id != company.id:
        raise ValueError("le partenaire Teem créé est hors société")
    return partner


def canonical_profile_rows(tables: dict) -> list[dict]:
    """Use ``teem_legacy_identity`` as the single canonical profile source."""
    identities = tables.get("teem_legacy_identity", [])
    members = tables.get("membre", [])
    members_by_id = {str(row.get("id")): row for row in members if row.get("id") not in (None, "")}
    if len(members_by_id) != len(members):
        raise ValueError("identités membre locales dupliquées")
    used_member_ids = set()
    profiles = []
    for identity in identities:
        identity_id = source_id(identity)
        member_id = str(identity.get("membre_id") or "")
        member = members_by_id.get(member_id)
        if not member:
            raise ValueError(f"identité historique {identity_id} sans membre source exact")
        if member_id in used_member_ids:
            raise ValueError(f"plusieurs identités historiques pour le membre {member_id}")
        used_member_ids.add(member_id)
        member_email = normalize_email(member.get("email"))
        identity_email = normalize_email(identity.get("email"))
        if member_email and identity_email and member_email != identity_email:
            raise ValueError(f"email membre/identité divergent pour {identity_id}")
        profile = dict(member)
        profile.update(identity)
        profile.update({
            "id": identity_id,
            "membre_id": member_id,
            "nom": member.get("nom") or identity.get("name"),
            "email": identity.get("email") or member.get("email"),
            "role": member.get("role") or identity.get("legacy_role") or "membre",
            "statut": member.get("statut") or "approved",
        })
        profiles.append(profile)
    if len(used_member_ids) != len(members):
        raise ValueError("membre source sans identité historique canonique")
    return profiles


def get_accounting_refs(env):
    company = env.company
    journals = company_model(env, "account.journal")
    journal_candidates = journals.search(
        [("type", "in", ["bank", "cash"]), ("company_id", "=", company.id)], order="id"
    )
    valid_journals = journal_candidates.filtered(
        lambda candidate: candidate.default_account_id
        and company in candidate.default_account_id.company_ids
        and candidate.default_account_id.account_type == "asset_cash"
    )
    if len(valid_journals) != 1:
        raise ValueError("le journal bank/cash Teem doit être unique et posséder sa caisse exacte")
    journal = valid_journals[0]
    cash_account = journal.default_account_id
    accounts = company_model(env, "account.account")
    expense = accounts.search(
        [("code", "=", "600000"), ("account_type", "in", ["expense", "expense_depreciation"]), ("company_ids", "in", [company.id])], limit=2
    )
    income = accounts.search(
        [("code", "=", "450000"), ("account_type", "in", ["income", "income_other"]), ("company_ids", "in", [company.id])], limit=2
    )
    if len(expense) != 1 or len(income) != 1:
        raise ValueError("les comptes comptables exacts 600000/450000 sont obligatoires")
    expense, income = expense[0], income[0]
    if cash_account.account_type != "asset_cash" or expense.account_type not in {"expense", "expense_depreciation"} or income.account_type not in {"income", "income_other"}:
        raise ValueError("référentiel comptable incomplet: journal/caisse/charge/produit")
    return {"journal": journal, "cash": cash_account, "expense": expense, "income": income}


def project_profile(env, archive, row, apply: bool, stats):
    partner = ensure_partner(env, archive, row, apply)
    if apply:
        archive_row, created = upsert_archive(archive, "teem_legacy_identity", row, "res.partner", partner.id, None)
        stats["created" if created else "updated"] += 1
    else:
        source = source_id(row)
        payload = archive_payload(row, source_table="teem_legacy_identity")
        values = {
            "source_table": "teem_legacy_identity",
            "source_id": source,
            "company_id": env.company.id,
            "kind": "profile",
            "payload": payload,
            "payload_sha256": sha256_payload(payload),
            "secret_status": archive_status(row),
        }
        current = archive.search([
            ("company_id", "=", env.company.id),
            ("source_table", "=", "teem_legacy_identity"),
            ("source_id", "=", source),
        ], limit=2)
        if len(current) > 1:
            raise ValueError("plusieurs archives pour une identité historique")
        if current:
            if current.odoo_model or current.odoo_res_id:
                if not partner or len(partner) != 1:
                    raise ValueError("partenaire déjà lié mais introuvable ou ambigu")
                linked_values = dict(values, odoo_model="res.partner", odoo_res_id=partner.id)
                if current.payload != payload or current.payload_sha256 != values["payload_sha256"]:
                    raise ValueError("archive d'identité déjà liée mais divergente")
                validate_archive_native_link(env, archive, linked_values)
            else:
                validate_legacy_identity_archive_source(current, values)
        stats["planned"] += 1


def project_task(env, archive, project, row, apply: bool, stats):
    normalized = normalize_task_deadline(row)
    if not project:
        if apply:
            raise ValueError("le projet Teem exact est requis pour créer une tâche")
        stats["planned"] += 1
        stats["inferred_dates"] += int(normalized["year_inferred"])
        return
    stage_name = task_stage_name(row)
    stage = ensure_stage(env, stage_name, apply, project)
    model = company_model(env, "project.task")
    current_archive = archive.search(
        [("company_id", "=", env.company.id), ("source_table", "=", "teem_task"), ("source_id", "=", source_id(row))], limit=2
    )
    if len(current_archive) > 1:
        raise ValueError(f"plusieurs archives tâche pour {source_id(row)}")
    if current_archive:
        task = model.browse(current_archive.odoo_res_id).exists()
        validate_existing_native_link(env, "teem_task", current_archive, task, project, row, normalized=normalized)
    else:
        task = model.browse()
        candidates = model.search([("project_id.company_id", "=", env.company.id), ("kiveclair_teem_managed", "=", True)], limit=250).filtered(
            lambda candidate: (candidate.kiveclair_teem_metadata or {}).get("source_id") == source_id(row)
        )
        if len(candidates) > 1:
            raise ValueError(f"plusieurs tâches natives portent l'identité {source_id(row)}")
        if candidates:
            raise ValueError(f"tâche native sans archive pour {source_id(row)}; réconciliation requise")
    vals = {
        "name": row.get("titre") or f"Tâche Teem {source_id(row)}",
        "description": html_description(
            row.get("titre"),
            row.get("detail"),
            {
                "responsable source": row.get("responsable"),
                "statut source": row.get("statut"),
                "date limite source": row.get("deadline"),
                "date limite normalisée": normalized["date_deadline"],
                "année inférée": normalized["year_inferred"],
            },
        ),
        "date_deadline": normalized["date_deadline"],
        "priority": "1" if row.get("urgent") else "0",
        "kiveclair_teem_managed": True,
        "kiveclair_teem_metadata": {
            "responsable": row.get("responsable") or "",
            "source_id": source_id(row),
            "statut": row.get("statut") or "",
        },
    }
    if project:
        vals["project_id"] = project.id
    if stage:
        vals["stage_id"] = stage.id
    if apply:
        with runtime_mutation_guard(env.company.id):
            if task:
                task.write(vals)
            else:
                task = model.create(vals)
        upsert_archive(archive, "teem_task", row, "project.task", task.id, normalized)
        stats["updated" if current_archive and current_archive.odoo_res_id else "created"] += 1
    else:
        stats["planned"] += 1
        stats["inferred_dates"] += int(normalized["year_inferred"])


def project_event(env, archive, row, apply: bool, stats):
    normalized = normalize_event_dates(row)
    model = company_model(env, "event.event")
    current_archive = archive.search(
        [("company_id", "=", env.company.id), ("source_table", "=", "teem_event"), ("source_id", "=", source_id(row))], limit=2
    )
    if len(current_archive) > 1:
        raise ValueError(f"plusieurs archives événement pour {source_id(row)}")
    if current_archive:
        event = model.browse(current_archive.odoo_res_id).exists()
        validate_existing_native_link(env, "teem_event", current_archive, event, None, row, normalized=normalized)
    else:
        event = model.browse()
        candidates = model.search([("company_id", "=", env.company.id), ("kiveclair_teem_managed", "=", True)], limit=250).filtered(
            lambda candidate: (candidate.kiveclair_teem_metadata or {}).get("source_id") == source_id(row)
        )
        if len(candidates) > 1:
            raise ValueError(f"plusieurs événements natifs portent l'identité {source_id(row)}")
        if candidates:
            raise ValueError(f"événement natif sans archive pour {source_id(row)}; réconciliation requise")
    vals = {
        "name": row.get("sujet") or f"Événement Teem {source_id(row)}",
        "date_begin": normalized["date_begin"],
        "date_end": normalized["date_end"],
        "description": html_description(
            row.get("sujet"),
            row.get("intervenant"),
            {
                "pôle source": row.get("pole"),
                "lieu source": row.get("lieu"),
                "statut source": row.get("statut"),
                "date source": row.get("date_str"),
                "durée inférée": normalized["duration_inferred"],
                "fuseau supposé": normalized["timezone_assumed"],
            },
        ),
        "company_id": env.company.id,
        "kiveclair_teem_managed": True,
        "kiveclair_teem_metadata": {
            "pole": row.get("pole") or "",
            "intervenant": row.get("intervenant") or "",
            "lieu": row.get("lieu") or "",
            "statut": row.get("statut") or "",
            "source_id": source_id(row),
        },
    }
    if apply:
        with runtime_mutation_guard(env.company.id):
            if event:
                event.write(vals)
            else:
                event = model.create(vals)
        upsert_archive(archive, "teem_event", row, "event.event", event.id, normalized)
        stats["updated" if current_archive and current_archive.odoo_res_id else "created"] += 1
    else:
        stats["planned"] += 1
        stats["inferred_dates"] += int(normalized["year_inferred"])


def project_transaction(env, archive, refs, row, apply: bool, stats):
    normalized = normalized_transaction(row)
    model = company_model(env, "account.move")
    if not refs or refs["cash"].account_type != "asset_cash" or env.company not in refs["cash"].company_ids or env.company not in refs["expense"].company_ids or env.company not in refs["income"].company_ids:
        raise ValueError("référentiel comptable absent ou hors société")
    current_archive = archive.search(
        [("company_id", "=", env.company.id), ("source_table", "=", "teem_transaction"), ("source_id", "=", source_id(row))], limit=2
    )
    if len(current_archive) > 1:
        raise ValueError(f"plusieurs archives transaction pour {source_id(row)}")
    if current_archive:
        move = model.browse(current_archive.odoo_res_id).exists()
        validate_existing_native_link(env, "teem_transaction", current_archive, move, None, row, refs=refs, normalized=normalized)
    else:
        move = model.browse()
        candidates = model.search([("company_id", "=", env.company.id), ("kiveclair_teem_managed", "=", True)], limit=250).filtered(
            lambda candidate: isinstance(candidate.kiveclair_teem_metadata, dict) and candidate.kiveclair_teem_metadata.get("source_id") == source_id(row)
            or candidate.ref == f"TEEM/{source_id(row)}"
        )
        if candidates:
            raise ValueError(f"écriture native sans archive pour {source_id(row)}; réconciliation requise")
    amount = Decimal(normalized["amount"])
    debit_account = refs["expense"] if normalized["type"] == "debit" else refs["cash"]
    credit_account = refs["cash"] if normalized["type"] == "debit" else refs["income"]
    line_name = source_text(row.get("description"), "description") or f"Transaction Teem {source_id(row)}"
    narration_parts = [line_name]
    if source_text(row.get("categorie"), "categorie"):
        narration_parts.append(f"Catégorie: {source_text(row.get('categorie'), 'categorie')}")
    if source_text(row.get("par"), "par"):
        narration_parts.append(f"Par: {source_text(row.get('par'), 'par')}")
    vals = {
        "move_type": "entry",
        "date": normalized["date"],
        "ref": f"TEEM/{source_id(row)}",
        "journal_id": refs["journal"].id,
        "company_id": env.company.id,
        "narration": "\n".join(narration_parts),
        "kiveclair_teem_managed": True,
        "kiveclair_teem_metadata": {"source_id": source_id(row), "type": row.get("type") or "", "categorie": row.get("categorie") or "", "par": row.get("par") or ""},
        "line_ids": [
            (0, 0, {"name": line_name, "account_id": debit_account.id, "debit": float(amount), "credit": 0.0}),
            (0, 0, {"name": line_name, "account_id": credit_account.id, "debit": 0.0, "credit": float(amount)}),
        ],
    }
    if apply:
        if move and move.state == "posted":
            raise ValueError(f"écriture Odoo déjà postée pour {source_id(row)}; mutation interdite")
        if move:
            existing_debit = sum((native_amount(value, "debit") for value in move.line_ids.mapped("debit")), Decimal("0"))
            existing_credit = sum((native_amount(value, "credit") for value in move.line_ids.mapped("credit")), Decimal("0"))
            expected = amount
            if len(move.line_ids) != 2 or existing_debit != existing_credit or existing_debit != expected:
                raise ValueError(
                    f"écriture existante incohérente pour {source_id(row)}: "
                    f"lignes={len(move.line_ids)}, debit={existing_debit}, credit={existing_credit}, attendu={expected}"
                )
        else:
            with runtime_mutation_guard(env.company.id):
                move = model.create(vals)
        archive._validate_existing_move(move, archive_payload(row, normalized, "teem_transaction"), source_id(row))
        upsert_archive(archive, "teem_transaction", row, "account.move", move.id, normalized)
        stats["updated" if current_archive and current_archive.odoo_res_id else "created"] += 1
        stats["total_amount"] = format(Decimal(stats["total_amount"]) + amount, "f")
    else:
        stats["planned"] += 1
        stats["total_amount"] = format(Decimal(stats["total_amount"]) + amount, "f")
        stats["balanced_moves"] += 1


def archive_only(env, archive, table: str, rows: list[dict], apply: bool, stats):
    for row in rows:
        if apply:
            current, created = upsert_archive(archive, table, row)
            stats["created" if created else "updated"] += 1
        else:
            payload = archive_payload(row, source_table=table)
            source = source_id(row)
            status = archive_status(row)
            if table in SECRET_TABLES and status != "encrypted":
                raise ValueError(f"archive historique sensible {table}/{source} non chiffrée")
            payload_sha = sha256_payload(payload)
            validate_archive_payload_identity(table, source, payload, status, payload_sha, None, None)
            expected = archive.search([("company_id", "=", env.company.id), ("source_table", "=", table), ("source_id", "=", source)], limit=2)
            if len(expected) > 1:
                raise ValueError(f"plusieurs archives {table}/{source}")
            if expected and (expected.kind != KIND_BY_TABLE.get(table, "other") or expected.secret_status != status or expected.payload_sha256 != payload_sha or expected.payload != payload):
                raise ValueError(f"archive existante divergente pour {table}/{source}")
            stats["planned"] += 1


def run(env, bundle_path: str, apply: bool = False):
    bundle = load_bundle(bundle_path)
    validation_errors = validate_bundle(bundle)
    if validation_errors:
        raise ValueError(json.dumps({"validation_errors": validation_errors}, ensure_ascii=False))

    tables = bundle.get("tables", {})
    archive = company_model(env, ARCHIVE_MODEL)
    project = ensure_project(env, apply) if tables.get("teem_task") else None
    refs = get_accounting_refs(env) if tables.get("teem_transaction") else None
    stats = OrderedDict()

    if tables.get("membre") and not tables.get("teem_legacy_identity"):
        raise ValueError("la table membre ne peut pas remplacer teem_legacy_identity")
    canonical_profiles = canonical_profile_rows(tables) if tables.get("teem_legacy_identity") else []
    for row in canonical_profiles:
        stats.setdefault("teem_legacy_identity", {"planned": 0, "created": 0, "updated": 0})
        project_profile(env, archive, row, apply, stats["teem_legacy_identity"])

    for row in tables.get("teem_task", []):
        stats.setdefault("teem_task", {"planned": 0, "created": 0, "updated": 0, "inferred_dates": 0})
        project_task(env, archive, project, row, apply, stats["teem_task"])

    for row in tables.get("teem_event", []):
        stats.setdefault("teem_event", {"planned": 0, "created": 0, "updated": 0, "inferred_dates": 0})
        project_event(env, archive, row, apply, stats["teem_event"])

    for row in tables.get("teem_transaction", []):
        stats.setdefault("teem_transaction", {"planned": 0, "created": 0, "updated": 0, "total_amount": "0", "balanced_moves": 0})
        project_transaction(env, archive, refs, row, apply, stats["teem_transaction"])

    for table, rows in tables.items():
        if table in {"membre", "teem_legacy_identity", "teem_task", "teem_event", "teem_transaction"}:
            continue
        stats.setdefault(table, {"planned": 0, "created": 0, "updated": 0})
        archive_only(env, archive, table, rows, apply, stats[table])

    return {
        "mode": "apply" if apply else "dry-run",
        "target_database": env.cr.dbname,
        "project": project.id if project else PROJECT_NAME,
        "accounting_policy": {
            "applicable": bool(refs),
            "journal": refs["journal"].display_name if refs else None,
            "expense_account": refs["expense"].code if refs else None,
            "income_account": refs["income"].code if refs else None,
            "posted": False,
        },
        "tables": stats,
        "archive_count": archive.search_count([]),
    }
