#!/bin/bash
# Wrapper: SSH to VPS and run Hermes Chat Poller
ssh -o BatchMode=yes -i ~/.ssh/kiveclair_hostinger_ed25519 kiveops@76.13.58.5 'sudo python3 /usr/local/bin/hermes-chat-poller.py 2>&1'
