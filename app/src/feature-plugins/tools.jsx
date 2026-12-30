import { availableServerMode, previewGuidance, previewTools } from "../context/server-tools.js"
import { openServers } from "../component/servers"
import { openAnti, reviewLast, toggleAnti } from "../component/anti-slop"
import { antiGuidance, antiTools, reviewReply } from "../context/anti-slop"
import { openToolSetup } from "../component/tool-setup"
import { afterSetup } from "../context/setup-tools"
// clanker-tools: the behaviour parts of the access settings (per harness, see context/access.js).
//   Prefer installed tools (on by default) — use the tools already on the machine instead of generating the same work.
//   Install software (off by default) — allowed to set up new tools when that clearly pays off.
//   Download files (follows Install software until set) — model weights, datasets, archives.
//   Web access (on by default) — searching and reading pages.
import { accessFor, accessEngine } from "../context/access"
import { config } from "../context/config"
import { presetOption } from "../context/setupchoices.js"
import { onSessionEvent, registerPromptPart, registerToolPart } from "../context/session"
import { configDir } from "../context/paths"
import { inventoryRoot, localInventory, toolPrompt } from "../context/toolprofile.js"

const root = inventoryRoot(configDir)

export const INSTALL_TOOLS_ON = `# Installing software
Install only when needed or clearly worthwhile. Check existing tools first. Use the platform package manager for system tools and project-local environments for dependencies.
Ask first for sudo, system configuration changes, installs over about 500 MB or sources outside official repositories and registries. Never use unofficial mirrors or pipe untrusted downloads into a shell. Verify the install and report its location and removal method in one line.`

export const INSTALL_TOOLS_OFF = `# Software installation is off
Do not install or upgrade programs or packages. If a missing tool would help, give its installation method and continue with available tools.`

export const DOWNLOADS_ON = `# Downloading files
Use official sources for needed data, weights, archives and documents. Keep them in the project or a named home folder and briefly report what went where. Ask first above about 5 GB, for login or license gates, or for unofficial mirrors.`

export const DOWNLOADS_OFF = `# Downloads are off
Do not download files from the internet. Name any missing file and its source, then continue locally. Software installation has a separate setting.`

export const WEB_OFF = `# Web access is off
Do not search or fetch pages. Use local evidence and flag anything that needs online verification.`

export const toolsPlugin         = (api) => {
  // Each harness has its own access settings: the tab's engine decides (Claude Code when none).
  const access = (context) => accessFor(context?.session?.store)
  const guidance = (context,key) => {
    const store = context?.session?.store
    const id = context?.sessionId ?? store?.sessionID
    // Explicit harness settings take precedence over a starter preset.
    if (config.harnessAccess?.[accessEngine(store)]?.[key] !== undefined) return true
    return (presetOption(config,id,"optionalGuidance") ?? config.optionalGuidance) !== false
  }
  const previewMode = session => availableServerMode(config,session,accessFor(session?.store))
  api.lifecycle.onDispose(registerToolPart("preview-servers", (session,kit) =>
    previewTools(session,kit,()=>previewMode(session))))
  api.lifecycle.onDispose(registerPromptPart("preview-servers", context =>
    context?.serverAvailable !== false && previewGuidance(previewMode(context?.session))))
  api.keymap.registerLayer({commands:[{name:"servers.show",title:"Manage preview servers",category:"Tools",
    slashName:"servers",run:()=>openServers()}]})
  api.lifecycle.onDispose(onSessionEvent(afterSetup))
  api.lifecycle.onDispose(onSessionEvent(reviewReply))
  api.lifecycle.onDispose(registerPromptPart("clanker-anti-slop",antiGuidance))
  api.lifecycle.onDispose(registerToolPart("clanker-anti-slop",antiTools))
  api.keymap.registerLayer({commands:[
    {name:"antislop.toggle",title:"Toggle Anti-slop optimization",category:"Tools",run:toggleAnti},
    {name:"antislop.settings",title:"Anti-slop · review and filters",category:"Tools",slashName:"anti-slop",slashAliases:["antislop"],run:openAnti},
    {name:"antislop.review",title:"Review latest reply locally",category:"Tools",run:reviewLast},
  ]})
  api.keymap.registerLayer({commands:[{ name:"tools.setup", title:"Set up missing local tools", category:"Tools",
    slashName:"setup-tools", slashAliases:["tool-setup"], run:()=>openToolSetup() },
    {name:"tools.recommended",title:"Preview recommended local tools",category:"Tools",hidden:true,run:()=>openToolSetup(undefined,undefined,true)}]})
  api.lifecycle.onDispose(registerPromptPart("clanker-tools-prefer", (context) => (access(context).preferTools && (config.preferTools || guidance(context,"preferTools")) ? toolPrompt(localInventory(root)) : undefined)))
  api.lifecycle.onDispose(registerPromptPart("clanker-tools-install", (context) => (access(context).installTools ? INSTALL_TOOLS_ON : guidance(context,"installTools") ? INSTALL_TOOLS_OFF : undefined)))
  api.lifecycle.onDispose(registerPromptPart("clanker-tools-downloads", (context) => (access(context).downloads ? DOWNLOADS_ON : guidance(context,"downloads") ? DOWNLOADS_OFF : undefined)))
  api.lifecycle.onDispose(registerPromptPart("clanker-tools-web", (context) => (access(context).web ? undefined : WEB_OFF)))
}
