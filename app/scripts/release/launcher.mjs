import { execFileSync } from "node:child_process"
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const directory = process.argv[2]
if (!directory || !path.isAbsolute(directory) || process.argv.length !== 3) {
  console.error("Usage: node scripts/release/launcher.mjs ABSOLUTE_APP_DIRECTORY")
  process.exit(1)
}

const { arch, platform } = process
if (!["linux", "darwin", "win32"].includes(platform) || !["x64", "arm64"].includes(arch)) {
  throw new Error(`Unsupported launcher build host: ${platform}/${arch}`)
}

const windows = platform === "win32"
const suffix = windows ? ".exe" : ""
const source = fileURLToPath(new URL("../../native/portable.cpp", import.meta.url))
const scratch = mkdtempSync(path.join(tmpdir(), "clanker-launcher-"))
const launcher = path.join(scratch, "launcher" + suffix)

try {
  if (windows) {
    execFileSync(process.env.CXX || "cl.exe", [
      "/nologo", "/std:c++latest", "/EHsc", "/O2", "/MT", "/utf-8", source, "/Felauncher.exe",
    ], { cwd: scratch, stdio: "inherit" })
    const pe = readFileSync(launcher)
    const machine = pe.readUInt16LE(pe.readUInt32LE(0x3c) + 4)
    const expectedMachine = arch === "x64" ? 0x8664 : 0xaa64
    if (machine !== expectedMachine) {
      throw new Error(`Set up an MSVC developer environment targeting ${arch} before building the launcher`)
    }
  } else {
    const target = platform === "darwin" ? ["-arch", arch === "x64" ? "x86_64" : "arm64"]
      : ["-static-libstdc++", "-static-libgcc"]
    execFileSync(process.env.CXX || "c++", [
      "-std=c++23", "-O2", ...target, source, "-o", launcher,
    ], { cwd: scratch, stdio: "inherit" })
  }

  const bin = path.join(directory, "bin")
  mkdirSync(bin, { recursive: true })
  for (const name of ["clanker", "clanker-web", "clanker-connect"]) {
    const output = path.join(bin, name + suffix)
    copyFileSync(launcher, output)
    if (!windows) chmodSync(output, 0o755)
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
