// The same read-only report runs in the browser sidebar and the phone workflow.
import { calendarCells, usageSegments, usageSegmentShare, usageBins, usageIntervals, usageLabel, usageScalePeak, usageScopes, usageSeries, usageSessionColors, usageSources, usageSourceValue, usageSplits, visibleUsageSources } from "./usagebins.js"

const ranges = ["1h", "5h", "24h", "3d", "7d", "30d", "90d", "365d", "all"]
const metrics = { quota: "Quota", tokens: "Tokens", amount: "API value" }
const number = n => n.toLocaleString()
const short = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
const localMinute = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" })
const seconds = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
const fullDate = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" })
const calendarDate = new Intl.DateTimeFormat(undefined,{timeZone:"UTC",weekday:"short",year:"numeric",month:"short",day:"numeric"})
const price = ({ amount, partial }) => partial && !amount ? "—" :
  (amount > 0 && amount < .0001 ? "<$0.0001" : "$" + amount.toFixed(amount < 1 ? 4 : 2)) + (partial ? "*" : "")
const percent = b => b.quota == null ? "No reading" : (b.estimated ? "~" : "") + number(b.quota) + "%"
const summary = t => number(t.tokens) + " tokens · " + price(t)
const detail = t => number(t.input) + " input · " + number(t.output) + " output · " +
  number(t.cached) + " cached · " + number(t.write) + " cache writes · " + number(t.subTokens) + " subagent tokens"

function append(parent, tag, text, className) {
  const element = document.createElement(tag)
  element.textContent = text
  if (className) element.className = className
  parent.append(element)
  return element
}

// Keep missing readings blank. Each point is the last reading in its interval.
function draw(root, data, metric, cumulative, local, selected) {
  const { start, end } = data.viewport ?? data
  const bins = usageBins(data.bins, metric, cumulative, data.before)
  const quota = metric === "quota"
  const series = quota ? [] : usageSeries(data)
  const peak = usageScalePeak(data, bins, series, metric, "stacked", local, cumulative)
  const height = value => (peak ? 100 * value / peak : 0) + "%"
  const scale = n => quota ? n + "%" : metric === "tokens" ? short.format(n) : "$" + (n && n < 1 ? Number(n.toPrecision(2)) : short.format(n))
  const chart = root.querySelector(".uh-chart")
  const focused = chart.contains(document.activeElement)
  chart.replaceChildren()
  const ticks = end - start < 120000 ? seconds : end - start <= 86400000 ? time : end - start > 31536000000
    ? new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }) : day
  for (const fraction of [0, .5, 1]) {
    const grid = append(chart, "div", "", "uh-grid")
    grid.style.bottom = fraction * 100 + "%"
    append(grid, "span", fraction && !peak ? "" : scale(fraction * peak))
    // Calendar buckets have equal widths, even for short first and last periods.
    const position = fraction * bins.length
    const bin = bins[Math.floor(position)]
    const stamp = bin ? bin.start + (position % 1) * (bin.end - bin.start) : data.interval==="day" ? bins.at(-1).start : end
    const label = append(chart, "small", ticks.format(stamp))
    label.style.left = fraction * 100 + "%"
    label.style.transform = "translateX(" + fraction * -100 + "%)"
  }
  const slots = append(chart, "div", "", "uh-slots")
  slots.dataset.mode = quota ? "quota" : "stacked"
  slots.setAttribute("aria-hidden", "true")
  let latest = -1
  const columns = bins.map((b, index) => {
    const slot = append(slots, "div", "")
    slot.dataset.index = index
    if (quota && b.reset) slot.classList.add("uh-reset")
    const parts = usageSegments(data, b, series, metric)
    if (parts.length || quota && b.quota != null) latest = index
    parts.forEach((part, i) => {
      const mark = append(slot, "i", "", "uh-bar")
      mark.dataset.part = i
      mark.style.height = height(part.value)
      mark.style.backgroundColor = part.color
    })
    return parts
  })
  const legend = root.querySelector(".uh-legend")
  legend.replaceChildren()
  legend.hidden = quota
  for (const source of series) markSource(legend, source, source.label)
  const note = root.querySelector(".uh-note")
  note.textContent = quota ? data.split === "total" ? "Account readings. A dashed line marks a reset." :
    "One account reading. ~ estimates each share of observed increases from local tokens. Paired machines are excluded. A dashed line marks a reset." :
    metric === "amount" ? "Estimated API value in USD · * partial · — unavailable" :
    data.split === "tokens" ? "Cached input and cache writes are counted separately from uncached input." : ""
  if (latest < 0) append(chart, "strong", quota ? "No quota readings" : metric === "amount" && data.total.partial ? "Pricing unavailable" : "No recorded usage")
  const cursor = append(chart, "input", "")
  cursor.type = "range"
  cursor.min = 0
  cursor.max = bins.length - 1
  cursor.setAttribute("aria-label", "Explore usage by time")
  cursor.setAttribute("aria-describedby", "uh-detail uh-pan-help")
  const detail = root.querySelector("#uh-detail")
  let current, active
  function highlight(index, partIndex) {
    if (index === current && partIndex === active) return
    const parts = columns[index]
    const part = parts[partIndex]
    slots.querySelector(".uh-highlight")?.classList.remove("uh-highlight")
    slots.classList.toggle("uh-inspecting", !!part)
    detail.replaceChildren()
    if (part) {
      slots.children[index].children[partIndex].classList.add("uh-highlight")
      const amount = quota ? (part.estimated ? "~" : "") + number(+part.value.toFixed(2)) + (part.reading ? "%" : " pp") :
        metric === "amount" ? price(part.row) : number(part.value) + (part.value === 1 ? " token" : " tokens")
      markSource(detail, part, part.label, "b")
      append(detail, "span", amount + (part.reading ? "" : " · " + usageSegmentShare(parts, part) + " of bar"))
    } else detail.textContent = "Hover or hold a color for details. Use ← → for time and ↑ ↓ for segments."
    if (current !== index) inspect(index)
    current = index
    active = partIndex
    cursor.setAttribute("aria-valuetext", part ? readout.firstChild.textContent + ", " + part.label + ", " + detail.lastChild.textContent :
      Array.from(readout.children, el => el.textContent).join(", "))
  }
  const readout = root.querySelector(".uh-readout")
  function inspect(index) {
    cursor.value = index
    slots.querySelector(".uh-picked")?.classList.remove("uh-picked")
    slots.children[index].classList.add("uh-picked")
    const b = bins[index]
    readout.replaceChildren()
    const sameDay = new Date(b.end).toDateString() === new Date(b.start).toDateString()
    const stamp = cumulative ? "Total to " + (b.end - b.start < 60000
      ? day.format(b.end) + " · " + seconds.format(b.end) : fullDate.format(b.end))
      : b.end - b.start < 60000
      ? day.format(b.start) + " · " + seconds.format(b.start) + " – " + seconds.format(b.end)
      : date.format(b.start) + " – " + (sameDay ? time : date).format(b.end)
    append(readout, "span", stamp)
    if (quota) {
      append(readout, "b", "Account " + percent(b) + (b.reset ? " · reset" : ""))
      for (const source of columns[index]) if (!source.reading)
        markSource(readout,source,source.label+" "+(source.estimated?"~":"")+number(+source.value.toFixed(2))+" pp","b")
    }
    else for (const source of series) {
      const row = usageSourceValue(b, source)
      if (series.length > 4 && !row.tokens && !row.amount && !row.partial) continue
      markSource(readout, source, source.label + " " + (metric === "amount" ? price(row) : number(row.tokens)), "b")
    }
    if (!quota && readout.children.length === 1) append(readout, "b", "No recorded usage")
  }
  cursor.onblur = () => highlight(current)
  cursor.oninput = () => highlight(+cursor.value)
  cursor.onkeydown = event => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    event.preventDefault()
    const length = columns[current].length
    const step = event.key === "ArrowUp" ? 1 : -1
    if (length) highlight(current, ((active ?? (step > 0 ? -1 : 0)) + step + length) % length)
  }
  // Let the browser hit-test the actual painted stack, including 1px slices.
  // Touch pointers have implicit capture, so the event target may be stale.
  function point(event) {
    if (!event.isPrimary) return
    const target = document.elementFromPoint(event.clientX, event.clientY)
    const slot = target?.closest(".uh-slots > div")
    if (slot && slots.contains(slot)) {
      highlight(+slot.dataset.index, target.dataset.part == null ? undefined : +target.dataset.part)
    } else highlight(current)
  }
  slots.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return
    cursor.focus({preventScroll:true})
    point(event)
  }
  slots.onmousedown = event => event.preventDefault() // Keep keyboard focus on the range.
  slots.onpointermove = point
  slots.onpointerleave = event => { if (event.pointerType === "mouse") highlight(current) }
  slots.onpointercancel = () => highlight(current)
  slots.oncontextmenu = event => event.preventDefault()
  highlight(Math.min(bins.length - 1, selected ?? (latest < 0 ? bins.length - 1 : latest)))
  if (focused) cursor.focus({preventScroll:true})
}

function drawCompare(root, data, metric) {
  const chart = root.querySelector(".uh-compare")
  chart.replaceChildren()
  const rows = usageSeries(data).map(source => ({ source, total: usageSourceValue(data, source) }))
    .filter(({ total }) => total.tokens || total.amount || total.partial)
    .sort((a, b) => b.total[metric] - a.total[metric])
  const peak = rows[0]?.total[metric]
  if (!rows.length) append(chart, "li", "No recorded usage")
  for (const { source, total } of rows) {
    const row = append(chart, "li", "")
    const title = append(row, "div", "", "uh-compare-title")
    markSource(title, source, source.sourceLabel ? source.name : source.label)
    if (source.sourceLabel) markSource(title, { color: source.sourceColor }, source.sourceLabel, "small")
    append(row, "b", metric === "amount" ? price(total) : number(total.tokens) + " tokens")
    const track = append(row, "div", "", "uh-track")
    const bar = append(track, "i", "")
    bar.style.backgroundColor = source.color
    bar.style.width = (peak ? 100 * total[metric] / peak : 0) + "%"
  }
  root.querySelector(".uh-note").textContent = "Totals for this period. Bars are relative to the largest total." +
    (metric === "amount" ? " Estimated USD · * partial · — unavailable" : "")
}

function drawCalendar(root, data, metric, selected) {
  const chart = root.querySelector(".uh-calendar")
  chart.replaceChildren()
  const cells = calendarCells(data.bins,metric)
  const panel = append(chart,"div","","uh-calendar-panel")
  const grid = append(panel,"div","","uh-calendar-grid")
  grid.setAttribute("role","group")
  grid.setAttribute("aria-label","Daily activity calendar")
  const readout = root.querySelector(".uh-readout")
  const legend = root.querySelector(".uh-legend")
  legend.replaceChildren()
  legend.hidden = false
  const series = usageSeries(data)
  for (const source of series) markSource(legend,source,source.label)
  const labels = append(panel,"div","","uh-calendar-months")
  const latest = cells.findLast(entry=>entry.level>0)?.index ?? 0
  let prior
  const controls = []
  for (const {bin,index,week,day,level} of cells) {
    const date = new Date(bin.date+"T00:00:00Z")
    if (bin.date.endsWith("-01")) {
      const month = append(labels,"small",date.toLocaleDateString(undefined,{timeZone:"UTC",month:"short"}))
      month.style.gridColumn = week+1
    }
    const button = append(grid,"button","")
    button.type = "button"
    button.style.gridArea = `${day+1} / ${week+1}`
    button.dataset.level = level
    const reading = metric==="amount" ? price({amount:bin.clanker.amount+bin.box.amount,partial:bin.clanker.partial||bin.box.partial}) :
      number(bin.clanker.tokens+bin.box.tokens)+" tokens"
    button.title = calendarDate.format(date)+" · "+reading
    button.setAttribute("aria-label",button.title)
    button.tabIndex = -1
    button.onclick = ()=>inspect(index)
    button.onkeydown = event=>{
      const step = {ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[event.key]
      if (!step && !["Home","End"].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      const next = event.key==="Home"?0:event.key==="End"?latest:Math.max(0,Math.min(index+step,controls.length-1))
      inspect(next)
      controls[next].focus()
    }
    controls.push(button)
  }
  function inspect(index) {
    prior?.removeAttribute("aria-current")
    if (prior) prior.tabIndex = -1
    const button = controls[index]
    prior = button
    button.tabIndex = 0
    button.setAttribute("aria-current","date")
    chart.selected = index
    readout.replaceChildren()
    append(readout,"span",button.title)
    for (const source of series) {
      const row = usageSourceValue(data.bins[index],source)
      if (!row.tokens && !row.amount && !row.partial) continue
      markSource(readout,source,source.label+" "+(metric==="amount"?price(row):number(row.tokens)),"b")
    }
  }
  inspect(Math.max(0,Math.min(Number.isInteger(selected)?selected:latest,controls.length-1)))
  requestAnimationFrame(()=>{if(prior?.isConnected)chart.scrollLeft = Math.max(0,prior.offsetLeft-chart.clientWidth/2)})
  root.querySelector(".uh-note").textContent = "Stronger color shows more activity. Days follow " + data.timezone + "."
}

function markSource(parent, source, text, tag = "span") {
  const label = append(parent, tag, "", "uh-source")
  const mark = append(label, "i", "")
  mark.style.backgroundColor = source.color
  mark.setAttribute("aria-hidden", "true")
  label.append(text)
}

export function openUsageHistory(get, meter = "") {
  const dialog = document.createElement("dialog")
  dialog.className = "wf-dialog uh"
  dialog.setAttribute("aria-label", "Usage history")
  dialog.innerHTML = `
    <div class="wf-head"><strong>Usage history</strong><button class="wf-close" aria-label="Close history" autofocus>×</button></div>
    <div class="wf-scroll">
      <div class="uh-filters">
        <select aria-label="Provider"><option value="">All providers</option></select>
        <select aria-label="Activity source"><option value="all">All sources</option><option value="clanker">Clanker-Code</option><option value="box">All boxes</option></select>
        <select aria-label="Harness"><option value="">All harnesses</option></select>
        <select aria-label="Model"><option value="">All models</option></select>
        <select aria-label="Quota window"><option value="">All plans</option></select>
      </div>
      <div class="uh-choices">
        <details class="uh-workspaces"><summary>Workspaces</summary></details>
        <details class="uh-sessions"><summary>Sessions</summary></details>
      </div>
      <div class="uh-period">
        <div class="uh-ranges"></div>
        <button value="custom" aria-expanded="false" aria-controls="uh-custom">Custom</button>
      </div>
      <form id="uh-custom" hidden>
        <label>Start<input name="from" type="datetime-local" required></label>
        <label>End (exclusive)<input name="to" type="datetime-local" required></label>
        <button>Apply</button>
        <small>Local time · <span></span></small>
      </form>
      <div class="uh-dates"><button aria-label="Earlier">‹</button><span></span><select class="uh-year" aria-label="Calendar year" hidden></select><button aria-label="Later">›</button></div>
      <div role="status"></div>
      <div class="uh-result" hidden>
        <div class="uh-metrics"></div>
        <div class="uh-splits" role="group" aria-label="Quick splits"></div>
        <div class="uh-chart-controls">
          <label>Split by<select class="uh-split" aria-label="Split by"></select></label>
          <label>Interval<select class="uh-interval" aria-label="Interval"></select></label>
          <label>Bars<select class="uh-size" aria-label="Visible bars"><option value="">Fit</option><option>7</option><option>14</option><option>30</option></select></label>
          <label>View<select class="uh-view" aria-label="Chart view"><option value="stacked">Stacked</option><option value="compare">Compare</option></select></label>
          <label class="uh-check uh-cumulative"><input type="checkbox"> Cumulative</label>
          <label class="uh-check uh-local" title="Uncheck to use the same scale across dates"><input type="checkbox" checked> Local scale</label>
        </div>
        <small class="uh-window" aria-live="polite"></small>
        <div class="uh-chart"></div>
        <div id="uh-detail"></div>
        <div class="uh-pan" hidden>
          <button aria-label="Older bars">‹</button>
          <input type="range" min="0" aria-label="Visible time window">
          <button aria-label="Newer bars">›</button>
        </div>
        <small id="uh-pan-help">Scroll up or press Page Up for newer dates, down or Page Down for older dates.</small>
        <ol class="uh-compare" aria-label="Ranked usage" hidden></ol>
        <div class="uh-calendar" hidden></div>
        <div class="uh-legend" aria-label="Chart sources"></div>
        <div class="uh-readout"></div>
        <small class="uh-note"></small>
        <div class="uh-summary"></div>
        <div class="uh-heading"><b>Sessions</b><button>Show all sessions</button></div>
        <div class="uh-list"></div>
      </div>
    </div>`
  const find = selector => dialog.querySelector(selector)
  const [provider, source, engine, model, plan] = dialog.querySelectorAll("select")
  const [earlier, later] = dialog.querySelectorAll(".uh-dates button")
  const year = find(".uh-year")
  const custom = find(".uh-period > button")
  const form = find("#uh-custom")
  const [from, to] = form.querySelectorAll("input")
  for (const input of [from, to]) {
    input.min = localMinute(0)
    input.max = localMinute(Date.UTC(2101, 0, 1))
  }
  form.querySelector("span").textContent = Intl.DateTimeFormat().resolvedOptions().timeZone
  const result = find(".uh-result")
  const status = find('[role="status"]')
  const query = { range: "24h", offset: 0, meter, provider: "", engine: "", model: "", source: "all", split: meter ? "source" : "session", interval: "auto", sourceIds: "", sessionIds: "", bins: 48,
    pan:0, scale:"local",
    year:new Date().getFullYear(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone }
  let metric = meter ? "quota" : "tokens", request = 0, data, graph
  const buttons = {}
  const toggle = find(".uh-cumulative input")
  const local = find(".uh-local input")
  const view = find(".uh-view")
  const split = find(".uh-split")
  const interval = find(".uh-interval")
  const size = find(".uh-size")
  const narrow = matchMedia("(max-width: 540px)")
  const pageSize = () => +size.value || (narrow.matches ? 30 : 48)
  const chart = find(".uh-chart")
  const pan = find(".uh-pan")
  const slider = pan.querySelector("input")
  const [older, newer] = pan.querySelectorAll("button")
  for (const [key, label] of Object.entries(usageSplits)) split.add(new Option(label, key))
  const quick = find(".uh-splits")
  for (const key of ["session", "provider", "engine", "model"]) {
    const button = append(quick, "button", usageSplits[key])
    button.value = key
    button.onclick = () => load({split:key}, true)
  }
  for (const [key, label] of Object.entries(usageIntervals)) interval.add(new Option(label, key))
  split.onchange = () => {
    if (split.value === "tokens") metric = "tokens"
    load({ split: split.value }, true)
  }
  interval.onchange = () => load({ interval: interval.value }, true)
  size.onchange = () => load({ pan:0 }, false, true)
  const redraw = () => updateChart(data?.year ? find(".uh-calendar").selected :
    find(".uh-chart").hidden ? undefined : find(".uh-chart input")?.valueAsNumber)
  toggle.onchange = redraw
  local.onchange = () => load({scale:local.checked ? "local" : "global"}, false, true)
  view.onchange = redraw
  // Coalesce trackpad and slider events. Supersede any request immediately so
  // an older response can't reset the desired position during the delay.
  let panTimer
  function move(delta) {
    const max = data.viewport?.max ?? 0
    const key = max ? "pan" : "offset"
    const limit = max || (earlier.disabled ? Number(data.offset) : Infinity)
    const position = Math.max(0, Math.min(limit, query[key] + delta))
    if (position === query[key]) return
    query[key] = position
    request++
    clearTimeout(panTimer)
    panTimer = setTimeout(() => load({[key]:position}, false, true), 50)
  }
  slider.oninput = () => move(+slider.max - +slider.value - query.pan)
  older.onclick = () => move(1)
  newer.onclick = () => move(-1)
  chart.addEventListener("wheel", event => {
    if (event.ctrlKey || !event.deltaY || result.hidden || chart.hidden || !data) return
    if (!data.viewport?.max && earlier.disabled && later.disabled) return
    event.preventDefault()
    move(Math.sign(event.deltaY))
  }, {passive:false})
  chart.onkeydown = event => {
    const max = data.viewport?.max
    const step = max ? data.bins.length : 1
    if (event.key === "PageDown") move(step)
    else if (event.key === "PageUp") move(-step)
    else if (max && event.key === "Home") move(max)
    else if (max && event.key === "End") move(-max)
    else return
    event.preventDefault()
  }
  function resize() {
    if (dialog.open && query.range !== "year" && query.pageSize !== pageSize())
      load({}, false, !result.hidden)
  }
  narrow.addEventListener("change", resize)
  function showWindow(hidden) {
    const viewport = data.viewport
    const label = find(".uh-window")
    const help = find("#uh-pan-help")
    pan.hidden = hidden || !viewport?.max
    help.hidden = hidden || pan.hidden && earlier.disabled && later.disabled
    label.hidden = hidden
    const scale = local.checked ? "Visible peak" : "Global peak"
    const step = usageIntervals[data.interval] ?? usageIntervals.auto
    label.textContent = step + " · " + scale
    if (pan.hidden) return
    const dates = fullDate.formatRange(viewport.start, viewport.end)
    label.textContent = step + " · " + dates + " · " + scale
    slider.max = viewport.max
    slider.value = viewport.max - viewport.offset
    slider.setAttribute("aria-valuetext", dates)
    older.disabled = viewport.offset >= viewport.max
    newer.disabled = !viewport.offset
  }
  function updateChart(selected) {
    buttons.quota.hidden = !!data.year || !query.meter && !data.meters.length
    buttons.quota.title = query.meter ? "Last account reading in this period" : "Show the first available quota window"
    if (!query.meter && metric === "quota") metric = "tokens"
    for (const [key, label] of Object.entries(metrics)) {
      const reading = key === "quota" ? data.bins.findLast(b => b.quota != null) : null
      buttons[key].setAttribute("aria-pressed", key === metric)
      buttons[key].replaceChildren(label)
      append(buttons[key], "b", key === "quota" ? reading ? percent(reading) : "—" :
        key === "amount" ? price(data.total) : number(data.total.tokens))
    }
    const quota = metric === "quota"
    const compare = !quota && !data.year && view.value === "compare"
    for (const button of quick.children) button.setAttribute("aria-pressed", query.split === button.value)
    split.querySelector('[value="tokens"]').textContent = metric !== "tokens" ? "Token type (switch to Tokens)" : usageSplits.tokens
    interval.parentElement.hidden = compare || !!data.year
    size.parentElement.hidden = interval.parentElement.hidden
    find(".uh-choices").hidden = quota
    find(".uh-cumulative").hidden = quota || compare || !!data.year
    find(".uh-local").hidden = compare || !!data.year
    view.parentElement.hidden = quota || !!data.year
    chart.hidden = compare || !!data.year
    find("#uh-detail").hidden = chart.hidden
    showWindow(chart.hidden)
    find(".uh-calendar").hidden = !data.year
    find(".uh-compare").hidden = !compare
    find(".uh-readout").hidden = compare
    if (compare) {
      find(".uh-legend").hidden = true
      drawCompare(dialog, data, metric)
    } else if (data.year) drawCalendar(dialog, data, metric, selected)
    else draw(dialog, data, metric, !quota && toggle.checked, local.checked, selected)
    if (data.split === "session" && data.sessionSeries?.some(s => s.other))
      find(".uh-note").append(" Smaller sessions are grouped by workspace. Select sessions to see them individually.")
  }
  for (const [key, label] of Object.entries(metrics)) {
    buttons[key] = append(find(".uh-metrics"), "button", label)
    buttons[key].onclick = () => {
      metric = key
      if (key === "amount" && query.split === "tokens") return load({ split: "source" }, true)
      if (key === "quota" && (!query.meter || query.sessionIds || query.split === "tokens")) {
        return load({ meter: query.meter || data.meters[0].id, sessionIds: "", split:query.split === "tokens" ? "source" : query.split })
      }
      redraw()
    }
  }
  function picker(selector, name, items, ids, limit, apply) {
    const panel = find(selector)
    const heading = panel.querySelector("summary")
    heading.textContent = ids.length ? name + " · " + ids.length : name
    panel.hidden = !items.length && !ids.length
    panel.open = false
    panel.replaceChildren(heading)
    const options = append(panel, "div", "", "uh-options")
    const chosen = new Set(items.filter(item => ids.includes(item.id)).map(item => item.id))
    const actions = append(panel, "div", "", "uh-actions")
    const all = append(actions, "button", "Show all")
    const submit = append(actions, "button", "")
    const update = () => {
      submit.disabled = !chosen.size || chosen.size > limit
      submit.textContent = chosen.size > limit ? "Select up to " + limit : "Apply (" + chosen.size + ")"
    }
    for (const item of items) {
      const row = append(options, "label", "")
      const check = append(row, "input", "")
      check.type = "checkbox"
      check.checked = chosen.has(item.id)
      check.onchange = () => {
        if (check.checked) chosen.add(item.id)
        else chosen.delete(item.id)
        update()
      }
      markSource(row, item, item.label)
    }
    update()
    all.onclick = () => apply("")
    submit.onclick = () => apply([...chosen].join(","))
  }
  function showChoices() {
    const sources = usageSources(data).filter(s => !s.aggregate)
    const byId = new Map(sources.map(item => [item.id, item]))
    const selected = data.sourceIds?.length ? data.sourceIds : byId.has(query.source) ? [query.source] : []
    picker(".uh-workspaces", "Workspaces", sources, selected,
      48, sourceIds => load({ source: "all", sourceIds, sessionIds: "" }, true))
    const swatches = usageSessionColors(data)
    const sessions = data.sessions.map(session => {
      const owner = byId.get(session.sourceId)
      return { id: session.id, color: swatches.get(session.id) ?? owner?.color, label: [
        session.label ?? session.name, owner?.label ?? usageScopes[session.source], date.format(session.last)
      ].filter(Boolean).join(" · ") }
    })
    picker(".uh-sessions", "Sessions", sessions, data.sessionIds ?? [], 80, selectSessions)
  }
  function selectSessions(sessionIds, keepList = false) {
    if (metric === "quota") metric = "tokens"
    load({ sessionIds, split: sessionIds ? "session" : query.split }, !keepList, keepList)
  }
  function showSessions() {
    const list = find(".uh-list")
    list.replaceChildren()
    const ids = new Set(data.sessionIds)
    const selected = data.sessions.filter(s => ids.has(s.id))
    find(".uh-heading button").hidden = !ids.size
    const totals = find(".uh-summary")
    totals.replaceChildren()
    append(totals, "strong", !ids.size ? "All sessions" : ids.size === 1 && selected.length ? selected[0].label ?? selected[0].name : ids.size + " selected sessions")
    if (ids.size > selected.length) append(totals, "small", "Some selected sessions have no activity in this period.")
    const sources = usageSources(data)
    for (const item of visibleUsageSources(sources, query.source)) {
      if (data.sourceIds?.length && !data.sourceIds.includes(item.id)) continue
      markSource(totals, item, item.label + " · " + summary(usageSourceValue(data, item)))
    }
    append(totals, "small", detail(data.total))
    if (!data.sessions.length) append(list, "span", "No sessions in this period")
    const colors = usageSessionColors(data)
    for (const session of data.sessions) {
      const row = append(list, "div", "", "uh-session-row")
      const label = append(row, "label", "")
      const check = append(label, "input", "")
      check.type = "checkbox"
      check.setAttribute("aria-label", "Compare " + (session.label ?? session.name))
      check.style.accentColor = colors.get(session.id)
      check.checked = ids.has(session.id)
      check.disabled = !check.checked && ids.size >= 80
      check.onchange = () => {
        const picked = new Set(query.sessionIds.split(",").filter(Boolean))
        if (check.checked) picked.add(session.id)
        else picked.delete(session.id)
        if (picked.size > 80) { check.checked = false; return }
        selectSessions([...picked].join(","), true)
      }
      const button = append(row, "button", "")
      button.setAttribute("aria-pressed", ids.has(session.id))
      const title = append(button, "b", session.label ?? session.name)
      if (query.split === "session") title.style.color = colors.get(session.id)
      append(button, "span", summary(session))
      const owner = sources.find(item => item.id === (session.sourceId ?? session.source))
      append(button, "small", [owner?.label ?? usageScopes[session.source], usageLabel("engine",session.engine), date.format(session.last)].filter(Boolean).join(" · "))
      append(button, "small", detail(session))
      button.onclick = () => selectSessions(ids.size === 1 && ids.has(session.id) ? "" : session.id)
    }
  }
  async function load(changes, refocus = false, keepChart = false) {
    clearTimeout(panTimer)
    if (changes?.range === "year" && query.range !== "year") {
      const { range, from, to, offset, meter, pan } = query
      graph = { range, from, to, offset, meter, pan, metric }
      if (metric === "quota") metric = "tokens"
    } else if (query.range === "year" && changes?.range && changes.range !== "year") {
      metric = graph.metric
      if (metric === "quota") query.sessionIds = ""
      query.meter = graph.meter
    }
    if (changes && Object.keys(changes).some(key => !["pan","scale","split","sessionIds"].includes(key))) query.pan = 0
    Object.assign(query, changes, {pageSize:pageSize(),bins:narrow.matches ? 30 : 48})
    if (query.split === "tokens") {
      if (metric === "quota") query.split = "source"
      else metric = "tokens"
    }
    yearButton.textContent = query.range === "year" ? "Back to graph" : "Year"
    year.hidden = query.range !== "year"
    if (query.range !== "custom") {
      delete query.from
      delete query.to
    }
    toggleCustom(false)
    const id = ++request
    if (!keepChart) {
      status.textContent = "Loading usage…"
      result.hidden = true
      find(".uh-choices").hidden = true
      earlier.disabled = later.disabled = true
      engine.disabled = model.disabled = plan.disabled = true
      find(".uh-dates span").textContent = ""
    }
    for (const button of dialog.querySelectorAll(".uh-period button"))
      button.setAttribute("aria-pressed", button.value === query.range)
    try {
      const params = new URLSearchParams(query)
      if (query.range !== "year") params.delete("year")
      const response = await get("history?" + params)
      if (id !== request || !dialog.open) return
      if (!response.bins?.length) throw new Error(response.error || "No history available")
      const periodChanged = !keepChart || data.offset !== response.offset || Object.hasOwn(changes ?? {},"sessionIds")
      data = response
      query.pan = data.viewport?.offset ?? 0
      status.textContent = data.error || ""
      for (const [select, key] of [[provider, "provider"], [engine, "engine"], [model, "model"]]) {
        select.length = 1
        for (const value of data[key + "s"]) select.add(new Option(usageLabel(key,value), value))
        select.value = query[key] = data[key]
        select.disabled = select.length === 1
      }
      plan.length = 1
      for (const m of data.meters) plan.add(new Option(m.name, m.id))
      plan.value = query.meter = data.meter || ""
      plan.hidden = !!data.year || !data.meters.length
      plan.disabled = false
      source.replaceChildren(...Object.entries(usageScopes).map(([id, name]) => new Option(name, id)))
      for (const item of usageSources(data)) if (!item.aggregate) source.add(new Option(item.label, item.id))
      source.value = query.source = data.source ?? query.source
      query.sessionIds = (data.sessionIds ?? []).join(",")
      query.sourceIds = (data.sourceIds ?? []).join(",")
      if (query.sourceIds) {
        const current = new Option(data.sourceIds.length + " selected", "selected")
        current.disabled = true
        source.add(current)
        source.value = "selected"
      }
      split.value = query.split = data.split || "source"
      interval.value = query.interval
      if (periodChanged) showChoices()
      const format = query.range === "custom" ? fullDate : date
      find(".uh-dates span").textContent = data.year ? "" : format.format(data.start) + " – " + format.format(data.end)
      year.hidden = !data.year
      if (data.year) {
        year.replaceChildren(...Array.from({length:data.currentYear-1969},(_,i)=>new Option(String(data.currentYear-i))))
        year.value = query.year = data.year
      }
      earlier.disabled = data.year ? data.year<=1970 : query.range === "all" || !data.earliest || data.start <= data.earliest
      query.offset = Number(data.offset ?? 0)
      later.disabled = data.year ? data.year>=data.currentYear : !query.offset
      updateChart(keepChart ? chart.querySelector("input")?.valueAsNumber : undefined)
      if (periodChanged) {
        const focused = document.activeElement
        const checkIndex = focused?.matches(".uh-session-row input")
          ? [...dialog.querySelectorAll(".uh-session-row input")].indexOf(focused) : -1
        showSessions()
        if (checkIndex>=0) dialog.querySelectorAll(".uh-session-row input")[checkIndex]?.focus({preventScroll:true})
      }
      result.hidden = false
      if (refocus) {
        const control = changes.interval ? interval : changes.split ? split : buttons[metric]
        control.focus({ preventScroll: true })
        find(".uh-metrics").scrollIntoView({block:"nearest"})
      }
    } catch (error) {
      if (id !== request || !dialog.open) return
      status.textContent = error.message + " "
      append(status, "button", "Retry").onclick = () => load()
    }
  }
  function toggleCustom(open) {
    custom.setAttribute("aria-expanded", open)
    form.hidden = !open
    if (!open) return
    const end = data?.end ?? Date.now()
    from.value = localMinute(data?.start ?? end - 86400000)
    to.value = localMinute(end)
    from.setCustomValidity("")
    to.setCustomValidity("")
    from.focus()
  }
  custom.onclick = () => toggleCustom(form.hidden)
  form.oninput = () => {
    from.setCustomValidity("")
    to.setCustomValidity("")
  }
  form.onsubmit = event => {
    event.preventDefault()
    const start = Date.parse(from.value)
    const end = Date.parse(to.value)
    // Local dates can fall into a skipped hour when clocks move forward.
    for (const [field, value] of [[from, start], [to, end]]) {
      if (!Number.isFinite(value) || localMinute(value) !== field.value)
        field.setCustomValidity("Choose a valid local date and time.")
    }
    if (end - start < 60000) to.setCustomValidity("End must be at least one minute after start.")
    if (!form.reportValidity()) return
    custom.focus()
    load({ range: "custom", from: start, to: end, offset: 0 })
  }
  for (const range of ranges) {
    const button = append(find(".uh-ranges"), "button", range === "all" ? "All" : range)
    button.value = range
    button.onclick = () => load({ range, offset: 0 })
  }
  const yearButton = append(find(".uh-ranges"), "button", "Year")
  yearButton.value = "year"
  yearButton.onclick = () => {
    if (query.range !== "year") return load({ range: "year", offset: 0 })
    const { range, from, to, offset, pan } = graph
    load({ range, from, to, offset, pan })
  }
  year.onchange = () => load({year:Number(year.value)})
  earlier.onclick = () => data?.year ? load({year:data.year-1}) : load({ offset: query.offset + 1 })
  later.onclick = () => data?.year ? load({year:data.year+1}) : load({ offset: query.offset - 1 })
  function activity(changes) {
    if (metric === "quota") metric = "tokens"
    load({ meter: "", sessionIds: "", ...changes })
  }
  provider.onchange = () => activity({ provider: provider.value, engine: "", model: "" })
  engine.onchange = () => activity({ engine: engine.value, model: "" })
  model.onchange = () => activity({ model: model.value })
  plan.onchange = () => {
    metric = plan.value ? "quota" : "tokens"
    load({ meter: plan.value, sessionIds: "" })
  }
  source.onchange = () => {
    load({ source: source.value, sourceIds: "", sessionIds: "" })
  }
  find(".uh-heading button").onclick = () => load({ sessionIds: "" }, true)
  dialog.onkeydown = event => event.stopPropagation()
  find(".wf-close").onclick = () => dialog.close()
  dialog.onclose = () => {
    clearTimeout(panTimer)
    narrow.removeEventListener("change", resize)
    dialog.remove()
  }
  document.body.append(dialog)
  dialog.showModal()
  load()
}
