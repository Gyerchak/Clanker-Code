// The archive supplies a dense, filtered series, including empty intervals.
// Keep the original bounds and quota snapshots for cursor and reset markers.
export function usageBins(bins, metric, cumulative) {
  if (!cumulative || metric === "quota") return bins
  const running = () => {
    let tokens = 0, amount = 0, partial = false
    return row => {
      tokens += row.tokens
      amount += row.amount
      partial ||= row.partial
      return { tokens, amount, partial }
    }
  }
  const acode = running(), box = running()
  return bins.map(b => ({ ...b, acode: acode(b.acode), box: box(b.box) }))
}
