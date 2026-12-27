// The same read-only report runs in the browser sidebar and the phone workflow.
import { calendarCells, quotaSources, usageBins, usagePeak, usageScopes, usageSources, usageSourceValue, visibleUsageSources } from "./usagebins.js"

const ranges = ["1h", "5h", "24h", "7d", "30d", "all"]
const views = {stacked: "Stacked", grouped: "Grouped", line: "Line"}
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
function draw(root, data, metric, cumulative, mode, selected) {
  const { start, end } = data
  const bins = usageBins(data.bins, metric, cumulative)
  const quota = metric === "quota"
  const series = quota ? [] : visibleUsageSources(usageSources(data), data.source)
  const peak = quota ? 100 : usagePeak(bins, series, metric, mode)
  const scale = n => quota ? n + "%" : metric === "tokens" ? short.format(n) : "$" + (n && n < 1 ? Number(n.toPrecision(2)) : short.format(n))
  const chart = root.querySelector(".uh-chart")
  chart.replaceChildren()
  const ticks = end - start < 120000 ? seconds : end - start <= 86400000 ? time : end - start > 31536000000
    ? new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }) : day
  for (const fraction of [0, .5, 1]) {
    const grid = append(chart, "div", "", "uh-grid")
    grid.style.bottom = fraction * 100 + "%"
    append(grid, "span", fraction && !peak ? "" : scale(fraction * peak))
    const label = append(chart, "small", ticks.format(start + fraction * (end - start)))
    label.style.left = fraction * 100 + "%"
    label.style.transform = "translateX(" + fraction * -100 + "%)"
  }
  const slots = append(chart, "div", "", "uh-slots")
  slots.dataset.mode = quota ? "quota" : mode
  slots.setAttribute("aria-hidden", "true")
  let latest = -1
  bins.forEach((b, index) => {
    const slot = append(slots, "div", "")
    if (quota) {
      if (b.reset) slot.classList.add("uh-reset")
      if (b.quota == null) return
      latest = index
      const portions = quotaSources(data,b)
      if (portions.length) {
        for (const portion of portions) {
          const mark = append(slot,"i","","uh-bar")
          mark.style.height = portion.value + "%"
          mark.style.color = portion.color
        }
      } else {
        const mark = append(slot, "i", "", b.estimated ? "uh-estimate" : "uh-fill")
        mark.style.height = b.quota + "%"
      }
    } else {
      for (const source of series) {
        const value = usageSourceValue(b, source)[metric] || 0
        if (value) latest = index
        if (mode === "line" || (!value && mode === "stacked")) continue
        const mark = append(slot, "i", "", value ? "uh-bar" : "uh-gap")
        mark.style.height = (peak ? 100 * value / peak : 0) + "%"
        mark.style.color = source.color
      }
    }
  })
  if (!quota && mode === "line" && peak) {
    const svgNS = "http://www.w3.org/2000/svg"
    const plot = document.createElementNS(svgNS, "svg")
    plot.classList.add("uh-lines")
    plot.setAttribute("viewBox", "0 0 1000 100")
    plot.setAttribute("preserveAspectRatio", "none")
    plot.setAttribute("aria-hidden", "true")
    for (const source of series) {
      const values = bins.map(bin => usageSourceValue(bin, source)[metric] || 0)
      if (!values.some(Boolean)) continue
      const path = document.createElementNS(svgNS, "polyline")
      const point = (index, value) => (index + .5) * 1000 / bins.length + "," + (100 - value / peak * 100)
      const points = ["0," + (100 - values[0] / peak * 100), ...values.map((value, index) => point(index, value)),
        "1000," + (100 - values.at(-1) / peak * 100)]
      path.setAttribute("points", points.join(" "))
      path.setAttribute("stroke", source.color)
      plot.append(path)
    }
    chart.append(plot)
  }
  const legend = root.querySelector(".uh-legend")
  legend.replaceChildren()
  legend.hidden = quota
  for (const source of series) markSource(legend, source, source.label)
  const note = root.querySelector(".uh-note")
  note.textContent = quota ? "One account reading. ~ splits observed increases by local logged token share in the same window. Paired machines are excluded. Dashed line marks a reset." :
    "Estimated API value in USD · * partial · — unavailable"
  if (latest < 0) append(chart, "strong", quota ? "No quota readings" : metric === "amount" && data.total.partial ? "Pricing unavailable" : "No recorded usage")
  const cursor = append(chart, "input", "")
  cursor.type = "range"
  cursor.min = 0
  cursor.max = bins.length - 1
  cursor.setAttribute("aria-label", "Explore usage by time")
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
      for (const source of quotaSources(data,b))
        markSource(readout,source,source.label+" "+(source.estimated?"~":"")+number(+source.value.toFixed(2))+" pp","b")
    }
    else for (const source of series) {
      const row = usageSourceValue(b, source)
      markSource(readout, source, source.label + " " + (metric === "amount" ? price(row) : number(row.tokens)), "b")
    }
    cursor.setAttribute("aria-valuetext", Array.from(readout.children, el => el.textContent).join(", "))
  }
  cursor.oninput = () => inspect(+cursor.value)
  cursor.onpointermove = event => {
    if (event.pointerType === "mouse" && !event.buttons)
      inspect(Math.min(bins.length - 1, Math.max(0, Math.floor(event.offsetX * bins.length / cursor.clientWidth))))
  }
  inspect(selected ?? (latest < 0 ? bins.length - 1 : latest))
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
  const series = visibleUsageSources(usageSources(data),data.source)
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
    const reading = metric==="amount" ? price({amount:bin.acode.amount+bin.box.amount,partial:bin.acode.partial||bin.box.partial}) :
      number(bin.acode.tokens+bin.box.tokens)+" tokens"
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
        <select aria-label="Activity source"><option value="all">All sources</option><option value="acode">Clanker-Code</option><option value="box">All boxes</option></select>
        <select aria-label="Harness"><option value="">All harnesses</option></select>
        <select aria-label="Model"><option value="">All models</option></select>
        <select aria-label="Quota window"><option value="">All plans</option></select>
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
        <div class="uh-chart-controls">
          <label class="uh-cumulative"><input type="checkbox"> Cumulative</label>
          <select class="uh-view" aria-label="Chart view"><option value="stacked">Stacked</option><option value="grouped">Grouped</option><option value="line">Line</option></select>
        </div>
        <div class="uh-chart"></div>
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
  const query = { range: "24h", offset: 0, meter, provider: "", engine: "", model: "", source: "all", session: "", bins: 48,
    year:new Date().getFullYear(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone }
  let metric = meter ? "quota" : "tokens", request = 0, data, sessionName
  const buttons = {}
  const toggle = find(".uh-cumulative input")
  const view = find(".uh-view")
  const redraw = () => updateChart(data?.year ? find(".uh-calendar").selected : find(".uh-chart input")?.valueAsNumber)
  toggle.onchange = redraw
  view.onchange = redraw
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
    find(".uh-chart-controls").hidden = metric === "quota" || !!data.year
    find(".uh-chart").hidden = !!data.year
    find(".uh-calendar").hidden = !data.year
    if (data.year) drawCalendar(dialog,data,metric,selected)
    else draw(dialog, data, metric, metric !== "quota" && toggle.checked, view.value, selected)
  }
  for (const [key, label] of Object.entries(metrics)) {
    buttons[key] = append(find(".uh-metrics"), "button", label)
    buttons[key].onclick = () => {
      metric = key
      if (key === "quota" && (!query.meter || query.session)) {
        return load({ meter: query.meter || data.meters[0].id, session: "" })
      }
      redraw()
    }
  }
  function showSessions() {
    const list = find(".uh-list")
    list.replaceChildren()
    const selected = data.sessions.find(s => s.id === query.session)
    find(".uh-heading button").hidden = !query.session
    const totals = find(".uh-summary")
    totals.replaceChildren()
    if (selected) sessionName = selected.name
    append(totals, "strong", query.session ? sessionName : "All sessions")
    if (query.session && !selected) append(totals, "small", "No activity for this session in this period")
    const sources = usageSources(data)
    for (const item of visibleUsageSources(sources, query.source))
      markSource(totals, item, item.label + " · " + summary(usageSourceValue(data, item)))
    append(totals, "small", detail(data.total))
    if (!data.sessions.length) append(list, "span", "No sessions in this period")
    for (const session of data.sessions) {
      const button = append(list, "button", "")
      button.setAttribute("aria-pressed", selected === session)
      append(button, "b", session.name)
      append(button, "span", summary(session))
      const owner = sources.find(item => item.id === (session.sourceId ?? session.source))
      append(button, "small", [owner?.label ?? usageScopes[session.source], session.engine, date.format(session.last)].filter(Boolean).join(" · "))
      append(button, "small", detail(session))
      button.onclick = () => {
        if (metric === "quota") metric = "tokens"
        load({ session: selected === session ? "" : session.id }, true)
      }
    }
  }
  async function load(changes, refocus = false) {
    Object.assign(query, changes)
    if (query.range !== "custom") {
      delete query.from
      delete query.to
    }
    toggleCustom(false)
    const id = ++request
    status.textContent = "Loading usage…"
    result.hidden = true
    earlier.disabled = later.disabled = true
    engine.disabled = model.disabled = plan.disabled = true
    find(".uh-dates span").textContent = ""
    for (const button of dialog.querySelectorAll(".uh-period button"))
      button.setAttribute("aria-pressed", button.value === query.range)
    try {
      const response = await get("history?" + new URLSearchParams(query))
      if (id !== request || !dialog.open) return
      if (!response.bins?.length) throw new Error(response.error || "No history available")
      data = response
      status.textContent = data.error || ""
      for (const [select, key] of [[provider, "provider"], [engine, "engine"], [model, "model"]]) {
        select.length = 1
        for (const value of data[key + "s"]) select.add(new Option(value, value))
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
      query.session = data.session || ""
      const format = query.range === "custom" ? fullDate : date
      find(".uh-dates span").textContent = data.year ? "" : format.format(data.start) + " – " + format.format(data.end)
      year.hidden = !data.year
      if (data.year) {
        year.replaceChildren(...Array.from({length:data.currentYear-1969},(_,i)=>new Option(String(data.currentYear-i))))
        year.value = query.year = data.year
      }
      earlier.disabled = data.year ? data.year<=1970 : query.range === "all" || !data.earliest || data.start <= data.earliest
      query.offset = Number(data.offset)
      later.disabled = data.year ? data.year>=data.currentYear : !query.offset
      updateChart()
      showSessions()
      result.hidden = false
      if (refocus) {
        find(".wf-scroll").scrollTop = 0
        buttons[metric].focus({ preventScroll: true })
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
  for (const range of [...ranges,"year"]) {
    const button = append(find(".uh-ranges"), "button", range === "all" ? "All" : range === "year" ? "Year" : range)
    button.value = range
    button.onclick = () => load({ range, offset: 0 })
  }
  year.onchange = () => load({year:Number(year.value)})
  earlier.onclick = () => data?.year ? load({year:data.year-1}) : load({ offset: query.offset + 1 })
  later.onclick = () => data?.year ? load({year:data.year+1}) : load({ offset: query.offset - 1 })
  function activity(changes) {
    if (metric === "quota") metric = "tokens"
    load({ meter: "", session: "", ...changes })
  }
  provider.onchange = () => activity({ provider: provider.value, engine: "", model: "" })
  engine.onchange = () => activity({ engine: engine.value, model: "" })
  model.onchange = () => activity({ model: model.value })
  plan.onchange = () => {
    metric = plan.value ? "quota" : "tokens"
    load({ meter: plan.value, session: "" })
  }
  source.onchange = () => {
    load({ source: source.value, session: "" })
  }
  find(".uh-heading button").onclick = () => load({ session: "" }, true)
  dialog.onkeydown = event => event.stopPropagation()
  find(".wf-close").onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  load()
}
