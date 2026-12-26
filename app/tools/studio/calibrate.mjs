// Fixed numerical diagnostics, never the source images, source titles or
// prompts. See calibrate.py for scales, clipping and the held-out protocol.
import table from "./calibrate.json" with { type:"json" }

const named = (keys, values) => values && Object.fromEntries(keys.map((key,i) => [key, values[i]]))

// Keep local colors and staging. Two small art-direction cues are cheaper
// and less brittle than describing every measured property to a generator.
function direction(target, adjust) {
  const shadow = target.contrast < .38 ? "group shadow shapes into a close range" :
    target.contrast > .68 ? "keep the highlights clear of the deep shadows" :
    "keep adjacent shadow planes distinct"
  const light = target.edge > .22 ? "leave small light breaks along turning edges" :
    "hold the broadest highlights together"
  const options = [
    [Math.abs(adjust.midtones)/.065, adjust.midtones < 0 ?
      "Lower the middle values and " + shadow :
      "Lift the middle values and " + light],
    [Math.abs(adjust.contrast)/.14, adjust.contrast < 0 ?
      "Bring the large light and shadow masses closer in value" :
      "Separate the large light and shadow masses before adding surface marks"],
    [Math.abs(adjust.saturation)/.16, adjust.saturation < 0 ?
      "Mute the broad local colors and keep the accent small" :
      "Deepen the existing local colors without shifting their hues"],
    [Math.abs(adjust.detail)/.18, adjust.detail < 0 ?
      "Merge small marks into larger planes away from the focal edge" :
      "Define a few fine material edges along the focal contour"],
  ]
  const [strength, correction] = options.sort(([a],[b]) => b-a)[0]
  if (strength < .18) return
  const rest = Math.round(target.quiet*20)*5
  const location = target.center >= .34 ? "around a detailed center" :
    target.border <= .35 ? "starting with the outer margins" :
    target.border >= .49 ? "between active edges at the frame boundary" :
    target.texture >= .024 ? "between clusters of fine marks" : "in connected planes"
  const placement = rest >= 15 ?
    "Keep roughly " + rest + "% of the frame quiet " + location :
    target.center >= .34 ? "Gather the sharpest accents inside the middle half of the frame" :
    target.border <= .35 ? "Simplify the outer margins so the interior edges carry the action" :
    target.texture >= .024 ? "Carry small variations in surface texture across the supporting planes" :
    "Carry broad connected shapes to the frame edges"
  return correction + ". " + placement + "."
}

/**
 * A held-out result compares a reserved study against a distinct still from
 * the same style, potentially from the same source. Single-reference rows
 * reserve a study only. Lower distance means closer summary statistics.
 * Proposed adjustments are deltas. Vector guides use simple flat studies,
 * so their metrics, like proxy references, stay out of automatic prompts.
 */
export function calibrationFor(slug) {
  if (!Object.hasOwn(table.rows, slug)) return
  const [status, caution, studies, references, heldOut, raw, delta, before, after, accepted] = table.rows[slug]
  const targets = named(table.metrics, raw)
  const adjustments = named(table.controls, delta)
  return {
    status, caution:!!caution, studies, references, heldOut, targets, adjustments,
    before, after, accepted:!!accepted,
    guide:accepted && !caution ? direction(targets, adjustments) : undefined,
  }
}

export function calibrationHint(slug) {
  return calibrationFor(slug)?.guide
}
