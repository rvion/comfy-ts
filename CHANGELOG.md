# Changelog

<!-- made from .shipkit/releases/ by sk bump: edit those files, never this one -->

## 2.25.1 (2026-11-29): every LoRA picture shows in the panel

### Panel

- **LoRA pictures served as octet-stream show in the panel**: A LoRA whose picture LoRA Manager serves as `application/octet-stream` (a `.webp` on a Windows box) showed « no preview » in the LoRA picker: the panel kept only bytes labelled `image/*`. It now reads the image from its bytes, so every picture LoRA Manager has shows. A picture that failed while ComfyUI was down is tried again each time the picker opens, instead of staying blank until a page reload.

## 2.25.0 (2026-11-28)

### Package

- **Node 22.12 is the minimum**: `engines.node` goes from `>=20` to `>=22.12`. `ink` 8 (the terminal UI) and `nanoid` 6 need node 22, and `nanoid` already did in earlier versions. `require('comfy-ts')` needs 22.12, the first version that can `require()` a dependency published as ES modules only, which three dependencies are. Node 20 reached its end of life in April 2026. Under bun nothing changes.
- **Every dependency at its latest**: All dependencies are at their latest versions, with two majors: `ink` 8 and `image-meta` 0.3. The exports of `comfy-ts` and `comfy-ts/web` are the same. One type follows `image-meta` 0.3: in `MediaImage.metadata`, `width` and `height` are now `number` (they were `number | undefined`), and an animated or multi page image also has `animated` and `pages`. The type declarations now ship as one file per source file under `dist/`, with a `.d.cts` twin for `require()` consumers, in place of one bundled `index.d.ts`. `import … from 'comfy-ts'` and `comfy-ts/web` resolve the same types as before.

### Types

- **A progress frame is typed with its prompt and node**: `NodeProgress`, the data of a `progress` websocket frame, now has the optional `prompt_id` and `node` that ComfyUI sends with it.

## 2.24.0 (2026-11-24)

### Workflows

- **Paid partner API nodes run with your Comfy account key**: ComfyUI's partner nodes (Kling, MiniMax, Flux Pro and the other `api_node` nodes) call a paid service billed to a Comfy account, and need the account key in each prompt. Give it once on the host with `comfy.host({ id, comfyOrgApiKey })`, or for one run with `run({ comfyOrgApiKey })`; it is a string, or a function read only when such a run starts, so a key can come from a secret store at that moment. It is sent only with a prompt that holds a partner node, and it never goes into the workflow saved in output files, the execution snapshot, an error or a log. A prompt with a partner node and no key now fails before anything is sent, with a `ComfyOrgApiKeyMissingError` that names the node and how to set the key, so nothing is queued or billed by surprise. On Comfy Cloud, the host's `apiKey` is used when no account key is set.
- **Video, sound and 3D outputs carry the tag of the node that saved them**: An image output already carried the `tag` of the node that saved it. Videos, sounds and 3D files now carry it too, so a graph with two SaveVideo or two SaveGLB nodes tells its outputs apart in `execution.videos`, `execution.audios` and `execution.models3d`.

### Fixes

- **A large image sent over the websocket always arrives**: A run that saves through SaveImageWebsocket could end with « success, no image » when the image was large (16 MB and more over a slow link): the run watchdog took the wait for the frame still in transit as a silent socket and finished the run without it. Such a run now waits for its frames up to `host.runSilenceMaxMs` (30 s) before it checks the queue, so the image comes back.

## 2.23.0 (2026-11-23)

### Workflows

- **3D outputs: meshes, splats and point clouds come back with the run**: A workflow that saves a 3D file (SaveGLB, SaveGaussianSplat, SavePointCloud and other nodes that return ComfyUI's 3d output) now gets it back like an image: `execution.models3d` lists each file (glb, gltf, ply, spz, obj, stl, and any other extension as a plain file) downloaded next to the images, and a file that failed to download is in `execution.models3dErrors` with the reason. In the web panel, a run's 3D files show as rows in the gallery with their name, size and a download link, and the run reply of the local HTTP API lists them too. The new example 18-world turns one picture into a 360° panorama (the HY-Pano 2.0 LoRA on Qwen-Image-Edit) and a mesh of the scene (MoGe), and the panorama's left and right edges join without a seam.
- **An input of several types accepts an output of any of them**: Some nodes take an input that lists several types, such as SaveGLB's `mesh` (`MESH,FILE_3D_GLB,…`). The generated SDK refused an output of one of the listed types there, and the graph builder could crash when it wired one. Both now accept an output of any listed type, and a wiring that matches none of them fails with a clear error.
- **A run survives a dropped connection**: A run whose websocket dropped and reconnected while ComfyUI worked could wait forever with no error: ComfyUI sent the rest of its events to the old connection, and after some reconnects the connection stayed open but received nothing. The reconnect now keeps the same session. When the whole connection has heard nothing for a moment, the runs that heard nothing either ask the server where they stand, less and less often while it stays quiet: a run that ended without its events reaching the client finishes from the server history with its outputs, a run still in the queue keeps going, and a run the server no longer knows (it was cancelled, or the server restarted) fails with the reason in `execution.data.reason`. A connection found deaf this way reconnects by itself. A healthy run costs no extra request, and a server whose queue or history is not shaped like ComfyUI's (Comfy Cloud) is left alone. `host.runSilenceMs` (1 s) and `host.runSilenceMaxMs` (30 s) set when it asks.

### Web panel

- **Faster thumbnails in the web panel**: The thumbnails of image presets and rich choices are made with Bun's own image API when the panel runs under Bun, so they need no native module there; under Node they still use sharp.

## 2.22.0 (2026-11-23)

### Web panel

- **Output widgets: relight a photo with its depth and normal maps**: A workflow can now name a widget the web panel draws over its outputs. Tag the images (b.SaveImageWebsocket({ images }, { tag: 'depth' })) and list widget.relight({ image, depth, normal, albedo, roughness, metalness, specular }) in defineWorkflow({ widgets }): the panel shows the photo lit by a point light you drag over it, with the wheel for nearer or farther, shadows from the depth map and drifting light motes. The new example 17-relight runs a depth model, a normal model and Marigold material maps for it. The CLI and the terminal UI keep the tagged images as plain outputs.
- **Choices that show what each option is**: A choice var can describe each option: `.ui({ options: { <value>: { label, description, thumb, date, size, quality, speed, tags } } })`. The web panel then draws the choice as its own dropdown: each row shows a picture, a name, a short description, badges for the date, the size and the speed, and a quality bar from 1 to 5. A list of 8 options or more gets a filter box, and the arrows, enter and esc keys work. An optional choice starts with a « none » row, and a choice with a single option still opens and says that it is the only one. A thumb is a url or a local path next to the workflow file.
  ![Choices that show what each option is](https://shipkit.fra1.cdn.digitaloceanspaces.com/public/release/e2225e1bc324044ac1ee70b079c7b49bd157642da252e10c07afb6f80cac7e93.png)
- **Image presets**: `v.image(default, { presets: { label: path or url } })` puts one-click starting files under the field, each with its thumbnail; audio and video vars take the same option. A url preset downloads once, when a run first uses it. A local preset that is not on this machine shows greyed out instead of failing. The field also shows the current image as a thumbnail.
  ![Image presets](https://shipkit.fra1.cdn.digitaloceanspaces.com/public/release/4617fc803140aeb715f82e588c489b260b523ba10df6f03165ea0e8687dd7496.png)

## 2.21.0 (2026-11-21)

### Hosts

- **Spread runs over several GPUs**: comfy.leastBusy(hosts) returns the host with the shortest queue; pass it to run({ host }). It counts the jobs in each server queue and the runs this process started that the server has not seen yet, so runs started together spread over the hosts. A host that does not answer is skipped.

### Workflows

- **Each run keeps the var values it was called with**: run() now reads the var values when you call it, not after it connects: set a var, call run(), set it again, call run(), and each run uses its own value. A workflow can also run on another host than the one that defined it, whatever its id.

## 2.20.2 (2026-11-20): The pitch first

### Docs

- **The README and the npm page open on the pitch**: The first line now says what comfy-ts is for: an efficient way to create, run, maintain and operate your ComfyUI workflows, for humans and agents. The package description on npm says the same, then what you get: a TypeScript SDK typed from your own install, a CLI, a terminal UI, a web panel and a guide for coding agents.
- **The trailer at the top of the README**: The README opens with the comfy-ts trailer: its picture links to the video on YouTube (1:39).

## 2.20.1 (2026-11-19): Latent previews on fast runs too

### Web panel

- **The web panel catches the latent preview of a fast run**: The panel already showed the latent preview, but it read a running prompt every 700 ms, so a sampler that ends within a second showed none. It now reads every 150 ms while a prompt runs; an idle panel asks nothing, as before.

### TUI

- **No warning of a changed host before the first run**: The TUI header said « changed: +N node types, re-codegen » on a host whose schema was simply not loaded yet. The warning now shows only when a loaded schema really differs from the host.

## 2.20.0 (2026-11-19): A host by its id alone

### Hosts

- **A host by its id alone**: `comfy.host({ id: 'my-gpu' })` now finds the address that `comfy-ts gen --id my-gpu --host <url>` saved in `.comfy-ts/hosts/my-gpu/host.json`. Committed code names no machine: the address stays in `.comfy-ts/`, which you gitignore. A `url`, or a `host` and `port`, in the call still wins.
- **An id with no saved address still imports**: The module loads, logs the reason once, and the first `connect()` or `run()` throws with the path it looked at and the `comfy-ts gen` command that writes it. The file is read again at each use, so a `gen` run under an open TUI or `serve` works without a restart.

### Examples

- **The bundled examples name their host by id**: The `examples/rvion` modules call `comfy.host({ id: 'windows-1' })` and carry no address. Run `comfy-ts gen --id windows-1 --host <your ComfyUI>` once to point them at your own server.

### Docs

- **The agent guide teaches the id form first**: `comfy.host({ id })` with no address is now the default first step of the guide for coding agents.

## 2.19.0 (2026-11-17): Claude Code skills in the package

### Agents

- **Claude Code skills ship with the package**: `comfy-ts skill install` gives Claude Code five slash commands in your project: `/comfy-ts-setup`, `/comfy-ts-workflow`, `/comfy-ts-convert`, `/comfy-ts-run` and `/comfy-ts-guide`. `--user` installs them for every project of yours, and `--dir <skills-dir>` picks the folder. Run it again after an upgrade: a skill file you edited is never overwritten without `--force`, and the command names it.
- **The GitHub repo is a Claude Code plugin marketplace**: The same skills, for a project that does not install the package: `/plugin marketplace add rvion/comfy-ts`, then `/plugin install comfy-ts@comfy-ts`.
- **The agent guide says when code compiles before the first codegen**: With `noUncheckedIndexedAccess` on, run the codegen first.

### Docs

- **A clearer README**: One line and three sentences say what the library is, then one table sends you to the part you came for. It is up to date with 2.18: the Manager section, dynamic group inputs, the 73 cloud workflows over 43 model families. The first run command now names a local example.

## 2.18.1 (2026-11-17): Installs that say when they cannot tell

### Manager

- **An install can say that its outcome is unknown**: `manager.installModelOutcome(model)` and `manager.installPluginOutcome(pack)` return `'installed' | 'failed' | 'unknown'`. `unknown` means the client lost sight of the task while the Manager may still be installing: refetch the list and read the status before you install again. `installModel` and `installPlugin` still return `true` only for a verified install.
- **A failed status request no longer ends an install**: The wait goes on until the host has not answered for `timing.pollGraceMs` (default 2 minutes). Before, one failed request made the install resolve `false` while the Manager was still downloading.
- **An install removed from the queue fails at once**: On the Manager 4.x default UI, a queue reset from the Manager UI or another client used to leave the install waiting for the whole `installTimeoutMs`, 1 hour by default.
- **A pack install is checked against what is installed**: On the Manager 4.x default UI the Manager installs by repo name, and a few repo names belong to another pack. An install the Manager calls successful now fails when the pack does not show up as installed.
- **A requirement the host cannot decide is no longer treated as missing**: `host.matchRequirements` returns `false` only for a requirement known to be missing, and warns with the name of each one it cannot decide. `host.checkRequirements(reqs)` returns `{ missing, undecided }`: queue installs for `missing` only. `isModelInstalled` and `isPluginInstalled` are `true` only for a known install, so read `getModelStatus` and `getPluginStatus` to tell "not installed" from "cannot decide".

### Workflows

- **A workflow whose subgraphs contain themselves fails at once**: It fails with a `subgraph-cycle` error that names them. Before, the import never returned. Nested subgraphs that would expand to more than 100,000 nodes fail with a `subgraph-too-large` error.
- **A long chain of nodes with a missing required input no longer overflows the stack**: It gives the `missing-required-input` error. Importing a large workflow is also faster.

## 2.18.0 (2026-11-17): Installs on current ComfyUI-Manager, typed dynamic groups

### Manager

- **Installs work on current ComfyUI-Manager**: `manager.installModel` and `manager.installPlugin` go through the Manager's install queue on every Manager generation: the legacy custom node (V3.x) and the pip Manager 4.x, with its default UI or its legacy UI. Before, they called routes that Managers no longer serve and always resolved `false`. Both now resolve only when the Manager ran the install and the result is checked, so a large model can take minutes. `timing.installTimeoutMs` (default 1 hour) bounds the wait. A refused install logs the route and what the host said, and a refusal by the Manager 4.x security policy names the settings it wants.
- **Plugin and model status on every Manager**: `fetchPlugins`, `fetchModels`, `isPluginInstalled`, `getPluginStatus`, `isModelInstalled` and `getModelStatus` work again on Manager V3.x, whose list changed shape, and now on the Manager 4.x default UI, which serves no list: there the view is built from what the host has installed and the bundled registry. A pack or a model the host cannot decide has the status `unknown` in `getPluginStatus` and `getModelStatus`, and the yes or no checks `isPluginInstalled` and `isModelInstalled` answer `false` for it. On the 4.x default UI `update-available` is never reported.
- **`manager.api()` says which Manager the host runs**: It returns `{ generation: 'v3' | 'v4-legacy-ui' | 'v4', version }`.
- **`manager.configureLogging` throws when the host does not serve its route**: A change of behavior: no current Manager serves it. Before, it returned the error page as text.

### Types

- **Dynamic group inputs are typed**: ComfyUI 0.45 adds `COMFY_DYNAMICGROUP_V3` inputs, used by `LoadLoraModel.loras` and `LoadLoraTextEncoder.loras`. The generated sdk types them as a list of rows with at least one row, `b.LoadLoraModel({ model, loras: [{ lora_name, strength }] })`, and a workflow that uses them imports and exports the way the editor saves it. Before, these nodes could not be built from typed code.

### Runs

- **An interrupted run settles**: `execution.done` now resolves as a failure when the server interrupts the run. Before, it never resolved.
- **No noise for events a server sends by design**: Asset seeding, agent status and Manager queue events are ignored by name. A type that is really unknown prints one error per type per connection, not one per frame.
- **A host whose node sends a three part input spec connects without a schema error**

### Workflows

- **`toWorkflowJson` exports dynamic combos and widgets fed by a link**: They are exported as the editor saves them. Before, a dynamic combo became an empty slot, and a widget fed by a link lost its value, which shifted every widget after it on the next import.
- **Official templates import more exactly**: A seed inside a dynamic combo no longer shifts the widgets after it (every `TextGenerate` node was affected). Widget inputs of custom types such as `BOUNDING_BOXES` and `COLORS` keep their value. A subgraph widget that feeds a slot input reaches the prompt. A workflow file with a text `last_node_id` or empty slot fields loads. When every output of a converted workflow misses a required input the import throws, and when only some do it warns and names the outputs ComfyUI will skip.

### Examples and data

- **24 new cloud examples**: mage-flow (text and image to image, base and turbo), minimax-h3, ltx2 and ltx23 (text and image to video), netayume, hidream-o1 (text and image to image), chronoedit, ace-step15 and stable-audio3 (text to audio), boogu text to image, krea2 image to image, and model variants of z-image, qwen-image, anima, ernie, flux1 and flux2.
- **Fresh data**: The bundled Manager registry lists 6054 node packs and 565 models. The Comfy Cloud catalog in `examples/comfy-cloud/sdk.d.ts` has 3893 node types.

## 2.17.1 (2026-11-03): A clean exit, linked autogrow inputs

### CLI

- **`comfy-ts serve` on a taken port exits at once**: It prints one line naming the port, the bind and the process that holds it, then exits with code 1. Before, it hung at full CPU and held no port. The serving banner now prints only once the socket listens.
- **Stopping `comfy-ts` never leaves its bun process behind**: The node wrapper forwards SIGINT, SIGTERM and SIGHUP to the bun process it starts for `tui`, `serve` and `run`, and that process exits when its parent dies, a SIGKILL included.

### Workflows

- **`toWorkflowJson` exports autogrow inputs linked**: An autogrow input (like `TextEncodeQwenImage21.images`) becomes one linked slot per instance, so the exported file opens in the ComfyUI editor with its sources connected and runs the same graph. A literal inside an instance throws. A seed's `control_after_generate` is now written as a real mode, the one the config names or `fixed`, never `false`.

### Web panel

- **Confirm and text prompts are drawn in the web panel**: Deletes, renames, the draft overwrite, the ComfyUI restart and the enhancer's new master prompt and new llm buttons now work in an app window built on WKWebView, where `window.prompt` and `window.confirm` return at once.
- **The prompt enhancer never turns the model's own lines into yours**: A `// ` or `- ` line the model writes is always dropped, and only the lines you kept come back. Before, with no kept lines in the input, a model could echo your subject as a `- ` line, which the rewrite then applied as a negative.

## 2.17.0 (2026-09-29): Live previews, and comfy-ts run

### Runs

- **Live previews per run: `run({ onPreview })`**: Every sampling step hands the callback the image so far: `{ promptId, bytes, mime, nodeId, nodeName, step, metadata }`. It threads through `DefinedWorkflow.run`, `ComfyWorkflow.run` and `start`. Opt in: a run without it decodes no frame, and `host.latentPreview` is now built only when read. A preview never becomes an output, and a `SaveImageWebsocket` output never reaches `onPreview`. `host.fetchPreviewMethod()` says whether the host was launched with `--preview-method`, without which ComfyUI sends no preview at all. The web panel's live preview now follows the run that produced it, on any host.

### CLI

- **`comfy-ts run`: one generation from the command line**: `comfy-ts run anima-t2i --prompt "a knight in the rain" --out knight.png` runs a module's draft headless, with live progress. Every var is a flag, `--<var>-file` reads a text var from a file, and `--out` says where the output goes (several outputs are numbered, a folder keeps the server's names). `--json` prints one line with every output path, for scripts and agents. The module is found in the current folder, then in the bundled examples, by its key or a unique part of it (`folder/name` narrows). `comfy-ts run <name> --help` lists its vars. It runs the exact path `comfy-ts serve` runs: the same draft loading, input checks and seeds.

### Examples

- **Example 16: a voice from a description**: `16-tts-voice-design` speaks one sample line in a voice you describe (Qwen3-TTS VoiceDesign through TTS-Audio-Suite). The clip and the line are what `15-tts-voice-clone` takes, and `comfy-ts run` writes the line beside the clip as its transcript, so a consistent voice for many lines is two commands.

### Web panel

- **⌘W closes the open draft tab**: It does so while another tab is left. On the last tab it closes the window, in a desktop app window (WKWebView). A browser keeps ⌘W for itself, so there it always closes the browser tab.

## 2.16.0 (2026-09-28): Model vars

### Vars

- **Model vars**: `v.model('UNETLoader.unet_name', { default, filter })` inside a `vars: (v) => …` lambda is a choice over the host's own file list for that loader input. The slot name autocompletes, and the value is typed as that slot's union, so it feeds the loader with no cast. `default: null` means "the workflow decides". In `comfy-ts serve`, the refresh-schema action lists a file the host just got without a restart, and a picked file the host no longer has stays picked and is reported.

### Examples

- **The krea2 and anima examples take a checkpoint**: `04-krea2-turbo-t2i` lists every krea file on the box (default: the turbo model), and `10-anima-t2i` lists every anima file (default: none, the model choice decides). A finetune you download is picked in your draft and never has to be written into the workflow file.
- **Text to speech in a cloned voice**: `examples/rvion/15-tts-voice-clone.cflow.ts` drives the TTS-Audio-Suite node pack: pick an engine (Chatterbox Multilingual v3 by default, Qwen3-TTS, Fish Audio S2 Pro, CosyVoice3, OmniVoice) and a language, give a voice clip and its transcript, and the text comes back in `execution.audios`. A short synthetic English voice ships in `examples/media/`, so it runs out of the box.

### Web panel

- **Esc no longer beeps in a native window**: Closing a popup with esc in an app window built on WKWebView (such as a desktop wrapper) also played the system "invalid action" sound, because the panel left the key unhandled. Every esc handler of the web panel now claims the key.

## 2.15.0 (2026-09-28): Audio and video in, video out

### Vars

- **Audio and video inputs**: `v.audio(path)` and `v.video(path)` join `v.image(path)`: the same plain path value, the same TUI picker (filtered to that medium), the same serve file gate. `await someVar.loadInWorkflow(wf)` uploads the file and returns its loader node: `LoadImage`, `LoadAudio` or `LoadVideo`. The file is named by its hash, so a rerun does not upload it again. An empty var throws `MediaVarEmptyError` (`ImageVarEmptyError` is the same class).

### Runs

- **Video outputs come back to your code**: `execution.videos` lists every video an output node wrote (`SaveVideo`, `SaveWEBM`, VideoHelperSuite's `VHS_VideoCombine`), with the same shape as `execution.audios`. An animated webp or gif stays an image. Before, a saved mp4 landed in `execution.images`.

### Web panel

- **Drop media on a var**: An image, audio or video var takes a file dropped from the desktop, or a result dragged from the gallery. Every result also carries one `→ <var>` button per var of its medium in the open workflow. An unsaved result is uploaded first, so the var always holds a local path. A drop of the wrong medium is refused with the reason on the row.
- **The web panel plays video results**: In a player, blurred like images when blur is on. The run reply carries `videos: [{ filename, mime, url, absPath }]`, and with saving off `GET /video/<promptId>/<ix>` serves the file from memory.
- **`POST /upload` takes files up to about 200 MB**: So a video fits. The other routes keep their 10 MB cap.

### Examples

- **A new soundtrack on a video**: `examples/rvion/14-video-soundtrack.cflow.ts`: the frames of one file, the audio of another, muxed back at the fps you pick. `exampleMediaPath()` resolves the bundled sample video and audio it defaults to.

## 2.14.0 (2026-09-25): Results that survive a reload

### Web panel

- **Recent results survive a reload**: The serve process keeps its last 50 run replies in memory, and the panel shows them again after a reload (`GET /results`, `DELETE /results[/<promptId>]`). Unsaved images and audio keep their bytes under one memory budget, `memoryBudgetMb` in the serve settings (default 100). Past it the oldest bytes go first, and the newest output always stays. A server restart forgets everything.
- **Ephemeral results say so**: An unsaved image or audio result has an "ephemeral" pill in its corner. A memory button beside blur shows the MB used and lets you pick the budget (25 MB to 2 GB).
- **A failed run explains itself**: The reply's `error` is one readable line (`<node type> (node <id>): <exception>: <message>`), never an object. The panel shows the full text under the prompt preview, where you can select it or dismiss it.
- **A shortcuts popup**: A `shortcuts` row in the menu (and a keyboard icon on the folded rail) lists every key the panel binds, grouped by where it works.
- **Arrow keys in the lightbox**: ↑ ← and ↓ → open the previous or next image of the gallery.
- **The output row moves like a field**: Drag its label to put it anywhere in the form. The position is remembered per workflow.
- **A softer theme**: The menu, tab bar and preview side have their own tinted surface, split from the form by thin lines. A picked option is tinted, not a solid block. Tabs are larger. Checkboxes are toggles. Number sliders show a filled track. The prompt selection is a pale blue with black text.
- **The lora strength slider spans 0 to 1**: The number beside it still takes any value.
- **A tab switch no longer opens the lora picker**: Nor does it move the cursor into the prompt after an earlier ⌘O or ⌘P.

## 2.13.0

- **Audio outputs come back to your code.** `execution.audios` lists every file an audio output node wrote (`SaveAudio`, `SaveAudioMP3`, `SaveAudioOpus`, `PreviewAudio`): filename, mime type, bytes, and the local path when `run({ save })` is on. The bytes stay exactly as the host wrote them. A failed download lands in `execution.audioErrors`.
- **The web panel plays them.** Each audio result shows a player and a download link. The run reply carries `audios: [{ filename, mime, url, absPath }]`, and with saving off `GET /audio/<promptId>/<ix>` serves the file from memory.
- **New example: YuE2 text to music** (`examples/rvion/11-yue2-t2a.cflow.ts`). The first prompt line is the style and the rest is the lyrics. ABC planning is a choice (full, melody, off), and the plan shows as a text result next to the song.
- **New example: Stable Audio 3 Medium** (`examples/rvion/12-stable-audio-3-t2a.cflow.ts`): music, instruments, sound effects or one-shots from one description. With `reprompt` on, a local Qwen3.5 2B first rewrites the description with the official template's instructions for the chosen category.
- **New example: ACE-Step 1.5 XL** (`examples/rvion/13-ace-step-15-xl-t2a.cflow.ts`): a song with vocals from a caption and lyrics, with the turbo, sft or base model, and bpm, key, beats per bar and language as settings.
- **A grouped ⌘K omnibox with tags.** Each workflow is one row, with an icon for what it makes, its folder muted, and tag chips at the line end. Its drafts are indented under it. Type a tag (`audio`, `image`, `video`, `text`, `llm`, `edit`) to list every workflow that carries it, and add more words to narrow the list. The panel reads the tags from the graph (what the output nodes receive), and `defineWorkflow({ tags })` adds your own. The index reply carries `tags` per workflow.
- **New keys: ⌘B folds the menu column, ⌘D duplicates the open draft, F2 renames it.** The blur moves to ⌘U. F2 is pressed on its own, as in the TUI; ⌘R stays the browser's reload.
- **A menu column in the web panel.** Workspace (where `.comfy-ts/` lives), root (the folder serve scans), workflow, draft and host are stacked in a resizable left column. It opens with ☰ and the name, then plain sections (workspace, workflow, draft, host, preview) instead of boxed cards. In the draft section, `duplicate this draft` and `new draft from defaults` create an auto-named draft and open it at once (a trailing number goes up, `shot 007` becomes `shot 008`, and a name without one gets `-2`), and a rename row does what F2 does. Fold it to an icon rail with ☰ or ⌘B, and the panel remembers its width and whether it is folded. Results placed on a side make three columns. On a phone the column is a drawer behind ☰, and a slim top bar names the workflow and the draft. The preview placement buttons (off, below, left, right, corner) are a `preview` section in the column, with the current placement in words under them, and the preview header keeps only what the preview shows. Workspace and root are read-only, and a click copies the full path. The index reply carries `workspace` and `root`.
- **Open drafts as tabs.** A tab bar over the work area lists every draft you opened, named by its draft (a name two workflows share also shows its workflow). A click jumps to it, × or a middle click closes it. ⌘1 to ⌘8 pick a tab, ⌘9 the last one, ⌘PageUp and ⌘PageDown step through them. A click on the open tab shows its name to edit, then duplicate, new default and delete. The serve process keeps the list (`GET` / `PUT /tabs`), so every window shows the same tabs, and `.comfy-ts/serve-tabs.json` keeps them across restarts.
- **Results by column count.** One number, 1 to 8, replaces the fit and grid buttons and the size slider: 1 draws each result as wide as the preview panel, 2 half, and so on. A result is its image alone; its title and delete button show over it on hover.
- **One run row.** Run and a stop square side by side (red while a run can be stopped), then `Clear N queue` and `Erase N img`, each carrying the count it acts on. Blur is one toggle button with its key inside, and a blurred image shows that key over it. The blur no longer spreads past the image's edges.
- **A copy button beside each prompt preview** copies the whole text, negative lines included.
- **The console opens at its last line** and follows new lines while you stay at the bottom.
- **Separate lora image sizes** for the form and the loras popup.
- **Thin scrollbars** in the panel's colors, instead of the system's wide dark ones.
- **Prompt completion is opt in per workflow, lora words included.** A prompt without `tags` completes nothing, even when its loras add words.
- **`inc` and `dec` seeds step on every run of a queue.** A queue of runs under `inc` used to alternate between two seeds.
- **Audio plays in WebKit.** The server answers byte ranges (`206 Partial Content`) on every binary reply, and sends its length, so Safari and WebKit app windows play the audio outputs. Chrome already did.
- **`build({ dry: true })`** builds a graph only to read it: image loads use the local file hash and upload nothing, and `lastWorkflow` does not change.
- **Quiet connect to ComfyUI 0.37.** A current host sends `null` for some node display names, tooltips and `output_is_list` entries, and object defaults for curve, trim and crop widgets. These now validate, so a connect no longer prints about 1300 schema warnings. Generated sdk comments show the node name when the display name is null.

## 2.12.0

### The web panel

- **A real prompt editor.** Comments are dim and italic, negative lines red, weights show their number. ⌘↑ / ⌘↓ (or ⌃↑ / ⌃↓) changes the weight of the selection or of the tag under the cursor by 0.05, and 1.0 removes the parentheses. ⌘/ comments lines, ⌘⇧- moves lines into the negative prompt, ⌥↑ / ⌥↓ moves lines. A tag written twice, a tag a lora already adds, and a tag in both prompts get a wavy underline that says why. An estimated token count shows under each box.
- **Booru tag completion, per workflow**: `v.prompt(text, { tags: url })` completes tags from a list, sorted by post count, with aliases. The url is a local path (relative to the workflow file) or an http(s) url, fetched once and cached under `.comfy-ts/cache/tags/`. comfy-ts ships no tag list. `{ url, underscores: true }` keeps `long_hair` as written, `artistPrefix: '@'` prefixes artist tags (Anima wants it). Literal parentheses in tags are escaped so ComfyUI does not read them as weights. The active loras' words are offered too. `weights: false` marks a model that ignores `(text:1.2)`: the editor underlines every weight instead.
- **`//` after text is a comment too**: `1girl, red hair // try blue` sends `1girl, red hair`. A url keeps its `//`.
- **Live previews**: `defineWorkflow({ previews: { prompt: (vars) => string } })` shows text computed from the values on screen under the generate button, refreshed as you edit and foldable. Nothing runs and nothing is written to compute them.
- **No jump when a run starts**: the running card keeps its image frame at the final size from the first moment, with the progress bar drawn over it, so the latent preview and the finished image take the same space.
- **Choices with zero or several options**: `v.choice(opts, null, { select: 'zero-or-one' })` holds one option or none (clicking the lit button clears it), `v.choice(opts, [], { select: 'many' })` holds any number (every button toggles). The value is typed `T | null` or `T[]`, and serve, the panel and the TUI all accept exactly that shape.
- **Groups of vars**: `.ui({ group: 'sampling' })` on consecutive vars draws them as one tinted block, `groupColor` picks the tint.
- **Easier to read**: labels are right-aligned with their (?) first, tooltips are larger and light on the dark page, the preview head captions its groups and blur has its own button, stop and clear queue are separate buttons, lane names sit on the left of their lane, and a loras var's filter shows only in its popup.
- **Side preview you can resize**: with the preview on the left or right, the form and the preview are two full-height panels with a handle between them. The split is remembered per side.
- **One label column, your width**: labels never wrap, drag the column's edge to widen or narrow every label at once. A cut label shows whole in its tooltip.
- **New tooltips**: they flip and shift to stay on screen, and never get clipped by a scrolling list.
- **Per-option looks and conditional fields**: `.ui({ options: { safe: { icon, color } } })` gives each choice its own icon and color, the selected one filled with it. `.ui({ activeWhen: { model: ['aesthetic', 'base'] } })` keeps a field visible but disabled until the condition holds. A condition naming a var the workflow does not have fails when the workflow loads.
- **Calmer lanes and loras toolbar**: a lane is a name pill (click to switch it on or off, drag to reorder, double-click to rename) with a ⋯ menu; a lora lane adds loras through a dashed card at its end. The loras toolbar is add, a ⋯ menu and the count.
- **A new draft from the workflow's defaults**: the first button in the draft box asks a name and creates a draft with the values the workflow declares, whatever the open draft holds.
- **Workflows can style their vars**: `.ui({ description, icon, color, labelColor, background, border })` on any var. A description shows as a (?) after the label, an icon is a 24×24 svg path or a whole svg, colors are any css color.
- **Buttons read at a glance**: every button in a var row has the same height, the selected button of a group is filled with the accent color, and the actions that start something (new draft, add loras) are outlined in it.
- **Prompt and loras vars can hold named lanes.** Click `lanes` on a prompt or a loras row and the value becomes one lane; add more, rename them, reorder them, switch any off. The run merges the active lanes top to bottom: prompt lanes join as lines (each lane keeps its own `//` comments and `- ` negatives), lora lanes become one LoraLoader chain. In code the value is `string | { lanes: [{ name, prompt, active }] }` for a prompt and `record | { lanes: [{ name, active, loras }] }` for loras, so a workflow can also start in lanes. A laned prompt edits in the TUI as text with `# name` header lines.
- **The words a lora adds to the prompt are chosen per lora.** Above the prompt box, each active lora shows one line: its name, how many of its words are kept, the words. Clicking it opens the list with a checkbox per word, plus all and none. A word left out is not sent, and the choice is saved with the draft.
- **A paused lora stays paused after a reload**, with its strengths and its place, and a lora you add goes to the end of the row so nothing on screen moves.
- **The prompt refiner talks to any OpenAI-compatible server**: llama.cpp's `llama-server`, ollama, vllm. Pick `llama.cpp / ollama / vllm` as the provider and give it the base URL including `/v1` (for example `http://localhost:8080/v1`). The key is optional.
- **The host refreshes itself.** The panel checks every 15 seconds whether the host's node list or the lora manager's list changed, and refreshes both in one go when they did. A lora you just downloaded shows up without a button or a restart; the only exception is a model drive on exFAT (see below). A lora the lora manager knows but ComfyUI has not listed yet carries a warning that says so.
- **Thinking can be turned off on those servers.** Effort `off` asks the model's chat template to skip reasoning, and any other value asks it to think first. A local thinking model left on can spend the whole token budget reasoning and return an empty answer.
- **The refiner, rebuilt.** LLM configs are files, `.comfy-ts/llm-configs/<name>.json` (provider, base url, model, thinking effort), so every browser and window shares them; API keys stay in the browser and never reach a file or the server. The modal lists the configs and the master prompts as two columns of tabs; each config shows whether its server answers, and its model list loads by itself. The job fills the rest: your text, the rewrite, and three actions. A tab's pen opens its settings or its master prompt over the job. A workflow with no master prompt picked yet opens on the one whose name shares a word with it.
- **Refiner keys**: ⌘E opens the refiner on the first prompt, and ⌘E again rewrites. ⌘⏎ still means generate: in the refiner, with a rewrite ready, it generates the draft with the rewrite in place of the prompt and leaves the prompt as it is ("try it"). ⌘I writes the rewrite into the prompt.
- **The refiner's input belongs to the draft.** What you type in it is saved in the draft file, under a `$enhance` key beside the values, one text per prompt (and per lane), so each draft keeps its own and a reload opens on it. With nothing typed yet the input shows the prompt, and `use the prompt` goes back to it. Draft readers ignore the key, and the TUI keeps it when it rewrites a draft.
- **Negative and comment lines survive a rewrite untouched.** The refiner sends only the rest to the model and puts every `- ` and `// ` line back afterwards, each on its own line, so a model cannot glue a negative onto its last sentence.
- **History**: a history button under every prompt and beside the refiner's input lists every prompt you ran (or refined) since the page opened, newest first, with how long ago and from which workflow. Search by words, arrow through the list to see each full text, enter to restore it. It is kept in memory only.
- **Omnibox**: ⌘K or ⌘J (or a click on the workflow name) searches every workflow and draft; enter opens it.
- **More keys**: ⌘P puts the cursor in the first prompt, ⌘O opens the first loras picker, ⌘B toggles the blur. The key shows under the label it jumps to.
- **The loras popup keeps still.** A lora you pick stays in its place in the grid and turns green; its image then pauses or resumes it like the card in the form, and only the ✕ in its corner takes it out. Your palette sits in a column on the right. A paused lora shows a large pause mark on its image, in the popup and in the form. Clicking a lora's title opens its details, and the image size is a small slider in the ⋯ menu.
- **Results fit the panel, or a grid.** Fit shows one image per row at the panel's width; grid shows them at the size you set, as many per row as fit.
- **Latent preview in a corner**: while a run goes, a small card over the results shows the latent and the progress, and the last image stays where it is until the new one lands. This is now the default; full size and off are the other two choices.
- **Nothing in the preview panel moves by itself**: the generate button keeps its size during a run, the queue and results counts are small fixed chips with a ✕, a run error takes one reserved line, and a collapsed live preview is always two lines.

### Extras

- **New: `extra/comfyui-fresh-model-lists`**, a ComfyUI extension for models on an **exFAT** drive. On exFAT, Windows does not update a folder's date when a file is added, so ComfyUI's model list cache never expires, and a lora you just downloaded stays invisible until you restart ComfyUI. The extension adds a 2 second age limit to that cache. Copy the folder into `ComfyUI/custom_nodes/` and restart once.

## 2.11.0

### The web panel

- **The loras popup sorts three ways**: by folder (grouped, the host's order), by name, or by date added (newest first, from the lora manager's file date). The choice is kept in the browser, and the sort runs before the card limit, so a lora added today is never cut by it.
- **The panel tells you when the host changed under it.** A new lora, a removed model or a new node type on the box lights the refetch button with what changed (`⟳ +5 loras`). The panel checks at start, after a refetch or a restart, whenever the host answers again after going quiet (a restart you did yourself), and lightly every minute while the tab is open. Hosts whose catalog is committed, like Comfy Cloud, are left alone. The TUI shows the same on its header's host line, and a re-codegen clears it.
- **The panel has a favicon**: the comfy-ts icon.
- **Trigger words show under every lora card in the form**, and a missing one says why: the words, `no trigger words` (civitai was asked and lists none), `never fetched` with a button that asks the lora manager to fetch that lora from civitai, `not on civitai` with a retry (civitai has no version of that file, a private or local lora), or `not in the lora manager mirror` with a sync button. Hiding lora titles hides the words too, never the state.

### Examples

- **`wan22-t2v`, `wan22-i2v`, `wan22-5b-t2v` and `capybara-i2v` typecheck again** against the cloud catalog shipped in 2.10.0, which made the `SaveVideo` format required. They always ran; only the types rejected them.
- **`07-local-llm-text-gen` follows ComfyUI 0.37**, where `TextGenerate` gained a second text output (`thinking`): the answer is read from `generated_text`.

## 2.10.0

### Examples

- **Qwen Image 2.1, locally.** [`08-qwen-image-21-t2i`](examples/rvion/08-qwen-image-21-t2i.cflow.ts) and [`09-qwen-image-21-edit`](examples/rvion/09-qwen-image-21-edit.cflow.ts) mirror the official templates (ComfyUI 0.37 or newer, three model files from `Comfy-Org/Qwen-Image-2.1`). The edit example keeps the reference image's size, and its `remove background` preset is the official background removal template.
- **Three new zoo rows on Comfy Cloud.** [`ltx25-t2v`](examples/comfy-cloud/ltx25-t2v.cflow.ts) and [`ltx25-i2v`](examples/comfy-cloud/ltx25-i2v.cflow.ts) (LTX-2.5: a half resolution pass, a 2x latent upscale and a refine, with a soundtrack generated alongside the video), and [`minimax-music3-t2a`](examples/comfy-cloud/minimax-music3-t2a.cflow.ts) (a full song from a structured caption and tagged lyrics). The committed cloud catalog is regenerated.

### Fixes

- **A node passed to an autogrow input no longer throws at build.** The generated types accept a whole node for an instance key such as `'images.image_1'`, like any IMAGE input, but building threw `input not found`. The node now links through its output of the slot's type. Passing an explicit output always worked.

## 2.9.0

### The web panel

- **The panel can be embedded, and the embedding page can talk to it.** Inside an `<iframe>` the panel speaks a small `postMessage` protocol with its parent window. Every message carries a `comfyTs` discriminator. Only the parent is listened to: a message from any other window is ignored. The parent's origin is pinned from its first message, and later messages from another origin are ignored. Out: `ready` once the panel has booted with a draft open, or `error` with `code: 'boot'` when it cannot boot (the workflow list failed, no workflows, the opening draft unreadable). `selection` with `{module, draft}` whenever the open draft changes. `state` with `{module, draft, values}`, sent only once the parent has spoken: as the reply to a request, and without being asked after the user edits the form (on the autosave's debounce), switches draft, or a run writes its seeds back. `result-action` when one of the host's buttons on a result card is pressed, carrying the image url, filename, index, module, draft, seeds and the prompt text at click time. Before the parent has spoken, only `ready`, `selection` and the boot error go out. In: `host-actions` with `[{id, label, title?}]`, drawn on every result card and in the lightbox (an empty label or a repeated id is dropped). `set-prompt` with the text for the form's prompt var (the var declared `v.prompt`, else a text var named like a prompt that is not a negative prompt). `?prompt=<text>` on the panel url fills it at open. `set-selection` with `{module, draft}` switches workflow and draft (an unknown draft opens `default`). `set-values` with `{values}` sets vars by name through the same rules as an edit in the form. `get-state` asks for the form. Each `set-selection`, `set-values` and `get-state` gets exactly one reply: `state` with `request` naming it (a `set-values` reply also lists the names it did not apply in `rejected`), or `error` with `request` and a `code`: `unknown-module`, `select-failed`, `superseded` (the user switched away while it loaded) or `no-form`. Messages sent while the panel is still loading, or while it switches draft, wait and are applied in order. The message types ship as types from `comfy-ts/web`: `PanelToHost`, `HostToPanel`, `PanelState`, `PanelError`, `PanelResultAction`, `PanelHostAction`, `PanelRequest`. A plain tab sees none of this: nothing is drawn and no listener is installed unless there is a parent window.

## 2.8.0

### Run a local LLM from TypeScript

- **An llm run is visible in the web panel.** A workflow whose whole product is text used to report `no image outputs` and nothing else: the run reply only carried `images`. It carries `texts` now, and the results panel renders them — the answer as selectable monospace with a copy button, and a reasoning model's `<think>` block folded behind a toggle rather than dropped, since it is the only explanation of a bad answer.
- **You can watch the model write.** ComfyUI has a channel for text published DURING a node (a binary websocket frame, replacement semantics per node) that several nodes already use and core `TextGenerate` never does. It is wired through now: live text reaches `execution.progressText`, the `onProgress` callback, the cli run line, and the results panel, where the answer builds up as it is produced — the reasoning shown while it is the only thing there is, then the answer.
- **[`extra/comfyui-textgen-stream/`](extra/comfyui-textgen-stream/) is the ComfyUI node that makes `TextGenerate` use that channel.** Copy the folder into `ComfyUI/custom_nodes/` and restart. It wraps the per-token sampler for the duration of one call rather than reimplementing the sampling loop, so what it generates is identical to core; it just says so as it goes. `07-local-llm-text-gen` feature-detects it and falls back to core `TextGenerate` on a host without it.
- **The run card shows the executing node's own counter** either way — `TextGenerate 427/1024` tokens, `KSampler 12/20` steps — instead of only a global percent. Without the streaming node that counter is the whole live signal, since a text graph has no latent preview to fall back on.
- **`v.text` takes options: `v.text(x, { multiline: true })`** renders a growing box instead of a one-line field, for text that is a paragraph by nature — an llm instruction, a system prompt. `v.text(x, 'label')` still works.

- **Text outputs come back.** `execution.texts` holds every string an output node published, in arrival order, each tagged with the node that emitted it; `execution.text` is the last one. Until now only images were collected, so a graph ending in `PreviewAny` returned nothing. This is what makes ComfyUI's core `TextGenerate` node usable from here: a chat model loads through the ordinary `CLIPLoader` path and its answer lands in `execution.text` — no api key, no second service.
- **New example, [`07-local-llm-text-gen`](examples/rvion/07-local-llm-text-gen.cflow.ts)**: expand a short image prompt with a local model. Run it with `--sweep` and it reports which text encoders on your own host actually generate, and how fast — an encoder-only T5 or CLIP has no `generate` and fails there by design.

### Security

`comfy-ts serve` has always said it has no auth, and it is meant for a machine you trust. These close the gaps that let a LAN peer, or any web page you happened to open, reach further than that:

- **The launch screen states the no-auth exposure on every start**, not only when you bind beyond localhost. Cross-origin calls stay open, because a browser page is a first-class client here (`comfy-ts/web` uses serve as its bridge from another port) — which also means a page you visit can reach the API on your own machine whatever the bind address. That is worth saying every time rather than hiding behind a flag.
- **Image vars enforce the file types they advertise.** A payload naming any readable path had that file uploaded to the ComfyUI host (a third party, for a cloud host); only `existsSync` stood in the way. The extension list in the descriptor is checked now, directories are refused, and neither reaches the queue.
- **A downloaded image input is capped at 50MB and no longer reports the upstream status.** There was no size limit at all, so one URL at a large file could exhaust the process, and echoing the remote status back turned an image var into a port scanner for everything the box can reach. The status goes to the server log instead.

### Vars

- **Text and prompt vars can ship PRESETS**: `v.text(x, { presets: { 'terse tags': '…', 'krea2 paragraph': '…' } })`, same option on `v.prompt`. The row gets a small `presets ▾` button in the web panel and `P` in the TUI (advertised in the keybar only on a row that has some); the menu lists each label with a dim peek at its first line, marks the one your text still is, and picking one replaces the field. It is a shortcut, not a mode: nothing is stored about which preset you used, and the row's revert dot puts the draft value back. The TUI overlay filters on the label AND the text, since what you remember of a preset is often a phrase inside it.
- **[`07-local-llm-text-gen`](examples/rvion/07-local-llm-text-gen.cflow.ts) ships six instructions** — expand one sentence, krea2 paragraph, cinematic photo, anime cel, terse tags, translate to English — plus a few subjects to try them on. The instruction IS the workflow there: the same 4B model writes a paragraph or a tag line depending only on that text, so switching one is now a keystroke instead of a paste. [`04-krea2-turbo-t2i`](examples/rvion/04-krea2-turbo-t2i.cflow.ts) gets five sprite-factory prompts, two of them carrying `- ` negative lines.
- **Your prompt-enhancer library IS a preset source**: `promptEnhancerPresets()` returns every `.comfy-ts/prompt-enhancers/*.md` as `{ file name: text }`, so a paragraph you tuned behind the panel's ✨ button is offered by the workflow too, with no copy. Spread it beside whatever the workflow declares: `presets: { ...INLINE, ...promptEnhancerPresets() }`. The read is pure, so importing a workflow never creates that folder; only the panel seeds it. The store moved to `src/promptEnhancers.ts` (it is library-level now, not a serve detail) and the name gate to `src/utils/safeName.ts`.
- **A workflow can declare the seed MODE it runs in**: `v.seed(517, { mode: '+' })`. It is the SPEC default, so a draft with no seed of its own starts there and `reset()` comes back to it, unlike `setMode()` which only changes the live value. The old `v.seed(n, 'label')` form still works. `examples/rvion/04-krea2-turbo-t2i` uses it: a tuning session wants each run to be a new image.

### Fixed

- **A prompt the host refuses now says why.** ComfyUI answers a rejection with a non-200, its own message and per-node details, and no `prompt_id`. The reply was validated as if it were a success, so the console showed `prompt_id must be a string (was missing)` twice and threw away the sentence naming the node and the value. It now reads: `ComfyUI refused the prompt: Prompt outputs failed validation · node 12: Value not in list — lora_name: '…' not in (list of length 200)`.
- **A lora only the lora-manager knows is honestly labelled, and the way out is one button.** It is still offered, but ComfyUI refuses a prompt naming a file it has not scanned. Refetching the schema does NOT help: that re-reads what ComfyUI reports, and only restarting ComfyUI makes it re-read its models folder. The loras row grows a `restart ComfyUI` button while such a lora is in the palette, and both it and the ⚠ badge say that plainly.

### The web panel

- **Fixed: the ComfyUI console toggle forgot itself on reload.** It was the one view setting deliberately reset at boot; it now rides the same localStorage blob as the preview placement, the latent toggle and the lora view switches. A test pins that every one of them is both written and read back, so a toggle cannot silently stop persisting again.

- **The Krea 2 refiner that ships with the panel was rewritten from Krea's own prompting guide.** The old one capped a rewrite at 80 words while the model is documented as doing its best work on long detailed prompts, so the refiner was throwing away the reason to run it. It now expands into the picture your line implies: subjects keep their own attributes, spatial words stay grounded, a medium you named (photo of, 3D render of, painting of) is never traded for an easier one, an already dense prompt gets polished instead of inflated, and text you want rendered comes back in "quotes" the way Krea 2 wants it. `// ` comment lines and `- ` negative lines still survive verbatim. A `refine-krea2-prompt.md` you already have on disk is untouched; delete it to get the new one.

- **Fixed: under `+` the seed field never moved.** Every image really was different — the server keeps its own continuation and the draft file was never rewritten — but the number on screen sat on its first value, so the panel looked stuck. A finished run now reports the seed it used and the form takes it, which the autosave carries into the draft; the server continues from there, so nothing is skipped.

- **The workflow tree starts closed**, on every width: the panel is a form, and a tree taking a column of it before you asked for one is chrome. It has its own close button and a header naming it now, so the way out is visible from inside — which is also how you learn that the workflow name is the way back in. Your last choice is still remembered.
- **The panel's URL is shareable.** The selected workflow and draft ride the address bar (`?workflow=04-krea2-turbo-t2i&draft=sheep%20fun%202`) and follow every switch, rename and duplicate, so the link on screen always opens what you are looking at. Someone opening it lands on that exact draft: the URL wins over whatever their browser last had, which is the point of sending one. A link naming a workflow or a draft the server no longer has falls back instead of failing, and params the panel does not own are left alone.

- **The results panel defaults to the right, and every placement is a button now.** There was an `auto` mode meaning "right on a wide screen, bottom on a narrow one": no button could show it as selected, so the panel sat in a placement nobody could name — and clicking the lit button fell back into it. It is gone. A click sets a mode, the selected button always says where the panel is, and a side column stacks under the form on a phone without changing which mode you are in.
- **Results can sit LEFT of the form too**, a fifth placement in the button group. The corner placement got an icon from the same family (a filled corner inside the same frame) instead of a pin, which said "sticky" while every sibling said where.
- **The head boxes lay out in 4, 2 or 1 column**, and they measure the form column rather than the window — a results panel on the side halves the space they have while the viewport is unchanged, so a width media query would answer the wrong question. Even splits only: wrapping used to be able to leave three boxes on one line and one alone below. The form also gets some air under them, instead of the first var sitting flush against the boxes.
- **Fixed: the page scrolled when it had nothing to scroll**, and the side results column overflowed past its own scrollbar once it held several images. The column was sized against the whole viewport while living inside a padded scroll container, so it was always taller than the room it had; it now subtracts that padding exactly, and measures `dvh` so a phone's browser chrome counts. The 48px of bottom padding left over from a fixed run bar went too: everything that floats there is sticky, so it takes flow space and needs no clearance.
- **Fixed: a latent preview opened in the lightbox was frozen.** It kept showing the exact frame you clicked, never updated as the run progressed, and never became the finished image. The lightbox now follows the run and promotes itself to the picture that run produced the moment it ends, which is the reason to open a latent big in the first place.
- **How many loras the picker draws is yours to set, and the default is 200.** It stopped at 60 cards, which hides most of a real collection; the `… N more` line carries the number now, so you can take it further if your box and your collection are up to it. Kept in this browser, clamped to 1..2000 because every card is an image request. A browser still holding the old default of 60 picks up 200 once, since that value was stored whether or not anyone chose it.
- **The seed row is `=` `+` `?`, the value, and the dice.** `fixed / +1 / -1 / random` spelled out was a row of prose wider than the input it belongs to; the symbol is the mode, and the sentence lives in the tooltip. `-` is still a real mode a draft can hold, so it shows up only while it IS the mode and disappears once you pick another — the row never misreports the draft.
- **Running is ONE line.** The generate button, the queue and the result count were three stacked blocks: a button, a panel listing every pending prompt by name, and a gallery header. They are now `[generate] queue: 3 clear · 9 results clear`, each part appearing only when it has something to say. The per-prompt queue rows are gone with it — a count and one clear is the whole decision, and a prompt already sent to the host was only ever telling you it could not be cancelled. It also puts the queue where the button is: with the results panel on the side, it used to sit alone at the bottom of the form.
- **Fixed: ⌘A / ctrl+A selects the text of the field you are in** (the prompt box, the lora search) instead of doing nothing. The panel installs several window-level key handlers and a drag layer over the rows; the select-all is now performed explicitly whenever focus is in a text field, and left to the browser everywhere else.
- **The label is the drag handle.** The grip that appeared on hover at the start of each var label is gone; the label itself reorders the row.
- **The page is slimmer.** Inputs, buttons and button groups lost padding, and the run button is a normal-sized button that shows its `⌘⏎` shortcut instead of only tooltipping it.
- **Lora previews toggle between fit and fill.** A third button beside 🖼/🏷 crops the preview to the card or fits the whole image inside it; the choice persists like the other two.
- **On a phone, labels stay beside their control.** Stacking label-over-control doubled the height of every row; the label column just gets narrower now. Prompts and loras still take the full width, because they need it.
- **Dead CSS removed** (`.form-head`, `.head-actions`, `.img-cell`, `.img-actions`): rules no element had used since the header was redrawn.
- **Fixed: an edit made while a save was in flight could be lost.** The panel only remembered what the server had CONFIRMED, so undoing a change back to that value during an open request wrote nothing and the value you had just undone landed on disk, under a "saved" label.
- **Fixed: the lora keywords listed above a prompt were in the wrong order.** They followed the order you dragged the cards into, while the run injects them in the var's option order, so the preview and the prompt disagreed the moment you reordered.
- **Fixed: a draft that fails to load no longer leaves the previous one on screen.** It stayed editable with its autosave already stopped, so edits silently went nowhere while the header still read "saved".
- **Fixed: lora previews, trigger words and the details sheet follow the host you picked**, instead of the workflow's own host while the manager link opened the other one. The console header names the host the lines actually come from too.
- **Fixed: opening one lora's details then another's could show the first one's description** under the second one's name.
- **Fixed: a failed lora-manager lookup says so** instead of rendering an empty sheet that reads as "this lora has nothing to say".
- **Fixed: renaming a draft and then clicking another draft no longer silently duplicates it.** Enter commits the name (the field says so); clicking away cancels.
- **Fixed: a malformed stored ui-state no longer blanks the page.** The remembered field order is shape-checked on read.
- **Fixed: on a Windows host, a lora only the lora-manager knew was offered and then refused.** The picker built its names with the host's own separator while the API built the same list with `/`, and the two are compared as raw strings — so picking one answered `unknown lora(s)` on generate. Both sides call one function now.
- **Fixed: the panel could keep running an old bundle for days.** `/web/app.js` carried no cache header, so browsers applied heuristic freshness and reused the copy they already had: you reload, the server has the new code, and the page does not, which makes every fix look like it never landed. The shell and the bundle are `no-store` now, and the script url carries a hash of the bundle, so changed code is fetched under a url the cache has never seen.
- **The title bar is gone.** It named the app and held a burger that opened the workflow menu; clicking the WORKFLOW box does that, so the bar only spent a strip of every screen. The page is tighter everywhere else too: smaller head boxes, rows and gutters.
- **The results column never grows past the page.** With images on the right, a run history taller than the window dragged the whole document down, so reading a var meant scrolling past a stack of pictures. The column now sticks to the top and scrolls inside itself; the form column stays put.
- **The run bar is just the run button, and disappears when there is nothing to run.** The `draft values` / `N vars changed this session` prose and its `revert all` link took a whole line to say what a broom button at the right of the DRAFT box now says in a tooltip. The broom only appears when something is actually changed, and sits outside the button group so it cannot shove the other buttons sideways. With the run button living in the results panel and no error to show, the bar is not rendered at all instead of leaving an empty strip.
- **The var label column sizes itself.** It was a fixed 150px slab, so a form of short labels pushed every control halfway across the screen. It now fits the longest label, capped, and still lines up across rows.
- **A lora card drags from anywhere on it**, and carries no grip at all. It disarms itself for one gesture when you press on a control, so the strength slider, its number, the switch and the ✕ all still work; the picture and the card's own padding are what starts a reorder.
- **The strength value has room** — a signed two-decimal value like `-0.55` was clipped.
- **The kind tag moved into a tooltip.** `int`, `seed`, `loras` were printed under every label, on their own line and out of alignment with the control beside them. Hover the label when you want it.

### Fixed

- **Restarting ComfyUI from the TUI or the panel actually restarts it.** The call used `GET /api/manager/reboot`, which answers 404 on ComfyUI-Manager V3 (the route is POST now), and both callers treated any failure as the expected mid-reboot disconnect — so the button reported a reboot while the process kept running. It POSTs, falls back to GET for an older Manager, and a host that refuses now says so: 502 from the panel, "reboot refused" in the TUI.
- **Running a workflow on a host you never connected threw instead of hanging forever.** The prompt was accepted and really ran on the server, but its websocket messages routed to a session that was not yours, so the run never finished and never failed: no error, no timeout, nothing to read. It now says which call is missing. `host.defineWorkflow(…).run()` connects on your behalf and was never affected.

### Dynamic combos are typed

- **A `COMFY_DYNAMICCOMBO_V3` input is a discriminated union now**, one member per option, each carrying that option's own inputs as dotted keys: `sampling_mode: 'on'` unlocks `'sampling_mode.temperature'`, and a key from a branch you did not select is a compile error. Previously the whole widget typed as an opaque slot, so these inputs could not be spelled at all — including every knob of `TextGenerate` and of the partner nodes (OpenAI, Gemini, Claude, OpenRouter) in the committed cloud catalog.
- **The branch fills itself.** The host declares those branch inputs required and defaults none of them, so a missing one is rejected with `400 required_input_missing`. Absent ones are now filled from the schema at serialization and the keys of unselected branches are dropped, which is what the ComfyUI frontend sends. `b.TextGenerate({ clip, prompt })` runs on the host's own sampler defaults.

### The serve launch screen

- **`comfy-ts serve` prints a readable launch screen.** Colors when the terminal has them (and never when the output is piped or `NO_COLOR` is set, so `serve > log` stays greppable), a rule between workflows instead of a wall of text, and a box at the end holding the web UI url, the JSON index, and every other address the machine answers on. Bound to localhost it also tells you the flag to open it elsewhere: `--host 0.0.0.0` (`--bind` is the same flag).
### The web panel, first pass

- **The sidebar is a tree again.** Workflows were listed flat with their folder dropped, so six workflows from one directory looked like six unrelated entries. Folder, then its workflows, then their drafts.
- **The header follows the TUI**: a labelled box each for workflow, draft and host, with the draft's own actions inside the draft box and the autosave state as its legend instead of a line of its own.
- **Choose where a workflow runs.** The host box is a picker when the process knows more than one host, remembered per workflow, with a reset to the workflow's own host. Same override the TUI has.
- **Saving is a knob, not a mystery.** The last row of the form turns writing to disk on or off, and names the folder under `.comfy-ts/outputs/` this workflow writes to. With saving off, images stay in memory and are still shown (and still returned by `curl -H 'accept: image/*'`) instead of coming back as blanks.
- **Results placement is yours**: none, below, left, right, or pinned to the corner. Pinned keeps the newest image in the bottom right corner with the generate button, so the knobs and what they produce are on screen together on a phone.
- **Fixed: the ✕ that removes a lora from the palette was unclickable** on every card but the last of each row — the strength inputs overflowed the card and the next card covered the button.
- **Fixed: the newest image vanished in pinned mode**, leaving only the latent preview, as soon as a run finished.
- **Fixed: duplicating a draft did nothing** when the browser had started suppressing dialogs. The new name is typed inline in the draft box now, no native prompt.
- **The prompt shows what the loras will add to it.** A prompt declared with `loraKeywordsFrom` gets its active loras' keywords prepended at run time; they are listed above the box now, updating as you toggle loras, instead of only appearing in the generated image.
- **Restarting a host reports what it is doing.** Every host action shows its outcome (the message was computed and dropped, which is why restart looked like a dead button), and a restart is watched: the panel says "waiting for the host to answer again" and tells you when it is back, or gives up loudly after two minutes.
- **Refetch the schema from the panel**: a button in the host box re-downloads `object_info`, rewrites `sdk.d.ts`, and re-resolves the lora vars of the workflows already loaded, so a lora your ComfyUI has just learned becomes selectable without restarting anything. A selection the host no longer lists is dropped and named in the reply.
- **The lightbox zooms.** Scroll to zoom around the cursor, drag to pan, double click to fit.
- **Tooltips are instant.** Every button explains itself the moment you hover, through a tiny CSS tooltip instead of the native one that waits a second and cannot be styled. It opens under the button's left edge, so a tip on the leftmost button never runs off the screen.
- **The lora card, redrawn**: uncropped preview, remove button back in its corner, the on/off switch beside the name, and ONE slider labelled `m+c` — click that label to set model and clip apart, click again to tie them. A lora whose two values already differ opens split. The sliders are drawn rather than left to the browser's default chrome, and the ✕ is an always-visible overlay inside the picture's own box.
- **The lora sheet carries civitai's own description** and the example images the lora manager keeps, fetched live from the extension when you open a card. The description is rendered as text, never as html. When the manager has no example-images path configured, it says that instead of showing nothing.
- **Clicking a lora tells you what it is** — display name, base model, trigger words, the keyword it injects, tags, notes, size, path and its civitai page, from the lora-manager mirror. Clicking a card no longer toggles it: an explicit switch does that, and it is a real switch rather than a word.
- **Fields reorder by dragging.** Drag a var's label to move its row; the order is remembered per workflow.
- **Loras reorder by dragging too**, and their order rides in the draft itself (the record's key order IS the order).
- **Fixed: pausing a lora moved it to the end of the row.** Pausing wrote the lora out of the record entirely, so it lost its slot. It keeps its place now, on and off.
- **The lora picker respects the workflow's own filter, and says what it is.** A var declared `v.loras(/krea-?2/i)` offers only matching loras — including the manager-only ones, which previously came in unfiltered and put the whole catalogue back in a narrowed picker. The filter is printed beside the palette and in the search placeholder.
- **Search results are grouped by folder**, split on either separator, so `krea2/styles` and `krea2/characters` read as the folders they are on disk.
- **Loras the manager knows but Comfy does not are selectable.** The picker offers the union of ComfyUI's own enum and the lora-manager mirror for that host; the extra ones carry a warning icon saying they are only known to the lora manager, not yet listed by Comfy itself. The API accepts exactly those names too, so a lora dropped on disk works before the server rescans, while a typo is still refused.
- **A sync button re-downloads the lora metadata** from the lora manager on the current host (names, trigger words, previews), with the same refusals as `comfy-ts loras`: a partial or unreachable sweep leaves the mirror untouched rather than deleting loras that are alive on the host.
- **The lora section links to the host's lora manager** (`http://<host>/loras`), for the host the workflow currently runs on.
- **The host box acts**: interrupt the running prompt, drop the pending queue, or restart ComfyUI on that host (the TUI's host actions, over `POST /hosts/<host>/<action>`). A host that refuses answers 502 rather than reporting success.
- **The ComfyUI console on demand**: a toggle in the preview box shows the host's log lines (`GET /hosts/<host>/logs`), polled only while it is open, and closed on every fresh load. Lines are folded by the same assembly the TUI uses, so ANSI is stripped, a progress bar collapses to its last state instead of repeating, and text from a Windows host is not mangled.
- **Every header box is two lines**: what you are on, then what you can do to it. The preview box carries placement on the first line and the latent-preview and console toggles on the second.
- **The lora controls moved above the palette**, left aligned, and a newly added lora appears first in the row instead of last.
- **The header navigates**: the workflow name opens the workflow menu, and the draft name is a dropdown of every draft of that workflow. A pen button renames the current draft (the file is renamed), beside duplicate and delete.
- **The lora picker is keyboard-first**: the filter is focused with its text selected when the popup opens, and enter adds the first match.
- Icons are SVG everywhere, so a button looks the same on a phone as on a desktop; the seed modes are one segmented control aligned with their input.

## 2.7.0

### The prompt refiner runs on a local model too

- **Open WebUI is a second provider**, so the refiner can run on a model on your own box instead of a cloud one. Pick the provider in the modal, point it at your Open WebUI URL, and the API key is optional for a box that has no auth. Keys, base URL and selected model are kept per provider, so switching never sends a cloud model id to a local server.
- **A local model's `<think>` block never lands in your prompt.** Reasoning models served through Open WebUI stream their thinking inline with the answer; it is split out into the thinking pane, including when a tag arrives split across two chunks.
- **The model list no longer comes up empty on a local server.** Open WebUI does not report per-model capabilities, so "thinking only" now hides only models that explicitly report no reasoning support, instead of everything whose support is unknown. Reasoning effort is sent to OpenRouter only, since a local backend rejects the field.
- **Master prompts are files: `.comfy-ts/prompt-enhancers/<name>.md`**, beside your drafts. Edit them in your editor or in the modal, where they autosave to disk. They are markdown, because a master prompt is a paragraph you want to read. New, duplicate, rename and delete act on the files. Upgrading from 2.6.0: master prompts previously lived in browser storage and are not carried over, and the folder is seeded with `refine-krea2-prompt.md` the first time the modal opens.
- A provider that cannot be reached now says which URL failed and that a local server needs `CORS_ALLOW_ORIGIN` set, instead of reporting a bare "failed to fetch".

### Serve

- **`comfy-ts serve --host 0.0.0.0` for another machine** — your phone, or a tailnet peer. Bound beyond localhost, the startup print lists every address the machine answers on, with tailscale addresses labelled, so you can copy the URL instead of looking it up. `--bind` keeps working as the same flag, and the no-auth warning still prints on every non-loopback launch.
- **Delete a draft from the web panel.** The form header's delete removes the draft file through `DELETE /drafts/<module>/<draft>`; deleting `default` resets it to the workflow's own values rather than losing anything.
- New routes: `GET /prompt-enhancers` lists the master prompts, `PUT /prompt-enhancers/<name>` writes one, `DELETE /prompt-enhancers/<name>` removes it. Enhancer names go through the same check as draft names, so a name in the URL cannot escape the folder.

## 2.6.0

`comfy-ts serve` grows a web control panel: open the same URL in a browser and every var of every draft is a real form control, with your edits saved back into the draft the TUI reads.

### Security

- **Fixed: a draft name in the URL could escape the drafts folder.** `GET /drafts/<module>/<draft>` and `POST /generate/<module>/<draft>` built a file path straight from the URL segment, so a percent-encoded separator (`..%2F..%2Fsomething`) read any `.json` file the serve process could reach: the GET returned its contents, and the POST loaded it as the run's variable values. Since the API answers with permissive CORS headers, any page open in your browser could do this while `comfy-ts serve` was running. Present in every version since 1.3.0, when serve landed. All four draft routes now share one name check, and anything outside it is a 404. If you have run `comfy-ts serve` on a machine with untrusted browsing, this is the release to take.

### The web panel

- **Every var kind has its control**: prompt textarea (with the `//` comment and `- ` negative line hints), sliders for ranged numbers, seed mode buttons (fixed, +1, -1, random) with a dice roll, size presets plus free `W×H`, image path/URL with browser upload, preview and clear, and a lora palette (below). Cmd+Enter or Ctrl+Enter generates from anywhere.
- **Drafts are live, like the TUI.** Edits autosave into the selected draft, so a prompt you type in the browser is there after a reload and in the TUI. Drafts duplicate from the form header. Nothing is lost when you switch drafts or close the tab mid-edit.
- **Queue.** Every click on generate queues another prompt; the queue panel lists them and drops any pending one individually or all at once. A queued prompt keeps the values you saw when you clicked, while seeds follow the draft's own policy, so a queue of four under `random` gives four different images.
- **Live feedback while running**: a progress bar and the latent preview, straight from the host.
- **Loras as a palette.** The row holds the loras you picked and nothing else: click a card to pause or resume it in place, adjust model and clip strength inline, and the popup is where you browse everything as a gallery of preview images with the model names and trigger words from your lora mirror. Images and titles each have a persistent hide toggle.
- **Results gallery**: click any image for a lightbox with copy to clipboard, open in a tab and delete; results clear individually or all at once.
- **Works on a phone**: collapsible menu, touch-sized controls, results below the form instead of beside it.
- The panel ships prebuilt in the package and needs no build step, no extra dependency and no network: the JSON API is unchanged and still the only thing a non-browser client sees.

### Prompt refiner

- **A ✨ button on every prompt var** opens a refine modal that rewrites your prompt through a thinking model on OpenRouter, streaming both the answer and the model's reasoning. Master prompts live in a named library you can add to, rename, duplicate and delete, and the one you used last is remembered per workflow; one refiner for Krea 2 ships as a starting point. Nothing touches your prompt until you press apply, and the original stays beside the rewrite for a second pass. Your OpenRouter key is stored in the browser and sent only to OpenRouter: the serve process never receives it.

### New HTTP routes

- `PUT /drafts/<module>/<draft>` writes a draft (the panel's autosave and duplicate ride it). `GET /run/<module>` reports the live run, `GET /run/<module>/preview` serves its latest latent frame. `POST /upload` stores a browser file for an image var. `GET /lora-info/<host>/<lora>` and `GET /lora-preview/<host>/<lora>` serve a lora's display name, trigger words and preview image from your local mirror.

### TUI

- **Kitty graphics protocol support in the preview panel.** Kitty and Ghostty showed half-block ANSI art because detection only knew the OSC 1337 terminals; they now get real images, with PNG transcoding where the protocol requires it. `COMFY_TS_NO_ITERM_IMAGES=1` still disables images in every terminal.
- Fixed: an image previewed from one overlay could land in another one opened while it was still loading.

### Fixes

- **A seed mode no longer leaks between drafts.** After running a draft set to random, other drafts of the same workflow reported random as their default; with the web panel autosaving, that could be written into their files and silently turn a fixed seed into a rolling one.
- **Latent previews follow the right workflow.** Two workflows generating on one host could show each other's preview image; frames are now matched to the prompt that produced them.
- `SeedVar` exposes `defaultMode`, the mode a reset restores, so introspection reports the specification's default rather than whatever the last run left behind.

## 2.5.0

- **MobX 7 + mobx-react-lite 5.** The deps move to `mobx@^7` and `mobx-react-lite@^5` (React 18+). MobX 7 removed the annotation namespace, so the TUI store annotates with the named `observableRef` export instead of `observable.ref`. The factory forms this package uses elsewhere (`observable.map`) are unchanged, and the public API is untouched.
- If your app pins MobX 6 in the same dependency tree as comfy-ts, stay on 2.4.2: two MobX copies in one tree make every observable invisible across the boundary ("There are multiple, different versions of MobX active").

## 2.4.2

Three ways `comfy-ts loras` could report success while quietly losing loras. All present in 2.4.0 and 2.4.1.

- **Fixed: a truncated sweep was written as if complete.** If the host returned an empty page while its own `total` said more loras were coming, the sweep counted as finished and the partial result overwrote your mirror — printing a green summary and listing the dropped loras as "gone from the host". 2.4.0's promise that the command "refuses to write a half-finished sweep" only held for some truncations; it holds for all of them now.
- **Fixed: a host answering HTML or an empty body threw** instead of returning a result, so `comfy-ts loras` died with `Failed to parse JSON` and the TUI preview showed a generic error. A ComfyUI reverse proxy serving its SPA fallback on an unknown route hits this.
- **Fixed: any error status on the first page was reported as "the extension is not installed".** A 500 (lora-manager rescanning its model database) or a 403 sent you off to reinstall a working extension. Only 404/405 mean absent now; anything else says unreachable and names the status.
- **Lora metadata follows the host a run will actually target.** After overriding the run host with `h` in the TUI, the overlay showed the defining host's model names and injected its trigger words. Both now come from the host the generation goes to.
- **A mirror synced while the TUI is open is picked up.** Opening the loras overlay re-reads any mirror whose file changed, so `comfy-ts loras` in another terminal no longer needs a restart to take effect.
- A failed sweep no longer leaves an empty `.comfy-ts/hosts/<id>/` behind when you typo `--id`, and a genuinely new host id is no longer refused just because other host folders exist.
- An unparseable mirror no longer silently falls back to another host's lora metadata.

## 2.4.1

- **An unreachable host now answers immediately instead of waiting out the connect deadline.** A refused TCP connection means nothing is listening, so retrying it cannot help: the websocket client reports a close that never opened instead of spending the 2s retry loop, and `connect()` rejects at once with `ComfyHostUnreachableError`. `comfy-ts serve` returns its 502 in milliseconds, so a dead host no longer costs every queued request 30 seconds each. A server that ACCEPTS but never speaks (a busy single threaded ComfyUI) is a different case and still gets the full `timeoutMs` deadline. Reconnects after a successful connect are untouched and still retry forever.

## 2.4.0

Your loras stop being opaque file names.

- **New command `comfy-ts loras`**: mirrors everything the optional [ComfyUI-Lora-Manager](https://github.com/willmiao/ComfyUI-Lora-Manager) extension knows about your loras into `.comfy-ts/hosts/<id>/loras.json` — the real model name, civitai trigger words, tags, base model, preview url, and every other field it returns, stored raw. One paged sweep, no per-file requests. `--id` defaults to the only host folder on disk, `--host` to the url the last sync used, so refreshing later is just `comfy-ts loras`. No extension on that host = a loud error and an untouched mirror.
- **Trigger words become prompt keywords by themselves.** With `v.prompt(text, { loraKeywordsFrom: lorasVar })`, an active lora that has civitai trigger words now prefixes them onto the built prompt with nothing typed by hand. A keyword you assign yourself (⌃K in the TUI loras overlay) still wins, and setting it to empty on such a lora means "inject nothing" rather than falling back to the trigger words.
- **The TUI loras overlay finds a lora by its human name.** The filter matches the model name, tags, base model and trigger words, not only the file name: every word you type must appear in one of them, in any order, so `aurora ink` and `styles wash` both land on `styles\aurora-ink-v3.safetensors`. Rows show the model name next to the file name, and lora previews come from the local mirror instead of a request.
- **⌃D in the loras overlay resets a keyword** to whatever lora-manager says, undoing a hand-typed one. Rows show a mirror-sourced keyword dim and a hand-typed one in yellow, so you can always tell which is which.
- `comfy-ts loras` **refuses to write a half-finished sweep.** If the host stops answering partway through the list, the existing mirror is left alone and the command exits non-zero, rather than silently dropping every lora past the break.
- Lora metadata is kept **per host**. Two hosts with the same lora file name no longer share one entry, so a host can never show the other's model name or inject the other's trigger words.
- New exports for building your own surface over the same data: `getLoraInfo`, `getLoraTriggerWords`, `getLoraDisplayName`, `getLoraPreviewUrl`, `loraSearchNames`, `loraSearchText`, `loraMatchesFilter`, `isLoraKeywordFromMirror`, `loraKeywordFromMirror`, `clearLoraKeywordOverride`, `reloadLoraInfoCache`, `loraKey`, and the `LoraMirror`, `LmLoraItem` and `LoraSweep` types. Every getter takes an optional host id.
- With no extension installed, or before you ever run `comfy-ts loras`, every one of these surfaces behaves exactly as it did in 2.3.0.

## 2.3.0

- **Fixed: an unreachable host hung forever instead of erroring.** `connect()` waited on a websocket that retries every 2 seconds, and a refused TCP connection is a close rather than a dead transport, so the promise never settled: scripts hung with no message, and `comfy-ts serve` never answered `POST /generate` and then queued every later request for that workflow behind the hung one. The first connect now has a deadline, `ComfyTS.host(...).connect({ timeoutMs })`, default 30s (`0` or `Infinity` waits forever, the old behaviour). Reconnects after a successful connect are untouched and still retry forever.
- A failed connect is retryable again. The rejected promise used to stay cached on the host, so once a connect failed, every later `connect()` replayed the same stale error and a host that came back stayed unreachable for the life of the process.
- New export `ComfyHostUnreachableError` (match it by `e.name`). `comfy-ts serve` answers **502** with the host id and websocket url when the host never comes up, instead of a 500 or nothing at all.

## 2.2.0

The repair release. `comfy-ts serve` was broken for every payload override in every version since 1.3.0; this fixes it and the three quieter faults that shipped with it.

### Serve, fixed

- **Fixed: `comfy-ts serve` rejected every payload override.** `POST /generate` answered `var '<name>' has unsupported kind '<kind>'` for every var, and `GET /drafts` described every var as `"payload": "string"`. The cause was `instanceof`: the package defines the var classes once in `dist/index.js` (what your `.cflow.ts` imports) and again in the cli bundle (what `comfy-ts serve` runs), so the check was always false. Discrimination is by `kind` now, which crosses that boundary. Broken since 1.3.0, when serve landed.
- **`v.prompt` vars report `kind: "prompt"`** (they used to report `"text"`, indistinguishable from `v.text`). `GET /drafts` now states the real prompt contract, and `VarKind` gains the `'prompt'` member. If you switch exhaustively on `VarKind`, add the case; a prompt var previously arrived labelled `'text'`.
- **Serve seed modes work again.** `?` never rerolled and `+`/`-` never advanced, so every `POST /generate` that omitted the seed silently reused the draft's stored value. If you worked around identical outputs by always sending an explicit seed, you can stop.
- **Serve image vars accept an http(s) url again**, and the "file not found" preflight runs again. A url used to be stored verbatim as a path, and a missing file surfaced later as a build crash instead of a 400.
- The same `instanceof` fault silently disabled prompt colouring (`//` comments, `- ` negative lines) in the packaged TUI. Fixed with it.
### Library

- **Re-encoded saves get one honest extension**: `save: { format: 'image/webp' }` now writes `shot_20260731-154210_00001.webp`. It used to append the new extension after the server's original one (`…_00001.png.webp`), which named the bytes twice and got the first name wrong.
- **`host.latentPreview.url` is revoked when the next frame replaces it.** Every preview frame used to leak its blob into the object-url registry for the life of the process (one frame per sampler step). If you hold on to a url across frames, read the bytes or re-create the url from `latentPreview.blob`; `onLatentPreview` hands you the raw bytes and is unaffected.

## 2.1.0

The TUI catches up with ephemeral outputs: saving is a visible choice, and memory-only runs are fully usable.

- **Save toggle in the vars panel**: a TUI-owned `save to disk` row sits under your workflow vars (⏎ toggles, persisted in `.comfy-ts/settings.json`, default on). Off = outputs stay in memory.
- **Editable save prefix**: while saving is on, a `save prefix` row follows — the directory appended after `.comfy-ts/outputs/`, editable in place (⏎), persisted per workflow, slashes nest subfolders, empty resets to the workflow's name.
- **Memory outputs are first-class**: the outputs box lists them as `filename (WxH, in memory)`, the preview panel renders them from the buffer, latents unchanged.
- **`i` copies without touching disk**: the image is normalized to png in memory and piped to the platform clipboard tool over stdin (macOS osascript `«data PNGf»` script on stdin, Windows base64 → MemoryStream, Linux xclip). A tmp file is written only if the piped tool fails, and the popup says which route ran. `o` (open in OS viewer) still writes one tmp file — a viewer opens a path.

## 2.0.0

The ephemeral release: images that never persist — not on the ComfyUI server, and (unless you ask) not on your disk either. The README's "Ephemeral outputs" section has the full story, including the saver × save matrix and the honest limits.

**Breaking**

- `RunSettings.saveFormat` is now `save`, and the `ImageSaveFormat` type is now `SaveOptions` (`format` optional, `'raw'` default; `save: true` is raw with default naming).
- Local disk saving is OPT-IN. `run()` without `save` keeps outputs as in-memory `MediaImage`s: `absPath` is `null` (its type widened to `AbsolutePath | null`), the bytes live in `img.buffer` / `img.getAsBlob()` / `img.getBase64Url()`, `filename` derives from the content hash. To get 1.x behavior back, pass `save: true` (or `save: { prefix: 'my-dir' }` to group outputs in a subfolder).
- The TUI and `comfy-ts serve` still save to disk (they opt in themselves, grouped per module under `.comfy-ts/outputs/`).

### Ephemeral outputs

- `SaveImageWebsocket` is a first-class output node: its images stream back as binary websocket frames straight into `execution.images`, and the server disk is never touched. The node ships with every ComfyUI install. Frames that arrive before the `POST /prompt` response are buffered in order and replayed, so no output can be lost to that race.
- `run({ ephemeral: true })` rewrites every `SaveImage` node to `SaveImageWebsocket` in the SENT prompt only — your graph stays exactly as authored — and implies `scrubHistory`.
- `run({ scrubHistory: true })` deletes the run's server-side history entry (the full workflow JSON, prompts included) after completion; failures log loudly but never fail the run. `host.deleteHistory(promptId)` and `host.clearHistory()` are the standalone calls.
- The inputs gap, stated: uploaded images persist in the server's `input/` folder (ComfyUI has no delete API); ephemeral runs referencing `LoadImage` warn once. `MediaImage.loadInWorkflow_viaBase64Node(wf)` inlines the image into the prompt instead when the host has `ETN_LoadImageBase64` (comfyui-tooling-nodes) or Easy-Use's `easy loadImageBase64`. Comfy Cloud currently ships neither.
- Video/audio savers (`SaveVideo`, `SaveAudio*`) have no websocket variant upstream; those outputs persist on the host.

### Codegen

- `SaveImageWebsocket` gets its core, unqualified key: `b.SaveImageWebsocket` (was `b['websocket_image_save.SaveImageWebsocket']`) — the node lives inside the ComfyUI repo itself.
- Cloud catalog refreshed: 48 new node types.

### Examples

- Every image example (the whole cloud zoo, the numbered rvion sequence, the browser page) saves via `SaveImageWebsocket` and leaves nothing on the server; standalone runs opt into local saving under `comfy-ts-zoo/<name>` / `comfy-ts-example/<id>`. Video/audio examples state that their outputs stay on the host.

## 1.4.0

The browser release: `import { ComfyTS } from 'comfy-ts/web'` runs the library in a browser bundle — define workflows, connect to a host over the native WebSocket, run, get bytes back, nothing touching disk.

**Removed** (stated loud): `MediaImage.generatePreview` and `MediaImage.generateMiniPreview` are gone. Both were undocumented convenience wrappers; `processWithSharp` covers them in one call (`img.processWithSharp((s) => s.resize(100).jpeg())`). Also gone: `ResilientWebSocketClient.addEventListener`/`removeEventListener` (never called; the `on*` options cover the surface), and `onWsMessageAny` now receives a structural `{ data: unknown }` event instead of the `ws` package's `MessageEvent` type.

### `comfy-ts/web`

- New package export, ESM only. Same API surface as the node entry minus the node-only bits (`exampleImagePath`, `isTuiActive`). Types work unchanged: include a generated `sdk.d.ts` in your tsconfig.
- Storage is a pluggable seam: node gets the real filesystem (unchanged behavior), the web entry an in-memory store, and `ComfyTS.create({ storage })` accepts your own backend (`ComfyStorage`: 9 sync methods + `homedir`/`cwd`).
- Browser websocket auth: an `apiKey` rides the upgrade as `?token=…` (browsers cannot set upgrade headers; Comfy Cloud accepts the query form). Custom `headers` pairs on a browser transport throw loud instead of silently dropping auth.
- Support matrix, honestly: local/LAN hosts connect directly when ComfyUI runs with `--enable-cors-header '*'`. Comfy Cloud sends no CORS headers today, so cloud from a browser goes through `comfy-ts serve`.
- Runnable browser example under `examples/web/` (`bun examples/web/serve.ts`).

### Library

- `MediaImage.metadata` and `.hash` reuse the already-loaded buffer instead of re-reading the file; `processWithSharp`/`processWithSharp_inplace` load sharp lazily and throw a clear error in browsers.
- Hashing (upload dedupe, enum names, preview cache keys) moved to a pure-JS sha1 with output identical to node's — existing hash-named uploads and caches stay valid.
- Re-encoded outputs (`saveFormat` other than `'raw'`) keep working on node and error loudly where sharp is unavailable.
- `downloadFile` uses fetch instead of node:https.

## 1.3.0

The serve release: every draft you tune in the TUI becomes a local HTTP generation API, outputs stop overwriting each other, and workflow JSON import reaches 100% compatibility with the official template corpus.

### Serve

- New command: `comfy-ts serve [dir | module]` exposes every draft of your `*.cflow.ts` workflows over HTTP (default `127.0.0.1:8288`). `POST /generate/<module>/<draft>` — or `/generate/<draft>` when only one module has it — runs the workflow: the draft's stored values are the defaults, the JSON body overrides them per request, and every value is validated before anything queues (a wrong value gets a 400 listing the allowed ones).
- `GET /drafts` describes every workflow, draft and var (kind, allowed values, ranges, defaults) as JSON — enough for a frontend to render a form. `GET /drafts/<module>/<draft>` adds that draft's stored values. Draft files are re-read on every request, so TUI tweaks apply live; serve never writes them.
- Responses block until the run finishes and return output urls served under `GET /outputs/…`; `Accept: image/*` returns the first image's bytes directly. Seed policy per draft: an explicit payload seed is fixed for that request, mode `?` rerolls every request, `+`/`-` continue from the last served value.
- Image vars accept a local path or an http(s) url (downloaded before the run). CORS is open and OPTIONS preflight is answered, so browser pages can call the API directly. Binding beyond loopback (`--bind`) prints a loud no-auth warning.

### Outputs

- Downloaded outputs are named locally instead of trusting the server filename: `stem_YYYYMMDD-HHmmss_counter.ext`. Hosts with ephemeral output dirs (Comfy Cloud) reset their server-side counter and used to overwrite the same file every run — nothing overwrites anymore, two runs in the same second included.
- A `filename_prefix` ending in `/` is a directory (it used to leak into the filename); otherwise its last segment becomes the name stem. `saveFormat.prefix` stays the explicit local override and keeps the workflow stem.

### TUI

- `i` copies the last generated image's pixels to the clipboard (macOS, Linux/xclip, Windows), confirmed by the same popup as `c`/`C`. Formats the OS clipboard cannot tag are transcoded to png first, so a webp output pastes correctly instead of silently corrupt.
- Small terminals: the frame is fixed-height, and both the tree and the vars panel window their rows with scroll markers. Non-selected var rows compact to one line while the list overflows, so the selected var can never leave the screen.

### Import / export

- Template compatibility reaches 100%: all 762 official Comfy-Org templates import structurally clean. Widgets whose real value hides behind frontend-injected button slots (Load3D family) are read and written at the right offset in both directions.
- `control_after_generate` phantom values are config-driven on export as they already were on import, so export and import can no longer disagree about a widget's run length.

### Library

- `SeedVar.reset()` restores the mode to `=` along with the value — a caller's `?`/`+` mode no longer survives a reset.
- Every var exposes `defaultValue` and `reset()` on the `AnyVar` face.

## 1.2.0

The navigation release: the TUI workflow list becomes a real tree with filtering and colors, any workflow can run on any host, and copying always tells you what happened.

### TUI

- The workflow list is a real tree: directories fold and unfold, single-child chains merge into `a/b` rows, and `/` filters as you type (esc clears, ⏎ loads). Workflows are colored by model family over a stable palette; a workflow can pin its own color via `color` in its spec. Fold state persists across restarts.
- `h` opens a host picker to override the RUN host of the loaded workflow — any registered host, or back to the workflow default. The override persists, and the header shows a yellow `⇄ overrides <id>` marker while active. `a` keeps the actions panel.
- `c` / `C` copy now always ends in a confirmation popup: green with what was copied (node count, size, a head of the json as proof), red with the exact build or clipboard error. A `building for copy…` notice covers slow builds (image-to-image workflows upload their input image at build time).
- The host status dot stops lying: a busy ComfyUI stalls NEW connections while it generates, so a probe timeout alone no longer paints the dot red — recent websocket traffic counts as proof of life, and a down dot now says WHY (timeout, dns, http status) in the host stats.
- No-arg `comfy-ts tui` reopens the last loaded workflow.
- The image picker lists dot-named directories (`.comfy-ts/outputs`, …); dot files stay hidden.
- Startup no longer shows a literal `^[[?0u` prefix on the first frame.

### Library

- `DefinedWorkflow.build()` / `.run()` accept `{ host }` to execute on a different registered host than the one the workflow module declared.
- `v.size(default, { image })` links a size var to an image var: the TUI size overlay offers a pickable `WxH  size of image '<name>'` row reading the image's actual dimensions.
- Auto-layout spreads nodes wider (horizontal gap 20 → 100, vertical 20 → 40), so workflows exported with `toWorkflowJson()` or copied from the TUI paste readable in the ComfyUI editor. `node_hsep` / `node_vsep` overrides unchanged.
- `npm fund comfy-ts` now points at the project's sponsor page.

### Examples

- Hand-written examples move to `examples/rvion/` (the cloud zoo stays in `examples/comfy-cloud/`); new `06-qwen-image-edit` mirrors the official qwen image edit 2511 template, with a toggle for the 4-step lightning lora.

## 1.1.0

The model zoo release: 46 ready-to-run cloud workflows, a real image picker in the TUI, and a registry mirror that doubled.

### The example zoo

- `examples/comfy-cloud/`: 45 new workflow modules transcribed from the official ComfyUI templates, named `<family>-<mode>` across 32 model families: t2i (sdxl, sd3.5, flux1, flux2, qwen-image, z-image, chroma, hidream, omnigen2, kandinsky5, krea2, and more), i2i edits, t2v and i2v video (wan 2.1/2.2, ltxv, hunyuan video 1.5, svd, kandinsky5), t2a audio (ace-step, stable-audio, chatterbox). Every file typechecks against the committed Comfy Cloud catalog SDK and builds a problems-free graph offline; each header names its source template and run command.
- `examples/README.md` + a shared `cloudHost.ts` helper: one host setup, one pattern. Keyless machines can still open everything in the TUI; standalone runs ask for `COMFY_CLOUD_API_KEY` with a clear message.
- Video/audio examples print where the result landed host-side (their outputs are not downloadable images yet).

### `v.image` + the TUI image picker

- New var kind `v.image(path, { folder?, extensions? })`: a plain path string (hand-editable in drafts), `~` expansion, typed loud error when a build needs an image and none is set.
- The TUI opens a full image picker on image vars: browse the disk, filter as you type, favorite folders, recent picks, live preview of the highlighted image in the preview panel. Favorites/recents/last folder persist to a human-editable `.comfy-ts/image-picker.json`.
- `examples/images/`: six bundled sample images (picsum.photos, Unsplash sourced, free to use) with exact sizes in the filename (`bear_1024x1024.jpg`…); `exampleImagePath('dog_512x512.jpg')` resolves them from the installed package, so every i2i example runs out of the box.

### Ecosystem registry, doubled

- The ComfyUI-Manager mirror moved to the canonical Comfy-Org sources and regenerated: 5882 plugins (was 2569), 41204 known custom node names (was 19278), 540 models. Every registry row is validated individually; a parse report (accepted / skipped with causes) prints at every regeneration.
- New npm keywords + description; the README gained hosts, codegen, and examples sections reflecting all of the above.

## 1.0.0

The 1.0: every Comfy is supported (local, LAN, Comfy Cloud, any provider), the official template corpus imports at 99.5%, and the TUI works out of the box with zero arguments.

### Cloud and remote hosts

- New host config spelling: `comfy.host({ id, url })` takes a full base url as pasted from a provider (`https://cloud.comfy.org`, `https://xxx.modal.run`, base paths supported). The legacy `{ host, port, https? }` spelling is unchanged; use exactly one of the two.
- `apiKey` rides `X-API-Key` on every request AND the websocket upgrade; `headers` merges extra auth pairs (Modal style). Auth failures are typed: invalid key (401), insufficient credits (402), subscription inactive (429).
- Routes prefer the `/api/*` spelling with automatic fallback for older local servers; output downloads follow Comfy Cloud's signed-url redirect without leaking the key cross-origin.
- Binary websocket preview frames of type 3 and 4 (image + metadata, the Comfy Cloud spelling) now feed latent previews; unknown frame types log once instead of throwing.
- `comfy-ts gen` gained `--api-key` (or `COMFY_CLOUD_API_KEY`) and `--out`. The full Comfy Cloud catalog ships in the repo as a browsable generated SDK (`examples/comfy-cloud/sdk.d.ts`, 3574 nodes) with a runnable [example](examples/rvion/05-comfy-cloud.cflow.ts).

### workflow.json import, rebuilt

- One entry point: `parseWorkflowJson(unknown)` validates with tolerant schemas that model what ComfyUI actually serializes today (v0.4 tuple links AND v1 object links, hybrid files), then normalizes into one strict canonical form. Genuinely invalid input throws a typed `WorkflowNormalizeError`; conversion failures throw `WorkflowConvertError` with a code naming the feature.
- Subgraphs: `definitions.subgraphs` instances are expanded (nested subgraphs, widget promotion in both serializer eras, boundary io by name).
- Execution semantics fixed: Note/MarkdownNote/Reroute/PrimitiveNode are skipped as virtual, bypass (mode 4) rewires inputs through to outputs the way the frontend does (previously executed as a normal node), muted parents resolve unconnected, object-form `widgets_values` resolve by name.
- 2026 widget spellings understood: widget-ness is decided from the input CONFIG (COMBO options, dynamic combos, autogrow containers, socketless widgets), and positional value arrays shorter than the current schema fill from schema defaults.
- Measured on the full official template corpus (762 workflow files from Comfy-Org): 100% schema-pass, 99.5% convert structurally.
- `host.importWorkflowJson` now takes `unknown` and validates.

### TUI

- `bunx comfy-ts tui` with no argument never opens empty: it scans your project's `*.cflow.ts` (node_modules excluded) AND the examples bundled with the package, grouped apart in the tree. An explicit dir or file argument scans just that.
- A module that fails to load shows as a red ✗ row (retry with ⏎) instead of crashing the TUI; a missing schema cache degrades to base types with a loud message instead of throwing at import.

### Packaging

- The npm tarball now ships `examples/` and `guide-for-agents.md`. Add `@./node_modules/comfy-ts/guide-for-agents.md` to your `CLAUDE.md` and your coding agent knows the whole library.

### Breaking

- `convertLiteGraphToPrompt` consumes the new canonical form; import errors are typed (`WorkflowNormalizeError` / `WorkflowConvertError`) instead of ad-hoc throws, and the former `UnknownCustomNode` error class folded into the `unknown-node` error code.
- `host.loadSchemaFromCache()` with no cache on disk no longer throws: it logs and continues on permissive base types (call `connect()` or run `gen` to sharpen).

## 0.4.0

Everything user-facing that landed since 0.3.0. No breaking changes.

### Host awareness in the TUI

- The `(h)ost` header box carries a LIVE reachability dot: green when the host answers, red when it doesn't, gray while unknown. The truth comes from an HTTP probe every 5s, so a dead host turns red even when a half-open websocket still claims to be connected. While down, the box shows the probe loop working: a spinner during the attempt, then a `↻ Ns` countdown to the next one.
- New `comfy host logs` panel below the run area: the ComfyUI server console streams into the TUI (backfill + live follow, ANSI stripped, progress-bar redraws collapsed to their latest state, error lines red). If the server sends no latent previews mid-run, the preview panel says so and names the fix (`--preview-method auto`).

### Preview settings menu

- `p` no longer blind-cycles: it opens a settings menu inside the preview panel. Three independent, persisted settings: `panel` on/off, `renderer` native (real images) / pixel (half-blocks), and `while running` latent / latent small / last output. `latent small` keeps the last output as the big image with the live latent in the top-right corner; `last output` ignores latent frames entirely. ←→ change values, ⏎/p/esc close.
- Native rendering is now flicker-free (repaints are synchronized with the frame that damaged them, DEC 2026) and the terminal is restored clean on quit (no leftover image, no stray colors).

### Library

- `ComfyHost.onSession(sid)` fires on every websocket session assignment (first connect AND reconnects) — the hook for per-session server state.
- `ComfyHost.onLogs` + `subscribeLogs({ enabled, clientId })` + `fetchRawLogs()` expose ComfyUI's `/internal/logs` console stream; the `logs` websocket message type is part of the typed `WsMsg` union.

## 0.3.0

Everything user-facing that landed since 0.2.0. Breaking changes are marked 💥.

### The re-run contract: `defineWorkflow` + vars

- `host.defineWorkflow({ id, vars, build })` declares the knobs once; `build` re-executes against the current values on every `run()`, producing a fresh graph each time. Var kinds: `v.text` `v.int` `v.float` `v.seed` `v.toggle` `v.choice` `v.size` `v.loras` `v.prompt`.
- `vars` may be a LAMBDA receiving `v`: `vars: (v) => ({ loras: v.loras(/krea/i), … })` so cross-referencing vars share one scope, with the host's generated types injected (no import, no user-side cast).
- `v.loras` accepts a RegExp directly (resolved against the host's real lora list at define time) or any dynamic list such as `host.schema.getLoras(/xl/i)`. `activeLoras(vars.loras)` normalizes to `{ lora_name, strength_model, strength_clip }[]` for a standard `LoraLoader` chain.
- `v.prompt` yields a structured `{ positive, negative }` at build time: `//` lines are comments, `- ` lines are negative prompt lines, and with `{ loraKeywordsFrom: lorasVar }` the active loras' trigger words prefix the positive prompt.
- `v.seed` is a MODE plus a number (`+ N` increment, `- N` decrement, `= N` fixed, `? N` reroll), advanced after every run, so a queued batch gets distinct seeds.

### Execution

- `workflow.run({ log, onProgress })` reports live progress; `run({ log: true })` renders a single updating console line. `execution.done` resolves on success AND failure (inspect `status`), and `execution.images` are `MediaImage`s on disk.
- `start()` freezes an `ExecutionSnapshot` (api json + workflow json) at send time, so the live workflow stays editable while a run is in flight.
- Failed image retrievals land in `execution.imageErrors` instead of hanging `done`.

### The TUI (`bunx comfy-ts tui`)

- Keyboard-first three-panel terminal UI over every `*.cflow.ts` in a folder: workflow tree with drafts nested under each workflow, vars panel, preview.
- Drafts: named var-value snapshots per workflow, always-in-a-draft, debounced autosave, full CRUD; the last active draft per workflow is remembered.
- Preview panel: live latent previews while a run is in flight, then the final output. `p` cycles native → ansi → off; on iTerm2 / WezTerm / VS Code terminals "native" paints the REAL image, elsewhere truecolor half-blocks.
- `r` during a run queues another prompt on the server; progress, previews and outputs follow every queued run, not just the first.
- Multiline prompt editor with readline word ops, line-wise motion, `// ` comment toggling, `- ` negative lines, and the injected lora keywords shown as non-editable chrome.
- Host panel: node/lora/embedding counts, live server queue length, re-codegen the SDK, restart ComfyUI, clear the pending queue, interrupt the current run.

### Imports, exports, ecosystem

- `toApiJson()` / `toWorkflowJson()` (autolayouted litegraph JSON, drag it into the ComfyUI editor) and the reverse `host.importApiJson()` / `host.importWorkflowJson()`.
- ComfyUI-Manager registry mirror: install custom nodes and models, plus generated `Known*` unions over the whole ecosystem.
- ComfyUI-Lora-Manager support: lora preview images in the TUI when the extension is present, quietly skipped when it is not.

### 💥 Breaking

- The great renaming, pre-1.0: `ComfyPrompt` → `ComfyExecution`, `sendPrompt`/`sendPromptAndWaitUntilDone` → `start()`/`run()`, `prompt.finished` → `execution.done`, `json_forPrompt()`/`json_workflow()` → `toApiJson()`/`toWorkflowJson()`, `CONNECT()`/`DISCONNECT()` → `connect()`/`disconnect()`, `createEmptyWorkflow()` → `workflow()`, `MediaImageL` → `MediaImage`, `nameInCushy` → `nodeKey`, `src/livegraph/` → `src/graph/`.
- `ComfyUIObjectInfoParsed` and `ComfySchema` merged into one `ComfySchema`.

### Under the hood

- Dual ESM/CJS build via tsdown (TypeScript 7 / tsgo emits the dts), oxlint + oxfmt, bun test.
- The library typechecks with NO generated sdk on disk, which is what a fresh clone and CI see.

## 0.2.0

### Minor Changes

- setup repo
