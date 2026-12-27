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
  node.textContent=[item.title,item.text,[item.date,item.status,item.source,"/grok"].filter(Boolean).join(" · ")].filter(Boolean).join("\n")
  document.body.append(node)
  providerTimer=setTimeout(()=>node.remove(),Math.min(60000,alertUntil-Date.now()))
}
