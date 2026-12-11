---
name: comfy-ts
years: 2025-2026
kind: library
blurb: ComfyUI workflows written in TypeScript, typed against your own install: every node, model and sampler autocompletes, and a wrong graph is a compile error. Run them from code, a terminal UI, a browser panel or an agent.
tags: TypeScript, Bun, ArkType, ComfyUI, Ink
topics: codegen, type-safety, ai-pipeline, dsl, agents
accent: #2bbfb0
link-github: https://github.com/rvion/comfy-ts
link-npm: https://www.npmjs.com/package/comfy-ts
trailer: https://youtu.be/eniEaCp_NS4
---

comfy-ts is a TypeScript library for ComfyUI, the node graph tool for image,
video and audio generation. It reads a running ComfyUI host, writes a typed SDK
for that exact install, and lets developers build, run and keep workflows as
code, on their own GPU, another machine or Comfy Cloud. It runs on Bun and
Node, and grew out of CushyStudio. The cover of this page was made with it.

## Interesting technical things

- **One generated namespace per host.** `comfy-ts gen` reads the host's live
  `/object_info` and writes `Comfy.<Host>.*` declarations, so checkpoint
  names, samplers and LoRAs are literal unions of what that machine really
  has. A registry interface and a conditional type (`SdkForHost<'my-gpu'>`)
  pick the right SDK, so several hosts live in one codebase, and a workflow
  cannot name a model that only exists on another machine.
- **Types that never block.** Before the first codegen everything compiles
  against permissive base namespaces, then sharpens when the generated file
  lands. Every enum in the schema is deduplicated by a SHA-1 of its values, so
  inputs that list the same values share one named union instead of each
  repeating it in the generated file.
- **A builder that narrows for you.** A node with exactly one output of the
  expected type can be passed whole, any input accepts a lambda whose builder
  is narrowed to the nodes that can produce that type, and `auto()` wires the
  most recent matching node into a blank slot.
- **Ephemeral outputs.** Images come back over the websocket
  (`SaveImageWebsocket`) and live in memory unless the caller asks to save.
  `ephemeral: true` rewrites an imported graph's save nodes and scrubs the
  server history, which would otherwise keep the full prompt. Uploads are
  hash-named and deduplicated against the host before any byte moves.
- **JSON both ways, tested against the whole upstream corpus.** A graph in code
  exports as the executable `api.json` or as an auto-laid-out `workflow.json`
  that opens in the ComfyUI editor, and both import back. About 1,000 official
  templates and blueprints are swept against the schemas to find format drift.
- **Made for agents too.** One line in a `CLAUDE.md` loads a guide shipped in
  the package, and `comfy-ts run <module> --<var> <value> --json` gives an
  agent one generation per command. A model zoo of 86 workflows, one per model
  family and mode, each typechecked against a committed Comfy Cloud SDK of
  3,893 node types.

## Status

Published on npm (2.25.1) and in active use. The typed pipeline (connect,
codegen, build, run, outputs) works end to end, with a terminal UI and a web
panel over the same workflows. Running headless from one command, spreading
runs over several GPUs and a local asset cache are still partial.
