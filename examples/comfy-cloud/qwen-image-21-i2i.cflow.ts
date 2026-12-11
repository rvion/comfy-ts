// qwen-image-21 i2i on Comfy Cloud — Qwen Image 2.1 int8 edit (25 steps, cfg 1) or its turbo (8 hand-set sigmas), one reference picture
// source template: image_qwen_image_2_1_image_edit.json (official workflow-templates), the turbo choice follows image_qwen_image_2_1_turbo_image_edit.json
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/qwen-image-21-i2i.cflow.ts [path/to/image.png] ["edit prompt"] [seed]
import { asAbsolutePath, exampleImagePath, MediaImage, v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'

const host = await cloudHost()

// each checkpoint with its own template's sampling: 2.1 runs 25 scheduled steps, turbo 8 hand-set sigmas
const MODELS = {
   '2.1': { unet: 'qwen_image_2.1_int8_convrot.safetensors', turbo: false },
   turbo: { unet: 'qwen_image_2.1_turbo_int8_convrot.safetensors', turbo: true },
} as const
const TURBO_SIGMAS = '1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0'

// bundled default input (examples/images/, ships in the tarball) — the TUI picker or argv[2] swap it
const image = v.image(exampleImagePath('bear_1024x1024.jpg'))

export const qwenImage21I2i = host.defineWorkflow({
   id: 'qwen-image-21-i2i',
   vars: {
      image,
      // ONE prompt var: the edit instruction, the picture is <image1>; `- ` lines are the NEGATIVE prompt
      prompt: v.prompt(
         'Keep the bear and its pose in <image1> unchanged, wrap a hand-knitted red wool scarf around its neck, realistic wool texture, natural folds, keep the original background and lighting, sharp details',
         { presets: { 'remove background': 'Remove the background, and output a PNG image' } },
      ),
      seed: v.seed(42),
      model: v.choice(['2.1', 'turbo'], '2.1', 'model'),
   },
   // async build: the input image is uploaded (hash-named, deduped) per run
   build: async (b, vars, wf) => {
      const m = MODELS[vars.model]
      const img = new MediaImage({ path: asAbsolutePath(image.absPath()) })
      const loaded = await img.loadInWorkflow_viaLoadImageNode(wf)

      // kv cache of the reference prefix, reused across steps instead of recomputed
      const model = b.QwenImage21Cache({
         model: b.UNETLoader({ unet_name: m.unet, weight_dtype: 'default' }),
         device: 'auto',
         dtype: 'default',
      })
      // the reference is seen by the encoder AND spliced in as a vae latent; resolution 0 keeps its own size (on the 32 px grid)
      const vae = b.VAELoader({ vae_name: 'qwen_image_2.1_vae_bf16.safetensors' })
      const cond = b.TextEncodeQwenImage21({
         clip: b.CLIPLoader({ clip_name: 'qwen3vl_8b_int8_convrot.safetensors', type: 'qwen_image', device: 'default' }),
         prompt: vars.prompt.positive,
         negative_prompt: vars.prompt.negative,
         resolution: 0,
         'images.image_1': loaded,
         vae,
      })
      const samples = m.turbo
         ? b.SamplerCustomAdvanced({
              noise: b.RandomNoise({ noise_seed: vars.seed }),
              guider: b.CFGGuider({ model, positive: cond.outputs.positive, negative: cond.outputs.negative, cfg: 1 }),
              sampler: b.KSamplerSelect({ sampler_name: 'euler' }),
              sigmas: b.ManualSigmas({ sigmas: TURBO_SIGMAS }),
              latent_image: cond.outputs.latent,
           }).outputs.output
         : b.KSampler({
              model,
              positive: cond.outputs.positive,
              negative: cond.outputs.negative,
              latent_image: cond.outputs.latent,
              seed: vars.seed,
              steps: 25,
              cfg: 1,
              sampler_name: 'euler',
              scheduler: 'simple',
              denoise: 1,
           }).outputs.LATENT
      b.SaveImageWebsocket({ images: b.VAEDecode({ samples, vae }) })
   },
})

export default qwenImage21I2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) qwenImage21I2i.vars.image.set(process.argv[2])
   if (process.argv[3]) qwenImage21I2i.vars.prompt.set(process.argv[3])
   if (process.argv[4]) qwenImage21I2i.vars.seed.set(Number(process.argv[4]))
   const execution = await qwenImage21I2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/qwen-image-21-i2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
