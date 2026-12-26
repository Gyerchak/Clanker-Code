// Each row supplies a small rehearsal to play alongside the selected brief.
import { productionStudy } from "./study.mjs"
// Keep the four media independent so a sound-only job can use its own cue.
const categories = new Map([
  ["Andes", [
    "Repeat a stepped edge at hand scale and hillside scale. Let sunlight reveal the joins.",
    "Trade a pair of dry wooden clicks across two distances, then sustain a breath across the gap.",
    "Count a task quietly. Lengthen one breath when the terrain steepens.",
    "Invented translations of a pattern can turn a material study into false history."
  ]],
  ["Animated features", [
    "Stage the intention in the spine first. Let hands, fabric and the nearest prop follow in order.",
    "Hand the tune from a single woodwind to divided strings as the gesture spreads through the room.",
    "Play the thought before the line. Let the body arrive at its new pose on the stressed vowel.",
    "A full orchestral swell on every pose leaves the change of heart nowhere to go."
  ]],
  ["Anime", [
    "Spend the longest hold on an eye line. Release it into two displaced silhouettes and a still aftermath.",
    "Sustain an electric piano chord over the hold. Cut to dry snare and bass on the change of axis.",
    "Try a silent intake, one tightly measured clause and a breath that escapes after the cut.",
    "Speed lines over evenly spaced movement hide the expressive contrast between stillness and release."
  ]],
  ["Arcane", [
    "Break a hard rim light into painted facets. Let one drawn mark escape the contour during a lapse of control.",
    "Bow a metal edge and double its roughest partial with a viola. Drop the metal when trust returns.",
    "Record a private admission close enough to hear the tongue hesitate. Save projection for the interruption.",
    "A texture pasted over the frame slides across turning faces and destroys the painted volume."
  ]],
  ["Avatar", [
    "Trace a force from the grounded foot through the torso. Let the environment carry the follow-through.",
    "Link a skin drum to weight transfer and let a reed bend follow the outgoing arc.",
    "Place a short exhale on effort and keep the following reply level enough to show control.",
    "A floating effect that begins before any shift of balance weakens the physical vocabulary."
  ]],
  ["Central Asia", [
    "Choose a documented local material. Show how a motif turns at the border and meets a seam.",
    "Build a repeating meter from the actual hand process. Answer its uneven accent with a plucked string.",
    "Have a maker explain one difficult join in their everyday register. Verify names and pronunciation.",
    "Mixing unrelated regional motifs into a single decorative border erases the craft being studied."
  ]],
  ["Comics", [
    "Put the setup and consequence in different panels. Aim a strong diagonal across the gutter.",
    "Give each panel a short brass voicing. Leave the missing action in a measured rest.",
    "Read each speech balloon in one breath and change pace at the panel turn.",
    "Filling every gutter with explanation takes the leap away from the reader."
  ]],
  ["Eastern European animation", [
    "Hold a figure against a worked background and animate one detail of its edge as the mood turns.",
    "Pair a close scraping sound with a bass clarinet line that changes register at the reveal.",
    "Tell the extraordinary event as a remembered family incident, with one pointed pause for the listener.",
    "Uniform digital weathering makes distinct drawing and painting processes look interchangeable."
  ]],
  ["Fallout", [
    "Keep a cheerful promise visible on a worn object. Show the exact repair someone made to survive it.",
    "Write a bright muted-trumpet jingle through a small speaker. Let its last pitch become a failing motor.",
    "Give the announcement practiced warmth. Have a resident answer with a weary price estimate.",
    "Brown rubble alone loses the collision between salesmanship and daily survival."
  ]],
  ["Fantastic art", [
    "Match the branching of a distant structure to a crack within reach. Leave the scale unresolved until a shadow crosses both.",
    "Stretch a bowed cymbal into a slow tide. Let a distant low pipe answer once.",
    "Describe the dimensions of one opening quietly, then falter over its depth.",
    "An explicit monster can close off the uncertainty that makes the architecture unsettling."
  ]],
  ["Game cinematics", [
    "Hold a navigable route through three foreground wipes. Cross the axis only when the objective changes hands.",
    "Tune moving machinery into a bass pulse and shift its pitch as the route narrows.",
    "Call the next turn a fraction early. Save the joke until the listener can see the exit.",
    "A spectacular camera pass that hides the next obstacle costs the player their sense of agency."
  ]],
  ["Heroes III", [
    "Build the view as nested painted silhouettes. Spend the brightest few pixels on one usable threshold.",
    "Voice a compact ceremonial theme for oboe and horn. Bring the opening chord back under a different bass.",
    "Announce a discovery with the restraint of someone entering it into a ledger.",
    "An oversized foreground flourish can bury the tiny visual hierarchy that makes the map readable."
  ]],
  ["Heroes V", [
    "Give the faction a recurring vertical shape in its skyline, armor and attack preparation. Keep landing spaces visible.",
    "Stack low choir, drum and bright brass in three stages as a formation commits.",
    "Begin a command on a sustained pitch and end it with the clipped certainty of a move being spent.",
    "Orbiting for the full attack makes it hard to recover the positions when the turn ends."
  ]],
  ["Historical games", [
    "Track a load from one pair of hands to another. Show the strain, practical fastening and wear it leaves.",
    "Start the tempo from footfalls under load. Add one instrument whose presence fits the documented setting.",
    "Give a practical order to a specific person at the distance shown. Let wind or work alter the breath.",
    "An impeccable costume with effortless modern movement can make a difficult journey look staged."
  ]],
  ["JoJo", [
    "Freeze an anatomically legible counterpose. Invert the color relationship when a hidden rule becomes clear.",
    "Let a syncopated bass figure miss one expected attack. Answer the deduction with a bright brass stab.",
    "Build a deduction in sharply separated clauses, then give the decisive word unexpected quiet.",
    "Posing without a tactical revelation makes the confrontation feel like a fashion reel."
  ]],
  ["League Worlds", [
    "Match a repeated training gesture to an arena-scale consequence. Preserve the direction of effort through the cut.",
    "Open with a dry practice-room beat. Expand its subdivisions into a crowd clap and layered chorus.",
    "Sing the first line as a private vow. Leave a short response that a crowd could learn on first hearing.",
    "A victory montage with no failed attempt spends the emotional payoff before the final lift."
  ]],
  ["Life sims", [
    "Repeat the same doorway at two hours of the day. Move one domestic object to show who has been there.",
    "Set a soft mallet loop around the work rhythm. Swap a single high note for a seasonal outdoor sound.",
    "Let a greeting carry the familiarity of a daily routine. Give an unexpected detail an extra half beat.",
    "Continuous reward chimes make an ordinary day feel like a sequence of transactions."
  ]],
  ["Live action", [
    "Block a charged encounter around a real obstruction. Change lens distance only when someone crosses it.",
    "Let a practical source set the room pulse. Bring in a low string note just as that source stops.",
    "Track how far the listener is from the speaker. Change projection when a private line becomes public.",
    "Coverage from every possible angle can flatten a carefully staged shift of power."
  ]],
  ["Middle-earth", [
    "Carry one handmade repair from a domestic close view into a long view of a difficult crossing.",
    "Write a narrow traveling air on a wooden pipe. Let low strings extend its last interval across the landscape.",
    "Recount a place through a personal memory. Slow down for a name that means something to the speaker.",
    "Constant grandeur leaves no ordinary home worth returning to."
  ]],
  ["My Little Pony", [
    "Give each participant a different resting line of action. Resolve a disagreement by passing a gesture around the group.",
    "Assign contrasting mallet and reed colors to two viewpoints. Combine them in a round when cooperation begins.",
    "Differentiate speakers by pace and phrasing. Let one borrow the other's rhythm when listening finally lands.",
    "Pushing every voice to the same high pitch erases personality and makes the ensemble hard to follow."
  ]],
  ["Political art history", [
    "Study how one medium directs attention through scale, registration and the angle of a public gesture.",
    "Build a rhythm from paper feed or tile placement. Interrupt the unison with a quieter individual pulse.",
    "Frame the work as a curator examining who commissioned it, who saw it and which voices are absent.",
    "Reusing a slogan as narration can accidentally present a historical message as a current endorsement."
  ]],
  ["Realism", [
    "Choose a single physical reference for scale. Track where reflected light lands as that object turns.",
    "Record the same movement near and far. Crossfade at the camera move and keep the room floor continuous.",
    "Speak while performing the task. Preserve the small interruptions to breathing caused by actual effort.",
    "Perfectly isolated dialogue in a busy room can break the sense of presence."
  ]],
  ["Role-playing games", [
    "Place a landmark beyond a choice of routes. Let a worn shortcut reveal an earlier traveler's decision.",
    "Attach a short lower-string phrase to the landmark. Change its accompaniment as each path approaches.",
    "Have a local give directions using a practical landmark, then quietly disclose why they avoid it.",
    "Treating every junction as a dramatic reveal makes the world feel independent of player choice."
  ]],
  ["Runeterra", [
    "Carry a local construction rule from the roofline into a tool and the gesture required to use it.",
    "Build a small ensemble around the resonance of a regional material. Let another district alter its tuning.",
    "Give a resident a trade-specific verb and a sharp opinion about how a neighbor does the same job.",
    "Changing only the palette between regions leaves their economies and beliefs visually identical."
  ]],
  ["Sandbox games", [
    "Show the smallest editable unit beside a large structure. Make one change propagate through neighboring units.",
    "Separate placement, stress and collapse into wood, taut string and low noise. Scale density with the chain reaction.",
    "Let a builder predict an outcome in a short phrase, then revise it aloud after the first unexpected change.",
    "A prearranged collapse with no visible trigger obscures the rules that make experimentation appealing."
  ]],
  ["Star Stable Online", [
    "Follow the inside hind hoof through a bend. Let the rider's seat and the horizon settle after the stride.",
    "Build a light acoustic ostinato around the actual gait. Change the hoof texture as the trail crosses a bridge.",
    "Use a low reassuring cue to the mount, then project a separate greeting across the trail.",
    "A rigid rider and identical footfalls across every surface make the horse feel like a sliding vehicle."
  ]],
  ["Star Trek", [
    "Stage a difficult question in a triangular arrangement of workstations. Let a glance redirect the whole group.",
    "Keep a steady equipment hum beneath a short rising woodwind figure. Suspend the hum during the ethical choice.",
    "Deliver a precise observation, leave space for dissent and let the next speaker revise the conclusion calmly.",
    "A barrage of invented technical words can crowd out the human dilemma."
  ]],
  ["Star Wars", [
    "Frame a small working object against overwhelming infrastructure. Let wear and scale tell opposing stories.",
    "Start with a mechanical rhythm and pass its contour into an original horn call as the view opens.",
    "Put a practical complaint inside a ceremonial moment. Let the reply carry the real stakes.",
    "Borrowed emblems and familiar musical quotations distract from the contrast of ordinary lives and enormous power."
  ]],
  ["Strategy games", [
    "Establish rally point, approach and threatened flank in one overview. Keep unit edges distinct at play scale.",
    "Separate order confirmation, movement and danger into three registers that can sound together.",
    "Put the unit role first and the action second. Test comprehension under two simultaneous responses.",
    "Long acknowledgments can bury the next actionable alert."
  ]],
  ["Superhero animation", [
    "Design a silhouette around the cost of a physical ability. Hold the recovery long enough to show what it took.",
    "Pair a sharp attack with a delayed low impact. Bring in the melodic answer only after balance returns.",
    "Land a confident opening on one breath. Let the effort leak into the last word of the reply.",
    "A weightless reset after every blow makes even extraordinary strength feel inconsequential."
  ]],
  ["Tarot", [
    "Read the composition from border to central emblem to a small contradictory detail. Check it at card size.",
    "Set three separated tones on harp, muted bell and bowed glass. Reverse the order for a second reading.",
    "Offer two interpretations in an even register and leave a full breath for the viewer to choose.",
    "Filling every gap with occult decoration can make the central relationship unreadable."
  ]],
  ["Team action games", [
    "Separate combat roles by stance and reach. Give the threatened lane a clean gap before the counterplay.",
    "Reserve a unique transient for each role. Duck the sustained battle layer just before an interruptible attack.",
    "Use a quick location call followed by one active verb. Check that allies remain distinct in a crowded mix.",
    "Giving every ability the same bass-heavy impact conceals which threat needs an immediate response."
  ]],
  ["Transformers", [
    "Track three load-bearing components through a change of configuration. Show where the mass settles.",
    "Sequence a motor rise, a sequence of ratchets and one final latch tuned to the new body's size.",
    "Keep the original performance clear under a restrained parallel resonator. Change the cavity tone as panels close.",
    "An uninterrupted cloud of parts hides the mechanical logic and makes the change feel arbitrary."
  ]],
  ["Virtual music", [
    "Echo the shape of one sung vowel in typography or stage lighting. Shift the visual accent on the repeat.",
    "Write a syncopated synth response in the gaps between syllables. Keep the consonant range clear.",
    "Choose an original vocal tone. Draw one deliberate pitch scoop and vary the consonant length on the second take.",
    "Quantizing each syllable to identical length can erase the hook even when every pitch is accurate."
  ]],
  ["Visual novels", [
    "Keep the room fixed while one expression, cursor position or line break changes the reader's interpretation.",
    "Let a soft keyboard loop lose a note on each doubtful choice. Give the confirmation sound its own silence.",
    "Read the same sentence twice with a different word stressed. Time the second version to the text reveal.",
    "Constant interface glitches make it impossible to tell which breach of the rules matters."
  ]],
  ["Western animation", [
    "Test the gag in three silhouettes. Stretch the anticipation and give the reaction its own clean frame.",
    "Answer a pizzicato pickup with a short slide and a dry prop sound. Let the reaction play in silence.",
    "Play the setup sincerely. Change the tempo only after the listener has committed to the wrong expectation.",
    "Scoring every little movement can announce a punchline several beats too early."
  ]],
  ["lucamaxxim", [
    "Anchor an impossible exchange in a legible social ritual. Return to the object that changed hands.",
    "Enlarge a close Foley detail into a room-sized chord and keep the rhythm of the original action.",
    "Stay occupied with a minor practical difficulty while the impossible event unfolds.",
    "A knowing smile can turn sincere absurdity into a sketch that explains its own joke."
  ]],
])

const presets = new Map([
  ["metin2-martial-fantasy", [
    "Keep the camera above the saddle. Frame a tiled gate inside the turn so the shrinking gap measures the blade's reach.",
    "Set a wide plucked fifth against uneven hoofbeats. Let a bamboo flute fall silent on the inside stride and return beyond the gate.",
    "Give the rider a breathless directional call. Let the gatekeeper's reply thin out behind the moving listener.",
    "An effortless aerial spin with a long luminous trail hides the planted hoof and the weight of the mounted cut."
  ]],
  ["margonem-pixel-fantasy", [
    "Align doorsteps to the walking grid. Let two bright pixels travel beneath an irregular canopy and emerge facing the next bend.",
    "Place a short recorder question on the near bank and a quieter lute reply across the water. Use a single rope creak as the pickup.",
    "Read the ferryman's quote like a familiar local price. Allow one dry beat before mentioning the unusual cargo.",
    "A tilted camera or smooth rotating sprite can turn a precise overhead journey into a miniature diorama."
  ]],
  ["terraria-underground-cutaway", [
    "Lock the side section to whole pixels. Keep a dark backing wall visible through the exact block that lets the reservoir drain.",
    "Step a pulse oscillator down with the waterline. Open a low-pass filter on a struck bell as each submerged ledge emerges.",
    "Count the blows under the breath. Stop just before the expected last strike so the newly exposed space can answer.",
    "Floating damage numbers and particle spray can hide which chipped edge changed the cave's plumbing."
  ]],
  ["lucamaxxim-surreal-cinema", [
    "Match a nick in a teaspoon to a notch in a vast horizon. Return to the witness wiping a single dark drop off the counter.",
    "Preserve the attack of a spoon on enamel across the scale cut. Extend its ring into bowed bass and a distant ferry engine.",
    "Have the operator ask for exact change while keeping one finger ready to count. Swallow the last word as the horizon moves.",
    "A musical sting at the impossible cut tells the audience to laugh before the witness has paid a physical price."
  ]],
  ["lucamaxxim-retro-road-dialogue", [
    "Hold two profiles under alternating strips of shop light. Repeat one reflection after a turn that should have left it behind.",
    "Pan a detuned dashboard synth with the passing storefronts. Let the turn signal keep the same tempo through the wrong turn.",
    "Overlap two mundane errands. Let the passenger quietly restart the same sentence after recognizing the street.",
    "Drawing attention to the first visual anomaly spoils the slow recognition built into the conversation."
  ]],
  ["lucamaxxim-deadpan-venture", [
    "Demonstrate the business model with two cheap objects on a spotless table. Reveal the impossible overhead in a wider frame.",
    "Make the calculator keys a stiff drum machine. Allow a low tuba note only when the total appears.",
    "Pitch the least credible assumption as a routine expense and save genuine excitement for a tiny discount.",
    "A flamboyant salesperson signals fraud too early and loses the straight-faced commercial logic."
  ]],
  ["lucamaxxim-tiny-stakes-epic", [
    "Shoot a tiny contested object from knee height. Stage two advancing shadows before showing how little room they have.",
    "Build a marching drum crescendo out of fingertip taps. End the procession with a single chair squeak.",
    "Deliver a formal challenge in a measured chest register, then lower the volume to obey a nearby quiet-hours sign.",
    "Letting the dispute become genuinely catastrophic removes the comic disproportion."
  ]],
  ["lucamaxxim-folk-cosmic-fable", [
    "Keep companions legible as cut shapes. Enlarge a visible stitch until its loop becomes the path between two stars.",
    "Repeat a handclap phrase in uneven pairs. Spread its final echo into a choir of softly humming neighbors.",
    "Let two travelers finish each other's proverbs. Leave the cosmic discovery to the quieter partner.",
    "Smooth astronomical spectacle can erase the handmade texture that links the sky to the road."
  ]],
  ["lucamaxxim-impossible-public-service", [
    "Photograph an absurd civic device with precise product lighting. Reveal a queue of residents already carrying the correct form.",
    "Tune two office chimes to a soft electric piano chord. Repeat them politely during the largest malfunction.",
    "Explain the emergency procedure with patient diction and absolute confidence in its opening hours.",
    "A panicked announcer breaks the institutional calm that makes the impossible service credible."
  ]],
  ["lucamaxxim-dante-era", [
    "Frame a cocky low-angle entrance in hard rim light. Hold the pose through a small, embarrassing personal admission.",
    "Choke a distorted guitar chord on the landing. Let a cheap answering-machine beep occupy the expected downbeat.",
    "Start with an easy stage drawl and stumble on the one domestic detail the speaker rehearsed.",
    "Relentless bravado leaves no audible crack for the confession."
  ]],
  ["zdzislaw-beksinski-fantastic-landscapes", [
    "Use the same weathered striation on a ribbed tower and a distant cliff. Let a pinprick of light establish the gulf between them.",
    "Crossfade wind through wire into a bowed bass harmonic. Hold the lowest register empty until the far light dims.",
    "Name a single recognizable feature in a dry voice. Let the listener hear the long wait for an echo.",
    "Bright gore and aggressive shocks can destroy the uneasy stillness of monumental decay."
  ]],
  ["beksinski-dream-interiors", [
    "Let plaster stretch around a fixture like thin skin. Keep the fixture's shadow rigid as the room breathes.",
    "Place a creaking chair near the ear. Match its friction to a slowly detuning reed organ behind the wall.",
    "Describe a childhood room in precise domestic language. Leave one familiar object conspicuously unnamed.",
    "An obviously haunted prop draws attention away from the impossible behavior of the room itself."
  ]],
  // These seven individual presets have no category in the catalog.
  ["surreal-causality", [
    "Show the broken law twice on different materials. Let the second result frustrate the hand that caused the first.",
    "Give each violation the same short glass tone. Shorten its decay as the consequences accumulate.",
    "State the original wish plainly. Repeat its verb with growing caution after the second consequence.",
    "A fresh unrelated impossibility at every cut prevents the audience from learning the rule."
  ]],
  ["deadpan-absurdity", [
    "Lock the camera at counter height. Let one person straighten an irrelevant object while a social rule collapses.",
    "Keep fluorescent hum and a ticking clock constant. Put a tiny woodblock accent on the return to routine.",
    "Offer the strangest fact at conversational speed. Pause only to correct an ordinary detail.",
    "An exaggerated double take tells the viewer which part to find strange."
  ]],
  ["intimate-realism", [
    "Stay beside the listener's shoulder. Let a small change in grip reveal the decision before the face does.",
    "Record sleeve friction and breath from the same seat. Let the room's low resonance replace a sustained pad.",
    "Begin an answer too soon, stop to listen and resume with fewer words.",
    "An immaculate isolated whisper can feel performed when the two people are sharing a noisy space."
  ]],
  ["fractured-perspective", [
    "Repeat one arrival from three obstructed viewpoints. Keep the door angle fixed while the implied cause changes.",
    "Repeat a struck chord through a wall, through open air and through a vibrating tabletop.",
    "Give three witnesses the same final noun. Vary how certain each sounds about the preceding verb.",
    "Changing every spatial anchor at once makes contradictions look like accidental continuity errors."
  ]],
  ["material-metaphors", [
    "Show the material yielding under a thumb. Return to the permanent crease when the relationship changes.",
    "Record tension, tearing and relaxation separately. Tune a plucked string to the first audible strain.",
    "Let consonants tighten as resistance increases. Release the vowel only when the material gives way.",
    "A spoken explanation of the metaphor can make a carefully observed texture redundant."
  ]],
  ["rhythmic-abstraction", [
    "Assign area to duration and edge sharpness to attack. Break the mapping exactly once at the peak.",
    "Interlock five muted taps against four pitched pulses. Drop one layer when the accents meet.",
    "Use short unvoiced consonants as subdivisions and one sustained open vowel across the bar line.",
    "Mapping every shape to loudness alone flattens the independent rhythms."
  ]],
  ["radical-alternatives", [
    "Stage three passes with the same object. Give the decision to its owner, a bystander and the object in turn.",
    "Pass one rhythm through body percussion, mechanical clatter and complete silence punctuated by room tone.",
    "Read the same request as permission, a warning and an apology. Preserve its wording for comparison.",
    "Palette swaps can disguise three versions of the same underlying idea."
  ]],
])

const original = [
  "Choose one repeatable gesture and show its consequence at a second scale.",
  "Build a two-bar phrase from the gesture's rhythm and let a contrasting instrument answer.",
  "Give the listener time to register the consequence before the next sentence.",
  "Decorative changes alone can leave the central action unreadable."
]

export function mediumNotes(style) {
  const known = presets.get(style?.slug) ?? categories.get(style?.category)
  const recipe = !known && productionStudy(style)
  if (recipe) return {visual:recipe.construction, trap:recipe.repair,
    sound:"Keep the scene silent unless a specific approved cue is available.",
    voice:"Choose a speaker and a purpose only for a requested line."}
  const [visual, sound, voice, trap] = known ?? original
  return { visual, sound, voice, trap }
}

export function mediumPreview(style, includeSound = false) {
  const cue = mediumNotes(style)
  return [
    "## Across media",
    "**Picture** · " + cue.visual, ...(includeSound ? ["**Sound** · " + cue.sound, "**Voice** · " + cue.voice] : []), "**Watch for** · " + cue.trap,
  ].join("\n\n")
}
