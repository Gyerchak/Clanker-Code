import test from "node:test"
import assert from "node:assert/strict"
import {negativeGraph} from "../tools/studio/negative.mjs"

const node = (class_type, inputs = {}) => ({class_type, inputs})
const encode = (clip, text) => node("CLIPTextEncode", {clip, text})

function sd() {
  return {
    model: node("CheckpointLoaderSimple"),
    p: encode(["model", 1], "subject"),
    n: encode(["model", 1], "grain"),
    latent: node("EmptyLatentImage"),
    still: node("KSampler", {
      model: ["model", 0], positive: ["p", 0], negative: ["n", 0],
      latent_image: ["latent", 0], cfg: 6, seed: 42
    })
  }
}

function ltx(seeded = false) {
  const graph = {
    model: node("CheckpointLoaderSimple"),
    clip: node("CLIPLoader"),
    p: encode(["clip", 0], "motion"),
    z: node("ConditioningZeroOut", {conditioning: ["p", 0]}),
    pair: node("LTXVConditioning", {positive: ["p", 0], negative: ["z", 0], frame_rate: 24}),
    latent: node("EmptyLTXVLatentVideo"),
    movie: node("SamplerCustom", {
      model: ["model", 0], positive: ["pair", 0], negative: ["pair", 1],
      latent_image: ["latent", 0], cfg: 1
    })
  }
  if (!seeded) return graph
  graph.unet = node("UnetLoaderGGUF")
  graph.loader = node("CLIPLoaderGGUF")
  graph.key = encode(["loader", 0], "frame")
  graph.zero = node("ConditioningZeroOut", {conditioning: ["key", 0]})
  graph.start = node("EmptyFlux2LatentImage")
  graph.still = node("KSampler", {
    model: ["unet", 0], positive: ["key", 0], negative: ["zero", 0],
    latent_image: ["start", 0], cfg: 1
  })
  graph.decode = node("VAEDecode", {samples: ["still", 0]})
  graph.latent = node("LTXVImgToVideo", {positive: ["pair", 0], negative: ["pair", 1], image: ["decode", 0]})
  Object.assign(graph.movie.inputs, {positive: ["latent", 0], negative: ["latent", 1], latent_image: ["latent", 2]})
  return graph
}

test("direct CLIP negatives merge once, retain active CFG and leave the input untouched", () => {
  const input = sd()
  const {graph, changes} = negativeGraph(input, {image: " blur "})
  assert.deepEqual(input, sd())
  assert.notEqual(graph.p.inputs, input.p.inputs)
  assert.deepEqual(graph, {...input, n: encode(["model", 1], "grain, blur")})
  assert.deepEqual(changes, [{kind: "image", sampler: "still", cfg: 6, negative: "n"}])
  assert.deepEqual(negativeGraph(graph, {image: "blur"}), {graph, changes: []})
  assert.deepEqual(negativeGraph(graph, {image: "grain"}), {graph, changes: []})
  const updated = negativeGraph(graph, {image: "blur", cfg: 30})
  assert.equal(updated.graph.still.inputs.cfg, 30)
  assert.deepEqual(updated.graph.n, graph.n)
})

test("AnimateDiff is video and shared real negatives stay intact for other consumers", () => {
  const input = sd()
  input.motion = node("ADE_AnimateDiffLoaderGen1", {model: ["model", 0]})
  input.still.inputs.model = ["motion", 0]
  input.other = node("KSampler", {...sd().still.inputs})
  const {graph, changes} = negativeGraph(input, {video: "flicker"})
  assert.equal(changes.length, 1)
  const id = changes[0].negative
  assert.deepEqual(graph.still.inputs.negative, [id, 0])
  assert.deepEqual(graph[id], encode(["model", 1], "grain, flicker"))
  assert.deepEqual(graph.other, input.other)
  assert.deepEqual(graph.n, input.n)
})

test("text-to-video LTX replaces only the negative input before frame conditioning", () => {
  const input = ltx()
  const {graph, changes: [change]} = negativeGraph(input, {video: "shake", cfg: 2})
  assert.deepEqual(graph[change.negative], encode(["clip", 0], "shake"))
  assert.deepEqual(graph.pair.inputs, {...input.pair.inputs, negative: [change.negative, 0]})
  assert.deepEqual(graph.movie.inputs, {...input.movie.inputs, cfg: 2})
  assert.deepEqual(graph.z, input.z)
})

test("seeded FLUX and LTX keep distinct CLIPs, preserve IDs and support independent edits", () => {
  const input = ltx(true)
  input.negative_still = node("Unrelated")
  const options = {image: "haze", video: "jitter", cfg: 2.5}
  const {graph, changes} = negativeGraph(input, options)
  assert.equal(changes.length, 2)
  assert.deepEqual(graph.negative_still, input.negative_still)
  assert.deepEqual(graph[graph.still.inputs.negative[0]], encode(["loader", 0], "haze"))
  assert.deepEqual(graph[graph.pair.inputs.negative[0]], encode(["clip", 0], "jitter"))
  assert.deepEqual(graph.latent, input.latent)
  assert.deepEqual(graph.movie.inputs, {...input.movie.inputs, cfg: 2.5})
  assert.equal(graph.still.inputs.cfg, 2.5)
  assert.deepEqual(negativeGraph(graph, options), {graph, changes: []})
  const first = negativeGraph(input, {...options, video: undefined}).graph
  assert.deepEqual(first.movie, input.movie)
  assert.deepEqual(first.pair, input.pair)
  assert.deepEqual(negativeGraph(first, {...options, image: ""}).graph, graph)
})

test("blank prompts do nothing, inactive CFG requires explicit opt-in and overrides are bounded", () => {
  const input = ltx(true)
  const empty = negativeGraph(input, {video: " ", cfg: 3})
  assert.notEqual(empty.graph, input)
  assert.deepEqual(empty, {graph: input, changes: []})
  assert.throws(() => negativeGraph(input, {video: "shake"}), /Inactive CFG.*--cfg/)
  for (const cfg of [0, 1, 31, Infinity, NaN, "2"]) {
    assert.throws(() => negativeGraph(sd(), {image: "blur", cfg}), /--cfg/)
  }
})

test("skip disconnected samplers and reject ambiguous or unsupported conditioning", () => {
  const input = sd()
  assert.throws(() => negativeGraph(input, {image: "blur", video: "shake"}), /no matching video sampler/)
  input.parked = structuredClone(input.still)
  assert.throws(() => negativeGraph(input, {image: "blur"}), /Ambiguous/)
  input.decode = node("VAEDecode", {samples: ["still", 0]})
  input.save = node("SaveImage", {images: ["decode", 0]})
  const {graph} = negativeGraph(input, {image: "blur"})
  assert.deepEqual(graph.parked, input.parked)
  assert.deepEqual(graph.n, input.n)
  input.n.inputs.clip = ["model", 0]
  assert.throws(() => negativeGraph(input, {image: "blur"}), /CLIP/)
  input.n = node("CustomNegative")
  assert.throws(() => negativeGraph(input, {image: "blur"}), /CustomNegative/)
  const broken = ltx(true)
  broken.latent.inputs.negative = ["pair", 0]
  assert.throws(() => negativeGraph(broken, {video: "shake", cfg: 2}), /LTXVConditioning/)
})

test("refuse to change a shared LTX path or replace a linked negative text input", () => {
  const shared = ltx()
  shared.branch = node("Other", {conditioning: ["pair", 1]})
  assert.throws(() => negativeGraph(shared, {video: "shake", cfg: 2}), /shared LTXVConditioning/)
  const linked = sd()
  linked.n.inputs.text = ["text", 0]
  assert.throws(() => negativeGraph(linked, {image: "blur"}), /literal text/)
})
