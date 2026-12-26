import { findBinary, isWindows } from "./platform"
import { spawnSync } from "node:child_process"

function run(cmd        , args          , binary = false) {
  try {
    const result = spawnSync(cmd, args, { timeout: 2000, maxBuffer: 64 * 1024 * 1024, encoding: binary ? "buffer" : "utf8" })
    if (result.status !== 0) return undefined
    return result.stdout
  } catch {
    return undefined
  }
}

/**
 * Why the clipboard can't be read, if it can't: on Wayland only wl-clipboard's `wl-paste` can read it from a
 * background program (images included); terminals themselves only paste text.
 */
export function clipboardProblem()                     {
  if (process.platform !== "linux" || !process.env.WAYLAND_DISPLAY) return undefined
  if (findBinary("wl-paste")) return undefined
  return "Pasting images needs wl-clipboard: sudo pacman -S wl-clipboard (files and text work without it)."
}

/** Text-only fields never request image bytes. */
export function readClipboardText() {
  const text = isWindows
    ? run("powershell", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [Console]::Write((Get-Clipboard -Raw))"])
    : (process.env.WAYLAND_DISPLAY ? run("wl-paste", ["--no-newline"]) : undefined) ??
      run("xclip", ["-selection", "clipboard", "-o"]) ?? run("xsel", ["--clipboard", "--output"]) ?? run("pbpaste", [])
  return text?.replace(/\r\n?/g, "\n")
}

export function readClipboard() {
  const wayland = !!process.env.WAYLAND_DISPLAY
  if (wayland) {
    const types = String(run("wl-paste", ["--list-types"]) ?? "")
    const image = types.split("\n").find((type) => /^image\/(png|jpeg|gif|webp)$/.test(type.trim()))
    if (image) {
      const data = run("wl-paste", ["--type", image.trim()], true)
      if (data?.length) return { mime: image.trim(), data: data.toString("base64") }
    }
  }
  const targets = isWindows || wayland ? "" : String(run("xclip", ["-selection", "clipboard", "-t", "TARGETS", "-o"]) ?? "")
  const image = targets.split("\n").find((type) => /^image\/(png|jpeg|gif|webp)$/.test(type.trim()))
  if (image) {
    const data = run("xclip", ["-selection", "clipboard", "-t", image.trim(), "-o"], true)
    if (data?.length) return { mime: image.trim(), data: data.toString("base64") }
  }
  const text = readClipboardText()
  if (typeof text === "string") return { mime: "text/plain", data: text }
  return undefined
}

export function copyText(renderer                                , text        ) {
  let copied = false
  for (const [cmd, args] of [
    ["wl-copy", []],
    ["xclip", ["-selection", "clipboard"]],
    ["xsel", ["--clipboard", "--input"]],
    ["pbcopy", []],
    ...(isWindows ? [["clip", []]] : []),
  ]                        ) {
    try {
      const result = spawnSync(cmd, args, { input: text, stdio: ["pipe", "ignore", "ignore"], timeout: 2000 })
      if (result.status === 0) {
        copied = true
        break
      }
    } catch {}
  }
  if (!copied) {
    try { copied = renderer.copyToClipboardOSC52(text) } catch { return false }
  }
  return copied
}
