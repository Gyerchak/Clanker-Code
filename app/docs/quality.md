# Anti-slop optimization

Click **Anti-slop** beside Creative mode to switch it on or off. Right-click for filters. **/anti-slop** and **/antislop** open the same panel. Ctrl+click the terminal row to inspect the latest completed reply.

## Start with one draft

Open **Review pasted text**, enter a sample, then choose **Review** or press Ctrl+S. Open a finding to inspect its location and suggested fix. **Preview edits** shows the exact wording changes. **Optimized copy** opens a revised version that you can copy. The original, chat transcript and files stay unchanged.

The dashboard can inspect the composer, the last completed answer or a separate pasted draft. These actions run locally with the switch off or on. Browser drafts go to the Clanker-Code instance hosting that browser session for review. They are never submitted to a model by the review action.

| Starting mix | Checks |
| --- | --- |
| Everything | All six filters |
| Writing | Prose, evidence and structure |
| Engineering | Code and evidence |
| Interfaces | Design, motion, code and prose |
| Creative direction | Motion, design, structure and evidence |

Turn individual filters on or off to create a custom mix. **Light** prioritizes direct patterns. **Balanced** adds contextual checks. **Strict** raises more questions for manual review. Clearing the last filter disables automatic review.

### What changes when enabled

- **Check completed replies** runs a local scan when the session becomes idle. The sidebar displays a count. The check ignores reasoning, tool output and interrupted replies. Open the report to see details.
- **Agent guidance** supplies concise instructions for the chosen filters to subsequent turns. Guidance uses context. Disable it for a local-only review. The scanner can flag weak evidence and generic instructions, but cannot independently verify a claim or judge a finished design or soundtrack.
- **Let the agent call the checker** is an additional opt-in. It exposes `anti_slop` on compatible tool bridges when enabled. The agent supplies the text. An optional filename selects the parser and grants no file access. Toggling this option can refresh the session engine. A model's tool call and result consume its normal context.
- **Condense a log** keeps distinct diagnostics and a result summary. Review any omissions against the full log. It never runs the pasted commands.

Settings follow the active working setup when one is selected. Otherwise they use the user's regular settings. The initial switch and the agent tool are off. No external skills, network connection or API keys are needed for the local checks.

## Local commands

```sh
node tools/studio.mjs anti-slop check --code-blocks article.md
node tools/studio.mjs anti-slop preview --only prose draft.md
node tools/studio.mjs anti-slop check --level strict --only design,motion web/style.css
node tools/studio.mjs compact-log build.log
```

Use a hyphen or standard input to pipe text. Review commands never write to the input. See [the analyzer guide](../tools/anti-slop/README.md) for rule groups, output limits, exit codes and references. The dashboard can flag tagged source blocks within Markdown. It never edits the source blocks.

## Optional skills in Studio

Select individual workflows with **/studio**. Each skill can be read on its own with `node tools/studio.mjs show ID`.

- [anti-slop](../tools/workflows/anti-slop.md) checks an edit against the original and a second pass.
- [minimal-change](../tools/workflows/minimal-change.md) traces a failing path and tries an existing project facility before adding more code. This draws on [Ponytail](https://github.com/DietrichGebert/ponytail) and [engineering skills](https://github.com/mattpocock/skills).
- [evidence-review](../tools/workflows/evidence-review.md) pairs each claim with a reproducible check or marks it unverified. Influences include [Reverify](https://github.com/2akouwu/reverify), [Agent Skills](https://github.com/addyosmani/agent-skills) and [Superpowers](https://github.com/obra/superpowers).
- [interface-polish](../tools/workflows/interface-polish.md) tests hierarchy and access against a real user flow. See [DESIGN.md](https://github.com/google-labs-code/design.md) and [Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines).

The log compactor follows the diagnostic-first approach of [Token-Saver](https://github.com/ppgranger/token-saver) and [RTK](https://github.com/rtk-ai/rtk). Clanker-Code uses original rules and local checks. It does not install those projects or run their code.
