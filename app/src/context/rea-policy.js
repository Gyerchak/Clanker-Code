import { videoInspection } from "./rea-animation-policy.js"
import { presetReaSettings } from "./setupchoices.js"
import { reaRuntime, reaServerInstructions, reaSkillPath } from "../../tools/rea/server.js"

// This is an instruction for authorized downloads. File inspection remains local.
export const downloadFallback = settings => settings?.downloadFallback !== false

export function downloadGuidance(settings, web = true) {
  if (!web || !downloadFallback(settings)) return
  return [
    "# Download fallback",
    "Only for a requested, authorized download. Respect excluded hosts, permissions and source limits. Reuse an existing verified file. If a link fails, check the creator’s official site and original public cross-posts before replying. Never pass a blocked URL to a proxy or bypass sign-in, DRM or access controls. Ask before unofficial mirrors, new access or charges.",
    "For TikTok, confirm the official handle first. Use node tools/studio.mjs creator-post --creator HANDLE --title TEXT --seconds N to search public upload metadata. Add --out NEW.mp4 only for an authorized save. Verify the creator, title, duration, decoded streams and distinctive frames against the requested work. A different edit or a preview is not a match. Keep the source URL and original provenance.",
    "Give one concise result with the verified path and source, or one specific blocker. Avoid duplicate answers, repeated attempts on a failed route and asking again for permission already granted.",
  ].join("\n")
}

// Project verification is separate from the inspected file. These choices
// narrow guidance. They never grant permissions or call an executable.
export const projectChecks = [
  { key:"source", title:"Review and edit source", label:"source review and requested edits" },
  { key:"compile", title:"Compile the project", label:"project builds" },
  { key:"static", title:"Static checks", label:"static checks" },
  { key:"ci", title:"Verify CI results", label:"read-only CI verification" },
  { key:"launch", title:"Launch the local app or game", label:"local app or game launches" },
  { key:"simulation", title:"Run simulations", label:"gameplay and project simulations" },
  { key:"testBinary", title:"Run test binaries", label:"project test binaries" },
  { key:"installer", title:"Test installers", label:"isolated installer tests" },
]

export function projectActions(settings) {
  const values = settings?.projectActions
  return Object.fromEntries(projectChecks.map(({key}) =>
    [key, !Object.hasOwn(values ?? {},key) || values[key] === true]))
}

function readOnly(store) {
  return store?.mode === "plan" || store?.mode === "chat" || store?.approvalOption?.currentValue === "read-only"
}

export function projectActionState(settings, access, store) {
  const preference = projectActions(settings)
  return projectChecks.map(row => {
    const blocked = readOnly(store) ? "Read-only session" : !access?.runTests ? "Run tests is off"
      : row.key === "ci" && !access.web ? "Web access is off"
      : row.key === "installer" && !access.installTools ? "Install software is off" : ""
    return { ...row, selected:preference[row.key], allowed:preference[row.key] && !blocked, blocked }
  })
}

export function projectActionGuidance(settings, access, store) {
  if (settings?.enabled !== true || !access?.runTests || readOnly(store)) return
  const rows = projectActionState(settings, access)
  const list = allowed => rows.filter(row => row.allowed === allowed).map(row => row.label).join(", ")
  return [
    "Only for separately authorized project work. Respect permissions, approvals and required inspections. Never execute an inspection target.",
    list(true) && "When relevant to the requested work, the selected checks are " + list(true) + ". Use isolated test data and preserve user settings.",
    list(false) && "The following optional checks are off for this session. Skip " + list(false) + ".",
  ].filter(Boolean).join(" ")
}

// Use REA's own MCP server instructions verbatim. Clanker-Code only adds its
// optional project-action guidance; it does not define a second tool policy.
export function reaInstructions(settings, available = true, access, store, liveInstructions) {
  if (settings?.enabled !== true) return
  if (!available) return "# REA\nREA is selected but unavailable in this session. For applicable work report this limitation and mention /rea. Do not claim inspection or bypass tool permissions."
  const instructions = liveInstructions?.trim() ? liveInstructions : reaServerInstructions(settings)
  if (!instructions) return "# REA\nREA is selected but its MCP server is unavailable in this session. For applicable work report this limitation and mention /rea. Do not claim inspection or bypass tool permissions."
  const skill = reaSkillPath(reaRuntime(settings))
  const workspace = typeof store?.cwd === "string" ? store.cwd.replace(/[\r\n\0]+/g, "") : ""
  return [
    instructions,
    skill ? "For a REA investigation, open the installed upstream skill at " + JSON.stringify(skill) +
      ". Resolve its references relative to that file." : "",
    workspace ? "Workspace directory: " + workspace : "",
    projectActionGuidance(settings, access, store),
  ].filter(Boolean).join("\n\n")
}

// A profile-specific toggle must not disconnect unrelated sessions, which
// would discard the evidence retained by their running REA servers.
export function reaConnectionKey(config, id) {
  const settings = presetReaSettings(config, id)
  return settings?.enabled === true ? JSON.stringify([settings.cliPath, settings.nodePath]) : undefined
}

// ACP and Claude keep earlier instructions. Repeat only the short active
// inspection requirements; the full REA-Media skill part is sent with the profile.
export function inspectionReminders(config, parts, delta, sessionId) {
  return (parts ?? []).filter(({id,text}) =>
    ((id === "rea" && presetReaSettings(config,sessionId)?.enabled === true) ||
     (id === "rea-animation" && videoInspection(config, sessionId).enabled === true)) &&
    !delta?.includes(text)).map(part => part.text)
}
