---
title: Interactive Discord and companion bots
summary: Configure scoped chat, voice and optional app sync
category: Communication
medium: software
tools: node npm
optional: ffmpeg
example: node studio.mjs show discord-bot
keywords: discord bot voice minecraft game companion sync agents
---

Read docs/bots.md. Start with `node --test test/bots.test.js` and an empty allowlist. Open /discord for Discord Bot or /companion for a local app. Select the model, reasoning level, reference data and persona for each role. Choose a memory scope and check who can see replies. Never ask for secrets in chat or copy credentials into prompts.

Keep both switches off unless the user explicitly authorizes starting a bot. Explain which inputs will reach which provider. Use only a bot account with the minimum permissions. Confirm participant consent before listening. Test app movement first with wait only. Enable each sync direction separately and preview the intended channel, goal and permitted actions. Live role, memory, named dataset and sync changes apply to future turns. Review data sharing before confirming. Stop both bots for changes to access lists, transport, voice connections or allowed movements.
