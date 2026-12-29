const token = location.hash.slice(1)
history.replaceState(null, "", "/")
const screen = document.querySelector("#screen")
const actions = document.querySelector("#actions")
const alert = document.querySelector("[role=alert]")
let state, busy = false, poll, draft, selected, query = "", cancelPending = false

function el(tag, classes, ...children) {
  const node = document.createElement(tag)
  node.className = classes
  node.append(...children)
  return node
}
const row = (...children) => el("div", "row", ...children)
const stack = (...children) => el("div", "stack tight", ...children)
const card = (...children) => el("div", "card stack", ...children)
const heading = text => el("h2", "grow", text)
const note = text => el("p", "", text)
const notice = text => el("div", "notice", text)
// Make line breaks and directional overrides in filenames visible during review.
const pathText = path => el("code", "", path.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
  char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")))
const total = items => items.reduce((sum, item) => sum + item.size, 0)
const count = n => n + (n === 1 ? " file" : " files")
const category = id => state.categories.find(item => item.id === id)?.label ?? id
const age = item => Math.max(0, Math.floor((Date.now() - item.mtimeMs) / 86400000))
function bytes(n) {
  const index = Math.min(5, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)))
  return (n / 1024 ** index).toFixed(index ? 1 : 0) + " " + ["B","KiB","MiB","GiB","TiB","PiB"][index]
}
function button(label, fn, classes = "") {
  const node = el("button", classes, label)
  node.type = "button"
  node.onclick = event => {
    if (event.detail < 2) fn()
  }
  return node
}
function consent(label, fn, classes = "primary") {
  const node = button(label, fn, classes)
  node.onkeydown = event => {
    if (event.key === "Enter" || event.repeat) event.preventDefault()
  }
  return node
}
function input(type, checked = false) {
  const node = el("input", "")
  node.type = type
  node.checked = checked
  return node
}
function start(step, title, ...buttons) {
  screen.inert = false
  document.querySelectorAll("li").forEach((item, index) => {
    if (step === index) item.setAttribute("aria-current", "step")
    else item.removeAttribute("aria-current")
  })
  const head = el("h1", "", title)
  head.tabIndex = -1
  screen.replaceChildren(head)
  actions.replaceChildren(...buttons)
  actions.parentElement.hidden = buttons.length === 0
  alert.hidden = true
  window.scrollTo(0, 0)
  head.focus({preventScroll:true})
}
function error(message) {
  alert.textContent = message
  alert.hidden = false
  alert.scrollIntoView({block:"start"})
}

async function request(action, fields = {}) {
  if (busy) {
    if (action === "cancel") cancelPending = true
    return
  }
  clearTimeout(poll)
  busy = true
  const moving = action === "trash"
  if (moving) {
    actions.lastElementChild.textContent = "Moving…"
  }
  if (action !== "state") actions.inert = screen.inert = true
  try {
    if (!token) throw new Error("Open /memoryclean in Clanker-Code to start a new session.")
    const response = await fetch("/api", {
      method:"POST", cache:"no-store", credentials:"omit", redirect:"error",
      headers:{"Content-Type":"application/json", Authorization:"Bearer " + token},
      body:JSON.stringify({action, ...fields}),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || "Request failed.")
    if (action === "preview") return finalReview(data.ticket)
    state = data
    if (action === "reset") draft = null
    if (state.phase === "setup") setup()
    else if (state.phase === "scanning") scanning()
    else if (state.phase === "review") {
      selected = suggestions()
      query = ""
      review()
    } else if (state.phase === "done") done()
    else throw new Error("Unknown session state.")
  } catch (reason) {
    if (moving || action === "state" || action === "cancel" || action === "scan") {
      start(moving ? 3 : 1, "Check the session",
        button("Check status", () => request("state")))
      screen.append(note(moving ? "The move could not be verified. Check the Trash and session status before trying again."
        : "If this session has ended, reopen /memoryclean in Clanker-Code."))
    }
    error(reason.message)
  } finally {
    busy = false
    actions.inert = screen.inert = false
    if (cancelPending) {
      cancelPending = false
      if (state.phase === "scanning") request("cancel")
    }
  }
}

function reportLocation(path) {
  const copy = button("Copy path", async () => {
    try {
      await navigator.clipboard.writeText(path)
      copy.textContent = "Copied"
    } catch {
      copy.textContent = "Select the path to copy it manually"
    }
  }, "minor")
  return row(el("div", "grow", pathText(path)), copy)
}

function setup() {
  draft ??= {
    rootIds:state.roots.filter(item => item.id === "clanker").map(item => item.id),
    categories:["cache","logs","temporary"], minDays:null, maxDays:null,
    prompt:state.prompt || "Suggest disposable caches, temporary files and old logs. Keep anything uncertain.",
    mode:state.model ? "prompt" : "local", learn:false,
  }
  const next = button("Review scan →", validate, "primary")
  const summary = el("div", "grow muted")
  start(0, "Set up a cleanup", summary, next)
  if (state.warning) screen.append(notice(state.warning))

  if (state.reports.length) {
    const reports = el("details", "", el("summary", "", "Saved reports (" + state.reports.length + ")"))
    for (const report of state.reports) {
      reports.append(el("div", "stack tight report",
        row(el("b", "grow", new Date(report.created).toLocaleString()),
          count(report.count) + " · " + bytes(report.bytes),
          report.mode === "local" ? "Local rules" : "Model",
          button("Open report", () => request("open", {id:report.id}), "minor")),
        reportLocation(report.path)))
    }
    screen.append(reports)
  }
  function update() {
    const n = draft.rootIds.length, m = draft.categories.length
    summary.textContent = n + (n === 1 ? " location" : " locations") + " · " + m + (m === 1 ? " file type" : " file types")
    next.disabled = !draft.rootIds.length || !draft.categories.length
  }
  function choice(item, ids) {
    const box = input("checkbox", ids.includes(item.id))
    box.onchange = () => {
      if (box.checked) ids.push(item.id)
      else ids.splice(ids.indexOf(item.id), 1)
      update()
    }
    const label = el("span", "grow", item.label)
    if (item.path) label.append(el("small", "", item.path))
    if (item.description) label.append(note(item.description))
    return el("label", "choice", box, label)
  }
  const everyLocation = button("All locations", () => {
    const checks = [...locations.querySelectorAll("input")]
    const target = !checks.every(box => box.checked)
    for (const box of checks) if (box.checked !== target) box.click()
  }, "minor")
  const locations = card(row(heading("Locations"), everyLocation))
  locations.onchange = () => {
    everyLocation.textContent = draft.rootIds.length === state.roots.length ? "Clear locations" : "All locations"
  }
  locations.onchange()
  for (const [label, kinds] of [["Clanker-Code", ["clanker","box","all"]], ["Drives", ["drive"]]]) {
    const options = state.roots.filter(item => kinds.includes(item.kind))
    if (options.length) locations.append(stack(note(label), ...options.map(item => choice(item, draft.rootIds))))
  }
  const categories = el("div", "choices", ...state.categories.map(item => choice(item, draft.categories)))
  const all = button("Select all", () => {
    const checks = [...categories.querySelectorAll("input")]
    const target = !checks.every(box => box.checked)
    for (const box of checks) if (box.checked !== target) box.click()
  }, "minor")
  const sync = () => { all.textContent = draft.categories.length === state.categories.length ? "Clear all" : "Select all" }
  categories.onchange = sync
  sync()
  const anytime = input("radio", draft.minDays == null)
  const between = input("radio", !anytime.checked)
  anytime.name = between.name = "age"
  function days(name, value) {
    const field = input("number")
    field.min = 0
    field.max = 36500
    field.required = true
    field.value = value
    field.setAttribute("aria-label", name)
    return field
  }
  const min = days("Minimum days", draft.minDays ?? 7)
  const max = days("Maximum days", draft.maxDays ?? 30)
  const range = row(min, "to", max, "days")
  anytime.onchange = between.onchange = () => { range.hidden = anytime.checked }
  anytime.onchange()
  const ageCard = card(heading("Time since last modified"),
    row(el("label", "", anytime, "Any time"), el("label", "", between, "Between")),
    range, note("Age is measured in whole days. Both limits are included."))
  screen.append(el("div", "columns", el("div", "stack", locations, ageCard),
    card(row(heading("File types"), all), categories)))

  const local = input("checkbox", draft.mode === "local")
  const learn = input("checkbox", draft.learn)
  const prompt = el("textarea", "")
  prompt.rows = 2
  prompt.maxLength = 2000
  prompt.value = draft.prompt
  prompt.setAttribute("aria-label", "Instructions for the model")
  const modelOptions = stack(note(state.model ? "Model · " + state.model : "Choose a model in Clanker-Code or use local rules."), prompt)
  const localOptions = stack(note("Uses offline rules without sending data to a model."),
    el("label", "", learn, "Learn from confirmed choices"),
    note("Saves counts by scope, type, extension and age after review. No paths or text are stored for learning. Learning can reduce suggestions, never add them."))
  if (state.learned) localOptions.append(row(button("Forget learned choices", () => {
    capture()
    request("forget")
  }, "minor")))
  local.onchange = () => {
    localOptions.hidden = !local.checked
    modelOptions.hidden = local.checked
  }
  local.onchange()
  screen.querySelector(".columns").before(card(row(heading("Suggestions"), el("label", "", local, "Use local rules")), modelOptions, localOptions))
  update()
  function capture() {
    draft.minDays = anytime.checked ? null : min.valueAsNumber
    draft.maxDays = anytime.checked ? null : max.valueAsNumber
    draft.mode = local.checked ? "local" : "prompt"
    draft.learn = local.checked && learn.checked
    draft.prompt = prompt.value
  }
  function validate() {
    if (between.checked && (!min.reportValidity() || !max.reportValidity())) return
    capture()
    if (draft.minDays > draft.maxDays) return error("Minimum days must be at most the maximum.")
    if (!local.checked && !state.model) return error("Choose a model in Clanker-Code or use local rules.")
    if (!local.checked && !draft.prompt.trim()) return error("Enter instructions or use local rules.")
    recap()
  }
}
function recap() {
  const settings = {...draft, prompt:draft.mode === "local" ? "" : draft.prompt.trim()}
  start(1, "Confirm the scan", button("Back", setup), el("div", "grow"),
    consent("Start scan", () => request("scan", {settings, confirmed:true})))
  const locations = card(heading("Locations"))
  for (const root of state.roots) {
    if (!settings.rootIds.includes(root.id)) continue
    const paths = root.paths ?? [root.path || root.description || ""]
    locations.append(stack(el("strong","",root.label), ...paths.map(pathText)))
  }
  const time = settings.minDays == null ? "Any time" : settings.minDays + " to " + settings.maxDays + " days old, inclusive"
  screen.append(note("The local report saves the scan settings, prompt and full paths. Review each suggestion before anything moves."),
    locations, card(heading("File types"), settings.categories.map(category).join(", "), heading("Last modified"), time))
  if (settings.mode === "prompt") {
    screen.append(card(heading("Model · " + state.model), el("code", "", settings.prompt),
      notice("The model receives your instructions, file names, types, ages, sizes and local confidence ratings. AiTrash excludes full paths and file contents from file metadata. Keep private details out of your instructions. Review may use up to 10 model requests of 40 files each and may incur costs.")))
  } else screen.append(card(heading("Local rules"), note("No model receives data. Learning from confirmed choices is " + (settings.learn ? "on." : "off."))))
}

function scanning() {
  const current = document.querySelector("#progress")
  if (!current) {
    start(1, "Scanning files", el("div", "grow"), button("Cancel scan", () => request("cancel")))
    const progress = note("")
    progress.id = "progress"
    progress.setAttribute("role", "status")
    const bar = el("progress", "")
    bar.setAttribute("aria-label", "Scanning")
    screen.append(card(bar, progress))
  }
  document.querySelector("#progress").textContent = state.progress || "Checking locations…"
  poll = setTimeout(() => request("state"), 700)
}

const suggestions = () => new Set(state.report.items.filter(item => item.recommended).map(item => item.id))
const startOver = () => button("Start over", () => request("reset"))
function review() {
  const {items, path, visited, skipped, truncated} = state.report
  const summary = el("div", "grow")
  summary.setAttribute("role", "status")
  const next = button("Review selection →", () => request("preview", { id:state.report.id,
    selected:items.filter(item=>selected.has(item.id)).map(item=>item.id) }), "primary")
  start(2, items.length ? "Review files" : "No files found", summary, startOver(), next)
  screen.append(stack(note(count(items.length) + " · " + bytes(total(items)) + " · " + visited + " checked · " + skipped + " skipped"),
    el("details", "", el("summary", "", "Saved report"), reportLocation(path))))
  if (state.warning) screen.append(notice(state.warning))
  if (truncated) screen.append(notice("This report reached a scan limit. Narrow the scope to check more files."))
  next.disabled = true
  if (!items.length) {
    screen.append(note("Start over to change the locations, file types or age range."))
    return
  }
  const search = input("search")
  search.placeholder = "Search paths, types or reasons"
  search.setAttribute("aria-label", search.placeholder)
  search.value = query
  const results = el("div", "stack")
  const visible = el("span", "grow muted")
  const selectShown = button("Select shown", () => toggle(matches, true), "minor")
  const clearShown = button("Clear shown", () => toggle(matches, false), "minor")
  const restore = button("Restore suggestions", () => {
    selected = suggestions()
    sync()
  }, "minor")
  screen.append(stack(search, row(visible, selectShown, clearShown, restore)), results)
  let matches, boxes, groups
  function toggle(batch, checked) {
    for (const item of batch) {
      if (checked) selected.add(item.id)
      else selected.delete(item.id)
    }
    sync()
  }
  function sync() {
    const chosen = items.filter(item => selected.has(item.id))
    const shown = matches.filter(item => selected.has(item.id)).length
    const hidden = chosen.length - shown
    summary.textContent = chosen.length + " selected · " + bytes(total(chosen)) + (hidden ? " · " + hidden + " hidden" : "")
    next.disabled = !chosen.length
    selectShown.disabled = shown === matches.length
    clearShown.disabled = !shown
    for (const [item, box] of boxes) box.checked = selected.has(item.id)
    for (const [batch, box] of groups) {
      const n = batch.filter(item => selected.has(item.id)).length
      box.checked = n === batch.length
      box.indeterminate = n > 0 && !box.checked
    }
  }
  function filter() {
    query = search.value
    const needle = query.trim().toLowerCase()
    matches = items.filter(item => [item.path, category(item.category), item.reason].some(text => String(text).toLowerCase().includes(needle)))
    visible.textContent = matches.length + " of " + items.length + " shown"
    boxes = new Map()
    groups = new Map()
    results.replaceChildren()
    if (!matches.length) results.append(note("No matches. Clear the search to see all files."))
    for (const id of new Set(matches.map(item => item.category))) {
      const batch = matches.filter(item => item.category === id)
      const group = input("checkbox")
      group.onchange = () => toggle(batch, group.checked)
      groups.set(batch, group)
      const list = el("div", "card files", el("label", "", group,
        heading(category(id) + " · " + batch.length), el("span", "size", bytes(total(batch)))))
      for (const item of batch) {
        const box = input("checkbox")
        boxes.set(item, box)
        box.onchange = () => toggle([item], box.checked)
        const days = age(item)
        const badge = item.recommended ? el("span", "accent", "Suggested") : el("span", "", "Review")
        const info = el("div", "grow", pathText(item.path),
          el("p", "", badge, " · ", item.reason))
        const size = el("div", "size", bytes(item.size), el("small", "", days + (days === 1 ? " day" : " days")))
        size.title = new Date(item.mtimeMs).toLocaleString()
        list.append(el("label", "row", box, info, size))
      }
      results.append(list)
    }
    sync()
  }
  search.oninput = filter
  filter()
}
function finalReview(ticket) {
  const {id, items} = state.report
  const chosen = items.filter(item => selected.has(item.id))
  const ids = chosen.map(item => item.id)
  start(3, "Confirm move to Trash", el("div", "grow", count(ids.length) + " · " + bytes(total(chosen))),
    button("Change selection", review),
    consent("Move to Trash", () => request("trash", {id, selected:ids, ticket, confirmed:true}), "primary danger"))
  screen.append(notice("Only the files below will be moved to the system Trash. Changed or missing files will be skipped."))
  const list = el("div", "card files", heading("Selected paths"))
  for (const item of chosen) list.append(row(el("div", "grow", pathText(item.path)), el("span", "size", bytes(item.size))))
  screen.append(list)
}
function done() {
  const result = state.result
  start(3, "Move results", el("div", "grow"), startOver())
  screen.append(card(heading(count(result.moved) + " moved to Trash · " + bytes(result.bytes)),
    note(result.skipped + " skipped · " + result.failed + " failed")))
  if (state.warning) screen.append(notice(state.warning))
  if (result.skipped || result.failed) screen.append(note("Scan again to review files that changed or could not be moved."))
  if (result.details.length) {
    const list = el("div", "card files", heading("File status"))
    for (const item of result.details) list.append(el("div", "", pathText(item.path),
      note(item.status + (item.message ? " · " + item.message : ""))))
    screen.append(list)
  }
}
request("state")
