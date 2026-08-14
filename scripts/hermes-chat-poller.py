#!/usr/bin/env python3
"""Hermes Chat Poller — poll pending agent-chat runs and respond via DeepSeek."""
import subprocess, json, hmac, hashlib, time, urllib.request, sys, os

SECRET = os.environ.get("N8N_WEBHOOK_SECRET", "").encode()
if not SECRET:
    raise RuntimeError("N8N_WEBHOOK_SECRET missing")
DEEPSEEK_KEY = os.environ.get("DEEPSEEK_API_KEY", "")
if not DEEPSEEK_KEY:
    raise RuntimeError("DEEPSEEK_API_KEY missing")
ADMIN_URL = "https://admin.kiveclair.com/api/internal/n8n/agent-response"
DB_CONTAINER = "kiveclair-3n3pks-postgres-1"
DRY_RUN = os.environ.get("DRY_RUN", "") == "1"

def db(cmd):
    """Run psql query via docker exec."""
    r = subprocess.run(
        ["docker", "exec", DB_CONTAINER, "psql", "-U", "kiveclair", "-d", "kiveclair", "-t", "-A", "-c", cmd],
        capture_output=True, text=True, timeout=30
    )
    return r.stdout.strip()

def db_exec(sql):
    """Run SQL that modifies data."""
    r = subprocess.run(
        ["docker", "exec", "-i", DB_CONTAINER, "psql", "-U", "kiveclair", "-d", "kiveclair"],
        input=sql, capture_output=True, text=True, timeout=30
    )
    return r.stdout.strip()

def find_pending():
    rows = db("SELECT id, input::text FROM automation_run WHERE job_name = 'agent-chat' AND statut = 'pending' ORDER BY id LIMIT 5;")
    if not rows:
        return []
    results = []
    for line in rows.split("\n"):
        parts = line.split("|", 1)
        if len(parts) == 2:
            try:
                inp = json.loads(parts[1])
                results.append({"runId": int(parts[0]), "input": inp})
            except:
                pass
    return results

def call_deepseek(instruction, conversation_history=None):
    """Call DeepSeek API for chat completion."""
    system_prompt = (
        "Tu es Hermes, le bras droit et assistant executif interne de Kiveclair — "
        "organisation basee a Goma (RDC) qui forme aux competences Bitcoin, IA, open source "
        "et entrepreneuriat numerique. Equipe (6 membres): Fenelon LAMSASIRI (Directeur Admin), "
        "Stewart MUHINDO (HQ), Samson HANGI (Lead Media), Mosengo (Lead Evenements), "
        "Gloire WANZAVALERE (Lead), Evans SELEMANI (Lead). "
        "Sites (.com): kiveclair.com (vitrine), admin.kiveclair.com (admin/taches/CRM), "
        "events.kiveclair.com (evenements), media.kiveclair.com (blog IA), hub.kiveclair.com (open source), "
        "academy.kiveclair.com (formations), community.kiveclair.com (task forces), "
        "postiz.kiveclair.com (reseaux sociaux). "
        "12 sous-agents orchestrator: blog (articles SEO, briefs), social-producer (LinkedIn/X/IG), "
        "veille (IA/Bitcoin), correcteur (Brand Voice), events-intelligence (meetups), "
        "speakers (intervenants), organisateurs (meetups locaux), traduction (EN/SW), "
        "performance (metriques), pre-moderation (avis), hub-analyzer (depots OS), "
        "hub-response (contributeurs). "
        "Assistant interne executif. Direct, professionnel, oriente action. "
        "Reponds en francais, concis. Pas de formules commerciales."
    )
    messages = [{"role": "system", "content": system_prompt}]
    if conversation_history:
        messages.extend(conversation_history)
    messages.append({"role": "user", "content": instruction})

    body = json.dumps({"model": "deepseek-v4-flash", "messages": messages, "max_tokens": 800}).encode()
    req = urllib.request.Request(
        "https://api.deepseek.com/v1/chat/completions",
        data=body,
        headers={
            "Authorization": f"Bearer {DEEPSEEK_KEY}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read())
            return data["choices"][0]["message"]["content"]
    except Exception as e:
        print(f"DeepSeek error: {e}", file=sys.stderr)
        return None

def post_to_admin(run_id, conversation_id, actor_id, scope, message):
    """Sign and POST callback to Admin."""
    ts = str(int(time.time()))
    payload = {
        "eventType": "agent.chat.completed",
        "conversationId": conversation_id,
        "runId": run_id,
        "actorId": actor_id,
        "scope": scope,
        "message": message[:8000],
        "proposedAction": None,
    }
    raw = json.dumps(payload, separators=(",", ":"))
    sig = hmac.new(SECRET, f"{ts}.{raw}".encode(), hashlib.sha256).hexdigest()
    ik = f"hermes-chat-{run_id}-{int(time.time()*1000)}"

    body = raw.encode()
    req = urllib.request.Request(
        ADMIN_URL, data=body, method="POST",
        headers={
            "Content-Type": "application/json",
            "x-kiveclair-timestamp": ts,
            "x-kiveclair-signature": f"sha256={sig}",
            "idempotency-key": ik,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            result = json.loads(resp.read())
            print(f"  Admin: {result.get('ok')} duplicate={result.get('duplicate')}")
            return result.get("ok")
    except Exception as e:
        print(f"  Admin error: {e}", file=sys.stderr)
        return False

def main():
    print(f"[{time.strftime('%H:%M:%S')}] Hermes Chat Poller — checking...")
    pending = find_pending()
    print(f"  Found {len(pending)} pending chat(s)")

    for p in pending:
        inp = p["input"]
        instruction = inp.get("instruction", "")
        conversation_id = inp.get("conversationId", 0)
        actor = inp.get("actor", {})
        actor_id = actor.get("id", 0)
        scope = (actor.get("allowedScopes") or ["media"])[0]

        print(f"  Run {p['runId']} conv={conversation_id} — \"{instruction[:60]}...\"")

        if DRY_RUN:
            print(f"  [DRY-RUN] Skipping AI + Admin call")
            continue

        ai_msg = call_deepseek(instruction)
        if ai_msg is None:
            print(f"  AI call failed, skipping")
            continue

        print(f"  AI: {ai_msg[:100]}...")
        ok = post_to_admin(p["runId"], conversation_id, actor_id, scope, ai_msg)
        if ok:
            print(f"  Run {p['runId']} done")

if __name__ == "__main__":
    main()
