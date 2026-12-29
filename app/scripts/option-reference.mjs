import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parse } from "@babel/parser"

const root = fileURLToPath(new URL("../", import.meta.url))
const runtime = "src/context/option-reference.js"
const insertion = "/* clanker-option-reference */ []"

const pluginCommands = ["agents", "builtins", "memory", "testing", "tools", "voice"]
  .map(name => `src/feature-plugins/${name}.jsx`)
const appCommands = [
  "src/app.jsx", "src/component/attachment.jsx", "src/component/filetree.jsx",
  "src/component/creative.jsx", "src/component/generation.jsx", "src/component/prebuild.jsx",
  "src/component/game-office.jsx", "src/component/prompt.jsx", "src/component/tool-setup.jsx",
  "src/component/usage-history.jsx", "src/component/workerprofiles.jsx", "src/component/workflow.jsx",
  "src/routes/sidebar.jsx", "src/routes/permission.jsx", "src/ui/dialog.jsx",
]

// Use only the named registries and controls that ship with the application.
// Neither the compiler nor the model needs access to a user's configuration.
const enums = [
  ["tools/preference-modes.mjs", "preferenceModes", "When to apply", "/preference-settings"],
  ["src/context/profile-policy.js", "optionalParts", "Optional guidance", "/preference-settings → Other parts"],
  ["src/app.jsx", "AUTH_MODES", "Remote settings", "/remote"],
  ["src/app.jsx", "PERMISSION_MODES", "Permission mode", "/permissions"],
  ["src/context/access.js", "ACCESS", "Harness access", "/access"],
  ["src/context/catalog.js", "SUBAGENT_TIERS", "Subagent model tiers", "/settings"],
  ["src/context/codexdefaults.js", "codexDefaults", "Codex defaults", "/harness-settings"],
  ["src/context/sdkdefaults.js", "sdkDefaults", "Claude SDK defaults", "/harness-settings"],
  ["src/context/harnesses.js", "HARNESSES", "Supported harnesses", "/models"],
  ["src/context/followups.js", "followupModes", "Codex follow-up choices", "/queue"],
  ["src/context/session.js", "ORCH_STRATEGIES", "Orchestrator strategy", "/settings → Orchestrator mode"],
  ["src/context/session.js", "ORCH_DELEGATION", "Orchestrator delegation", "/settings → Orchestrator mode"],
  ["src/context/session.js", "ORCH_POOLS", "Orchestrator model pool", "/settings → Orchestrator mode"],
  ["src/context/session.js", "ROUTE_LEVELS", "Subagent route by complexity", "/settings → Orchestrator mode → Subagent routing"],
  ["src/context/session.js", "ROUTE_KINDS", "Subagent route by task", "/settings → Orchestrator mode → Subagent routing"],
  ["src/context/testing.js", "testingKinds", "Testing categories", "/testing"],
  ["src/context/testing.js", "testingStrategies", "Testing strategies", "/testing"],
  ["src/context/voice.js", "ENGINES", "Speech engines", "/voice"],
  ["src/context/voice.js", "STT_MODELS", "Dictation models", "/voice"],
  ["src/context/setupchoices.js", "coreSetups", "Bundled setups", "/setups"],
  ["src/context/setupchoices.js", "extraModes", "Working modes", "/agents"],
  ["src/context/presetdefaults.js", "onboardingSetups", "Onboarding presets", "/preset"],
  ["src/component/provider-connect.jsx", "protocols", "Provider protocols", "Connect providers"],
  ["src/component/setups.jsx", "lifetime", "Setup override lifetime", "/setups"],
  ["src/feature-plugins/agents.jsx", "LAYERS", "Working profile layers", "/mix"],
]

const labels = [
  ["src/app.jsx", "HOST_TITLES", "Remote listening scope", "/remote"],
  ["src/component/repo-actions.jsx", "actions", "Git Auto actions", "/git-settings"],
  ["src/component/repo-actions.jsx", "triggers", "Git Auto triggers", "/git-settings"],
  ["src/component/tool-setup.jsx", "labels", "Tool setup categories", "/setup-tools"],
  ["src/context/communication.js", "emojiLevels", "Emoji use", "/answers"],
  ["src/context/communication.js", "emojiPalettes", "Emoji palettes", "/answers"],
  ["tools/rea-animation/index.js", "modes", "Video inspection analyses", "/rea-media", "description"],
]

const pickers = [
  ["src/component/preference-settings.jsx", "PreferenceSettings", "Preference settings", "/preference-settings"],
  ["src/app.jsx", "DialogSettings", "Settings", "/settings"],
  ["src/app.jsx", "DialogHarnessSettings", "Harness settings", "/harness-settings"],
  ["src/app.jsx", "DialogAccess", "Harness access controls", "/access"],
  ["src/app.jsx", "DialogCodexApproval", "Codex permissions", "/access"],
  ["src/app.jsx", "DialogCodexQueue", "Codex follow-ups", "/queue"],
  ["src/app.jsx", "DialogFableFallback", "Fable fallback", "/fable-fallback"],
  ["src/app.jsx", "DialogFableUpgrade", "Back to Fable", "/fable-return"],
  ["src/app.jsx", "DialogRemote", "Remote server", "/remote"],
  ["src/app.jsx", "DialogMcp", "MCP servers", "/mcp-settings"],
  ["src/app.jsx", "DialogMods", "Claude Code mods", "/mods"],
  ["src/app.jsx", "DialogOrchestrator", "Orchestrator controls", "/settings → Orchestrator mode"],
  ["src/app.jsx", "DialogOrchestratorModels", "Orchestrator model choices", "/settings → Orchestrator mode"],
  ["src/app.jsx", "DialogAddStop", "Scheduled stops", "/stopat"],
  ["src/app.jsx", "DialogAddResume", "Scheduled resumes", "/resumeat"],
  ["src/app.jsx", "DialogBreak", "Break", "/pause"],
  ["src/app.jsx", "DialogPushSchedules", "Push schedules", "/schedules"],
  ["src/routes/sidebar.jsx", "DialogSidebars", "Sidebar arrangement", "/settings"],
  ["src/context/controls.js", "controlRows", "Session controls", "Session controls"],
  ["src/component/anti-slop.jsx", "AntiSettings", "Anti-slop", "/anti-slop"],
  ["src/component/box-dialog.jsx", "BoxDialog", "Boxes", "/box"],
  ["src/component/communication.jsx", "communicationRows", "Communication settings", "/mix"],
  ["src/component/communication.jsx", "Answers", "Answer style", "/answers"],
  ["src/component/communication.jsx", "Languages", "Dictionary and expression languages", "/dictionary"],
  ["src/component/context-limit.jsx", "ContextLimit", "Context limit", "/context-limit"],
  ["src/component/creative.jsx", "CreatorDialog", "Creative mode", "/creative"],
  ["src/component/history-sync.jsx", "HistorySync", "Usage history sync", "/sync"],
  ["src/component/production.jsx", "openProduction", "Animation and production", "/animation"],
  ["src/component/queue.jsx", "promptActions", "Prompt queue actions", "/prompts"],
  ["src/component/rea.jsx", "ReaSettings", "REA file inspection", "/rea"],
  ["src/component/rea-animation.jsx", "AnimationSettings", "REA-Media inspection", "/rea-media"],
  ["src/component/references.jsx", "openReferences", "Reference inputs", "/references"],
  ["src/component/repo-actions.jsx", "openGitSettings", "Git Auto", "/git-settings"],
  ["src/component/speaker.jsx", "SpeakerMenu", "Talk companion", "/talk-settings"],
  ["src/component/tool-setup.jsx", "ToolSetup", "Tool setup", "/setup-tools"],
  ["src/component/workerprofiles.jsx", "openWorkerProfiles", "Worker profiles", "/worker-profiles"],
  ["src/component/working-modes.jsx", "WorkingModes", "Working mode controls", "/agents"],
  ["src/feature-plugins/bots.jsx", "BotSettings", "Bot and companion settings", "/discord"],
  ["src/feature-plugins/memory.jsx", "DialogMemory", "Memory settings", "/memories"],
  ["src/feature-plugins/voice.jsx", "DialogVoice", "Voice", "/voice"],
  ["src/feature-plugins/voice.jsx", "DialogVoiceRetention", "Voice retention", "/voice"],
  ["src/feature-plugins/voice.jsx", "DialogVoiceStudio", "OpenUtau voice studio", "/openutau"],
]

const paths = [...new Set([
  ...appCommands, ...pluginCommands, "src/context/featureguide.js", "src/context/keymap.js",
  "src/context/help.js", "tools/rea/formats.js",
  ...[...enums, ...labels, ...pickers].map(([source]) => source),
])]

function properties(node) {
  if (node?.type !== "ObjectExpression") return {}
  return Object.fromEntries(node.properties
    .filter(field => field.type === "ObjectProperty" || field.type === "ObjectMethod")
    .filter(field => !field.computed)
    .map(field => [field.key.name ?? field.key.value, field.value ?? field]))
}

function literal(node, bound = new Map()) {
  if (!node) return
  if (node.type === "StringLiteral" || node.type === "BooleanLiteral" || node.type === "NumericLiteral") return node.value
  if (node.type === "Identifier") return bound.get(node.name)
  if (node.type === "ArrayExpression") return node.elements.map(element => literal(element, bound))
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const left = literal(node.left, bound)
    const right = literal(node.right, bound)
    if (typeof left === "string" && typeof right === "string") return left + right
  }
  if (node.type === "TemplateLiteral") {
    const expressions = node.expressions.map(expression => literal(expression, bound))
    if (expressions.every(value => typeof value === "string" || typeof value === "number")) {
      return node.quasis.map((part, index) => part.value.cooked + (expressions[index] ?? "")).join("")
    }
  }
}

function walk(node, visit, bound = new Map()) {
  if (!node?.type) return
  visit(node, bound)
  if (node.type === "CallExpression" && node.callee.type === "MemberExpression" &&
      node.callee.property.name === "map" && node.callee.object.type === "ArrayExpression") {
    const [mapper] = node.arguments
    const [argument] = mapper?.params ?? []
    if (argument?.type === "Identifier") {
      for (const value of literal(node.callee.object, bound)) {
        if (typeof value !== "string" && typeof value !== "number") continue
        walk(mapper.body, visit, new Map([...bound, [argument.name, value]]))
      }
    }
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) walk(child, visit, bound)
    } else walk(value, visit, bound)
  }
}

function text(value, limit = 500) {
  if (typeof value !== "string") return ""
  const cleaned = value.replace(/\s+/g, " ").trim()
  // Slash commands are fine. Decline file paths, endpoints, account/device IDs
  // and credential formats even in a literal label.
  if (!cleaned || cleaned.length > limit ||
      /:\/\/|\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:localhost:\d+|[\w-]+(?:\.[\w-]+)*\.local)\b|\b(?:\d{1,3}\.){3}\d{1,3}\b/i.test(cleaned) ||
      /(?:^|\s|["'`(])(?:~?\/[^\s'"`)>]+\/|[a-z]:\\|\.{1,2}[\\/])|\/[^\s/]+\.[a-z0-9]{2,}\b/i.test(cleaned) ||
      /\b(?:sk[-_](?:[a-z]+-)?[a-z0-9_-]{12,}|gh[pousr]_[a-z0-9]{12,}|github_pat_[a-z0-9_]{12,}|xox[baprs]-[a-z0-9-]{12,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/i.test(cleaned)) return ""
  return cleaned
}

function label(node, bound) {
  if (node?.type === "ConditionalExpression") {
    // Both names are useful. Never evaluate which one a user currently sees.
    return [...new Set([label(node.consequent, bound), label(node.alternate, bound)].filter(Boolean))].join(" / ")
  }
  return text(literal(node, bound))
}

function key(value) {
  return (typeof value === "number" ? String(value) : text(value, 80)).match(/^:?[a-z0-9][a-z0-9.:_+%-]*$/i)?.[0]
}

const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
const slash = value => typeof value === "string" && /^[a-z0-9][a-z0-9-]*$/i.test(value) ? "/" + value : ""

function named(rootNode, type, name) {
  let result
  walk(rootNode, node => {
    if (!result && node.type === type && node.id?.name === name) result = node
  })
  return result
}

function bindingText(binding, leader) {
  return typeof binding === "string" ? binding.split(",")
    .filter(value => value !== "none" && /^(?:<leader>)?(?:[a-z0-9]+\+)*(?:[a-z0-9]+|[^\s,])$/i.test(value))
    .map(value => value.startsWith("<leader>") ? (leader ? leader + " then " + value.slice(8) : "") : value)
    .filter(Boolean) : []
}

function optionRow(fields, bound, route, useName = false) {
  const title = label(fields.title ?? fields.label ?? (useName ? fields.name : undefined), bound)
  if (!title) return
  const localKey = key(literal(fields.key ?? fields.id ?? fields.value ?? fields.tier ?? fields.mode, bound))
  if (!localKey && !useName) return
  const choices = fields.options?.elements?.map(option => {
    const row = properties(option)
    return label(row.name ?? row.title, bound) || text(literal(option, bound), 80)
  }).filter(Boolean) ?? []
  if (fields.get?.callee?.name === "flag") choices.push("On", "Off")
  const note = text(literal(fields.description ?? fields.hint ?? fields.text, bound))
  return {
    title,
    localKey: localKey ?? slug(title),
    description: [note, choices.length ? `Choose ${choices.join(", ")}.` : "", route].filter(Boolean).join(" "),
    keywords: [...new Set([localKey, ...choices].filter(Boolean))],
  }
}

export async function collectOptionReference(sourceRoot = root, read = readFile) {
  const sources = new Map(await Promise.all(paths.map(async name => {
    const code = await read(path.join(sourceRoot, name), "utf8")
    return [name, parse(code, { sourceType: "module", sourceFilename: name, plugins: ["jsx"], attachComment: false })]
  })))
  const vars = (source, name) => named(sources.get(source), "VariableDeclarator", name)?.init
  const commandNotes = new Map(literal(vars("src/context/featureguide.js", "topics"))
    .flatMap(([names, note]) => names.split(" ").map(name => [name, text(note)])))
  const keybindings = Object.fromEntries(Object.entries(properties(vars("src/context/keymap.js", "DEFAULT_KEYBINDS")))
    .map(([name, value]) => [name, literal(value)]))
  const defaults = id => bindingText(keybindings[id], keybindings.leader)
  const rows = new Map()
  const add = (category, id, row) => {
    if (row && !rows.has(id)) rows.set(id, { id, title: row.title, description: row.description, category, keywords: row.keywords })
  }

  for (const source of [...appCommands, ...pluginCommands]) {
    walk(sources.get(source), (node, bound) => {
      if (node.type !== "ObjectExpression") return
      const fields = properties(node)
      const primary = slash(literal(fields.slash ?? fields.slashName, bound))
      if (!fields.run || (!primary && !fields.category && !fields.keybind)) return
      const id = key(literal(fields.id ?? fields.name, bound))
      const title = label(fields.title, bound)
      if (!id || !title) return
      const category = label(fields.category, bound) || "Commands"
      const bindings = literal(fields.keybind, bound) === false ? [] : defaults(literal(fields.keybind, bound) || id)
      if (!primary && !bindings.length && (literal(fields.palette, bound) === false || literal(fields.hidden, bound) === true)) return
      const aliases = (literal(fields.slashAliases, bound) ?? []).map(slash).filter(Boolean)
      const note = label(fields.description, bound) || commandNotes.get(primary.slice(1))
      const description = [note, aliases.length ? "Also " + aliases.join(", ") + "." : "",
        bindings.length ? "Default keys are " + bindings.join(", ") + "." : "",
        !primary && !bindings.length ? "Find this action in the command palette." : ""].filter(Boolean).join(" ")
      add(category, "command:" + id, {
        title: primary ? primary + " · " + title : title,
        description,
        keywords: [primary, ...aliases, ...bindings].filter(Boolean),
      })
    })
  }

  const guideScopes = {
    "dialog.select.prev": "Previous picker item", "dialog.select.next": "Next picker item",
    "dialog.select.page_up": "Previous picker page", "dialog.select.page_down": "Next picker page",
    "model.dialog.favorite": "Toggle favorite model", "model.dialog.forget": "Forget a recent model",
    "dialog.close": "Close dialog", "prompt.history.previous": "Previous prompt", "prompt.history.next": "Next prompt",
    leader: "Command prefix",
  }
  const describedKeys = new Set([...rows.keys()].map(id => id.slice("command:".length)))
  for (const id of Object.keys(keybindings)) {
    const bindings = defaults(id)
    if (!bindings.length || describedKeys.has(id)) continue
    add("Keyboard shortcuts", "shortcut:" + id, {
      title: guideScopes[id] ?? id.replace(/[._]/g, " "),
      description: "Default keys are " + bindings.join(", ") + ".",
      keywords: bindings,
    })
  }

  for (const [source, name, category, route] of enums) {
    const list = vars(source, name)
    for (const item of list?.elements ?? []) {
      const row = optionRow(properties(item), new Map(), route, true)
      const pair = literal(item)
      const [id, title] = Array.isArray(pair) ? pair : typeof pair === "string" ? [pair, pair] : []
      const option = row ?? (key(id) && text(title) ? { localKey: key(id), title: text(title), description: route, keywords: [key(id)] } : undefined)
      if (option) add(category, "option:" + name + ":" + option.localKey, option)
    }
  }

  for (const [source, name, category, route, field] of labels) {
    for (const [id, node] of Object.entries(properties(vars(source, name)))) {
      const value = text(literal(node))
      if (!key(id) || !value) continue
      add(category, `option:${slug(category)}:${id}`, {
        title: field === "description" ? id : value,
        description: field === "description" ? value + " · " + route : route,
        keywords: [id],
      })
    }
  }

  // Read only literal labels from the same registry used by the Analysis picker.
  const general = literal(vars("tools/rea/formats.js", "base")) ?? []
  const groups = literal(vars("tools/rea/formats.js", "groups")) ?? []
  for (const row of [...general, ...groups.flatMap(group => group?.[1] ?? [])]) {
    const [id, title, note] = Array.isArray(row) ? row : []
    if (!key(id) || !text(title) || !text(note)) continue
    add("File inspection analyses", `option:rea-analysis:${id}`, {
      title, description: title + " · " + note, keywords: ["/rea",id],
    })
  }

  const help = literal(vars("src/context/help.js", "help"))
  for (const line of help?.split("\n") ?? []) {
    const [option, note] = line.trim().split(/\s{2,}/)
    const long = option.match(/--[a-z-]+/)?.[0]
    if (!long || !note) continue
    const description = text(note.replace(/ \(clanker\/.*\)/, ""))
    if (description) add("Command line", "flag:" + long, {
      title: option, description, keywords: option.match(/--?[a-z-]+/g) ?? [],
    })
  }

  for (const [source, name, category, route] of pickers) {
    const component = named(sources.get(source), "FunctionDeclaration", name)
    walk(component, (node, bound) => {
      const option = node.type === "ObjectExpression" && optionRow(properties(node), bound, route)
      if (option) add(category, `option:${name}:${option.localKey}`, option)
      if (node.type !== "CallExpression") return
      const [first, second, third, fourth] = node.arguments
      const helper = node.callee.name
      if (name === "BotSettings" && helper === "field") {
        const title = label(second, bound)
        const id = key(literal(third, bound))
        const choices = (literal(fourth, bound) ?? []).map(value => text(value, 80)).filter(Boolean)
        if (id && title) add(category, `option:${name}:${id}`, {
          title, description: [label(first, bound), choices.join(", "), route].filter(Boolean).join(" · "), keywords: [id, ...choices],
        })
        return
      }
      if (name !== "DialogHarnessSettings" || helper !== "add") return
      const title = label(second, bound)
      const id = key(literal(first, bound))
      if (id && title) add(category, `option:${name}:${id}`, {
        title, description: [text(literal(third, bound)), route].filter(Boolean).join(" "), keywords: [id],
      })
    })
  }
  return [...rows.values()]
}

export function optionReferencePlugin(sourceRoot = root) {
  const file = path.join(sourceRoot, runtime)
  return {
    name: "option-reference",
    setup(build) {
      build.onLoad({ filter: /[/\\]option-reference\.js$/ }, async args => {
        if (args.path !== file) return
        const [source, rows] = await Promise.all([readFile(file, "utf8"), collectOptionReference(sourceRoot)])
        if (!source.includes(insertion)) throw new Error("Missing option reference insertion")
        return {
          contents: source.replace(insertion, () => JSON.stringify(rows)),
          loader: "js",
          watchFiles: paths.map(name => path.join(sourceRoot, name)),
        }
      })
    },
  }
}
