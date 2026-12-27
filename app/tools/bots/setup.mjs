// Deliberately separate from the mirrored TUI and its input history.
import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { linkSync, lstatSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { randomUUID } from "node:crypto"

export function storeToken(dir, provider, input, replace = false) {
  const name = provider === "discord" ? "discord.token" : provider === "openai" ? "openai.key" : undefined
  const token = input.trim()
  if (!name || !token || /[\s\x00-\x1f\x7f]/.test(token) || Buffer.byteLength(token) > 4096)
    throw Error("Use one raw token on one line.")
  mkdirSync(dir, {recursive:true, mode:0o700})
  if (!lstatSync(dir).isDirectory()) throw Error("The credential directory cannot be a symbolic link.")
  const target = join(dir, name)
  const temp = join(dir, "." + randomUUID())
  writeFileSync(temp, token, {mode:0o600, flag:"wx"})
  try {
    if (replace) renameSync(temp, target)
    else linkSync(temp, target)
  } finally { rmSync(temp, {force:true}) }
  return target
}

async function setup() {
  const args = process.argv.slice(2)
  const provider = args[0] ?? "discord"
  if (!["discord", "openai"].includes(provider) || args.length > 2 || (args[1] && args[1] !== "--replace"))
    throw Error("Use npm run bot:setup -- discord or openai. Append --replace to rotate.")
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error("Run in a private local terminal.")
  const data = process.env.XDG_DATA_HOME || join(homedir(), ".local/share")
  const dir = join(data, "clanker-code", "bots")
  const controller = new AbortController()
  const reader = createInterface({input:process.stdin, terminal:true, historySize:0,
    output:new Writable({write(data, encoding, done) { done() }})})
  reader.on("SIGINT", () => controller.abort())
  reader.on("close", () => controller.abort())
  process.stdout.write(provider === "discord" ? "Discord bot token (hidden) " : "OpenAI API key for bots (hidden) ")
  let value
  try { value = await reader.question("", {signal:controller.signal}) }
  finally { reader.close(); process.stdout.write("\n") }
  const file = storeToken(dir, provider, value, args[1] === "--replace")
  console.log("Saved " + file + ". Open /discord in Clanker-Code to finish setup. No connection was made.")
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  setup().catch(error => {
    console.error(error.name === "AbortError" ? "Cancelled." : error.code === "EEXIST"
      ? "Already saved. Append --replace to update the credential." : error.message)
    process.exitCode = 1
  })
}
