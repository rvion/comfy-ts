// qwen-image-21 t2i on Comfy Cloud — Qwen Image 2.1 int8 (25 steps, cfg 1) or its turbo (8 hand-set sigmas), qwen3-vl 8b encoder
// source template: image_qwen_image_2_1_t2i.json (official workflow-templates), the turbo choice follows image_qwen_image_2_1_turbo_t2i.json
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/qwen-image-21-t2i.cflow.ts ["prompt"] [seed]
import { v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'

const host = await cloudHost()

// each checkpoint with its own template's sampling: 2.1 runs 25 scheduled steps, turbo 8 hand-set sigmas
const MODELS = {
   '2.1': { unet: 'qwen_image_2.1_int8_convrot.safetensors', turbo: false },
   turbo: { unet: 'qwen_image_2.1_turbo_int8_convrot.safetensors', turbo: true },
} as const
const TURBO_SIGMAS = '1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0'

export const qwenImage21T2i = host.defineWorkflow({
   id: 'qwen-image-21-t2i',
   vars: {
      // ONE prompt var: `- ` lines are the NEGATIVE prompt (cfg 1: it only bites through the encoder), `//` lines are comments
      prompt: v.prompt(
         'Greyscale fashion editorial portrait of an avant-garde woman tilted upwards in profile, striking high-contrast chiaroscuro lighting, oversized thick-rimmed circular black sunglasses, a high-necked structural dress in a disrupted optical camouflage pattern of oversized polka dots and pixelated stippling. The background is a vivid mixed-media graphic collage: flat lime green planes, black and white overlapping circles, bold zebra-striped semi-circles, micro-halftone dot matrices. Sharp silhouettes, paper cut-out edges, clean graphic novel textures. No text, no letters, no logos, no watermark.',
      ),
      seed: v.seed(42),
      model: v.choice(['2.1', 'turbo'], '2.1', 'model'),
      size: v.size({ width: 1024, height: 1024 }),
   },
   build: (b, vars) => {
      const m = MODELS[vars.model]
      // kv cache of the prompt prefix, reused across steps instead of recomputed
      const model = b.QwenImage21Cache({
         model: b.UNETLoader({ unet_name: m.unet, weight_dtype: 'default' }),
         device: 'auto',
         dtype: 'default',
      })
      const cond = b.TextEncodeQwenImage21({
         clip: b.CLIPLoader({ clip_name: 'qwen3vl_8b_int8_convrot.safetensors', type: 'qwen_image', device: 'default' }),
         prompt: vars.prompt.positive,
         negative_prompt: vars.prompt.negative,
         resolution: 1024,
      })
      const latent = b.EmptyLatentImage({ width: vars.size.width, height: vars.size.height, batch_size: 1 })
      const samples = m.turbo
         ? b.SamplerCustomAdvanced({
              noise: b.RandomNoise({ noise_seed: vars.seed }),
              guider: b.CFGGuider({ model, positive: cond.outputs.positive, negative: cond.outputs.negative, cfg: 1 }),
              sampler: b.KSamplerSelect({ sampler_name: 'euler' }),
              sigmas: b.ManualSigmas({ sigmas: TURBO_SIGMAS }),
              latent_image: latent,
           }).outputs.output
         : b.KSampler({
              model,
              positive: cond.outputs.positive,
              negative: cond.outputs.negative,
              latent_image: latent,
              seed: vars.seed,
              steps: 25,
              cfg: 1,
              sampler_name: 'euler',
              scheduler: 'simple',
              denoise: 1,
           }).outputs.LATENT
      b.SaveImageWebsocket({
         images: b.VAEDecode({ samples, vae: b.VAELoader({ vae_name: 'qwen_image_2.1_vae_bf16.safetensors' }) }),
      })
   },
})

export default qwenImage21T2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) qwenImage21T2i.vars.prompt.set(process.argv[2])
   if (process.argv[3]) qwenImage21T2i.vars.seed.set(Number(process.argv[3]))
   const execution = await qwenImage21T2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/qwen-image-21-t2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
