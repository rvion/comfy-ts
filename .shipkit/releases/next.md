### Workflow import

- **RecordAudio workflows import**: A workflow with a Record Audio node (the official `breeze_tts2_tts` template) failed to import with `missing-required-input` on its `audio` input. The importer now reads that input as the recorder widget the ComfyUI editor saves, and the export writes it back in the same shape.
- **Inputs and outputs with a `null` shape import**: Workflows that save `"shape": null` on a node's input or output (the new Pruna API templates) failed the schema check. They import now.

### Examples

- **13 new Comfy Cloud workflows**: the cloud examples gain Fibo 2 edit, JoyAI edit, MiniMax H3 Image (text to image, edit), MiniMax H3 video with sound (text to video, image to video), Pika H3 Flex (text to video with sound), MOSS-Image (text to image, edit), Qwen Image 2.1 (text to image, edit, each with its turbo as a `model` choice) and Ming Image (text to image, edit). Comfy Cloud now carries every model file these templates load.

### Registry

- **The ComfyUI-Manager registry is current**: The typed unions of plugin titles, repository urls, custom node names and models follow the Manager's lists of 2026-12-11: 6090 plugins, 46535 node names, 559 models.
