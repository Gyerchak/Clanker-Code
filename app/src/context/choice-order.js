export function moveChoice(list, from, to) {
  if (from === to || !list.includes(from) || !list.includes(to)) return list
  const result = list.filter(item => item !== from)
  result.splice(list.indexOf(to), 0, from)
  return result
}

// Keep fixed controls and inactive results in their original relative order.
// Run after filtering so a fuzzy match score cannot hide the saved order.
export function orderedChoices(options, order) {
  if (!Array.isArray(order) || !order.length) return options
  const rank = new Map(order.map((value, i) => [value, i]))
  const selected = [], other = []
  for (const option of options) {
    if (!rank.has(option.value)) other.push(option)
    else selected.push({ ...option, category: "Selected", position: rank.get(option.value) + 1 })
  }
  selected.sort((a, b) => a.position - b.position)
  return [...selected, ...other]
}
