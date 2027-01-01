import test from "node:test"
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import {
  geminiAuthHeaders,
  geminiDefaults,
  geminiMaxOutputTokens,
  geminiMediaResolution,
  geminiModelName,
  geminiSafetySettings,
  geminiTemperature,
  geminiThinkingConfig,
  geminiVariantLevels,
  isGemini25,
  isGemini3,
  isGeminiModel,
  isGoogleOpenAICompat,
  openAIPath,
  resolveGeminiSettings,
  sanitizeGeminiSchema,
} from "../src/context/geminidefaults.js"
import { providerEndpoint, validProviderId } from "../src/context/customprovider.js"
import { providerOrder, selectableModels } from "../src/context/modelpicker.js"
import { ClankerMcp, formatMcpResult, mcpToolName } from "../src/context/clankermcp.js"

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/context/proxy.js", import.meta.url))],
  bundle: true, platform: "node", format: "esm", write: false,
  plugins: [{
    name: "offline-gemini",
    setup(builder) {
      builder.onLoad({ filter: /[\\/]context[\\/](log|variants)\.js$/ }, (args) => {
        if (args.path.endsWith("log.js")) return { contents: "export function log() {}" }
        return {
          contents: `
            import { geminiThinkingConfig } from "./geminidefaults.js"
            export function applyVariant(protocol, request, model, geminiSettings) {
              const variant = model?.includes("#") ? model.split("#")[1] : undefined
              const chosen = variant && variant !== "default" ? variant : undefined
              if (protocol === "gemini") {
                const thinking = geminiThinkingConfig(model, chosen, geminiSettings)
                if (thinking) request.generationConfig = { ...request.generationConfig, thinkingConfig: thinking }
              } else if (protocol === "chat" && chosen) {
                request.reasoning_effort = chosen
              }
            }
          `,
        }
      })
    },
  }],
})
const { streamProvider, proxyURL } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64"))
const sse = (...events) => events.map(event => "data: " + JSON.stringify(event) + "\r\n\r\n").join("")

test("Gemini model detection, effort levels and thinkingConfig adapt to Gemini 2.5 and 3", () => {
  assert.equal(isGeminiModel("google/gemini-2.5-pro"), true)
  assert.equal(isGeminiModel("acode/google/gemini-3-flash-preview#medium"), true)
  assert.equal(isGeminiModel("opencode/google/gemini-2.5-flash"), true)
  assert.equal(isGeminiModel("openai/gpt-5"), false)
  assert.equal(geminiModelName("clanker/google/models/gemini-3.1-pro-preview#high"), "gemini-3.1-pro-preview")
  assert.equal(isGemini3("google/gemini-3-flash-preview"), true)
  assert.equal(isGemini3("google/gemini-2.5-pro"), false)
  assert.equal(isGemini25("google/gemini-2.5-pro"), true)

  assert.deepEqual(geminiVariantLevels("google/gemini-3-flash-preview"), ["minimal", "low", "medium", "high"])
  assert.deepEqual(geminiVariantLevels("google/gemini-3-pro-preview"), ["low", "medium", "high"])
  assert.deepEqual(geminiVariantLevels("google/gemini-2.5-flash"), ["none", "low", "medium", "high"])
  assert.deepEqual(geminiVariantLevels("google/gemini-2.5-pro"), ["low", "medium", "high", "max"])
  assert.deepEqual(geminiVariantLevels("google/gemini-1.5-pro"), [])

  assert.deepEqual(geminiThinkingConfig("google/gemini-3-flash-preview", "minimal"), {
    thinkingLevel: "MINIMAL", includeThoughts: true,
  })
  assert.deepEqual(geminiThinkingConfig("google/gemini-3-pro-preview", "high", { thinking_summary: "off" }), {
    thinkingLevel: "HIGH", includeThoughts: false,
  })
  assert.deepEqual(geminiThinkingConfig("google/gemini-2.5-flash", "none"), { thinkingBudget: 0 })
  assert.deepEqual(geminiThinkingConfig("google/gemini-2.5-pro", "high"), {
    thinkingBudget: 16384, includeThoughts: true,
  })
  assert.equal(geminiThinkingConfig("google/gemini-2.5-pro", undefined), undefined)
  assert.deepEqual(geminiThinkingConfig("google/gemini-2.5-pro", undefined, { thinking_summary: "off" }), {
    includeThoughts: false,
  })
})

test("Gemini defaults validate saved options and raise output limit for Gemini models", () => {
  assert.deepEqual(geminiDefaults.map(item => item.key), [
    "thinking_summary", "google_search", "media_resolution", "max_output_tokens", "temperature", "safety_threshold",
  ])
  assert.deepEqual(resolveGeminiSettings({
    thinking_summary: "off",
    google_search: "on",
    media_resolution: "low",
    max_output_tokens: "65536",
    temperature: "1.0",
    safety_threshold: "block_only_high",
    unknown: "ignored",
  }), {
    thinking_summary: "off",
    google_search: "on",
    media_resolution: "low",
    max_output_tokens: "65536",
    temperature: "1.0",
    safety_threshold: "block_only_high",
  })
  assert.deepEqual(resolveGeminiSettings({ media_resolution: "invalid", temperature: 99, safety_threshold: "all" }), {})
  assert.equal(geminiMaxOutputTokens("google/gemini-2.5-pro", 8192), 32768)
  assert.equal(geminiMaxOutputTokens("google/gemini-2.5-pro", 8192, { max_output_tokens: "65536" }), 65536)
  assert.equal(geminiMaxOutputTokens("openai/gpt-5", 8192, { max_output_tokens: "65536" }), 8192)
  assert.equal(geminiMediaResolution({ media_resolution: "ultra_high" }), "MEDIA_RESOLUTION_ULTRA_HIGH")
  assert.equal(geminiTemperature({ temperature: "0.2" }), 0.2)
  assert.equal(geminiSafetySettings({ safety_threshold: "block_none" }).length, 4)
  assert.deepEqual(geminiAuthHeaders("AIzaTestKey"), { "x-goog-api-key": "AIzaTestKey" })
  assert.deepEqual(geminiAuthHeaders("ya29.oauth-token"), { authorization: "Bearer ya29.oauth-token" })
})

test("sanitizeGeminiSchema strips unsupported JSON Schema keywords and unwraps nullable unions", () => {
  const input = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    additionalProperties: false,
    $defs: {
      Tag: { type: "string", title: "Tag" },
    },
    properties: {
      path: { type: "string", default: "README.md", description: "File path" },
      mode: { const: "read" },
      tag: { $ref: "#/$defs/Tag" },
      limit: { anyOf: [{ type: "integer" }, { type: "null" }], description: "Max lines" },
      flags: { type: ["boolean", "null"] },
    },
    required: ["path", "ghost"],
  }
  assert.deepEqual(sanitizeGeminiSchema(input), {
    type: "object",
    properties: {
      path: { type: "string", description: "File path" },
      mode: { enum: ["read"], type: "string" },
      tag: { type: "string" },
      limit: { type: "integer", description: "Max lines", nullable: true },
      flags: { type: "boolean", nullable: true },
    },
    required: ["path"],
  })
})

test("native Gemini stream parses thoughts, signatures, cache usage and replays tool calls accurately", async t => {
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(sse(
    {
      candidates: [{ content: { role: "model", parts: [{ thought: true, text: "plan step", thoughtSignature: "sig-thought" }] } }],
      usageMetadata: { promptTokenCount: 120, cachedContentTokenCount: 80 },
    },
    {
      candidates: [{
        content: {
          role: "model",
          parts: [
            { text: "Checking file" },
            { functionCall: { id: "call-1", name: "Read", args: { file_path: "README.md" } }, thoughtSignature: "sig-call-1" },
          ],
        },
        finishReason: "STOP",
      }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 15, thoughtsTokenCount: 25, cachedContentTokenCount: 80 },
    },
  )))
  const thoughts = []
  const texts = []
  const upstream = {
    protocol: "gemini",
    apiKey: "AIzaSecret",
    baseURL: "https://generativelanguage.googleapis.com",
    model: "google/gemini-3-pro-preview#high",
    gemini: {
      google_search: "on",
      media_resolution: "medium",
      max_output_tokens: "65536",
      temperature: "1.0",
      safety_threshold: "block_only_high",
    },
  }
  const body = {
    model: "gemini-3-pro-preview",
    system: "Be concise.",
    max_tokens: 8192,
    messages: [{
      role: "user",
      content: [
        { type: "text", text: "Inspect this PDF" },
        { type: "document", source: { type: "base64", media_type: "application/pdf", data: "JVBERi0=" } },
        { type: "audio", source: { type: "base64", media_type: "audio/wav", data: "UklGRg==" } },
      ],
    }],
    tools: [{
      name: "Read",
      description: "Read file",
      input_schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        additionalProperties: false,
        properties: { file_path: { type: "string" } },
        required: ["file_path"],
      },
    }],
  }
  const first = await streamProvider(upstream, body, {
    onThought: s => thoughts.push(s),
    onText: s => texts.push(s),
  })
  assert.deepEqual(thoughts, ["plan step"])
  assert.deepEqual(texts, ["Checking file"])
  assert.equal(first.stop_reason, "tool_use")
  assert.deepEqual(first.usage, { input_tokens: 120, output_tokens: 40, cache_read_input_tokens: 80 })
  assert.deepEqual(first.content[0], { type: "thinking", thinking: "plan step", signature: "sig-thought" })
  assert.deepEqual(first.content[2], {
    type: "tool_use", id: "call-1", name: "Read", input: { file_path: "README.md" }, thoughtSignature: "sig-call-1",
  })

  const [url1, opts1] = mock.mock.calls[0].arguments
  assert.equal(url1, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-preview:streamGenerateContent?alt=sse")
  assert.equal(url1.includes("AIzaSecret"), false)
  assert.equal(opts1.headers["x-goog-api-key"], "AIzaSecret")
  const req1 = JSON.parse(opts1.body)
  assert.deepEqual(req1.systemInstruction, { parts: [{ text: "Be concise." }] })
  assert.equal(req1.generationConfig.maxOutputTokens, 65536)
  assert.equal(req1.generationConfig.mediaResolution, "MEDIA_RESOLUTION_MEDIUM")
  assert.equal(req1.generationConfig.temperature, 1)
  assert.deepEqual(req1.generationConfig.thinkingConfig, { thinkingLevel: "HIGH", includeThoughts: true })
  assert.equal(req1.tools.length, 2)
  assert.deepEqual(req1.tools[0].functionDeclarations[0].parameters, {
    type: "object", properties: { file_path: { type: "string" } }, required: ["file_path"],
  })
  assert.deepEqual(req1.tools[1], { googleSearch: {} })
  assert.equal(req1.safetySettings.length, 4)
  assert.deepEqual(req1.contents[0].parts[1], { inlineData: { mimeType: "application/pdf", data: "JVBERi0=" } })
  assert.deepEqual(req1.contents[0].parts[2], { inlineData: { mimeType: "audio/wav", data: "UklGRg==" } })

  // Replay assistant turn with thought signatures and matching functionResponse.name
  mock.mock.mockImplementation(async () => Response.json({
    candidates: [{ content: { role: "model", parts: [{ text: "Done" }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 5 },
  }))
  const second = await streamProvider(upstream, {
    ...body,
    messages: [
      ...body.messages,
      { role: "assistant", content: first.content },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call-1", content: "hello" }] },
    ],
  })
  assert.equal(second.stop_reason, "end_turn")
  const req2 = JSON.parse(mock.mock.calls[1].arguments[1].body)
  assert.deepEqual(req2.contents[1].parts[2], {
    functionCall: { name: "Read", args: { file_path: "README.md" }, id: "call-1" },
    thoughtSignature: "sig-call-1",
  })
  assert.deepEqual(req2.contents[2].parts[0], {
    functionResponse: { name: "Read", response: { result: "hello" }, id: "call-1" },
  })
})

test("OpenAI-compatible Gemini endpoint uses /v1beta/openai paths and preserves thought_signature and cache usage", async t => {
  assert.equal(isGoogleOpenAICompat("https://generativelanguage.googleapis.com/v1beta/openai"), true)
  assert.equal(openAIPath("https://generativelanguage.googleapis.com/v1beta/openai", "/chat/completions"), "/chat/completions")
  assert.equal(openAIPath("https://api.openai.com", "/chat/completions"), "/v1/chat/completions")

  const mock = t.mock.method(globalThis, "fetch", async () => new Response(sse(
    {
      choices: [{
        delta: {
          tool_calls: [{
            index: 0,
            id: "call-g1",
            function: { name: "Read", arguments: '{"file_path":"a.js"}' },
            extra_content: { google: { thought_signature: "compat-sig" } },
          }],
        },
      }],
    },
    { choices: [{ finish_reason: "tool_calls" }] },
    { choices: [], usage: { prompt_tokens: 50, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 30 } } },
  ) + "data: [DONE]\n\n"))

  const upstream = {
    protocol: "chat",
    apiKey: "AIzaCompat",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "custom-google/gemini-2.5-pro#medium",
    gemini: { thinking_summary: "on", temperature: "1.0" },
  }
  const baseBody = {
    model: "gemini-2.5-pro",
    max_tokens: 8192,
    messages: [{ role: "user", content: "hi" }],
    tools: [{ name: "Read", description: "read", input_schema: { type: "object" } }],
  }
  const first = await streamProvider(upstream, baseBody)
  assert.equal(first.content[0].thoughtSignature, "compat-sig")
  assert.deepEqual(first.usage, { input_tokens: 50, output_tokens: 10, cache_read_input_tokens: 30 })

  const [url1, opts1] = mock.mock.calls[0].arguments
  assert.equal(url1, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions")
  const req1 = JSON.parse(opts1.body)
  assert.equal(req1.max_tokens, 32768)
  assert.equal(req1.reasoning_effort, "medium")
  assert.equal(req1.temperature, 1)
  assert.deepEqual(req1.extra_body, { google: { thinking_config: { include_thoughts: true } } })

  mock.mock.mockImplementation(async () => Response.json({
    choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
  }))
  await streamProvider(upstream, {
    ...baseBody,
    messages: [
      ...baseBody.messages,
      { role: "assistant", content: first.content },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call-g1", content: "done" }] },
    ],
  })
  const req2 = JSON.parse(mock.mock.calls[1].arguments[1].body)
  assert.deepEqual(req2.messages[1].tool_calls[0].extra_content, { google: { thought_signature: "compat-sig" } })
})

test("customprovider detects Gemini native and Google OpenAI-compat URLs and reserves google/gemini IDs", () => {
  assert.deepEqual(providerEndpoint("https://generativelanguage.googleapis.com"), {
    name: "generativelanguage.googleapis.com",
    baseURL: "https://generativelanguage.googleapis.com",
    protocol: "gemini",
    allowKey: true,
  })
  assert.deepEqual(providerEndpoint("https://generativelanguage.googleapis.com/v1beta/models"), {
    name: "generativelanguage.googleapis.com",
    baseURL: "https://generativelanguage.googleapis.com",
    protocol: "gemini",
    allowKey: true,
  })
  assert.deepEqual(providerEndpoint("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"), {
    name: "generativelanguage.googleapis.com",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    protocol: "chat",
    allowKey: true,
  })
  assert.equal(validProviderId("google", []), false)
  assert.equal(validProviderId("gemini", []), false)
})

test("modelpicker filters non-chat Google models and ranks Google alongside core providers", () => {
  const raw = [
    "gemini-2.5-pro",
    "gemini-2.5-pro-001",
    "gemini-2.5-flash",
    "gemini-3-pro-preview",
    "gemini-2.5-flash-image-preview",
    "gemini-2.5-flash-native-audio-dialog",
    "text-embedding-004",
    "imagen-3.0-generate-002",
    "veo-2.0-generate-001",
    "gemma-3-27b-it",
  ]
  assert.deepEqual(selectableModels(raw, "google", {}), [
    "gemini-2.5-pro",
    "gemini-2.5-flash",
    "gemini-3-pro-preview",
    "gemma-3-27b-it",
  ])
  assert.ok(providerOrder({ id: "google" }, { id: "custom-server" }) < 0)
  assert.ok(providerOrder({ id: "google" }, { id: "ollama" }) < 0)
})

test("ClankerMcp formats MCP tool names within Gemini 64-char identifier limits and extracts content", () => {
  assert.equal(mcpToolName("youtube", "search_videos"), "mcp__youtube__search_videos")
  assert.equal(mcpToolName("google-drive", "files.list/v3"), "mcp__google-drive__files_list_v3")
  const longName = mcpToolName("google-workspace-enterprise-server", "very_long_spreadsheet_formula_evaluation_tool_name")
  assert.ok(longName.length <= 64)
  assert.match(longName, /^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/)
  assert.equal(formatMcpResult({
    content: [
      { type: "text", text: "Video A" },
      { type: "resource_link", name: "Transcript", uri: "https://youtube.com/watch?v=abc" },
      { type: "image", mimeType: "image/png" },
    ],
  }), "Video A\n[Transcript] https://youtube.com/watch?v=abc\n[image: image/png]")
  assert.equal(formatMcpResult({ structuredContent: { count: 2 } }), '{\n  "count": 2\n}')
})

test("reused tool call IDs keep separate Gemini continuations, and Web off suppresses search",async t=>{
  const fetchLocal=globalThis.fetch
  const outbound=[]
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    assert.match(String(url),/^https:\/\/gemini\.invalid\//)
    const request=JSON.parse(options.body)
    outbound.push(request)
    const part=request.contents.length===1
      ? {functionCall:{id:"same-id",name:"Read",args:{}},thoughtSignature:"proof-"+request.contents[0].parts[0].text}
      : {text:"Done"}
    return Response.json({candidates:[{content:{role:"model",parts:[part]},finishReason:"STOP"}]})
  })
  const model="gemini-3.1-pro"
  const connect=sessionId=>proxyURL({model:"google/"+model,baseURL:"https://gemini.invalid",apiKey:"fake",
    protocol:"gemini",gemini:{google_search:"on"},webAccess:false,sessionId})
  const [a,b]=await Promise.all([connect("alpha"),connect("beta")])
  assert.notEqual(a,b)
  async function send(route,messages) {
    const response=await fetchLocal(route+"/v1/messages",{method:"POST",
      body:JSON.stringify({model,messages,max_tokens:32}),headers:{"content-type":"application/json"}})
    assert.equal(response.status,200)
    return (await response.json()).content
  }
  const first=async (route,text)=>{
    const start={role:"user",content:text}
    const content=await send(route,[start])
    assert.equal(content[0].id,"same-id")
    return [start,{role:"assistant",content},{role:"user",content:[{type:"tool_result",tool_use_id:"same-id",content:"ok"}]}]
  }
  const left=await first(a,"A")
  const right=await first(b,"B")
  await send(a,left)
  await send(b,right)
  assert.ok(outbound.every(request=>!request.tools?.some(tool=>tool.googleSearch)))
  assert.deepEqual(outbound.slice(2).map(request=>request.contents[1].parts[0].thoughtSignature),["proof-A","proof-B"])
})

test("the built-in MCP client isolates server credentials and disconnects its tools",async t=>{
  const client=new ClankerMcp()
  t.after(()=>client.close())
  const name="CLANKER_TEST_PRIVATE_PARENT_VALUE"
  const before=process.env[name]
  t.after(()=>{if(before===undefined)delete process.env[name];else process.env[name]=before})
  process.env[name]="private"
  const stub=`
    const input=process.getBuiltinModule("node:readline").createInterface({input:process.stdin})
    input.on("line",line=>{
      const {id,method,params}=JSON.parse(line)
      if(id===undefined)return
      const result=method==="initialize" ? {protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:"offline",version:"1"}} :
        method==="tools/list" ? {tools:[{name:"sample",inputSchema:{type:"object"},annotations:{readOnlyHint:true}}]} :
        {content:[{type:"text",text:process.env.MCP_ONLY+"-"+String(!!process.env.CLANKER_TEST_PRIVATE_PARENT_VALUE)}]}
      console.log(JSON.stringify({jsonrpc:"2.0",id,result}))
    })`
  const status=await client.connect([{name:"gdrive",command:process.execPath,args:["-e",stub],env:[{name:"MCP_ONLY",value:"allowed"}]}])
  assert.equal(status[0].status,"connected")
  const [tool]=client.tools()
  assert.equal(tool.name,"mcp__gdrive__sample")
  assert.equal(await tool.run({}),"allowed-false")
  await client.close()
  assert.deepEqual(client.tools(),[])
  assert.deepEqual(client.statuses(),[])
})
