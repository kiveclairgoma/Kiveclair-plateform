"""Odoo-shell projector for a local Teem export bundle.

The script is executed inside Odoo 19 with ``env`` available. It is designed
for a single transaction: callers commit only after the complete run succeeds.
"""

from __future__ import annotations

import json
import os
from collections import OrderedDict
from datetime import datetime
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

PROJECT_NAME = "Kiveclair — Teem historique"
ARCHIVE_MODEL = "kiveclair.teem.archive"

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
    for table, rows in tables.items():
        seen = set()
        for row in rows:
            source_id = row.get("id")
            if source_id in (None, ""):
                errors.append({"table": table, "error": "id source absent"})
            elif str(source_id) in seen:
                errors.append({"table": table, "source_id": source_id, "error": "id source dupliqué"})
            else:
                seen.add(str(source_id))
            if row.get("secret_status") == "blocked_plaintext" and table in {"teem_vault_entry", "teem_google_token"}:
                errors.append({"table": table, "source_id": source_id, "error": "enveloppe secrète chiffrée invalide"})
        if table == "teem_task":
            for row in rows:
                try:
                    normalize_task_deadline(row)
                except ValueError as error:
                    errors.append({"table": table, "source_id": row.get("id"), "error": str(error)})
        elif table == "teem_event":
            for row in rows:
                try:
                    normalize_event_dates(row)
                except ValueError as error:
                    errors.append({"table": table, "source_id": row.get("id"), "error": str(error)})
        elif table == "teem_transaction":
            for row in rows:
                try:
                    normalized_transaction(row)
                except ValueError as error:
                    errors.append({"table": table, "source_id": row.get("id"), "error": str(error)})
    return errors


def source_id(row) -> str:
    return str(row.get("id"))


def source_created_at(row):
    for key in ("created_at", "date_adhesion", "updated_at"):
        if row.get(key):
            return row[key]
    return False


def odoo_datetime(value):
    if not value:
        return False
    text = str(value).replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return str(value)[:19].replace("T", " ")
    return parsed.strftime("%Y-%m-%d %H:%M:%S")


def archive_payload(row: dict, normalized: dict | None = None) -> dict:
    payload = dict(row)
    if normalized:
        payload["_migration"] = normalized
    return payload


def archive_status(row: dict) -> str:
    status = row.get("secret_status")
    if status in {"encrypted", "blocked_plaintext"}:
        return status
    return "not_secret"


def upsert_archive(archive, table: str, row: dict, odoo_model: str | None = None, odoo_res_id: int | None = None, normalized=None):
    payload = archive_payload(row, normalized)
    values = {
        "source_table": table,
        "source_id": source_id(row),
        "kind": KIND_BY_TABLE.get(table, "other"),
        "odoo_model": odoo_model or False,
        "odoo_res_id": odoo_res_id or False,
        "payload": payload,
        "payload_sha256": sha256_payload(payload),
        "secret_status": archive_status(row),
        "source_created_at": odoo_datetime(source_created_at(row)),
        "last_seen_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"),
    }
    current = archive.search(
        [("source_table", "=", table), ("source_id", "=", source_id(row))],
        limit=1,
    )
    if current:
        current.write(values)
        return current, False
    return archive.create(values), True


def ensure_project(env, apply: bool):
    model = env["project.project"].sudo()
    project = model.search([("name", "=", PROJECT_NAME)], order="id", limit=1)
    if project or not apply:
        return project
    return model.create({"name": PROJECT_NAME, "privacy_visibility": "employees"})


def ensure_stage(env, name: str, apply: bool):
    model = env["project.task.type"].sudo()
    stage = model.search([("name", "=", name)], order="sequence,id", limit=1)
    if stage or not apply:
        return stage
    return model.create({"name": name, "sequence": 50})


def ensure_partner(env, row: dict, apply: bool):
    model = env["res.partner"].sudo()
    email = normalize_email(row.get("email"))
    partner = model.search([("email", "=", email)], order="id", limit=1) if email else model.browse()
    if partner or not apply:
        return partner
    role = row.get("role") or "membre"
    status = row.get("statut") or "pending"
    comment = f"Membre Kiveclair source locale — rôle: {role}; statut: {status}."
    return model.create(
        {
            "name": row.get("nom") or email or f"Membre {row.get('id')}",
            "email": email or False,
            "comment": comment,
            "company_type": "person",
            "is_company": False,
        }
    )


def get_accounting_refs(env):
    company = env.company
    journals = env["account.journal"].sudo()
    journal = journals.search([("type", "=", "bank"), ("company_id", "=", company.id)], order="id", limit=1)
    if not journal:
        journal = journals.search([("type", "=", "cash"), ("company_id", "=", company.id)], order="id", limit=1)
    if not journal:
        raise ValueError("aucun journal principal bank/cash dans la société Odoo")
    cash_account = journal.default_account_id
    if not cash_account:
        cash_account = env["account.account"].sudo().search(
            [("account_type", "=", "asset_cash"), ("company_ids", "in", company.id)], order="code", limit=1
        )
    expense = env["account.account"].sudo().search(
        [("code", "=", "600000"), ("company_ids", "in", company.id)], limit=1
    )
    if not expense:
        expense = env["account.account"].sudo().search(
            [("account_type", "=", "expense"), ("company_ids", "in", company.id)], order="code", limit=1
        )
    income = env["account.account"].sudo().search(
        [("code", "=", "450000"), ("company_ids", "in", company.id)], limit=1
    )
    if not income:
        income = env["account.account"].sudo().search(
            [("account_type", "in", ["income", "income_other"]), ("company_ids", "in", company.id)], order="code", limit=1
        )
    if not cash_account or not expense or not income:
        raise ValueError("référentiel comptable incomplet: journal/caisse/charge/produit")
    return {"journal": journal, "cash": cash_account, "expense": expense, "income": income}


def project_profile(env, archive, row, apply: bool, stats):
    partner = ensure_partner(env, row, apply)
    if apply:
        archive_row, created = upsert_archive(archive, "membre", row, "res.partner", partner.id, None)
        stats["created" if created else "updated"] += 1
    else:
        stats["planned"] += 1


def project_task(env, archive, project, row, apply: bool, stats):
    normalized = normalize_task_deadline(row)
    stage_name = task_stage_name(row)
    stage = ensure_stage(env, stage_name, apply)
    model = env["project.task"].sudo()
    current_archive = archive.search(
        [("source_table", "=", "teem_task"), ("source_id", "=", source_id(row))], limit=1
    )
    task = model.browse(current_archive.odoo_res_id) if current_archive and current_archive.odoo_res_id else model.browse()
    if task and not task.exists():
        task = model.browse()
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
    model = env["event.event"].sudo()
    current_archive = archive.search(
        [("source_table", "=", "teem_event"), ("source_id", "=", source_id(row))], limit=1
    )
    event = model.browse(current_archive.odoo_res_id) if current_archive and current_archive.odoo_res_id else model.browse()
    if event and not event.exists():
        event = model.browse()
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
    model = env["account.move"].sudo()
    current_archive = archive.search(
        [("source_table", "=", "teem_transaction"), ("source_id", "=", source_id(row))], limit=1
    )
    move = model.browse(current_archive.odoo_res_id) if current_archive and current_archive.odoo_res_id else model.browse()
    if move and not move.exists():
        move = model.browse()
    amount = Decimal(normalized["amount"])
    debit_account = refs["expense"] if refs and normalized["type"] == "debit" else refs["cash"] if refs else None
    credit_account = refs["cash"] if refs and normalized["type"] == "debit" else refs["income"] if refs else None
    line_name = row.get("description") or f"Transaction Teem {source_id(row)}"
    vals = {
        "move_type": "entry",
        "date": normalized["date"],
        "ref": f"TEEM/{source_id(row)}",
        "journal_id": refs["journal"].id,
        "narration": html_description(
            "Transaction Teem",
            row.get("description"),
            {"type source": row.get("type"), "catégorie": row.get("categorie"), "par": row.get("par")},
        ),
        "kiveclair_teem_managed": True,
        "kiveclair_teem_metadata": {"source_id": source_id(row), "type": row.get("type") or ""},
        "line_ids": [
            (0, 0, {"name": line_name, "account_id": debit_account.id if debit_account else False, "debit": float(amount), "credit": 0.0}),
            (0, 0, {"name": line_name, "account_id": credit_account.id if credit_account else False, "debit": 0.0, "credit": float(amount)}),
        ],
    }
    if apply:
        if move and move.state == "posted":
            raise ValueError(f"écriture Odoo déjà postée pour {source_id(row)}; mutation interdite")
        if move:
            existing_debit = round(sum(move.line_ids.mapped("debit")), 2)
            existing_credit = round(sum(move.line_ids.mapped("credit")), 2)
            expected = float(amount)
            if len(move.line_ids) != 2 or existing_debit != existing_credit or existing_debit != expected:
                raise ValueError(
                    f"écriture existante incohérente pour {source_id(row)}: "
                    f"lignes={len(move.line_ids)}, debit={existing_debit}, credit={existing_credit}, attendu={expected}"
                )
        else:
            move = model.create(vals)
        upsert_archive(archive, "teem_transaction", row, "account.move", move.id, normalized)
        stats["updated" if current_archive and current_archive.odoo_res_id else "created"] += 1
        stats["total_amount"] = str(Decimal(stats["total_amount"]) + amount)
    else:
        stats["planned"] += 1
        stats["total_amount"] = str(Decimal(stats["total_amount"]) + amount)
        stats["balanced_moves"] += 1


def archive_only(env, archive, table: str, rows: list[dict], apply: bool, stats):
    for row in rows:
        if apply:
            current, created = upsert_archive(archive, table, row)
            stats["created" if created else "updated"] += 1
        else:
            stats["planned"] += 1


def run(env, bundle_path: str, apply: bool = False):
    bundle = load_bundle(bundle_path)
    validation_errors = validate_bundle(bundle)
    if validation_errors:
        raise ValueError(json.dumps({"validation_errors": validation_errors}, ensure_ascii=False))

    tables = bundle.get("tables", {})
    archive = env[ARCHIVE_MODEL].sudo()
    project = ensure_project(env, apply)
    refs = get_accounting_refs(env) if apply else None
    stats = OrderedDict()

    for row in tables.get("membre", []):
        stats.setdefault("membre", {"planned": 0, "created": 0, "updated": 0})
        project_profile(env, archive, row, apply, stats["membre"])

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
        if table in {"membre", "teem_task", "teem_event", "teem_transaction"}:
            continue
        stats.setdefault(table, {"planned": 0, "created": 0, "updated": 0})
        archive_only(env, archive, table, rows, apply, stats[table])

    return {
        "mode": "apply" if apply else "dry-run",
        "target_database": env.cr.dbname,
        "project": project.id if project else PROJECT_NAME,
        "accounting_policy": {
            "journal": refs["journal"].display_name if refs else "principal bank/cash à vérifier à l'apply",
            "expense_account": refs["expense"].code if refs else "600000 ou première charge",
            "income_account": refs["income"].code if refs else "450000 ou premier produit",
            "posted": False,
        },
        "tables": stats,
        "archive_count": archive.search_count([]),
    }
