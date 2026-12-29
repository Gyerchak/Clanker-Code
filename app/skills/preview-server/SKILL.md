---
name: preview-server
description: Keep a local app or game preview available in Clanker-Code after the agent finishes. Use when launching a preview or diagnosing a local URL that stopped loading.
---

# Local preview servers

Check `server_status` for an existing preview. If the user stopped it or declined a launch, leave it stopped. Do not retry, change ports, or use a background shell to work around that decision. The user can restart a stopped entry in `/servers`.

For a requested preview, use `server_start` once with a foreground executable, separate arguments, a workspace-relative directory and the expected port. Bind explicitly to `127.0.0.1` and serve only the intended project files. Leave it running for the user. If the tool is unavailable, respect the preference and permissions. Never claim an ordinary shell command will persist.

Verify the actual page before sharing its URL. If it fails, check whether the server is listening before diagnosing browser storage or rendering. Report a failed launch once. Never replace an unrelated listener.
