---
name: no-secrets-in-logs
type: curse
severity: hard
description: Never print secrets, tokens, or env values into logs, chat, or commit messages
tags: [security, secrets]
---

Never echo API keys, tokens, passwords, or `.env` values into terminal
output, chat messages, log files, or commit messages — even partially, even
"just for debugging". If a command would print one, stop and redact first.
