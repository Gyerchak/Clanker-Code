// Assemble only the public edition. The output is relocatable and is never
// built over an existing directory, a live checkout or an installed app.
import { execFileSync } from "node:child_process"
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const pkg = JSON.parse(readFileSync(join(root, "package.json")))
const lock = JSON.parse(readFileSync(join(root, "package-lock.json")))
const platform = process.platform
const binary = platform === "win32" ? "node.exe" : "node"
if (process.argv.length !== 3) throw Error("Usage: node scripts/release/stage.mjs NEW_APP_DIRECTORY")
const dest = resolve(process.argv[2])
if (existsSync(join(root, "personal")) || pkg.repository?.url !== "https://github.com/Gyerchak/Clanker-Code.git" ||
    !readFileSync(join(root, "src/context/personal.js"), "utf8").includes("export function applyPersonalSeed() {}"))
  throw Error("Build release packages from the clean public app directory only.")
if (existsSync(dest) || !relative(root, dest).startsWith("..")) throw Error("Use a new directory outside the source tree.")
const info = JSON.parse(readFileSync(join(root, "dist/live.json")))
if (pkg.version !== info.version || pkg.version !== lock.version) throw Error("Build and lockfile versions must match package.json")
const tracked = execFileSync("git", ["ls-files", "-z", "--", "."], {cwd:root, encoding:"utf8"}).split("\0").filter(Boolean)
if (!tracked.includes("scripts/start.mjs")) throw Error("Use a checked-out public tree")
function copy(src, name, executable = false) {
  const target = join(dest, name)
  if (!lstatSync(src).isFile()) throw Error("Expected a regular file: " + name)
  mkdirSync(dirname(target), {recursive:true})
  copyFileSync(src,target)
  if (executable && platform !== "win32") chmodSync(target,0o755)
}
const runtimeFiles = [
  "LICENSE", "OPENCODE-LICENSE", "NOTICE", "scripts/start.mjs", "scripts/doctor.mjs",
  "scripts/renderer-ffi.cjs", "scripts/window-size.mjs", "src/context/environment.js", "src/context/help.js", "src/context/storage.js",
  "src/context/acpclients.js", "src/context/toolprofile.js", "src/context/sidebar-layout.js", "src/context/sdk-loader.js",
  "src/context/boxidentity.js", "src/context/boxdesktop.js",
]
for (const name of tracked) {
  if (/(^|\/)(node_modules|personal|\.git|\.env|__pycache__)(\/|$)/.test(name) || name.startsWith("tools/inputs/")) continue
  if (runtimeFiles.includes(name) || /^(agents|voice|phone|tools|skills|docs|box-template|web|src\/(remote(-desktop)?|themes|terminal))\//.test(name))
    copy(join(root,name),name,name.endsWith(".sh"))
}
for (const name of ["dist/index.js","dist/live.json","dist/web/index.html","dist/web/app.js","dist/web/style.css","dist/web/icon.svg"])
  copy(join(root,name),name)
if (platform === "linux") {
  for (const name of ["clanker-window","clanker-box"]) copy(join(root,"bin",name),"bin/"+name,true)
  for (const name of ["clanker-app","clanker-game"]) copy(join(root,"dist",name),"bin/"+name,true)
}
copy(process.execPath,"runtime/"+binary,true)
const license = [join(dirname(process.execPath),"../LICENSE"),join(dirname(process.execPath),"LICENSE")]
  .find(file => existsSync(file) && readFileSync(file,"utf8").includes("Node.js"))
if (license) copy(license,"runtime/LICENSE")
else {
  const response = await fetch("https://raw.githubusercontent.com/nodejs/node/"+process.version+"/LICENSE")
  const text = await response.text()
  if (!response.ok || !text.includes("Node.js")) throw Error("Could not retrieve the Node.js license")
  writeFileSync(join(dest,"runtime/LICENSE"),text)
}
// The optional Claude distribution is installed by its user. All remaining
// dependency versions (including OpenTUI's platform binary) come from the lock.
delete pkg.optionalDependencies
delete lock.packages[""].optionalDependencies
pkg.scripts = { doctor:"node scripts/doctor.mjs", "bot:setup":"node tools/bots/setup.mjs" }
pkg.clankerCodeBinary = true
pkg.bin = { clanker:"bin/clanker"+(platform === "win32" ? ".exe" : "") }
lock.packages[""].bin = pkg.bin
for (const [file, contents] of [["package.json",pkg],["package-lock.json",lock]]) {
  writeFileSync(join(dest,file), JSON.stringify(contents,null,2)+"\n")
}
const npm = join(dirname(process.execPath), platform === "win32" ? "node_modules" : "../lib/node_modules","npm/bin/npm-cli.js")
execFileSync(process.execPath,[npm,"ci","--ignore-scripts","--no-audit","--no-fund","--omit=dev","--include=optional","--no-bin-links"],
  {cwd:dest,stdio:"inherit"})
if (existsSync(join(dest,"node_modules/@anthropic-ai/claude-agent-sdk"))) throw Error("Unexpected optional SDK in public binaries")
rmSync(join(dest,"node_modules/.package-lock.json"),{force:true})
execFileSync(process.execPath,[join(root,"scripts/release/launcher.mjs"),dest],{cwd:root,stdio:"inherit"})
console.log("Staged",pkg.version,platform,process.arch,dest)
