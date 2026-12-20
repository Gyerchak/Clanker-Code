// Browse by family, or search through every style without visiting each group.
const normalize = text => String(text ?? "").toLowerCase().normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/[^\p{L}\p{N}]+/gu, " ").trim()
const aliases = new Map([
  ["My Little Pony", "mlp"], ["Star Stable Online", "sso"], ["Runeterra", "league of legends lol"],
  ["League Worlds", "league of legends lol worlds anthem"], ["Arcane", "league of legends lol"],
  ["Virtual music", "vocaloid"], ["lucamaxxim", "lucamaxiim lucamaxim luca maxim"],
  ["Andes", "inca incan inka"], ["Political art history", "communist art"],
  ["Avatar", "legend of aang"], ["Tarot", "tarrot"],
  ["Heroes III", "heroes of might and magic homm3"],
  ["Heroes V", "heroes of might and magic homm5"],
  ["Middle-earth", "lord of the rings lotr tolkien middle earth"],
])
// Fold game shorthand before matching individual words. In particular,
// a search for Heroes V must not match a Heroes III entry containing a V.
const gameKey = input => normalize(input)
  .replace(/\b(?:heroes(?: (?:of )?might (?:and )?magic)?|homm) ?(?:iii|3)\b/g, "homm3")
  .replace(/\b(?:heroes(?: (?:of )?might (?:and )?magic)?|homm) ?(?:v|5)\b/g, "homm5")
  .replace(/\b(?:gta|grand theft auto) ?(?:vi|6)\b/g, "gta6")
  .replace(/\bwarcraft (?:iii|3)\b/g, "warcraft 3")
  .replace(/\bgothic ii\b/g, "gothic 2")
  .replace(/\b(?:team fortres{1,2}|tf) ?2\b/g, "team fortress 2")
  .replace(/\brdr ?([12])\b/g, "red dead redemption $1")
  .replace(/\bme ?([23])\b/g, "mass effect $1")
  .replace(/\bnfs\b/g, "need for speed")
  .replace(/\bhota\b/g, "horn of the abyss")
  .replace(/\bwow\b/g, "world of warcraft")
  .replace(/\bddlc\b/g, "doki doki literature club")
  .replace(/\bwalley\b/g, "valley")
  .replace(/\batilla\b/g, "attila")
  .replace(/\bred ded\b/g, "red dead")
const queryKey = input => gameKey(input)
  .replace(/\bcyberpunk (?:netflix series|anime)\b/g, "cyberpunk edgerunners")
  .replace(/\bbattlefield 1 animations\b/g, "battlefield 1 animation")
  .replace(/\bbf1\b/g, "battlefield 1")
  .replace(/\bwc3\b/g, "warcraft 3")
  .replace(/\b(?:fnv|fallout nv)\b/g, "fallout new vegas")
  .replace(/\bfallout tv\b/g, "fallout prime video")
  .replace(/\bneedy girl overdose\b/g, "needy streamer overload")
  .replace(/\bseason (\d+)\b/g, "s$1")
  .replace(/\b(?:sindbad|sinbad)\b/g, "sindbad")
  .replace(/\bkasae\b/g, "kasane")
  .replace(/\bhelssing\b/g, "helsing")
  .replace(/\bheavens\b/g, "havens")
  .replace(/\bjojos\b/g, "jojo")
  .replace(/\bbizzare\b/g, "bizarre")
  .replace(/\blo[n]+ey\b/g, "looney")
  .replace(/\bjohny\b/g, "johnny")
  .replace(/\bjohnny quest\b/g, "jonny quest")
  .replace(/\bsamruai\b/g, "samurai")
  .replace(/\btransilvania\b/g, "transylvania")
  .replace(/\b(?:and|the)\b/g, " ").trim()
export const familyOf = item => item.category || "Creative thinking"

export function indexStyles(items) {
  const groups = new Map()
  const bySlug = new Map()
  const search = []
  for (const item of items) {
    const group = familyOf(item)
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push(item)
    bySlug.set(item.slug, item)
    const title = normalize(item.title)
    const text = normalize([item.title, group, item.slug, item.summary, aliases.get(group), gameKey(item.title)].join(" "))
    search.push({ item, title, text, compact: text.replaceAll(" ", "") })
  }
  const names = [...groups.keys()].sort((a, b) => a.localeCompare(b))
  function rows(query, chosen, group) {
    const key = queryKey(query)
    if (key) {
      const words = key.split(/\s+/)
      return search.filter(row => words.every(word => row.text.includes(word) || row.compact.includes(word)))
        .sort((a, b) => rank(a.title, key) - rank(b.title, key))
        .map(row => row.item)
    }
    if (group) return groups.get(group) ?? []
    return [
      ...chosen.map(slug => bySlug.get(slug)).filter(Boolean),
      ...names.map(name => ({
        family: name, count: groups.get(name).length,
        example: groups.get(name).slice(0, 2).map(item => item.title).join(" · "),
      })),
    ]
  }
  return { rows, bySlug }
}

function rank(title, key) {
  return title === key ? 0 : title.startsWith(key) ? 1 : title.includes(key) ? 2 : 3
}
