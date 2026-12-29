import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { phraseLanguage, phraseText } from "../../voice/phrase.js"
import { playLocalVoicePreview, singers } from "./voice.js"

const exec = promisify(execFile)

async function localTool(args, singerDir) {
  const script = ["../tools/voice/voice.mjs", "../../tools/voice/voice.mjs"]
    .map(relative => fileURLToPath(new URL(relative, import.meta.url))).find(existsSync)
  if (!script) throw new Error("The offline voice tools are missing from this installation.")
  try {
    await exec(process.execPath, [script, ...args], {
      env: { ...process.env, ...(singerDir && { CLANKER_SINGERS: path.dirname(singerDir) }) },
      timeout: 660000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    })
  } catch (error) {
    throw new Error(String(error.stderr?.trim() || error.message).split("\n").filter(Boolean).at(-1))
  }
}

async function scratch(work) {
  const directory = await mkdtemp(path.join(tmpdir(), "clanker-phrase-"))
  try { return await work(directory) }
  finally { await rm(directory, { recursive: true, force: true }) }
}

async function inputFile(directory, text) {
  const file = path.join(directory, "source.txt")
  await writeFile(file, phraseText(text) + "\n", { mode: 0o600 })
  return file
}

export function previewPhraseSpeech(text, language) {
  return scratch(async directory => {
    const wav = path.join(directory, "speech.wav")
    const input = await inputFile(directory, text)
    await localTool(["speech", "espeak", phraseLanguage(language).voice, input, wav])
    await playLocalVoicePreview(wav)
  })
}

export function prepareVoicePhrase({ text, language, destination, singer, aliases }) {
  return scratch(async directory => {
    const input = await inputFile(directory, text)
    const args = ["prepare", language, input, destination]
    if (singer) args.push("--singer", path.basename(singer.dir))
    if (aliases) {
      const file = path.join(directory, "aliases.json")
      await writeFile(file, JSON.stringify(aliases), { mode: 0o600 })
      args.push("--aliases", file)
    }
    await localTool(args, singer?.dir)
    return destination
  })
}

export function previewVoiceProject(folder) {
  return scratch(async directory => {
    const manifest = JSON.parse(await readFile(path.join(folder, "phrase.json"), "utf8"))
    const selected = manifest.localBank ? undefined : singers().find(item => path.basename(item.dir) === manifest.singer)
    const wav = path.join(directory, "vocal-preview.wav")
    await localTool(["preview", folder, wav], selected?.dir)
    await playLocalVoicePreview(wav)
  })
}
