export const usageSplits = {
  source:"Workspace", session:"Session", provider:"Provider", engine:"Harness", model:"Model",
  machine:"Machine", role:"Agent role", tokens:"Token type", total:"Total",
}
export const usageIntervals = { auto:"Auto", hour:"Hour", day:"Day", week:"Week", month:"Month" }

// The archive supplies a dense, filtered series, including empty intervals.
// Keep the original bounds and quota snapshots for cursor and reset markers.
export function usageBins(bins, metric, cumulative, before) {
  if (!cumulative || metric === "quota") return bins
  const running = (seed = emptyUsage) => {
    let tokens = seed.tokens, amount = seed.amount, partial = !!seed.partial
    return (row = emptyUsage) => {
      tokens += row.tokens ?? 0
      amount += row.amount ?? 0
      partial ||= Boolean(row.partial)
      return { tokens, amount, partial }
    }
  }
  // A page is a view into the selected period. Carry earlier activity into
  // its first column, including series with no events on this page.
  const clanker = running(before?.clanker), box = running(before?.box)
  const init = rows => new Map(Object.entries(rows ?? {}).map(([id,row])=>[id,running(row)]))
  const sources = init(before?.bySource), sessions = init(before?.bySession), groups = init(before?.byGroup)
  function roll(series, rows) {
    for (const id of Object.keys(rows ?? {})) if (!series.has(id)) series.set(id, running())
    if (series.size) return Object.fromEntries([...series].map(([id, add]) => [id, add(ownRow(rows, id))]))
  }
  return bins.map(b => {
    const bySource = roll(sources, b.bySource), bySession = roll(sessions, b.bySession), byGroup = roll(groups, b.byGroup)
    return { ...b, clanker: clanker(b.clanker), box: box(b.box),
      ...(bySource && {bySource}), ...(bySession && {bySession}), ...(byGroup && {byGroup}) }
  })
}

const emptyUsage = {tokens: 0, amount: 0, partial: false, input: 0, output: 0, cached: 0, write: 0, subTokens: 0}
const ownRow = (rows, key) => rows && Object.hasOwn(rows, key) ? rows[key] : undefined
export function usageLabel(key, value) {
  if (key === "engine" && value === "clanker") return "Clanker-Code"
  return key === "model" ? value.replace(/^clanker[/]/, "Clanker-Code/") : value
}
export const usageScopes = {all: "All sources", clanker: "Clanker-Code", box: "All boxes"}
const palette = ["#4c94e8", "#db784f", "#35a985", "#af78d4", "#c79b33", "#d3658a", "#28a2b5", "#839b44",
  "#dc683c", "#9e88ee", "#349784", "#c268b7", "#5a9ed2", "#b48735", "#477bb4", "#dd897c"]

function hash(text) {
  let value = 2166136261
  for (const character of text) value = Math.imul(value ^ character.codePointAt(0), 16777619)
  return value >>> 0
}

export function usageSources(data) {
  if (!data?.sources?.length) return [
    {id: "clanker", kind: "clanker", name: "Clanker-Code", label: "Clanker-Code", color: palette[0], aggregate: true},
    {id: "box", kind: "box", name: "Clanker-Box", label: "Clanker-Box", color: palette[3], aggregate: true},
  ]
  const taken = new Set()
  const colors = new Map()
  // Give local Clanker-Code the first blue. Use contrasting hues before
  // repeating a color family, independent of filters or result ordering.
  const order = item => !item.local ? 2 : item.kind === "clanker" ? 0 : 1
  for (const source of [...data.sources].sort((a, b) => order(a)-order(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const seed = hash((source.machineId ?? "") + "\0" + source.id)
    const color = seriesColor(taken, seed)
    colors.set(source.id, color)
    taken.add(color)
  }
  const label = source => [source.name, source.machine ?? source.machineId].filter(Boolean).join(" · ") || source.kind
  const counts = new Map()
  for (const source of data.sources) counts.set(label(source), 1 + (counts.get(label(source)) ?? 0))
  return data.sources.map(source => ({
    ...source, color: colors.get(source.id),
    label: label(source) + (counts.get(label(source)) > 1 ? " · " + hash(source.id).toString(16).slice(-5) : ""),
  }))
}

export function visibleUsageSources(sources, scope) {
  return sources.filter(source => !scope || scope === "all" || source.kind === scope || source.id === scope)
}

// Each segment has a workspace owner. Keep its name and swatch available
// even when several sessions from the same box share a stack.
export function usageSeries(data) {
  if (data.groupSeries) {
    const labels = new Map()
    for (const {name} of data.groupSeries) labels.set(name, (labels.get(name) ?? 0)+1)
    const used = new Set()
    const colors = new Map()
    // Rank can change between periods. Resolve clashes in ID order.
    for (const {id, slot, other} of [...data.groupSeries].sort((a,b)=>a.id.localeCompare(b.id))) {
      let index = slot ?? hash(id)
      while (used.has(index % palette.length) && used.size < palette.length) index++
      used.add(index % palette.length)
      colors.set(id,other ? "#8793a7" : palette[index % palette.length])
    }
    return data.groupSeries.map(item => {
      const label = labels.get(item.name)>1 ? item.name+" · "+hash(item.id).toString(16).slice(-5) : item.name
      return {...item, label, name:label, group:true, color:colors.get(item.id)}
    })
  }
  const sources = visibleUsageSources(usageSources(data), data.source)
    .filter(s => !data.sourceIds?.length || data.sourceIds.includes(s.id))
  if (data.split !== "session" || !data.sessionSeries) {
    const active = sources.filter(s => s.aggregate || ownRow(data.bySource, s.id))
    return active.length ? active : sources
  }
  const colors = usageSessionColors(data)
  const groups = new Map(sources.map(s => [s.id, []]))
  for (const session of data.sessionSeries) groups.get(session.sourceId)?.push(session)
  return sources.flatMap(source => {
    const group = groups.get(source.id)
    const counts = new Map()
    for (const {name} of group) counts.set(name, 1 + (counts.get(name) ?? 0))
    return group.map(item => {
      const suffix = counts.get(item.name) > 1 ? " · " + item.id.slice(-5) : ""
      const name = item.label ?? item.name + suffix
      const color = colors.get(item.id) ?? source.color
      return {...item, name, kind:source.kind, sessionId:item.other ? undefined : item.id,
        sourceLabel:source.label, sourceColor:source.color, color, label:name + " · " + source.label}
    })
  })
}

function seriesColor(taken, seed) {
  let color = palette[taken.size]
  while (!color || taken.has(color)) {
    color = "#" + ((seed & 0x7f7f7f) | 0x808080).toString(16).padStart(6, "0")
    seed = (seed + 0x9e3779b9) >>> 0
  }
  return color
}

// Use distinct hues, including for chats from one workspace. Build from the
// unfiltered picker so checking a neighbor or panning doesn't recolor a series.
const sessionPalettes = new WeakMap()
export function usageSessionColors(data) {
  const rows = data?.sessions ?? data?.sessionSeries
  if (!rows) return new Map()
  if (sessionPalettes.has(rows)) return sessionPalettes.get(rows)
  const taken = new Set(), colors = new Map()
  for (const id of rows.map(row=>row.id).sort()) {
    const color = seriesColor(taken, hash(id))
    colors.set(id,color)
    taken.add(color)
  }
  sessionPalettes.set(rows,colors)
  return colors
}

export function usageSourceValue(row, source) {
  const values = source.group ? row.byGroup : source.sourceId ? row.bySession : row.bySource
  return (source.aggregate ? row[source.id] : ownRow(values, source.id)) ?? emptyUsage
}

export function usagePeak(bins, sources, metric, mode) {
  return bins.reduce((peak, bin) => {
    const values = sources.map(source => usageSourceValue(bin, source)[metric] || 0)
    return Math.max(peak, mode === "stacked" ? values.reduce((total, value) => total + value, 0) : Math.max(0, ...values))
  }, 0)
}

// Both clients pass the displayed, optionally accumulated columns. The
// fixed scale uses all recorded workspaces for the same unit of time.
export function usageScalePeak(data, bins, sources, metric, mode, local = true, cumulative = false) {
  if (metric === "quota") return local ? bins.reduce((n,b)=>Math.max(n,b.quota ?? 0),0) : 100
  const visible = usagePeak(bins, sources, metric, mode)
  if (local) return visible
  const global = cumulative ? data.globalTotal : data.globalPeak
  return Math.max(visible, global?.[metric] ?? 0)
}

export function calendarCells(bins, metric) {
  const first = new Date(bins[0]?.date + "T00:00:00Z").getUTCDay() || 0
  const peak = bins.reduce((top,bin)=>Math.max(top,bin.clanker[metric]+bin.box[metric]),0)
  return bins.map((bin,index)=>{
    const column = first+index
    const value = bin.clanker[metric]+bin.box[metric]
    return {bin,index,week:Math.floor(column/7),day:column%7,
      level:value>0 ? Math.max(1,Math.ceil(4*Math.sqrt(value/peak))) : 0}
  })
}

export function quotaSources(data, bin) {
  const split = bin?.quotaSplit
  if (!split) return []
  const grouped = data.split && !["source","tokens","total"].includes(data.split)
  const values = grouped ? split.byGroup : split.bySource
  const sources = (grouped ? usageSeries(data) : usageSources(data)).flatMap(source=>{
    const value = values?.[source.id]
    return value>0 ? [{...source,value,estimated:true}] : []
  })
  const unallocated = grouped ? bin.quota - sources.reduce((sum,row)=>sum+row.value,0) : split.unallocated
  if (unallocated>1e-9) sources.unshift({value:unallocated,color:"#8793a7",label:"Unallocated",estimated:false})
  return sources
}

// Keep the visible stack, hit targets and keyboard order identical. Aggregate
// quota readings have no attributable series, including the Total split.
export function usageSegments(data, bin, series, metric) {
  if (metric === "quota") {
    if (!(bin.quota > 0)) return []
    const parts = quotaSources(data, bin)
    if (parts.length) return parts
    return [{label:"Account", color:bin.estimated ? "#dbaf55" : "#a88fe9",
      value:bin.quota, estimated:bin.estimated, reading:true}]
  }
  return series.flatMap(source => {
    const row = usageSourceValue(bin, source)
    return row[metric] > 0 ? [{...source, value:row[metric], row}] : []
  })
}

export function usageSegmentShare(parts, part) {
  const total = parts.reduce((sum, item) => sum + item.value, 0)
  const percent = 100 * part.value / total
  return percent < .1 ? "<0.1%" : Number(percent.toFixed(1)) + "%"
}
