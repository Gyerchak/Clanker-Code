// Pointer help is delayed so a glance across the session controls stays clear.
// Native focus, click behavior and existing accessible names are kept.
const controls = "button, a[href], summary, select, input, textarea, [role=button], [role=tab], .ctl, #tabs .item, #sessions .item"
const modal = "dialog[open], .overlay:not(.hidden)"
const detail = {
  "new-chat": "Open a blank conversation. The current conversation stays available in its tab.",
  sidebars: "Show session controls. Right-click for chats, or use Ctrl+B to toggle the chats panel.",
  "toggle-right": "Show open tabs and saved conversations. Ctrl+B works from anywhere in the page.",
  "theme-toggle": "Switch the colors for this browser window without changing the app's settings.",
  search: "Filter saved conversations by title, harness or session identifier.",
  input: "Enter sends. Use Shift+Enter for another line. Drop files here to attach them.",
  mode: "Choose the working mode for this conversation before sending.",
  model: "Choose which model and harness will handle the next prompt.",
  effort: "Choose a reasoning level if this model offers one.",
  "choose-files": "Select local files to attach to the next message. You can also drop them onto the composer.",
  "record-voice": "Review your recording before sending. Right-click for microphone and transcription settings.",
  "record-settings": "Select a microphone, configure faster-whisper or attach audio to the next prompt.",
  send: "Submit the prepared message and its attachments to the current conversation.",
  "open-map": "Inspect the current session’s workers, queued work and usage.",
  "open-game": "Open the session’s office-style workflow view.",
  "open-settings": "Open browser and Clanker-Code settings. Your current chat stays open.",
  "setup-tools": "Check the tools on this computer and choose what to set up.",
}

export function installDwell() {
  const saved = new WeakMap()
  const panel = document.createElement("aside")
  panel.className = "dwell-help"
  panel.setAttribute("role", "tooltip")
  panel.hidden = true
  const caption = document.createElement("strong")
  const explanation = document.createElement("span")
  panel.append(caption, explanation)
  document.body.append(panel)
  let timer, last

  function remember(element) {
    if (!element.hasAttribute("title") || !element.closest(controls + ", aside")) return
    const text = element.getAttribute("title").trim()
    if (text) {
      saved.set(element.closest(controls) ?? element,text)
      if (element.matches("button,select,a,input") && !element.hasAttribute("aria-label") &&
          !/[\p{L}\p{N}]/u.test(element.textContent) && !element.labels?.length)
        element.setAttribute("aria-label",text.split("\n",1)[0])
      else if (element.matches(controls) && !element.hasAttribute("aria-description"))
        element.setAttribute("aria-description",text)
    }
    element.removeAttribute("title")
  }
  function collect(root) {
    if (!(root instanceof Element)) return
    remember(root)
    root.querySelectorAll("[title]").forEach(remember)
  }
  collect(document.body)

  function hide() {
    clearTimeout(timer)
    last = undefined
    panel.hidden = true
  }
  function info(element) {
    const title = saved.get(element)
    const tab = element.closest("#tabs .item, #sessions .item")
    const label = element.dataset.dwellLabel ?? element.getAttribute("aria-label") ??
      (tab === element ? tab.querySelector(".label")?.textContent : undefined) ??
      element.labels?.[0]?.textContent ?? element.textContent.trim() ?? ""
    const description = element.dataset.dwellDetail ?? detail[element.id] ??
      (element.dataset.command ? "Run /" + element.dataset.command + " here, or type the command in the prompt." : undefined) ??
      (tab && element.classList.contains("x") ? "Close this tab. The saved conversation stays in your chat list." : undefined) ??
      (tab === element ? "Open this conversation. Your unsent drafts stay with their tabs." : undefined) ?? title
    if (!description || !label && !title) return
    const short = (label || title).replace(/\s+/g," ").trim().slice(0,100)
    if (description === short) return
    return {short,description}
  }
  function targetAt(element) {
    return element instanceof Element ? element.closest(controls) : undefined
  }
  function arm(target,x,y) {
    if (!target || target.closest("[inert], [hidden]") || document.querySelector(modal) || !info(target)) return
    last = {target,x,y}
    timer = setTimeout(()=>{
      if (last?.target!==target || !target.isConnected || document.querySelector(modal) ||
          targetAt(document.elementFromPoint(x,y))!==target) return hide()
      const description = info(target)
      if (!description) return hide()
      caption.textContent=description.short
      explanation.textContent=description.description
      panel.hidden=false
      const anchor=target.getBoundingClientRect()
      const width=panel.offsetWidth, height=panel.offsetHeight
      panel.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-width-8))+"px"
      const below=anchor.bottom+7
      panel.style.top=(below+height<=window.innerHeight-8?below:Math.max(8,anchor.top-height-7))+"px"
    },9100)
  }
  document.addEventListener("pointermove",event=>{
    hide()
    if ((event.pointerType==="mouse" || event.pointerType==="pen") && !event.buttons)
      arm(targetAt(event.target),event.clientX,event.clientY)
  },true)
  document.addEventListener("pointerout",event=>{
    if (!event.relatedTarget || !last?.target.contains(event.relatedTarget)) hide()
  },true)
  document.addEventListener("pointerdown",hide,true)
  document.addEventListener("keydown",hide,true)
  document.addEventListener("scroll",hide,true)
  window.addEventListener("blur",hide)
  window.addEventListener("resize",hide)
  new MutationObserver(changes=>{
    for (const change of changes) {
      if (change.attributeName==="title") remember(change.target)
      for (const node of change.addedNodes) collect(node)
    }
    if (last && (!last.target.isConnected || document.querySelector(modal))) hide()
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["title","class","open","hidden"]})
}
