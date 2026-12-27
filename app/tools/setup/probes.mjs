// File metadata only. Never run a discovered interpreter, import its packages,
// follow user-provided shell commands or query a model server during startup.
import { accessSync, constants, opendirSync, readFileSync, statSync } from "node:fs"
import { dirname, isAbsolute, join } from "node:path"

export function file(path, mode = constants.R_OK, allowEmpty = false) {
  if (typeof path !== "string" || !isAbsolute(path)) return false
  try {
    const stat = statSync(path, { throwIfNoEntry: false })
    if (!stat?.isFile() || (!allowEmpty && !stat.size)) return false
    accessSync(path, mode)
    return true
  } catch { return false }
}

export function read(path) {
  try {
    if (file(path) && statSync(path).size <= 262144) return readFileSync(path, "utf8")
  } catch {}
  return ""
}

export function json(path) {
  try { return JSON.parse(read(path)) || {} } catch { return {} }
}

export function names(path, limit = 128) {
  const result = []
  let dir
  try {
    dir = opendirSync(path)
    while (result.length < limit) {
      const item = dir.readSync()
      if (!item) break
      result.push(item.name)
    }
  } catch {} finally { dir?.closeSync() }
  return result
}

export function probes({ home, env, platform, system }) {
  const windows = platform === "win32"
  const dirs = [...new Set((env.PATH || env.Path || "").split(windows ? ";" : ":")
    .slice(0, 96).map(s => s.replace(/^"|"$/g, "")).filter(isAbsolute))]
  // Match src/context/platform.js for desktop launches without npm on PATH.
  const extra = [join(home, ".npm-global/bin"), ...(windows
    ? (env.APPDATA ? [join(env.APPDATA, "npm")] : [])
    : [join(home, ".local/bin"), ...(system ? ["/usr/local/bin", "/opt/homebrew/bin"] : [])])]
  if (system) extra.push(dirname(process.execPath))
  const extensions = windows ? ["", ".exe", ".cmd", ".bat", ".com"] : [""]
  const executable = path => file(path, windows ? constants.R_OK : constants.X_OK)
  const commands = new Map()
  function which(name) {
    if (typeof name !== "string" || !name) return
    if (!commands.has(name)) {
      const path = [...new Set([...dirs, ...extra])].flatMap(dir => extensions.map(ext => join(dir, name + ext))).find(executable)
      commands.set(name, path)
    }
    return commands.get(name)
  }
  const interpreter = dir => join(dir, windows ? "Scripts/python.exe" : "bin/python")
  const libraries = new Map()
  function pythonLibraries(python, isolated = false) {
    if (typeof python !== "string") return []
    if (!isAbsolute(python)) python = which(python)
    if (!executable(python)) return []
    const key = isolated ? "isolated:" + python : python
    if (!libraries.has(key)) {
      const prefix = dirname(dirname(python))
      const roots = windows ? [join(dirname(python), "Lib/site-packages"), join(prefix, "Lib/site-packages")] :
        [join(prefix, "lib"), join(prefix, "lib64"), ...(!isolated && !file(join(prefix, "pyvenv.cfg")) ? [join(home, ".local/lib")] : [])]
          .flatMap(lib => names(lib, 2048).filter(v => /^python3(?:\.\d+t?)?$/.test(v))
            .flatMap(v => ["site-packages", "dist-packages"].map(s => join(lib, v, s))))
      libraries.set(key, roots)
    }
    return libraries.get(key)
  }
  function missing(python, modules) {
    const roots = pythonLibraries(python)
    return modules.filter(mod => !roots.some(dir =>
      file(join(dir, mod, "__init__.py"), constants.R_OK, true) || file(join(dir, mod + ".py")) ||
      (mod === "cv2" && names(dir, 2048).some(f => /^cv2\..*\.(so|pyd)$/.test(f) && file(join(dir, f))))))
  }
  // The speech workers use huggingface_hub's defaults. Studio's audio adapter
  // explicitly computes a different cache root in tools/audio/offline.py.
  const speechHub = env.HF_HUB_CACHE || env.HUGGINGFACE_HUB_CACHE ||
    join(env.HF_HOME || join(env.XDG_CACHE_HOME || join(home, ".cache"), "huggingface"), "hub")
  const audioHub = env.HF_HUB_CACHE || join(env.HF_HOME || join(home, ".cache/huggingface"), "hub")
  function cached(repo, check, hub = speechHub) {
    const base = join(hub, "models--" + repo.replace("/", "--"))
    const ref = read(join(base, "refs/main")).trim()
    return /^[a-zA-Z0-9_-]+$/.test(ref) && check(join(base, "snapshots", ref))
  }
  return { which, executable, interpreter, pythonLibraries, missing, cached, audioHub }
}

export function hasOllamaModel(roots) {
  let budget = 96
  const valid = layer => typeof layer?.digest === "string" && /^sha256:[a-f0-9]{64}$/.test(layer.digest)
  function visit(base, dir, depth) {
    if (--budget < 0) return false
    if (depth) return names(dir, 32).some(name => visit(base, join(dir, name), depth - 1))
    if (/[-/\\]cloud(?:[-/\\]|$)/i.test(dir.slice(base.length))) return false
    const { layers, config } = json(dir)
    if (!valid(config)) return false
    const metadata = json(join(base, "blobs", config.digest.replace(":", "-")))
    return !metadata.remote_host && !metadata.remote_model && Array.isArray(layers) && layers.length <= 64 &&
      layers.some(layer => layer?.mediaType === "application/vnd.ollama.image.model") &&
      [config, ...layers].every(layer => {
        if (!valid(layer)) return false
        const blob = join(base, "blobs", layer.digest.replace(":", "-"))
        try { return file(blob) && statSync(blob).size === layer.size } catch { return false }
      })
  }
  return roots.some(base => ["manifests", "manifests-v2"].some(name => visit(base, join(base, name), 4)))
}

// The unrelated PyPI project shares this distribution name. Look for the
// upstream module layout and base dependencies in the same isolated install.
export function reaAnimationPackage(python, local) {
  if (!local.executable(python)) return false
  return local.pythonLibraries(python, true).some(dir =>
    file(join(dir, "rea_video-0.1.0.dist-info/METADATA")) &&
    ["__main__", "pipeline", "cli", "videomd"].every(name => file(join(dir, "rea_video", name + ".py"))) &&
    ["numpy", "cv2", "PIL", "yaml", "videomd", "onnxruntime"].every(name =>
      file(join(dir, name, "__init__.py"), undefined, true) || file(join(dir, name + ".py"))))
}
