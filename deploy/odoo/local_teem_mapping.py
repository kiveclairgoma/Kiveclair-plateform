"""Shared, deterministic mapping helpers for the local Teem -> Odoo migration."""

from __future__ import annotations

import hashlib
import html
import json
import re
import unicodedata
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

MONTHS = {
    "janvier": 1,
    "janv": 1,
    "fevrier": 2,
    "fevr": 2,
    "février": 2,
    "fev": 2,
    "mars": 3,
    "avril": 4,
    "avr": 4,
    "mai": 5,
    "juin": 6,
    "juillet": 7,
    "juil": 7,
    "aout": 8,
    "août": 8,
    "septembre": 9,
    "sept": 9,
    "octobre": 10,
    "oct": 10,
    "novembre": 11,
    "nov": 11,
    "decembre": 12,
    "décembre": 12,
    "dec": 12,
    "déc": 12,
}
WEEKDAYS = (
    "lundi",
    "mardi",
    "mercredi",
    "jeudi",
    "vendredi",
    "samedi",
    "dimanche",
)
SECRET_KEY_RE = re.compile(
    r"(?:password|passwd|secret|token|api[_-]?key|authorization|private[_-]?key|"
    r"ciphertext|auth[_-]?tag|refresh[_-]?token|access[_-]?token|\bnsec\b)",
    re.IGNORECASE,
)


def canonical_json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), default=str)


def sha256_payload(value) -> str:
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def parse_reference_year(reference) -> int | None:
    if not reference:
        return None
    if isinstance(reference, datetime):
        return reference.year
    text = str(reference)
    match = re.search(r"(?:^|[^0-9])(20[0-9]{2})(?:[^0-9]|$)", text)
    return int(match.group(1)) if match else None


def normalize_text(value) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    return "".join(char for char in text if not unicodedata.combining(char)).lower().strip()


def parse_historical_date(value, reference=None, default_year=2026):
    """Return (date, inferred_year, normalized_source_text)."""
    if value is None or str(value).strip() == "":
        raise ValueError("date vide")
    raw = str(value).strip()
    compact = re.sub(r"\s+", " ", raw)
    normalized = normalize_text(compact).replace("’", "'")
    for weekday in WEEKDAYS:
        normalized = re.sub(rf"^{normalize_text(weekday)}\s+", "", normalized)
    normalized = re.sub(r"^(?:le|la|l')\s+", "", normalized)
    normalized = normalized.strip(" ,")

    iso = re.match(r"^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[T ].*)?$", normalized)
    if iso:
        year, month, day = int(iso.group(1)), int(iso.group(2)), int(iso.group(3) or 1)
        return date(year, month, day), False, compact

    numeric = re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$", normalized)
    if numeric:
        return date(int(numeric.group(3)), int(numeric.group(2)), int(numeric.group(1))), False, compact

    french = re.match(r"^(\d{1,2})\s+([a-zà-ÿ]+)(?:\s+(\d{4}))?$", normalized)
    if french:
        day = int(french.group(1))
        month_name = french.group(2)
        month = MONTHS.get(month_name)
        if month is None:
            month = MONTHS.get(month_name.rstrip("."))
        if month is None:
            raise ValueError(f"mois inconnu: {month_name}")
        year = int(french.group(3)) if french.group(3) else parse_reference_year(reference) or default_year
        return date(year, month, day), french.group(3) is None, compact

    raise ValueError(f"format de date non reconnu: {compact}")


def normalize_task_deadline(row):
    parsed, inferred, source = parse_historical_date(row.get("deadline"), row.get("created_at"))
    return {
        "date_deadline": parsed.isoformat(),
        "source_deadline": source,
        "year_inferred": inferred,
    }


def normalize_event_dates(row):
    parsed, inferred, source = parse_historical_date(row.get("date_str"), row.get("created_at"))
    # Teem had day-level dates without a time. Use 09:00 Africa/Goma and a
    # one-hour duration; store the UTC-naive values expected by Odoo Datetime.
    try:
        local_zone = ZoneInfo("Africa/Goma")
    except Exception:
        local_zone = timezone.utc
    local_begin = datetime.combine(parsed, time(9, 0), tzinfo=local_zone)
    utc_begin = local_begin.astimezone(timezone.utc).replace(tzinfo=None)
    utc_end = utc_begin + timedelta(hours=1)
    return {
        "date_begin": utc_begin.strftime("%Y-%m-%d %H:%M:%S"),
        "date_end": utc_end.strftime("%Y-%m-%d %H:%M:%S"),
        "source_date": source,
        "year_inferred": inferred,
        "duration_inferred": "1h",
        "timezone_assumed": "Africa/Goma",
    }


def decimal_amount(value) -> Decimal:
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, TypeError) as error:
        raise ValueError(f"montant invalide: {value!r}") from error
    if not amount.is_finite() or amount <= 0:
        raise ValueError("montant doit être strictement positif")
    return amount.quantize(Decimal("0.01"))


def normalized_transaction(row):
    amount = decimal_amount(row.get("montant"))
    transaction_type = str(row.get("type") or "").strip().lower()
    if transaction_type not in {"debit", "credit"}:
        raise ValueError(f"type de transaction inconnu: {transaction_type or '<vide>'}")
    parsed, inferred, source = parse_historical_date(row.get("date_str"), row.get("created_at"))
    return {
        "date": parsed.isoformat(),
        "amount": str(amount),
        "type": transaction_type,
        "source_date": source,
        "year_inferred": inferred,
        "balanced_lines": 2,
        "posted": False,
        "currency_policy": "devise de la société Odoo; devise source absente",
    }


def task_stage_name(row) -> str:
    status = str(row.get("statut") or "todo").strip().lower()
    if status in {"done", "completed", "closed"}:
        return "Done"
    if status in {"cancelled", "canceled", "rejected"}:
        return "Cancelled"
    if bool(row.get("urgent")):
        return "Today"
    if status in {"progress", "in_progress", "doing"}:
        return "This Week"
    return "Later"


def html_description(title, body, metadata: dict) -> str:
    safe_title = html.escape(str(title or ""))
    safe_body = html.escape(str(body or "")).replace("\n", "<br/>")
    metadata_html = " ".join(
        f"<strong>{html.escape(str(key))}</strong>: {html.escape(str(value))}"
        for key, value in metadata.items()
        if value not in (None, "")
    )
    parts = []
    if safe_body:
        parts.append(f"<p>{safe_body}</p>")
    parts.append(f"<p><strong>Source Teem</strong> — {safe_title}</p>")
    if metadata_html:
        parts.append(f"<p>{metadata_html}</p>")
    return "".join(parts)


def redact_payload(value):
    """Return (sanitized value, whether a sensitive field was redacted)."""
    if isinstance(value, dict):
        output = {}
        redacted = False
        for key, child in value.items():
            if SECRET_KEY_RE.search(str(key)):
                output[key] = "[REDACTED]"
                redacted = True
            else:
                sanitized, child_redacted = redact_payload(child)
                output[key] = sanitized
                redacted = redacted or child_redacted
        return output, redacted
    if isinstance(value, list):
        output = []
        redacted = False
        for child in value:
            sanitized, child_redacted = redact_payload(child)
            output.append(sanitized)
            redacted = redacted or child_redacted
        return output, redacted
    return value, False


def normalize_email(value):
    return str(value or "").strip().lower()
