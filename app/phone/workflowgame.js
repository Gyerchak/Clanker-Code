import { arrival, cameraFor, closestRoom, drawDesk, drawWorld, gameLines, limitToWorld, makeHall, makeWorld, worldPalette } from "./workflowworld.js"

const pageSize = 36
const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] }
const array = value => Array.isArray(value) ? value.filter(item => item && typeof item === "object") : []
const label = (value, fallback = "", limit = 180) => typeof value === "string"
  ? value.trim().replace(/[\p{Cc}\p{Cf}]+/gu, " ").slice(0, limit) || fallback : fallback
const timestamp = value => Number.isFinite(value) && value > 0 ? new Date(value).toLocaleString(undefined,
  { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : ""
const status = (item) => label(item.status, item.running ? "Running" : item.failed ? "Failed" : item.saved ? "Saved" : "Recorded", 48)
const worker = item => item.worker || ["subagent", "remote", "agent"].includes(item.kind)
const working = item => !!item.running || /^(running|working|live|active|busy)$/i.test(status(item))
const byDate = (a,b) => (b.time??b.end??b.start??0)-(a.time??a.end??a.start??0) || (b.order??0)-(a.order??0)
const workerName = item => label(item.name, label(item.title, "Worker"))
const movement = key => Object.hasOwn(directions, key) ? directions[key] : undefined

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function control(text, action, className) {
  const node = element("button", text, className)
  node.type = "button"
  node.onclick = action
  return node
}

function visibleText(message) {
  if (typeof message?.text === "string") return message.text
  return array(message?.parts).filter(part => part.type === "text" && typeof part.text === "string")
    .map(part => part.text).join("\n")
}

function currentOnly(tab) {
  if (!tab) return { folder: "Current session", sessions: [] }
  const nodes = array(tab.workflow?.nodes)
  const tasks = [...new Map([...nodes, ...array(tab.tasks)].map(item => [item.key, item])).values()]
  const crew = tasks.filter(worker).sort((a,b) => Number(working(b)) - Number(working(a)) ||
    (b.end ?? b.time ?? b.start ?? 0) - (a.end ?? a.time ?? a.start ?? 0))
  const activeCount = crew.filter(working).length
  const capacity = tab.gameLimit > 0 ? tab.gameLimit : activeCount || 3
  const limit = activeCount ? Math.min(capacity, activeCount) : capacity
  const desks = crew.slice(0, limit)
  const lead = "Orchestrator"
  return {
    folder: "Current session",
    sessions: [{
      id: String(tab.sessionId ?? tab.key ?? "current"), title: label(tab.title, "Current session"),
      status: tab.paused ? "Paused" : tab.status, tasks, crew, lead, limit,
      agents: [lead, ...desks.map(workerName)], states: [tab.status, ...desks.map(status)],
      messages: array(tab.messages).filter(message => message.type === "user" || message.type === "assistant")
        .map(message => ({ role: message.type, text: visibleText(message), time: message.time })),
    }],
  }
}

function normalized(result, factory = false) {
  const rooms = new Map()
  for (const session of array(factory ? result?.projects : result?.sessions)) {
    if (typeof session.id !== "string" || !session.id || rooms.has(session.id)) continue
    rooms.set(session.id, { ...session, title: label(session.title, "Untitled session"), status: status(session) })
  }
  return {
    folder: label(result?.folder, "Current workspace", 200),
    sessions: [...rooms.values()],
    companion: result?.companion,
  }
}

export function createWorkflowGame(container, access, enterFactory) {
  container.className = "wf-game"
  container.innerHTML = '<div class="wg-head"><div><h2>Studio / Factory</h2><p></p></div><div class="wg-head-actions"></div></div>' +
    '<div class="wg-content"><div class="wg-world"><div class="wg-window">' +
    '<canvas width="440" height="244" tabindex="0" aria-label="Session studio map. Use arrows or WASD to move, Enter to inspect a studio."></canvas>' +
    '<div class="wg-location"></div></div><div class="wg-under">' +
    '<div class="wg-companion"><span aria-hidden="true"></span><div><b></b><p aria-live="polite"></p></div></div>' +
    '<div class="wg-pad" aria-label="Move avatar"></div></div></div>' +
    '<aside class="wg-panel" aria-label="Session inspector"><div class="wg-panel-nav"></div>' +
    '<div class="wg-lookup"></div><div class="wg-records"></div></aside></div>'
  const frame = container.querySelector("canvas")
  const ctx = frame.getContext("2d", { alpha: false })
  const folder = container.querySelector(".wg-head p")
  const head = container.querySelector(".wg-head-actions")
  const location = container.querySelector(".wg-location")
  const companionBox = container.querySelector(".wg-companion")
  const friendName = companionBox.querySelector("b"), speech = companionBox.querySelector("p")
  const pad = container.querySelector(".wg-pad"), nav = container.querySelector(".wg-panel-nav")
  const lookup = container.querySelector(".wg-lookup"), records = container.querySelector(".wg-records")
  const picker = element("select", "", "wg-project")
  picker.setAttribute("aria-label", "Factory project")
  folder.after(picker)
  const gallery = element("figure", "", "wg-gallery")
  container.querySelector(".wg-world").append(gallery)
  gallery.hidden = picker.hidden = true
  const search = element("input")
  search.type = "search"
  search.placeholder = "Find a session"
  search.setAttribute("aria-label", "Find a session")
  lookup.append(search)
  const motion = matchMedia("(prefers-reduced-motion: reduce)")
  const held = new Set()
  let active = false, network = false, tab, world = makeWorld([])
  let factory = false, projects = [], preferred, imageRequest, photoKey, captureList, focusedWorker
  let actor = { ...arrival, facing: 1 }, friend = { x: arrival.x - 12, y: arrival.y - 7 }, camera
  let selected, target, details, page = "sessions", shown = pageSize, expanded
  let roomRequest, worldRequest, roomProblem, worldProblem, busy = false, helper, compliment = 0, speakUntil = 0
  let animation, sleeper, polling, previousDraw = 0, liveKey, hoverRoom

  const sameView = () => active && !document.hidden
  const allowed = () => typeof access?.local === "function" && access.local() === true
  const currentRoom = () => world.rooms.find(item => item.id === selected)
  const nearest = () => closestRoom(world, actor.x, actor.y)
  const say = (line, speaking = true) => {
    speech.textContent = label(line, gameLines[0], 300)
    speakUntil = speaking ? performance.now() + 2300 : 0
    companionBox.classList.toggle("wg-speaking", speaking && !motion.matches && helper?.animated !== false)
  }
  function applyCompanion(info) {
    helper = info?.enabled === true ? info : undefined
    companionBox.hidden = !helper
    if (!helper) return
    if (info.animated === false) companionBox.classList.remove("wg-speaking")
    const name = label(info.name, "Mote", 40)
    friendName.textContent = name
    companionBox.querySelector("button")?.setAttribute("aria-label", "Talk to " + name)
    const tint = Object.hasOwn(worldPalette, info.look) ? worldPalette[info.look] : worldPalette.sky
    companionBox.style.setProperty("--wg-tint", tint)
    if (info.line && (info.speaking || !speech.textContent)) say(info.line, info.speaking === true)
  }
  function talk() {
    if (!helper) return
    const index = compliment++ % gameLines.length
    say(gameLines[index])
    if (network && allowed() && typeof access?.speak === "function") {
      void Promise.resolve().then(() => {
        if (active && network && allowed() && helper && !helper.guide) return access.speak(index)
      }).catch(() => {})
    }
    paint(performance.now())
  }
  friendName.textContent = "Mote"
  say(gameLines[0], false)
  companionBox.append(control("Talk", talk, "wg-small"))
  const refresh = control("Refresh", () => {
    if (network && allowed()) void loadWorld()
  }, "wg-small")
  const sessionsButton = control("Sessions", () => {
    setPage("sessions")
    search.focus()
  }, "wg-small")
  head.append(refresh, sessionsButton)
  const inspectButton = control("Open nearby studio", () => { const room = nearest(); if (room) travel(room) }, "wg-interact")
  pad.append(inspectButton)
  for (const [key, title] of [["ArrowUp", "↑"], ["ArrowLeft", "←"], ["ArrowDown", "↓"], ["ArrowRight", "→"]]) {
    const button = control(title, () => nudge(key, 13), "wg-key")
    button.setAttribute("aria-label", "Move " + key.slice(5).toLowerCase())
    button.onpointerdown = event => {
      button.setPointerCapture(event.pointerId)
      target = undefined
      if (!motion.matches) {held.add(key);startMotion()}
    }
    const stop = () => held.delete(key)
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = stop
    pad.append(button)
  }

  function paint(now) {
    if (!sameView() || !ctx || (factory && !world.stations)) return
    camera = cameraFor(world, actor, frame.width, frame.height)
    const room = nearest()
    const highlight = hoverRoom ?? room
    inspectButton.disabled = !room
    if (factory) {
      const text = highlight ? (highlight.seat ? highlight.title : "Lead · " + highlight.title) + " · " + highlight.status : "Select a desk to inspect its worker"
      if (location.textContent !== text) location.textContent = text
    } else if (liveKey !== highlight?.id) {
      liveKey = highlight?.id
      location.textContent = highlight ? highlight.title + " · " + highlight.status : "Studio floor · walk to a door"
    } else if (!location.textContent) {
      location.textContent = "Studio floor · walk to a door"
      inspectButton.disabled = true
    }
    const speaking = now < speakUntil
    if (!speaking) companionBox.classList.remove("wg-speaking")
    drawWorld(ctx, world, camera, actor, friend, {
      tick: motion.matches ? 0 : now, selected, near: highlight?.id, moving: held.size || !!target, speaking,
      showCompanion: !!helper, animatedCompanion: helper?.animated !== false && !motion.matches,
      tint: Object.hasOwn(worldPalette, helper?.look) ? worldPalette[helper.look] : worldPalette.sky,
    })
  }
  function nudge(key, distance) {
    const [dx, dy] = movement(key)
    target = undefined
    actor = { ...actor, ...limitToWorld(world, actor.x + dx * distance, actor.y + dy * distance), facing: dx || actor.facing }
    if (motion.matches) friend = { x: actor.x - actor.facing * 12, y: actor.y - 7 }
    paint(performance.now())
  }
  function run(now) {
    animation = undefined
    if (!sameView() || motion.matches || (!factory && page === "crew")) return
    const cadence = held.size || target || now < speakUntil ? 38 : 110
    if (now - previousDraw >= cadence) {
      const dt = Math.min(60, now - (previousDraw || now - 20)) / 1000
      previousDraw = now
      if (held.size) {
        let dx = 0, dy = 0
        for (const key of held) {
          const vector = movement(key)
          if (vector) { dx += vector[0]; dy += vector[1] }
        }
        const scale = 116 * dt / (Math.hypot(dx, dy) || 1)
        actor = { ...actor, ...limitToWorld(world, actor.x + dx * scale, actor.y + dy * scale), facing: Math.sign(dx) || actor.facing }
      } else if (target) {
        const dx = target.x - actor.x, dy = target.y - actor.y
        const scale = Math.min(1, 232 * dt / (Math.hypot(dx, dy) || 1))
        actor = { ...actor, x: actor.x + dx * scale, y: actor.y + dy * scale, facing: Math.sign(dx) || actor.facing }
        if (scale === 1) target = undefined
      }
      friend.x += (actor.x - actor.facing * 14 - friend.x) * Math.min(1, dt * 7)
      friend.y += (actor.y - 7 - friend.y) * Math.min(1, dt * 7)
      paint(now)
    }
    if (held.size || target || now<speakUntil || Math.abs(actor.x-actor.facing*14-friend.x)>0.3 || Math.abs(actor.y-7-friend.y)>0.3)
      animation = requestAnimationFrame(run)
    else sleeper=setTimeout(()=>{if(sameView()&&!motion.matches)animation=requestAnimationFrame(run)},220)
  }
  function stopMotion() {
    clearTimeout(sleeper)
    if (animation !== undefined) cancelAnimationFrame(animation)
    animation = undefined
    previousDraw = 0
    held.clear()
  }
  function startMotion() {
    clearTimeout(sleeper)
    paint(performance.now())
    if (animation === undefined && sameView() && !motion.matches) animation = requestAnimationFrame(run)
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopMotion(); else startMotion() })
  motion.addEventListener("change", () => { stopMotion(); startMotion() })
  frame.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (movement(key)) {
      event.preventDefault()
      target = undefined
      if (motion.matches) nudge(key, 12)
      else {held.add(key);startMotion()}
    } else if (key === "Enter" || key === " ") {
      event.preventDefault()
      const room = nearest()
      if (room && !event.repeat) travel(room)
    } else if (key === "c" && !event.repeat) {
      talk()
    }
  }
  frame.onkeyup = event => held.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key)
  frame.onblur = () => held.clear()
  function point(event) {
    const box = frame.getBoundingClientRect()
    if (!camera || !box.width || !box.height) return
    return {
      x: camera.x + (event.clientX - box.left) * frame.width / box.width,
      y: camera.y + (event.clientY - box.top) * frame.height / box.height,
    }
  }
  frame.oncontextmenu = event => {
    const at = point(event)
    if (!at) return
    event.preventDefault()
    frame.focus({ preventScroll: true })
    go(at.x, at.y)
  }
  frame.onclick = event => {
    const at = point(event)
    if (!at) return
    const room = closestRoom(world, at.x, at.y, 35)
    frame.focus({ preventScroll: true })
    if (room) travel(room)
    else if (event.pointerType !== "mouse") go(at.x, at.y)
  }
  frame.onpointermove = event => {
    if (event.pointerType !== "mouse") return
    const at = point(event)
    const room = at && closestRoom(world, at.x, at.y, 35)
    if (hoverRoom?.id === room?.id) return
    hoverRoom = room
    frame.style.cursor = room ? "pointer" : ""
    paint(performance.now())
  }
  frame.onpointerleave = () => {
    hoverRoom = undefined
    frame.style.cursor = ""
    paint(performance.now())
  }

  function go(x, y) {
    held.clear()
    const position = limitToWorld(world, x, y)
    if (motion.matches) {
      actor = { ...actor, ...position }
      friend = { x: actor.x - actor.facing * 12, y: actor.y - 7 }
    } else target = position
    startMotion()
  }
  function setPage(next) {
    page = next
    shown = pageSize
    expanded = undefined
    if (!factory && page === "crew") {
      stopMotion()
      container.scrollTop = 0
    } else if (container.classList.contains("wg-wide")) startMotion()
    records.scrollTop = 0
    renderPanel()
  }
  function travel(room) {
    if (factory) {
      if (Math.abs(actor.y-room.y)>500) {
        actor.y = room.y+24
        friend.y = actor.y-7
      }
      go(room.x, room.y + 19)
      focusedWorker = room.id
      shown = (Math.floor(Math.max(0,room.seat-1)/pageSize)+1)*pageSize
      page = "crew"
      renderPanel()
      const tile = records.querySelector("[aria-pressed=true]")
      if (tile) tile.scrollIntoView({block:"nearest"})
      else records.scrollTop = 0
      return
    }
    go(room.x, room.y + 13)
    if (selected === room.id && page !== "sessions") return
    if (selected === room.id) { setPage("tasks"); return }
    selected = room.id
    details = room
    roomProblem = undefined
    if (roomRequest) roomRequest.abort()
    roomRequest = undefined
    say(room.title + " is " + room.status.toLowerCase() + ". Its desks and recorded work are here.")
    setPage("tasks")
    if (network && allowed() && typeof access?.inspect === "function") void loadRoom(room)
  }
  async function loadRoom(room) {
    const request = roomRequest = new AbortController()
    roomProblem = undefined
    renderPanel()
    try {
      const result = await access.inspect(room.id, { signal: request.signal })
      if (request.signal.aborted || roomRequest !== request || !active || !allowed() || selected !== room.id) return
      details = { ...room, ...result, id:room.id, title:room.title }
      if (factory) {
        arrangeHall()
        showCapture()
      }
      if (result?.companion) applyCompanion(result.companion)
      paint(performance.now())
    } catch {
      if (request.signal.aborted || roomRequest !== request || !active) return
      roomProblem = factory ? "Could not load this project." : "Could not load this studio."
    } finally {
      if (roomRequest === request) {
        roomRequest = undefined
        if (active) renderPanel()
      }
    }
  }
  function clearCapture() {
    imageRequest?.abort()
    imageRequest = photoKey = captureList = undefined
    gallery.hidden = true
    gallery.replaceChildren()
  }
  function showCapture(index) {
    const screens = array(details?.screens).filter(screen => screen.key)
    if (!network || !allowed() || !access.image || !screens.length) return clearCapture()
    if (index === undefined) index = Math.max(0, screens.findIndex(item => item.key === photoKey))
    const screen = screens[index]
    const signature = JSON.stringify(screens.map(({key,name}) => [key,name]))
    if (screen.key === photoKey && signature === captureList) return
    clearCapture()
    const request = imageRequest = new AbortController()
    const id = selected
    captureList = signature
    photoKey = screen.key
    gallery.hidden = false
    const caption = element("figcaption")
    const cycle = step => showCapture((index + step + screens.length) % screens.length)
    const preview = element("img")
    preview.alt = label(screen.name, "Project preview")
    caption.append(element("span", preview.alt))
    if (screens.length > 1) {
      caption.prepend(control("‹", () => cycle(-1), "wg-small"))
      caption.append(control("›", () => cycle(1), "wg-small"))
      caption.firstChild.setAttribute("aria-label","Previous screenshot")
      caption.lastChild.setAttribute("aria-label","Next screenshot")
    }
    const progress = element("p", "Loading preview…", "wg-note")
    gallery.append(progress,caption)
    void Promise.resolve().then(() => {
      if (active && !request.signal.aborted && allowed()) return access.image(id, screen.key, {signal:request.signal})
    }).then(url => {
      if (!active || request.signal.aborted || selected !== id || !allowed()) return
      if (typeof url !== "string" || !/^data:image\/(png|jpeg|webp);base64,/i.test(url)) throw new Error()
      preview.src = url
      progress.replaceWith(preview)
    }).catch(() => { progress.textContent = "Preview unavailable" })
  }
  function arrangeHall() {
    const crew = array(details.crew).sort(byDate)
    hoverRoom = undefined
    const previous = world.stations && world.rooms[0].id === selected && world.entrance
    world = makeHall(details, crew.map((agent,index) => ({
      id: "worker:" + (agent.key ?? index), title: workerName(agent), status:status(agent),
    })))
    details.crew = crew
    if (!previous) {
      actor = { ...world.entrance, facing: 1 }
      friend = { x:actor.x-14, y:actor.y-7 }
      target = hoverRoom = focusedWorker = undefined
    } else if (previous.y !== world.entrance.y) {
      actor.y = Math.max(22,actor.y+world.entrance.y-previous.y)
      friend.y = actor.y-7
      target = undefined
    }
    container.querySelector(".wg-world").hidden = false
  }
  function chooseProject(project) {
    roomRequest?.abort()
    roomRequest = roomProblem = undefined
    clearCapture()
    selected = picker.value = project.id
    details = { ...project }
    shown = pageSize
    records.scrollTop = 0
    page = "crew"
    arrangeHall()
    paint(performance.now())
    renderPanel()
    if (network && allowed() && access.inspect) void loadRoom(project)
  }
  picker.onchange = () => {
    const project = projects.find(room => room.id === picker.value)
    if (project) chooseProject(project)
  }
  function applyProjects(snapshot) {
    const changed = projects.length !== snapshot.sessions.length || snapshot.sessions.some((project,i) =>
      project.id !== projects[i].id || project.title !== projects[i].title)
    projects = snapshot.sessions
    if (changed) picker.replaceChildren(...projects.map(project => new Option(project.title,project.id)))
    picker.hidden = !projects.length
    picker.disabled = projects.length < 2
    folder.textContent = ""
    const project = projects.find(room => room.id === (selected ?? preferred)) ?? projects[0]
    preferred = undefined
    if (!project) {
      roomRequest?.abort()
      roomRequest = selected = details = undefined
      clearCapture()
      world = makeWorld([])
      container.querySelector(".wg-world").hidden = true
      return renderPanel()
    }
    if (selected !== project.id) return chooseProject(project)
    picker.value = selected
    if (network && details.title === project.title && details.status === project.status) return
    details = network ? { ...details, title:project.title, status:project.status } : { ...project }
    arrangeHall()
    paint(performance.now())
    renderPanel()
  }
  function applyWorld(result) {
    const snapshot = normalized(result, factory && network)
    if (factory) {
      applyCompanion(snapshot.companion)
      return applyProjects(snapshot)
    }
    folder.textContent = snapshot.folder + " · " + snapshot.sessions.length + (snapshot.sessions.length === 1 ? " studio" : " studios")
    world = makeWorld(snapshot.sessions)
    liveKey = undefined
    hoverRoom = undefined
    if (selected && !world.rooms.some(room => room.id === selected)) {
      roomRequest?.abort()
      roomRequest = undefined
      selected = details = target = undefined
      page = "sessions"
    }
    actor = { ...actor, ...limitToWorld(world, actor.x, actor.y) }
    applyCompanion(snapshot.companion)
    paint(performance.now())
    renderPanel()
  }
  async function loadWorld() {
    worldRequest?.abort()
    const request = worldRequest = new AbortController()
    worldProblem = undefined
    busy = true
    refresh.disabled = true
    renderPanel()
    try {
      const result = await access.load({ signal: request.signal })
      if (request.signal.aborted || worldRequest !== request || !active || !allowed()) return
      applyWorld(result)
      if (currentRoom() && !roomRequest && access.inspect) void loadRoom(currentRoom())
    } catch {
      if (request.signal.aborted || worldRequest !== request || !active) return
      worldProblem = factory ? "Could not load projects." : "Could not load studios."
    } finally {
      if (worldRequest === request) {
        worldRequest = undefined
        busy = false
        refresh.disabled = false
        if (active) renderPanel()
      }
    }
  }

  // Update live desks only while the office is visible. This endpoint
  // projects the existing tab index without enumerating disk histories.
  async function refreshLive() {
    if (!sameView() || !network || !allowed() || worldRequest || roomRequest) return
    const request=worldRequest=new AbortController()
    try {
      const result=await access.load({signal:request.signal,live:true})
      if (request.signal.aborted || worldRequest!==request || !sameView() || !allowed()) return
      if (factory) {
        applyWorld(result)
        if (currentRoom() && !roomRequest && access.inspect) await loadRoom(currentRoom())
        return
      }
      const old=currentRoom()
      const current=normalized(result).sessions
      const next=current.find(row=>row.id===selected)
      const moving=old && next && (next.status==="Running" || next.status!==old.status || next.time!==old.time)
      const changed=current.length!==world.rooms.length || current.some((row,i)=>{
        const prev=world.rooms[i]
        return prev.id!==row.id || prev.title!==row.title || prev.status!==row.status || prev.time!==row.time ||
          JSON.stringify(prev.agents)!==JSON.stringify(row.agents) || JSON.stringify(prev.states)!==JSON.stringify(row.states)
      })
      if (changed) applyWorld(result)
      else {
        applyCompanion(result?.companion)
        if (motion.matches) paint(performance.now())
      }
      if ((moving || changed) && currentRoom() && !roomRequest && (page==="tasks" || page==="crew")) void loadRoom(currentRoom())
    } catch { /* Leave the last successful snapshot in place. */ }
    finally { if(worldRequest===request) worldRequest=undefined }
  }
  function listSessions() {
    const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean)
    const results = world.rooms.filter(room => words.every(word =>
      [room.title, room.status, label(room.project)].some(field => field.toLowerCase().includes(word))))
    for (const room of results.slice(0, shown)) {
      const row = control("", () => travel(room), "wg-room")
      const light = element("span", "", "wg-lamp")
      light.dataset.status = /running|busy|working|live|active/i.test(room.status) ? "active" : /paused|hold|waiting/i.test(room.status) ? "paused" : "idle"
      const copy = element("span", "", "wg-room-label")
      copy.append(element("b", room.title), element("small", [room.status, label(room.project, "", 70), timestamp(room.time)].filter(Boolean).join(" · ")))
      row.append(light, copy)
      records.append(row)
    }
    more(results.length)
    if (!results.length && !busy && !worldProblem)
      records.append(element("p", words.length ? "No matching studios." : "No sessions available.", "wg-empty"))
  }

  function more(count) {
    if (count > shown) records.append(control("Show " + Math.min(pageSize, count - shown) + " more", () => {
      shown += pageSize
      renderPanel()
    }, "wg-small wg-more"))
  }

  function renderDetails() {
    if (roomRequest && (!factory || !details?.crew)) records.append(element("p", "Loading recorded work…", "wg-empty"))
    if (roomProblem) {
      records.append(element("p", roomProblem, "wg-empty"), control("Retry", () => {
        const room = currentRoom()
        if (room && network && allowed()) void loadRoom(room)
      }, "wg-small"))
    }
    const crew = Array.isArray(details?.crew) ? details.crew : []
    if (page === "crew" || page === "tasks") {
      const all = page === "crew"
      const seats = all && !factory ? [...crew].sort(byDate) : crew
      const limit = Number.isInteger(details?.limit) ? Math.max(0, details.limit) : 3
      const start = all ? Math.min(shown - pageSize, Math.max(0, Math.ceil(crew.length / pageSize) - 1) * pageSize) : 0
      const lead = label(details?.lead, label(currentRoom()?.agents?.[0], "Orchestrator"))
      const main = lead === "Orchestrator" ? lead : "Orchestrator · " + lead
      records.append(element("h3", main + " · " + status(currentRoom()), "wg-sub"))
      if (all) {
        const bar = element("div", "", "wg-pages")
        const turn = next => { shown = next + pageSize; records.scrollTop = 0; renderPanel() }
        const prev = control("‹ Prev", () => turn(start - pageSize), "wg-small")
        const next = control("Next ›", () => turn(start + pageSize), "wg-small")
        prev.disabled = !start
        next.disabled = start + pageSize >= crew.length
        bar.append(prev, element("span", crew.length ? (start + 1) + "–" + Math.min(start + pageSize, crew.length) + " of " + crew.length : "No recorded workers"), next)
        records.append(bar)
      } else {
        const viewCrew = factory ? () => setPage("crew") : enterFactory ?? (() => setPage("crew"))
        records.append(control((factory ? "All workers (" : "Factory · all subagents (") + crew.length + ") ›", viewCrew, "wg-small"))
      }
      const desks = element("div", "", "wg-desks")
      for (const [i, agent] of seats.slice(start, all ? start + pageSize : limit).entries()) {
        const station = factory && world.stations[start+i+1]
        const tile = station ? control("", () => travel(station), "wg-desk") : element("article", "", "wg-desk")
        if (station) tile.setAttribute("aria-pressed", String(station.id === focusedWorker))
        const picture = element("canvas")
        picture.width = 20
        picture.height = 26
        picture.setAttribute("aria-hidden", "true")
        const context = picture.getContext("2d")
        if (context) {
          drawDesk(context, start + i, status(agent))
          tile.append(picture)
        }
        const name = workerName(agent), title = label(agent.title)
        tile.append(element("b", name), element("small", ["Subagent", status(agent), label(agent.role), label(agent.model)].filter(Boolean).join(" · ")))
        if (title && title !== name) tile.append(element("p", title))
        if (all) {
          if (agent.detail) tile.append(element("p", label(agent.detail, "", 2400)))
          tile.append(element("small", [timestamp(agent.time??agent.end??agent.start), label(agent.role)].filter(Boolean).join(" · ")))
        }
        desks.append(tile)
      }
      records.append(desks)
      if (all) return
    }
    const raw = array(details?.[page])
    const entries = page === "tasks" ? raw.filter(entry => !worker(entry)) : raw
    const names = page === "tasks" && new Map(crew.map(agent => [agent.key, workerName(agent)]))
    for (const [index, entry] of entries.slice(0, shown).entries()) {
      if (page === "work") {
        const row = element("div", "", "wg-item wg-work")
        const size = Number.isFinite(entry.size) && entry.size >= 0 ? entry.size.toLocaleString() + " B" : ""
        row.append(element("b", label(entry.name, "Work item")), element("small", [size, timestamp(entry.mtime)].filter(Boolean).join(" · ")))
        records.append(row)
        continue
      }
      const row = element("details", "", "wg-item")
      row.dataset.gameIndex = String(index)
      row.open = expanded === index
      const head = element("summary")
      let reading
      if (page === "messages") {
        const body = visibleText(entry)
        head.append(element("b", label(entry.role ?? entry.type, "Message")),
          element("small", [timestamp(entry.time), label(body, "", 110)].filter(Boolean).join(" · ")))
        reading = () => body || "No text recorded."
      } else {
        const kind = label(entry.kind)
        const owner = !worker(entry) && (entry.owner ? names.get(entry.owner) : "Main session")
        head.append(element("b", label(entry.title ?? entry.name, "Task")),
          element("small", [status(entry), kind, owner, timestamp(entry.start ?? entry.time)].filter(Boolean).join(" · ")))
        reading = () => label(entry.detail ?? entry.summary, "No additional details recorded.", 2400)
      }
      row.append(head)
      const addReading = () => {
        if (row.children.length === 1) row.append(element("p", reading(), "wg-reading"))
      }
      if (row.open) addReading()
      row.ontoggle = () => { if (row.open) { expanded = index; addReading() } }
      records.append(row)
    }
    more(entries.length)
    if (!entries.length && !roomRequest && !roomProblem && !(page === "tasks" && crew.length))
      records.append(element("p", page === "work" ? "No recent work items recorded." : page === "messages" ?
        "No text messages available." : "No tasks recorded.", "wg-empty"))
  }

  function renderPanel() {
    if (!active) return
    container.classList.toggle("wg-wide", !factory && page === "crew")
    const scroll = records.scrollTop
    records.replaceChildren()
    nav.replaceChildren()
    lookup.hidden = factory || page !== "sessions"
    if (factory && !currentRoom()) {
      records.append(element("p",worldProblem || (busy?"Loading projects…":"No projects recorded."),"wg-empty"))
    } else if (page === "sessions") {
      nav.append(element("h3", "Studios"))
      if (busy) records.append(element("p", "Loading studios…", "wg-empty"))
      if (worldProblem) records.append(element("p", worldProblem, "wg-empty"))
      listSessions()
    } else {
      const room = currentRoom()
      if (!factory) nav.append(control("‹ Sessions", () => setPage("sessions"), "wg-small"), element("h3", room?.title || "Studio"))
      const tabs = element("div", "", "wg-tabs")
      for (const [key, title] of [["tasks", "Tasks"], ["crew", "Factory"], ["messages", "Messages"], ["work", "Work"]]) {
        if (key === "work" && !network) continue
        const button = control(factory && key === "crew" ? "Crew" : title, () => {
          if (!factory && key === "crew" && enterFactory) enterFactory()
          else setPage(key)
        }, "wg-small")
        button.setAttribute("aria-pressed", String(key === page))
        tabs.append(button)
      }
      nav.append(tabs)
      renderDetails()
    }
    records.scrollTop = scroll
  }
  search.oninput = () => { shown = pageSize; records.scrollTop = 0; renderPanel() }

  function clear() {
    clearInterval(polling)
    clearCapture()
    projects = []
    picker.replaceChildren()
    picker.hidden = true
    worldRequest?.abort()
    roomRequest?.abort()
    worldRequest = roomRequest = undefined
    selected = target = details = helper = liveKey = hoverRoom = undefined
    roomProblem = worldProblem = undefined
    busy = false
    page = "sessions"
    shown = pageSize
    world = makeWorld([])
    actor = { ...arrival, facing: 1 }
    friend = { x: arrival.x - 12, y: arrival.y - 7 }
    search.value = ""
    folder.textContent = ""
    nav.replaceChildren()
    records.replaceChildren()
    friendName.textContent = "Mote"
    companionBox.hidden = true
    companionBox.querySelector("button")?.setAttribute("aria-label", "Talk to Mote")
    companionBox.style.setProperty("--wg-tint", worldPalette.sky)
    say(gameLines[0], false)
    location.textContent = ""
  }

  return {
    show(next, asFactory = false) {
      const local = allowed() && typeof access?.load === "function"
      if (!active || network !== local || factory !== asFactory) {
        preferred = asFactory && currentRoom()?.factoryId
        stopMotion()
        clear()
        factory = asFactory
        container.classList.toggle("wg-factory", factory)
        container.querySelector("h2").textContent = factory ? "Factory" : "Studio"
        container.querySelector(".wg-world").hidden = factory
        sessionsButton.hidden = factory
        frame.setAttribute("aria-label", factory ? "Factory hall. Use arrows or WASD to move, Enter to inspect a worker." :
          "Session studio map. Use arrows or WASD to move, Enter to inspect a studio.")
        inspectButton.textContent = factory ? "Inspect desk" : "Open nearby studio"
        tab = next
        active = true
        network = local
        refresh.hidden = !local
        container.hidden = false
        if (!factory || !local) applyWorld(currentOnly(next))
        if (local) {void loadWorld();polling=setInterval(refreshLive,7500)}
        startMotion()
      } else if (!network && tab !== next) {
        tab = next
        const snapshot = currentOnly(next)
        if (selected) details = snapshot.sessions[0]
        applyWorld(snapshot)
      }
    },
    hide() {
      if (!active) return
      active = false
      container.hidden = true
      stopMotion()
      clear()
    },
  }
}
