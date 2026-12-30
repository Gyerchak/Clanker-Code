# Set up local tools

Type **/setup-tools** or click the hint below the new-chat prompt. The hint appears when the local scan finds missing or incomplete components, including optional ones. A fresh scan reads local command paths, package and model files, configured runtime paths, hardware metadata and free space. It does not start inference, open the microphone, contact a model server or sign in.

| Install | Set up |
| --- | --- |
| Missing programs, packages and optional adapters | Existing runtimes needing configuration, local model assets, inventory files and feature checks |

1. Select the features you need. **Recommended** restores the starting choices. **All** includes optional components. **Clear** or **None** clears the selection. The two columns use separate tabs on narrow terminals.
2. Check any prerequisites marked as required. Selecting a voice model can also select its missing reader and Python runtime. Clearing a prerequisite deselects dependent choices. **Check again** drops newly satisfied items.
3. Review the generated prompt. It includes the host platform and hardware, the reason for each selection, ordered instructions, verification and rollback expectations. **Copy** works offline. **Run prompt** submits the reviewed text once to the chosen chat, subject to normal model usage and the chat's access settings. For a web New chat, the tab is created when you run.
4. Choose **Build** in a tool-capable harness to carry out changes. Review **/access** for software installation, downloads, web access and tests. When an operation is disabled, the prompt asks for manual steps. It never grants access or asks the agent to connect provider accounts.
5. Check the completed work in the relevant feature. Run **/setup-tools** again to refresh the list or **/toolkit** to inspect your inventory. Detection checks metadata. A file on disk cannot prove that a model loads, a driver works or a device is accessible.

The terminal accepts Tab or left/right to switch columns, arrows to move, Space or Enter to select, D for Recommended, A for All, N for None, and P to preview. In preview C copies, R runs and Esc goes back. From a feature-specific picker use F to show the full list. The web and desktop UI offer equivalent buttons.

The `/box`, `/setup-tools` and `/prebuild` shortcuts stay above **Tips** on Home. When the local scan finds missing tools, the prompt hint opens a review of the recommended selection. You can go back to change the selection without losing your draft. Studio checks include the isolated 3D preview tools and local sound output.

## Developer updates

Open `/devupdate` directly in a local window. It lists Clanker-Code, integrated harnesses, REA, REA-Media, bot packages, runtime dependencies and local tools. Open a row for its installed version, latest known release and official source. Items without a reliable version feed are marked for manual review. Pinned dependencies that need compatibility work stay out of automatic upgrades.

- **Manual** is the default. Use **Check now** to refresh. With web access off, only local detection runs.
- **After every completed prompt** checks local installations after successful turns. A completed check can reuse release versions for one hour. Replays, interruptions and failed requests do not start a check.
- **Auto** checks at startup and every six hours. **Auto-adjust all integrations** is a separate opt-in for the current tab and model until restart. A compatible update can trigger a model prompt when that chat is focused, connected, idle and free of drafts or queued messages. Automatic requests require web, downloads, installation and test access. Each detected version pair is requested once while armed.
- Metadata checks contact official release feeds without sending chat content or consuming model tokens. **Review update prompt** lets you copy the proposed changes or explicitly send them. Sending a prompt uses the selected model and may install software. Checking versions does not verify tool operation or sign in to a provider.

Use `/update` for Clanker-Code’s own checkout and `/setup-tools` to add missing components.

## What appears

- **Voice** covers local speech, recording, playback, speech recognition, optional conversion and supported singer tooling. Use **/voice** to choose a language, voice or engine. Only supply voice models you are authorized to use.
- **3D & animation** in Creative mode settings (`/creative`) or directly via `/animation` offers Blender models and video or a Linux C++23 Vulkan render. Run `/render-check` for a temporary render and encoder test before changing a driver. See the [render guide](creator.md#3d-models-and-animation).
- **Creative mode** and **Video Creator** link to image, animation, audio and analysis tooling when relevant. Existing creative selections are preserved.
- **Studio**, **Machine & tools**, **REA** and the companion settings provide entry points to missing requirements. The optional CLI adapters have their own group. Provider logins, personal tokens and bot identities are outside setup.
- **Hardware** is used to narrow choices. Model size must fit the current device and free memory at execution time. For an eligible Linux GeForce setup, GPU Unlock status is a read-only compatibility check. An existing target is skipped. A loaded module alone cannot demonstrate an actual speedup. The wizard leaves firmware, drivers, boot files and power settings unchanged.

A paired client configures the computer hosting the session. In a container the scan sees only its visible filesystem and devices. A component installed in a private prefix may need to be pointed at the correct location. A narrowly scoped setup may offer no recommended items because all remaining items are optional.

## Print a plan from the command line

Run from the application directory, which is `app/` in a public checkout. Use the bundled Node runtime if the portable install supplies one.

```sh
node tools/studio.mjs setup-tools --list
node tools/studio.mjs setup-tools --feature voice --json
node tools/studio.mjs setup-tools --only kokoro-model,whisper-model
node tools/studio.mjs setup-tools --feature creator --all
```

These commands only print local information. For **--only**, use IDs from the current list. An already satisfied or unknown ID is rejected. The interactive picker also applies the active chat's access settings and verifies the reviewed selection again immediately before sending.
