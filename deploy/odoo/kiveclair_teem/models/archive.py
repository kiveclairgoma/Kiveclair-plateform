from odoo import api, fields, models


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

    @api.model_create_multi
    def create(self, vals_list):
        now = fields.Datetime.now()
        for vals in vals_list:
            vals.setdefault("imported_at", now)
            vals.setdefault("last_seen_at", now)
        return super().create(vals_list)

    def write(self, vals):
        vals = dict(vals)
        vals.setdefault("last_seen_at", fields.Datetime.now())
        return super().write(vals)
