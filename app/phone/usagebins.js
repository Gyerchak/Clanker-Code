// The archive supplies a dense, filtered series, including empty intervals.
// Keep the original bounds and quota snapshots for cursor and reset markers.
export function usageBins(bins, metric, cumulative) {
  if (!cumulative || metric === "quota") return bins
  const running = () => {
    let tokens = 0, amount = 0, partial = false
    return (row = emptyUsage) => {
      tokens += row.tokens ?? 0
      amount += row.amount ?? 0
      partial ||= Boolean(row.partial)
      return { tokens, amount, partial }
    }
  }
  const acode = running(), box = running()
  const series = new Map()
  return bins.map(b => {
    for (const id of Object.keys(b.bySource ?? {})) {
      if (!series.has(id)) series.set(id, running())
    }
    return { ...b, acode: acode(b.acode), box: box(b.box),
      ...(series.size ? {bySource: Object.fromEntries([...series].map(([id, add]) => [id, add(ownRow(b.bySource, id))]))} : {}) }
  })
}

const emptyUsage = {tokens: 0, amount: 0, partial: false, input: 0, output: 0, cached: 0, write: 0, subTokens: 0}
const ownRow = (rows, key) => rows && Object.hasOwn(rows, key) ? rows[key] : undefined
export const usageScopes = {all: "All sources", acode: "Clanker-Code", box: "All boxes"}
const palette = ["#4c94e8", "#db784f", "#35a985", "#af78d4", "#c79b33", "#d3658a", "#28a2b5", "#839b44",
  "#dc683c", "#9e88ee", "#349784", "#c268b7", "#5a9ed2", "#b48735", "#477bb4", "#dd897c"]

function hash(text) {
  let value = 2166136261
  for (const character of text) value = Math.imul(value ^ character.codePointAt(0), 16777619)
  return value >>> 0
}

export function usageSources(data) {
  if (!data?.sources?.length) return [
    {id: "acode", kind: "acode", name: "Clanker-Code", label: "Clanker-Code", color: palette[0], aggregate: true},
    {id: "box", kind: "box", name: "Clanker-Box", label: "Clanker-Box", color: palette[3], aggregate: true},
  ]
  const used = new Set()
  const taken = new Set()
  const colors = new Map()
  for (const source of [...data.sources].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const seed = hash((source.machineId ?? "") + "\0" + source.id)
    let slot = seed % palette.length
    while (used.size < palette.length && used.has(slot)) slot = (slot + 1) % palette.length
    let color = palette[slot]
    if (used.size === palette.length) {
      let candidate = seed
      do {
        color = "#" + ((candidate & 0x7f7f7f) | 0x808080).toString(16).padStart(6, "0")
        candidate = (candidate + 0x9e3779b9) >>> 0
      } while (taken.has(color))
    }
    colors.set(source.id, color)
    taken.add(color)
    used.add(slot)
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

export function usageSourceValue(row, source) {
  return (source.aggregate ? row[source.id] : ownRow(row.bySource, source.id)) ?? emptyUsage
}

export function usagePeak(bins, sources, metric, mode) {
  return bins.reduce((peak, bin) => {
    const values = sources.map(source => usageSourceValue(bin, source)[metric] || 0)
    return Math.max(peak, mode === "stacked" ? values.reduce((total, value) => total + value, 0) : Math.max(0, ...values))
  }, 0)
}

export function calendarCells(bins, metric) {
  const first = new Date(bins[0]?.date + "T00:00:00Z").getUTCDay() || 0
  const peak = bins.reduce((top,bin)=>Math.max(top,bin.acode[metric]+bin.box[metric]),0)
  return bins.map((bin,index)=>{
    const column = first+index
    const value = bin.acode[metric]+bin.box[metric]
    return {bin,index,week:Math.floor(column/7),day:column%7,
      level:value>0 ? Math.max(1,Math.ceil(4*Math.sqrt(value/peak))) : 0}
  })
}

export function quotaSources(data, bin) {
  const split = bin?.quotaSplit
  if (!split) return []
  const sources = usageSources(data).flatMap(source=>{
    const value = split.bySource[source.id]
    return value>0 ? [{...source,value,estimated:true}] : []
  })
  if (split.unallocated>0) sources.unshift({value:split.unallocated,color:"#8793a7",label:"Unallocated",estimated:false})
  return sources
}
