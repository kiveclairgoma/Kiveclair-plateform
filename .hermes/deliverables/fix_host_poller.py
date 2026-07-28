from pathlib import Path

p = Path("/usr/local/bin/hermes-chat-poller.py")
s = p.read_text()
old = '''        actor = inp.get("actor", {})
        actor_id = actor.get("id", 0)
        scope = (actor.get("allowedScopes") or ["media"])[0]
'''
new = '''        actor = inp.get("actor") or {}
        actor_id = int(inp.get("actorId") or actor.get("id") or 0)
        allowed_scopes = inp.get("allowedScopes") or actor.get("allowedScopes") or ["media"]
        scope = allowed_scopes[0]
'''
if old not in s:
    raise SystemExit("poller actor parsing block not found")
p.write_text(s.replace(old, new))
print("poller payload parsing fixed")
