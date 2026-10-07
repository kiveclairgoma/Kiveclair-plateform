#!/usr/bin/env python
"""
generate-og.py — Génère les images Open Graph 1200×630 de l'écosystème Kiveclair.

Une image par espace (site principal + 5 sous-domaines), déposée dans
`apps/<app>/public/images/og/kiveclair-og.png` — chemin attendu par le
composant SEO du design system (`defaultOgImage()`).

Contraintes de charte respectées :
  - aucune emoji, aucun dégradé décoratif ;
  - palette de `design.md` : encre #0B1220, jaune #F2BF30, texte clair ;
  - police Outfit (celle du site), repli Segoe UI / Arial si absente.

Usage :
    python scripts/generate-og.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent

W, H = 1200, 630

INK = (11, 18, 32)
INK_SOFT = (17, 24, 39)
YELLOW = (242, 191, 48)
WHITE = (255, 255, 255)
MUTED = (148, 163, 184)

FONT_CANDIDATES = [
    ROOT / ".cache" / "fonts" / "Outfit.ttf",
    Path("C:/Windows/Fonts/segoeuib.ttf"),
    Path("C:/Windows/Fonts/arialbd.ttf"),
]

SPACES = [
    {
        "app": "vitrine",
        "logo": "LOGO KIVECLAIR whit.png",
        "eyebrow": "KIVECLAIR",
        "title": "Éduquer, Éclairer, Émanciper",
        "subtitle": "Bitcoin · Intelligence artificielle · Logiciel libre · Entrepreneuriat",
        "domain": "kiveclair.com",
    },
    {
        "app": "academy",
        "logo": "LOGO KIVECLAIR whit.png",
        "eyebrow": "KIVECLAIR ACADEMY",
        "title": "Formations gratuites, à la demande",
        "subtitle": "Parcours guidés, certifications et défi 21 jours",
        "domain": "academy.kiveclair.com",
    },
    {
        "app": "hub",
        "logo": "LOGO KIVECLAIR whit.png",
        "eyebrow": "KIVECLAIR OPEN HUB",
        "title": "Outils, agents & skills open source",
        "subtitle": "Un catalogue public curaté, auditable et réutilisable",
        "domain": "hub.kiveclair.com",
    },
    {
        "app": "community",
        "logo": "LOGO KIVECLAIR whit.png",
        "eyebrow": "KIVECLAIR COMMUNITY",
        "title": "Adhérer, rejoindre un pôle, devenir partenaire",
        "subtitle": "La communauté qui construit l'écosystème tech congolais",
        "domain": "community.kiveclair.com",
    },
    {
        "app": "events",
        "logo": "LOGO KIVECLAIR whit.png",
        "eyebrow": "KIVECLAIR EVENTS",
        "title": "Meetups, conférences et hackathons",
        "subtitle": "L'agenda des rencontres tech en République démocratique du Congo",
        "domain": "events.kiveclair.com",
    },
    {
        "app": "media",
        "logo": "LOGO KIVECLAIR whit.png",
        "eyebrow": "KIVECLAIR MEDIA",
        "title": "Veille, articles et analyses",
        "subtitle": "Bitcoin, IA, open source et entrepreneuriat en Afrique",
        "domain": "media.kiveclair.com",
    },
]


def load_font(size: int, weight: int = 700):
    """Charge Outfit (police variable) au poids demandé, sinon repli système."""
    for path in FONT_CANDIDATES:
        if not path.exists():
            continue
        try:
            font = ImageFont.truetype(str(path), size)
        except OSError:
            continue
        # Outfit est une police variable : on force l'axe de graisse.
        if path.name == "Outfit.ttf":
            try:
                font.set_variation_by_axes([weight])
            except Exception:
                pass
        return font
    return ImageFont.load_default()


def fit_font(draw: ImageDraw.ImageDraw, text: str, max_w: int, start: int, weight: int):
    """Réduit la taille jusqu'à ce que le texte tienne dans max_w."""
    size = start
    while size > 24:
        font = load_font(size, weight)
        if draw.textlength(text, font=font) <= max_w:
            return font
        size -= 2
    return load_font(24, weight)


def build(space: dict) -> Path:
    app_dir = ROOT / "apps" / space["app"]
    out_dir = app_dir / "public" / "images" / "og"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "kiveclair-og.png"

    img = Image.new("RGB", (W, H), INK)
    draw = ImageDraw.Draw(img)

    # Bandeau supérieur légèrement plus clair (profondeur, pas de dégradé).
    draw.rectangle([0, 0, W, 8], fill=YELLOW)
    draw.rectangle([0, 8, W, 120], fill=INK_SOFT)

    # Logo (variante à mot-symbole clair, fond sombre).
    logo_path = app_dir / "public" / "images" / "logo" / space["logo"]
    if logo_path.exists():
        logo = Image.open(logo_path).convert("RGBA")
        target_h = 76
        ratio = target_h / logo.height
        logo = logo.resize((int(logo.width * ratio), target_h), Image.LANCZOS)
        img.paste(logo, (72, 22), logo)

    # Sur-titre d'espace.
    f_eyebrow = load_font(26, 700)
    draw.text((72 + 96, 52), space["eyebrow"], font=f_eyebrow, fill=YELLOW)

    # Titre principal.
    f_title = fit_font(draw, space["title"], W - 144, 82, 800)
    draw.text((72, 250), space["title"], font=f_title, fill=WHITE)

    # Sous-titre.
    f_sub = fit_font(draw, space["subtitle"], W - 144, 34, 400)
    draw.text((72, 250 + f_title.size + 34), space["subtitle"], font=f_sub, fill=MUTED)

    # Pied : filet + domaine.
    draw.rectangle([72, H - 108, 132, H - 102], fill=YELLOW)
    f_domain = load_font(28, 600)
    draw.text((72, H - 86), space["domain"], font=f_domain, fill=WHITE)

    img.save(out_path, "PNG", optimize=True)
    return out_path


def main() -> int:
    for space in SPACES:
        path = build(space)
        size_kb = round(os.path.getsize(path) / 1024)
        print(f"OK  {path.relative_to(ROOT)}  ({size_kb} Ko)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
