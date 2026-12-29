---
name: clanker-discord-bot
description: Configure, test or troubleshoot Clanker-Code's interactive Discord bot, voice channels and synchronized companion apps. Use for bot profiles, model selection, memory boundaries or app control in Clanker-Code.
---

Locate the Clanker-Code source from the resolved `clanker` executable or the enclosing checkout. Read [the bot guide](../../docs/bots.md) for the controls and supported bridges. Use the user's existing setup. Keep simple community drafts local.

For an initial setup, identify the requested participants, destination and type of interaction. Configure the relevant roles independently in `/discord` or `/companion`. For one character across apps, use **Shared identity** alongside a role-specific persona and a public-safe reference dataset. Explain which inputs, history and observations go to each model. Check local model names and supported reasoning values before recommending a variant.

Test movement with **practice** or an isolated mock when possible. For the offline chat and movement rehearsal, use the Scout test. Turning off sync leaves the app's own loop active. Stop Companion to end it. Run `node --test test/bots.test.js` from the app root. With the optional Discord packages present, include `tools/bots/offline.test.mjs`. For app integrations, check observation freshness, allowed actions, expiry and what happens when sync is disabled during a turn. A simulated action or synthesized sample establishes only the tested path.

Use `npm run bot:setup` in a private local terminal for the owner's bot token. Never copy a token into a prompt, settings file or command argument. Use a bot account and narrow allowlists. Start live services, publish or enable movement only within the user's explicit authorization. Require participant consent for listening. For a live problem, stop the affected role from its status row before changing access boundaries. Retain the user's other settings and histories.

When asked to coordinate both bots, distinguish the shared switch from its two directions. Confirm the selected channel and review exactly which requests or reports can cross. A channel can have observers outside the allowlist. Check a single permitted action or message, verify its destination, then report actual results and anything that still needs a real account or participants.
