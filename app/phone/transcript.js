const chatTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" })
const chatWeekday = new Intl.DateTimeFormat(undefined, { weekday: "short" })
const chatDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })

/** When a message was sent: "14:32" today, "Wed 14:32" this week, "19 Nov 14:32" before. */
export function messageTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return ""
  const date = new Date(ms)
  if (!Number.isFinite(date.getTime())) return ""
  const now = new Date()
  const clock = chatTime.format(date)
  if (date.toDateString() === now.toDateString()) return clock
  if (now.getTime() - date.getTime() < 6 * 86_400_000) return `${chatWeekday.format(date)} ${clock}`
  return `${chatDate.format(date)} ${clock}`
}

export function duration(ms) {
  if (ms < 1000) return `${ms}ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  const rounded = Math.round(seconds)
  return `${Math.floor(rounded / 60)}m ${rounded % 60}s`
}

// A recorded duration can be zero. A missing duration is common in old
// snapshots with just one timestamp, and cannot be inferred from that time.
export function transcriptTiming(at, ms) {
  const clock = messageTime(at)
  const elapsed = Number.isFinite(ms) && ms >= 0 ? duration(ms) : ""
  if (!clock && !elapsed) return "time unavailable"
  return (clock || "time unavailable") + " · " + (elapsed || "duration unavailable")
}

export function thoughtLabel(part) {
  const label = part.done ? "Thought " + transcriptTiming(part.at, part.ms) : "Thinking…"
  return part.reasoningTokens ? label + " · " + Number(part.reasoningTokens).toLocaleString() + " tokens" : label
}

export function replyTiming(message) {
  const clock = messageTime(message.time) || "time unavailable"
  return Number.isFinite(message.ms) && message.ms >= 0 ? duration(message.ms) + " · " + clock : clock
}

// Inputs are immutable JSON snapshots. Comparing fields directly avoids
// serializing the whole chat, including long tool outputs, on every update.
export function sameSnapshot(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!sameSnapshot(a[i], b[i])) return false
    return true
  }
  if (Array.isArray(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every(key => Object.hasOwn(b, key) && sameSnapshot(a[key], b[key]))
}

const views = new WeakMap()

// Maintain DOM identity across a rolling history window and updates to a
// queued prompt above a streaming answer. A tab change starts at the end.
// Renderers return one element per message. The container owns no other UI.
export function patchTranscript(box, scroller, owner, mode, messages, render, threshold = 40) {
  const prior = views.get(box)
  const switched = !prior || owner !== prior.owner
  const reusable = !switched && mode === prior.mode
  if (reusable && messages === prior.messages) return false
  const old = reusable ? new Map(prior.rows.map(row => [row.key, row])) : new Map()
  const seen = new Set()
  const rows = messages.map((message, index) => {
    // Older adapters sometimes omit IDs or replay an ID more than once.
    const id = message.id == null ? null : String(message.id)
    const key = id == null || seen.has(id) ? index : id
    seen.add(id)
    const previous = old.get(key)
    if (previous && sameSnapshot(previous.message, message)) {
      old.delete(key)
      return previous
    }
    return { key, message, element: render(message) }
  })
  if (reusable && rows.length === prior.rows.length && rows.every((row, i) => row === prior.rows[i])) {
    prior.messages = messages
    return false
  }
  const follow = switched || !prior.rows.length ||
    scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= threshold
  if (!reusable) box.replaceChildren(...rows.map(row => row.element))
  else {
    for (const row of old.values()) row.element.remove()
    let cursor = box.firstElementChild
    for (const { element } of rows) {
      if (cursor === element) cursor = cursor.nextElementSibling
      else box.insertBefore(element, cursor)
    }
  }
  views.set(box, { owner, mode, messages, rows })
  const last = rows.at(-1)
  if (last?.message.variant==="local-record" && prior?.rows.at(-1)?.key!==last.key)
    last.element.scrollIntoView?.({block:"start"})
  else if (follow) scroller.scrollTop = scroller.scrollHeight
  return true
}

// Give paused rows their own bounded scroll area outside chat history.
// Key both lists by session so switching tabs also clears the pinned rows.
export function patchChat(box, scroller, owner, mode, messages, render, threshold) {
  let pins = scroller.pausedPrompts
  if (!pins) {
    pins = document.createElement("section")
    pins.className = "paused-prompts"
    pins.setAttribute("aria-label", "Paused prompts")
    scroller.after(pins)
    scroller.pausedPrompts = pins
  }
  const paused = messages.filter(message => message.promptPaused)
  patchTranscript(pins, pins, owner, mode, paused, render)
  patchTranscript(box, scroller, owner, mode, paused.length ? messages.filter(m => !m.promptPaused) : messages, render, threshold)
}

// Both browser clients fetch original bytes on demand. Keep credentials out of
// the image URL and discard the object URL when the viewer closes.
export async function showOriginal(token, params, name) {
  const panel=document.createElement("dialog")
  panel.style.cssText="width:94vw;height:92vh;max-width:94vw;max-height:92vh;padding:0;border:1px solid #536474;border-radius:12px;background:#11171d;color:#eef6fa"
  const bar=document.createElement("div")
  bar.style.cssText="display:flex;align-items:center;gap:12px;padding:8px 12px;height:54px;box-sizing:border-box"
  const status=document.createElement("span")
  status.textContent="Loading original…"
  status.style.cssText="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
  const size=document.createElement("button")
  size.textContent="Native size"
  size.disabled=true
  const close=document.createElement("button")
  close.textContent="Close"
  close.onclick=()=>panel.close()
  bar.append(status,size,close)
  const frame=document.createElement("div")
  frame.style.cssText="overflow:auto;height:calc(100% - 54px);overscroll-behavior:contain"
  const picture=document.createElement("img")
  picture.alt=name || "Original image"
  picture.style.cssText="display:block;width:auto;height:auto;max-width:100%;max-height:100%;margin:auto;object-fit:contain"
  size.onclick=()=>{
    const native=picture.style.maxWidth!=="none"
    picture.style.maxWidth=picture.style.maxHeight=native?"none":"100%"
    size.textContent=native?"Fit window":"Native size"
  }
  panel.append(bar,frame)
  document.body.append(panel)
  const controller=new AbortController()
  let objectUrl
  panel.onclose=()=>{
    controller.abort()
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    panel.remove()
  }
  panel.showModal()
  try {
    const response=await fetch("api/file?"+new URLSearchParams(params),{
      headers:{authorization:"Bearer "+token},cache:"no-store",signal:controller.signal,
    })
    if (!response.ok || !/^image\/(?:png|jpeg|gif|webp|avif|bmp)$/i.test(response.headers.get("content-type"))) throw Error()
    const blob=await response.blob()
    if (!panel.open) return
    picture.src=objectUrl=URL.createObjectURL(blob)
    await picture.decode()
    if (!panel.open) return
    status.textContent=picture.naturalWidth+" × "+picture.naturalHeight+" · "+picture.alt
    frame.append(picture)
    size.disabled=false
  } catch {
    status.textContent="Image unavailable"
  }
}

export function originalButton(file,tab,id,index,token) {
  const button=document.createElement("button")
  button.type="button"
  button.textContent="⤢ "+file.name
  button.title="Open original image"
  button.onclick=()=>showOriginal(token,{tab,image:id,index},file.name)
  return button
}

export function sendNowButton(message, sessionId, send) {
  const retry = message.retryRevision !== undefined
  const blocked = retry ? message.retryAvailable === false : !!message.queueReason
  const button = document.createElement("button")
  button.type = "button"
  button.className = "send-now"
  button.textContent = retry ? "Retry current turn" : "Send now"
  button.title = message.queueReason ?? (retry ? "Keep its queue position if the current turn declines"
    : "Steer if available, otherwise send separately next turn")
  button.disabled = blocked
  button.onclick = async event => {
    event.stopPropagation()
    if (button.disabled) return
    button.disabled = true
    try {
      await send({ action: retry ? "retryCurrent" : "sendNow", id: message.id,
        revision: retry ? message.retryRevision : message.sendRevision, sessionId })
    } finally { button.disabled = blocked }
  }
  return button
}

export function mergeChoice(message) {
  const label = document.createElement("label")
  label.className = "queue-merge-choice"
  const check = document.createElement("input")
  check.type = "checkbox"
  check.dataset.prompt = message.id
  check.dataset.revision = message.mergeRevision
  label.append(check, "Select for merge")
  return label
}

export function queueMergeToolbar(root, sessionId, send) {
  let bar = root.queueMerge
  if (!bar) {
    bar = document.createElement("div")
    bar.className = "queue-merge-toolbar"
    bar.innerHTML = '<button type="button">Merge selected</button><button type="button">Merge all</button>'
    root.queueMerge = bar
    root.after(bar)
    root.addEventListener("change", () => bar.updateMerge?.())
  }
  const [selected, all] = bar.querySelectorAll("button")
  const choices = () => [...root.querySelectorAll(".queue-merge-choice input")]
  const update = () => {
    const available = choices()
    bar.hidden = available.length < 2
    for (const check of available) check.parentElement.hidden = bar.hidden
    const count = available.filter(check => check.checked).length
    selected.textContent = count ? "Merge selected (" + count + ")" : "Merge selected"
    selected.disabled = !!bar.pendingMerge || count < 2
    all.disabled = !!bar.pendingMerge || bar.hidden
  }
  const merge = async everything => {
    if (bar.pendingMerge) return
    const checked = choices().filter(check => everything || check.checked)
    if (checked.length < 2) return
    bar.pendingMerge = true
    update()
    try {
      const applied = await send({action: everything ? "mergeAll" : "mergeSelected", sessionId,
        items: checked.map(check => ({id: check.dataset.prompt, revision: Number(check.dataset.revision)}))})
      if (applied !== false) checked.forEach(check => { check.checked = false })
    } finally {
      bar.pendingMerge = false
      bar.updateMerge()
    }
  }
  root.dataset.queueToolbar = "ready"
  bar.updateMerge = update
  selected.onclick = () => void merge(false)
  all.onclick = () => void merge(true)
  update()
}

// This notice contains local text, HTTPS sources and published excerpts.
// Keep it separate from attachment downloads and never render message HTML.
export function renderRecord(node, message, localImage) {
  const data = message.record
  if (!data) { node.textContent = message.text; return }
  node.classList.add("local-record")
  node.replaceChildren()
  function line(tag, text, parent = node) {
    const row = document.createElement(tag)
    row.textContent = text
    parent.append(row)
    return row
  }
  function link(label, url, parent = node) {
    if (!url.startsWith("https://")) return
    const a = line("a", label + " ↗", parent)
    a.href = url
    a.target = "_blank"
    a.rel = "noopener noreferrer"
  }
  line("h3", message.text)
  line("p", data.disclaimer)
  function picture(parent,entry,label) {
    const img=line("img","",parent)
    img.loading="eager"
    img.decoding="sync"
    img.fetchPriority="high"
    img.alt=label
    img.width=entry.width
    img.height=entry.height
    img.title="Toggle original size"
    img.tabIndex=0
    img.setAttribute("role","button")
    const toggle=()=>img.classList.toggle("actual-size")
    img.onclick=toggle
    img.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle()}}
    img.src="data:image/png;base64,"+entry.png
  }
  if(localImage){
    const box=line("div","")
    localImage.then(({image})=>{
      if(!image)return
      box.className="record-chat"
      line("b","Chat title generated by Grok · "+image.title,box)
      picture(line("figure","",box),image,"Original conversation")
      line("p",image.context,box)
      if(image.href)link("Original conversation",image.href,box)
    }).catch(()=>{box.textContent="The local screenshot could not be loaded."})
  }
  for (const section of data.sections) {
    line("h4", section.title)
    for (const entry of section.entries) {
      const row = line("section", "")
      line("small", [entry.date,entry.status].filter(Boolean).join(" · "), row)
      line("b", entry.title, row)
      line("p", entry.fact, row)
      link(entry.source, entry.href, row)
    }
  }
  for (const entry of message.excerpts ?? []) {
    const figure = line("figure", "")
    picture(figure,entry,entry.caption)
    line("figcaption",entry.caption,figure)
  }
}

let providerTimer, alertUntil
export function renderProviderAlert(item) {
  if (alertUntil===item?.until) return
  clearTimeout(providerTimer)
  document.getElementById("provider-alert")?.remove()
  alertUntil=item?.until
  if (!item || alertUntil<=Date.now()) return
  const node=document.createElement("aside")
  node.id="provider-alert"
  node.setAttribute("role","status")
  node.textContent=[item.title,item.text,[item.date,item.status,item.source].filter(Boolean).join(" · ")].filter(Boolean).join("\n")
  document.body.append(node)
  providerTimer=setTimeout(()=>node.remove(),Math.min(60000,alertUntil-Date.now()))
}

// Both browser clients render the same waiting prompt controls. Keep the
// editor outside the live transcript so a refresh cannot erase a draft.
export function queueActions(message, sessionId, send) {
  const row = document.createElement("div")
  row.className = "queue-actions"
  const button = (label, run) => {
    const node = document.createElement("button")
    node.type = "button"
    node.textContent = label
    node.onclick = run
    return node
  }
  const open = action => {
    const panel = document.createElement("dialog")
    panel.className = "queue-dialog"
    panel.onkeydown = event => event.stopPropagation()
    panel.onclose = () => panel.remove()
    const title = document.createElement("h3")
    const content = document.createElement("div")
    const feedback = document.createElement("p")
    feedback.setAttribute("role", "alert")
    const cancel = button("Cancel", () => panel.close())
    panel.append(title, content, feedback, cancel)
    let pending = false
    async function apply(action, fields = {}) {
      if (pending) return
      pending = true
      try {
        const ok = await send({action, ...fields, sessionId, id:message.id,
          revision:message.sendRevision ?? message.retryRevision})
        if (ok !== false) panel.close()
        else feedback.textContent = "Could not apply this action. Check the queue before retrying."
      } finally { pending = false }
    }
    function show(action) {
      content.replaceChildren()
      feedback.textContent = ""
      title.textContent = action === "edit" ? "Edit waiting prompt" : action === "remove" ?
        "Remove this waiting prompt?" : action === "schedule" ? "Schedule prompt" : "Prompt options"
      panel.setAttribute("aria-label", title.textContent)
      if (action === "edit" || action === "schedule") {
        const edit = action === "edit"
        const field = document.createElement(edit ? "textarea" : "input")
        if (edit) field.value = message.text
        else field.type = "datetime-local"
        field.setAttribute("aria-label", edit ? "Prompt text" : "Local date and time")
        field.required = true
        const save = () => {
          if (!field.reportValidity()) return
          if (edit) {
            if (!field.value.trim()) return feedback.textContent = "Use Remove to discard this prompt."
            return apply(action, {text: field.value})
          }
          const local = new Date(field.value)
          if (!(local.getTime() > Date.now()) || local.getHours() !== Number(field.value.slice(11,13)))
            return feedback.textContent = "Choose a valid future date and time."
          return apply(action, {at:local.getTime()})
        }
        const note = document.createElement("small")
        note.textContent = edit ? "The queue keeps running until you save." : "Use local time and keep this tab open."
        content.append(field, note, button(edit ? "Save" : "Schedule", save))
        field.focus()
      } else if (action === "remove") {
        const preview = document.createElement("p")
        preview.textContent = message.text || "Attached files"
        content.append(preview, button("Remove", () => apply(action)))
        cancel.focus()
      } else {
        const delivery = message.promptPaused ? button("Resume", () => apply("resume")) :
          sendNowButton(message, sessionId, async body => {
          if (await send(body) !== false) panel.close()
          else feedback.textContent = "Delivery unavailable. Check the queue."
        })
        content.append(button("Edit", () => show("edit")), delivery,
          button("Copy prompt", async () => {
            try { await navigator.clipboard.writeText(message.text); panel.close() }
            catch { feedback.textContent = "Clipboard unavailable." }
          }))
        const check = row.parentElement.querySelector(".queue-merge-choice input")
        if (check && !check.parentElement.hidden) content.append(button(check.checked ? "Unselect for merge" : "Select for merge",
          () => { check.click(); panel.close() }))
        const toolbar = row.closest("[data-queue-toolbar]")?.queueMerge
        if (toolbar && !toolbar.hidden) for (const action of toolbar.querySelectorAll("button")) {
          if (!action.disabled) content.append(button(action.textContent, () => {
            if (!row.isConnected || action.disabled) return feedback.textContent = "The queue has changed. Check the selection."
            panel.close()
            action.click()
          }))
        }
        for (const direction of ["up", "down", "first", "last"])
          content.append(button("Move " + direction, () => apply("move", {direction})))
        if (!message.promptPaused) content.append(button("Schedule…", () => show("schedule")))
        if (message.canRelease) content.append(button("Queue when ready", () => apply("releasePrompt")))
        content.append(button("Remove…", e => e.ctrlKey ? apply("remove") : show("remove")))
        content.firstElementChild.focus()
      }
    }
    document.body.append(panel)
    panel.showModal()
    show(action)
  }
  const remove = button("Remove", async event => {
    if (!event.ctrlKey) return open("remove")
    if (remove.disabled || !row.isConnected) return
    remove.disabled = true
    try { await send({action:"remove", sessionId, id:message.id, revision:message.sendRevision ?? message.retryRevision}) }
    finally { remove.disabled = false }
  })
  remove.title = "Ctrl+click to remove immediately"
  const toggle = button(message.promptPaused ? "Resume" : "Pause", async event => {
    event.stopPropagation()
    if (toggle.disabled || !row.isConnected) return
    toggle.disabled = true
    try {
      await send({action:message.promptPaused ? "resume" : "pause", sessionId, id:message.id,
        revision:message.sendRevision ?? message.retryRevision})
    } finally { toggle.disabled = false }
  })
  if (!message.promptPaused) row.append(sendNowButton(message, sessionId, send))
  row.append(toggle, button("Edit", () => open("edit")),
    remove, button("⚙ Options", () => open("options")))
  return row
}
