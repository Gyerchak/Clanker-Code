import { clankerEnv } from "./environment.js"
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { execFile, spawn } from "node:child_process"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { exit } from "./app"
import { getBox, registerBox } from "./boxidentity.js"
import { config, configDir, currentSettings, flushConfig, resetSettings } from "./config"
import { log } from "./log"
import { findBinary } from "./platform.js"

// ---------------------------------------------------------------------------
// clanker-box: when Clanker-Code runs inside a box (launched by box/scripts/clanker-box.sh, which sets CLANKER_BOX_DIR), the box
// uses Clanker-Code's own settings by default. "Own settings" gives the box its own copy (cfg/clanker-code,
// switched on by the cfg/own-settings marker). A box reset always targets that private copy.
// Changing either restarts Clanker-Code: exit code 75 tells the launcher to start it again.
// ---------------------------------------------------------------------------

export const boxDir = clankerEnv("BOX_DIR") || undefined
export const BOX_RESTART = 75

const marker = () => path.join(boxDir , "cfg", "own-settings")
const ownNotice = "This box uses its own Clanker-Code settings (cfg/clanker-code). Remove this file to use Clanker-Code's settings.\n"
const boxConfig = () => path.join(boxDir , "cfg", "clanker-code", "config.json")
const boxDefaults = () => path.join(boxDir , "box", "settings.json")
const mainConfig = () => clankerEnv("MAIN_CONFIG") || path.join(os.homedir(), ".config", "clanker-code", "config.json")

/** True when this box keeps its own settings (false: Clanker-Code's shared settings). */
export function ownSettings() {
  return !!boxDir && existsSync(marker())
}

const read = (file        ) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return undefined
  }
}

/**
 * A box's own settings start from its defaults (box/settings.json, written by `clanker-box` from
 * ~/.config/clanker-code/clanker-box/settings.json), plus Clanker-Code's providers so its models stay available.
 */
function initialOwnSettings() {
  const main = read(mainConfig()) ?? {}
  const defaults = read(boxDefaults())
  const out                          = defaults ?? { ...main }
  if (!defaults) for (const key of Object.keys(out)) {
    if (key.startsWith("session") || ["tabs", "promptHistory", "recentModels", "stash", "codeModeSessions", "harnessTitles"].includes(key)) delete out[key]
  }
  if (out.model === undefined && main.model !== undefined) out.model = main.model
  for (const key of ["providers", "providersImported", "mcpImported"]) if (main[key] !== undefined) out[key] = main[key]
  return out
}

/** Switch the box to its own settings (its defaults, or the copy it had) or back to Clanker-Code's. */
export function setOwnSettings(on         ) {
  if (!boxDir) return
  flushConfig()
  if (on) {
    if (!existsSync(boxConfig())) {
      mkdirSync(path.dirname(boxConfig()), { recursive: true })
      writeFileSync(boxConfig(), JSON.stringify(initialOwnSettings(), null, 2) + "\n")
    }
    writeFileSync(marker(), ownNotice)
  } else rmSync(marker(), { force: true })
}

/** Never touch a shared config, even if a different box window switched the marker. */
export function resetCurrentSettings(options) {
  if (!boxDir) return resetSettings(options)
  const dir = path.dirname(boxConfig())
  for (const folder of [path.dirname(dir),dir]) {
    mkdirSync(folder,{recursive:true, mode:0o700})
    if (!lstatSync(folder).isDirectory()) throw Error("Box settings need a local directory without links.")
  }
  const main = path.dirname(mainConfig())
  if (existsSync(main) && realpathSync(main) === realpathSync(dir))
    throw Error("Box settings cannot point to the main configuration.")
  const own = ownSettings()
  if (own !== (path.resolve(configDir) === path.resolve(dir)))
    throw Error("Box settings changed. Restart the box before resetting.")
  if (own) return resetSettings(options)
  return resetSettings({...options,privateBox:{
    file:boxConfig(),
    initial() {
      // Start with the visible choices, without importing unrelated conversations or projects.
      const settings = currentSettings()
      for (const key of ["providers","providersImported","mcpImported"]) {
        if (config[key] !== undefined) settings[key] = config[key]
      }
      const id = options.sessionId
      if (id && config.sessionAgentMix?.[id]) settings.sessionAgentMix = {[id]:config.sessionAgentMix[id]}
      return settings
    },
    activate() {
      writeFileSync(marker(),ownNotice,{flag:"wx",mode:0o600})
      return () => rmSync(marker(),{force:true})
    },
  }})
}

// A new box starts with AGENTS.md only. Create the Claude-specific files
// on first use, leaving existing boxes and Claude's trust decision alone.
export function prepareClaudeBox(cwd) {
  if (!boxDir || path.resolve(cwd) !== path.resolve(boxDir)) return
  const instructions = path.join(boxDir, "CLAUDE.md")
  if (existsSync(path.join(boxDir, "AGENTS.md")) && !existsSync(instructions)) {
    const dir = path.join(boxDir, ".claude")
    for (const folder of [dir, path.join(dir, "hooks")]) {
      mkdirSync(folder, { recursive: true })
      if (!lstatSync(folder).isDirectory()) throw new Error(`Expected a local folder at ${folder}`)
    }
    for (const name of ["hooks/boundary.sh", "settings.json"]) {
      try {
        copyFileSync(new URL("../box-template/.claude/" + name, import.meta.url), path.join(dir, name), constants.COPYFILE_EXCL)
      } catch (error) {
        if (error.code !== "EEXIST") throw error
      }
    }
    try { writeFileSync(instructions, "@AGENTS.md\n", { flag: "wx" }) }
    catch (error) { if (error.code !== "EEXIST") throw error }
  }
  // The link is for browsing local history. A real sessions/claude
  // directory (e.g. a manually restored backup) always takes precedence.
  try {
    const link = path.join(boxDir, "sessions", "claude")
    const target = path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects", path.resolve(boxDir).replace(/[^a-zA-Z0-9]/g, "-"))
    const current = lstatSync(link, { throwIfNoEntry: false })
    if (current && (!current.isSymbolicLink() || readlinkSync(link) === target)) return
    mkdirSync(path.dirname(link), { recursive: true })
    if (current) rmSync(link)
    symlinkSync(target, link, "dir")
  } catch (error) {
    log("could not link Claude sessions", error)
  }
}

/** Restart Clanker-Code inside the box (the launcher starts it again with the new settings). */
export function restartBox() {
  exit(BOX_RESTART)
}

const exec = promisify(execFile)

function boxCreator() {
  const file = ["../bin/clanker-box", "../../bin/clanker-box"]
    .map((relative) => fileURLToPath(new URL(relative, import.meta.url))).find(existsSync) ?? findBinary("clanker-box")
  if (!file) throw new Error("Cannot find the Clanker-Box launcher")
  return file
}

export async function createBox(name, parent) {
  if (typeof name !== "string" || !name || name.startsWith("-") || name === "." || name === ".." ||
      /[\\/\x00-\x1f]/.test(name)) throw new Error("Enter a folder name without slashes or control characters")
  try { await exec(boxCreator(), [name, "--at", parent], { timeout: 30000 }) } catch (error) {
    throw new Error(String(error.stderr || error.message).trim())
  }
  return registerBox(path.join(parent, name))
}

export async function refreshBox(dir) {
  try { await exec(boxCreator(), ["--desktop", dir], { timeout: 15000 }) } catch (error) {
    throw new Error(String(error.stderr || error.message).trim())
  }
  return registerBox(dir)
}

export function launchBox(id) {
  if (!getBox(id)) throw new Error("This box moved or is unavailable. Register its folder first.")
  const child = spawn(boxCreator(), ["--launch", id, "desktop"], { detached: true, stdio: "ignore" })
  child.unref()
  return new Promise((resolve, reject) => {
    child.once("spawn", resolve)
    child.once("error", reject)
  })
}
