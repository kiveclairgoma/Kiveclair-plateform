from pathlib import Path
import json
import shutil
import time

env = Path("/opt/data/profiles/kiveclair/.env")
lines = [line for line in env.read_text().splitlines() if not line.startswith("TELEGRAM_HOME_CHANNEL=")]
lines.append("TELEGRAM_HOME_CHANNEL=711510345")
env.write_text("\n".join(lines) + "\n")

p = Path("/opt/data/profiles/kiveclair/cron/jobs.json")
shutil.copy2(p, p.with_name(f"jobs.json.bak-{int(time.time())}"))
data = json.loads(p.read_text())

for job in data["jobs"]:
    if job["id"] == "c7435dbf2515":
        job["enabled"] = False
        job["last_error"] = "Remplacé par /etc/cron.d/hermes-chat-poller (script local, sans appel LLM)."

    if job["id"] == "be33fa44f574":
        job["name"] = "Veille IA Kiveclair — candidats à valider"
        job["deliver"] = "origin"
        job["model"] = {"provider": "deepseek", "model": "deepseek-v4-pro"}
        job["skills"] = ["kiveclair-source-actions", "kiveclair-content-voice"]
        job["attach_to_session"] = True
        job["prompt"] = """Tu es le curateur de veille IA de Kiveclair. Recherche les publications récentes des comptes @EngMoElgaraihy, @nicos_ai, @GoogleAI, @OpenAI, @AnthropicAI, @LangChainAI et @huggingface. Applique le skill kiveclair-source-actions : FxTwitter pour X, puis source primaire officielle pour vérifier toute annonce importante. Ne présente jamais une affirmation sociale non recoupée comme un fait. Compare avec /opt/data/profiles/kiveclair/content/facebook/pending/ et n'inclus aucun doublon. Retiens au maximum 5 candidats utiles à la RDC/Afrique ; pour chacun donne source, fait vérifié, intérêt Kiveclair, risque/droit média et un brouillon Facebook court conforme à la voix Kiveclair. N'enregistre un fichier pending que si la source et la date sont vérifiées. Ne télécharge ni ne republie une vidéo tierce sans droit explicite. Ne publie pas avant validation humaine. Livre le brief dans Telegram ; s'il n'y a rien de solide, dis-le en une phrase."""

    if job["id"] == "fa27fc3b5a8d":
        job["name"] = "Veille Open Hub — dépôts à valider"
        job["deliver"] = "origin"
        job["model"] = {"provider": "deepseek", "model": "deepseek-v4-pro"}
        job["skills"] = ["kiveclair-source-actions"]
        job["attach_to_session"] = True
        job["prompt"] = """Recherche jusqu'à 5 nouveaux outils ou skills open source pertinents pour le Hub Kiveclair. Pour chaque candidat, vérifie le dépôt officiel GitHub, la licence, les stars actuelles, la dernière activité, la documentation et l'absence de doublon dans apps/hub/src/lib/seed.ts. Ne clone et n'exécute aucun code tiers. Ne modifie pas le seed, ne redéploie pas et n'invente aucune commande d'installation. Livre dans Telegram une liste courte à faire valider par Fénelon, avec URL officielle, licence, utilité et risques. Si aucun candidat solide, indique-le clairement."""

p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
print("home configured; cron jobs repaired")
