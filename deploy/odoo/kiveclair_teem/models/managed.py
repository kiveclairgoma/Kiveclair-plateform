from odoo import api, fields, models
from odoo.exceptions import AccessError

API_GROUP = "kiveclair_teem.group_kiveclair_teem_api"
PROJECT_NAME = "Kiveclair — Teem historique"
MANAGED_FIELD = "kiveclair_teem_managed"
METADATA_FIELD = "kiveclair_teem_metadata"


def _is_api_user(recordset):
    return recordset.env.user.has_group(API_GROUP)


class KiveclairTeemProjectTask(models.Model):
    _inherit = "project.task"

    kiveclair_teem_managed = fields.Boolean(default=False, index=True, copy=False)
    kiveclair_teem_metadata = fields.Json(default=dict, copy=False)

    @api.model_create_multi
    def create(self, vals_list):
        if _is_api_user(self):
            for vals in vals_list:
                project = self.env["project.project"].browse(vals.get("project_id")).exists()
                if not project or project.name != PROJECT_NAME or project.company_id != self.env.company:
                    raise AccessError("Une tâche Teem API doit appartenir au projet Kiveclair.")
                vals[MANAGED_FIELD] = True
        return super().create(vals_list)

    def write(self, vals):
        if _is_api_user(self):
            if any(not record.kiveclair_teem_managed for record in self):
                raise AccessError("La tâche n'est pas gérée par Teem.")
            if vals.get("kiveclair_teem_managed") is False:
                raise AccessError("Le marqueur Teem ne peut pas être retiré par l'API.")
            if "project_id" in vals:
                project = self.env["project.project"].browse(vals["project_id"]).exists()
                if not project or project.name != PROJECT_NAME or project.company_id != self.env.company:
                    raise AccessError("Une tâche Teem API doit rester dans le projet Kiveclair.")
        return super().write(vals)


class KiveclairTeemEvent(models.Model):
    _inherit = "event.event"

    kiveclair_teem_managed = fields.Boolean(default=False, index=True, copy=False)
    kiveclair_teem_metadata = fields.Json(default=dict, copy=False)

    @api.model_create_multi
    def create(self, vals_list):
        if _is_api_user(self):
            for vals in vals_list:
                vals[MANAGED_FIELD] = True
                vals["company_id"] = self.env.company.id
        return super().create(vals_list)

    def write(self, vals):
        if _is_api_user(self):
            if any(not record.kiveclair_teem_managed for record in self):
                raise AccessError("L'événement n'est pas géré par Teem.")
            if vals.get("kiveclair_teem_managed") is False:
                raise AccessError("Le marqueur Teem ne peut pas être retiré par l'API.")
            if "company_id" in vals and vals["company_id"] != self.env.company.id:
                raise AccessError("Un événement Teem doit rester dans la société courante.")
        return super().write(vals)


class KiveclairTeemMove(models.Model):
    _inherit = "account.move"

    kiveclair_teem_managed = fields.Boolean(default=False, index=True, copy=False)
    kiveclair_teem_metadata = fields.Json(default=dict, copy=False)

    @api.model_create_multi
    def create(self, vals_list):
        if _is_api_user(self):
            for vals in vals_list:
                if not str(vals.get("ref", "")).startswith("TEEM/"):
                    raise AccessError("Une écriture Teem API doit porter une référence TEEM/.")
                company_id = vals.get("company_id") or self.env.company.id
                if company_id != self.env.company.id:
                    raise AccessError("Une écriture Teem doit rester dans la société courante.")
                vals[MANAGED_FIELD] = True
                vals["company_id"] = self.env.company.id
        return super().create(vals_list)

    def write(self, vals):
        if _is_api_user(self):
            raise AccessError("Les écritures comptables Teem sont immuables après création.")
        return super().write(vals)


class KiveclairTeemMoveLine(models.Model):
    _inherit = "account.move.line"

    @api.model_create_multi
    def create(self, vals_list):
        if _is_api_user(self):
            for vals in vals_list:
                move = self.env["account.move"].browse(vals.get("move_id")).exists()
                if move and not move.kiveclair_teem_managed:
                    raise AccessError("Une ligne API doit appartenir à une écriture Teem.")
        return super().create(vals_list)
