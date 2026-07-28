from pathlib import Path
import os
import re
import shlex

script = Path("/usr/local/bin/hermes-chat-poller.py")
text = script.read_text()
secret_match = re.search(r'^SECRET\s*=\s*b?["\']([^"\']+)["\']', text, re.M)
key_match = re.search(r'^DEEPSEEK_KEY\s*=\s*b?["\']([^"\']+)["\']', text, re.M)
if not secret_match or not key_match:
    if 'os.environ["KIVECLAIR_AUTOMATION_HMAC_SECRET"]' not in text:
        raise SystemExit("Could not locate existing poller credentials")
else:
    env_dir = Path("/etc/kiveclair")
    env_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    env_file = env_dir / "hermes-chat-poller.env"
    env_file.write_text(
        "KIVECLAIR_AUTOMATION_HMAC_SECRET=" + shlex.quote(secret_match.group(1)) + "\n" +
        "DEEPSEEK_API_KEY=" + shlex.quote(key_match.group(1)) + "\n"
    )
    os.chmod(env_file, 0o600)
    text = re.sub(r'^SECRET\s*=.*$', 'SECRET = os.environ["KIVECLAIR_AUTOMATION_HMAC_SECRET"].encode()', text, count=1, flags=re.M)
    text = re.sub(r'^DEEPSEEK_KEY\s*=.*$', 'DEEPSEEK_KEY = os.environ["DEEPSEEK_API_KEY"]', text, count=1, flags=re.M)
    script.write_text(text)
    os.chmod(script, 0o750)

wrapper = Path("/usr/local/bin/run-hermes-chat-poller.sh")
wrapper.write_text("""#!/bin/bash
set -euo pipefail
set -a
source /etc/kiveclair/hermes-chat-poller.env
set +a
exec /usr/bin/python3 /usr/local/bin/hermes-chat-poller.py
""")
os.chmod(wrapper, 0o750)

cron = Path("/etc/cron.d/hermes-chat-poller")
cron.write_text("* * * * * root /usr/bin/flock -n /run/hermes-chat-poller.lock /usr/local/bin/run-hermes-chat-poller.sh >> /var/log/hermes-chat-poller.log 2>&1\n")
os.chmod(cron, 0o644)
print("poller credentials externalized; host cron installed")
