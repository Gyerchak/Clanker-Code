// The command registry supplies names, shortcuts and plugin commands. These
// notes add the decisions, scope and consequences that short labels omit.
const topics = [
  ["newline","Shift+Enter inserts a line break without sending. Type /newline then Enter or use Ctrl+J in terminals that send only Enter."],
  ["devupdate","Version checks for Clanker-Code, harnesses and tools such as REA. Manual is the default. Check after each successful task or select Auto for six-hour checks. Auto-adjust can send an update prompt to the selected chat and uses tokens only if separately enabled."],
  ["answers","Save language and emoji combinations, select multiple presets and drag them into reply order. Left-click Chat answers to pause or resume them and right-click to edit."],
  ["git-remote git-auto git-settings", "Choose a destination above Push and Release. Right-click Auto to select an action, a schedule and a commit writer. Local commits follow all sessions in a box. Auto can run during active turns. Push and Release stay in the reviewed window. The default writer uses GitHub Copilot CLI, which may use your allowance. The local summary runs offline."],
  ["push-all release-all", "Review the current workspace’s repositories and build scripts. Push updates the branch and sends changes. Release also bumps the patch version and publishes an annotated tag. These local actions use no model tokens."],
  ["prebuild preset", "Choose Coding, VideoCreator, GameDev, Minimal or Investigation. Reset the current profile or restore factory settings for this app or box. The picker works locally. Coding and Investigation add instructions and inspections to later requests, which can use more tokens."],
  ["restore restoreall", "/restore brings back hidden built-ins and keeps edits. /restoreall also resets edited built-ins after backing them up. Both commands run locally. Your own setups remain separate."],
  ["openutau","Prepare speech and an editable project offline in English, Polish, Turkish, Japanese or Mandarin. Choosing AI polish drafts a prompt. Sending it uses model tokens."],
  ["tips toggle-tips","Home puts /prebuild, /box and /setup-tools above the expandable Tips. Choose /prebuild for a starter setup, /features for a tour, or /shortcuts to find a key."],
  ["features help shortcuts hints", "Search by name, command or shortcut. Select a row to read it. Expand all opens every explanation and Collapse all restores the compact list. /hints changes the labels on screen without disabling the keys."],
  ["tab new sessions close reopen rename", "Each tab has a conversation, a draft and an active model. The colored tab is where you type. Each edge shows how many tabs are hidden on that side. Click a count for the nearest hidden tab. Ctrl+Left and Ctrl+Right switch tabs and wrap at either end. Ctrl+Shift+1 through 9 focuses a numbered tab. Closing a tab leaves its conversation in the session list."],
  ["prompts queue", "Pause a waiting prompt to pin it above the composer until Resume. Alt+P toggles the selected queue item. Other prompts can still send. Send now asks the adapter to steer an active turn. A separate turn is still waiting. If the adapter cannot confirm delivery, check the chat before resending."],
  ["pause breaknow resume resumeat schedules stopat send-at autoresume", "A manual break holds new prompts until you resume. A timed break ends at its scheduled time. Open /schedules to review this tab’s planned actions before adding a new one."],
  ["game factory game-visualisation game-visualization", "Open /game for current or recent session workers or /factory for the project’s recorded crew. F searches, H switches views and G opens the Factory gallery. Click the lead or project PC to walk over and open it. Left/Right browse media, Up/Down follow messages, Enter zooms and Space stops or replays. The wheel turns PDF pages or rotates models. Browsing uses no model calls."],
  ["memoryclean aitrash", "Open AiTrash from the bin beside Usage history. Choose locations, file types and an age range. Confirm the scan, review each path and confirm the move to system Trash. Use local rules for an offline review."],
  ["cleanprojekt cleanprojekts", "Review stale scratch files in one work folder or all of them here. The app and each box have separate work roots. AI review sends only a draft list after you choose Send. Check the selection before moving files to Trash."],
  ["talk talk-settings speaker", "Talk opens a small 3D companion window with audio-driven speech. Right-click Talk to choose a voice, personality and character. Local reading uses no model. Advanced can request a speakable opening from your current agent or a separate Haiku summary. Both options use tokens."],
  ["cleanvoice", "Delete recorded and spoken audio after review while retaining chat text. In /voice, Voice retention controls the monthly sweep. It defaults to the 6th and keeps the current month."],
  ["workflow tasks workers background-tasks", "Open Timeline for the selected session. Choose a window in minutes and scrub the bottom slider. Expand a worker to see its calls, then select a task for its details. Missing timestamps are kept separate."],
  ["worker-profiles agents", "Choose a role or working mode and inspect the instructions it supplies. Worker availability, supported models and effort levels depend on the active harness. Check the workflow map for reported assignments."],
  ["usage spend extra context-cost context-limit", "Hold a coloured segment to see its session or category. F and Shift+F cycle details. Use /spend for this conversation, /context-cost for the next prompt and its instructions, or /usage for history. D opens Split by for workspace, session, provider, harness, model, machine, agent role, token type or total. T opens the session picker. I sets the interval and visible bars. Scroll up over the graph for newer dates or down for older. Z toggles Local scale. V switches Stacked and Compare. B switches workspace and session. Y returns from Year. API values and quota shares are estimates."],
  ["sync remote connect", "Enable the Remote server on a trusted host. Pair over HTTPS and allow that device in /sync. Linked computers exchange usage history. Remote connect controls the original session, including permission to run commands."],
  ["box worktree", "A box keeps local sessions and memory with its folder. A worktree checks out a separate Git branch. Use /box to name a box and choose its parent folder, or register an existing one after a move."],
  ["models variants fast fable-fallback fable-return", "Search by provider, model ID, name or alias. Ctrl+G opens groups. Alt+Left and Alt+Right jump between groups. Ctrl+E chooses effort where supported. Ctrl+R refreshes models. The web composer has Find."],
  ["login logout access permissions harness harness-settings", "Check the selected harness and its permissions before sending work. Each harness handles its own login. Review /access when switching between local tools and a remote provider."],
  ["preference-settings preferences-settings", "Choose when guidance applies. Set a different strength or exclude a part to uncheck Apply everywhere. Check it again to restore the shared strength. In-context knowledge controls which unselected choices are described to the model. The default lists other preference names only."],
  ["gemini gemini-settings gemini-config", "Configure Gemini defaults for the native Google Gemini API and compatible routes: thinking summaries, Google Search grounding, media resolution, max output tokens, temperature and safety thresholds. Saved choices apply on the next turn."],
  ["preferences mix setups styles direction", "A setup groups instructions for a session or future sessions. Preview the current direction, choose optional styles, or edit a technical preference with Ctrl+E. Local overrides live separately from bundled files."],
  ["studio creative video-creator animation render-check continuity", "Choose production settings in /creative and prepare selected files in /references. /render-check verifies available renderers. For video, review the shot plan and inspect continuity before committing to a full render."],
  ["servers", "Open /servers or the Subagents tree. Right-click a preview to view its terminal, hide it, send input or terminate its process. Closing a tab leaves it running. Quitting the window stops it. In /preferences right-click Keep servers running to choose Background, Persistent terminal or Off."],
  ["patch-history", "Open /rea and toggle Patch history to check earlier bug reports and verify fixes against the current version. Starts off and follows the selected setup."],
  ["brief", "Follow my request keeps your subject and scope. Asking why gets an explanation without edits. Right-click for Explicit details, Key details, Match reference or Ask first."],
  ["image-sources video-sources", "Only checked sources can run. Right-click one for its model, connection and options. Auto prefers a configured media MCP server, then the direct connection."],
  ["negative-prompts image-match video-match", "Creative mode can apply negative prompts and review image and video takes independently. Open /creative to choose each setting. Check actual output and report gaps when a tool cannot apply an exclusion."],
  ["rea rea-media rea-animation references testing", "Turn on REA in /rea to offer the upstream REA MCP server with its own tools, prompts, Evidence, sessions and providers. The installed catalog lists its tools and guided workflows. Project checks, Patch history and Download fallback have separate controls. The server inherits your environment and workspace directory; review permissions and generated reports. Open /rea-media to enable the upstream rea-video CLI and bundled skill, check the Python runtime and copy the installed command. Agents run rea-video through normal shell permissions with the workspace and inherited environment. Review findings, video frames and reports against the original source; incomplete or unsupported results stay explicit."],
  ["blood bloodshot", "Create a project in a new directory. Check compiler or renderer availability first. Review any source before allowing it to run, then verify the resulting build or handoff."],
  ["speak voice hush read-replies vocal-expressions", "Record creates a playable draft with editable text. /speak uses the dictation destination in /voice. Choose whether replies are read aloud. /hush stops playback."],
  ["prompt-history editor stash", "Recall text from this session or edit the current draft. Recalled text is added without sending. The draft stays with its tab while you move between conversations."],
  ["copy export export-json", "Copy the latest answer or save the loaded conversation to its working folder. Existing exports get numbered filenames. Check transcripts for private text and shell output before sharing."],
  ["fork undo redo compact", "Fork to experiment in another conversation. Undo and redo change the active branch on supported adapters. Compaction summarizes context and does not reset accumulated usage."],
  ["find timeline files", "Search this conversation, jump to a message, or browse project files. For a local file link, left click opens the folder and right click opens the file. Drag to select text."],
  ["sidebar-layout sidebars themes scrollbar details thinking thinking-expand", "Choose a layout, expand task details or adjust the information visible in chat. Sidebars become overlays when there is too little space for the editor."],
  ["mcps mcp-settings", "Expand MCP servers below Context to see each connection. Enabled servers connect at startup by default. Right-click or use /mcp-settings to add Gmail, Drive, image, design and social services, import servers or change defaults per harness. For Allow on request, use @github, @google (including @gmail or @gdrive) or @youtube."],
  ["plugins skills toolkit setup-tools mods", "Review the installed tools and the access each integration needs. Check settings before enabling a server or plugin. Installing optional dependencies may require a separate step."],
  ["settings auto-learn anti-slop memories", "Check whether you are changing the current conversation or the default for new chats. Open /memories for recall settings, budgets and archived notes. Right-click Auto-forget to set how many unused compactions close a note in this chat."],
  ["live update reload restart exit", "Use /live to check pending builds. Running tools, active turns or unsaved drafts can delay a reload. Save your work before restarting or closing a session."],
]
const notes = new Map(topics.flatMap(([names,text])=>names.split(" ").map(name=>[name,text])))

export const featureNote = (slash) => notes.get(slash)

export function commandGuide(commands, keys, shortcutsOnly = false) {
  const pages = []
  const seen = new Set()
  const leader = keys("leader")[0]
  if (leader) pages.push({
    category:"Start here",value:"guide:leader",title:leader+" · command prefix",
    summary:"Press it, release it, then choose the next key.",
    body:"Wait for the shortcut strip. Press one more key within three seconds or Esc to cancel. With text selected in an editor, the cut command takes priority. Open /shortcuts for the full list.",
  })
  for (const command of commands) {
    if (!command.id || !command.title || seen.has(command.id)) continue
    const bindings = command.keybind === false ? [] : keys(command.keybind || command.id)
    if (shortcutsOnly ? !bindings.length : !command.slash && command.palette === false && !bindings.length) continue
    seen.add(command.id)
    const paths = command.slash ? [command.slash,...(command.slashAliases ?? [])].map(name=>"/"+name) : []
    const label = String(command.title)
    const category = command.category || "Commands"
    const entry = paths[0] ?? label
    const how = paths.length ? "Type "+paths[0]+" in the prompt." : command.palette === false ?
      "Use the shortcut while its view has focus." : "Search for “"+label+"” in the command palette."
    const body = command.description || notes.get(command.slash) || how + " Find it under "+category+" when this action is available."
    pages.push({category,value:"command:"+command.id,
      title:shortcutsOnly ? bindings.join("  ·  ") : entry,
      summary:shortcutsOnly ? label : paths.length ? label : bindings.join("  ·  "),
      body:[body,paths.length>1 ? "Also "+paths.slice(1).join(", "):"",shortcutsOnly ? paths[0] :
        bindings.length ? "Keys · "+bindings.join("  ·  ") : ""].filter(Boolean).join("  "),
      keywords:[...paths,...bindings,label].join(" ")})
  }
  return pages
}
