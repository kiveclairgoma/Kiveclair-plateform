import re
from contextlib import contextmanager
from threading import local

from odoo import api, fields, models
from odoo.exceptions import AccessError

PROJECT_NAME = "Kiveclair — Teem historique"
API_GROUP = "kiveclair_teem.group_kiveclair_teem_api"
MANAGED_FIELD = "kiveclair_teem_managed"
METADATA_FIELD = "kiveclair_teem_metadata"
RUNTIME_COMPANY_CONTEXT_KEY = "_kiveclair_teem_api_company_id"
RUNTIME_USER_COMPANY_CONTEXT_KEY = "_kiveclair_teem_user_company_id"
SOURCE_ID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.IGNORECASE)


def _is_api_user(recordset):
    return bool(not recordset.env.is_superuser() and recordset.env.user.has_group(API_GROUP))


def _assert_company_anchor(recordset):
    user_company_id = recordset.env.user.company_id.id
    if not user_company_id:
        raise AccessError("L'utilisateur Odoo Teem n'a pas de société d'ancrage.")
    anchor_company_id = user_company_id
    if runtime_mutation_allowed():
        anchor_company_id = runtime_mutation_company_id()
        if not anchor_company_id:
            raise AccessError("La mutation runtime Teem n'a pas de société d'origine.")
    elif recordset.env.is_superuser():
        captured_company = recordset.env.context.get(RUNTIME_USER_COMPANY_CONTEXT_KEY)
        internal_company = recordset.env.context.get(RUNTIME_COMPANY_CONTEXT_KEY)
        if captured_company is None and internal_company is None:
            anchor_company_id = recordset.env.company.id
        else:
            try:
                anchor_company_id = int(captured_company or internal_company)
                internal_company = int(internal_company)
            except (TypeError, ValueError) as error:
                raise AccessError("L'élévation interne Teem sans société d'origine est interdite.") from error
            if internal_company != anchor_company_id:
                raise AccessError("L'élévation interne Teem ne conserve pas la société capturée avant sudo().")
    allowed_company_ids = recordset.env.context.get("allowed_company_ids") or []
    forced_company = recordset.env.context.get("force_company")
    try:
        context_company_ids = {int(company_id) for company_id in allowed_company_ids}
        forced_company_id = int(forced_company) if forced_company is not None else None
    except (TypeError, ValueError) as error:
        raise AccessError("Le contexte multi-société Teem est invalide.") from error
    if context_company_ids and context_company_ids != {anchor_company_id}:
        raise AccessError("Le contexte allowed_company_ids Teem est interdit.")
    if forced_company_id is not None and forced_company_id != anchor_company_id:
        raise AccessError("Le contexte force_company Teem est interdit.")
    if recordset.env.company.id != anchor_company_id:
        raise AccessError("La société effective Teem diverge de user.company_id.")
    return anchor_company_id


_RUNTIME_MUTATION_STATE = local()
RUNTIME_ARCHIVE_CREATE_TOKEN = object()


def runtime_mutation_allowed():
    return bool(getattr(_RUNTIME_MUTATION_STATE, "allowed", False))


def runtime_mutation_company_id():
    return getattr(_RUNTIME_MUTATION_STATE, "company_id", None)


def runtime_archive_create_allowed():
    return bool(getattr(_RUNTIME_MUTATION_STATE, "archive_create_allowed", False))


def runtime_archive_create_token():
    return getattr(_RUNTIME_MUTATION_STATE, "archive_create_token", None)


@contextmanager
def runtime_mutation_guard(company_id=None):
    previous = getattr(_RUNTIME_MUTATION_STATE, "allowed", False)
    previous_company_id = getattr(_RUNTIME_MUTATION_STATE, "company_id", None)
    _RUNTIME_MUTATION_STATE.allowed = True
    if company_id is not None:
        try:
            _RUNTIME_MUTATION_STATE.company_id = int(company_id)
        except (TypeError, ValueError) as error:
            raise AccessError("La société de mutation runtime Teem est invalide.") from error
    try:
        yield
    finally:
        _RUNTIME_MUTATION_STATE.allowed = previous
        _RUNTIME_MUTATION_STATE.company_id = previous_company_id


@contextmanager
def runtime_archive_create_guard(token):
    previous = getattr(_RUNTIME_MUTATION_STATE, "archive_create_allowed", False)
    previous_token = getattr(_RUNTIME_MUTATION_STATE, "archive_create_token", None)
    _RUNTIME_MUTATION_STATE.archive_create_allowed = True
    _RUNTIME_MUTATION_STATE.archive_create_token = token
    try:
        yield
    finally:
        _RUNTIME_MUTATION_STATE.archive_create_allowed = previous
        _RUNTIME_MUTATION_STATE.archive_create_token = previous_token


def _mutation_blocked(recordset, vals=None):
    _assert_company_anchor(recordset)
    if runtime_mutation_allowed():
        return False
    if recordset.env.is_superuser() or _is_api_user(recordset):
        return True
    if any(record.kiveclair_teem_managed for record in recordset):
        return True
    if isinstance(vals, dict) and (MANAGED_FIELD in vals or METADATA_FIELD in vals):
        return True
    return False


def _move_line_mutation_blocked(recordset, vals=None):
    _assert_company_anchor(recordset)
    if runtime_mutation_allowed():
        return False
    if _mutation_blocked(recordset, vals):
        return True
    move_ids = []
    if isinstance(vals, dict) and vals.get("move_id"):
        move_ids.append(vals["move_id"])
    move_ids.extend(recordset.mapped("move_id").ids)
    company_id = _assert_company_anchor(recordset)
    moves = recordset.env["account.move"].sudo().with_context(
        allowed_company_ids=[company_id],
        force_company=company_id,
        **{RUNTIME_COMPANY_CONTEXT_KEY: company_id, RUNTIME_USER_COMPANY_CONTEXT_KEY: company_id},
    ).browse(move_ids).exists()
    return any(move.kiveclair_teem_managed for move in moves)


def _source_id(vals, allowed_keys=None):
    metadata = vals.get(METADATA_FIELD)
    source_id = metadata.get("source_id") if isinstance(metadata, dict) else None
    if not isinstance(source_id, str) or not SOURCE_ID_RE.fullmatch(source_id):
        raise AccessError("Un record Teem API doit porter un UUID source valide.")
    if allowed_keys is not None and set(metadata) - allowed_keys:
        raise AccessError("Les metadata Teem API contiennent un champ non autorisé.")
    return source_id


def _assert_metadata_immutable(record, vals, allowed_keys, enum_fields=None):
    if METADATA_FIELD not in vals:
        return
    source_id = _source_id(vals, allowed_keys)
    metadata = vals[METADATA_FIELD]
    for key, allowed_values in (enum_fields or {}).items():
        if key in metadata and metadata[key] not in allowed_values:
            raise AccessError(f"La metadata Teem contient une valeur {key} invalide.")
    current = record[METADATA_FIELD] if isinstance(record[METADATA_FIELD], dict) else {}
    if current.get("source_id") != source_id:
        raise AccessError("L'identité source Teem ne peut pas être remplacée par l'API.")


def _exact_teem_project(env, project):
    company_id = _assert_company_anchor(env["project.project"])
    projects = env["project.project"].search(
        [("name", "=", PROJECT_NAME), ("company_id", "=", company_id)],
        order="id",
        limit=2,
    )
    if not project or len(projects) != 1 or projects.id != project.id:
        raise AccessError("Le projet Teem exact est introuvable ou ambigu.")
    return project


def _archive_matches_record(record, archive, source_table, model_name):
    company_id = _assert_company_anchor(record)
    expected_kind = {"teem_legacy_identity": "profile", "teem_task": "task", "teem_event": "event", "teem_transaction": "transaction"}.get(source_table)
    if archive.company_id.id != company_id or archive.kind != expected_kind or archive.odoo_model != model_name or archive.odoo_res_id != record.id:
        return False
    metadata = record[METADATA_FIELD] if isinstance(record[METADATA_FIELD], dict) else {}
    source_id = metadata.get("source_id")
    if not isinstance(source_id, str) or source_id != archive.source_id or source_id != source_id.lower() or not SOURCE_ID_RE.fullmatch(source_id):
        return False
    payload = archive.payload
    if archive.secret_status != "not_secret" or not isinstance(payload, dict):
        return False
    values = {
        "source_table": source_table,
        "kind": archive.kind,
        "company_id": archive.company_id.id,
        "source_id": archive.source_id,
        "payload": payload,
        "payload_sha256": archive.payload_sha256,
        "secret_status": archive.secret_status,
        "odoo_model": archive.odoo_model,
        "odoo_res_id": archive.odoo_res_id,
    }
    archive_model = record.env["kiveclair.teem.archive"].sudo().with_context(
        allowed_company_ids=[company_id],
        force_company=company_id,
        _kiveclair_teem_api_company_id=company_id,
    )
    try:
        if isinstance(payload.get("_migration"), dict):
            archive_model._validate_managed_native_identity(values)
        else:
            archive_model._validate_runtime_link(values)
    except AccessError:
        return False
    return True


def _linked_native_ids(recordset, source_table, model_name):
    company_id = _assert_company_anchor(recordset)
    archives = recordset.env["kiveclair.teem.archive"].sudo().with_context(
        allowed_company_ids=[company_id],
        force_company=company_id,
        **{RUNTIME_COMPANY_CONTEXT_KEY: company_id, RUNTIME_USER_COMPANY_CONTEXT_KEY: company_id},
    ).search([
        ("company_id", "=", recordset.env.company.id),
        ("source_table", "=", source_table),
        ("odoo_model", "=", model_name),
    ])
    linked = []
    for archive in archives:
        record = recordset.sudo().with_context(
            allowed_company_ids=[company_id],
            force_company=company_id,
            **{RUNTIME_COMPANY_CONTEXT_KEY: company_id, RUNTIME_USER_COMPANY_CONTEXT_KEY: company_id},
        ).browse(archive.odoo_res_id).exists()
        if len(record) == 1 and _archive_matches_record(record, archive, source_table, model_name):
            linked.append(record.id)
    return linked


def _archive_link_domain(recordset, source_table, model_name, operator, value):
    linked_ids = _linked_native_ids(recordset, source_table, model_name)
    if operator in ("=", "=="):
        return [("id", "in" if value else "not in", linked_ids)]
    if operator == "!=":
        return [("id", "not in" if value else "in", linked_ids)]
    raise AccessError("Opérateur de recherche Teem non supporté.")


def _assert_archive_link(record, source_table, model_name):
    company_id = _assert_company_anchor(record)
    metadata = record[METADATA_FIELD] if isinstance(record[METADATA_FIELD], dict) else {}
    source_id = metadata.get("source_id")
    if not isinstance(source_id, str) or not SOURCE_ID_RE.fullmatch(source_id):
        raise AccessError("Le record Teem ne porte pas une identité source valide.")
    archives = record.env["kiveclair.teem.archive"].sudo().with_context(
        allowed_company_ids=[company_id],
        force_company=company_id,
        **{RUNTIME_COMPANY_CONTEXT_KEY: company_id, RUNTIME_USER_COMPANY_CONTEXT_KEY: company_id},
    ).search([
        ("company_id", "=", company_id),
        ("source_table", "=", source_table),
        ("source_id", "=", source_id),
        ("odoo_model", "=", model_name),
        ("odoo_res_id", "=", record.id),
    ], limit=2)
    if len(archives) != 1 or not _archive_matches_record(record, archives[0], source_table, model_name):
        raise AccessError("Le record Teem doit être lié à une archive exacte avant toute écriture.")
    return archives[0]


def _compute_archive_linked(recordset, source_table, model_name):
    linked_ids = set(_linked_native_ids(recordset, source_table, model_name))
    return {record.id: record.id in linked_ids for record in recordset}


class KiveclairTeemProjectTask(models.Model):
    _inherit = "project.task"

    kiveclair_teem_managed = fields.Boolean(default=False, index=True, copy=False)
    kiveclair_teem_metadata = fields.Json(default=dict, copy=False)
    kiveclair_teem_archive_linked = fields.Boolean(
        compute="_compute_kiveclair_teem_archive_linked",
        search="_search_kiveclair_teem_archive_linked",
        compute_sudo=True,
    )

    def _compute_kiveclair_teem_archive_linked(self):
        linked = _compute_archive_linked(self, "teem_task", "project.task")
        for record in self:
            record.kiveclair_teem_archive_linked = linked.get(record.id, False)

    @api.model
    def _search_kiveclair_teem_archive_linked(self, operator, value):
        return _archive_link_domain(self, "teem_task", "project.task", operator, value)

    @api.model_create_multi
    def create(self, vals_list):
        if any(_mutation_blocked(self, vals) for vals in vals_list):
            raise AccessError("Les tâches Teem ne peuvent être créées que par le service runtime contrôlé.")
        return super().create(vals_list)

    def write(self, vals):
        if _mutation_blocked(self, vals):
            raise AccessError("Les tâches Teem ne peuvent être modifiées que par le service runtime contrôlé.")
        return super().write(vals)

    def unlink(self):
        if _mutation_blocked(self):
            raise AccessError("Les tâches Teem ne peuvent pas être supprimées par l'API.")
        return super().unlink()


class KiveclairTeemEvent(models.Model):
    _inherit = "event.event"

    kiveclair_teem_managed = fields.Boolean(default=False, index=True, copy=False)
    kiveclair_teem_metadata = fields.Json(default=dict, copy=False)
    kiveclair_teem_archive_linked = fields.Boolean(
        compute="_compute_kiveclair_teem_archive_linked",
        search="_search_kiveclair_teem_archive_linked",
        compute_sudo=True,
    )

    def _compute_kiveclair_teem_archive_linked(self):
        linked = _compute_archive_linked(self, "teem_event", "event.event")
        for record in self:
            record.kiveclair_teem_archive_linked = linked.get(record.id, False)

    @api.model
    def _search_kiveclair_teem_archive_linked(self, operator, value):
        return _archive_link_domain(self, "teem_event", "event.event", operator, value)

    @api.model_create_multi
    def create(self, vals_list):
        if any(_mutation_blocked(self, vals) for vals in vals_list):
            raise AccessError("Les événements Teem ne peuvent être créés que par le service runtime contrôlé.")
        return super().create(vals_list)

    def write(self, vals):
        if _mutation_blocked(self, vals):
            raise AccessError("Les événements Teem ne peuvent être modifiés que par le service runtime contrôlé.")
        return super().write(vals)

    def unlink(self):
        if _mutation_blocked(self):
            raise AccessError("Les événements Teem ne peuvent pas être supprimés par l'API.")
        return super().unlink()


class KiveclairTeemMove(models.Model):
    _inherit = "account.move"

    kiveclair_teem_managed = fields.Boolean(default=False, index=True, copy=False)
    kiveclair_teem_metadata = fields.Json(default=dict, copy=False)
    kiveclair_teem_archive_linked = fields.Boolean(
        compute="_compute_kiveclair_teem_archive_linked",
        search="_search_kiveclair_teem_archive_linked",
        compute_sudo=True,
    )

    def _compute_kiveclair_teem_archive_linked(self):
        linked = _compute_archive_linked(self, "teem_transaction", "account.move")
        for record in self:
            record.kiveclair_teem_archive_linked = linked.get(record.id, False)

    @api.model
    def _search_kiveclair_teem_archive_linked(self, operator, value):
        return _archive_link_domain(self, "teem_transaction", "account.move", operator, value)

    @api.model_create_multi
    def create(self, vals_list):
        if not any(_mutation_blocked(self, vals) for vals in vals_list):
            return super().create(vals_list)
        raise AccessError("Les écritures Teem ne peuvent être créées que par le service runtime contrôlé.")

    def write(self, vals):
        if _mutation_blocked(self, vals):
            raise AccessError("Les écritures comptables Teem sont immuables après création.")
        return super().write(vals)

    def unlink(self):
        if _mutation_blocked(self):
            raise AccessError("Les écritures comptables Teem ne peuvent pas être supprimées par l'API.")
        return super().unlink()


class KiveclairTeemMoveLine(models.Model):
    _inherit = "account.move.line"

    @api.model_create_multi
    def create(self, vals_list):
        if any(_move_line_mutation_blocked(self, vals) for vals in vals_list):
            raise AccessError("Les lignes comptables Teem sont créables uniquement avec l'écriture parente.")
        return super().create(vals_list)

    def write(self, vals):
        if _move_line_mutation_blocked(self, vals):
            raise AccessError("Les lignes comptables Teem sont immuables pour l'API.")
        return super().write(vals)

    def unlink(self):
        if _move_line_mutation_blocked(self):
            raise AccessError("Les lignes comptables Teem ne peuvent pas être supprimées par l'API.")
        return super().unlink()


class KiveclairTeemPartner(models.Model):
    _inherit = "res.partner"

    kiveclair_teem_managed = fields.Boolean(default=False, index=True, copy=False)
    kiveclair_teem_metadata = fields.Json(default=dict, copy=False)
    kiveclair_teem_archive_linked = fields.Boolean(
        compute="_compute_kiveclair_teem_archive_linked",
        search="_search_kiveclair_teem_archive_linked",
        compute_sudo=True,
    )

    def _compute_kiveclair_teem_archive_linked(self):
        linked = _compute_archive_linked(self, "teem_legacy_identity", "res.partner")
        for record in self:
            record.kiveclair_teem_archive_linked = linked.get(record.id, False)

    @api.model
    def _search_kiveclair_teem_archive_linked(self, operator, value):
        return _archive_link_domain(self, "teem_legacy_identity", "res.partner", operator, value)

    @api.model_create_multi
    def create(self, vals_list):
        if any(_mutation_blocked(self, vals) for vals in vals_list):
            raise AccessError("Les partenaires Teem ne peuvent être créés que par le projecteur contrôlé.")
        return super().create(vals_list)

    def write(self, vals):
        if _mutation_blocked(self, vals):
            raise AccessError("Les partenaires Teem ne peuvent être modifiés que par le projecteur contrôlé.")
        return super().write(vals)

    def unlink(self):
        if _mutation_blocked(self):
            raise AccessError("Les partenaires Teem ne peuvent pas être supprimés par l'API.")
        return super().unlink()
