# Studio for this box

Open **Preferences → Studio workflows** or **/studio**. The box uses your installed Clanker-Code tools. Add a private Markdown recipe in **tools/workflows/** and reopen the picker. Store selected local files in **tools/inputs/** or a project's inputs folder. Keep permanent work in **Projekt/**.

From the box root run `node tools/studio.mjs list`, `node tools/studio.mjs show replace` or `node tools/studio.mjs doctor`. A moved installation can set CLANKER_STUDIO to its absolute tools/studio.mjs. The runtime keeps the installed tools current without copying models, account files or keys.

To start an original scoring project try `node tools/studio.mjs plan score fl-studio --style Margonem --brief "A lamp across the river" --out Projekt/Lantern`. Open direction.md, then run `node tools/studio.mjs compose --style Margonem --out Projekt/Lantern/drafts/01`. Use a fresh directory for each pass. The local example file shows the recipe format. Removing a card leaves the original projects intact.

Use `/rea` for local reports and eight project check preferences. Open `/rea-media` for video options. With REA-Media switched on, `/setup-tools` lists missing local text and audio dependencies. Inspecting a file never grants permission to run it.
