import { randomUUID } from "node:crypto"
import { constants, linkSync, lstatSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import path from "node:path"
import { registerBox } from "./boxidentity.js"

function ownLauncher(file) {
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (!stat?.isFile() || stat.nlink !== 1 || stat.size > 16384) return false
  const lines = readFileSync(file, { encoding: "utf8", flag: constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) }).split(/\r?\n/)
  return (lines.includes("GenericName=clanker-box") || lines.includes("GenericName=ccode-box") || lines.includes("GenericName=acode-box")) && (
    lines.some((line) => /^X-(?:Clanker|Agent)-Code-BoxId=[a-f0-9]{32}$/.test(line)) ||
    lines.some((line) => line.startsWith("Exec=") && /\/box\/scripts\/(?:clanker|[ac]code)-box\.sh/.test(line))
  )
}

function desktopString(text) {
  return text.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r").replaceAll("\t", "\\t")
    .replace(/^ +| +$/g, (spaces) => "\\s".repeat(spaces.length))
}

function execArg(text) {
  return '"' + desktopString(text.replace(/["`$\\]/g, "\\$&").replaceAll("%", "%%")) + '"'
}

function writeDesktop(dir, launcher) {
  const box = registerBox(dir)
  const base = `${execArg(launcher)} --open-desktop ${box.id} %k`
  const contents = `[Desktop Entry]
Type=Application
Version=1.0
Name=${desktopString(box.name)}
GenericName=clanker-box
Comment=${desktopString("Clanker-Code workspace: " + box.dir)}
Exec=${base} desktop
Icon=utilities-terminal
Terminal=false
Categories=Development;
Actions=Desktop;Web;
X-Clanker-Code-BoxId=${box.id}

[Desktop Action Desktop]
Name=Open in Clanker-Code Desktop
Exec=${base} app

[Desktop Action Web]
Name=Open in browser
Exec=${base} web
`
  const file = [box.name + ".desktop", "Clanker-Code Box.desktop"].map((item) => path.join(box.dir, item))
    .find((item) => !lstatSync(item, { throwIfNoEntry: false }) || ownLauncher(item))
  if (!file) throw new Error("Cannot write the desktop launcher because its filenames are already in use")
  const temp = `${file}.tmp-${randomUUID()}`
  try {
    writeFileSync(temp, contents, { flag: "wx", mode: 0o700 })
    if (ownLauncher(file)) renameSync(temp, file)
    else {
      try { linkSync(temp, file) } catch (error) {
        if (!["ENOTSUP", "EOPNOTSUPP", "EPERM"].includes(error.code)) throw error
        writeFileSync(file, contents, { flag: "wx", mode: 0o700 })
      }
    }
  } finally {
    try { unlinkSync(temp) } catch {}
  }
  for (const name of readdirSync(box.dir).filter((item) => item.endsWith(".desktop"))) {
    const old = path.join(box.dir, name)
    if (old !== file && ownLauncher(old)) unlinkSync(old)
  }
  return file
}

try {
  const [dir, launcher] = process.argv.slice(2)
  process.stdout.write(writeDesktop(dir, launcher))
} catch (error) {
  console.error(`clanker-box: ${error.message}`)
  process.exitCode = 1
}
