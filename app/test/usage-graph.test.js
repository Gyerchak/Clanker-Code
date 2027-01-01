import assert from "node:assert/strict"
import {test} from "node:test"
import {stackedColumn} from "../src/component/usage-column.js"
import {usageSegments, usageSegmentShare, usageBins, usagePeak, usageSeries, usageSources, usageSourceValue, visibleUsageSources} from "../phone/usagebins.js"

const sources = [
  {id: "local", kind: "clanker", name: "Clanker-Code", machineId: "workstation", machine: "Workstation", local: true},
  {id: "first", kind: "box", name: "Studio", machineId: "workstation", machine: "Workstation", local: true},
  {id: "second", kind: "box", name: "Studio", machineId: "laptop", machine: "Laptop", local: false},
]
const amount = (tokens, partial = false) => ({tokens, amount: tokens / 4000, partial})
const bins = [
  {start: 0, end: 100, clanker: amount(8), box: amount(10), quota: 40,
    bySource: {local: amount(8), first: amount(10)}},
  {start: 100, end: 200, clanker: amount(2), box: amount(41), quota: 2, reset: true,
    bySource: {local: amount(2), second: amount(41, true)}},
  {start: 200, end: 300, clanker: amount(0), box: amount(0), quota: null},
]

test("usage charts name same-named boxes by machine and keep colors across scope and ordering", () => {
  const series = usageSources({sources})
  const reversed = usageSources({sources: [...sources].reverse()})
  assert.deepEqual(series.map(source => source.label), ["Clanker-Code · Workstation", "Studio · Workstation", "Studio · Laptop"])
  assert.equal(new Set(series.map(source => source.color)).size, 3)
  assert.deepEqual(series.map(source => source.color), reversed.reverse().map(source => source.color))
  assert.deepEqual(visibleUsageSources(series, "box").map(source => source.id), ["first", "second"])
  assert.deepEqual(visibleUsageSources(series, "second"), [series[2]])
  assert.deepEqual(visibleUsageSources(series, "all"), series)
  const many = usageSources({sources: Array.from({length: 80}, (_, i) => ({id: "box-" + i, kind: "box", name: "Box " + i}))})
  assert.equal(new Set(many.map(source => source.color)).size, many.length)
})

test("each series stays on the common time axis through sparse monthly, cumulative and legacy data", () => {
  const series = usageSources({sources})
  const accumulated = usageBins(bins, "tokens", true)
  assert.deepEqual(accumulated.map(bin => [bin.start, bin.end, bin.quota, bin.reset]),
    [[0, 100, 40, undefined], [100, 200, 2, true], [200, 300, null, undefined]])
  assert.equal(usageBins(bins, "quota", true), bins)
  assert.equal(usageSourceValue(bins[0], series[2]).tokens, 0)
  assert.equal(usageSourceValue(accumulated[2], series[1]).tokens, 10)
  assert.deepEqual(usageSourceValue(accumulated[2], series[2]), amount(41, true))
  assert.equal(usagePeak(bins, series, "tokens", "stacked"), 43)
  assert.equal(usagePeak(bins, series, "tokens", "line"), 41)
  assert.equal(usagePeak(bins, series, "tokens", "grouped"), 41)
  assert.equal(usagePeak(accumulated, series, "tokens", "stacked"), 61)
  assert.equal(usageSourceValue(accumulated[2], usageSources({})[0]).tokens, 10)
})

test("session labels disambiguate equal titles and keep contrasting shades when usage ranks change", () => {
  const sessionSeries = ["aaaa1","aaaa2","aaaa3"].map(id=>({id,sourceId:"first",name:"Build"}))
  const series = usageSeries({sources,split:"session",sessionSeries})
  assert.equal(new Set(series.map(item => item.color)).size,3)
  assert.equal(new Set(series.map(item => item.label)).size,3)
  assert.ok(series.every(item => item.label.includes("Studio · Workstation")))
  assert.deepEqual(usageSeries({sources,split:"session",sessionSeries:[...sessionSeries].reverse()}).reverse(),series)
  assert.equal(new Set(series.map(item => item.sourceColor)).size,1)
})

test("visible segments retain session colors and exact cumulative and partial values", () => {
  const sessionSeries = ["one","two","three"].map(id=>({id,sourceId:"first",name:id}))
  const data = {sources, split:"session", sessionSeries}
  const series = usageSeries(data)
  const [bin] = usageBins([{bySession:{one:amount(3),two:amount(6,true)}}], "amount", true, {bySession:{one:amount(1)}})
  const parts = usageSegments(data, bin, series, "amount")
  assert.deepEqual(parts.map(p=>[p.sessionId,p.color,p.value,p.row.partial]), [
    ["one", series[0].color, .001, false], ["two", series[1].color, .0015, true],
  ])
  assert.equal(usageSegmentShare(parts,parts[0]),"40%")
  assert.deepEqual(usageSegments(data,{},series,"tokens"),[])
})

test("quota and category segments identify contributions, unallocated shares and missing readings", () => {
  const data = {split:"model", groupSeries:[{id:"g",name:"Small"}]}
  const series = usageSeries(data)
  const bin = {byGroup:{g:amount(4)},quota:7,quotaSplit:{byGroup:{g:5}}}
  const [model] = usageSegments(data,bin,series,"tokens")
  assert.equal(model.label,"Small")
  assert.deepEqual(usageSegments(data,bin,series,"quota").map(p=>[p.label,p.value,p.color]),
    [["Unallocated",2,"#8793a7"],["Small",5,model.color]])
  assert.equal(usageSegments(data,{quota:4},series,"quota")[0].reading,true)
  assert.deepEqual(usageSegments(data,{quota:null},series,"quota"),[])
})

test("terminal hits match colored cells at boundaries and in sub-cell stacks", () => {
  const parts = [{value:3},{value:1}]
  const [top,bottom] = stackedColumn(parts,4,2,2)
  assert.deepEqual(top.map(mark=>mark.part),parts)
  assert.deepEqual(bottom,[{part:parts[0],cells:2,glyph:"█"}])
  const [empty,small] = stackedColumn(parts,16,2,4)
  assert.deepEqual(empty,[])
  assert.deepEqual(small.map(mark=>[mark.part,mark.cells,mark.glyph]),[[parts[0],3,"▄"],[parts[1],1,"▄"]])
  assert.deepEqual(stackedColumn([],0,2,2),[[],[]])
  const crowded = stackedColumn(Array.from({length:80},()=>({value:1})),80,2,2)
  assert.ok(crowded.every(row=>row.reduce((sum,mark)=>sum+mark.cells,0)===2))
})
