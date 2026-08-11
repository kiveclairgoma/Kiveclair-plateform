from odoo import api, fields, models
from odoo.exceptions import AccessError


PROJECT_NAME = "Kiveclair — Teem historique"


class KiveclairTeemArchive(models.Model):
    _name = "kiveclair.teem.archive"
    _description = "Archive de migration Teem"
    _order = "source_table, source_id"

    source_table = fields.Char(required=True, index=True, readonly=True)
    source_id = fields.Char(required=True, index=True, readonly=True)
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
        "UNIQUE(source_table, source_id)",
        "Une ligne source ne peut apparaître qu'une seule fois dans l'archive Teem.",
    )

    _NATIVE_MODELS = {
        "teem_task": "project.task",
        "teem_event": "event.event",
        "teem_transaction": "account.move",
    }

    @api.model
    def _validate_runtime_link(self, vals):
        source_table = vals.get("source_table")
        model_name = vals.get("odoo_model") or False
        res_id = vals.get("odoo_res_id") or False
        expected_model = self._NATIVE_MODELS.get(source_table)
        if expected_model:
            if model_name != expected_model or not res_id:
                raise AccessError("Une archive Teem native doit référencer son modèle et son ID autorisés.")
            record = self.env[expected_model].browse(res_id).exists()
            if not record or not record.kiveclair_teem_managed:
                raise AccessError("L'archive Teem ne peut référencer qu'un record natif géré.")
            if expected_model == "project.task" and (
                record.project_id.name != PROJECT_NAME or record.project_id.company_id != self.env.company
            ):
                raise AccessError("La tâche archivée est hors du projet ou de la société Teem.")
            if expected_model in ("event.event", "account.move") and record.company_id != self.env.company:
                raise AccessError("Le record archivé appartient à une autre société.")
            linked = self.search(
                [("source_table", "=", source_table), ("odoo_model", "=", model_name), ("odoo_res_id", "=", res_id)],
                limit=1,
            )
            if linked and linked.source_id != vals.get("source_id"):
                raise AccessError("Le record natif est déjà lié à une autre archive Teem.")
        elif model_name or res_id:
            raise AccessError("Le modèle natif de l'archive Teem n'est pas autorisé.")
        elif source_table not in ("teem_swap", "teem_setting", "teem_comment"):
            raise AccessError("La table source runtime n'est pas autorisée.")

    @api.model_create_multi
    def create(self, vals_list):
        if not self.env.is_superuser():
            for vals in vals_list:
                self._validate_runtime_link(vals)
        now = fields.Datetime.now()
        for vals in vals_list:
            vals.setdefault("imported_at", now)
            vals.setdefault("last_seen_at", now)
        return super().create(vals_list)

    def write(self, vals):
        if not self.env.is_superuser():
            raise AccessError("L'archive Teem est immuable pour les utilisateurs applicatifs.")
        vals = dict(vals)
        vals.setdefault("last_seen_at", fields.Datetime.now())
        return super().write(vals)

    def unlink(self):
        if not self.env.is_superuser():
            raise AccessError("L'archive Teem ne peut pas être supprimée par un utilisateur applicatif.")
        return super().unlink()
