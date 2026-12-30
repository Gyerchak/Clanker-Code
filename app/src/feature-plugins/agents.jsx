import { builtInChoice } from "../context/identity.js"
import { helpRef } from "../component/hover-help"
import { SpeakerPanel } from "../component/speaker"
import { speakerSlots } from "../context/companion"
import { openBlood } from "../component/blood"
import { openReferences } from "../component/references"
import { disposeRender, openProduction, inspectRenderers } from "../component/production"
import { needsTools, setupOption } from "../context/setup-tools"
import { openToolSetup } from "../component/tool-setup"
import { CommunicationControls, communicationAction, communicationRows, openCommunication } from "../component/communication"
import { communicationBody, communicationSettings } from "../context/communication.js"
import { toggleGroup } from "../context/group-switches.js"
import { SetupPicker, setupName, nextSetup, switchSetup, promptReport } from "../component/setups"
import { availableSetups, followBriefFor, isOnboardingSetup, isPrebuildSetup, preferenceOverride, presetChanges, restoreBuiltInRecords, restoreSetups } from "../context/setupchoices.js"
import { legacyPreferenceHeader, legacyPreferenceRecovery } from "../context/builtinpreference-recovery.js"
import { toolChoices, skillText } from "../context/toolskills.js"
import { openTesting, testingSummary } from "./testing"
import { vc, voice } from "../context/voice"
import { onTabEvent } from "../context/tabs"
// clanker-agents: a layered "working profile" for Claude, after OpenCodeBox's AgentMixer.
// Pick options per layer (who you are, Claude's role, character, how to think, how to work, …); Clanker-Code composes
// them into one organised section of Claude's system prompt. Only prompt layers are kept: everything here
// genuinely reaches the model. Library: <Clanker-Code>/agents/<layer>/<NN-name>.md; your own: ~/.config/clanker-code/agents.
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { sidebarLayout } from "../context/app"
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createMemo, createSignal, For, Show } from "solid-js"
import { config, configDir, configRevision, saveConfig, updateProfileSettings } from "../context/config"
import { directionPreview, filmProfile, saveFilmProfile } from "../context/filmprofile.js"
import { stateDir } from "../context/paths"
import { log } from "../context/log"
import { mediumPreview } from "../../tools/studio/medium.mjs"
import { readWorkflows, workflowRoots, readiness, previewWorkflow, workflowPrompt } from "../../tools/catalog.mjs"
import { indexStyles } from "../context/stylecatalog.js"
import { accessFor, accessEngineName } from "../context/access"
import { inventoryRoot, localInventory, toolkitSections, toolPrompt, searchToolkit } from "../context/toolprofile.js"
import { groupedByMode, includedMix, contextReference, profilePartMode, knowledgeFor, knowledgeLabel, optionalPart, override } from "../context/profile-policy.js"
import { optionReference } from "../context/option-reference.js"
import { PreferenceSettings, pickStrength, editPartRule, pickServerMode, serverPreferenceRow } from "../component/preference-settings"
import { preferenceSection, profileIntro, profileLayers, selectedSlugs } from "../context/profiletext.js"
import { serverModeChoice } from "../context/server-preference.js"
import { studioControl, preferenceControl, preferenceMode, memoryControl } from "../context/preferences"
import { PlanRow } from "../component/control-row"
import { runCommand } from "../context/keymap"
import { registerPromptPart, registerToolPart } from "../context/session"
import { sessionCostReport } from "../context/sessioncost"
import { confirmReset, resetRows } from "../component/prebuild"
import { sourceCommands } from "../component/generation"
import { mediaGuidance, mediaTools } from "../context/generation"
import { generationInstruction } from "../../tools/studio/generation-policy.mjs"
import { briefCommands } from "../component/brief"
import { briefFor } from "../context/brief"
import { patchHistoryCommand, patchHistoryInstructions } from "../context/patch-history"
import { briefInstructions } from "../../tools/studio/brief.mjs"
import { CreativeRows, CreatorDialog } from "../component/creative"
import { creativeBrief, creatorState, productionMix, toggleVideo } from "../../tools/studio/creative.mjs"
import { projectActionGuidance } from "../context/rea-policy.js"
import { presetReaSettings } from "../context/setupchoices.js"
import { openRea, registerRea, toggleRea } from "../component/rea"
import { openReaAnimation, registerReaAnimation, toggleReaAnimation } from "../component/rea-animation"
import { active, tabs } from "../context/tabs"
import { syntax, theme } from "../context/theme"

import { dialog, DialogSelect, DialogText, mirrorPreview } from "../ui/dialog"
import { atomicText } from "../context/conversations"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { toast } from "../ui/toast"




// Default order in the composed prompt (broad context first, reference material last).
const LAYERS          = [
  { id: "1-profile", key: "profile", title: "About you", heading: "The user", hint: "who you are", single: true },
  { id: "2-role", key: "role", title: "Role", heading: "Your role", hint: "expertise and priorities" },
  { id: "3-character", key: "character", title: "Character", heading: "Character and tone", hint: "personality and voice" },
  { id: "4-logic", key: "logic", title: "Thinking style", heading: "How to think", hint: "reasoning approach" },
  { id: "5-interpretation", key: "interpretation", title: "Reading requests", heading: "How to read requests", hint: "how literally to take you" },
  { id: "6-workflow", key: "workflow", title: "Workflow", heading: "How to work", hint: "working method" },
  { id: "7-rules", key: "rules", title: "Rules", heading: "Rules", hint: "short hard rules", list: true },
  { id: "8-preferences", key: "preferences", title: "Preferences", heading: "Preferences", hint: "technical taste", preference: true },
  { id: "tools", key: "toolWorkflows", title: "Studio workflows", heading: "Studio workflows", hint: "ready tools and production methods", preference: true },
  { id: "skills", key:"toolSkills", title:"Skills", heading:"Skills", hint:"how to use tools for a task", preference:true },
  { id: "instruments", key:"instruments", title:"Tools", heading:"Tools", hint:"standalone tool reference", preference:true },
  { id: "10-creative-style", key: "creativeStyle", title: "CreativieStyle", heading: "CreativieStyle", hint: "creative thinking across media", preference: true },
  { id: "9-knowledge", key: "knowledge", title: "Knowledge", heading: "Reference knowledge", hint: "domain notes to keep in mind" },
]

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOTS = [path.resolve(here, "..", "agents"), path.join(configDir, "agents")]

function parse(file        )         {
  const text = readFileSync(file, "utf8").replace(/\r\n?/g, "\n")
  const match = text.match(/^---\n([\s\S]*?)\n---\n?/)
  const meta                         = {}
  for (const line of match?.[1].split("\n") ?? []) {
    const index = line.indexOf(":")
    if (index > 0) meta[line.slice(0, index).trim()] = line.slice(index + 1).trim()
  }
  const slug = path.basename(file, ".md").replace(/^\d+-/, "")
  const body = (match ? text.slice(match[0].length) : text).trim()
  const summary = (meta.summary ?? "").replace(/[:…\s]+$/, "")
  return { slug, filename:path.basename(file), production: meta.production, category: meta.category, title: meta.title || slug.replace(/-/g, " "), summary: summary.length > 64 ? summary.slice(0, 63).trimEnd() + "…" : summary, body }
}

/** Options of a layer; files in ~/.config/clanker-code/agents override the bundled ones by name. */
function options(layer, selected, bundled = false) {
  if (selected && !selected.length) return []
  if (layer.key === "instruments") {
    const wanted=selected && new Set(selected)
    return toolChoices(readWorkflows(bundled ? workflowRoots(undefined, {}) : workflowRoots(configDir))).filter(row=>!wanted || wanted.has(row.slug))
  }
  if (layer.key === "toolSkills" || layer.key === "toolWorkflows") return readWorkflows(bundled ? workflowRoots(undefined, {}) : workflowRoots(configDir), selected, (file, message) => log("Workflow skipped", file, message))
  const wanted = selected && new Set(selected)
  const byName = new Map                ()
  for (const root of bundled ? ROOTS.slice(0,1) : ROOTS) {
    const dir = path.join(root, layer.id)
    if (!existsSync(dir)) continue
    const names = readdirSync(dir).filter(file => file.endsWith(".md") &&
      (!wanted || wanted.has(file.replace(/^\d+-/, "").slice(0, -3))))
    for (const name of names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
      try {
        byName.set(name.replace(/^\d+-/, ""), {...parse(path.join(dir, name)), bundled:root===ROOTS[0]})
      } catch {}
    }
  }
  const rows = [...byName.values()]
  return !bundled && layer.key === "preferences" ? rows.map(item=>preferenceOverride(config,item,!!selected)).filter(Boolean) : rows
}

const [version, setVersion] = createSignal(0)
// v2.6.0 renamed options whose names only made sense in OpenCodeBox; saved picks follow them.
const RENAMED                         = {
  "the-owl": "deep-and-methodical",
  "the-hummingbird": "fast-and-associative",
  "the-griffin": "dive-then-zoom-out",
  daedalus: "structural",
  "the-oracle": "connect-the-dots",
  "the-phoenix": "rebuild-boldly",
  janus: "best-and-worst-case",
  "karpathy-principles": "think-simplify-verify",
  ponytail: "laziest-solution",
  grilling: "interview-first",
  wayfinder: "map-a-foggy-goal",
  maxxim: "bold-creative-work",
  default: "calm-professional",
  elder: "veteran",
  imp: "playful",
  genie: "ambitious",
  executioner: "clean-up",
  "grey-archivist": "historian",
  "trickster-spark": "lateral-thinker",
  "zen-wizard": "calm-minimalist",
  "noir-detective": "detective",
  polyglot: "bridge-builder",
  "api-maestro": "api-designer",
  "migration-surgeon": "migration-specialist",
  "legacy-resurrector": "legacy-revival",
  "bug-bounty": "bug-bounty-hunter",
  "web-dev": "web-developer",
  "game-dev": "game-developer",
  eliteballknowledge: "satirical-ai-art",
  "cachyos-backup": "arch-backup",
  "local-llms": "local-models",
  speed: "fast-reading",
  "user-style-mirror": "mirror-style",
  aiintegration: "agent-practices",
  "typescript-standard": "javascript-standard",
}
// ---------------------------------------------------------------------------
// Default and per-session mixes. `config.agentMix` is the mix new sessions start with; each session keeps its own
// copy in `config.sessionAgentMix[sessionId]` (taken when it first starts, so it survives restarts and later
// changes to the default). A session's copy is edited in /mix with "This session" selected.
// ---------------------------------------------------------------------------

const [scope, setScope] = createSignal("session")
const sessionId = () => active()?.store.sessionID
/** Per-session mixes need the system prompt as target (a file is shared by every session). */
const perSession = () => target() === "prompt" && !!sessionId()
const editingSession = () => scope() === "session" && perSession()

/** A session's own mix, made from the default the first time the session asks for it. */
function sessionMix(id) {
  if (!id) return config.agentMix ?? {}
  let mix = config.sessionAgentMix?.[id]
  if (!mix) {
    mix = structuredClone(config.agentMix ?? {})
    const all = { ...(config.sessionAgentMix ?? {}), [id]: mix }
    // Keep the newest 300 sessions' mixes.
    const ids = Object.keys(all)
    for (const old of ids.slice(0, Math.max(0, ids.length - 300))) delete all[old]
    config.sessionAgentMix = all
    saveConfig()
  }
  return mix
}

/** The mix being looked at: the focused session's, or the default for new sessions. */
const scopeMix = () => (version(), configRevision(), editingSession() ? (config.sessionAgentMix?.[sessionId()] ?? config.agentMix ?? {}) : (config.agentMix ?? {}))

const picked = (layer       , mix = scopeMix()) => (version(), selectedSlugs(mix[layer.key], RENAMED))

const changedSessions = new Set()
function updateMix(key, value) {
  const previous = scopeMix()
  if (typeof previous.handwritten === "string" && !["handwritten","contextRules","preferenceIntensity","preferencesPaused"].includes(key))
    return toast.show({variant:"info", message:"Handwritten setup · edit its Markdown in /setups, or clear the profile to use layers"})
  const mix = { ...previous }
  if (value === undefined) delete mix[key]
  else mix[key] = value
  const displayOnly = key === "communication" && communicationBody(previous) === communicationBody(mix)
  if (mix.setupId && !displayOnly) mix.setupDirty = true
  storeMix(mix,displayOnly)
}
function storeMix(mix,displayOnly=false) {
  if (editingSession()) {
    const id = sessionId()
    config.sessionAgentMix = { ...(config.sessionAgentMix ?? {}), [id]: mix }
    if (!displayOnly) changedSessions.add(id)
  } else {
    config.agentMix = mix
    if (!displayOnly) defaultChanged = true
  }
  saveConfig()
  setVersion((value) => value + 1)
  if (!displayOnly) dirty = true
}

const setPicked = (layer, slugs) => updateMix(layer.key, slugs.length ? slugs : undefined)
const togglePreferences = () => updateMix("preferencesPaused", scopeMix().preferencesPaused ? undefined : true)

/** Replace the focused session's mix (with the default's, or put it into the default). */
function copyMix(direction) {
  const id = sessionId()
  if (!id) return
  if (direction === "to-session") {
    config.sessionAgentMix = { ...(config.sessionAgentMix ?? {}), [id]: structuredClone(config.agentMix ?? {}) }
    changedSessions.add(id)
  } else {
    config.agentMix = structuredClone(sessionMix(id))
    defaultChanged = true
  }
  saveConfig()
  setVersion((value) => value + 1)
  dirty = true
}

function toggle(layer       , slug        ) {
  const current = picked(layer)
  if (current.includes(slug)) setPicked(layer, current.filter((item) => item !== slug))
  else setPicked(layer, layer.single ? [slug] : [...current, slug])
}

// Headings inside an option sit below its own "###" title.
const demote = (body        ) => body.replace(/^(#{1,4}) /gm, (_, hashes        ) => "#".repeat(Math.min(6, hashes.length + 3)) + " ")

function videoDirection(mix, styles, sessionId, video = true) {
  try {
    const file = saveFilmProfile(stateDir, sessionId, filmProfile(mix, styles, profilePartMode(mix,"creativeStyle") ?? preferenceMode(mix)))
    const method=creatorState(mix)
    if(method.enabled && !mix.preferencesPaused && ["Blender","C++ / Vulkan"].includes(method.renderer)) {
      const action=method.renderer==="Blender"?"blender":"cpp-animation"
      return [
        "## Studio · "+method.renderer,
        "Use the "+action+" workflow for applicable creative work. The session direction file is "+JSON.stringify(file)+".",
        ...(action==="cpp-animation"?["For a custom subject, author a shot list and a trusted C++ scene. Use Studio film guide for a tutorial-kit source or rehearse for a Vulkan scene. Compare both movies against shots.json with take-review. The bundled exercises are diagnostic examples."]:[]),
        "Use Studio plan "+action+" with --direction and a fresh output folder. Inspect the render-check report before a costly run. Render only trusted assets and code. Use the brief's original subject and check the exported result. Keep the editable sources.",
      ].join("\n\n")
    }
    if (!video) return "## Studio direction\n\nFor relevant media tasks, pass --direction " + JSON.stringify(file) + " to the studio plan command. Keep the requested subject and use the selected strengths. The direction file contains the selected styles and creative settings."
    return "## Video production\n\nUse Studio plan. Analyze supplied footage with Studio reference. Keep an evidence.json with shot decisions and checks. Run Studio review on the encoded result and inspect the frame sheets before delivery. For this session use the local direction file at " + JSON.stringify(file) + ". Resolve the current brief first. For a new take, bind these preferences with the C++ content skill’s director.mjs when available. Choose the most faithful supported method for the shot."
  } catch (error) {
    log("Video direction unavailable", error)
    return "Video direction file unavailable. Use the current brief and active preferences in this message."
  }
}

// The optional catalog is static. Never enumerate private profiles, local
// notes, commands from a provider, files from a project or live settings.
const library = new Map()
function publishedCards(layer) {
  if (!library.has(layer.key)) library.set(layer.key, options(layer, undefined, true))
  const cards = library.get(layer.key)
  if (layer.key !== "preferences") return cards
  return cards.map(item => preferenceOverride(config,item)).filter(Boolean)
}

const libraryLayers = LAYERS.filter(layer => layer.key !== "toolSkills")
function referenceGroups(mix) {
  const groups = libraryLayers.map(layer => ({
    key:layer.key, title:layer.title,
    domain:layer.key === "preferences" ? "preferences" : "library",
    items:() => layer.key === "toolWorkflows"
      ? publishedCards(layer).filter(row => !["patch-history","preview-server"].includes(row.slug) && !mix.toolSkills?.includes(row.slug))
      : publishedCards(layer),
  }))
  if (knowledgeFor(mix).options !== "none") {
    const categories = new Map()
    for (const row of optionReference()) {
      if (!categories.has(row.category)) categories.set(row.category,[])
      categories.get(row.category).push({...row,slug:row.id})
    }
    for (const [title,entries] of categories) groups.push({key:"options",domain:"options",title,items:()=>entries})
  }
  return groups
}

function visibleMix(mix) {
  // Entries may also be added by a creative setup. Apply exclusions after
  // deriving those entries so it cannot silently restore a hidden card.
  const source = profilePartMode(mix,"creative") ? mix : {...mix,creative:{enabled:false}}
  return includedMix(productionMix(source),LAYERS)
}

/** The composed prompt section of a mix, shared by preview, sessions and Markdown. */
export function compose(mix = scopeMix(), sessionId) {
  version()
  const handwritten = typeof mix.handwritten === "string"
  const original = handwritten ? mix : productionMix(mix)
  const reference = handwritten && !mix.contextRules?.knowledge ? "" :
    contextReference(original, referenceGroups(original))
  if (handwritten) {
    const body = override(mix,"handwritten") || mix.preferenceIntensity ? optionalPart(mix,"handwritten",mix.handwritten) : mix.handwritten
    return [body,reference].filter(Boolean).join("\n\n") || undefined
  }
  mix = profilePartMode(mix,"creative") ? includedMix(original,LAYERS) : visibleMix(mix)
  const creative = creatorState(mix)
  let video = false, media = false, styles = []
  const keys = [], sections = []
  let lastMode
  const addPreference = (layer, body, mode) => {
    if (!body || !mode || mix.preferencesPaused) return
    sections.push(preferenceSection(layer, body, mix, mode, lastMode === mode.id))
    lastMode = mode.id
  }
  const tools = picked({key:"instruments"},mix)
  for (const layer of profileLayers(LAYERS, mix)) {
    if (layer.preference && mix.preferencesPaused) continue
    // These methods are supplied by their live switches.
    // Avoid duplicating entire skill texts or reviving a disabled switch.
    const chosen = picked(layer, mix).filter(slug =>
      !(["toolSkills","toolWorkflows"].includes(layer.key) && ["follow-brief","visual-prompt-review","patch-history","preview-server"].includes(slug)) &&
      (layer.key!=="toolWorkflows" || !mix.toolSkills?.includes(slug)))
    if (!chosen.length) continue
    const all = options(layer, chosen)
    const items = chosen.map(slug => all.find(option => option.slug === slug)).filter(Boolean)
    if (!items.length) continue
    keys.push(layer.key)
    if (layer.key === "workflow") video = items.some(item => item.production === "video")
    if (layer.key === "creativeStyle") styles = items
    if (layer.key === "toolWorkflows" || layer.key === "toolSkills") media ||= items.some(item => item.medium)
    for (const group of groupedByMode(mix, layer.key, items)) {
      const rows = group.items
      let body
      if (layer.key === "instruments") body = skillText([],rows.map(item => item.slug))
      else if (layer.key === "toolSkills") body = skillText(rows.map(card => ({
        ...card, tools:card.tools.filter(name => !tools.includes(name) && profilePartMode(mix,"instruments",name)),
      })),[])
      else if (layer.key === "toolWorkflows") body = workflowPrompt(rows)
      else if (layer.list) body = rows.map(item => `- **${item.title}.** ${item.body.replace(/\s*\n\s*/g, " ")}`).join("\n")
      else body = rows.map(item => (!layer.single ? `### ${item.title}\n\n` : "") + demote(item.body)).join("\n\n")
      if (mix.preferencesPaused) sections.push(`## ${layer.heading}\n\n${body}`)
      else addPreference(layer,body,group.mode)
    }
  }
  for (const {items,mode} of groupedByMode(mix,"communication",communicationParts)) {
    const body = items.map(({slug}) => communicationBody(mix,slug)).filter(Boolean).join("\n\n")
    addPreference({key:"communication",heading:"Communication"},body,mode)
  }
  if (creative.enabled) addPreference({key:"creative",heading:"Creative mode"},creativeBrief(creative),profilePartMode(mix,"creative"))
  if (sessionId && (video || media || creative.enabled) && profilePartMode(mix,"direction"))
    sections.push(optionalPart(mix,"direction",videoDirection(mix,styles,sessionId,video)))
  if (reference) sections.push(reference)
  if (!sections.length) return undefined
  return ["# Working profile", profileIntro(keys), ...sections].join("\n\n")
}

// ---------------------------------------------------------------------------
// Where the mix goes. The two .md files are read differently:
//  - System prompt: appended to Claude Code's system prompt in Clanker-Code's Claude Code tabs (only there).
//  - CLAUDE.md: a marked block in ~/.claude/CLAUDE.md. Claude Code loads it as user memory in every
//    project (also outside Clanker-Code), as a context message rather than the system prompt. opencode reads that
//    file only when it has no global AGENTS.md.
//  - AGENTS.md: a marked block in opencode's global AGENTS.md (~/.config/opencode/AGENTS.md), which
//    opencode (and Clanker-Code's opencode tabs) load. Claude Code has no global AGENTS.md, so ~/.claude/CLAUDE.md
//    gets an `@` import of that file instead (the whole file, your own text in it included).
// ---------------------------------------------------------------------------


const home = os.homedir()
const CLAUDE_MD = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(home, ".claude"), "CLAUDE.md")
const AGENTS_MD = path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "opencode", "AGENTS.md")
const tilde = (file        ) => (file.startsWith(home + path.sep) ? "~" + file.slice(home.length) : file)
const TARGETS                                                = [
  { id: "prompt", title: "System prompt", hint: "per conversation across Clanker-Code harnesses" },
  { id: "claude", title: "CLAUDE.md", hint: `${tilde(CLAUDE_MD)} · Claude Code everywhere` },
  { id: "agents", title: "AGENTS.md", hint: `${tilde(AGENTS_MD)} · opencode, imported by CLAUDE.md` },
]
const target = ()         => (version(), config.agentMixFile ?? "prompt")

// Blocks written before the rename (occ-agents) are recognised too, so they are replaced, not doubled.
const BLOCK = /\n*<!-- (?:clanker|acode|occ)-agents:start[^>]*-->[\s\S]*?<!-- (?:clanker|acode|occ)-agents:end -->\n*/
/** Put `text` in Clanker-Code's marked block at the end of `file` (or take the block out); the rest is left alone. */
function writeBlock(file        , text                    ) {
  let current = ""
  try {
    current = readFileSync(file, "utf8")
  } catch {}
  const rest = current.replace(BLOCK, "\n").trim()
  const next = text
    ? `${rest ? rest + "\n\n" : ""}<!-- clanker-agents:start · written by Clanker-Code (/mix); edit it there -->\n${text}\n<!-- clanker-agents:end -->\n`
    : rest
      ? rest + "\n"
      : ""
  if (next === current || (!text && !BLOCK.test(current))) return
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, next)
  } catch (error) {
    toast.show({ variant: "error", message: `Could not write ${tilde(file)}: ${error instanceof Error ? error.message : error}` })
  }
}

/** Bring both files in line with the mix and the chosen target. */
function syncFiles() {
  // Files are shared by every session: they get the default mix.
  const mix = compose(config.agentMix ?? {})
  const where = target()
  writeBlock(AGENTS_MD, where === "agents" ? mix : undefined)
  writeBlock(CLAUDE_MD, where === "claude" ? mix : where === "agents" && mix ? `@${tilde(AGENTS_MD)}` : undefined)
}

function setTarget(value        ) {
  if (value === target()) return
  targetChanged = true
  config.agentMixFile = value
  saveConfig()
  setVersion((n) => n + 1)
  dirty = true
}

const tokens = (text                    ) => (text ? Math.ceil(text.length / 4) : 0)
const short = (n        ) => (n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n))

let dirty = false
let defaultChanged = false
let targetChanged = false
function applyChanges() {
  if (!dirty) return
  dirty = false
  syncFiles()
  const shared = targetChanged || (target() !== "prompt" && defaultChanged)
  for (const tab of tabs()) {
    if (shared || changedSessions.has(tab.store.sessionID)) tab.refreshProfile({ sharedFile: shared })
  }
  const message = shared ? "Shared profile updated" : changedSessions.size
    ? "Profile saved for the next message" : "Default profile saved for new sessions"
  targetChanged = false
  changedSessions.clear()
  defaultChanged = false
  toast.show({ variant: "success", message, duration: 3000 })
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

function titlesOf(layer       , mix = scopeMix()) {
  const chosen = picked(layer, mix)
  const all = options(layer, chosen)
  return chosen.map((slug) => all.find((option) => option.slug === slug)?.title ?? slug)
}

export function DialogAgents() {
  const options_ = createMemo(() => {
    version()
    const total = tokens(compose())
    const title = active()?.store.title ?? "this session"
    const scopeRows = perSession()
      ? [
          {
            title: "Editing",
            value: "scope",
            description: editingSession() ? `this session · ${title.length > 40 ? title.slice(0, 39) + "…" : title}` : "new sessions (the default mix)",
            footer: "switch",
            category: "Scope",
            gutter: <text fg={theme.accent}>{editingSession() ? "◆" : "◇"}</text>,
          },
          ...(editingSession()
            ? [
                { title: "Use the default mix here", value: "to-session", description: "replace this session's mix with the default", category: "Scope" },
                { title: "Make this the default", value: "to-default", description: "new sessions start with this session's mix", category: "Scope" },
              ]
            : []),
        ]
      : [{ title: "Editing", value: "scope-note", description: "the default mix (per-session mixes need “Written to: System prompt”)", category: "Scope" }]
    return [
      ...scopeRows,
      {title:"Saved setups",value:":setups",footer:setupName(scopeMix()),description:"Shift+Tab cycle · Alt+R reset"},
      {title:"Testing",value:":testing",footer:testingSummary(),description:"debug, text, photo, video, sound and other"},
      {title:"Session Token Costs .md",value:":context",description:"usage, local estimates and active instructions"},
      ...LAYERS.map((layer) => {
        const names = titlesOf(layer)
        return {
          title: layer.title,
          value: layer.key,
          description: names.length ? (names.join(", ").length > 52 ? names.join(", ").slice(0, 51) + "…" : names.join(", ")) : layer.hint,
          keywords: layer === styleLayer ? "creative style styles" : undefined,
          footer: layer.preference && scopeMix().preferencesPaused ? "off" : names.length ?
            "≈"+short(tokens(options(layer,picked(layer)).map(r=>r.body).join("\n")))+" tok" : undefined,
          category: "Layers",
          gutter: <text fg={names.length && !(layer.preference && scopeMix().preferencesPaused) ? theme.primary : theme.textMuted}>{names.length ? "●" : "○"}</text>,
        }
      }),
      {
        title: "Preview composed prompt",
        value: "preview",
        description: total ? `≈${short(total)} tokens added to every request` : "nothing selected",
        category: "Mix",
      },
      ...(existsSync(OPENCODEBOX) ? [{ title: "Import my OpenCodeBox mix", value: "import", description: "the layers you had selected in AgentMixer", category: "Mix" }] : []),
      {
        title: "Written to",
        value: "target",
        description: TARGETS.find((item) => item.id === target()) .hint,
        footer: TARGETS.find((item) => item.id === target()) .title,
        category: "Mix",
      },
      { title: "Clear everything", value: "clear", description: "remove the working profile", category: "Mix" },
    ]
  })
  return (
    <DialogSelect
      profilePicker
      title={editingSession() ? "Agents · this session" : "Agents · new sessions"}
      options={options_()}
      order={profileLayers(LAYERS, scopeMix()).filter(layer => picked(layer).length).map(layer => layer.key)}
      onOrder={keys => updateMix("layerOrder", keys)}
      flatten
      onRightClick={(option) => {
        if (option.value === ":setups") return openSetups()
        if (option.value === ":testing") return openTesting(true)
        if (option.value === ":context") return previewContext()
        if (option.value === "preferences" || option.value === styleLayer.key) return showPreferenceSettings()
        const layer = LAYERS.find((item) => item.key === option.value)
        if (layer) dialog.push(layerDialog(layer))
      }}
      onSelect={(option) => {
        if (option.value === ":setups") return openSetups()
        if (option.value === ":testing") return openTesting(true)
        if (option.value === ":context") return previewContext()
        if (option.value === "scope") return setScope(editingSession() ? "default" : "session")
        if (option.value === "scope-note") return
        if (option.value === "to-session" || option.value === "to-default") return copyMix(option.value)
        if (option.value === "preview") return previewMix()
        if (option.value === "clear") {
          for (const layer of LAYERS) if (picked(layer).length) setPicked(layer, [])
          updateMix("handwritten",undefined)
          updateMix("layerOrder",undefined)
          updateMix("communication",undefined)
          updateMix("preferencesPaused", undefined)
          updateMix("preferenceIntensity", undefined)
          updateMix("contextRules", undefined)
          return
        }
        if (option.value === "import") return importOpenCodeBox()
        if (option.value === "target") return dialog.push(() => <DialogTarget />)
        const layer = LAYERS.find((item) => item.key === option.value)
        if (layer) dialog.push(layerDialog(layer))
      }}
      footer={
        <text fg={theme.text}>
          enter <span style={{ fg: theme.textMuted }}>open</span>
        </text>
      }
    />
  )
}

function DialogTarget() {
  return (
    <DialogSelect
      title="Write the mix to"
      options={TARGETS.map((item) => ({ title: item.title, value: item.id, description: item.hint }))}
      current={target()}
      onSelect={(option) => {
        setTarget(option.value          )
        dialog.pop()
      }}
    />
  )
}

const studioLayer = LAYERS.find(layer => layer.key === "toolWorkflows")
const styleLayer = LAYERS.find(layer => layer.key === "creativeStyle")
const preferenceLayer = LAYERS.find((layer) => layer.key === "preferences")
const scopeLabel = () => target() !== "prompt" ? "shared file" : editingSession() ? "this session" : "new sessions"
function ruleCards(mix) {
  const selected = picked(preferenceLayer,mix)
  return options(preferenceLayer).map(item => ({
    key:"preferences", slug:item.slug, title:item.title, description:item.summary,
    category:selected.includes(item.slug) ? "Selected" : "Available",
  })).sort((a,b) => selected.includes(b.slug) - selected.includes(a.slug))
}

function ruleParts(mix) {
  return profileLayers(LAYERS,mix).filter(layer=>layer!==preferenceLayer).flatMap(layer => {
    const slugs = picked(layer,mix)
    const titles = titlesOf(layer,mix)
    return [
      {key:layer.key,title:layer.title,category:"Profile layers"},
      ...slugs.map((slug,i)=>({key:layer.key,slug,title:titles[i],description:layer.title,category:"Selected entries"})),
    ]
  })
}
const communicationParts = [
  {slug:"dictionary",title:"Dictionaries"},
  {slug:"expressions",title:"Expressions"},
  {slug:"answers",title:"Chat answers"},
]
function serverChoice() {
  configRevision()
  return serverModeChoice(config, editingSession() ? sessionId() : undefined)
}

function setServerMode(mode) {
  const modes = config.previewServerModes
  config.previewServerModes = editingSession()
    ? { ...modes, sessions: { ...modes?.sessions, [sessionId()]: mode } }
    : { ...modes, default: mode }
  saveConfig()
  for (const tab of tabs()) if (!editingSession() || tab.store.sessionID === sessionId()) tab.refreshProfile()
}

const settingsProps = {
  serverChoice, setServerMode,
  toggleServerMode: () => setServerMode(serverChoice() === "off" ? "background" : "off"),
  mix:scopeMix, update:updateMix, scope:scopeLabel, cards:ruleCards,
  parts:mix => [...ruleParts(mix), ...communicationParts.map(row => ({...row,key:"communication",category:"Communication"}))],
  referenceEstimate:knowledge => {
    const mix = scopeMix()
    const sample = {...mix,preferencesPaused:false,contextRules:{...mix.contextRules,knowledge}}
    return "≈" + short(tokens(contextReference(sample,referenceGroups(sample)))) + " tok"
  },
  preview:previewMix, estimate:() => "≈" + short(tokens(compose())) + " tok",
}
const showPreferenceSettings = () => dialog.push(() => <PreferenceSettings {...settingsProps} />)

function showStyleExamples() {
  const file = path.join(ROOTS[0], styleLayer.id, "references", "examples.md")
  try {
    const text = readFileSync(file, "utf8")
    dialog.push(() => <PreviewDialog title="CreativieStyle · examples" text={text} reference />)
  } catch {
    toast.show({ variant: "error", message: "Style examples are unavailable" })
  }
}

// A pushed preview remounts the picker on return. Keep query and index
// on the dialog entry so previewing a style never loses the search.
function layerDialog(layer, family, catalog, preference) {
  if (layer === studioLayer) {
    const all = options(layer)
    const entries = preference ? all.filter(item => item.technical.includes(preference)) : all
    const cache = new Map()
    const rows = entries.map(item => ({ ...item, state: readiness(item, cache) }))
    const state = { query: "", rows, preference }
    return () => <StudioPicker state={state} />
  }
  if (layer !== styleLayer) return () => <DialogLayer layer={layer} />
  const state = { family, query: "", catalog: catalog ?? indexStyles(options(layer)) }
  return () => <DialogLayer layer={layer} browser={state} />
}

function StudioPicker({ state }) {
  const [query, setQuery] = createSignal(state.query)
  const chosen = () => picked(studioLayer)
  const items = createMemo(() => {
    const selected = chosen()
    const terms = query().toLowerCase().trim().split(/\s+/)
    const match = row => {
      const text = [row.title,row.summary,row.category,row.slug,row.keywords,...row.tools,...row.optional].join(" ").toLowerCase()
      return terms.every(t => text.includes(t))
    }
    const rows = state.rows.filter(match)
    return rows.sort((a,b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title)).map(item => {
      const i = selected.indexOf(item.slug)
      return { title: item.title, value: item.slug, category: i >= 0 ? "Selected" : item.category,
        description: item.summary, footer: item.state.label,
        gutter: <text fg={i >= 0 ? theme.primary : item.state.missing.length ? theme.warning : theme.textMuted}>{i >= 0 ? "[x]" : "[ ]"}</text> }
    })
  })
  const preview = option => {
    const entry = state.rows.find(row => row.slug === option.value)
    if (!entry) return
    state.cursor = option.value
    const text = previewWorkflow(entry, entry.state, scopeMix().preferencesPaused || scopeMix().pausedGroups?.creativeStyle ? [] : titlesOf(styleLayer))
    dialog.push(() => <PreviewDialog title={entry.title} text={text} reference />)
  }
  return <DialogSelect profilePicker title={"Studio workflows · " + (state.preference ?? scopeLabel()) + " · " + (scopeMix().preferencesPaused ? "paused" : preferenceMode(scopeMix()).title)}
    placeholder="Search output, instrument, method or tool" options={items()}
    initialFilter={state.query} initialSelection={state.cursor} search={text => { state.query = text; setQuery(text) }}
    onMove={option => { state.cursor = option.value }} onRightClick={preview}
    order={chosen()} onOrder={slugs => setPicked(studioLayer, slugs)}
    onSelect={option => toggle(studioLayer,option.value)}
    actions={[
      { keybind: "ctrl+o", label: "guide", run: preview },
      { keybind: "ctrl+s", label: "solo", run: option => setPicked(studioLayer,[option.value]) },
      ...(needsTools()?[{keybind:"ctrl+g", label:"/setup-tools",header:true,requiresSelection:false,run:()=>openToolSetup()}]:[]),
      { keybind: "ctrl+l", label: "clear workflows", requiresSelection: false, run: () => setPicked(studioLayer,[]) },
      { keybind: "ctrl+e", label: "styles", requiresSelection: false, run: () => dialog.push(layerDialog(styleLayer)) },
    ]} footer={<text fg={theme.text}>enter <span style={{fg:theme.textMuted}}>toggle</span></text>} />
}

// A personal override uses the existing layer lookup. Nothing is written
// to the installation and the choice stays optional in every profile.
function editPreference(layer,item) {
  if (isRemoteLinkInput()) return
  if (!item) return toast.show({variant:"info",message:"Select a technical preference to edit."})
  if (item.bundled) {
    const before = config.builtInPreferences?.[item.slug]
    return dialog.push(() => <DialogText title={item.title+" · edit built-in preference"} value={item.body} confirmLabel="Save preference"
      onConfirm={text=>{
        if (isRemoteLinkInput() || !text.trim()) return
        try {
          updateProfileSettings("preference",settings=>{
            if (JSON.stringify(settings.builtInPreferences?.[item.slug])!==JSON.stringify(before))
              throw Error("The preference changed in another window. Reopen it before saving.")
            return {patch:{builtInPreferences:{...settings.builtInPreferences,[item.slug]:{...before,body:text.trim()}}}}
          })
          setVersion(value=>value+1)
          if (target()==="prompt") for (const tab of tabs()) tab.refreshProfile()
          dialog.pop()
          toast.show({variant:"success",message:"Saved preference override · "+item.title})
        } catch(error) {toast.error(error)}
      }}/>,undefined,"large")
  }
  const file=path.join(configDir,"agents",layer.id,item.filename)
  let original
  try { original = existsSync(file) ? readFileSync(file,"utf8") : undefined }
  catch(error) { return toast.error(error) }
  const header = original?.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)?.[0]
    ?? legacyPreferenceHeader(item)+"\n"
  dialog.push(() => <DialogText title={item.title+" · edit local copy"} value={item.body} confirmLabel="Save preference"
    onConfirm={text=>{
      if (isRemoteLinkInput()) return
      if (!text.trim()) return toast.show({variant:"warning",message:"Write a preference or press Esc to cancel."})
      try {
        if ((existsSync(file) ? readFileSync(file,"utf8") : undefined)!==original)
          throw new Error("The preference changed in another window. Reopen it before saving.")
        atomicText(file,header.trimEnd()+"\n\n"+text.trim()+"\n")
        setVersion(value=>value+1)
        if (target()!=="prompt") syncFiles()
        for (const tab of tabs()) {
          const mix=config.sessionAgentMix?.[tab.store.sessionID] ?? config.agentMix
          if (mix?.preferences?.includes(item.slug)) tab.refreshProfile({sharedFile:target()!=="prompt"})
        }
        dialog.pop()
        toast.show({variant:"success",message:"Saved local preference · "+item.title})
      } catch(error) {toast.error(error)}
    }}/>,undefined,"large")
}

function DialogLayer(props) {
  const browser = props.browser
  const all = createMemo(() => (version(),configRevision(),browser ? undefined : options(props.layer)))
  const [query, setQuery] = createSignal(browser?.query ?? "")
  function filter(text) {
    browser.query = text
    setQuery(text)
  }
  const preferences = props.layer === preferenceLayer
  const styles = props.layer === styleLayer
  const pushStyles = family => {
    if (browser && family) browser.cursor = ":family/" + family
    dialog.push(layerDialog(styleLayer, family, browser?.catalog))
  }
  const preview = (option) => {
    if (communicationAction(option,scopeMix,updateMix,true)) return
    if (option.value === ":servers") return pickServerMode(settingsProps)
    if (option.value === ":testing") return openTesting(true)
    if (option.value === ":voice") return runCommand("voice.menu")
    if (option.value === ":toolkit") return showToolkit(true)
    if (option.value === ":preview") return previewMix()
    if (option.value === ":studio") return dialog.push(layerDialog(studioLayer))
    if (option.value === ":styles") return pushStyles()
    if (preferences && (option.value === ":toggle" || option.value === ":strength" || option.value === ":settings")) return showPreferenceSettings()
    if (option.value === ":memory") return runCommand("memory.list")
    if (option.family) return pushStyles(option.family)
    const item = browser ? browser.catalog.bySlug.get(option.value) : all().find(entry => entry.slug === option.value)
    if (item) {
      if (browser) browser.cursor = item.slug
      const extra = styles ? mediumPreview(item) : preferences
        ? options(studioLayer).filter(row => row.technical.includes(item.slug)).map(row => "- **"+row.title+"** · "+row.summary).join("\n") : ""
      const text = item.body + (extra ? "\n\n" + (styles ? "" : "## Related Studio workflows · Ctrl+T\n\n") + extra : "")
      dialog.push(() => <PreviewDialog title={item.title} text={text} reference={!!extra} />)
    }
  }
  const items = createMemo(() => {
    const chosen = picked(props.layer)
    const visible = browser ? browser.catalog.rows(query(), chosen, browser.family) : all()
    const entries = visible.map(option => {
      if (option.family) return {
        family: option.family, title: option.family, value: ":family/" + option.family,
        category: "Browse", description: option.example, footer: option.count + " ›",
        gutter: <text fg={theme.primary}>◇</text>,
      }
      const index = chosen.indexOf(option.slug)
      const on = index >= 0
      return {
        title: option.title,
        value: option.slug,
        category: browser && !browser.family && !query().trim() ? "Selected" : undefined,
        description: option.summary,
        // The picker numbers active choices in prompt order.
        footer: styles ? (index === 0 ? "lead · " : "") + "≈" + short(tokens(option.body)) :
          preferences && (on || override(scopeMix(),"preferences:"+option.slug)) ?
            profilePartMode(scopeMix(),"preferences",option.slug)?.title ?? "Excluded" : undefined,
        gutter: (
          <text fg={on ? theme.primary : theme.textMuted}>{props.layer.single ? (on ? "(•)" : "( )") : on ? "[x]" : "[ ]"}</text>
        ),
      }
    })
    if (!preferences) return entries
    const mix = scopeMix()
    const mode = preferenceMode(mix)
    const on = !mix.preferencesPaused
    const selectedStyles = titlesOf(styleLayer, mix)
    const recipes = titlesOf(studioLayer, mix)
    const memory = editingSession() && memoryControl(active().store)
    const indicator = (enabled) => <text fg={enabled ? theme.success : theme.textMuted}>{enabled ? "◉" : "○"}</text>
    return [
      { title: "Preferences", value: ":toggle", description: "right-click for settings", footer: on ? "on" : "off", gutter: indicator(on) },
      serverPreferenceRow(settingsProps),
      { title: "When to apply", value: ":strength", keywords:"preference strength intensity", description:"Default strength", footer:mode.title },
      { title: "Preference settings", value: ":settings", keywords:"apply everywhere options in-context knowledge reference individual exclude", description:"Individual rules and in-context knowledge", footer:knowledgeLabel(mix) },
      { title: studioLayer.title, value: ":studio", keywords: "studio tools workflows music voice video photos FL Studio OpenUtau",
        description: recipes.length ? recipes.join(" · ") : "browse ready tools and check setup",
        footer: recipes.length ? recipes.length + " selected" : "/studio", gutter: indicator(on && recipes.length > 0) },
      ...communicationRows(mix),
      {title:"Vocal Expressions",value:":voice",description:"microphone, delivery and read-aloud presets",footer:vc().expressions?"on":"off"},
      {title:"Testing",value:":testing",footer:testingSummary()},
      { title: styleLayer.title, value: ":styles", keywords: "creative style styles",
        description: selectedStyles.length ? selectedStyles.join(" · ") : styleLayer.hint,
        footer: selectedStyles.length ? String(selectedStyles.length) + " selected" : "choose", gutter: indicator(on && selectedStyles.length > 0) },
      ...(memory?.available ? [
        { title: "Conversation memory", value: ":memory", description: "right click for notes", gutter: indicator(memory.on) },
      ] : []),
      { title: "Preview working profile", value: ":preview", description: scopeLabel(), footer: "≈" + short(tokens(compose())) + " tok" },
      { title: "Machine & tools", value: ":toolkit", description: "installed tools, models and access", footer: "/toolkit" },
      ...entries,
    ]
  })
  return (
    <DialogSelect
      profilePicker
      placeholder={styles ? "Search all styles, series, regions or eras" : undefined}
      initialFilter={browser?.query}
      initialSelection={browser?.cursor}
      search={styles ? filter : undefined}
      title={`${browser?.family ?? props.layer.title} · ${props.layer.preference ? scopeLabel() : props.layer.hint}${styles ? " · " + (scopeMix().preferencesPaused ? "paused" : preferenceMode(scopeMix()).title) : ""}`}
      options={items()}
      order={props.layer.single ? undefined : picked(props.layer)}
      onOrder={props.layer.single ? undefined : slugs => setPicked(props.layer, slugs)}
      onMove={browser ? option => { browser.cursor = option.value } : undefined}
      onRightClick={preview}
      onSelect={(option) => {
        if (communicationAction(option,scopeMix,updateMix)) return
        if (option.value === ":servers") return settingsProps.toggleServerMode()
        if (option.value === ":testing") return openTesting(true)
        if (option.value === ":voice") return runCommand("voice.menu")
        if (option.value === ":toolkit" || option.value === ":preview") return preview(option)
        if (option.value === ":studio") return dialog.push(layerDialog(studioLayer))
        if (option.value === ":styles") return pushStyles()
        if (option.family) return pushStyles(option.family)
        if (option.value === ":toggle") return togglePreferences()
        if (option.value === ":strength") return pickStrength(settingsProps)
        if (option.value === ":settings") return showPreferenceSettings()
        if (option.value === ":memory") return runCommand("memory.toggle")
        toggle(props.layer, option.value)
      }}
      actions={[
        {keybind:"ctrl+w",label:"when",run:option=>{
          if (!option.value.startsWith(":")) editPartRule(settingsProps,{key:props.layer.key,slug:option.value,title:option.title})
          else showPreferenceSettings()
        }},
        ...(preferences ? [
          {keybind:"ctrl+e",label:"edit preference",run:option=>editPreference(props.layer,all().find(item=>item.slug===option.value))},
          {keybind:"alt+h",label:"hide built-in",run:option=>{
            if (isRemoteLinkInput()) return
            const item = all().find(row=>row.slug===option.value && row.bundled)
            if (!item) return toast.show({variant:"info",message:"Select a built-in technical preference."})
            try {
              updateProfileSettings("preference",settings=>({patch:{builtInPreferences:{...settings.builtInPreferences,
                [item.slug]:{...settings.builtInPreferences?.[item.slug],hidden:true}}}}))
              setVersion(value=>value+1)
              toast.show({variant:"success",message:"Preference hidden in the catalog · /restore to show it"})
            } catch(error) {toast.error(error)}
          }},
        ] : []),
        ...(preferences || styles ? [{ keybind: "ctrl+t", label: "workflows", run: option => {
          const slug = preferences && !option.value.startsWith(":") ? option.value : undefined
          dialog.push(layerDialog(studioLayer, undefined, undefined, slug && options(studioLayer).some(row => row.technical.includes(slug)) ? slug : undefined))
        } }] : []),
        ...(styles ? [
          { keybind: "ctrl+s", label: "solo", run: option => {
            if (option.family) return pushStyles(option.family)
            if (browser.catalog.bySlug.has(option.value)) setPicked(styleLayer, [option.value])
          } },
          { keybind: "ctrl+e", label: "examples", requiresSelection: false, run: showStyleExamples },
          { keybind: "ctrl+l", label: "clear styles", requiresSelection: false, run: () => setPicked(styleLayer, []) },
        ] : []),
        {
          keybind: "ctrl+o",
          label: preferences ? "configure / preview" : "preview",
          run: preview,
        },
      ]}
      footer={
        <text fg={theme.text}>
          enter <span style={{ fg: theme.textMuted }}>{props.layer.single ? "choose" : styles ? "toggle · first leads" : "toggle"}</span>
        </text>
      }
    />
  )
}

function PreviewDialog(props                                 ) {
  const count = props.reference ? "preview only" : "≈" + short(tokens(props.text)) + " tokens"
  mirrorPreview(props.title, props.text, count, !!props.reference)
  const dimensions = useTerminalDimensions()
  return (
    <box paddingLeft={4} paddingRight={4} paddingBottom={1} gap={1}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.text} attributes={TextAttributes.BOLD}>
          {props.title} <span style={{ fg: theme.textMuted }}>{count}</span>
        </text>
        <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>
          esc
        </text>
      </box>
      <scrollbox height={Math.max(6, dimensions().height - Math.floor(dimensions().height / 4) - 6)} scrollbarOptions={{ visible: false }} focused>
        <markdown syntaxStyle={syntax()} content={props.text} fg={theme.markdownText} bg={theme.backgroundPanel} conceal={true} />
      </scrollbox>
    </box>
  )
}

function sidebarScope(){
  setScope(perSession() ? "session" : "default")
}
function reloadSetup() {
  sidebarScope()
  const mix=scopeMix()
  const row=availableSetups(config).find(row=>row.id===mix.setupId)
  if(!row)return toast.show({variant:"info",message:"Live has no saved changes to reload"})
  storeMix({...switchSetup(mix,row),autoSetup:mix.autoSetup})
  applyChanges()
}
function previewContext(){
  const tab=active()
  const parts=tab.previewContext()
  const mode=tab.currentAgent()
  if(mode.prompt)parts.push({id:"Working mode · "+mode.name,text:mode.prompt})
  const text=sessionCostReport({ store:tab.store, parts, usage:tab.usage(), ...tab.costInventory() })
  dialog.push(()=><PreviewDialog title="Session Token Costs .md" text={text} reference />,undefined,"xlarge")
}
function openSetups(){
  sidebarScope()
  dialog.replace(()=><SetupPicker mix={scopeMix} apply={storeMix} compose={compose} reload={reloadSetup} openAgents={openAgents}
    preview={(title,text)=>dialog.push(()=><PreviewDialog title={title} text={text} reference />)}/>,applyChanges,"xlarge")
}
function openPreset(newChat = false) {
  if (isRemoteLinkInput()) return
  const rows = availableSetups(config).filter(row=>isPrebuildSetup(row.id))
    .sort((a,b)=>Number(b.id==="preset-coding")-Number(a.id==="preset-coding"))
  const descriptions = {
    "preset-clean":"No preset instructions · REA off",
    "preset-coding":"Coding · REA and light Anti-slop · creative tools ready",
    video:"C++ / Vulkan animation · strict review · image and video sources",
    gamedev:"Language order · assets and animation · research and patch history",
    "preset-investigation":"REA and light Anti-slop · systematic, reproducible diagnosis",
  }
  dialog.replace(()=><DialogSelect localOnly profilePicker title="Recommended settings · /prebuild" options={[
    ...rows.map(row=>({
      title:row.id==="preset-coding" ? row.name+" · Recommended" : row.name,value:row.id,description:descriptions[row.id],
      footer:"≈"+tokens(compose(row.mix))+" profile tokens",
    })),
    ...resetRows().map(row=>({...row,category:"Reset"}))
  ]} onSelect={option=>{
      if (isRemoteLinkInput()) return
      if (confirmReset(option.value,()=>{setVersion(n=>n+1);active()?.refreshProfile()},newChat)) return
      if (target() !== "prompt")
        return toast.show({variant:"info",message:"Select System prompt in /mix to use a preset."})
      const tab = active(), id = !newChat && tab?.store.sessionID
      dialog.push(()=><DialogSelect localOnly profilePicker title="Apply preset to" options={[
        ...(id ? [{title:"This conversation",value:"current",description:"Keep its prior Live profile available"}] : []),
        {title:"New conversations",value:"new",description:"Existing conversations keep their profile"},
      ]} footer={<text fg={theme.textMuted}>Permission choices, models and global switches stay as configured.</text>} onSelect={scope=>{
        if (isRemoteLinkInput() || target() !== "prompt" ||
            (scope.value==="current" && (active()!==tab || tab.store.sessionID!==id))) return
        try {
          const current = scope.value==="current"
          const backup=updateProfileSettings("preset",settings=>{
            if ((settings.agentMixFile ?? "prompt") !== "prompt") throw Error("The shared profile target changed.")
            const patch=presetChanges(settings,option.value,current ? id : undefined)
            if (!patch) throw Error("The selected preset is no longer available.")
            return {patch}
          })
          setVersion(value=>value+1)
          if (current) tab.refreshProfile()
          dialog.clear()
          toast.show({variant:"success",message:backup?"Preset saved · backup in local profile-recovery":"Preset saved"})
        } catch(error) {toast.error(error)}
      }}/>)
    }}/>,undefined,"large")
}

function restoreBuiltIns(all) {
  if (isRemoteLinkInput()) return
  try {
    const dir=path.join(ROOTS[0],preferenceLayer.id)
    const items=existsSync(dir) ? readdirSync(dir).filter(name=>name.endsWith(".md"))
      .sort().map(name=>parse(path.join(dir,name))) : []
    const recovery=all ? legacyPreferenceRecovery(configDir,items) : {count:0,skipped:0}
    let restored = 0
    const backup=updateProfileSettings(all?"restoreall":"restore",settings=>{
      const {patch,count}=restoreBuiltInRecords(settings,all,items.map(item=>item.slug))
      restored=count+recovery.count
      return {patch,recover:recovery.recover}
    })
    if (backup) {
      setVersion(value=>value+1)
      if (all && target()==="prompt") for (const tab of tabs()) tab.refreshProfile()
    }
    toast.show({variant:backup?"success":"info",duration:7000,
      message:(backup ? "Restored "+restored+" built-in items · backup in local profile-recovery" : "Built-in catalog already restored")+
        (recovery.skipped ? " · unverified personal copies kept" : "")})
  } catch(error) {toast.error(error)}
}

function cycleSetup(){
  sidebarScope()
  const row=nextSetup(scopeMix())
  if(!row)return openSetups()
  if(isOnboardingSetup(row.id)&&isRemoteLinkInput())return
  storeMix(switchSetup(scopeMix(),row))
  applyChanges()
  toast.show({variant:"info",message:"Setup · "+row.name})
}
function resetTemporary(reason, onlySession) {
  if(!restoreSetups(config,reason,onlySession))return
  saveConfig()
  setVersion(n=>n+1)
  if(target()!=="prompt")syncFiles()
  for(const tab of tabs()) if (!onlySession || tab.store.sessionID === onlySession) tab.refreshProfile()
}
export function AgentsSection() {
  // The focused session's own mix (the default until the session has started).
  const mix = createMemo(() => (version(), configRevision(), perSession() ? (config.sessionAgentMix?.[sessionId()] ?? config.agentMix ?? {}) : (config.agentMix ?? {})))
  const rows = createMemo(() => profileLayers(LAYERS, mix()).flatMap(layer => {
    const names = titlesOf(layer,mix())
    if (layer !== preferenceLayer) return names.length ? [{ layer, names }] : []
    const slugs = picked(layer,mix())
    return names.map((title,i) => {
      const slug = slugs[i]
      const mode = profilePartMode(mix(),layer.key,slug)
      return { layer, title, slug, mode, label:mix().preferencesPaused ? "Off" : mode?.title ?? "Excluded" }
    })
  }))
  const custom = createMemo(() => Object.keys(mix().contextRules?.when ?? {}).length)
  const dimensions = useTerminalDimensions()
  const panelWidth = createMemo(() => sidebarLayout(dimensions().width).content)
  const voiceOptions=()=> (configRevision(),vc())
  return (
    <box>
      <box flexDirection="row" gap={1} onMouseUp={() => openAgents()}>
        <text fg={theme.text} flexGrow={1}>
          <b>Agents</b>
        </text>
        <Show when={custom() || target() !== "prompt"}>
          <text fg={theme.textMuted}>{custom() ? custom() + " custom" : "shared"}</text>
        </Show>
      </box>
      <PlanRow {...preferenceControl(active().store)} color={theme.success} />
      <PlanRow {...studioControl(active().store)} color={theme.success} />
      <CreativeRows mix={mix()} />
      <CommunicationControls mix={mix} updateMix={(k,v)=>{sidebarScope();updateMix(k,v)}} onClose={applyChanges}/>
      <box flexDirection="row" gap={1} paddingLeft={panelWidth() >= 30 ? 1 : 0} flexShrink={0}>
        <text ref={helpRef("Voice cues","Detect pace, energy and pauses from microphone input locally. This can add a short note to your transcript. Right-click for Voice settings.")} wrapMode="none" truncate fg={voiceOptions().expressions?theme.success:theme.textMuted} onMouseUp={e=>runCommand(e.button===2?"voice.menu":"voice.expressions")}>{panelWidth() >= 35 ? "Voice cues" : "Tone"}</text>
        <text ref={helpRef("Speak · microphone","Click to dictate, then click again to finish. Right-click to choose a language and where to put the transcript.")} flexShrink={0} wrapMode="none" fg={voice.recording?theme.warning:theme.primary} onMouseUp={e=>runCommand(e.button===2?"voice.menu":"voice.talk")}>{voice.recording?"Stop":"Speak"}</text>
        <text ref={helpRef("Read replies","Read finished messages from the active tab aloud and save local clips for replay. Right-click to choose the voice.")} flexShrink={0} wrapMode="none" fg={voiceOptions().readReplies?theme.success:theme.textMuted}
          attributes={voiceOptions().readReplies && panelWidth() < 29 ? TextAttributes.UNDERLINE : 0}
          onMouseUp={e=>runCommand(e.button===2?"voice.menu":"voice.read")}>
          {voiceOptions().readReplies && panelWidth() >= 29 ? "Read ✓" : "Read"}
        </text>
        <text ref={helpRef("Talk · animated companion","Open a small character window that moves with spoken replies and follows you inside the game. Right-click for voice, character and optional agent settings.")} fg={speakerSlots(sessionId())?theme.success:theme.primary} flexShrink={0} wrapMode="none"
          onMouseUp={e=>runCommand(e.button===2?"speaker.settings":"speaker.toggle")}>Talk</text>
      </box>
      <SpeakerPanel />
      <PlanRow icon="◈" label="Testing" extra={" · "+testingSummary()} click="testing.open" right="testing.open"/>
      <Show when={rows().length} fallback={<text fg={theme.textMuted} onMouseUp={openAgents}>No entries · click to mix</text>}>
        <For each={rows()}>
          {(row) => (
            <Show when={row.layer !== preferenceLayer} fallback={
              <box flexDirection="row" gap={1} paddingLeft={1}
                ref={helpRef(row.title,() => row.label + " · Right-click to change this rule")}
                onMouseUp={event=>{
                  if (event.button === 0) openPreferences()
                  if (event.button === 2) {
                    sidebarScope()
                    editPartRule(settingsProps,{key:"preferences",slug:row.slug,title:row.title},applyChanges)
                  }
                }}>
                <text fg={theme.text} flexGrow={1} flexShrink={1} wrapMode="none" truncate>{row.title}</text>
                <text fg={row.mode && !mix().preferencesPaused ? theme.secondary : theme.textMuted} flexShrink={0}
                  wrapMode="none">{row.mode?.id === "always-strict" && panelWidth()<36 && !mix().preferencesPaused ? "Always (strict)" : row.label}</text>
              </box>
            }>
            <box flexDirection="row" gap={1} onMouseUp={() => row.layer === studioLayer ? openStudio() : row.layer === styleLayer ? openStyles() : openAgents()}>
              <text fg={theme.textMuted} flexShrink={0} width={Math.min(11, Math.floor(panelWidth() / 3))} wrapMode="none" truncate>
                {row.layer === studioLayer ? "Studio" : row.layer === styleLayer ? "Styles" : row.layer.title.split(" ")[0]}
              </text>
              <text fg={theme.text} wrapMode="none" flexShrink={1} truncate>{row.names.join(", ")}</text>
            </box>
            </Show>
          )}
        </For>
      </Show>
    </box>
  )
}

export function openAgents() {
  // /mix opens on the focused session's own mix when it has one to edit.
  setScope(perSession() ? "session" : "default")
  dialog.replace(() => <DialogAgents />, applyChanges, "xlarge")
}

function editCreator(patch) {
  sidebarScope()
  updateMix("creative", { ...creatorState(scopeMix()), ...patch })
  applyChanges()
}

function openCreator(video = false) {
  sidebarScope()
  dialog.replace(() => <CreatorDialog mix={scopeMix} tab={active()} video={video} change={editCreator}
    openVideo={() => openCreator(true)} />, applyChanges, "large")
}

function openStyles() {
  setScope(perSession() ? "session" : "default")
  dialog.replace(layerDialog(styleLayer), applyChanges, "large")
}

function previewMix() {
  const text = compose() ?? "_Nothing selected._"
  dialog.push(() => <PreviewDialog title="Working profile" text={text} />)
}

function showToolkit(nested = false) {
  const store = active()?.store
  const access = accessFor(store)
  const inventory = localInventory(inventoryRoot(configDir))
  const prefer = (builtInChoice(config.plugin_enabled,"clanker-tools") ?? true) && access.preferTools
  const context = prefer ? toolPrompt(inventory) : "Prefer installed tools is off. No inventory is added to the prompt."
  const rows = [
    { title: "Tool context", text: context, description: prefer ? "≈" + short(tokens(context)) + " tokens" : "off" },
    { title: "Access · " + accessEngineName(store), description: store?.model, text: [
      "Selected model · " + (store?.model || "default"),
      ...(store?.effort ? ["Reasoning · " + store.effort] : []),
      ...(store?.context?.max ? ["Reported context · " + store.context.max + " tokens"] : []),
      "",
      "Current settings for this provider or harness. Change them in Settings → Access.",
      ...[["preferTools","Prefer installed tools"],["installTools","Install software"],["downloads","Download files"],
        ["web","Web access"],["runTests","Run tests"],["askQuestions","Clarifying questions"]]
        .map(([key,title]) => "- " + title + " · " + (access[key] ? "on" : "off")),
    ].join("\n") },
    ...toolkitSections(inventory),
  ]
  if (!inventory) rows.push({ title: "No local inventory", text: "Optional personal reports belong in " + inventoryRoot(configDir) +
    ". Provide summary.md and index.md. Only a short first paragraph of summary.md can enter prompts when Prefer installed tools is on." })
  const [query, setQuery] = createSignal("")
  const matches = createMemo(() => searchToolkit(rows, query()))
  const open = option => {
    if (option.value === ":setup-tools") return openToolSetup()
    const row = rows[Number(option.value)]
    const text = option.match ? "### Matching entry\n\n" + option.match + "\n\n---\n\n" + row.text : row.text
    dialog.push(() => <PreviewDialog title={row.title} text={text} reference />)
  }
  const render = () => <DialogSelect title="Machine & tools" placeholder="Find a tool, model or capability"
    options={[...(!query() ? setupOption() : []),...matches()]} search={setQuery} onSelect={open} onRightClick={open} />
  if (nested) dialog.push(render)
  else dialog.replace(render, undefined, "large")
}

function openDirection() {
  setScope(perSession() ? "session" : "default")
  const mix = visibleMix(scopeMix())
  const choices = mix.preferencesPaused ? [] : options(styleLayer, picked(styleLayer, mix))
  const workflows = mix.preferencesPaused ? [] : titlesOf(studioLayer,mix)
  const text = [directionPreview(filmProfile(mix, choices, profilePartMode(mix,"creativeStyle") ?? preferenceMode(mix))),
    ...(workflows.length ? ["## Studio workflows", workflows.join(" → ")] : [])].join("\n\n")
  dialog.replace(() => <PreviewDialog title="Production direction" text={text} reference />, undefined, "large")
}

function openStudio() {
  setScope(perSession() ? "session" : "default")
  dialog.replace(layerDialog(studioLayer), applyChanges, "large")
}

function openPreferences(settings = false) {
  setScope(perSession() ? "session" : "default")
  dialog.replace(() => settings ? <PreferenceSettings {...settingsProps} /> : <DialogLayer layer={preferenceLayer} />, applyChanges, "large")
}

// ---------------------------------------------------------------------------
// Import from OpenCodeBox (its multi layers keep the click order in ORDER files)
// ---------------------------------------------------------------------------

// Optional: set "openCodeBox" in config.json to an OpenCodeBox folder to offer importing its AgentMixer mix.
const OPENCODEBOX = config.openCodeBox ? path.join(config.openCodeBox, "box", "agents") : ""
const BOX_LAYERS                         = {
  profile: "profiles",
  role: "job",
  character: "4characters",
  logic: "1logics",
  interpretation: "interpretation",
  workflow: "3instructions",
  rules: "rules",
  preferences: "preferences",
  knowledge: "2knowledges",
}

function importOpenCodeBox() {
  let count = 0
  for (const layer of LAYERS) {
    if (!BOX_LAYERS[layer.key]) continue
    const read = (file        ) => {
      try {
        return readFileSync(path.join(OPENCODEBOX, BOX_LAYERS[layer.key], file), "utf8").trim()
      } catch {
        return ""
      }
    }
    const names = (read("ORDER") || read("ACTIVE")).split(/\s+/).filter((name) => name && name !== "0-empty")
    const available = new Set(options(layer).map((option) => option.slug))
    const slugs = names.map((name) => name.replace(/^\d+-/, "").toLowerCase()).filter((slug) => available.has(slug))
    if (layer.key === "rules") {
      const flag = (dir        ) => readFileSync(path.join(OPENCODEBOX, dir, "ON"), "utf8").trim() === "1"
      try {
        if (flag("freewill")) slugs.push("act-on-initiative")
        if (flag("guessing")) slugs.push("guess-when-unsure")
      } catch {}
    }
    setPicked(layer, layer.single ? slugs.slice(0, 1) : slugs)
    count += slugs.length
  }
  toast.show({ variant: "success", message: `Imported ${count} options from OpenCodeBox` })
}

export const agentsPlugin         = (api) => {
  const showProduction = (title,text) => dialog.push(()=><PreviewDialog title={title} text={text} reference/>,undefined,"xlarge")
  api.lifecycle.onDispose(disposeRender)
  registerRea(api, registerToolPart, registerPromptPart, (title,text) =>
    dialog.push(() => <PreviewDialog title={title} text={"```json\n" + text + "\n```"} reference />, undefined, "xlarge"))
  registerReaAnimation(api, registerToolPart, registerPromptPart, showProduction)
  api.lifecycle.onDispose(registerToolPart("creative-generation",mediaTools))
  api.lifecycle.onDispose(registerPromptPart("generation-sources",mediaGuidance))
  api.lifecycle.onDispose(registerPromptPart("patch-history", context =>
    patchHistoryInstructions(context?.sessionId ?? context?.session?.store?.sessionID)))
  api.lifecycle.onDispose(registerPromptPart("follow-brief", context => {
    const store=context?.session?.store
    return briefInstructions(briefFor({sessionID:context?.sessionId ?? store?.sessionID}), accessFor(store).askQuestions)
  }))
  resetTemporary("restart")
  let previous = active()
  api.lifecycle.onDispose(onTabEvent(({ type, session }) => {
    if (type !== "focus" || previous === session) return
    const id = previous?.store.sessionID
    previous = session
    if (target() !== "prompt") resetTemporary("tab")
    else if (id) resetTemporary("tab", id)
  }))
  // Each session's prompt gets that session's own mix (a copy of the default, made when it first starts).
  api.lifecycle.onDispose(registerPromptPart("clanker-agents", (context) => {
    if (context?.workerMix) {
      // Workers do not call the ordinary prompt-parts loop. Avoid writing
      // their profile to the parent session's direction file.
      const policy = followBriefFor(config,context.sessionId,context.workerMix)
      const store = tabs().find(tab => tab.store.sessionID===context.sessionId)?.store
      const access=accessFor(store)
      const media=store ? mediaGuidance({session:{store}}) : generationInstruction(creatorState(context.workerMix),access.web)
      return [projectActionGuidance(presetReaSettings(config,context.sessionId),access,store),
        patchHistoryInstructions(context.sessionId,context.workerMix),
        briefInstructions(policy,access.askQuestions),media,compose(context.workerMix)].filter(Boolean).join("\n\n")
    }
    if (target() === "prompt") return compose(sessionMix(context?.sessionId), context?.sessionId)
    // Codex and DeepSeek do not read opencode's global file or Claude's import.
    const engine = context?.session?.store.engine
    if ((engine && engine !== "opencode") || (engine === "opencode" && target() === "claude" && existsSync(AGENTS_MD))) {
      return compose(config.agentMix ?? {}, context?.sessionId)
    }
    // Shared instructions are static. Only the private runtime prompt gets a session path.
    const mix = visibleMix(config.agentMix ?? {})
    if (profilePartMode(mix,"direction") && context?.sessionId && (mix?.workflow?.length || mix?.toolWorkflows?.length || creatorState(mix).enabled)) {
      const workflow = LAYERS.find(layer => layer.key === "workflow")
      const video = options(workflow, picked(workflow, mix)).some(item => item.production === "video")
      if (video || creatorState(mix).enabled || (!mix.preferencesPaused && options(studioLayer, picked(studioLayer, mix)).some(item => item.medium))) {
        const styles = mix.preferencesPaused ? [] : options(styleLayer, picked(styleLayer, mix))
        return optionalPart(mix,"direction",videoDirection(mix, styles, context.sessionId, video))
      }
    }
  }))
  if (target() !== "prompt") syncFiles()
  api.slots.register({ id: "clanker-agents", order: 160, slots: { sidebar_workspace: () => <AgentsSection /> } })
  api.keymap.registerLayer({
    commands: [
      { name:"blood.tools", title:"Blood · develop and test", category:"Tools", slashName:"blood", run:()=>openBlood("app",showProduction) },
      { name:"blood.studio", title:"Bloodshot · film and media", category:"Tools", slashName:"bloodshot", run:()=>openBlood("film",showProduction) },
      { name:"creative.continuity", title:"Review continuity", category:"Tools", slashName:"continuity", run:()=>openBlood("continuity",showProduction) },
      { name:"creative.references", title:"Prepare references", category:"Tools", slashName:"references", run:()=>openReferences(showProduction) },
      { name:"creative.production", title:"3D models and animation", category:"Tools", slashName:"animation", slashAliases:["3d"],
        run:()=>{ sidebarScope(); openProduction(scopeMix,editCreator,showProduction) } },
      { name:"creative.drivers", title:"Check renderers and drivers", category:"Tools", slashName:"render-check",
        run:()=>void inspectRenderers(showProduction) },
      { name:"creative.settings", title:"Creative mode", category:"Agent", slashName:"creative", slashAliases:["creator"], run:()=>openCreator() },
      { name:"creative.toggle", title:"Toggle creative mode", category:"Agent", run:()=>{
        sidebarScope()
        editCreator({enabled:!creatorState(scopeMix()).enabled})
      }},
      { name:"video.settings", title:"Video Creator", category:"Agent", slashName:"video-creator",run:()=>openCreator(true) },
      { name:"video.toggle", title:"Toggle Video Creator", category:"Agent", run:()=>{
        sidebarScope()
        const previous=creatorState(scopeMix())
        editCreator(toggleVideo(previous))
      }},
      ...briefCommands(() => { sidebarScope(); return creatorState(scopeMix()) }, editCreator),
      ...sourceCommands(scopeMix,editCreator,sidebarScope),
      { name:"rea.toggle", title:"Toggle REA", category:"Tools", run:toggleRea },
      { name:"rea.settings", title:"REA · inspect a file or configure", category:"Tools", slashName:"rea", run:openRea },
      patchHistoryCommand,
      { name:"rea-animation.toggle", title:"Toggle REA-Media", category:"Tools", run:toggleReaAnimation },
      { name:"rea-animation.settings", title:"REA-Media · inspect a video or configure", category:"Tools", slashName:"rea-media", slashAliases:["rea-animation"], run:openReaAnimation },
      { name:"setup.list", title:"Saved setups", category:"Agent", slashName:"setups",run:openSetups },
      { name:"setup.preset", title:"Choose recommended settings", category:"Agent", slashName:"preset", slashAliases:["present","prebuild"], run:()=>openPreset() },
      { name:"setup.preset.new", title:"Starter settings for new chats", hidden:true, run:()=>openPreset(true) },
      { name:"setup.restore", title:"Restore hidden built-ins", category:"Agent", slashName:"restore", run:()=>restoreBuiltIns(false) },
      { name:"setup.restoreall", title:"Restore built-in originals with backup", category:"Agent", slashName:"restoreall", run:()=>restoreBuiltIns(true) },
      { name:"setup.cycle", title:"Next setup",category:"Agent",keybind:"shift+tab",run:cycleSetup },
      { name:"setup.reload",title:"Reload saved setup",category:"Agent",keybind:"alt+r",run:reloadSetup },
      { name:"setup.context",title:"Session Token Costs .md",category:"Agent",slashName:"context-cost",slashAliases:["token-costs"],run:previewContext },
      ...["studio","styles","dictionary","expressions"].map(id=>({
        name:"preferences."+id+".toggle", title:"Toggle "+id, hidden:true, run:()=>{
          sidebarScope()
          const mix = { ...scopeMix() }
          const paused = toggleGroup(mix,id)
          if (paused) mix.pausedGroups = paused
          else delete mix.pausedGroups
          storeMix(mix)
          applyChanges()
        },
      })),
      {name:"preferences.answers.toggle",title:"Toggle chat answers",hidden:true,run:()=>{
        sidebarScope()
        const settings = communicationSettings(scopeMix())
        updateMix("communication",{...settings,answers:{...settings.answers,on:!settings.answers.on}})
        applyChanges()
      }},
      {name:"preferences.dictionary.cycle",title:"Cycle dictionary display language",hidden:true,run:()=>{
        sidebarScope()
        communicationAction({value:":communication/dictionary"},scopeMix,updateMix)
        applyChanges()
      }},
      ...["dictionary","expressions","answers"].map(key=>({name:"preferences."+key,title:"Configure "+key,category:"Agent",slashName:key,
        run:()=>{sidebarScope();openCommunication(scopeMix,updateMix,key,applyChanges)}})),
      { name: "agents.mix", title: "Agents (working profile)", category: "Agent", slashName: "mix", run: () => openAgents() },
      { name: "preferences.studio", title: "Studio workflows", category: "Agent", slashName: "studio", slashAliases: ["recipes"], run: openStudio },
      { name: "preferences.toolkit", title: "Machine, tools and models", category: "Agent", slashName: "toolkit", run: () => showToolkit() },
      { name: "preferences.direction", title: "Preview production direction", category: "Agent", slashName: "direction", run: openDirection },
      { name: "preferences.styles", title: "Styles (creative styles)", category: "Agent", slashName: "styles", slashAliases: ["creativestyle", "creativiestyle"], run: openStyles },
      { name: "preferences.list", title: "Edit preferences", category: "Agent", slashName: "preferences", run: () => openPreferences() },
      { name: "preferences.settings", title: "Preference settings", category: "Agent", slashName:"preference-settings", slashAliases:["preferences-settings"], run: () => openPreferences(true) },
      { name: "preferences.toggle", title: "Toggle preferences", category: "Agent", run: () => {
        setScope(perSession() ? "session" : "default")
        togglePreferences()
        applyChanges()
      } },
    ],
  })
}
