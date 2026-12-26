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
  if (follow) scroller.scrollTop = scroller.scrollHeight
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
