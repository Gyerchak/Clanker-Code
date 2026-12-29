# Speak, read replies and Vocal Expressions

Open `/voice` to choose an engine and enable **Voice**. Preparing the workers does not open the microphone. The local pipeline runs automatically when you use Speak or enable reading replies. No setup prompt or agent turn is needed for an installed voice.

| Control | Behavior |
| --- | --- |
| **Speak** · `/speak` or Ctrl+X then V | Start recording. Use it again to finish and transcribe locally with faster-whisper. |
| **Talk** · `/talk` | Toggle the companion for this setup. Right-click it or use `/talk-settings` to configure the voice, character and agent. |
| **Speak sends dictation to** | Default to a local draft. Choosing the current tab submits text as a user message. On supported direct Claude tabs, choosing Haiku sends text and session context to the talking agent. |
| **Voice cues** (or **Tone** in narrow sidebars) · `/vocal-expressions` | Estimate delivery from microphone audio locally. Off by default. |
| **Read replies aloud** · `/read-replies` | Read a short local excerpt of the focused tab's finished replies and keep the spoken audio with the reply. Turning it off stops playback. A direct Claude tab can optionally use a Haiku summary, which sends reply text to that model. |
| **Stop speaking** · `/hush` | Stop playback and discard queued speech. Turn off Voice to cancel an active local microphone recording. |

## Offline OpenUtau studio

Run `/openutau` or open **Offline voice studio** in `/voice`. You can leave the Voice switch off. Choose English, Polish, Turkish, Japanese or Mandarin Chinese, enter a phrase, and listen to a spoken preview. Save to a new folder to get `speech.wav`, `voice.ustx` and local singer samples. Add that folder’s `Singers` directory in OpenUtau to edit pitch, timing and lyrics.

The spoken preview uses eSpeak NG. The editable track starts at one pitch, so sampled words can sound mechanical and Mandarin tones may change. A compatible installed singer can use its own aliases. [Setup, CLI and rendering instructions](../tools/voice/README.md#prepare-a-phrase-offline) cover custom units, singer aliases and the local rendering bridge.

**Draft AI polish request** is optional. Review the draft before sending it. Sending uses model tokens and shares the submitted text with the selected provider. Spoken and project previews run locally.

## Speaking companion

**Speak** starts microphone dictation. **Read** voices finished replies. **Talk** opens a small 3D character window on Linux desktops with Vulkan. On other setups the portrait stays in the sidebar. The mouth follows the audio level during speech and assistant replay, including after a seek. Click the avatar or press Space to replay or stop. Esc closes it.

Right-click **Talk** or the avatar, or enter `/talk-settings` (alias `/speaker`) to choose a character and engine. Choose **Advanced** to edit the name, personality, playback speed, volume, automatic reading and movement. Select the installed singer under **Voice** to use an OpenUtau bank. The animated portraits are original characters.

By default Talk reads short local excerpts without making a model request. In **Advanced**, **Connect current agent** adds a brief request for a speakable opening to subsequent prompts. This uses context tokens. **Connect Haiku** is an alternative for direct Claude sessions. It sends up to 1,800 characters of the answer and speech instructions to Haiku, which uses tokens. While Talk is active, it uses one slot from configured orchestrator limits. Claude tool hooks enforce the reduced worker budget. External harnesses receive the requested limits and retain control over scheduling.

The game follows the same setup. Its guide uses a fixed local list of navigation tips. It can speak through the selected local engine. The game itself never calls Haiku. Browser animations respect reduced motion. You can also switch animation off under **Advanced**.

## Voice messages

1. Choose **Record** at the right of the model and variant line in the terminal or local desktop web app. Recording starts on that click. A clip can be up to two minutes long.
2. Select **Stop**. In the terminal Enter also stops recording. A player appears in the draft while the local speech worker prepares the text. Play or pause the recording and click the waveform to seek.
3. Edit the text before sending. If local transcription is unavailable, type what the agent should receive. Choose **×** to discard the clip.
4. Send the prompt as usual. A paused session waits for **Resume**. The player stays on your message and can be used after you reopen the session.

The model receives the submitted text and any ordinary attachments. Clanker-Code keeps the recording in its local data directory under `voice-notes/`. The local browser sends samples to the desktop process for transcription and discards the temporary copy afterward. Clanker-Code does not offer these recordings through the paired web or phone API. The text follows ordinary chat history and sharing settings. Deleting a session in Clanker-Code removes its linked recordings. Treat local recordings and backups as private.

Terminal recording uses PipeWire, PulseAudio or ALSA on Linux and FFmpeg on macOS. Terminal playback can also use FFplay. On Windows, use the local web app to record. Allow microphone access in that browser. Switching away during capture cancels the recording. Use **Speak** or `/speak` for dictation. Use `/talk` to show the companion.

### Replay and retention

When Clanker-Code reads a chat reply aloud, it saves the synthesized audio as a private local clip. The **Spoken reply** player stays on that answer when you reopen the session. It plays the exact excerpt or summary you heard without asking the model or speech engine to run again. Standalone Haiku answers appear as local spoken replies once the tab has a session. They stay out of subsequent provider prompts. Saving replies for replay requires FFmpeg.

Use `/cleanvoice` to review and remove local microphone clips and spoken replies together. **Voice → Voice retention** controls the monthly sweep. By default, the first sweep on or after the 6th deletes clips saved before the current calendar month. Turn the sweep off or choose a different day there. Cleanup preserves chat text.

## Delivery cues

Vocal Expressions measures approximate words per minute, pauses of at least 300 ms, pitch movement, relative level changes and recording level in dBFS. Short or noisy clips may omit some measurements. Microphone gain and background sounds affect the results. These are acoustic observations. They cannot establish someone's feelings or intentions.

The last measurements appear in the notification and **Last delivery**. **Include cues with dictation** is a separate opt-in switch. It appends a short factual note to the draft or selected recipient only while Vocal Expressions is on. The audio stays local. The selected tab can send the resulting text to its configured provider. If the tab, model or recipient changes during recording, the turn is withheld. The recorder removes its temporary file after transcription.

## Output presets

Select the engine and its controls, then use **Saved output presets → Save current output**. A matching name updates a preset. Save multiple voices for different tasks. Loading restores synthesis settings and language. It leaves the microphone, destination, sharing and reader permissions unchanged.

- **Kokoro** offers locally cached voice IDs. Choose neutral, bright, calm or dramatic timing. Expressivity controls punctuation-based pacing. Style intensity scales the selected timing change. This English path uses an English frontend even for a different voice timbre.
- **Kokoro + RVC** renders the selected base voice, converts it with Applio, then applies the final gain. Choose a trusted local `.pth` model from w-okada slots, the Applio logs directory or `~/.local/share/clanker-voice/rvc`. Earlier `acode-voice` installations are also detected. The loader reads w-okada slot files directly. The voice changer server can stay off. Adjust pitch, index blend and Applio's consonant protection parameter. Use only voices you have permission to use.
- **eSpeak NG** provides offline English and Polish pronunciation. Choose Polish under **Speech language** to use a slower baseline, clearer spacing and spoken forms for common Polish abbreviations. The voice is synthetic.
- **OpenUtau** uses a local CV sample renderer with classic voicebanks, `oto.ini` aliases and Rubber Band. Select a bank, then a speaking style, rap or singing. Singing offers natural, held and brisk articulation. Expressivity scales pitch contours and style intensity changes register and timing. Style labels direct the performance. Auto uses the talking agent's style when present and falls back to talking. English and Polish pronunciation is approximate. For score editing and full OpenUtau rendering see [Local voice workflows](../tools/voice/README.md).

With Polish selected, the sample renderer keeps Polish digraphs together, treats diacritics before choosing kana, and usually stresses the penultimate vowel. It uses short consonant attacks for clusters and word endings instead of adding a full vowel after each consonant. A Japanese bank still approximates Polish vowel and sibilant contrasts, and the renderer only knows a few stress exceptions. For Polish pronunciation without the kana approximation, choose eSpeak NG.

Loudness controls final gain with peak protection. Speed controls base pace. Use **Test voice** to audition a chain. A saved bank or conversion model that has disappeared must be reselected. A Discord bot with speaking enabled uses this same output chain. Discord listening and speaking are separate permissions in [Bots](bots.md).

## Local setup and verification

**Check & set up** lists detected tools. Choose missing tools to open [the setup picker](local-tools.md). Select only the required local components, then copy or explicitly send the reviewed prompt. Prepare the required weights before enabling a model. Workers use the local Hugging Face cache in offline mode. If needed, set `voice.paths` in Clanker-Code settings with `kokoroPython`, `whisperPython`, `applio`, `applioPython`, `wOkadaSlots` and an array of singer roots in `singers`. The default w-okada slot directory is `~/voice-changer/server/model_dir`.

Run offline checks from the checkout with `node --test test/voice-delivery.test.js` and `python3 -B voice/test_delivery.py`. Check Polish kana cues with `python3 -B voice/test_polish.py`. The delivery tests need NumPy. Rubber Band enables an additional temporary synthetic bank test. The RVC check uses a local test double and synthetic audio.
