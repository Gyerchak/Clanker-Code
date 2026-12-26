import test from "node:test"
import assert from "node:assert/strict"
import { chmodSync, mkdtempSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { accepts, actionFor, command, complete, createSession, history, readPrivate, savePrivate, secret, validate } from "../tools/bots/core.mjs"
import { mailbox } from "../tools/bots/companion.mjs"
import { readWorkflows } from "../tools/catalog.mjs"

const id = "12345678901234567"
const other = "12345678901234568"
const base = { guilds: [id, other], channels: [id, other], users: [id] }
const event = { guild: id, channel: id, user: id, text: "hello" }
const signal = new AbortController().signal
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "bot-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test("default settings are inert and Discord requires explicit allowlists", () => {
  const s = validate({})
  assert.equal(s.memory, "off")
  assert.equal(s.listen || s.speak || s.sync || s.toApp || s.toDiscord, false)
  assert.deepEqual(s.allowed, ["wait"])
  assert.throws(() => validate({}, "discord"))
  assert.throws(() => validate({ ...base, listen: true, voiceChannel: id }, "discord"))
  assert.throws(() => validate({ ...base, sync: true }, "discord"))
  assert.throws(() => validate({ token: "no" }))
  assert.throws(() => validate({ chat: { model: "https://example.invalid" } }))
  const config = validate(base, "discord")
  assert.equal(accepts(config, event), true)
  for (const patch of [{ bot: true }, { guild: "1" }, { channel: undefined }, { user: other }])
    assert.equal(accepts(config, { ...event, ...patch }), false)
  assert.equal(command(config, "<@!123> Hi", "123"), "Hi")
  assert.equal(command(config, "Hi", "123"), "")
  assert.equal(command({ ...config, trigger: "prefix" }, "!botany hello", "123"), "")
  assert.equal(command({ ...config, trigger: "prefix" }, "!bot hello", "123"), "hello")
})

test("private files reject broad permissions and histories follow user, server and role", t => {
  const dir = temp(t)
  savePrivate(dir, "dummy", 12345)
  assert.equal(secret("dummy", dir), "12345")
  if (process.platform !== "win32") {
    assert.equal(statSync(join(dir, "dummy")).mode & 0o777, 0o600)
    chmodSync(join(dir, "dummy"), 0o644)
    assert.throws(() => secret("dummy", dir))
  }
  for (const memory of ["off", "server", "shared"]) {
    const s = { memory }
    history(dir, s, event).append("hello", "world")
    assert.equal(history(dir, s, event).messages.length, memory === "off" ? 0 : 2)
    assert.equal(history(dir, s, { ...event, guild: other }).messages.length, memory === "shared" ? 2 : 0)
    assert.equal(history(dir, s, { ...event, user: other }).messages.length, 0)
    assert.equal(history(dir, s, { ...event, voice: true }).messages.length, 0)
    history(dir, s, event).forget()
    assert.equal(history(dir, s, event).messages.length, 0)
  }
})

test("model uses the selected persona, reference and reasoning with no tools or redirects", async () => {
  const p = validate({ chat: { persona: "chat-role", dataset: "my-data", reasoning: "low" } }).chat
  const reply = await complete(p, "Answer", "hello", [], signal, async (url, opts) => {
    assert.equal(url, "http://127.0.0.1:11434/api/chat")
    assert.equal(opts.redirect, "error")
    const body = JSON.parse(opts.body)
    assert.equal(body.think, "low")
    assert.equal(body.tools, undefined)
    assert.match(body.messages[0].content, /chat-role.*my-data/s)
    return Response.json({ message: { content: "ok" } })
  })
  assert.equal(reply, "ok")
})

test("both sync directions require the shared switch and individual switches", async t => {
  const dir = temp(t)
  for (const sync of [false, true]) for (const toApp of [false, true]) for (const toDiscord of [false, true]) {
    const s = validate({ ...base, sync, syncChannel: id, toApp, toDiscord, allowed: ["jump"], appInstructions: "do-game", discordInstructions: "do-report" }, "discord")
    const calls = [], reports = [], actions = []
    const session = createSession(s, dir, async (role, instructions, input, history) => {
      calls.push({ role, instructions, input, history })
      return role === s.app ? '{"action":"jump"}' : "report"
    })
    const detach = session.attach(text => reports.push(text))
    const app = { observe: () => "ground", act: action => actions.push(action) }
    const request = { ...event, text: "/app jump" }
    await session.reply(request, true, signal)
    await session.reply({ ...request, channel: other, text: "/app wrong" }, true, signal)
    await session.tick(app, signal)
    assert.deepEqual(actions, ["jump"])
    assert.equal(calls[0].input.includes("jump"), sync && toApp)
    assert.equal(calls[0].instructions.includes("do-game"), sync && toApp)
    assert.deepEqual(reports, sync && toDiscord ? ["report"] : [])
    if (reports.length) {
      assert.equal(calls[1].role, s.relay)
      assert.match(calls[1].instructions, /do-report/)
      assert.equal(calls[1].input.includes("request"), false)
    }
    detach()
    await session.tick(app, signal)
    assert.equal(calls.at(-1).input.includes("jump"), false)
  }
})

test("app actions fail closed and the local mailbox requires a fresh observation", t => {
  for (const raw of ["jump", '{"action":"shell"}', '{"action":"jump","command":"foo"}', '{"action":"left"}', "null"])
    assert.equal(actionFor(raw, ["jump"]), "wait")
  const dir = temp(t)
  const app = mailbox(dir, signal)
  savePrivate(dir, "observation.json", { id: 7, description: "tree" })
  assert.equal(app.observe(), "tree")
  app.act("jump")
  const output = readPrivate(dir, "action.json")
  assert.equal(output.action, "jump")
  assert.equal(output.id, 7)
  assert.ok(output.expires > Date.now())
  assert.throws(() => app.observe())
})

test("stopping one side before the model replies prevents actions and memory writes", async t => {
  const dir = temp(t)
  const s = validate({ ...base, memory: "server", allowed: ["jump"] })
  for (const mode of ["discord", "app"]) {
    const controller = new AbortController()
    const session = createSession(s, dir, async () => {
      controller.abort()
      return '{"action":"jump"}'
    })
    const task = mode === "discord" ? session.reply(event, true, controller.signal)
      : session.tick({ observe: () => "test", act: () => assert.fail() }, controller.signal)
    await assert.rejects(task, { name: "AbortError" })
    assert.deepEqual(history(dir, s, event).messages, [])
  }
})

test("the two Discord workflows can be discovered without optional adapters", () => {
  const recipes = readWorkflows([join(import.meta.dirname, "../tools/workflows")], ["discord", "discord-bot"])
  assert.equal(recipes.length, 2)
})

test("disconnect cancels an in-flight Discord request even while the app stays on", async t => {
  const s = validate({ ...base, sync: true, syncChannel: id, toApp: true, allowed: ["jump"] }, "discord")
  const session = createSession(s, temp(t), async () => {
    session.clearRequest()
    return '{"action":"jump"}'
  })
  await session.reply({ ...event, text: "/app jump" }, true, signal)
  const result = await session.tick({ observe: () => "ground", act: () => assert.fail() }, signal)
  assert.equal(result, "wait")
})

test("live profile edits apply on the next turn and failed saves never change the session", async t => {
  const s = validate(base, "discord")
  const calls = []
  const session = createSession(s, temp(t), async p => {
    calls.push(p)
    return p.persona
  })
  const before = session.reply(event, true, signal)
  const next = { ...s, chat: { ...s.chat, persona: "Tutor", reasoning: "high" } }
  session.reconfigure(next, () => {})
  assert.equal(await before, s.chat.persona)
  assert.equal(await session.reply(event, true, signal), "Tutor")
  assert.equal(calls.at(-1).reasoning, "high")
  const candidate = { ...next, chat: { ...next.chat, model: "openai/example" } }
  assert.match(session.reconfigure(candidate, assert.fail), /openai\/example/)
  assert.throws(() => session.reconfigure(candidate, () => { throw Error("disk") }, true), /disk/)
  await session.reply(event, true, signal)
  assert.equal(calls.at(-1).model, s.chat.model)
  session.reconfigure(candidate, () => {}, true)
  await session.reply(event, true, signal)
  assert.equal(calls.at(-1).model, "openai/example")
  assert.equal(await session.reply({ ...event, voice: true }, true, signal), s.voice.persona)
})

test("live changes cannot modify the connection, allowlists or movement even with confirmation", t => {
  const s = validate(base, "discord")
  const session = createSession(s, temp(t))
  for (const patch of [{ users: [other] }, { guilds: [] }, { channels: [] }, { speak: true },
    { listen: true }, { bridge: "local" }, { allowed: ["jump"] }, { trigger: "all" }, { port: 4321 }])
    assert.throws(() => session.reconfigure({ ...s, ...patch }, assert.fail, true), /Stop both bots/)
  assert.throws(() => session.reconfigure({ ...s, sync: true }, assert.fail, true), /allowed channel/)
})

test("only the chosen named persona dataset reaches inference", async () => {
  const datasets = [{ name: "Winter", text: "snow" }, { name: "Summer", text: "sunlight" }]
  const chat = { datasets, activeDataset: "Summer", dataset: "legacy" }
  assert.throws(() => validate({ chat: { ...chat, activeDataset: "missing" } }))
  assert.throws(() => validate({ chat: { datasets: [datasets[0], datasets[0]] } }))
  await complete(validate({ chat }).chat, "Answer", "test", [], signal, async (_, options) => {
    assert.match(options.body, /sunlight/)
    assert.doesNotMatch(options.body, /snow|legacy/)
    return Response.json({ message: { content: "ok" } })
  })
})

test("live memory changes isolate roles and suppress a stale turn when retention is revoked", async t => {
  const dir = temp(t)
  const s = validate({ ...base, voice: { memory: "off" } })
  const shared = { ...s, memory: "shared" }
  const session = createSession(s, dir, async () => "reply")
  assert.match(session.reconfigure(shared, assert.fail), /Chat.*across servers/)
  session.reconfigure(shared, () => {}, true)
  const turn = session.reply(event, true, signal)
  session.reconfigure(s, () => {})
  assert.equal(await turn, undefined)
  assert.deepEqual(history(dir, shared, event).messages, [])
  session.reconfigure(shared, () => {}, true)
  await session.reply(event, true, signal)
  await session.reply({ ...event, voice: true }, true, signal)
  assert.equal(history(dir, shared, { ...event, guild: other }).messages.length, 2)
  assert.equal(history(dir, { ...s, memory: "shared", voice: {} }, { ...event, voice: true }).messages.length, 0)
})

test("live sync requires confirmation, respects the current destination and drops pending requests", async t => {
  const s = validate({ ...base, syncChannel: id, toApp: true, toDiscord: true }, "discord")
  const linked = { ...s, sync: true, interval: 30, goal: "Explore", appInstructions: "Observe", discordInstructions: "Brief" }
  const calls = [], reports = []
  const session = createSession(s, temp(t), async (_, instructions, input) => {
    calls.push({ instructions, input })
    return "report"
  })
  const app = { observe: () => "ground" }
  session.attach((text, channel) => reports.push([text, channel]))
  const review = session.reconfigure(linked, assert.fail)
  assert.match(review, /Publish app updates/)
  assert.match(review, /participant requests/)
  const request = { ...event, text: "/app jump" }
  assert.match(await session.reply(request, true, signal), /unavailable/)
  session.reconfigure(linked, () => {}, true)
  assert.equal(session.interval, 30)
  await session.reply(request, true, signal)
  session.reconfigure(s, () => {})
  session.reconfigure(linked, () => {}, true)
  assert.match(session.reconfigure({ ...linked, syncChannel: other }, assert.fail), new RegExp(other))
  await session.tick(app, signal)
  assert.doesNotMatch(calls[0].input, /jump/)
  assert.match(calls[0].instructions, /Explore/)
  assert.match(calls[1].instructions, /Brief/)
  assert.deepEqual(reports, [["report", id]])
  await session.reply(request, true, signal)
  await session.tick(app, signal)
  assert.match(calls[2].instructions, /Observe/)
})

test("disabling a direction during inference prevents delivery even after immediate re-enable", async t => {
  const s = validate({ ...base, sync: true, syncChannel: id, toDiscord: true, toApp: true, allowed: ["jump"] })
  for (const direction of ["toDiscord", "toApp"]) {
    const session = createSession(s, temp(t), async (_, instructions) => {
      if (instructions.includes("public app update") === (direction === "toDiscord")) {
        session.reconfigure({ ...s, [direction]: false }, () => {})
        session.reconfigure(s, () => {}, true)
      }
      return direction === "toApp" ? '{"action":"jump"}' : "report"
    })
    session.attach(assert.fail)
    if (direction === "toApp") await session.reply({ ...event, text: "/app jump" }, true, signal)
    assert.equal(await session.tick({ observe: () => "tree", act: assert.fail }, signal), "wait")
  }
})

test("bot setup protects an existing credential until explicit rotation",async t=>{
  const {storeToken}=await import("../tools/bots/setup.mjs")
  const dir=temp(t)
  storeToken(dir,"discord","test-value")
  assert.equal(secret("discord.token",dir),"test-value")
  assert.throws(()=>storeToken(dir,"discord","incorrect-replacement"),{code:"EEXIST"})
  assert.throws(()=>storeToken(dir,"../../unsafe","anything"))
  assert.throws(()=>storeToken(dir,"openai","not a token"))
  storeToken(dir,"discord","new-value",true)
  assert.equal(secret("discord.token",dir),"new-value")
})
test("local picker honors model-specific reasoning and persona templates retain edited references",async()=>{
  const {localChoices,personalities,usePersonality}=await import("../tools/bots/core.mjs")
  const respond=values=>async(url,options)=>{
    assert.equal(url,"http://127.0.0.1:11434/api/show")
    assert.equal(options.redirect,"error")
    assert.equal(JSON.parse(options.body).model,"demo")
    return Response.json({thinking:{values}})
  }
  assert.deepEqual(await localChoices("ollama/demo",respond([true,false])),["default","on","off"])
  assert.deepEqual(await localChoices("ollama/demo",respond(["low","high"])),["default","low","high"])
  const base=validate({chat:{datasets:[{name:"Scout",text:"My notes"}]}}).chat
  const scout=personalities.find(p=>p.name==="Scout")
  const updated=usePersonality(base,scout)
  assert.equal(updated.activeDataset,"Scout 2")
  assert.equal(updated.datasets[0].text,"My notes")
  assert.deepEqual(updated,usePersonality(updated,scout))
})
test("only the chosen channel receives public report context, cleared when sync stops",async t=>{
  const s=validate({...base,identity:"Scouting team",sync:true,syncChannel:id,toDiscord:true},"discord")
  const calls=[]
  const session=createSession(s,temp(t),async(role,instructions,input)=>{
    calls.push({instructions,input})
    return role===s.relay?"Published report":"ok"
  })
  session.attach(()=>{})
  await session.tick({observe:()=>"raw observations"},signal)
  await session.reply({...event,channel:other},true,signal)
  assert.doesNotMatch(JSON.stringify(calls.at(-1)),/Scouting team|Published report|raw observations/)
  await session.reply(event,true,signal)
  assert.match(calls.at(-1).input,/Published report/)
  assert.match(calls.at(-1).instructions,/Scouting team/)
  assert.doesNotMatch(calls.at(-1).input,/raw observations/)
  session.clearRequest()
  await session.reply(event,true,signal)
  assert.doesNotMatch(calls.at(-1).input,/Published report/)
})
test("practice needs no external app, with private role timing and bridge-specific actions",async t=>{
  const {allowedActions}=await import("../tools/bots/core.mjs")
  const {practice}=await import("../tools/bots/companion.mjs")
  const s=validate({appActions:["nextPage"],allowed:["right"]})
  const calls=[]
  assert.equal(s.bridge,"practice")
  assert.equal(allowedActions(s).includes("nextPage"),false)
  const local=validate({...s,bridge:"local"})
  assert.equal(actionFor('{"action":"nextPage"}',allowedActions(local)),"nextPage")
  assert.throws(()=>validate({appActions:["x ; echo"]}))
  const agent=createSession(s,temp(t),async()=> '{"action":"right"}',(...args)=>calls.push(args))
  const app=practice()
  assert.equal(await agent.tick(app,signal),"right")
  assert.equal(app.observe().x,1)
  assert.deepEqual(calls.map(([id,event])=>[id,event.state]),[["app","busy"],["app","ready"]])
  assert.deepEqual(Object.keys(calls[1][1]),["state","ms"])
})

test("Scout hands one request to the practice board and can break the live link", async t => {
  const {personalities, selectedDataset, usePersonality}=await import("../tools/bots/core.mjs")
  const {practice}=await import("../tools/bots/companion.mjs")
  const identity="Scout of Beacon Ridge"
  const s=validate({...base,identity,sync:true,syncChannel:id,toApp:true,allowed:["right","forward"]},"discord")
  const scout=personalities.find(p=>p.name==="Scout")
  for(const role of ["chat","app"])s[role]=usePersonality(s[role],scout)
  const grid=practice(), requests=[]
  let enabled=true, interrupt=false
  const session=createSession(s,temp(t),async(profile,instructions,input,history)=>{
    assert.equal(profile.persona,scout.persona)
    assert.equal(selectedDataset(profile),scout.text)
    assert.equal(instructions.includes(identity),enabled)
    assert.deepEqual(history,[])
    if(profile===s.chat)return "Scout ready."
    const {request,observation}=JSON.parse(input), {x,y}=JSON.parse(observation)
    requests.push(request)
    if(interrupt){
      enabled=false
      interrupt=false
      session.reconfigure({...s,sync:false},()=>{})
    }
    return JSON.stringify({action:x<4?"right":y<2?"forward":"wait"})
  })
  const detach=session.attach(()=>assert.fail("Public reports are disabled"))
  const text=message=>session.reply({...event,text:message},true,signal)
  assert.equal(await text("Hello"),"Scout ready.")
  assert.match(await text("/app walk to the marker"),/Queued/)
  const moves=[]
  for(let i=0;i<7;i++)moves.push(await session.tick(grid,signal))
  assert.deepEqual(moves,["right","right","right","right","forward","forward","wait"])
  assert.deepEqual(requests,["walk to the marker","","","","","",""])
  assert.equal(grid.progress(),"Reached beacon")
  const fresh=practice()
  await text("/app move right")
  interrupt=true
  assert.equal(await session.tick(fresh,signal),"wait")
  assert.equal(fresh.observe().x,0)
  assert.match(await text("/app move right"),/unavailable/)
  assert.equal(await session.tick(fresh,signal),"right")
  detach()
})
