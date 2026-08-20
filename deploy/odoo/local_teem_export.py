#!/usr/bin/env python3
"""Extract the local Kiveclair Teem tables and produce a safe dry-run bundle.

This script talks only to the local Dokploy PostgreSQL container through psql.
It never exports password hashes or sessions and never prints row contents.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from collections import OrderedDict
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

from local_teem_mapping import (
    SECRET_KEY_RE,
    decimal_amount,
    normalize_email,
    normalize_event_dates,
    normalize_task_deadline,
    normalized_transaction,
    parse_historical_date,
    redact_payload,
    sha256_payload,
)

SOURCE_CONTAINER = os.environ.get("KIVECLAIR_SOURCE_CONTAINER", "kiveclair-3n3pks-postgres-1")
SOURCE_DB = os.environ.get("KIVECLAIR_SOURCE_DB", "kiveclair")
SOURCE_USER = os.environ.get("KIVECLAIR_SOURCE_USER", "kiveclair")
DEFAULT_BUNDLE = "/var/backups/kiveclair/odoo-migration/local-teem-bundle.json"

# Only columns declared here are exported. In particular, account.password_hash
# and all session identifiers are deliberately absent.
TABLE_COLUMNS = OrderedDict(
    [
        (
            "membre",
            ["id", "nom", "email", "bio", "poles", "badges", "role", "date_adhesion", "statut"],
        ),
        ("account", ["id", "membre_id", "email", "created_at"]),
        (
            "teem_legacy_identity",
            ["id", "membre_id", "email", "legacy_role", "name", "initials", "title", "created_at", "imported_at"],
        ),
        (
            "teem_task",
            ["id", "titre", "detail", "responsable", "deadline", "urgent", "statut", "created_at", "created_by"],
        ),
        (
            "teem_event",
            ["id", "date_str", "pole", "sujet", "intervenant", "lieu", "statut", "month_key", "created_at", "created_by"],
        ),
        (
            "teem_transaction",
            ["id", "date_str", "description", "montant", "type", "categorie", "par", "created_at", "created_by"],
        ),
        (
            "teem_swap",
            ["id", "date_str", "btc_amount", "usdt_amount", "par", "created_at", "created_by"],
        ),
        ("teem_setting", ["id", "key", "value", "updated_at"]),
        (
            "teem_vault_entry",
            ["id", "name", "username", "type", "access_roles", "ciphertext", "iv", "auth_tag", "created_at"],
        ),
        (
            "teem_document",
            ["id", "title", "category", "file_path", "file_name", "visible_to", "uploaded_by", "created_at"],
        ),
        ("teem_signed_document", ["id", "title", "file_path", "created_at", "created_by"]),
        ("teem_invitation", ["id", "email", "role", "title", "created_at"]),
        ("teem_proposition", ["id", "titre", "description", "statut", "created_at", "created_by"]),
        ("teem_comment", ["id", "entity_type", "entity_id", "content", "created_at", "created_by"]),
        (
            "teem_google_token",
            [
                "id",
                "user_id",
                "access_token_ciphertext",
                "access_token_iv",
                "access_token_auth_tag",
                "refresh_token_ciphertext",
                "refresh_token_iv",
                "refresh_token_auth_tag",
                "expiry_date",
                "created_at",
            ],
        ),
    ]
)
EXCLUDED_TABLES = {
    "session": "sessions incompatibles non migrées",
    "role_assignment": "RBAC local à identifiants entiers, conservé dans PostgreSQL",
}


def run_psql(sql: str) -> list[dict]:
    command = [
        "docker",
        "exec",
        SOURCE_CONTAINER,
        "psql",
        "-X",
        "-At",
        "-P",
        "pager=off",
        "-U",
        SOURCE_USER,
        "-d",
        SOURCE_DB,
        "-c",
        sql,
    ]
    result = subprocess.run(command, text=True, capture_output=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"lecture source PostgreSQL échouée: {result.stderr.strip()[:300]}")
    rows = []
    for line in result.stdout.splitlines():
        if not line.strip():
            continue
        try:
            rows.append(json.loads(line))
        except json.JSONDecodeError as error:
            raise RuntimeError("réponse JSON source invalide") from error
    return rows


def table_rows(table: str, columns: list[str]) -> list[dict]:
    quoted_columns = ", ".join(f'"{column}"' for column in columns)
    sql = (
        f'SELECT row_to_json(source_row)::text FROM '
        f'(SELECT {quoted_columns} FROM "{table}" ORDER BY "{columns[0]}") AS source_row;'
    )
    return run_psql(sql)


def table_count(table: str) -> int:
    rows = run_psql(f'SELECT row_to_json(source_row)::text FROM (SELECT count(*) AS count FROM "{table}") AS source_row;')
    return int(rows[0]["count"]) if rows else 0


def is_sensitive_setting(key: str) -> bool:
    normalized = str(key or "").lower()
    return bool(SECRET_KEY_RE.search(normalized) or normalized.startswith("telegram.identity."))


def sanitize_row(table: str, row: dict) -> tuple[dict, str]:
    if table == "teem_setting" and is_sensitive_setting(row.get("key")):
        value = str(row.get("value") or "")
        return (
            {
                "id": row.get("id"),
                "key": row.get("key"),
                "value": "[REDACTED]",
                "value_sha256": hashlib.sha256(value.encode("utf-8")).hexdigest(),
                "value_length": len(value),
                "updated_at": row.get("updated_at"),
                "secret_status": "blocked_plaintext",
            },
            "blocked_plaintext",
        )

    if table == "teem_vault_entry":
        required = ("ciphertext", "iv", "auth_tag")
        if any(not row.get(key) for key in required):
            return ({"id": row.get("id"), "secret_status": "blocked_plaintext"}, "blocked_plaintext")
        output = dict(row)
        output["secret_status"] = "encrypted"
        return output, "encrypted"

    if table == "teem_google_token":
        required = ("access_token_ciphertext", "access_token_iv", "access_token_auth_tag")
        if any(not row.get(key) for key in required):
            return ({"id": row.get("id"), "secret_status": "blocked_plaintext"}, "blocked_plaintext")
        output = dict(row)
        output["secret_status"] = "encrypted"
        return output, "encrypted"

    output, redacted = redact_payload(row)
    return output, "blocked_plaintext" if redacted else "not_secret"


def parse_source() -> tuple[dict, dict]:
    tables = OrderedDict()
    source_counts = OrderedDict()
    secret_stats = {"encrypted": 0, "blocked_plaintext": 0}
    errors = []

    for table, columns in TABLE_COLUMNS.items():
        try:
            rows = table_rows(table, columns)
        except RuntimeError as error:
            errors.append({"table": table, "error": str(error)})
            continue
        source_counts[table] = len(rows)
        sanitized_rows = []
        for row in rows:
            sanitized, secret_status = sanitize_row(table, row)
            sanitized_rows.append(sanitized)
            if secret_status in secret_stats:
                secret_stats[secret_status] += 1
        tables[table] = sanitized_rows

    excluded_counts = {}
    for table, reason in EXCLUDED_TABLES.items():
        try:
            excluded_counts[table] = {"count": table_count(table), "reason": reason}
        except RuntimeError as error:
            errors.append({"table": table, "error": str(error)})

    bundle = {
        "format_version": 1,
        "source": {"kind": "local-postgresql", "container": SOURCE_CONTAINER, "database": SOURCE_DB},
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "tables": tables,
        "source_counts": source_counts,
        "excluded": excluded_counts,
        "secret_stats": secret_stats,
        "errors": errors,
    }
    return bundle, build_report(bundle)


def build_report(bundle: dict) -> dict:
    tables = bundle.get("tables", {})
    errors = list(bundle.get("errors", []))
    report_tables = OrderedDict()
    total_valid = 0
    total_rejected = 0
    inferred_dates = 0

    for table, rows in tables.items():
        valid = len(rows)
        rejected = 0
        table_inferred = 0
        if table == "teem_task":
            for row in rows:
                try:
                    normalized = normalize_task_deadline(row)
                    table_inferred += int(normalized["year_inferred"])
                except ValueError as error:
                    rejected += 1
                    errors.append({"table": table, "source_id": row.get("id"), "error": str(error)})
        elif table == "teem_event":
            for row in rows:
                try:
                    normalized = normalize_event_dates(row)
                    table_inferred += int(normalized["year_inferred"])
                except ValueError as error:
                    rejected += 1
                    errors.append({"table": table, "source_id": row.get("id"), "error": str(error)})
        elif table == "teem_transaction":
            for row in rows:
                try:
                    normalized_transaction(row)
                except ValueError as error:
                    rejected += 1
                    errors.append({"table": table, "source_id": row.get("id"), "error": str(error)})
        inferred_dates += table_inferred
        total_valid += valid - rejected
        total_rejected += rejected
        native = {
            "membre": "res.partner",
            "teem_task": "project.task",
            "teem_event": "event.event",
            "teem_transaction": "account.move (draft)",
        }.get(table, "kiveclair.teem.archive")
        report_tables[table] = {
            "source": len(rows),
            "valid": valid - rejected,
            "rejected": rejected,
            "destination": native,
            "inferred_dates": table_inferred,
        }

    identities = tables.get("teem_legacy_identity", [])
    members = tables.get("membre", [])
    member_emails = {normalize_email(row.get("email")) for row in members if row.get("email")}
    identity_matches = sum(1 for row in identities if normalize_email(row.get("email")) in member_emails)
    responsible_names = {
        str(row.get("nom") or "").strip().lower() for row in members
    } | {
        str(row.get("name") or "").strip().lower() for row in identities
    }
    responsible_tokens = {
        name.split()[0]
        for name in responsible_names
        if name.split()
    }
    unmatched_responsibles = sorted(
        {
            str(row.get("responsable") or "").strip()
            for row in tables.get("teem_task", [])
            if row.get("responsable")
            and str(row.get("responsable")).strip().lower() not in responsible_names
            and str(row.get("responsable")).strip().lower() not in responsible_tokens
        }
    )
    transaction_totals = {}
    for row in tables.get("teem_transaction", []):
        kind = str(row.get("type") or "").lower()
        try:
            amount = decimal_amount(row.get("montant"))
        except ValueError:
            continue
        transaction_totals[kind] = str(Decimal(transaction_totals.get(kind, "0")) + amount)

    quarantined_settings = sum(
        1
        for row in tables.get("teem_setting", [])
        if row.get("secret_status") == "blocked_plaintext"
    )
    hard_secret_rows = sum(
        1
        for table, rows in tables.items()
        if table != "teem_setting"
        for row in rows
        if row.get("secret_status") == "blocked_plaintext"
    )

    return {
        "mode": "dry-run",
        "source": bundle.get("source"),
        "exported_at": bundle.get("exported_at"),
        "tables": report_tables,
        "profiles": {
            "members": len(members),
            "legacy_identities": len(identities),
            "identity_member_email_matches": identity_matches,
        },
        "tasks": {"responsible_names_not_resolved": unmatched_responsibles},
        "transactions": {
            "totals_by_type": transaction_totals,
            "every_valid_row_becomes_two_balanced_draft_lines": True,
            "journal_policy": "principal bank journal; debit=expense→bank, credit=bank→income",
            "posted_automatically": False,
            "currency_policy": "devise de la société Odoo; devise source absente",
        },
        "dates": {"inferred_years": inferred_dates, "event_default_duration": "1h", "event_timezone": "Africa/Goma"},
        "secrets": bundle.get("secret_stats", {}),
        "quarantine": {
            "sensitive_settings_without_value": quarantined_settings,
            "hard_secret_rows": hard_secret_rows,
        },
        "excluded": bundle.get("excluded", {}),
        "valid_rows": total_valid,
        "rejected_rows": total_rejected,
        "errors": errors,
        "apply_allowed": not errors and hard_secret_rows == 0,
    }


def write_json(path: str, payload: dict):
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chmod(temporary, 0o600)
    temporary.replace(target)
    os.chmod(target, 0o600)


def main() -> int:
    parser = argparse.ArgumentParser(description="Dry-run local PostgreSQL Kiveclair -> Odoo")
    parser.add_argument("--bundle", default=DEFAULT_BUNDLE)
    args = parser.parse_args()
    try:
        bundle, report = parse_source()
        write_json(args.bundle, bundle)
        print(json.dumps({**report, "bundle": {"path": args.bundle, "mode": "root-only"}}, ensure_ascii=False, indent=2))
        return 0 if report["apply_allowed"] else 2
    except Exception as error:
        print(json.dumps({"mode": "dry-run", "ok": False, "error": str(error)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
