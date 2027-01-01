import path from "node:path"

export const javascriptInput = file => /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(file)
export const apiInput = file => /\.(?:json|graphql|gql|graphqls)$/i.test(file)
export const openapiJsonPrefix = bytes => Boolean(bytes) && bytes.length > 0 && bytes.length <= 32 * 1024 * 1024 &&
  /^[\s\uFEFF]*\{\s*"(?:openapi|swagger)"\s*:\s*"\d+\./.test(Buffer.from(bytes.subarray(0, 8192)).toString("utf8"))

export function reaAnalysis(file, selected = "artifact") {
  if (javascriptInput(file) || /\.asar$/i.test(file)) return "javascript"
  if (/\.(?:gql|graphqls?)$/i.test(file)) return "api"
  if (/\.json$/i.test(file) && (selected === "api" || /^(?:openapi|swagger)(?:[._-].*)?\.json$/i.test(path.basename(file)))) return "api"
  return "artifact"
}

// A command is selected only from this shipped table, never from a saved
// setting, a file name or the optional runtime's discovery catalog.
const base = [
  ["artifact","Artifact","Packages, binaries, assets, images, audio and SPIR-V","inspect-artifact"],
  ["javascript","JavaScript and TypeScript","JS, JSX, TS, TSX, module files and Electron ASAR","analyze-javascript-application"],
  ["api","API contracts","OpenAPI JSON or GraphQL SDL","inspect-api-contract"],
]
const groups = [
  ["Files and packages",[
    ["byte-entropy","Byte distribution","File and block entropy · any file","any"],
    ["file-strings","File strings","Printable string counts by encoding · any file","any"],
    ["release-exposure","Release exposure","Executable or ASAR recovery and metadata audit","native asar","audit-release-exposure"],
    ["sqlite","SQLite schema","Tables, views, indexes and triggers · no row data","sqlite","sqlite-database"],
    ["python-wheel","Python wheel","Wheel contents and package metadata · .whl","wheel"],
    ["nuget","NuGet package","Manifest and package contents · .nupkg","nuget","nuget-nupkg"],
    ["vsix","VS Code extension","VSIX manifest and extension contents","vsix","vsix-package"],
    ["deb","Debian package","Control and data archives · .deb","deb","deb-package"],
    ["maven","Maven and Gradle","POM XML and Gradle module metadata","maven","maven-gradle-metadata"],
    ["model","Model metadata","GGUF, safetensors, pickle and PyTorch declarations","model","model-artifact"],
    ["playwright","Playwright trace","Saved trace ZIP · offline event inventory","trace","playwright-trace"],
  ]],
  ["Languages and runtimes",[
    ["python-pyc","Python bytecode","Compiled Python module · .pyc","pyc"],
    ["erlang-beam","Erlang BEAM","Chunks and compiled module metadata","beam"],
    ["v8-code-cache","V8 code cache","Serialized V8 cache header · .jsc","v8"],
    ["electron-fuses","Electron configuration","Embedded Electron settings in a packaged executable","electron"],
    ["go-binary","Go build information","Native Go build metadata","go"],
    ["rust-binary","Rust build information","Native or WebAssembly Rust metadata","rust"],
    ["uniffi-library","UniFFI library","Language binding declarations in a shared library","uniffi"],
    ["il2cpp-metadata","IL2CPP metadata","Structural totals in global-metadata.dat","il2cpp"],
    ["labview","LabVIEW","Virtual instruments, controls and libraries","labview","labview-artifact"],
    ["gpu","GPU code objects","CUDA and HIP objects, CUBIN or PTX","gpu","gpu-code-objects"],
    ["evm","EVM interface","Raw or hexadecimal EVM bytecode · .evm or .evm.hex","evm","evm-interface"],
  ]],
  [".NET and Android",[
    ["managed-artifact",".NET assembly","PE and CLI assembly metadata","managed"],
    ["managed-members",".NET members","Type and member counts","managed"],
    ["managed-features",".NET features","Enum and feature inventory","managed","inventory-managed-features"],
    ["managed-native-boundaries",".NET interop","Managed and native declaration counts","managed"],
    ["protobuf-descriptors","Protobuf descriptors","Embedded FileDescriptorProto declarations · managed PE","managed","recover-protobuf-descriptors"],
    ["baml","WPF markup","Compiled markup resources · .baml","baml"],
    ["apk-signature","Android signing metadata","Declared signing schemes · APK or AAB","signing"],
    ["dart-aot","Flutter application","Android Flutter snapshot metadata","flutter"],
    ["flutter-build","Flutter build","APK Dart snapshot hashes and engine facts · pure parsing","flutter","identify-flutter-build"],
  ]],
  ["Native files",[
    ["binary-hardening","Binary hardening","Declared build protections on ELF, PE and Mach-O files","native"],
    ["native-toolchain","Native toolchain","Nim, Zig, GHC, OCaml, D or Fortran markers · ELF, PE, Mach-O","native","identify-native-toolchain"],
    ["native-exports","Native exports","Export counts on ELF or PE files","elf pe"],
    ["native-initializers","Native initializers","Initializer metadata on ELF and Mach-O files","elf macho"],
    ["dwarf-units","DWARF units","Debugging information inventory","native dwarf"],
    ["elf-notes","ELF notes","Note and table counts","elf"],
    ["elf-dependencies","ELF dependencies","Shared library dependencies and versions","elf"],
    ["elf-debug-link","ELF debug links","Separate debug file references · no linked file reads","elf"],
    ["elf-unwind-ranges","ELF exception tables","Unwind table counts","elf"],
    ["macho-function-starts","Mach-O functions","Function totals in thin or universal images","macho"],
    ["kernel-module","Linux kernel module","Uncompressed module metadata · .ko","module"],
    ["kernel-build-config","Kernel build options","Embedded kernel configuration inventory","kernel"],
    ["devicetree","Device tree","Flattened device tree · .dtb or .dtbo","dtb"],
    ["uefi-firmware","UEFI image","Volume and section counts · firmware files","uefi"],
    ["uefi-nvram","UEFI NVRAM","AMI NVAR and EDK2 variable stores in firmware images","uefi"],
    ["esp-nvs","ESP NVS","ESP-IDF NVS partitions and flash slices · checksums and entries","nvs"],
    ["firmware-architecture","Firmware architecture","CPU architecture and load-base candidates for firmware blobs","firmware uefi","inspect-firmware-architecture-candidates"],
  ]],
  ["Windows and Apple",[
    ["pe-imports","PE imports","Imported library and function counts","pe"],
    ["pe-resources","PE resources","Resource directory inventory","pe"],
    ["pe-certificates","PE certificates","Declared certificate table entries","pe"],
    ["pe-load-config","PE load configuration","Loader metadata","pe"],
    ["pe-overlay","PE appended data","File layout and appended byte counts","pe"],
    ["pe-unwind-ranges","PE exception tables","64-bit exception metadata","pe64"],
    ["windows-shortcut","Windows shortcut","Shell link structure · .lnk","lnk"],
    ["evtx","Windows event log","Offline EVTX record counts","evtx","evtx-archive"],
    ["apple-ips","Apple crash report","Image, frame and thread totals · .ips","ips"],
    ["keyed-archive","Foundation archive","Object graph inventory · standalone archive","keyed"],
    ["macho","Mach-O metadata","Apple platform reader · requires macOS","macho"],
    ["plist","Apple property list","Property list structure · requires macOS","plist"],
  ]],
]

const checks = new Map(base.map(([id,title,description,command]) =>
  [id,{id,title,description,command,category:"General",matches:[id]}]))
for (const [category, rows] of groups) {
  for (const [id,title,description,kind,action=id] of rows) {
    if (process.platform !== "darwin" && (id==="macho" || id==="plist")) continue
    const command = /^(?:inspect|analyze|inventory|identify|recover|audit)-/.test(action) ? action : "inspect-"+action
    checks.set(id,{id,title,category,description,command,matches:kind.split(" ")})
  }
}
export const checkFor = id => checks.get(id)
export function reaCapabilities() {
  return Array.from(checks.values(),({id,title,category,description})=>({id,title,category,description}))
}

export function selectedAnalyses(settings = {}) {
  const saved = settings?.analyses
  if (Array.isArray(saved)) {
    return [...new Set(saved.filter(id=>checks.has(id)))]
  }
  // The legacy picker auto-routed all three general formats regardless of its label.
  return base.map(row=>row[0])
}

const byName = [
  ["sqlite",/\.(?:db|sqlite|sqlite3|db3)$/i], ["wheel",/\.whl$/i], ["nuget",/\.nupkg$/i], ["vsix",/\.vsix$/i],
  ["deb",/\.deb$/i], ["maven",/^(?:pom\.xml|.+\.pom|.+\.module)$/i],
  ["model",/\.(?:safetensors|gguf|pt|pth|pkl|pickle|ckpt)$/i], ["trace",/\.zip$/i],
  ["pyc",/\.pyc$/i], ["beam",/\.beam$/i], ["v8",/\.jsc$/i], ["il2cpp",/^global-metadata\.dat$/i],
  ["labview",/\.(?:vi|ctl|llb)$/i], ["gpu",/\.(?:cubin|fatbin|ptx|hsaco|hipfb)$/i], ["evm",/\.evm(?:\.hex)?$/i],
  ["baml",/\.baml$/i], ["apk",/\.apk$/i], ["signing",/\.(?:apk|aab)$/i],
  ["module",/\.ko$/i],
  ["kernel",/^(?:vmlinux.*|vmlinuz.*|bzImage(?:-.*)?|zImage(?:-.*)?|Image(?:-.*)?|configs\.ko)$/i],
  ["nvs",/(?:^|[._-])nvs(?:[._-]|$)/i],
  ["firmware",/(?:^|[._-])(?:firmware|fw|flash|bios|u-?boot|uimage)(?:[._-]|$)/i],
  ["dtb",/\.(?:dtb|dtbo)$/i], ["uefi",/\.(?:fd|fv|uefi|rom)$/i], ["dwarf",/\.dwarf$/i],
  ["lnk",/\.lnk$/i], ["evtx",/\.evtx$/i], ["ips",/\.ips$/i], ["keyed",/\.(?:archive|keyedarchive|bplist)$/i],
  ["plist",/\.plist$/i],
]

export function matchingAnalyses(ids,file,bytes) {
  const name = path.basename(file)
  const kind = reaAnalysis(file, ids.length === 1 ? ids[0] : undefined)
  const kinds = new Set([kind,"any"])
  if (/\.asar$/i.test(name)) { kinds.add("artifact"); kinds.add("asar") }
  if (kind==="artifact" && /\.json$/i.test(name) && ids.includes("api") && openapiJsonPrefix(bytes)) {
    kinds.delete("artifact")
    kinds.add("api")
  }
  for (const [key,pattern] of byName) if (pattern.test(name)) kinds.add(key)
  const magic = bytes.length >= 4 ? bytes.readUInt32BE(0) : 0
  if (magic===0x7f454c46) kinds.add("elf")
  if (bytes[0]===77 && bytes[1]===90) {
    kinds.add("pe")
    const offset=bytes.length>=64 ? bytes.readUInt32LE(60) : bytes.length
    if (offset+26<bytes.length && bytes.readUInt32LE(offset)===0x4550) {
      const header=offset+24
      const is64=bytes.readUInt16LE(header)===0x20b
      if (is64) kinds.add("pe64")
      const cli=header+(is64?112:96)+14*8
      if (cli+8<=bytes.length && bytes.readUInt16LE(offset+20)>=cli+8-header && bytes.readUInt32LE(cli)) kinds.add("managed")
    }
  }
  if ([0xcafebabe,0xbebafeca,0xcafebabf,0xbfbafeca,0xfeedface,0xcefaedfe,0xfeedfacf,0xcffaedfe].includes(magic))
    kinds.add("macho")
  const native = kinds.has("pe") || kinds.has("elf") || kinds.has("macho")
  if (native) kinds.add("native")
  if (native && ids.includes("go-binary") && (bytes.includes("Go build") || bytes.includes("GoBuild"))) kinds.add("go")
  if ((native || magic===0x0061736d) && ids.includes("rust-binary") && (bytes.includes(".dep-v0") || bytes.includes("rustc") || bytes.includes("rust_begin_unwind"))) kinds.add("rust")
  if (native && ids.includes("uniffi-library") && bytes.includes("uniffi_")) kinds.add("uniffi")
  if (native && ids.includes("electron-fuses") && (bytes.includes("Electron") || /electron/i.test(name))) kinds.add("electron")
  if (native && ids.includes("gpu") && (bytes.includes(".nv_fatbin") || bytes.includes(".hip_fatbin"))) kinds.add("gpu")
  if (magic===0xd00dfeed) kinds.add("dtb")
  if (magic===0x47475546) kinds.add("model")
  if (magic===0x27051956) kinds.add("firmware")
  if (bytes.length >= 0x206 && bytes.subarray(0x202,0x206).toString("latin1")==="HdrS") kinds.add("kernel")
  if (bytes.length >= 60 && bytes.readUInt32LE(0x38)===0x644d5241) kinds.add("kernel")
  if (bytes.indexOf("_FVH") !== -1) kinds.add("uefi")
  if (bytes.subarray(0,16).toString("latin1")==="SQLite format 3\0") kinds.add("sqlite")
  if ((ids.includes("dart-aot") || ids.includes("flutter-build")) && kinds.has("apk") && bytes.includes("libapp.so")) kinds.add("flutter")
  if (ids.includes("playwright") && kinds.has("trace") && !/trace/i.test(name) && !bytes.includes(".trace")) kinds.delete("trace")
  return ids.filter(id=>checks.get(id).matches.some(key=>kinds.has(key)))
}
