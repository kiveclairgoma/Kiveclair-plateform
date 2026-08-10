{
    "name": "Kiveclair Teem bridge",
    "summary": "Projection Odoo et archive immuable des données Teem",
    "version": "19.0.1.0.0",
    "category": "Kiveclair",
    "author": "Kiveclair",
    "license": "LGPL-3",
    "depends": ["base", "project", "event", "account"],
    "data": [
        "security/kiveclair_teem_security.xml",
        "security/ir.model.access.csv",
    ],
    "installable": True,
    "application": False,
}
