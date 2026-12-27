import { RGBA, TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { batch, createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { calendarCells, quotaSources, usageBins, usagePeak, usageScopes, usageSources, usageSourceValue, visibleUsageSources } from "../../phone/usagebins.js"
import { useLayer } from "../context/keymap"
import { theme } from "../context/theme"
import { readUsageHistory, usageSessionId } from "../context/usagehistory"
import { dialog, DialogSelect, dialogWidth, truncate } from "../ui/dialog"

const ranges = ["1h", "5h", "24h", "7d", "30d", "all"]
const dimensions = [
  { key: "provider", shortcut: "p", label: "All providers" },
  { key: "engine", shortcut: "h", label: "All harnesses" },
  { key: "model", shortcut: "l", label: "All models" },
]
const allActivity = { provider: "", engine: "", model: "", meter: "" }
const metrics = { tokens: "Tokens", amount: "API $", quota: "Quota %" }
const next = (list, value) => list[(list.indexOf(value) + 1) % list.length]
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 })
const tokens = n => n.toLocaleString("en-US")
function money(row, short = false) {
  const { amount, partial } = row
  if (partial && !amount) return "*—"
  const prefix = partial ? "*" : ""
  if (amount && amount < .0001) return prefix + "<$0.0001"
  return prefix + "$" + (short && amount >= 1000 ? compact.format(amount) : amount.toFixed(short && amount >= 1 ? 2 : 4))
}
function stamp(time, date, clock, year = false, seconds = false) {
  const d = new Date(time)
  const pad = x => String(x).padStart(2, "0")
  const day = (year ? d.getFullYear() + "/" : "") + pad(d.getMonth() + 1) + "/" + pad(d.getDate())
  const hour = pad(d.getHours()) + ":" + pad(d.getMinutes()) + (seconds ? ":" + pad(d.getSeconds()) : "")
  return [date && day, clock && hour].filter(Boolean).join(" ")
}

const localMinute = time => stamp(time, true, true, true).replaceAll("/", "-")

function RangeEditor(props) {
  let input
  const [problem, setProblem] = createSignal("")
  const submit = () => {
    const parts = input.value.trim().split(/\s+to\s+/)
    const [from, to] = parts.map(value => Date.parse(value.replace(" ", "T")))
    // Reject normalized dates such as February 30 and skipped local hours.
    if (parts.length !== 2 || parts.some((value, i) => localMinute(i ? to : from) !== value))
      return setProblem("Check both local dates and times.")
    if (from < 0 || to > Date.UTC(2101, 0, 1)) return setProblem("Use dates from 1970 through 2100.")
    if (to - from < 60000) return setProblem("End must be at least one minute after start.")
    props.apply({ range: "custom", from, to, offset: 0 })
  }
  useLayer({
    priority: 102, commands: () => [],
    handler: e => {
      if (e.name === "escape") props.cancel()
      else if (e.name === "enter" || e.name === "return") submit()
      else if (e.ctrl && e.name === "u") input.value = ""
      else return false
      return true
    },
  })
  return <box gap={1}>
    <text fg={theme.primary}>Custom range · local time</text>
    <text fg={theme.textMuted}>YYYY-MM-DD HH:mm to YYYY-MM-DD HH:mm{"\n"}End excluded · Ctrl+U clears</text>
    <input value={localMinute(props.start) + " to " + localMinute(props.end)}
      ref={r => { input = r; setTimeout(() => !r.isDestroyed && r.focus(), 1) }}
      focusedBackgroundColor={theme.backgroundElement} cursorColor={theme.primary} focusedTextColor={theme.text} />
    <Show when={problem()}><text fg={theme.error}>{problem()}</text></Show>
    <box flexDirection="row" gap={3}>
      <text fg={theme.primary} onMouseUp={submit}>Apply (enter)</text>
      <text fg={theme.textMuted} onMouseUp={props.cancel}>Cancel (esc)</text>
    </box>
  </box>
}

function column(value, peak, height) {
  const eighths = value > 0 ? Math.max(1, Math.round(value / peak * height * 8)) : 0
  return Array.from({ length: height }, (_, i) => {
    const part = eighths - (height - i - 1) * 8
    return part <= 0 ? " " : " ▁▂▃▄▅▆▇█"[Math.min(8, part)]
  }).join("\n")
}

function chartMarks(bins, sources, metric, mode, peak, height) {
  const values = bins.map(bin => sources.map(source => usageSourceValue(bin, source)[metric] || 0))
  const sourceColors = sources.map(source => RGBA.fromHex(source.color))
  return values.map((column, index) => {
    if (mode === "line") {
      const current = column.map(value => Math.round(value / peak * (height - 1)))
      const prior = (values[index - 1] ?? column).map(value => Math.round(value / peak * (height - 1)))
      return Array.from({length: height}, (_, y) => {
        const level = height - y - 1
        const matches = current.flatMap((to, i) => {
          const from = prior[i]
          return (to || from) && level >= Math.min(to, from) && level <= Math.max(to, from) ? [i] : []
        })
        if (!matches.length) return {glyph: " "}
        const first = matches[0]
        return {glyph: matches.length > 1 ? "◆" : current[first] === level ? "●" : "│", color: sourceColors[first]}
      })
    }
    let total = 0
    const tops = column.map(value => total += value)
    return Array.from({length: height}, (_, y) => {
      const base = (height - y - 1) / height * peak
      const painted = Math.min(1, (total - base) / (peak / height))
      if (painted <= 0) return {glyph: " "}
      const winner = tops.findIndex(top => top > base + (peak / height) * painted / 2)
      return {glyph: " ▁▂▃▄▅▆▇█"[Math.max(1, Math.round(painted * 8))], color: sourceColors[winner]}
    })
  })
}

function SourceLegend(props) {
  const rows = createMemo(() => {
    const lines = [[]]
    let columns = 0
    for (const source of props.sources) {
      const machine = source.machine ?? source.machineId
      const compactName = machine ? truncate(source.name, 8) + "/" + String(machine).slice(0, 3) : source.name
      const text = truncate("■ " + (props.width >= 64 ? source.label : compactName) + " " + props.value(source), props.width - 1)
      if (columns && columns + text.length + 2 > props.width) {
        lines.push([])
        columns = 0
      }
      lines.at(-1).push({text, color: source.color})
      columns += text.length + 2
    }
    return lines
  })
  const limit=()=>props.limit ?? 2
  return <For each={rows().slice(0, limit())}>{(row, index) =>
    <text wrapMode="none" truncate fg={theme.textMuted}>
      <For each={row}>{item => <span style={{fg:RGBA.fromHex(item.color)}}>{item.text}{"  "}</span>}</For>
      <Show when={index() === limit()-1 && rows().length > limit()}>…</Show>
    </text>
  }</For>
}

function Calendar(props) {
  const cells=createMemo(()=>calendarCells(props.data.bins,props.metric))
  const cursor=()=>cells()[props.index] ?? cells()[0]
  const span=()=>Math.min(cells().at(-1).week+1,Math.max(4,props.width-5))
  const start=()=>Math.max(0,Math.min(cells().at(-1).week+1-span(),cursor().week-Math.floor(span()/2)))
  const weeks=()=>Array.from({length:span()},(_,i)=>start()+i)
  const lookup=createMemo(()=>new Map(cells().map(cell=>[cell.week*7+cell.day,cell])))
  const months=()=>{
    const labels=Array(span()).fill(" ")
    for (const {week,bin} of cells()) if (bin.date.endsWith("-01") && week>=start() && week-start()+3<=span()) {
      const month=new Date(bin.date+"T00:00:00Z").toLocaleDateString("en",{timeZone:"UTC",month:"short"})
      labels.splice(week-start(),3,...month)
    }
    return labels.join("")
  }
  const amount=()=>({amount:cursor().bin.acode.amount+cursor().bin.box.amount,partial:cursor().bin.acode.partial||cursor().bin.box.partial})
  return <box flexDirection="column">
    <text fg={theme.textMuted} wrapMode="none">{"     "}{months()}</text>
    <For each={["Sun","","Tue","","Thu","","Sat"]}>{(name,row)=><box flexDirection="row" height={1}>
      <text fg={theme.textMuted} width={5}>{name}</text>
      <For each={weeks()}>{week=>{
        const cell=()=>lookup().get(week*7+row())
        return <text width={1} fg={cell()?.level ? theme.secondary : theme.border}
          bg={cell()?.index===props.index ? theme.backgroundElement : undefined}
          onMouseUp={()=>{if(cell())props.select(cell().index)}}>
          {cell()?.index===props.index ? "◆" : cell() ? "·░▒▓█"[cell().level] : " "}
        </text>
      }}</For>
    </box>}</For>
    <text fg={theme.text} wrapMode="none" truncate>{cursor().bin.date}{" · "}
      {props.metric==="amount"?money(amount()):tokens(cursor().bin.acode.tokens+cursor().bin.box.tokens)+" tokens"}
    </text>
    <SourceLegend width={props.width} sources={props.sources} value={source=>{
      const row=usageSourceValue(cursor().bin,source)
      return props.metric==="amount"?money(row,true):compact.format(row.tokens)
    }} />
  </box>
}

function Chart(props) {
  const quota = () => props.metric === "quota"
  const bins = createMemo(() => usageBins(props.data.bins, props.metric, props.cumulative))
  const peak = createMemo(() => quota() ? 100 : usagePeak(bins(), props.sources, props.metric, props.mode))
  const marks = createMemo(() => !quota() && peak() ? chartMarks(bins(), props.sources, props.metric, props.mode, peak(), props.height) : [])
  const axis = () => {
    const label = n => (props.metric === "amount" ? "$" : "") + (n && n < .001 ? n.toExponential(0) : compact.format(n)) + (quota() ? "%" : "")
    return Array.from({ length: props.height }, (_, i) => {
      const n = i === 0 ? label(peak()) : i === props.height - 1 ? label(0) :
        props.height >= 5 && i === Math.floor(props.height / 2) ? label(peak() / 2) : ""
      return n.padStart(7) + " │"
    }).join("\n")
  }
  const ticks = () => {
    const { start, end } = props.data
    const width = bins().length * 3
    const label = t => stamp(t, end - start >= 86400000, end - start < 7 * 86400000, end - start >= 365 * 86400000)
    const left = label(start)
    const middle = label((start + end) / 2)
    const right = label(end)
    if (width < left.length + right.length + 1) return left
    return (width >= 3 * middle.length + 4 ? left.padEnd(Math.floor((width - middle.length) / 2)) + middle : left)
      .padEnd(width - right.length) + right
  }
  const available = () => quota() ? bins().some(b => b.quota != null) : peak() > 0
  const detail = () => {
    const b = bins()[props.index]
    if (!b) return ""
    const dayChanged = new Date(b.start).toDateString() !== new Date(b.end).toDateString()
    const year = props.data.end - props.data.start >= 365 * 86400000
    const seconds = b.end - b.start < 60000
    const prefix = props.cumulative ? "Total to " + stamp(b.end, true, true, year, seconds) + "  " :
      stamp(b.start, dayChanged || !["1h", "5h"].includes(props.data.range), true, year, seconds) + "–" +
      stamp(b.end, dayChanged, true, year, seconds) + "  "
    if (quota()) return prefix + (b.quota == null ? "No reading" : (b.estimated ? "~" : "") + b.quota + "% used") + (b.reset ? " · reset" : "")
    return prefix
  }
  return <Show when={available()} fallback={
    <box height={props.height + 2} justifyContent="center">
      <text fg={theme.textMuted} wrapMode="none" truncate>{stamp(props.data.start, true, true)} – {stamp(props.data.end, true, true)}</text>
      <text fg={theme.textMuted} wrapMode="none" truncate>{quota() ? "No quota readings in this period." :
        props.metric === "amount" ? "No priced usage in this period." : "No tokens recorded in this period."}</text>
    </box>
  }>
    <box flexDirection="row" height={props.height}>
      <text width={9} fg={theme.textMuted} wrapMode="none">{axis()}</text>
      <For each={bins()}>{(b, i) =>
        <box flexDirection="row" width={3} height={props.height}
          backgroundColor={props.index === i() ? theme.backgroundElement : undefined}
          onMouseOver={() => props.select(i())} onMouseUp={() => props.select(i())}>
          <Show when={quota()} fallback={<>
            <box width={2} flexDirection="column">
              <For each={marks()[i()] ?? []}>{mark => <text height={1} fg={mark.color ?? theme.textMuted} wrapMode="none">
                {props.mode === "line" ? mark.glyph : mark.glyph.repeat(2)}
              </text>}</For>
            </box>
          </>}>
            <text width={1} fg={b.estimated ? theme.warning : theme.accent}>{column(b.quota, peak(), props.height)}</text>
            <text width={1} fg={theme.textMuted}>{b.reset ? "↻" : b.quota === 0 ? "\n".repeat(props.height - 1) + "₀" : " "}</text>
          </Show>
          <text width={1} fg={props.index === i() ? theme.text : theme.border}>{"\n".repeat(props.height - 1) + (props.index === i() ? "▴" : "·")}</text>
        </box>
      }</For>
    </box>
    <text fg={theme.textMuted} wrapMode="none" truncate>{" ".repeat(9) + ticks()}</text>
    <text fg={theme.text} wrapMode="none" truncate>{detail()}</text>
    <Show when={quota() && bins()[props.index]?.quotaSplit}>
      <SourceLegend width={props.width} limit={4} sources={quotaSources(props.data,bins()[props.index])
        .filter(item=>!item.id || ["all",item.id,item.kind].includes(props.data.source)).map(item=>({...item,name:item.name??item.label}))}
        value={source=>(source.estimated?"~":"")+Number(source.value.toFixed(2))+" pp"} />
      <text fg={theme.textMuted} wrapMode="none" truncate>~ Local token share · one account</text>
    </Show>
    <Show when={!quota() && bins()[props.index]}>{bin =>
      <SourceLegend width={props.width} sources={props.sources} value={source => {
        const row = usageSourceValue(bin(), source)
        return props.metric === "amount" ? money(row, true) : compact.format(row.tokens)
      }} />
    }</Show>
  </Show>
}

export function UsageHistory(props) {
  const screen = useTerminalDimensions()
  const here = createMemo(() => props.tab?.store.sessionID && usageSessionId(props.tab.store.sessionID))
  const width = () => Math.min(dialogWidth("xlarge"), screen().width - 2) - 4
  const budget = () => Math.floor(screen().height * .75)
  const height = () => Math.max(2, Math.min(14, Math.floor((budget() - 13) * .55)))
  const capacity = () => Math.max(1, Math.min(15, budget() - (yearly()?10:height()) - 14))
  const [filters, setFilters] = createSignal({ ...allActivity, range: "24h", offset: 0, meter: props.meter || "", source: "all", session: "",
    year:new Date().getFullYear(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone })
  const yearly = () => filters().range==="year"
  const [metric, setMetric] = createSignal(props.meter ? "quota" : "tokens")
  const [cumulative, setCumulative] = createSignal(false)
  const [chartMode, setChartMode] = createSignal("stacked")
  const toggleChart = () => setChartMode(value => value === "stacked" ? "line" : "stacked")
  const toggleCumulative = () => setCumulative(value => !value)
  const toggleLabel = () => width() < 45 ? " Σ (g)" : " Cumulative (g)"
  const meterWidth = () => Math.max(8, width() - 23 - (metric() === "quota" ? 0 : toggleLabel().length + 5))
  const [editor, setEditor] = createSignal()
  const [picker, setPicker] = createSignal()
  const edit = () => {
    const end = data()?.end ?? Date.now()
    const start = data()?.start ?? end - 86400000
    setEditor({ start, end: Math.ceil(end / 60000) * 60000 })
  }
  const [cursor, setCursor] = createSignal()
  const [row, setRow] = createSignal("")
  const [sessionLabel, setSessionLabel] = createSignal("")
  const [data, setData] = createSignal()
  const [sourceCatalog, setSourceCatalog] = createSignal(usageSources())
  const series = createMemo(() => visibleUsageSources(sourceCatalog(), filters().source))
  const sourceFor = session => sourceCatalog().find(source => source.id === (session.sourceId ?? session.source))
  const sourceLabel = () => Object.hasOwn(usageScopes, filters().source) ? usageScopes[filters().source] :
    sourceCatalog().find(source => source.id === filters().source)?.label ?? "Source"
  const [error, setError] = createSignal("")
  const [refresh, retry] = createSignal(0)
  const count = createMemo(() => Math.max(1, Math.floor((width() - 9) / 3)))
  const query = createMemo(() => ({ ...filters(), bins: count() }))
  createEffect(() => {
    const request = query()
    refresh()
    let closed = false
    let timer
    setData(undefined)
    setError("")
    async function load() {
      try {
        const result = await readUsageHistory(request)
        if (closed) return
        if (result.error) throw new Error(result.error)
        batch(() => {
          setSourceCatalog(usageSources(result))
          setData(result)
        })
        if (!request.offset) timer = setTimeout(load, 60000)
      } catch (e) {
        if (!closed) setError(e.message || "History unavailable")
      }
    }
    load()
    onCleanup(() => { closed = true; clearTimeout(timer) })
  })
  const index = createMemo(() => {
    const bins = data()?.bins ?? []
    const last = bins.findLastIndex(b => metric() === "quota" ? b.quota != null : series().some(source => usageSourceValue(b, source)[metric()]))
    const end = Math.max(0, (bins.length || count()) - 1)
    return Math.min(cursor() ?? (last < 0 ? end : last), end)
  })
  const rows = createMemo(() => {
    const key = metric() === "amount" ? "amount" : "tokens"
    return [...(data()?.sessions ?? [])].sort((a, b) => b[key] - a[key] || b.last - a.last)
  })
  const current = createMemo(() => Math.max(0, rows().findIndex(s => s.id === row())))
  const selected = () => rows()[current()]
  const first = () => Math.max(0, Math.min(current() - Math.floor(capacity() / 2), rows().length - capacity()))
  const move = n => setRow(rows()[Math.max(0, Math.min(rows().length - 1, current() + n))]?.id)
  const meter = () => data()?.meters.find(m => m.id === filters().meter)?.name || (filters().meter ? "Plan" : "All plans")
  const change = patch => batch(() => {
    const keepSession = "range" in patch || "offset" in patch
    setFilters(old => ({ ...old, session: keepSession ? old.session : "", ...patch }))
    setCursor(undefined)
    setRow(filters().session)
  })
  const period = offset => {
    if (!yearly() && filters().range !== "all" && offset >= 0) change({ offset })
  }
  const chooseYear = year => batch(() => {
    if (metric()==="quota") setMetric("tokens")
    change({range:"year",year:Number(year),offset:0,meter:""})
    setPicker()
  })
  const browseYears = () => {
    const now=new Date().getFullYear()
    setPicker({key:"year",label:"Calendar year",options:Array.from({length:now-1969},(_,i)=>({title:String(now-i),value:now-i}))})
  }
  const chooseMetric = value => batch(() => {
    if (value === "quota" && !filters().meter) {
      const id = data()?.meters[0]?.id
      if (!id) return
      change({ meter: id })
    } else if (value === "quota" && filters().session) change({})
    setCursor(undefined)
    setMetric(value)
  })
  const pickActivity = (key, value) => batch(() => {
    setPicker()
    if (value === filters()[key]) return
    if (metric() === "quota") setMetric("tokens")
    change({ meter: "", model: "", ...(key === "provider" ? { engine: "" } : {}), [key]: value })
  })
  const cycleActivity = key => {
    const options = data()?.[key + "s"]
    if (options?.length) pickActivity(key,next(["", ...options], filters()[key]))
  }
  const browse = dimension => {
    const options = data()?.[dimension.key + "s"] ?? []
    if (options.length || filters()[dimension.key]) setPicker({ ...dimension, options })
  }
  const cycleMeter = () => {
    if (yearly()) return
    if (!filters().meter && !data()?.meters.length) return
    const id = next(["", ...(data()?.meters.map(m => m.id) ?? [])], filters().meter)
    if (!id && metric() === "quota") setMetric("tokens")
    change({ meter: id })
  }
  const inspect = s => {
    if (!s) return
    batch(() => {
      if (metric() === "quota") setMetric("tokens")
      setRow(s.id)
      setSessionLabel(s.name)
      setFilters(old => ({ ...old, session: old.session === s.id ? "" : s.id }))
    })
  }
  const changeSource = source => batch(() => {
    setPicker()
    change({ source })
  })
  const sourcePicker = () => setPicker({key: "source", label: "Activity source",
    options: [
      ...Object.entries(usageScopes).map(([value, title]) => ({value, title})),
      ...sourceCatalog().filter(source => !source.aggregate).map(source => ({title: source.label, value: source.id})),
    ]})
  useLayer({
    priority: 101, commands: () => [],
    handler: e => {
      if (picker()) {
        if (e.name !== "escape") return false
        setPicker()
        return true
      }
      if (editor() || e.ctrl || e.meta) return false
      const dimension = dimensions.find(d => d.shortcut === e.name)
      if (dimension) e.shift ? browse(dimension) : cycleActivity(dimension.key)
      else if (/^[1-6]$/.test(e.name)) change({ range: ranges[Number(e.name) - 1], offset: 0 })
      else if (e.name === "[" || e.sequence === "[") yearly() ? chooseYear(Math.max(1970,filters().year-1)) : period(filters().offset + 1)
      else if (e.name === "]" || e.sequence === "]") yearly() ? chooseYear(Math.min(new Date().getFullYear(),filters().year+1)) : period(filters().offset - 1)
      else if (e.name === "left") setCursor(Math.max(0, index() - 1))
      else if (e.name === "right") setCursor(Math.min((data()?.bins.length ?? count()) - 1, index() + 1))
      else if (e.name === "up" || e.name === "k") move(-1)
      else if (e.name === "down" || e.name === "j") move(1)
      else if (e.name === "pagedown") move(capacity())
      else if (e.name === "pageup") move(-capacity())
      else if (e.name === "enter" || e.name === "return") inspect(selected())
      else if (e.name === "tab") chooseMetric(next(!yearly() && data()?.meters.length ? Object.keys(metrics) : ["tokens", "amount"], metric()))
      else if (e.name === "g" && !yearly() && metric() !== "quota") toggleCumulative()
      else if (e.name === "v" && !yearly() && metric() !== "quota") toggleChart()
      else if (e.name === "y") yearly() ? browseYears() : chooseYear(filters().year)
      else if (e.name === "c") edit()
      else if (e.name === "m") cycleMeter()
      else if (e.name === "s") sourcePicker()
      else if (e.name === "r") retry(n => n + 1)
      else if (e.name === "x") {
        if (metric() === "quota") setMetric("tokens")
        change({ ...allActivity, source: "all" })
      }
      else return false
      return true
    },
  })
  const wide = () => width() >= 74
  const roomy = () => width() >= 86
  const summary = s => {
    const n = width() >= 112 ? tokens : compact.format
    return [sourceFor(s)?.label ?? usageScopes[s.source], width() >= 65 && s.engine, width() >= 96 && stamp(s.last, true, true),
      n(s.input) + " in", n(s.output) + " out", width() >= 52 && n(s.cached) + " cached",
      width() >= 72 && n(s.write) + " writes", width() >= 86 && n(s.subTokens) + " worker tokens"].filter(Boolean).join(" · ")
  }
  const value = row => metric() === "tokens" ? (width() < 68 ? compact.format(row.tokens) : tokens(row.tokens)) : money(row, width() < 68)
  const shortcuts = () => width() >= 105 ?
    "←→ inspect   ↑↓ session   Enter focus   x clear   Tab metric   m plan   s source   1–6 range   [ ] period" :
    width() >= 71 ? "←→ bin  ↑↓ Enter focus  x clear  Tab metric  m plan  s source  1–6 time" :
    width() >= 48 ? "←→ bin  ↑↓ Enter focus  Tab metric  m plan  s app" : "←→ bin  ↑↓ Enter focus  Tab metric"
  return <box paddingLeft={2} paddingRight={2} paddingBottom={1}
    onMouseScroll={e => move(e.scroll?.direction === "up" ? -1 : 1)}>
    <Show when={editor()}>{times => <RangeEditor start={times().start} end={times().end}
      cancel={() => setEditor()} apply={patch => { change(patch); setEditor() }} />}</Show>
    <Show when={picker()}>{field => <DialogSelect
      title={"Usage · " + field().label.toLowerCase()} current={filters()[field().key]}
      options={["source","year"].includes(field().key) ? field().options : [{title:field().label,value:""}, ...field().options.map(value=>({title:value,value}))]}
      onDismiss={()=>setPicker()} onSelect={option=>field().key === "year" ? chooseYear(option.value) :
        field().key === "source" ? changeSource(option.value) : pickActivity(field().key,option.value)}
    />}</Show>
    <Show when={!editor() && !picker()}>
    <box flexDirection="row" gap={2}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} flexGrow={1} wrapMode="none" truncate>Usage history</text>
      <Show when={!yearly() && metric() !== "quota"}>
        <text fg={cumulative() ? theme.primary : theme.secondary} flexShrink={0} onMouseUp={toggleCumulative}>
          {cumulative() ? "[x]" : "[ ]"}{toggleLabel()}
        </text>
      </Show>
      <Show when={!yearly() && (filters().meter || data()?.meters.length)}>
        <text fg={theme.secondary} onMouseUp={cycleMeter} wrapMode="none" truncate>{truncate(meter(), meterWidth())} ▾</text>
      </Show>
      <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc</text>
    </box>
    <box flexDirection="row" gap={1}>
      <For each={dimensions}>{d =>
        <text fg={filters()[d.key] ? theme.primary : data()?.[d.key + "s"].length ? theme.secondary : theme.textMuted} wrapMode="none" truncate
          onMouseUp={e => e.button === 2 ? cycleActivity(d.key) : browse(d)}>
          {d.shortcut + " " + truncate(filters()[d.key] || d.label, Math.max(2, Math.floor((width() - 2) / 3) - 4)) + " ▾"}
        </text>
      }</For>
    </box>
    <box flexDirection="row" gap={roomy() ? 2 : 1}>
      <For each={ranges}>{range => <text fg={filters().range === range ? theme.primary : theme.textMuted}
        backgroundColor={filters().range === range ? theme.backgroundElement : undefined}
        onMouseUp={() => change({ range, offset: 0 })}>{roomy() ? " " + range + " " : range}</text>}</For>
      <text fg={filters().range === "custom" ? theme.primary : theme.secondary} onMouseUp={edit}>
        {width() >= 43 ? "Custom (c)" : "Custom"}
      </text>
      <Show when={!yearly() && filters().range !== "all"}>
        <text fg={theme.secondary} onMouseUp={() => period(filters().offset + 1)}>{width() >= 58 ? "[ Earlier" : "‹"}</text>
        <text fg={filters().offset ? theme.secondary : theme.textMuted} onMouseUp={() => period(filters().offset - 1)}>{width() >= 58 ? "Later ]" : "›"}</text>
        <text fg={theme.textMuted} onMouseUp={() => period(0)}>{filters().range === "custom" ? "Base" : filters().offset ? "Now" : "● Now"}</text>
      </Show>
      <Show when={!yearly() && data() && (width() >= 100 || !roomy() && width() >= 74)}>
        <text fg={theme.textMuted} wrapMode="none" truncate>{stamp(data().start, true, false)} – {stamp(data().end, true, false)}</text>
      </Show>
    </box>
    <box flexDirection="row" gap={wide() ? 3 : 1}>
      <For each={Object.keys(metrics)}>{key =>
        <Show when={key !== "quota" || !yearly() && (data()?.meters.length || filters().meter)}>
          <text flexShrink={0} fg={metric() === key ? theme.text : theme.textMuted} onMouseUp={() => chooseMetric(key)}>
            {width() < 43 ? "" : metric() === key ? "● " : "○ "}{metrics[key]}
          </text>
        </Show>
      }</For>
      <Show when={filters().session}><text fg={theme.warning} wrapMode="none" truncate onMouseUp={() => change({})}>
        × {width() >= 49 ? rows().find(s => s.id === filters().session)?.name || sessionLabel() : ""}
      </text></Show>
    </box>
    <box flexDirection="row" gap={1}>
      <text fg={theme.secondary} flexGrow={1} flexShrink={1} wrapMode="none" truncate onMouseUp={sourcePicker}>
        {width() >= 52 ? "Source (s) · " : "s "}{sourceLabel()} ▾
      </text>
      <text fg={yearly()?theme.primary:theme.secondary} flexShrink={0}
        onMouseUp={()=>yearly()?browseYears():chooseYear(filters().year)}>
        {yearly()?filters().year+" (y)":"Year (y)"}
      </text>
      <Show when={!yearly() && metric() !== "quota"}>
        <text fg={theme.secondary} flexShrink={0} onMouseUp={toggleChart}>
          {chartMode() === "line" ? "Line" : "Stacked"} (v)
        </text>
      </Show>
    </box>
    <Show when={!error()} fallback={<text fg={theme.error} onMouseUp={() => retry(n => n + 1)}>Retry (r) · {error()}</text>}>
      <Show when={data()} fallback={<text fg={theme.textMuted}>Loading usage…</text>}>
        {d => <>
          <text fg={theme.textMuted} wrapMode="none" truncate>
            <Show when={metric() === "quota"} fallback={<span style={{fg: theme.text}}>
              {value(d().total)}{metric() === "tokens" ? " tokens" : " estimated"}
            </span>}>
              <span style={{ fg: theme.accent }}>█ Shared account · % used</span>
              <Show when={width() >= 48}><span style={{ fg: theme.warning }}>  █ estimated</span>{"  ↻ reset"}</Show>
              <Show when={width() >= 102}>{"  ·  Activity "}
                <span style={{ fg: theme.primary }}>    Clanker-Code {compact.format(d().acode.tokens)}</span>
                <span style={{ fg: theme.secondary }}>  Clanker-Box {compact.format(d().box.tokens)}</span>{" tokens"}
              </Show>
            </Show>
          </text>
          <Show when={metric() !== "quota"}>
            <SourceLegend width={width()} sources={series()} value={source => value(usageSourceValue(d(), source))} />
          </Show>
          <Show when={d().year} fallback={<Chart data={d()} sources={series()} mode={chartMode()} cumulative={metric() !== "quota" && cumulative()}
            index={index()} select={setCursor} height={height()} width={width()} metric={metric()} />}>
            <Calendar data={d()} sources={series()} index={index()} select={setCursor} width={width()} metric={metric()} />
          </Show>
          <box flexDirection="row">
            <text fg={theme.textMuted} flexGrow={1} wrapMode="none" truncate>
              Sessions {rows().length ? current() + 1 + "/" + rows().length : "· none in this period"}
              {d().total.partial ? "   * partial prices" : ""}
            </text>
            <Show when={rows().length}>
              <text fg={theme.textMuted} width={wide() ? 32 : 20}>{wide() ? "Source        Tokens      API ~$" : "  Tokens      API ~$"}</text>
            </Show>
          </box>
          <For each={rows().slice(first(), first() + capacity())}>{s =>
            <box flexDirection="row" backgroundColor={selected()?.id === s.id ? theme.backgroundElement : undefined}
              onMouseUp={() => inspect(s)}>
              <text fg={sourceFor(s)?.color ?? theme.textMuted} width={2}>{filters().session === s.id ? "◆ " : selected()?.id === s.id ? "› " : "· "}</text>
              <text fg={theme.text} marginRight={1} flexGrow={1} flexShrink={1} truncate wrapMode="none">{s.id === here() ? "● " : ""}{s.name}</text>
              <Show when={wide()}><text width={12} fg={sourceFor(s)?.color ?? theme.textMuted} wrapMode="none" truncate>{sourceFor(s)?.name ?? usageScopes[s.source]}</text></Show>
              <text fg={theme.text} width={20} wrapMode="none">{compact.format(s.tokens).padStart(8) + money(s, true).padStart(12)}</text>
            </box>
          }</For>
          <Show when={selected()}>{s => <text fg={theme.textMuted} wrapMode="none" truncate>
            {summary(s())}
          </text>}</Show>
        </>}
      </Show>
    </Show>
    <text fg={theme.textMuted} wrapMode="none" truncate>
      {shortcuts()}
    </text>
    </Show>
  </box>
}
