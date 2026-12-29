// Stored choices are separate for each medium. Never include a disabled
// source's saved advanced options in a request, direction file or prompt.
export const sourceTitles = {
  local:"Local", copilot:"GitHub Copilot", gpt:"GPT", gemini:"Gemini", qwen:"Qwen", other:"Other · MCP",
}
export const sourceOrder = {
  image:["local","copilot","gpt","gemini","qwen","other"],
  video:["local","gpt","gemini","qwen","other"],
}
const defaults = {image:["local","copilot","gpt"],video:["local","gpt"]}

export function allowedSources(state,kind) {
  if (!Object.hasOwn(sourceOrder,kind)) throw Error("Choose image or video.")
  const saved = state?.generation?.[kind]
  if (saved === undefined) return [...defaults[kind]]
  if (!Array.isArray(saved?.allowed)) return []
  return sourceOrder[kind].filter(name=>saved.allowed.includes(name))
}

export function changeSource(state,kind,source,patch) {
  const allowed = allowedSources(state,kind)
  if (!sourceOrder[kind].includes(source)) throw Error("Unknown generation source.")
  const existing = state.generation?.[kind]
  const advanced = {...existing?.advanced}
  const on = allowed.includes(source)
  if (patch !== undefined) {
    if (!on) throw Error("Enable this source before editing its settings.")
    if (patch === null) delete advanced[source]
    else advanced[source] = {...advanced[source],...patch}
  }
  const names = sourceOrder[kind].filter(id=>id===source && patch===undefined ? !on : allowed.includes(id))
  return {generation:{...state.generation,[kind]:{allowed:names,advanced}}}
}

export function activeSource(state,kind,source) {
  if (!state?.enabled || !allowedSources(state,kind).includes(source))
    throw Error("This generation source is disabled for this medium.")
  return state.generation?.[kind]?.advanced?.[source] ?? {}
}

export function generationInstruction(state,web=true) {
  if (!state?.enabled) return
  const allowed = kind => allowedSources(state,kind).filter(s=>web || s==="local").join(",") || "none"
  return "Generation allowlist · images: "+allowed("image")+" · videos: "+allowed("video")+
    ". Only these sources. Use creative_generate and, when requested, creative_review. Prefer MCP/API or signed-in tools. Never use a browser, substitute providers or spend without approval."
}

// A native tool permission must not circumvent a narrower media allowlist.
// The generation tool itself validates the current policy on every call.
export function generationDenial(state,tool,input,web=true) {
  if (!state?.enabled) return
  const name = String(tool ?? "").toLowerCase()
  if (/^(?:mcp__(?:clanker|clankermcp|acode)__)?creative_generate$/.test(name)) {
    if (!input?.kind || !Object.hasOwn(sourceOrder,input.kind) ||
        !allowedSources(state,input.kind).includes(input.source) || (!web && input.source!=="local"))
      return "Generation source not allowed for this request."
    return
  }
  const nativeImage = /^(?:mcp__)?(?:image_gen__imagegen|image_gen|imagegen)$/.test(name)
  if (nativeImage && web && allowedSources(state,"image").includes("gpt")) {
    const saved = activeSource(state,"image","gpt")
    if (!saved.model && !saved.settings && (!saved.route || saved.route==="auto")) return
  }
  if (nativeImage || /(?:^|__|[. ])(?:generate[_-]?(?:image|video)|(?:image|video)[_-]?(?:gen|generation|generate)|text_to_(?:image|video))$/.test(name))
    return "Use creative_generate with an enabled source in Creative mode."
}
