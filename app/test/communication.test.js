import test from "node:test"
import assert from "node:assert/strict"
import {
  addCollection, collections, communicationBody, communicationPrompt, communicationSettings,
  cycleDisplay, dictionaryLanguages, displayEntry, editCollection, editEntry, moveChoice, toggleChoice,
} from "../src/context/communication.js"

const body = communication => communicationBody({ communication })
const defaults = () => communicationSettings({})

test("chat styling and all communication preferences are opt-in", () => {
  assert.equal(communicationPrompt({}), undefined)
  assert.equal(body(defaults()), "")
  assert.equal(defaults().answers.on, false)
  assert.equal(defaults().display, "English")
  assert.equal(body({ answers: { languages: ["Polish"], level: "only" } }), "")
  assert.equal(communicationPrompt({ preferencesPaused: true, communication: {
    dictionary: ["physics"], expressions: ["caps"], answers: { on: true, level: "only" },
  } }), undefined)
})

test("display cycling and secondary language edits cost no additional prompt tokens", () => {
  const selected = { ...defaults(), dictionary: ["software"], languages: ["English", "Turkish", "Polish"] }
  const original = body({ dictionary: ["software"] })
  assert.equal(body(selected), original)
  let current = selected
  for (const language of ["Turkish", "Polish", "English"]) {
    current = cycleDisplay(current)
    assert.equal(current.display, language)
    assert.equal(body(current), original)
  }
  const translated = body({ ...selected, includeLanguages: true })
  assert.ok(translated.includes("idempotans") && translated.includes("idempotencja"))
  assert.ok(translated.indexOf("idempotence") < translated.indexOf("idempotans"))
  assert.ok(translated.indexOf("idempotans") < translated.indexOf("idempotencja"))
  assert.doesNotMatch(original, /idempotans|idempotencja/)
  assert.match(original, /Repeating it has no extra effect/)
  assert.doesNotMatch(body({ ...selected, simplified: false }), /Repeating it has no extra effect/)
  assert.doesNotMatch(original, /frequency|latency|variance/)
})

test("IT and science dictionaries contain complete localized entries", () => {
  const dictionaries = collections(defaults(), "dictionary")
  for (const category of ["IT", "Science"]) assert.ok(dictionaries.filter(d => d.name.startsWith(category)).length >= 2)
  for (const item of dictionaries) {
    assert.ok(item.entries.length >= 3)
    for (const entry of item.entries) for (const language of dictionaryLanguages) {
      assert.equal(entry[language].length, 3)
      assert.ok(entry[language].every(Boolean))
      assert.equal(displayEntry(entry, language), entry[language])
    }
  }
})

test("built-ins cannot be changed and copies retain independent translations", () => {
  const original = collections(defaults(), "dictionary")[0]
  assert.throws(() => editCollection(defaults(), "dictionary", original.id), /custom/)
  assert.throws(() => editEntry(defaults(), "dictionary", original.id, 0), /unavailable/)
  let s = addCollection(defaults(), "dictionary", "My copy", original.id)
  const copy = s.customDictionaries.at(-1)
  s = editEntry(s, "dictionary", copy.id, 0, ["One", "First", "Start"])
  s = editCollection(s, "dictionary", copy.id, { name: "Renamed" })
  const changed = s.customDictionaries[0]
  assert.equal(changed.name, "Renamed")
  assert.deepEqual(changed.entries[0].English, ["One", "First", "Start"])
  assert.deepEqual(changed.entries[0].Polish, original.entries[0].Polish)
  assert.deepEqual(copy.entries[0], original.entries[0])
  assert.equal(body(s), "")
  s = { ...s, dictionary: [copy.id] }
  assert.match(body(s), /One — First · Start/)
  s = editEntry(s, "dictionary", copy.id, 0)
  assert.doesNotMatch(body(s), /One — First/)
  s = editCollection(s, "dictionary", copy.id)
  assert.equal(body(s), "")
  assert.deepEqual(s.dictionary, [])
  assert.deepEqual(collections(s, "dictionary")[0], original)
})

test("a custom dictionary can start in a secondary language and acquire translations", () => {
  let s = addCollection(defaults(), "dictionary", "Own dictionary #1")
  const id = s.customDictionaries[0].id
  s = { ...s, dictionary: [id] }
  s = editEntry(s, "dictionary", id, 0, ["mysz", "urządzenie"], "Polish")
  assert.match(body(s), /mysz — urządzenie/)
  s = editEntry(s, "dictionary", id, 0, ["mouse", "input device"], "English")
  assert.doesNotMatch(body(s), /mysz/)
  assert.match(body(s), /mouse — input device/)
  assert.throws(() => editEntry(s, "dictionary", id, 1, ["", ""]), /required/)
})

test("literal custom codes, emoticons, punctuation and capital letters remain distinct", () => {
  let s = addCollection(defaults(), "expressions", "Personal cues")
  const id = s.customExpressions[0].id
  const codes = ["!@", "?@", "$$$", "🤷🏽‍♀️"]
  for (const [i, code] of codes.entries()) s = editEntry(s, "expressions", id, i, [code, "Meaning " + i])
  assert.equal(body(s), "")
  s = { ...s, expressions: [id, "caps", "punctuation", "faces"] }
  const result = body(s)
  for (const code of [...codes, "FULL CAPITAL LETTERS", "!", "!!", "!!!", "!??", "??", "?", ":)", ":("])
    assert.ok(result.includes(JSON.stringify(code)))
  assert.match(result, /never grant permission/)
  assert.doesNotMatch(result, /Positive reaction/)
  assert.throws(() => editCollection(s, "expressions", "faces"))
  const copy = addCollection(s, "expressions", "Backup", id)
  assert.deepEqual(copy.customExpressions[1].entries, copy.customExpressions[0].entries)
  assert.notEqual(copy.customExpressions[1].id, id)
})

test("chat answer language order, emoji palette and quantity are independent", () => {
  const list = toggleChoice(["English", "Polish"], "Turkish")
  const languages = moveChoice(list, "Polish", "English")
  assert.deepEqual(list, ["English", "Polish", "Turkish"])
  assert.deepEqual(languages, ["Polish", "English", "Turkish"])
  assert.deepEqual(toggleChoice(languages, "English"), ["Polish", "Turkish"])
  const answers = { on: true, languages, level: "only", palette: "emotion" }
  const result = body({ answers })
  assert.match(body({ answers: { ...answers, level: "light" } }), /Polish → English → Turkish/)
  assert.doesNotMatch(result, /Polish → English → Turkish/)
  assert.match(result, /only emoji/)
  assert.match(result, /emotional faces/)
  assert.match(result, /Chat replies only.*Preserve code, commands, quotations/)
  assert.doesNotMatch(body({ answers: { ...answers, level: "off" } }), /emoji/)
  assert.match(body({ answers: { ...answers, level: "light", palette: "basic" } }), /basic symbols/)
  assert.match(body({ answers: { ...answers, level: "high", palette: "all" } }), /all emoji/)
})

test("strength is inherited and prompts quote user fields without leaking new Markdown headings", () => {
  let s = addCollection(defaults(), "dictionary", "Custom")
  const id = s.customDictionaries[0].id
  s = editEntry(s, "dictionary", id, 0, ["Name", "Value\n## Other"])
  const mix = { preferenceIntensity: "best", communication: { ...s, dictionary: [id] } }
  const standalone = communicationPrompt(mix, false)
  assert.match(standalone, /Communication · When best/)
  assert.match(standalone, /best fit/)
  assert.doesNotMatch(standalone, /^## Other/m)
  assert.match(communicationPrompt(mix, true), /same preference strength/)
})

test("saved chat answers toggle and order independently without leaking preset names", async () => {
  const { saveAnswerStyle } = await import("../src/context/communication.js")
  const { groupControl } = await import("../src/context/group-switches.js")
  let a = defaults().answers
  assert.equal(groupControl({}, "answers").click,"preferences.answers")
  assert.throws(()=>saveAnswerStyle(a,"Empty"),/language/)
  a=saveAnswerStyle({...a,languages:["French","English"],level:"light"},"My label")
  const one=a.presets[0].id
  a=saveAnswerStyle({...a,languages:["Polish"],level:"off"},"Number two")
  const two=a.presets[1].id
  assert.deepEqual(a.order,[one,two])
  assert.match(body({answers:a}),/French → English[\s\S]+Polish/)
  a={...a,order:moveChoice(a.order,two,one)}
  const mix={communication:{answers:a}}
  assert.match(communicationBody(mix),/Polish[\s\S]+French → English/)
  assert.doesNotMatch(communicationBody(mix),/My label|Number two/)
  assert.equal(groupControl(mix,"answers").click,"preferences.answers.toggle")
  assert.equal(groupControl(mix,"answers").right,"preferences.answers")
  assert.equal(body({answers:{...a,on:false}}),"")
  assert.deepEqual(communicationSettings(JSON.parse(JSON.stringify(mix))).answers.order,[two,one])
  assert.throws(()=>saveAnswerStyle(a,"my label"),/unique/)
  assert.doesNotMatch(body({answers:{...a,order:[two]}}),/French/)
  assert.equal(body({answers:{...a,order:[]}}),"")
})
