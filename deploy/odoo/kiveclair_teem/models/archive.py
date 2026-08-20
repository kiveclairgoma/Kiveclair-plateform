import hashlib
import hmac
import html
import json
import os
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from odoo import api, fields, models
from odoo.exceptions import AccessError

from .managed import RUNTIME_ARCHIVE_CREATE_TOKEN, RUNTIME_USER_COMPANY_CONTEXT_KEY, runtime_archive_create_allowed, runtime_archive_create_guard, runtime_archive_create_token, runtime_mutation_allowed, runtime_mutation_guard


PROJECT_NAME = "Kiveclair — Teem historique"
API_GROUP = "kiveclair_teem.group_kiveclair_teem_api"
RUNTIME_SOURCE_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.IGNORECASE)
RUNTIME_SETTING_KEYS = {"budget_annuel", "tresorerie_btc", "tresorerie_usdt", "fonds_operationnel"}
RUNTIME_PAYLOAD_KEYS = {
    "teem_task": {"titre", "detail", "responsable", "deadline", "statut", "urgent", "sourceId", "createdAt", "createdBy"},
    "teem_event": {"sujet", "dateStr", "pole", "intervenant", "lieu", "statut", "sourceId", "createdAt", "createdBy"},
    "teem_transaction": {"dateStr", "description", "montant", "type", "categorie", "par", "sourceId", "createdAt", "createdBy"},
    "teem_swap": {"btcAmount", "usdtAmount", "dateStr", "sourceId", "par", "createdAt", "createdBy"},
    "teem_setting": {"key", "value", "sourceId", "updatedAt"},
    "teem_comment": {"entityType", "entityId", "content", "sourceId", "createdAt", "createdBy"},
}
RUNTIME_REQUIRED_KEYS = {
    "teem_task": {"titre", "statut", "urgent", "sourceId"},
    "teem_event": {"sujet", "dateStr", "pole", "statut", "sourceId"},
    "teem_transaction": {"dateStr", "description", "montant", "type", "par", "sourceId"},
    "teem_swap": {"btcAmount", "usdtAmount", "dateStr", "par", "sourceId"},
    "teem_setting": {"key", "value", "sourceId"},
    "teem_comment": {"entityType", "entityId", "content", "sourceId"},
}
RUNTIME_MONTHS = {
    "janvier": 1, "fevrier": 2, "février": 2, "mars": 3, "avril": 4,
    "mai": 5, "juin": 6, "juillet": 7, "aout": 8, "août": 8,
    "septembre": 9, "octobre": 10, "novembre": 11, "decembre": 12, "décembre": 12,
}
SOURCE_KINDS = {
    "teem_task": "task",
    "teem_event": "event",
    "teem_transaction": "transaction",
    "teem_swap": "swap",
    "teem_setting": "setting",
    "teem_comment": "comment",
}
HISTORICAL_NATIVE_MODELS = {"teem_legacy_identity": "res.partner"}
HISTORICAL_TABLE_KINDS = {
    "account": "other", "teem_legacy_identity": "profile",
    "teem_task": "task", "teem_event": "event", "teem_transaction": "transaction",
    "teem_swap": "swap", "teem_setting": "setting", "teem_vault_entry": "vault",
    "teem_document": "document", "teem_signed_document": "document", "teem_invitation": "invitation",
    "teem_proposition": "proposition", "teem_comment": "comment", "teem_google_token": "google_token",
    "role_assignment": "other",
}
HISTORICAL_ARCHIVE_TABLES = set(HISTORICAL_TABLE_KINDS)
HISTORICAL_SECRET_TABLES = {"teem_vault_entry", "teem_google_token"}
NATIVE_VALUE_KEYS = {
    "project.task": {"name", "description", "date_deadline", "priority", "project_id", "stage_id", "kiveclair_teem_managed", "kiveclair_teem_metadata"},
    "event.event": {"name", "date_begin", "date_end", "description", "company_id", "kiveclair_teem_managed", "kiveclair_teem_metadata"},
    "account.move": {"move_type", "date", "ref", "journal_id", "company_id", "narration", "line_ids", "kiveclair_teem_managed", "kiveclair_teem_metadata"},
}
ARCHIVE_RUNTIME_KEYS = {"company_id", "source_id", "payload", "payload_sha256", "secret_status", "source_created_at"}
RUNTIME_CAPABILITY_ENV = "ODOO_RUNTIME_CAPABILITY"
RUNTIME_COMPANY_CONTEXT_KEY = "_kiveclair_teem_api_company_id"
UUID_VALUE_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
SENSITIVE_VALUE_RE = re.compile(
    r"(?i)(?:-----BEGIN [^-]+ PRIVATE KEY-----|\bnsec1[0-9a-z]+\b|\bsk-[A-Za-z0-9_-]{16,}\b|\bbearer\s+[A-Za-z0-9._~+/=-]{16,}\b|(?:password|secret|token|api[_-]?key|private[_-]?key|authorization)\s*[:=])"
)
CREDENTIAL_VALUE_RE = re.compile(
    r"(?i)(?:\b(?:AKIA|ASIA|AROA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{20,}\b|\b(?:gh[pousr]_|github_pat_|xox[baprs]-|sk_(?:live|test)_|rk_(?:live|test)_|sq0atp-)[A-Za-z0-9_-]{12,}\b|\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|(?:access[_-]?token|refresh[_-]?token|client[_-]?secret|credential)\s*[:=])"
)
SENSITIVE_KEY_RE = re.compile(r"(?i)(?:password|passwd|secret|token|api[_-]?key|authorization|private[_-]?key|ciphertext|auth[_-]?tag|nsec)")
ENCRYPTED_VALUE_KEYS = {
    "ciphertext", "iv", "authtag", "encryptedkey", "keyversion",
    "accesstokenciphertext", "accesstokeniv", "accesstokenauthtag",
    "refreshtokenciphertext", "refreshtokeniv", "refreshtokenauthtag",
}


def runtime_date(value):
    raw = str(value or "").strip()
    match = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", raw)
    if match:
        parts = match.groups()
    else:
        numeric = re.fullmatch(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", raw)
        if numeric:
            parts = (numeric.group(3), numeric.group(2), numeric.group(1))
        else:
            french = re.fullmatch(r"(\d{1,2})\s+([A-Za-zÀ-ÿ]+)\s+(\d{4})", raw.lower())
            parts = (french.group(3), str(RUNTIME_MONTHS.get(french.group(2), 0)), french.group(1)) if french else None
    if not parts or not int(parts[1]) or not 1 <= int(parts[1]) <= 12:
        raise AccessError("La date runtime Teem est invalide.")
    try:
        return date(int(parts[0]), int(parts[1]), int(parts[2])).isoformat()
    except (TypeError, ValueError) as error:
        raise AccessError("La date runtime Teem est invalide.") from error


def runtime_text(value):
    if value in (None, False):
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, (int, float, Decimal)) and not isinstance(value, bool):
        return str(value)
    raise AccessError("Une valeur runtime Teem possède un type natif inattendu.")


def runtime_transaction_narration(payload):
    parts = [runtime_text(payload.get("description"))]
    if runtime_text(payload.get("categorie")):
        parts.append(f"Catégorie: {runtime_text(payload.get('categorie'))}")
    if runtime_text(payload.get("par")):
        parts.append(f"Par: {runtime_text(payload.get('par'))}")
    return "\n".join(parts)


def runtime_html_text(value):
    normalized = html.unescape(re.sub(r"<[^>]+>", "\n", str(value or "")))
    return "\n".join(line.strip() for line in normalized.splitlines() if line.strip())


def runtime_narration_text(value):
    return runtime_html_text(value)


def historical_html_description(title, body, metadata):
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


def historical_profile_comment(payload):
    role = runtime_text(payload.get("role") or "membre")
    status = runtime_text(payload.get("statut") or "pending")
    return f"Membre Kiveclair source locale — rôle: {role}; statut: {status}."


def canonical_runtime_payload(payload):
    stable = {key: value for key, value in payload.items() if key not in {"createdAt", "updatedAt"}}
    return json.dumps(stable, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def historical_payload_hash(payload):
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()


def _assert_no_secret_values(value, allow_encrypted=False):
    if isinstance(value, dict) and "_migration" in value:
        value = {k: v for k, v in value.items() if k != "_migration"}
        if not value:
            return
    if isinstance(value, dict):
        for key, child in value.items():
            key_text = str(key)
            normalized_key = re.sub(r"[^a-z]", "", key_text.lower())
            if key_text != "secret_status" and SENSITIVE_KEY_RE.search(key_text):
                if not (allow_encrypted and normalized_key in ENCRYPTED_VALUE_KEYS):
                    raise AccessError("Le payload Teem contient un champ sensible non autorisé.")
            if allow_encrypted and normalized_key in ENCRYPTED_VALUE_KEYS:
                continue
            _assert_no_secret_values(child, allow_encrypted=allow_encrypted)
        return
    if isinstance(value, list):
        for child in value:
            _assert_no_secret_values(child, allow_encrypted=allow_encrypted)
        return
    if isinstance(value, str) and (SENSITIVE_VALUE_RE.search(value) or CREDENTIAL_VALUE_RE.search(value) or _looks_opaque_secret(value)):
        raise AccessError("Le payload runtime Teem contient une valeur sensible ou un jeton.")


def _looks_opaque_secret(value):
    compact = value.strip()
    if CREDENTIAL_VALUE_RE.search(compact):
        return True
    if (UUID_VALUE_RE.fullmatch(compact)
            or re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:[T ][0-9:.+-]+Z?)?", compact)
            or re.fullmatch(r"-?\d+(?:\.\d+)?", compact)
            or re.fullmatch(r"https?://[^\s]+", compact, re.IGNORECASE)
            or re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", compact)
            or len(compact) < 20
            or any(char.isspace() for char in compact)):
        return False
    classes = sum(bool(re.search(pattern, compact)) for pattern in (r"[a-z]", r"[A-Z]", r"[0-9]", r"[^A-Za-z0-9]") )
    return classes >= 2 and len(set(compact)) >= 8


class KiveclairTeemArchive(models.Model):
    _name = "kiveclair.teem.archive"
    _description = "Archive de migration Teem"
    _order = "source_table, source_id"

    source_table = fields.Char(required=True, index=True, readonly=True)
    source_id = fields.Char(required=True, index=True, readonly=True)
    company_id = fields.Many2one("res.company", required=True, default=lambda self: self.env.company, readonly=True, index=True)
    kind = fields.Selection(
        [
            ("profile", "Profil"),
            ("task", "Tâche"),
            ("event", "Événement"),
            ("transaction", "Transaction"),
            ("swap", "Swap"),
            ("vault", "Coffre"),
            ("proposition", "Proposition"),
            ("document", "Document"),
            ("comment", "Commentaire"),
            ("setting", "Réglage"),
            ("invitation", "Invitation"),
            ("google_token", "Jeton Google chiffré"),
            ("other", "Autre"),
        ],
        required=True,
        readonly=True,
    )
    odoo_model = fields.Char(readonly=True)
    odoo_res_id = fields.Integer(readonly=True)
    payload = fields.Json(required=True, readonly=True)
    payload_sha256 = fields.Char(required=True, index=True, readonly=True)
    secret_status = fields.Selection(
        [
            ("not_secret", "Sans secret"),
            ("encrypted", "Chiffré"),
            ("blocked_plaintext", "Bloqué : plaintext source"),
        ],
        required=True,
        default="not_secret",
        readonly=True,
    )
    source_created_at = fields.Datetime(readonly=True)
    imported_at = fields.Datetime(default=fields.Datetime.now, required=True, readonly=True)
    last_seen_at = fields.Datetime(default=fields.Datetime.now, required=True)

    _source_identity_unique = models.Constraint(
        "UNIQUE(company_id, source_table, source_id)",
        "Une ligne source ne peut apparaître qu'une seule fois dans l'archive Teem.",
    )

    _NATIVE_MODELS = {
        "teem_legacy_identity": "res.partner",
        "teem_task": "project.task",
        "teem_event": "event.event",
        "teem_transaction": "account.move",
    }

    _RUNTIME_ARCHIVE_TABLES = {"teem_swap", "teem_setting", "teem_comment"}

    def _exact_teem_project(self, project_id=None):
        projects = self.env["project.project"].search(
            [("name", "=", PROJECT_NAME), ("company_id", "=", self.env.company.id)],
            order="id",
            limit=2,
        )
        if len(projects) != 1 or (project_id and projects.id != int(project_id)):
            raise AccessError("Le projet Teem exact est introuvable ou ambigu.")
        return projects

    def _assert_api_company(self):
        user_company_id = self.env.user.company_id.id
        if not user_company_id:
            raise AccessError("L'utilisateur Odoo Teem n'a pas de société d'ancrage.")
        allowed_company_ids = self.env.context.get("allowed_company_ids") or []
        forced_company = self.env.context.get("force_company")
        try:
            context_company_ids = {int(company_id) for company_id in allowed_company_ids}
            forced_company_id = int(forced_company) if forced_company else None
        except (TypeError, ValueError) as error:
            raise AccessError("Le contexte multi-société de l'API Teem est invalide.") from error
        if self.env.is_superuser():
            scoped_company_id = self.env.context.get(RUNTIME_COMPANY_CONTEXT_KEY)
            try:
                scoped_company_id = int(scoped_company_id)
            except (TypeError, ValueError) as error:
                raise AccessError("Une élévation interne Teem sans société d'origine est interdite.") from error
            if scoped_company_id != user_company_id or self.env.company.id != user_company_id or (context_company_ids and context_company_ids != {user_company_id}) or (forced_company_id and forced_company_id != user_company_id):
                raise AccessError("L'élévation interne Teem ne conserve pas l'ancrage société.")
            return
        if (context_company_ids and context_company_ids != {user_company_id}) or (forced_company_id and forced_company_id != user_company_id) or self.env.company.id != user_company_id:
            raise AccessError("Le contexte multi-société de l'API Teem est interdit.")

    def _api_sudo_scope(self):
        self._assert_api_company()
        company_id = self.env.user.company_id.id
        return self.sudo().with_context(
            allowed_company_ids=[company_id],
            force_company=company_id,
            **{RUNTIME_COMPANY_CONTEXT_KEY: company_id, RUNTIME_USER_COMPANY_CONTEXT_KEY: company_id},
        )

    def _assert_runtime_capability(self, capability):
        expected = os.environ.get(RUNTIME_CAPABILITY_ENV, "")
        if not expected or not isinstance(capability, str) or not capability or not hmac.compare_digest(capability, expected):
            raise AccessError("La capacité runtime Teem est absente ou invalide.")

    def _assert_runtime_api_user(self):
        if self.env.is_superuser() or not self.env.user.has_group(API_GROUP):
            raise AccessError("La liaison runtime Teem est réservée à l'utilisateur API dédié.")
        self._assert_api_company()

    def _lock_runtime_identity(self, source_table, source_id):
        self.env.cr.execute(
            "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
            (f"kiveclair-teem:{source_table}:{source_id}",),
        )

    @api.model
    def _validate_managed_native_identity(self, vals):
        source_table = vals.get("source_table")
        expected_model = self._NATIVE_MODELS.get(source_table) or HISTORICAL_NATIVE_MODELS.get(source_table)
        expected_kind = SOURCE_KINDS.get(source_table) or HISTORICAL_TABLE_KINDS.get(source_table)
        source_id = str(vals.get("source_id") or "")
        model_name = vals.get("odoo_model")
        try:
            res_id = int(vals.get("odoo_res_id") or 0)
        except (TypeError, ValueError):
            res_id = 0
        payload = vals.get("payload")
        payload_source_id = None
        migration = payload.get("_migration") if isinstance(payload, dict) else None
        if isinstance(payload, dict):
            payload_source_id = payload.get("sourceId") or payload.get("source_id") or payload.get("id")
        if (
            not expected_model
            or vals.get("kind") != expected_kind
            or vals.get("secret_status") != "not_secret"
            or model_name != expected_model
            or not RUNTIME_SOURCE_ID.fullmatch(source_id)
            or source_id != source_id.lower()
            or res_id <= 0
            or not isinstance(payload, dict)
            or not isinstance(migration, dict)
            or migration.get("projector") != "local_teem_projector"
            or migration.get("format_version") != 1
            or migration.get("mode") != "historical"
            or migration.get("source_table") != source_table
            or migration.get("source_id") != source_id
            or not isinstance(payload_source_id, str)
            or payload_source_id != source_id
            or vals.get("payload_sha256") != historical_payload_hash(payload)
        ):
            raise AccessError("Le lien natif historique Teem est incomplet.")
        if vals.get("company_id") != self.env.company.id:
            raise AccessError("Le lien natif historique Teem appartient à une autre société.")
        record = self.env[expected_model].browse(res_id).exists()
        if len(record) != 1 or not record.kiveclair_teem_managed:
            raise AccessError("Le record natif historique Teem n'est pas géré.")
        if expected_model == "project.task":
            if self._exact_teem_project(record.project_id.id).id != record.project_id.id or record.project_id.company_id != self.env.company:
                raise AccessError("La tâche historique Teem est hors projet ou société.")
        elif expected_model == "res.partner":
            if record.company_id != self.env.company:
                raise AccessError("Le profil historique Teem appartient à une autre société.")
        elif record.company_id != self.env.company:
            raise AccessError("Le record historique Teem appartient à une autre société.")
        if expected_model == "account.move":
            if record.state != "draft" or record.ref != f"TEEM/{source_id}":
                raise AccessError("L'écriture historique Teem est hors périmètre.")
            self._validate_existing_move(record, vals.get("payload") or {}, source_id)
        native_metadata = record.kiveclair_teem_metadata if isinstance(record.kiveclair_teem_metadata, dict) else {}
        if native_metadata.get("source_id") != source_id:
            raise AccessError("L'identité source du record natif historique Teem est absente.")
        self._validate_historical_native_values(expected_model, record, payload, source_id)
        linked = self.search([
            ("company_id", "=", self.env.company.id),
            ("source_table", "=", source_table),
            ("odoo_model", "=", model_name),
            ("odoo_res_id", "=", res_id),
        ], limit=2)
        if len(linked) > 1 or (linked and linked.source_id != source_id):
            raise AccessError("Le record natif est lié à plusieurs archives Teem.")
        return record

    @api.model
    def _validate_historical_native_values(self, model_name, record, payload, source_id):
        migration = payload.get("_migration") if isinstance(payload, dict) else None
        if not isinstance(migration, dict):
            raise AccessError("La normalisation historique Teem est absente.")
        metadata = record.kiveclair_teem_metadata if isinstance(record.kiveclair_teem_metadata, dict) else {}
        if model_name == "res.partner":
            expected_name = payload.get("nom") or payload.get("email") or f"Membre {source_id}"
            expected_email = runtime_text(payload.get("email")).strip().lower()
            expected_role = runtime_text(payload.get("role") or "membre")
            expected_status = runtime_text(payload.get("statut") or "pending")
            if (
                runtime_text(record.name) != runtime_text(expected_name)
                or runtime_text(record.email).strip().lower() != expected_email
                or runtime_html_text(record.comment) != runtime_html_text(historical_profile_comment(payload))
                or record.company_id != self.env.company
                or record.company_type != "person"
                or record.is_company
                or set(metadata) != {"source_id", "role", "statut"}
                or metadata.get("source_id") != source_id
                or metadata.get("role") != expected_role
                or metadata.get("statut") != expected_status
            ):
                raise AccessError("Les champs natifs du profil historique divergent du payload.")
            return
        if model_name == "project.task":
            expected_title = payload.get("titre") or f"Tâche Teem {source_id}"
            expected_description = historical_html_description(
                payload.get("titre"),
                payload.get("detail"),
                {
                    "responsable source": payload.get("responsable"),
                    "statut source": payload.get("statut"),
                    "date limite source": payload.get("deadline"),
                    "date limite normalisée": migration.get("date_deadline"),
                    "année inférée": migration.get("year_inferred"),
                },
            )
            status = str(payload.get("statut") or "todo").strip().lower()
            if status in {"done", "completed", "closed"}:
                expected_stage = "Done"
            elif status in {"cancelled", "canceled", "rejected"}:
                expected_stage = "Cancelled"
            elif bool(payload.get("urgent")):
                expected_stage = "Today"
            elif status in {"progress", "in_progress", "doing"}:
                expected_stage = "This Week"
            else:
                expected_stage = "Later"
            project = record.project_id
            if not project or self._exact_teem_project(project.id).id != project.id or project.company_id != self.env.company:
                raise AccessError("La tâche historique Teem est hors projet ou société.")
            if (
                runtime_text(record.name) != runtime_text(expected_title)
                or html.unescape(runtime_text(record.description)) != html.unescape(expected_description)
                or runtime_text(record.date_deadline) != runtime_text(migration.get("date_deadline"))
                or runtime_text(record.priority or "0") != ("1" if payload.get("urgent") else "0")
                or not record.stage_id
                or project.id not in record.stage_id.project_ids.ids
                or runtime_text(record.stage_id.name) != expected_stage
                or set(metadata) != {"responsable", "source_id", "statut"}
                or metadata.get("responsable", "") != runtime_text(payload.get("responsable"))
                or metadata.get("statut", "") != runtime_text(payload.get("statut"))
            ):
                raise AccessError("Les champs natifs de la tâche historique divergent du payload.")
            return
        if model_name == "event.event":
            expected_description = historical_html_description(
                payload.get("sujet"),
                payload.get("intervenant"),
                {
                    "pôle source": payload.get("pole"),
                    "lieu source": payload.get("lieu"),
                    "statut source": payload.get("statut"),
                    "date source": payload.get("date_str"),
                    "durée inférée": migration.get("duration_inferred"),
                    "fuseau supposé": migration.get("timezone_assumed"),
                },
            )
            if (
                record.company_id != self.env.company
                or runtime_text(record.name) != runtime_text(payload.get("sujet") or f"Événement Teem {source_id}")
                or runtime_text(record.date_begin) != runtime_text(migration.get("date_begin"))
                or runtime_text(record.date_end) != runtime_text(migration.get("date_end"))
                or html.unescape(runtime_text(record.description)) != html.unescape(expected_description)
                or set(metadata) != {"pole", "intervenant", "lieu", "statut", "source_id"}
                or any(metadata.get(key, "") != runtime_text(payload.get(key_map)) for key, key_map in (("pole", "pole"), ("intervenant", "intervenant"), ("lieu", "lieu"), ("statut", "statut")))
            ):
                raise AccessError("Les champs natifs de l'événement historique divergent du payload.")
            return
        if model_name == "account.move":
            if set(metadata) != {"source_id", "type", "categorie", "par"}:
                raise AccessError("Les metadata de l'écriture historique sont non allowlistées.")
            return
        raise AccessError("Le modèle natif historique Teem est interdit.")

    @api.model
    def _validate_existing_move(self, record, payload, source_id, metadata_override=None):
        if record.ref != f"TEEM/{source_id}" or record.move_type != "entry" or record.state != "draft":
            raise AccessError("L'écriture archivée ne porte pas une référence TEEM exacte.")
        journal = record.journal_id
        if not journal or journal.company_id != self.env.company or journal.type not in {"bank", "cash"} or not journal.default_account_id or self.env.company not in journal.default_account_id.company_ids or journal.default_account_id.account_type != "asset_cash":
            raise AccessError("Le journal de l'écriture archivée est hors allowlist.")
        if record.move_type != "entry" or self.env.company not in journal.default_account_id.company_ids:
            raise AccessError("L'écriture archivée doit être une pièce diverse de la société courante.")
        transaction_type = payload.get("type")
        try:
            expected_amount = Decimal(str(payload.get("montant") or ""))
        except (InvalidOperation, ValueError):
            expected_amount = Decimal("-1")
        if transaction_type not in {"debit", "credit"} or not expected_amount.is_finite() or expected_amount <= 0 or expected_amount > Decimal("1000000000"):
            raise AccessError("Le payload de l'écriture archivée est invalide.")
        native_metadata = record.kiveclair_teem_metadata if isinstance(record.kiveclair_teem_metadata, dict) else {}
        if native_metadata.get("type") != transaction_type or native_metadata.get("categorie", "") != runtime_text(payload.get("categorie")) or native_metadata.get("par", "") != runtime_text(payload.get("par")) or runtime_narration_text(record.narration) != runtime_narration_text(runtime_transaction_narration(payload)):
            raise AccessError("Les métadonnées ou la narration de l'écriture archivée divergent du payload.")
        lines = record.line_ids
        if len(lines) != 2:
            raise AccessError("L'écriture archivée doit comporter exactement deux lignes.")
        cash_lines = [line for line in lines if line.account_id == journal.default_account_id]
        other_lines = [line for line in lines if line.account_id != journal.default_account_id]
        if len(cash_lines) != 1 or len(other_lines) != 1:
            raise AccessError("L'écriture archivée doit utiliser le compte de trésorerie et un compte métier.")
        other = other_lines[0]
        allowed_types = {"income", "income_other"} if transaction_type == "credit" else {"expense", "expense_depreciation"}
        if self.env.company not in other.account_id.company_ids or other.account_id.account_type not in allowed_types:
            raise AccessError("Le compte métier de l'écriture archivée est hors allowlist.")
        cash, other = cash_lines[0], other_lines[0]
        cash_debit, cash_credit = Decimal(str(cash.debit or 0)), Decimal(str(cash.credit or 0))
        other_debit, other_credit = Decimal(str(other.debit or 0)), Decimal(str(other.credit or 0))
        if transaction_type == "credit":
            valid = cash_debit == expected_amount and other_credit == expected_amount and cash_credit == 0 and other_debit == 0
        else:
            valid = other_debit == expected_amount and cash_credit == expected_amount and cash_debit == 0 and other_credit == 0
        if not valid:
            raise AccessError("Les lignes de l'écriture archivée ne correspondent pas au payload.")

    @api.model
    def _validate_runtime_payload(self, vals):
        source_id = str(vals.get("source_id") or "")
        if not RUNTIME_SOURCE_ID.fullmatch(source_id) or source_id != source_id.lower():
            raise AccessError("L'identifiant source runtime doit être un UUID valide.")
        if vals.get("secret_status") != "not_secret":
            raise AccessError("Les archives runtime ne peuvent pas déclarer un secret.")
        payload = vals.get("payload")
        if not isinstance(payload, dict):
            raise AccessError("Le payload runtime Teem doit être un objet JSON.")
        _assert_no_secret_values(payload)
        table = vals.get("source_table")
        allowed_keys = RUNTIME_PAYLOAD_KEYS.get(table)
        if not allowed_keys:
            raise AccessError("La table source runtime n'est pas autorisée.")
        if RUNTIME_REQUIRED_KEYS[table] - set(payload):
            raise AccessError("Le payload runtime Teem est incomplet.")
        unknown_keys = set(payload) - allowed_keys
        if unknown_keys or any(isinstance(value, (dict, list)) for value in payload.values()) or any(any(token in str(key).lower() for token in ("password", "secret", "token", "private", "credential", "nsec", "api_key")) for key in payload if key != "sourceId"):
            raise AccessError("Le payload runtime Teem contient une clé non autorisée.")
        if payload.get("sourceId") != source_id:
            raise AccessError("L'identité source du payload runtime Teem est incohérente.")
        expected_hash = hashlib.sha256(canonical_runtime_payload(payload).encode("utf-8")).hexdigest()
        if vals.get("payload_sha256") != expected_hash:
            raise AccessError("L'empreinte du payload runtime Teem est invalide.")
        if table == "teem_setting":
            key = str(payload.get("key") or "")
            try:
                value = Decimal(str(payload.get("value") or ""))
            except (InvalidOperation, ValueError):
                value = Decimal("-1")
            if key not in RUNTIME_SETTING_KEYS or not value.is_finite() or value <= 0 or value > Decimal("1000000000"):
                raise AccessError("Le réglage runtime Teem est hors allowlist.")
        elif table == "teem_task":
            if not isinstance(payload.get("titre"), str) or not payload["titre"].strip() or len(payload["titre"]) > 200 or payload.get("statut") not in {"todo", "progress", "done"} or not isinstance(payload.get("urgent"), bool):
                raise AccessError("La tâche runtime Teem contient des valeurs invalides.")
            if payload.get("deadline"):
                runtime_date(payload["deadline"])
        elif table == "teem_event":
            if not isinstance(payload.get("sujet"), str) or not payload["sujet"].strip() or len(payload["sujet"]) > 200 or not isinstance(payload.get("dateStr"), str) or not payload["dateStr"].strip() or len(payload["dateStr"]) > 80 or payload.get("pole") not in {"ia", "open_source", "entrepreneuriat", "bitcoin"} or payload.get("statut") not in {"planned", "tbd", "done", "cancelled"}:
                raise AccessError("L'événement runtime Teem contient des valeurs invalides.")
            runtime_date(payload["dateStr"])
        elif table == "teem_transaction":
            if not isinstance(payload.get("dateStr"), str) or not payload["dateStr"].strip() or not isinstance(payload.get("description"), str) or not payload["description"].strip() or len(payload["description"]) > 500 or not isinstance(payload.get("par"), str) or not payload["par"].strip() or len(payload["par"]) > 200:
                raise AccessError("La transaction runtime Teem contient des champs textuels invalides.")
            runtime_date(payload["dateStr"])
            try:
                amount = Decimal(str(payload.get("montant") or ""))
            except (InvalidOperation, ValueError):
                amount = Decimal("-1")
            if payload.get("type") not in {"debit", "credit"} or not amount.is_finite() or amount <= 0 or amount > Decimal("1000000000"):
                raise AccessError("La transaction runtime Teem contient un montant ou type invalide.")
        elif table == "teem_swap":
            if not isinstance(payload.get("dateStr"), str) or not payload["dateStr"].strip() or not isinstance(payload.get("par"), str) or not payload["par"].strip() or len(payload["par"]) > 200:
                raise AccessError("Le swap runtime Teem contient des champs textuels invalides.")
            runtime_date(payload["dateStr"])
            try:
                btc = Decimal(str(payload.get("btcAmount") or ""))
                usdt = Decimal(str(payload.get("usdtAmount") or ""))
            except (InvalidOperation, ValueError):
                btc = usdt = Decimal("-1")
            if not btc.is_finite() or not usdt.is_finite() or btc <= 0 or usdt <= 0 or btc > Decimal("1000000000") or usdt > Decimal("1000000000"):
                raise AccessError("Le swap runtime Teem contient un montant invalide.")
        elif table == "teem_comment":
            content = str(payload.get("content") or "").strip()
            entity_id = str(payload.get("entityId") or "")
            if payload.get("entityType") not in {"task", "proposition"} or not re.fullmatch(r"(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})", entity_id, re.IGNORECASE) or not content or len(content) > 4000:
                raise AccessError("Le commentaire runtime Teem est invalide.")

    @api.model
    def _validate_runtime_link(self, vals):
        self._assert_api_company()
        source_table = vals.get("source_table")
        model_name = vals.get("odoo_model") or False
        res_id = vals.get("odoo_res_id") or False
        if "company_id" not in vals or not vals.get("company_id"):
            raise AccessError("Une archive runtime doit porter la société exacte de l'utilisateur.")
        company_id = vals.get("company_id")
        if company_id != self.env.company.id:
            raise AccessError("L'archive Teem appartient à une autre société.")
        expected_model = self._NATIVE_MODELS.get(source_table)
        payload = vals.get("payload")
        if isinstance(payload, dict) and isinstance(payload.get("_migration"), dict):
            self._validate_managed_native_identity(vals)
            return
        self._validate_runtime_payload(vals)
        if source_table in SOURCE_KINDS and vals.get("kind") != SOURCE_KINDS[source_table]:
            raise AccessError("Le type d'archive Teem ne correspond pas à la table source.")
        if expected_model:
            if model_name != expected_model or not res_id:
                raise AccessError("Une archive Teem native doit référencer son modèle et son ID autorisés.")
            record = self.env[expected_model].browse(res_id).exists()
            if not record or not record.kiveclair_teem_managed:
                raise AccessError("L'archive Teem ne peut référencer qu'un record natif géré.")
            if expected_model == "project.task" and self._exact_teem_project(record.project_id.id).id != record.project_id.id:
                raise AccessError("La tâche archivée est hors du projet ou de la société Teem.")
            if expected_model in ("event.event", "account.move") and record.company_id != self.env.company:
                raise AccessError("Le record archivé appartient à une autre société.")
            if expected_model == "account.move" and record.state != "draft":
                raise AccessError("Une écriture comptable postée ne peut pas être liée à un runtime Teem.")
            metadata = record.kiveclair_teem_metadata if isinstance(record.kiveclair_teem_metadata, dict) else {}
            if metadata.get("source_id") != vals.get("source_id"):
                raise AccessError("L'identité source native est absente ou ne correspond pas à l'archive Teem.")
            self._validate_native_runtime_values(
                source_table,
                self._native_values_from_record(expected_model, record),
                vals.get("source_id"),
                vals.get("payload") or {},
            )
            if expected_model == "account.move":
                self._validate_existing_move(record, vals.get("payload") or {}, vals.get("source_id"))
            linked = self.search(
                [("company_id", "=", self.env.company.id), ("source_table", "=", source_table), ("odoo_model", "=", model_name), ("odoo_res_id", "=", res_id)],
                limit=2,
            )
            if len(linked) > 1 or (linked and linked.source_id != vals.get("source_id")):
                raise AccessError("Le record natif est déjà lié à une autre archive Teem.")
        elif model_name or res_id:
            raise AccessError("Le modèle natif de l'archive Teem n'est pas autorisé.")
        elif source_table not in ("teem_swap", "teem_setting", "teem_comment"):
            raise AccessError("La table source runtime n'est pas autorisée.")

    @api.model
    def _validate_runtime_comment_target(self, payload):
        entity_type = payload.get("entityType")
        entity_id = str(payload.get("entityId") or "")
        if entity_type == "task":
            domain = [
                ("company_id", "=", self.env.company.id),
                ("source_table", "=", "teem_task"),
            ]
            if entity_id.isdigit():
                domain.extend([("odoo_model", "=", "project.task"), ("odoo_res_id", "=", int(entity_id))])
            else:
                domain.append(("source_id", "=", entity_id))
            archives = self.search(domain, limit=2)
            if len(archives) != 1:
                raise AccessError("La tâche cible du commentaire est absente ou ambiguë.")
            self._validate_runtime_link({
                "source_table": "teem_task",
                "kind": archives.kind,
                "company_id": archives.company_id.id,
                "source_id": archives.source_id,
                "payload": archives.payload,
                "payload_sha256": archives.payload_sha256,
                "secret_status": archives.secret_status,
                "odoo_model": archives.odoo_model,
                "odoo_res_id": archives.odoo_res_id,
            })
            return
        if entity_type != "proposition" or not RUNTIME_SOURCE_ID.fullmatch(entity_id) or entity_id != entity_id.lower():
            raise AccessError("La cible du commentaire runtime Teem est invalide.")
        archives = self.search([
            ("company_id", "=", self.env.company.id),
            ("source_table", "=", "teem_proposition"),
            ("source_id", "=", entity_id),
        ], limit=2)
        if len(archives) != 1:
            raise AccessError("La proposition cible du commentaire est absente ou ambiguë.")
        archive = archives[0]
        if archive.kind != "proposition" or archive.odoo_model or archive.odoo_res_id or archive.secret_status != "not_secret" or not isinstance(archive.payload, dict) or (archive.payload.get("sourceId") or archive.payload.get("source_id") or archive.payload.get("id")) != entity_id or archive.payload_sha256 != historical_payload_hash(archive.payload):
            raise AccessError("La proposition cible du commentaire est hors périmètre.")
        self._validate_historical_archive_only({
            "source_table": "teem_proposition",
            "kind": archive.kind,
            "company_id": archive.company_id.id,
            "source_id": archive.source_id,
            "payload": archive.payload,
            "payload_sha256": archive.payload_sha256,
            "secret_status": archive.secret_status,
            "odoo_model": archive.odoo_model,
            "odoo_res_id": archive.odoo_res_id,
        })

    @api.model
    def _validate_historical_archive_only(self, vals):
        source_table = vals.get("source_table")
        source_id = str(vals.get("source_id") or "")
        payload = vals.get("payload")
        migration = payload.get("_migration") if isinstance(payload, dict) else None
        expected_kind = HISTORICAL_TABLE_KINDS.get(source_table)
        if (
            expected_kind is None
            or vals.get("kind") != expected_kind
            or vals.get("company_id") != self.env.company.id
            or not RUNTIME_SOURCE_ID.fullmatch(source_id)
            or source_id != source_id.lower()
            or not isinstance(payload, dict)
            or not isinstance(migration, dict)
            or migration.get("projector") != "local_teem_projector"
            or migration.get("format_version") != 1
            or migration.get("mode") != "historical"
            or migration.get("source_table") != source_table
            or migration.get("source_id") != source_id
            or vals.get("odoo_model")
            or vals.get("odoo_res_id")
            or not isinstance(payload.get("sourceId") or payload.get("source_id") or payload.get("id"), str)
            or (payload.get("sourceId") or payload.get("source_id") or payload.get("id")) != source_id
            or vals.get("payload_sha256") != historical_payload_hash(payload)
        ):
            raise AccessError("L'archive historique archive-only Teem est incohérente.")
        if source_table in HISTORICAL_SECRET_TABLES:
            if vals.get("secret_status") != "encrypted":
                raise AccessError("Une archive historique sensible doit rester chiffrée.")
            _assert_no_secret_values(payload, allow_encrypted=True)
        elif vals.get("secret_status") != "not_secret":
            raise AccessError("Une archive historique archive-only non sensible doit être not_secret.")
        return True

    @api.model
    def validate_runtime_link(self, source_table, source_id, runtime_capability=None):
        self._assert_runtime_api_user()
        self._assert_runtime_capability(runtime_capability)
        if source_table not in self._NATIVE_MODELS and source_table not in self._RUNTIME_ARCHIVE_TABLES or not RUNTIME_SOURCE_ID.fullmatch(str(source_id or "")) or str(source_id) != str(source_id).lower():
            raise AccessError("L'identité runtime Teem à valider est invalide.")
        scoped = self._api_sudo_scope()
        archives = scoped.search([
            ("company_id", "=", self.env.company.id),
            ("source_table", "=", source_table),
            ("source_id", "=", str(source_id)),
        ], limit=2)
        if len(archives) != 1:
            raise AccessError("Le lien runtime Teem est absent ou ambigu.")
        archive = archives[0]
        values = {
            "source_table": source_table,
            "kind": archive.kind,
            "company_id": archive.company_id.id,
            "source_id": archive.source_id,
            "payload": archive.payload,
            "payload_sha256": archive.payload_sha256,
            "secret_status": archive.secret_status,
            "odoo_model": archive.odoo_model,
            "odoo_res_id": archive.odoo_res_id,
        }
        if source_table in self._RUNTIME_ARCHIVE_TABLES:
            if archive.odoo_model or archive.odoo_res_id:
                raise AccessError("L'archive runtime non native est liée à un record inattendu.")
            scoped._validate_runtime_link(values)
            if source_table == "teem_comment":
                scoped._validate_runtime_comment_target(archive.payload)
            return True
        if not archive.odoo_res_id:
            raise AccessError("Le lien runtime Teem est absent ou ambigu.")
        if isinstance(archive.payload, dict) and isinstance(archive.payload.get("_migration"), dict):
            scoped._validate_managed_native_identity(values)
        else:
            scoped._validate_runtime_link(values)
        return True

    @api.model
    def validate_historical_archive(self, source_table, source_id, runtime_capability=None):
        self._assert_runtime_api_user()
        self._assert_runtime_capability(runtime_capability)
        source_id = str(source_id or "")
        if source_table not in HISTORICAL_ARCHIVE_TABLES or not RUNTIME_SOURCE_ID.fullmatch(source_id) or source_id != source_id.lower():
            raise AccessError("L'identité historique Teem à valider est invalide.")
        scoped = self._api_sudo_scope()
        archives = scoped.search([
            ("company_id", "=", self.env.company.id),
            ("source_table", "=", source_table),
            ("source_id", "=", source_id),
        ], limit=2)
        if len(archives) != 1:
            raise AccessError("L'archive historique Teem est absente ou ambiguë.")
        archive = archives[0]
        values = {
            "source_table": source_table,
            "kind": archive.kind,
            "company_id": archive.company_id.id,
            "source_id": archive.source_id,
            "payload": archive.payload,
            "payload_sha256": archive.payload_sha256,
            "secret_status": archive.secret_status,
            "odoo_model": archive.odoo_model,
            "odoo_res_id": archive.odoo_res_id,
        }
        if source_table in self._NATIVE_MODELS:
            scoped._validate_managed_native_identity(values)
        else:
            scoped._validate_historical_archive_only(values)
        return True

    @api.model
    def _validate_native_runtime_values(self, source_table, native_values, source_id, archive_payload=None):
        model_name = self._NATIVE_MODELS.get(source_table)
        if not model_name or set(native_values) - NATIVE_VALUE_KEYS[model_name]:
            raise AccessError("Les valeurs natives runtime Teem contiennent un champ non autorisé.")
        native_values = dict(native_values)
        archive_payload = archive_payload if isinstance(archive_payload, dict) else {}
        if archive_payload.get("sourceId") != source_id:
            raise AccessError("Le payload runtime Teem ne correspond pas à l'identité native.")
        metadata = native_values.get("kiveclair_teem_metadata")
        if native_values.get("kiveclair_teem_managed") is False or not isinstance(metadata, dict) or metadata.get("source_id") != source_id:
            raise AccessError("Les valeurs natives runtime Teem ne portent pas une identité valide.")
        allowed_metadata = {
            "project.task": {"source_id", "responsable", "statut"},
            "event.event": {"source_id", "pole", "intervenant", "lieu", "statut"},
            "account.move": {"source_id", "type", "categorie", "par"},
        }[model_name]
        if set(metadata) - allowed_metadata:
            raise AccessError("Les metadata natives runtime Teem contiennent un champ non autorisé.")
        native_values["kiveclair_teem_managed"] = True
        if model_name == "project.task":
            project = self.env["project.project"].browse(native_values.get("project_id")).exists()
            if not project or self._exact_teem_project(project.id).id != project.id:
                raise AccessError("La tâche runtime Teem est hors du projet ou de la société.")
            expected_deadline = runtime_date(archive_payload["deadline"]) if archive_payload.get("deadline") else ""
            expected_stage = "Done" if archive_payload.get("statut") == "done" else "This Week" if archive_payload.get("statut") == "progress" else "Today" if archive_payload.get("urgent") else "Later"
            stage = self.env["project.task.type"].browse(native_values.get("stage_id")).exists()
            if runtime_text(native_values.get("name")) != runtime_text(archive_payload.get("titre") or "Tâche Kiveclair") or runtime_text(native_values.get("description")) != runtime_text(archive_payload.get("detail")) or runtime_text(native_values.get("date_deadline")) != expected_deadline or runtime_text(native_values.get("priority") or "0") != ("1" if archive_payload.get("urgent") else "0"):
                raise AccessError("Les valeurs natives de la tâche divergent du payload runtime.")
            if metadata.get("responsable", "") != runtime_text(archive_payload.get("responsable")) or metadata.get("statut") != archive_payload.get("statut") or not stage or project.id not in stage.project_ids.ids or stage.name != expected_stage:
                raise AccessError("Les metadata ou l'étape de la tâche divergent du payload runtime.")
        elif model_name == "event.event":
            company_id = native_values.get("company_id")
            if company_id != self.env.company.id:
                raise AccessError("L'événement runtime Teem est hors société.")
            expected_date = runtime_date(archive_payload.get("dateStr"))
            expected_description = "\n".join(
                f"{label}: {runtime_text(archive_payload.get(key))}"
                for label, key in (("Pôle", "pole"), ("Intervenant", "intervenant"), ("Lieu", "lieu"), ("Statut", "statut"))
                if runtime_text(archive_payload.get(key))
            )
            if runtime_text(native_values.get("name")) != runtime_text(archive_payload.get("sujet") or "Événement Kiveclair") or runtime_text(native_values.get("date_begin")) != f"{expected_date} 09:00:00" or runtime_text(native_values.get("date_end")) != f"{expected_date} 10:00:00" or runtime_text(native_values.get("description")) != expected_description:
                raise AccessError("Les valeurs natives de l'événement divergent du payload runtime.")
            if any(metadata.get(key, "") != runtime_text(archive_payload.get(key)) for key in ("pole", "intervenant", "lieu", "statut")):
                raise AccessError("Les metadata de l'événement divergent du payload runtime.")
        else:
            if native_values.get("move_type") != "entry" or native_values.get("ref") != f"TEEM/{source_id}":
                raise AccessError("L'écriture runtime Teem doit porter une référence TEEM exacte.")
            native_narration = runtime_narration_text(native_values.get("narration"))
            expected_narration = runtime_narration_text(runtime_transaction_narration(archive_payload))
            if runtime_text(native_values.get("date")) != runtime_date(archive_payload.get("dateStr")) or native_narration != expected_narration:
                raise AccessError("Les valeurs générales de l'écriture divergent du payload runtime.")
            transaction_type = metadata.get("type")
            if transaction_type not in {"debit", "credit"}:
                raise AccessError("Le type de transaction runtime Teem est invalide.")
            if metadata.get("categorie", "") != runtime_text(archive_payload.get("categorie")) or metadata.get("par", "") != runtime_text(archive_payload.get("par")):
                raise AccessError("Les metadata de la transaction divergent du payload runtime.")
            if "company_id" not in native_values or not native_values.get("company_id"):
                raise AccessError("Une écriture runtime doit porter la société exacte de l'utilisateur.")
            company_id = native_values.get("company_id")
            if company_id != self.env.company.id:
                raise AccessError("L'écriture runtime Teem est hors société.")
            journal = self.env["account.journal"].browse(native_values.get("journal_id")).exists()
            if not journal or journal.company_id != self.env.company or journal.type not in {"bank", "cash"}:
                raise AccessError("Le journal runtime Teem est hors société ou hors allowlist.")
            cash_account = journal.default_account_id
            if not cash_account or self.env.company not in cash_account.company_ids or cash_account.account_type != "asset_cash":
                raise AccessError("Le journal runtime Teem ne possède pas de compte de trésorerie autorisé.")
            lines = native_values.get("line_ids")
            if not isinstance(lines, (list, tuple)) or len(lines) != 2:
                raise AccessError("L'écriture runtime Teem doit fournir ses lignes.")
            debit_total = Decimal("0")
            credit_total = Decimal("0")
            parsed_lines = []
            for command in lines:
                if not isinstance(command, (list, tuple)) or len(command) != 3 or command[0] != 0 or command[1] != 0 or not isinstance(command[2], dict):
                    raise AccessError("Les lignes runtime Teem sont invalides.")
                line = command[2]
                if set(line) - {"name", "account_id", "debit", "credit"}:
                    raise AccessError("Une ligne runtime Teem contient un champ non autorisé.")
                if runtime_text(line.get("name")) != runtime_text(archive_payload.get("description")) and runtime_text(line.get("name")) != "Transaction Kiveclair":
                    raise AccessError("Une ligne runtime Teem diverge du payload.")
                account = self.env["account.account"].browse(line.get("account_id")).exists()
                if not account or self.env.company not in account.company_ids:
                    raise AccessError("Un compte runtime Teem est hors société.")
                try:
                    debit = Decimal(str(line.get("debit") or "0"))
                    credit = Decimal(str(line.get("credit") or "0"))
                except (InvalidOperation, ValueError):
                    raise AccessError("Un montant runtime Teem est invalide.")
                if not debit.is_finite() or not credit.is_finite() or debit < 0 or credit < 0 or (debit and credit) or not (debit or credit):
                    raise AccessError("Une ligne runtime Teem doit porter un débit ou un crédit positif.")
                debit_total += debit
                credit_total += credit
                parsed_lines.append((account, debit, credit))
            if debit_total <= 0 or debit_total != credit_total:
                raise AccessError("L'écriture runtime Teem doit être équilibrée.")
            cash_lines = [line for line in parsed_lines if line[0].id == cash_account.id]
            other_lines = [line for line in parsed_lines if line[0].id != cash_account.id]
            if len(cash_lines) != 1 or len(other_lines) != 1:
                raise AccessError("L'écriture runtime Teem doit utiliser le compte de trésorerie du journal et un seul compte métier.")
            other_account = other_lines[0][0]
            allowed_other_types = {"income", "income_other"} if transaction_type == "credit" else {"expense", "expense_depreciation"}
            if other_account.account_type not in allowed_other_types:
                raise AccessError("Le compte métier de l'écriture runtime Teem est hors allowlist.")
            cash_debit, cash_credit = cash_lines[0][1], cash_lines[0][2]
            other_debit, other_credit = other_lines[0][1], other_lines[0][2]
            if transaction_type == "credit":
                valid_direction = cash_debit == other_credit and cash_credit == 0 and other_debit == 0
            else:
                valid_direction = cash_credit == other_debit and cash_debit == 0 and other_credit == 0
            if not valid_direction:
                raise AccessError("Le sens des lignes runtime Teem est invalide.")
            if not isinstance(archive_payload, dict) or archive_payload.get("sourceId") != source_id:
                raise AccessError("Le payload transaction runtime ne correspond pas à l'identité native.")
            try:
                payload_amount = Decimal(str(archive_payload.get("montant") or ""))
            except (InvalidOperation, ValueError):
                payload_amount = Decimal("-1")
            if archive_payload.get("type") != transaction_type or not payload_amount.is_finite() or payload_amount <= 0 or payload_amount > Decimal("1000000000") or debit_total != payload_amount:
                raise AccessError("Le montant/type de l'écriture ne correspond pas au payload runtime.")
            native_values["company_id"] = self.env.company.id
        return native_values

    @api.model
    def _native_values_from_record(self, model_name, record):
        if model_name == "project.task":
            return {
                "name": record.name,
                "description": record.description,
                "date_deadline": record.date_deadline,
                "priority": record.priority,
                "project_id": record.project_id.id,
                "stage_id": record.stage_id.id,
                "kiveclair_teem_managed": record.kiveclair_teem_managed,
                "kiveclair_teem_metadata": record.kiveclair_teem_metadata,
            }
        if model_name == "event.event":
            return {
                "name": record.name,
                "date_begin": record.date_begin,
                "date_end": record.date_end,
                "description": record.description,
                "company_id": record.company_id.id,
                "kiveclair_teem_managed": record.kiveclair_teem_managed,
                "kiveclair_teem_metadata": record.kiveclair_teem_metadata,
            }
        return {
            "move_type": record.move_type,
            "date": record.date,
            "ref": record.ref,
            "journal_id": record.journal_id.id,
            "company_id": record.company_id.id,
            "narration": record.narration,
            "line_ids": [
                [0, 0, {"name": line.name, "account_id": line.account_id.id, "debit": line.debit, "credit": line.credit}]
                for line in record.line_ids
            ],
            "kiveclair_teem_managed": record.kiveclair_teem_managed,
            "kiveclair_teem_metadata": record.kiveclair_teem_metadata,
        }

    @api.model
    def create_runtime_linked(self, source_table, native_values, archive_values, runtime_capability=None):
        self._assert_runtime_api_user()
        self._assert_runtime_capability(runtime_capability)
        expected_model = self._NATIVE_MODELS.get(source_table)
        archive_only = source_table in self._RUNTIME_ARCHIVE_TABLES
        if (not expected_model and not archive_only) or not isinstance(native_values, dict) or not isinstance(archive_values, dict):
            raise AccessError("Le lien runtime natif Teem est invalide.")
        if archive_only and native_values:
            raise AccessError("Une archive runtime non native ne peut pas porter de valeurs natives.")
        native_values = dict(native_values)
        archive_values = dict(archive_values)
        if set(archive_values) - ARCHIVE_RUNTIME_KEYS:
            raise AccessError("Les valeurs d'archive runtime Teem contiennent un champ non autorisé.")
        source_id = str(archive_values.get("source_id") or "")
        if not RUNTIME_SOURCE_ID.fullmatch(source_id) or source_id != source_id.lower():
            raise AccessError("L'identifiant source runtime doit être un UUID valide.")
        archive_values.update(
            {
                "source_table": source_table,
                "kind": SOURCE_KINDS[source_table],
                "company_id": self.env.company.id,
                "secret_status": "not_secret",
            }
        )
        scoped = self._api_sudo_scope()
        scoped._validate_runtime_payload(archive_values)
        scoped._lock_runtime_identity(source_table, source_id)
        existing = scoped.search(
            [("company_id", "=", self.env.company.id), ("source_table", "=", source_table), ("source_id", "=", source_id)],
            limit=2,
        )
        if len(existing) > 1:
            raise AccessError("Plusieurs archives runtime portent la même identité source.")
        if existing:
            current = existing[0]
            if current.secret_status != "not_secret" or current.payload_sha256 != archive_values["payload_sha256"] or (not archive_only and (current.odoo_model != expected_model or not current.odoo_res_id)) or (archive_only and (current.odoo_model or current.odoo_res_id)):
                raise AccessError("L'archive runtime existante est incomplète ou divergente.")
            if archive_only and (current.odoo_model or current.odoo_res_id):
                raise AccessError("L'archive runtime non native existante est liée à un record inattendu.")
            linked_values = dict(archive_values, odoo_model=expected_model, odoo_res_id=current.odoo_res_id)
            scoped._validate_runtime_link(linked_values)
            return {"odoo_res_id": current.odoo_res_id, "archive_id": current.id}
        if archive_only:
            with runtime_mutation_guard(self.env.user.company_id.id), runtime_archive_create_guard(RUNTIME_ARCHIVE_CREATE_TOKEN):
                archive = scoped.create(archive_values)
            return {"odoo_res_id": False, "archive_id": archive.id}
        native_values = scoped._validate_native_runtime_values(source_table, native_values, source_id, archive_values.get("payload"))
        candidate_domain = [("kiveclair_teem_managed", "=", True)]
        if expected_model == "project.task":
            candidate_domain.append(("project_id", "=", native_values.get("project_id")))
        else:
            candidate_domain.append(("company_id", "=", self.env.company.id))
        if expected_model == "account.move":
            candidate_domain.append(("ref", "=", f"TEEM/{source_id}"))
        candidates = scoped.env[expected_model].search(candidate_domain)
        orphan_matches = [record for record in candidates if isinstance(record.kiveclair_teem_metadata, dict) and record.kiveclair_teem_metadata.get("source_id") == source_id]
        if orphan_matches:
            raise AccessError("Un record natif Teem porte déjà cette identité sans archive exacte.")
        with runtime_mutation_guard(self.env.user.company_id.id), runtime_archive_create_guard(RUNTIME_ARCHIVE_CREATE_TOKEN):
            if expected_model == "account.move":
                create_values = dict(native_values)
                create_values["kiveclair_teem_managed"] = False
                record = scoped.env[expected_model].create(create_values)
                record.write({"kiveclair_teem_managed": True})
            else:
                record = scoped.env[expected_model].create(native_values)
            archive_values.update(
                {
                    "odoo_model": expected_model,
                    "odoo_res_id": record.id,
                }
            )
            scoped._validate_runtime_link(archive_values)
            archive = scoped.create(archive_values)
        return {"odoo_res_id": record.id, "archive_id": archive.id}

    @api.model
    def update_runtime_linked(self, source_table, native_values, archive_values, runtime_capability=None):
        self._assert_runtime_api_user()
        self._assert_runtime_capability(runtime_capability)
        expected_model = self._NATIVE_MODELS.get(source_table)
        archive_only = source_table == "teem_setting"
        if (not expected_model and not archive_only) or not isinstance(native_values, dict) or not isinstance(archive_values, dict):
            raise AccessError("La mise à jour runtime native Teem est invalide.")
        if archive_only and native_values:
            raise AccessError("Un réglage runtime Teem ne peut pas porter de valeurs natives.")
        archive_values = dict(archive_values)
        expected_payload_sha256 = archive_values.pop("expected_payload_sha256", None)
        if set(archive_values) - ARCHIVE_RUNTIME_KEYS:
            raise AccessError("Les valeurs d'archive runtime Teem contiennent un champ non autorisé.")
        source_id = str(archive_values.get("source_id") or "")
        if not RUNTIME_SOURCE_ID.fullmatch(source_id) or source_id != source_id.lower() or not re.fullmatch(r"[0-9a-f]{64}", str(expected_payload_sha256 or "")):
            raise AccessError("L'identifiant source runtime doit être un UUID valide.")
        archive_values.update({
            "source_table": source_table,
            "kind": SOURCE_KINDS[source_table],
            "company_id": self.env.company.id,
            "secret_status": "not_secret",
        })
        scoped = self._api_sudo_scope()
        scoped._validate_runtime_payload(archive_values)
        scoped._lock_runtime_identity(source_table, source_id)
        archives = scoped.search([
            ("company_id", "=", self.env.company.id),
            ("source_table", "=", source_table),
            ("source_id", "=", source_id),
        ], limit=2)
        if len(archives) != 1:
            raise AccessError("L'archive runtime à modifier est absente ou ambiguë.")
        archive = archives[0]
        if archive.payload_sha256 != expected_payload_sha256:
            raise AccessError("La ressource runtime a changé depuis sa lecture.")
        if archive_only:
            current_values = {
                "source_table": source_table,
                "kind": archive.kind,
                "company_id": archive.company_id.id,
                "source_id": archive.source_id,
                "payload": archive.payload,
                "payload_sha256": archive.payload_sha256,
                "secret_status": archive.secret_status,
            }
            if archive.kind != SOURCE_KINDS[source_table] or archive.odoo_model or archive.odoo_res_id:
                raise AccessError("L'archive du réglage runtime est liée à un record natif inattendu.")
            scoped._validate_runtime_payload(current_values)
            with runtime_mutation_guard(self.env.user.company_id.id):
                archive.write({"payload": archive_values["payload"], "payload_sha256": archive_values["payload_sha256"]})
            return {"archive_id": archive.id}
        if archive.odoo_model != expected_model or not archive.odoo_res_id:
            raise AccessError("L'archive runtime à modifier est absente ou ambiguë.")
        historical = isinstance(archive.payload, dict) and isinstance(archive.payload.get("_migration"), dict)
        current_values = {
            "source_table": source_table,
            "kind": archive.kind,
            "company_id": archive.company_id.id,
            "source_id": archive.source_id,
            "payload": archive.payload,
            "payload_sha256": archive.payload_sha256,
            "secret_status": archive.secret_status,
            "odoo_model": archive.odoo_model,
            "odoo_res_id": archive.odoo_res_id,
        }
        if isinstance(archive.payload, dict) and isinstance(archive.payload.get("_migration"), dict):
            scoped._validate_managed_native_identity(current_values)
        else:
            scoped._validate_runtime_link(current_values)
        record = scoped.env[expected_model].browse(archive.odoo_res_id).exists()
        if len(record) != 1:
            raise AccessError("Le record natif runtime à modifier est introuvable.")
        if historical:
            # Conversion contrôlée one-way : l'archive historique devient runtime.
            # Les métadonnées de création immuables sont préservées depuis le payload historique.
            new_payload = dict(archive_values["payload"])
            for key in ("createdAt", "createdBy"):
                if key not in new_payload and key in archive.payload:
                    new_payload[key] = archive.payload[key]
            new_payload_sha = hashlib.sha256(canonical_runtime_payload(new_payload).encode("utf-8")).hexdigest()
            proposed = dict(archive_values, payload=new_payload, payload_sha256=new_payload_sha)
            scoped._validate_runtime_payload(proposed)
            new_native_values = scoped._validate_native_runtime_values(source_table, native_values, source_id, new_payload)
            with runtime_mutation_guard(self.env.user.company_id.id):
                record.write(new_native_values)
                updated_values = dict(proposed, odoo_model=expected_model, odoo_res_id=record.id)
                scoped._validate_runtime_link(updated_values)
                archive.write({"payload": new_payload, "payload_sha256": new_payload_sha})
            return {"odoo_res_id": record.id, "archive_id": archive.id}
        new_native_values = scoped._validate_native_runtime_values(source_table, native_values, source_id, archive_values["payload"])
        with runtime_mutation_guard(self.env.user.company_id.id):
            record.write(new_native_values)
            updated_values = dict(archive_values, odoo_model=expected_model, odoo_res_id=record.id)
            scoped._validate_runtime_link(updated_values)
            archive.write({"payload": archive_values["payload"], "payload_sha256": archive_values["payload_sha256"]})
        return {"odoo_res_id": record.id, "archive_id": archive.id}

    @api.model_create_multi
    def create(self, vals_list):
        if not self.env.is_superuser() or not runtime_mutation_allowed() or not runtime_archive_create_allowed() or runtime_archive_create_token() is not RUNTIME_ARCHIVE_CREATE_TOKEN:
            raise AccessError("Les archives Teem ne peuvent être créées que par un chemin contrôlé.")
        for vals in vals_list:
            source_table = vals.get("source_table")
            source_id = vals.get("source_id")
            payload = vals.get("payload")
            if vals.get("company_id") != self.env.company.id or not isinstance(source_table, str) or not isinstance(source_id, str) or not RUNTIME_SOURCE_ID.fullmatch(source_id) or source_id != source_id.lower() or not isinstance(payload, dict) or vals.get("secret_status") not in {"not_secret", "encrypted"}:
                raise AccessError("L'archive Teem possède une identité ou une société invalide.")
            if isinstance(payload.get("_migration"), dict):
                expected_kind = HISTORICAL_TABLE_KINDS.get(source_table)
                expected_model = self._NATIVE_MODELS.get(source_table) or HISTORICAL_NATIVE_MODELS.get(source_table)
                if expected_kind is None or vals.get("kind") != expected_kind:
                    raise AccessError("La table et le type de l'archive historique Teem sont incohérents.")
                if source_table in HISTORICAL_SECRET_TABLES and vals.get("secret_status") != "encrypted":
                    raise AccessError("Une archive historique sensible doit rester chiffrée.")
                payload_source_id = payload.get("sourceId") or payload.get("source_id") or payload.get("id")
                if not isinstance(payload_source_id, str) or payload_source_id != source_id:
                    raise AccessError("L'identité source de l'archive historique diverge de son payload.")
                if expected_model:
                    if vals.get("odoo_model") != expected_model or not vals.get("odoo_res_id"):
                        raise AccessError("Une archive historique liée doit référencer son modèle et son ID natifs.")
                    self._validate_managed_native_identity(vals)
                elif vals.get("odoo_model") or vals.get("odoo_res_id"):
                    raise AccessError("Une archive historique archive-only ne peut pas porter de lien natif.")
                else:
                    self._validate_historical_archive_only(vals)
                expected_hash = historical_payload_hash(payload)
            elif vals.get("source_table") in RUNTIME_PAYLOAD_KEYS:
                self._validate_runtime_payload(dict(vals, source_table=vals.get("source_table")))
                expected_hash = hashlib.sha256(canonical_runtime_payload(payload).encode("utf-8")).hexdigest()
            else:
                raise AccessError("La table source de l'archive Teem est inconnue ou non autorisée.")
            if vals.get("payload_sha256") != expected_hash:
                raise AccessError("L'empreinte du payload archive Teem est invalide.")
            _assert_no_secret_values(payload, allow_encrypted=vals.get("secret_status") == "encrypted")
        now = fields.Datetime.now()
        for vals in vals_list:
            vals.setdefault("imported_at", now)
            vals.setdefault("last_seen_at", now)
        return super().create(vals_list)

    def write(self, vals):
        if self.env.is_superuser() and not runtime_mutation_allowed():
            raise AccessError("Les archives Teem sont immuables hors chemin contrôlé.")
        if not self.env.is_superuser():
            raise AccessError("L'archive Teem est immuable pour les utilisateurs applicatifs.")
        vals = dict(vals)
        allowed = {"payload", "payload_sha256", "last_seen_at"}
        if set(vals) - allowed:
            raise AccessError("Les champs d'une archive Teem sont immuables hors payload contrôlé.")
        for record in self:
            current = {
                "source_table": record.source_table,
                "kind": record.kind,
                "company_id": record.company_id.id,
                "source_id": record.source_id,
                "payload": record.payload,
                "payload_sha256": record.payload_sha256,
                "secret_status": record.secret_status,
                "odoo_model": record.odoo_model,
                "odoo_res_id": record.odoo_res_id,
            }
            if isinstance(record.payload, dict) and isinstance(record.payload.get("_migration"), dict):
                if record.odoo_model or record.odoo_res_id:
                    self._validate_managed_native_identity(current)
                else:
                    self._validate_historical_archive_only(current)
            else:
                self._validate_runtime_link(current)
            if "payload" in vals or "payload_sha256" in vals:
                proposed = dict(current, payload=vals.get("payload", record.payload), payload_sha256=vals.get("payload_sha256", record.payload_sha256))
                if not isinstance(proposed["payload"], dict) or not isinstance(proposed["payload"].get("_migration"), dict):
                    self._validate_runtime_payload(proposed)
                elif proposed.get("odoo_model") or proposed.get("odoo_res_id"):
                    self._validate_managed_native_identity(proposed)
                else:
                    self._validate_historical_archive_only(proposed)
        vals.setdefault("last_seen_at", fields.Datetime.now())
        return super().write(vals)

    def unlink(self):
        raise AccessError("Les archives Teem sont immuables et ne peuvent pas être supprimées.")
