import { RGBA, TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { batch, createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { calendarCells, usageSegments, usageSegmentShare, usageBins, usageIntervals, usageLabel, usageScalePeak, usageScopes, usageSeries, usageSessionColors, usageSources, usageSourceValue, usageSplits } from "../../phone/usagebins.js"
import { stackedColumn } from "./usage-column.js"
import { useLayer } from "../context/keymap"
import { theme } from "../context/theme"
import { readUsageHistory, usageSessionId } from "../context/usagehistory"
import { dialog, DialogSelect, dialogWidth, truncate } from "../ui/dialog"

const ranges = ["1h", "5h", "24h", "3d", "7d", "30d", "90d", "365d", "all"]
// Preserve 7 for All when adding longer graph presets.
const rangeKeys = ["1h", "5h", "24h", "3d", "7d", "30d", "all", "90d", "365d"]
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

function Compare(props) {
  const ranked = createMemo(() => props.sources.map(source => {
    const row = usageSourceValue(props.data,source)
    return {source, row, value:row[props.metric]}
  }).sort((a,b) => b.value - a.value))
  const page = () => Math.max(2,props.height+1)
  const offset = () => Math.max(0, Math.min(props.offset, ranked().length - page()))
  const labelWidth = () => Math.min(46, Math.floor(props.width * .42))
  const barWidth = () => Math.max(2, props.width - labelWidth() - 19)
  const amount = () => props.data.total[props.metric]
  const title = source => {
    if (!source.sourceId) return source.label
    const owner = source.sourceLabel.split(" · ")[0]
    return truncate(owner, Math.max(4, Math.floor(labelWidth()*.44))) + " / " + source.name
  }
  return <box>
    <Show when={amount() > 0} fallback={<text fg={theme.textMuted}>No {props.metric === "amount" ? "priced " : ""}activity in this period.</text>}>
      <For each={ranked().slice(offset(),offset()+page())}>{({source,row,value}) => {
        const cells = () => value ? Math.max(1,Math.round(value / ranked()[0].value * barWidth())) : 0
        return <box flexDirection="row" height={1}>
          <text width={labelWidth()} fg={theme.text} wrapMode="none" truncate>{title(source)}</text>
          <text fg={RGBA.fromHex(source.color)} width={barWidth()+1} wrapMode="none">{" " + "█".repeat(cells())}</text>
          <text width={11} fg={theme.text} wrapMode="none">{(props.metric==="amount"?money(row,true):compact.format(value)).padStart(11)}</text>
          <text width={7} fg={theme.textMuted}>{((value/amount()*100).toFixed(1)+"%").padStart(7)}</text>
        </box>
      }}</For>
      <Show when={ranked().length > page()}>
        <box flexDirection="row" gap={2}>
          <text fg={theme.secondary} onMouseUp={()=>props.move(offset()-page())}>‹ Previous</text>
          <text fg={theme.textMuted}>{offset()+1}–{offset()+page()} of {ranked().length}</text>
          <text fg={theme.secondary} onMouseUp={()=>props.move(offset()+page())}>Next ›</text>
        </box>
      </Show>
    </Show>
  </box>
}

function SourceLegend(props) {
  const rows = createMemo(() => {
    const lines = [[]]
    let columns = 0
    for (const source of props.sources) {
      const machine = source.machine ?? source.machineId
      const compactName = source.sourceId ? truncate(source.sourceLabel.split(" · ")[0],12) + "/" + truncate(source.name,14)
        : machine ? truncate(source.name, 14) + "/" + String(machine).slice(0, 5) : source.name
      const text = props.condensed ? "■ " + truncate(source.name,12) : truncate("■ " + (props.width >= 64 && !source.sourceId ? source.label : compactName) + " " + props.value(source), props.width - 1)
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
  const amount=()=>({amount:cursor().bin.clanker.amount+cursor().bin.box.amount,partial:cursor().bin.clanker.partial||cursor().bin.box.partial})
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
      {props.metric==="amount"?money(amount()):tokens(cursor().bin.clanker.tokens+cursor().bin.box.tokens)+" tokens"}
    </text>
    <SourceLegend width={props.width} limit={props.compact ? 1 : 2} sources={props.sources} value={source=>{
      const row=usageSourceValue(cursor().bin,source)
      return props.metric==="amount"?money(row,true):compact.format(row.tokens)
    }} />
  </box>
}

function Chart(props) {
  const quota = () => props.metric === "quota"
  const bins = createMemo(() => usageBins(props.data.bins, props.metric, props.cumulative, props.data.before))
  const peak = createMemo(() => usageScalePeak(props.data, bins(), props.sources, props.metric, props.mode, props.localScale, props.cumulative))
  const viewport = () => props.data.viewport
  const columnWidth = () => Math.max(3, Math.min(12, Math.floor((props.width - 9) / bins().length)))
  const columns = createMemo(() => bins().map(bin => usageSegments(props.data, bin, props.sources, props.metric)))
  const marks = createMemo(() => columns().map(parts => stackedColumn(parts, peak(), props.height, columnWidth()-1)))
  const [picked, setPicked] = createSignal()
  const parts = () => columns()[props.index] ?? []
  const active = createMemo(() => parts().includes(picked()) ? picked() : undefined)
  const highlight = (index, part) => batch(() => {
    props.select(index)
    setPicked(part)
  })
  function cycle(step) {
    const items = parts()
    const index = active() ? items.indexOf(active()) : step > 0 ? -1 : items.length
    setPicked(items[index + step])
  }
  useLayer({
    priority:102, commands:() => [],
    handler: e => {
      if (e.name !== "f" || e.ctrl || e.meta) return false
      cycle(e.shift ? -1 : 1)
      return true
    },
  })
  const description = part => {
    const value = quota() ? (part.estimated ? "~" : "") + Number(part.value.toFixed(2)) + (part.reading ? "%" : " pp") :
      props.metric === "amount" ? money(part.row) : tokens(part.value) + (part.value === 1 ? " token" : " tokens")
    const share = part.reading ? "" : " · " + usageSegmentShare(parts(), part)
    return value + share + "  " + part.label
  }
  const axis = () => {
    const label = n => (props.metric === "amount" ? "$" : "") + (n && n < .001 ? n.toExponential(0) : compact.format(n)) + (quota() ? "%" : "")
    return Array.from({ length: props.height }, (_, i) => {
      const n = i === 0 ? label(peak()) : i === props.height - 1 ? label(0) :
        props.height >= 5 && i === Math.floor(props.height / 2) ? label(peak() / 2) : ""
      return n.padStart(7) + " │"
    }).join("\n")
  }
  const ticks = () => {
    if (!bins().length) return ""
    const start = bins()[0].start
    const end = bins().at(-1).end
    const width = bins().length * columnWidth()
    const label = t => stamp(t, end - start >= 86400000 || props.data.interval === "day",
      end - start < 7 * 86400000 && props.data.interval !== "day", props.data.end - props.data.start >= 365 * 86400000)
    const left = label(start)
    const mid = bins()[Math.floor(bins().length / 2)]
    const middle = label(bins().length % 2 ? (mid.start + mid.end) / 2 : mid.start)
    const right = label(props.data.interval === "day" ? bins().at(-1).start : end)
    if (width < left.length + right.length + 1) return left
    return (width >= 3 * middle.length + 4 ? left.padEnd(Math.floor((width - middle.length) / 2)) + middle : left)
      .padEnd(width - right.length) + right
  }
  const available = createMemo(() => viewport()?.max || (quota() ? bins().some(b => b.quota != null) : props.data.total[props.metric] > 0))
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
      <For each={bins()}>{(b, i) => {
        return <box flexDirection="row" width={columnWidth()} height={props.height}
          backgroundColor={props.index === i() ? theme.backgroundElement : undefined}
          onMouseOver={() => highlight(i())} onMouseUp={() => highlight(i())}>
          <box width={columnWidth()-1} flexDirection="column">
            <For each={marks()[i()]}>{row => <box height={1} flexDirection="row">
              <For each={row}>{({part, cells, glyph}) => {
                const choose = event => {
                  event.stopPropagation()
                  highlight(i(), part)
                }
                return <text width={cells} height={1} selectable={false} wrapMode="none"
                  onMouseOver={choose} onMouseOut={()=>setPicked()} onMouseDown={choose} onMouseUp={choose}
                  fg={RGBA.fromHex(active() && active() !== part ? part.color + "77" : part.color)}>
                  {glyph.repeat(cells)}
                </text>
              }}</For>
            </box>}</For>
          </box>
          <text width={1} fg={props.index === i() ? theme.text : theme.border}>{"\n".repeat(props.height-1) +
            (quota() && b.reset ? "↻" : props.index === i() ? "▴" : quota() && b.quota === 0 ? "₀" : "·")}</text>
        </box>
      }}</For>
    </box>
    <box flexDirection="row" height={1}>
      <box width={9} flexDirection="row">
        <Show when={viewport()?.max}>
          <text fg={viewport().offset < viewport().max ? theme.secondary : theme.textMuted}
            onMouseUp={() => props.pan(viewport().size)}>‹ </text>
          <text fg={theme.textMuted}>wheel</text>
          <text fg={viewport().offset ? theme.secondary : theme.textMuted}
            onMouseUp={() => props.pan(-viewport().size)}> ›</text>
        </Show>
      </box>
      <text fg={theme.textMuted} wrapMode="none" truncate>{ticks()}</text>
    </box>
    <box flexDirection="row" height={1}>
      <text fg={theme.secondary} flexShrink={0} onMouseUp={()=>cycle(1)}>f details  </text>
      <Show when={active()} fallback={<text fg={theme.text} wrapMode="none" truncate>{detail()}</text>}>{part =>
        <text fg={theme.text} wrapMode="none" truncate>
          <span style={{fg:RGBA.fromHex(part().color)}}>■ </span>{description(part())}{"  "}{detail()}
        </text>
      }</Show>
    </box>
    <Show when={quota() && bins()[props.index]?.quotaSplit}>
      <SourceLegend width={props.width} limit={4} sources={parts()
        .map(item=>({...item,name:item.name??item.label}))}
        value={source=>(source.estimated?"~":"")+Number(source.value.toFixed(2))+" pp"} />
      <text fg={theme.textMuted} wrapMode="none" truncate>~ Local token share · one account</text>
    </Show>
    <Show when={!quota() && !props.compact && bins()[props.index]}>{bin =>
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
  const compactHeight = () => screen().height < 23
  const budget = () => Math.floor(screen().height * .75)
  const height = () => Math.max(2, Math.min(14, Math.floor((budget() - 13) * .55)))
  const capacity = () => Math.max(1, Math.min(15, budget() - (yearly()?10:height()) - 14))
  const [filters, setFilters] = createSignal({ ...allActivity, range: "24h", offset: 0, meter: props.meter || "", source: "all",
    sourceIds:[], sessionIds:[], split:props.meter ? "source" : "session", interval:"auto", year:new Date().getFullYear(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone })
  const yearly = () => filters().range==="year"
  const [metric, setMetric] = createSignal(props.meter ? "quota" : "tokens")
  const [cumulative, setCumulative] = createSignal(false)
  const [barLimit, setBarLimit] = createSignal(0)
  const [pan, setPan] = createSignal(0)
  const [localScale, setLocalScale] = createSignal(true)
  const toggleScale = () => setLocalScale(local => !local)
  const [chartMode, setChartMode] = createSignal("stacked")
  const [offset,setOffset] = createSignal(0)
  const comparing = () => !yearly() && metric() !== "quota" && chartMode() === "compare"
  const moveCompare = n => setOffset(Math.max(0, Math.min(n, series().length-height()-1)))
  const toggleChart = () => { setOffset(0); setChartMode(comparing() ? "stacked" : "compare") }
  const toggleSplit = () => change({split:filters().split === "session" ? "source" : "session"})
  const toggleCumulative = () => setCumulative(value => !value)
  const toggleLabel = () => width() < 64 ? " Σ (g)" : " Cumulative (g)"
  const scaleLabel = () => width() < 64 ? " Local (z)" : " Local scale (z)"
  const meterWidth = () => Math.max(6, width() - 23 - (comparing() ? 0 : scaleLabel().length + 5 + (metric() === "quota" ? 0 : toggleLabel().length + 5)))
  const [editor, setEditor] = createSignal()
  const [picker, setPicker] = createSignal()
  const edit = () => {
    const end = data()?.end ?? Date.now()
    const start = data()?.start ?? end - 86400000
    setEditor({ start, end: Math.ceil(end / 60000) * 60000 })
  }
  const [cursor, setCursor] = createSignal()
  const [row, setRow] = createSignal("")
  const [sourceDraft,setSourceDraft] = createSignal([])
  const [selectionError,setSelectionError] = createSignal("")
  const [data, setData] = createSignal()
  const [sourceCatalog, setSourceCatalog] = createSignal(usageSources())
  const catalog = createMemo(() => new Map(sourceCatalog().map(source => [source.id,source])))
  const series = createMemo(() => data() ? usageSeries(data()) : [])
  const sessionColors = createMemo(() => usageSessionColors(data()))
  const sourceFor = session => catalog().get(session.sourceId ?? session.source)
  const sourceLabel = () => filters().sourceIds.length ? filters().sourceIds.length + " workspaces" :
    usageScopes[filters().source] ?? catalog().get(filters().source)?.label ?? "Source"
  const selectedIds = createMemo(() => new Set(filters().sessionIds))
  const [error, setError] = createSignal("")
  const [refresh, retry] = createSignal(0)
  const count = createMemo(() => Math.min(120, Math.max(1, Math.floor((width() - 9) / 3))))
  const pageSize = () => Math.min(count(), barLimit() || count())
  createEffect(previous => {
    const current = filters()
    const request = { ...current, bins: count(), pageSize: pageSize(), pan: pan(), scale: localScale() ? "local" : "global" }
    refresh()
    let closed = false
    let timer
    // Keep the wheel target mounted while fetching a neighboring window.
    if (previous !== current) setData(undefined)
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
    return current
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
    const reset = ["provider","engine","model","source","sourceIds","meter"].some(key => key in patch)
    setFilters(old => ({ ...old, ...(reset && {sessionIds:[]}), ...patch }))
    if (Object.keys(patch).some(key => key !== "split" && key !== "sessionIds")) {
      setCursor(undefined)
      setPan(0)
    }
    setSelectionError("")
    setOffset(0)
    if (reset) setRow(undefined)
  })
  const period = offset => {
    if (!yearly() && filters().range !== "all" && offset >= 0) change({ offset })
  }
  const panGraph = steps => {
    const max = data()?.viewport?.max ?? 0
    setPan(n => Math.max(0, Math.min(max, Math.min(max, n) + steps)))
  }
  const scrollGraph = event => {
    event.stopPropagation()
    const direction = event.scroll?.direction
    if (direction !== "up" && direction !== "down") return
    const steps = direction === "up" ? -1 : 1
    if (yearly()) chooseYear(Math.max(1970, Math.min(new Date().getFullYear(), filters().year - steps)))
    else if (!comparing() && data()?.viewport?.max) panGraph(steps)
    else period(filters().offset + steps)
  }
  const moveCursor = delta => {
    const last = (data()?.bins.length ?? count()) - 1
    const target = index() + delta
    if (!yearly() && (target < 0 || target > last)) panGraph(-delta)
    setCursor(Math.max(0, Math.min(last, target)))
  }
  let prior
  const chooseYear = year => batch(() => {
    if (!yearly()) {
      const {range,from,to,offset,meter,provider,engine,model} = filters()
      prior = {range,from,to,offset,meter,provider,engine,model,metric:metric(),pan:pan()}
    }
    if (metric()==="quota") setMetric("tokens")
    change({range:"year",year:Number(year),offset:0,meter:"",sessionIds:filters().sessionIds})
    setPicker()
  })
  const backToGraph = () => batch(() => {
    if (!prior) return change({range:"24h",offset:0})
    const {range,from,to,offset,meter,provider,engine,model} = prior
    const compatible = provider === filters().provider && engine === filters().engine && model === filters().model
    const restore = compatible && !selectedIds().size
    if (filters().split !== "tokens" && (prior.metric !== "quota" || restore)) setMetric(prior.metric)
    change({range,from,to,offset,meter:restore ? meter : "",sessionIds:filters().sessionIds})
    if (compatible) setPan(prior.pan)
  })
  const toggleYear = () => yearly() ? backToGraph() : chooseYear(filters().year)
  const browseYears = () => {
    const now=new Date().getFullYear()
    setPicker({key:"year",label:"Calendar year",options:Array.from({length:now-1969},(_,i)=>({title:String(now-i),value:now-i}))})
  }
  const graphPicker = key => {
    const split = key === "split"
    const options = Object.entries(split ? usageSplits : usageIntervals).map(([value,title]) => ({
      title, value, description:value === "tokens" && metric() !== "tokens" ? "Switch to Tokens" : "",
    }))
    if (!split) for (const limit of [0,7,14,30,60]) options.push({
      title: limit ? "Up to " + limit + " bars" : "Fit bars to width",
      value: "bars:" + limit,
      footer: limit === barLimit() ? "✓ Selected" : "",
    })
    setPicker({key, label:split ? "Split by" : "Interval and visible bars", options})
  }
  const chooseGraph = (key,value) => batch(() => {
    setPicker()
    if (key === "interval" && value.startsWith("bars:")) {
      setBarLimit(Number(value.slice(5)))
      setCursor(undefined)
      setPan(0)
      return
    }
    if (key === "split" && value === "tokens") setMetric("tokens")
    if (filters()[key] !== value) change({[key]:value})
  })
  const chooseMetric = value => batch(() => {
    if (value !== "tokens" && filters().split === "tokens") change({split:"source"})
    if (value === "quota" && !filters().meter) {
      const id = data()?.meters[0]?.id
      if (!id) return
      change({ meter: id })
    } else if (value === "quota" && selectedIds().size) change({sessionIds:[]})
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
  const inspect = (s, multi=false) => {
    if (!s) return
    const ids = filters().sessionIds
    const chosen = selectedIds().has(s.id)
    if (multi && !chosen && ids.length >= 80) return setSelectionError("Select up to 80 sessions")
    const next = multi ? chosen ? ids.filter(id=>id!==s.id) : [...ids,s.id] :
      chosen && ids.length===1 ? [] : [s.id]
    batch(() => {
      if (metric() === "quota") setMetric("tokens")
      setRow(s.id)
      change(next.length ? {sessionIds:next, split:"session"} : {sessionIds:next})
    })
  }
  // Keep the entire period searchable, including sessions hidden in
  // a remainder on the graph. Changes are local until Apply.
  const [sessionDraft, setSessionDraft] = createSignal([])
  const sessionPicker = () => {
    if (!rows().length && !selectedIds().size) return
    setSessionDraft(filters().sessionIds)
    setPicker({key:"sessions",label:"Select sessions"})
  }
  const sessionOptions = () => {
    const ids = new Set(sessionDraft())
    return [
      {value:"@apply",title:ids.size ? "Apply selection · "+ids.size : "Show all sessions"},
      ...(ids.size ? [{value:"@clear", title:"Clear selection"}] : []),
      ...rows().map(s=>({ value:s.id, title:s.label ?? s.name,
        description:[sourceFor(s)?.label ?? usageScopes[s.source],usageLabel("engine",s.engine)].join(" · "),
        footer:ids.has(s.id) ? "✓ Selected" : value(s) }))
    ]
  }
  const applySessions = () => batch(()=>{
    const sessionIds = sessionDraft()
    setPicker()
    if (sessionIds.length && metric()==="quota") setMetric("tokens")
    change(sessionIds.length ? {sessionIds,split:"session"} : {sessionIds})
  })
  const chooseSession = id => {
    if (id==="@apply") return applySessions()
    if (id==="@clear") return setSessionDraft([])
    const ids = sessionDraft()
    if (ids.includes(id)) setSessionDraft(ids.filter(value=>value!==id))
    else if (ids.length<80) setSessionDraft([...ids,id])
  }
  const sourcePicker = () => {
    setSourceDraft(filters().sourceIds)
    setPicker({key:"source",label:"Activity source"})
  }
  const workspaceOptions = () => [
    ...Object.entries(usageScopes).map(([value, title]) => ({value, title})),
    {value:"@choose",title:"Choose workspaces…",description:"Compare a selection of machines and boxes"},
    ...sourceCatalog().filter(source => !source.aggregate).map(source => ({title:source.label,value:source.id})),
  ]
  const checkboxes = () => [
    {value:"@apply",title:sourceDraft().length ? "Apply selection · " + sourceDraft().length : "Show all sources"},
    ...sourceCatalog().filter(s=>!s.aggregate).map(s=>({value:s.id,title:s.label,footer:sourceDraft().includes(s.id)?"✓ Selected":""})),
  ]
  const changeSource = source => {
    if (source==="@choose") {
      const {source,sourceIds} = filters()
      setSourceDraft(sourceIds.length ? sourceIds : catalog().has(source) ? [source] : [])
      return setPicker({key:"sources",label:"Select workspaces"})
    }
    if (picker()?.key==="sources" && source!=="@apply") {
      const ids=sourceDraft()
      if (ids.includes(source)) setSourceDraft(ids.filter(id=>id!==source))
      else if (ids.length<48) setSourceDraft([...ids,source])
      return
    }
    batch(() => {
      change(source==="@apply" ? {source:"all",sourceIds:sourceDraft()} : {source,sourceIds:[]})
      setPicker()
    })
  }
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
      else if (/^[1-9]$/.test(e.name)) change({ range: rangeKeys[Number(e.name) - 1], offset: 0 })
      else if (e.name === "[" || e.sequence === "[") yearly() ? chooseYear(Math.max(1970,filters().year-1)) : period(filters().offset + 1)
      else if (e.name === "]" || e.sequence === "]") yearly() ? chooseYear(Math.min(new Date().getFullYear(),filters().year+1)) : period(filters().offset - 1)
      else if (comparing() && (e.name === "left" || e.name === "right")) moveCompare(offset() + (e.name==="left"?-1:1))
      else if (!yearly() && !comparing() && (e.name==="home" || e.name==="end")) {
        const first = e.name==="home"
        setPan(first ? data()?.viewport?.max ?? 0 : 0)
        setCursor(first ? 0 : Math.max(0,(data()?.bins.length ?? 1)-1))
      }
      else if (e.name === "left" || e.name === "right") moveCursor(e.name === "left" ? -1 : 1)
      else if (e.name === "up" || e.name === "k") move(-1)
      else if (e.name === "down" || e.name === "j") move(1)
      else if (e.name === "pagedown") move(capacity())
      else if (e.name === "pageup") move(-capacity())
      else if (e.name === "space" || e.sequence === " ") inspect(selected(),true)
      else if (e.name === "enter" || e.name === "return") inspect(selected())
      else if (e.name === "tab") chooseMetric(next(!yearly() && data()?.meters.length ? Object.keys(metrics) : ["tokens", "amount"], metric()))
      else if (e.name === "g" && !comparing() && !yearly() && metric() !== "quota") toggleCumulative()
      else if (e.name === "z" && !comparing() && !yearly()) toggleScale()
      else if (e.name === "v" && !yearly() && metric() !== "quota") toggleChart()
      else if (e.name === "y") e.shift && yearly() ? browseYears() : toggleYear()
      else if (e.name === "escape" && yearly()) backToGraph()
      else if (e.name === "b") toggleSplit()
      else if (e.name === "d") graphPicker("split")
      else if (e.name === "i" && !yearly() && !comparing()) graphPicker("interval")
      else if (e.name === "c") edit()
      else if (e.name === "m") cycleMeter()
      else if (e.name === "s") sourcePicker()
      else if (e.name === "t") sessionPicker()
      else if (e.name === "r") retry(n => n + 1)
      else if (e.name === "x") {
        if (metric() === "quota") setMetric("tokens")
        change({ ...allActivity, source: "all",sourceIds:[] })
      }
      else return false
      return true
    },
  })
  const wide = () => width() >= 74
  const roomy = () => width() >= 86
  const summary = s => {
    const n = width() >= 112 ? tokens : compact.format
    return [sourceFor(s)?.label ?? usageScopes[s.source], width() >= 65 && usageLabel("engine",s.engine), width() >= 96 && stamp(s.last, true, true),
      n(s.input) + " in", n(s.output) + " out", width() >= 52 && n(s.cached) + " cached",
      width() >= 72 && n(s.write) + " writes", width() >= 86 && n(s.subTokens) + " worker tokens"].filter(Boolean).join(" · ")
  }
  const value = row => metric() === "tokens" ? (width() < 68 ? compact.format(row.tokens) : tokens(row.tokens)) : money(row, width() < 68)
  const intervalLabel = () => {
    const requested = filters().interval
    const effective = data()?.interval ?? requested
    const prefix = width() >= 65 ? "Interval (i) " : "i "
    const fallback = effective !== requested && width() >= 48 ? usageIntervals[requested] + "→" : ""
    return prefix + fallback + usageIntervals[effective] + (barLimit() ? " ×" + pageSize() : "") + " ▾"
  }
  const shortcuts = () => selectionError() || (yearly() ?
    "y back to graph   [ ] year   ←→ day   ↑↓ session   Space select" :
    metric() === "quota" ? "d split  i interval  ←→ inspect  m plan  x clear  1–9 range" :
    width() >= 95 ? "↑↓ session  Space select  Enter focus  x clear  b session/workspace  v view  ←→ inspect  1–9 range" :
    width() >= 63 ? "Space select  Enter focus  x clear  b session  v view  ←→ inspect" :
    "Space select  x clear  d split  v view")
  return <box paddingLeft={2} paddingRight={2} paddingBottom={1}
    onMouseScroll={e => move(e.scroll?.direction === "up" ? -1 : 1)}>
    <Show when={editor()}>{times => <RangeEditor start={times().start} end={times().end}
      cancel={() => setEditor()} apply={patch => { change(patch); setEditor() }} />}</Show>
    <Show when={picker()} keyed>{field => <DialogSelect
      title={"Usage · " + field.label.toLowerCase()} current={filters()[field.key]}
      actions={field.key==="sessions" ? [{keybind:"ctrl+s",label:"Apply",requiresSelection:false,run:applySessions}] : []}
      footer={field.key==="sessions" ? <text fg={theme.secondary} wrapMode="none" truncate onMouseUp={applySessions}>
        {sessionDraft().length+"/80 · Enter toggles · Apply (Ctrl+S)"}
      </text> : field.key==="sources" ? <text fg={theme.textMuted} wrapMode="none" truncate>Toggle rows, then apply · up to 48 workspaces</text> :
        field.key==="interval" ? <text fg={theme.textMuted} wrapMode="none" truncate>Fits {count()} bars · Wheel over graph to browse dates</text> : undefined}
      options={field.key==="sessions"?sessionOptions():field.key==="source"?workspaceOptions():field.key==="sources"?checkboxes():["year","split","interval"].includes(field.key) ? field.options : [{title:field.label,value:""}, ...field.options.map(value=>({title:usageLabel(field.key,value),value}))]}
      onDismiss={()=>setPicker()} onSelect={option=>field.key === "sessions" ? chooseSession(option.value) : field.key === "year" ? chooseYear(option.value) :
        ["split","interval"].includes(field.key) ? chooseGraph(field.key,option.value) :
        ["source","sources"].includes(field.key) ? changeSource(option.value) : pickActivity(field.key,option.value)}
    />}</Show>
    <Show when={!editor() && !picker()}>
    <box flexDirection="row" gap={width()<50 ? 1 : 2} height={1}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} flexGrow={1} wrapMode="none" truncate>Usage history</text>
      <Show when={!yearly() && !comparing()}>
        <text fg={localScale() ? theme.primary : theme.secondary} flexShrink={0} onMouseUp={toggleScale}>
          {localScale() ? "[x]" : "[ ]"}{scaleLabel()}{!localScale() && width()>=86 ? " · Global" : ""}
        </text>
      </Show>
      <Show when={!yearly() && !comparing() && metric() !== "quota"}>
        <text fg={cumulative() ? theme.primary : theme.secondary} flexShrink={0} onMouseUp={toggleCumulative}>
          {cumulative() ? "[x]" : "[ ]"}{toggleLabel()}
        </text>
      </Show>
      <Show when={!yearly() && (filters().meter || data()?.meters.length)}>
        <text fg={theme.secondary} onMouseUp={cycleMeter} wrapMode="none" truncate>{width()<48 ? "Plan" : truncate(meter(), meterWidth())} ▾</text>
      </Show>
      <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc</text>
    </box>
    <box flexDirection="row" gap={1}>
      <For each={dimensions}>{d =>
        <text fg={filters()[d.key] ? theme.primary : data()?.[d.key + "s"].length ? theme.secondary : theme.textMuted} wrapMode="none" truncate
          onMouseUp={e => e.button === 2 ? cycleActivity(d.key) : browse(d)}>
          {d.shortcut + " " + truncate(usageLabel(d.key,filters()[d.key]) || d.label, Math.max(2, Math.floor((width() - 2) / 3) - 4)) + " ▾"}
        </text>
      }</For>
    </box>
    <box flexDirection="row" gap={width() >= 100 ? 2 : 1}>
      <Show when={yearly()} fallback={<>
        <For each={ranges}>{range => <text fg={filters().range === range ? theme.primary : theme.textMuted}
          backgroundColor={filters().range === range ? theme.backgroundElement : undefined}
          onMouseUp={() => change({range,offset:0})}>{width() >= 100 ? " " + range + " " : range}</text>}</For>
        <text fg={filters().range==="custom"?theme.primary:theme.secondary} onMouseUp={edit}>{width()>=68?"Custom (c)":width()<41?"(c)":"Custom"}</text>
        <Show when={filters().range !== "all" && width()>=50}>
          <text fg={theme.secondary} onMouseUp={() => period(filters().offset + 1)}>{width() >= 70 ? "[ Earlier" : "‹"}</text>
          <text fg={filters().offset ? theme.secondary : theme.textMuted} onMouseUp={() => period(filters().offset - 1)}>{width() >= 70 ? "Later ]" : "›"}</text>
          <text fg={theme.textMuted} onMouseUp={() => period(0)}>{filters().range === "custom" ? "Base" : filters().offset ? "Now" : "● Now"}</text>
        </Show>
      </>}>
        <text fg={theme.primary} onMouseUp={backToGraph}>‹ Back to graph (y)</text>
        <text fg={theme.secondary} onMouseUp={()=>chooseYear(Math.max(1970,filters().year-1))}>‹</text>
        <text fg={theme.secondary} onMouseUp={browseYears}>{filters().year} ▾</text>
        <text fg={theme.secondary} onMouseUp={()=>chooseYear(Math.min(new Date().getFullYear(),filters().year+1))}>›</text>
      </Show>
    </box>
    <box flexDirection="row" gap={wide() ? 3 : 1}>
      <For each={Object.keys(metrics)}>{key =>
        <Show when={key !== "quota" || !yearly() && (data()?.meters.length || filters().meter)}>
          <text flexShrink={0} fg={metric() === key ? theme.text : theme.textMuted} onMouseUp={() => chooseMetric(key)}>
            {width() < 48 ? "" : metric() === key ? "● " : "○ "}{width() < 40 && key === "quota" ? "%" : metrics[key]}
          </text>
        </Show>
      }</For>
      <Show when={!yearly() && !comparing()}>
        <text fg={theme.secondary} flexShrink={0} wrapMode="none" onMouseUp={()=>graphPicker("interval")}>{intervalLabel()}</text>
      </Show>
      <Show when={selectedIds().size}><text fg={theme.warning} wrapMode="none" truncate onMouseUp={() => change({sessionIds:[]})}>
        {selectedIds().size}{width()>=90 ? " selected · Show all" : width()>=66 ? " selected ×" : " ×"}
      </text></Show>
    </box>
    <box flexDirection="row" gap={1} height={1}>
      <text fg={theme.secondary} flexGrow={1} flexShrink={1} minWidth={0} wrapMode="none" truncate onMouseUp={sourcePicker}>
        {width() >= 83 ? "Source (s) · " : "s "}{width() < 48 && filters().source==="all" && !filters().sourceIds.length ? "All" : sourceLabel()} ▾
      </text>
      <text fg={theme.secondary} wrapMode="none" flexShrink={0} onMouseUp={()=>graphPicker("split")}>
        {width()>=54 ? "Split by (d) " : "d "}{usageSplits[filters().split]} ▾
      </text>
      <Show when={width() >= 105}>
        <For each={["session","provider","engine","model"]}>{key =>
          <text fg={filters().split === key ? theme.primary : theme.textMuted} flexShrink={0}
            onMouseUp={()=>chooseGraph("split",key)}>{usageSplits[key]}</text>
        }</For>
      </Show>
      <Show when={!yearly()}>
        <Show when={metric() !== "quota"}>
          <Show when={width()>=61} fallback={<text fg={theme.secondary} flexShrink={0} wrapMode="none" onMouseUp={toggleChart}>{width()<39?"v":comparing()?"Compare":"Stacked"} ▾</text>}>
            <text fg={!comparing()?theme.primary:theme.textMuted} flexShrink={0} onMouseUp={()=>setChartMode("stacked")}>Stacked</text>
            <text fg={comparing()?theme.primary:theme.textMuted} flexShrink={0} onMouseUp={()=>setChartMode("compare")}>Compare</text>
          </Show>
        </Show>
        <text fg={theme.secondary} flexShrink={0} onMouseUp={toggleYear}>{width()>=52?"Year (y)":"Year"}</text>
      </Show>
    </box>
    <Show when={!error()} fallback={<text fg={theme.error} onMouseUp={() => retry(n => n + 1)}>Retry (r) · {error()}</text>}>
      <Show when={data()} fallback={<text fg={theme.textMuted}>Loading usage…</text>}>
        {d => <>
          <text fg={theme.textMuted} wrapMode="none" truncate>
            <Show when={metric() === "quota"} fallback={<span style={{fg: theme.text}}>
              {value(d().total)}{metric() === "tokens" ? " tokens" : " estimated"}
            </span>}>
              <span style={{fg:theme.text}}>Shared account · % used</span>
              <Show when={width()>=44}>{"  ~ estimate · ↻ reset"}</Show>
            </Show>
            <Show when={!yearly() && width()>=58}>{"    " + stamp(d().start,true,true) + " – " + stamp(d().end,true,true)}</Show>
          </text>
          <Show when={metric() !== "quota" && !comparing() && (!yearly() || screen().height>=28)}>
            <SourceLegend width={width()} limit={compactHeight()?1:2} condensed={compactHeight()} sources={series()} value={source => value(usageSourceValue(d(), source))} />
          </Show>
          <box onMouseScroll={scrollGraph}>
            <Show when={d().year} fallback={
              <Show when={comparing()} fallback={<Chart data={d()} sources={series()} localScale={localScale()} pan={panGraph} mode="stacked" compact={compactHeight()} cumulative={metric() !== "quota" && cumulative()}
                index={index()} select={setCursor} height={height()} width={width()} metric={metric()} />}>
                <Compare data={d()} sources={series()} metric={metric()} height={height()} width={width()} offset={offset()} move={moveCompare} />
              </Show>
            }>
              <Calendar data={d()} compact={compactHeight()} sources={series()} index={index()} select={setCursor} width={width()} metric={metric()} />
            </Show>
          </box>
          <Show when={!yearly() || screen().height>=24}><box flexDirection="row">
            <text fg={rows().length ? theme.secondary : theme.textMuted} flexGrow={1} wrapMode="none" truncate onMouseUp={sessionPicker}>
              Sessions (t) ▾ {rows().length ? current() + 1 + "/" + rows().length : "· none in this period"}
              {rows().length && width() >= 58 ? width() >= 76 ? " · Space select" : " · Space select" : ""}
              {d().total.partial ? "   * partial prices" : ""}
            </text>
            <Show when={rows().length}>
              <text fg={theme.textMuted} width={wide() ? 32 : 20}>{wide() ? "Source        Tokens      API ~$" : "  Tokens      API ~$"}</text>
            </Show>
          </box>
          <For each={rows().slice(first(), first() + capacity())}>{s =>
            <box flexDirection="row" backgroundColor={selected()?.id === s.id ? theme.backgroundElement : undefined}
              onMouseUp={event => inspect(s,event.button===2 || event.modifiers?.ctrl)}>
              <text fg={sessionColors().get(s.id) ?? sourceFor(s)?.color ?? theme.textMuted} width={4}
                onMouseUp={event=>{event.stopPropagation();inspect(s,true)}}>{selectedIds().has(s.id) ? "[✓] " : "[ ] "}</text>
              <text fg={theme.text} marginRight={1} flexGrow={1} flexShrink={1} truncate wrapMode="none">{s.id === here() ? "● " : ""}{s.label ?? s.name}</text>
              <Show when={width()>=54}><text width={12} fg={sourceFor(s)?.color ?? theme.textMuted} wrapMode="none" truncate>{sourceFor(s)?.name ?? usageScopes[s.source]}</text></Show>
              <text fg={theme.text} width={20} wrapMode="none">{compact.format(s.tokens).padStart(8) + money(s, true).padStart(12)}</text>
            </box>
          }</For>
          <Show when={!compactHeight() && selected()}>{s => <text fg={theme.textMuted} wrapMode="none" truncate>
            {summary(s())}
          </text>}</Show></Show>
        </>}
      </Show>
    </Show>
    <text fg={theme.textMuted} wrapMode="none" truncate>
      {shortcuts()}
    </text>
    </Show>
  </box>
}
