// ming t2i on Comfy Cloud — Ming Image 0.2 design int8, posters and layouts with legible text (12 steps, no cfg), with its own prompt enhancer
// source template: image_ming_image_01_design_t2i.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/ming-t2i.cflow.ts ["prompt"] [seed]
import { v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'
import { MING_T2I_SYSTEM } from './enhancerPrompts.ts'

const host = await cloudHost()

export const mingT2i = host.defineWorkflow({
   id: 'ming-t2i',
   vars: {
      // ONE prompt var, positive only: the guider takes no negative (`//` lines are comments)
      prompt: v.prompt(
         'A retro 1950s mid-century e-commerce homepage design, full-page web layout, square canvas, vintage printed-paper aesthetic: aged cream background with fine halftone grain, thin dark-green hairline rules between the sections, a muted palette of pine green, teal, coral and off-white. A teal announcement bar reading "FREE SHIPPING ON ORDERS OVER $75", a centered serif logo "HARBOR & PINE", a hero illustration of a couple in a convertible on a coastal road with the headline "SUMMER STARTS HERE", and a row of four product cards with prices.',
      ),
      seed: v.seed(42),
      // on: a qwen3.8 27b first expands the request into a precise design brief
      enhance: v.toggle(true, 'enhance prompt'),
      steps: v.int(12, { min: 1, max: 50 }),
      size: v.size({ width: 1024, height: 1024 }),
   },
   build: (b, vars) => {
      const text = vars.enhance
         ? b.TextGenerateV2({
              clip: b.CLIPLoader({ clip_name: 'qwen3.8_27b_w4a8.safetensors', type: 'stable_diffusion', device: 'default' }),
              system_prompt: MING_T2I_SYSTEM,
              prompt: vars.prompt.positive,
              max_length: 4096,
              sampling_mode: 'on',
              'sampling_mode.temperature': 0.7,
              'sampling_mode.top_k': 64,
              'sampling_mode.top_p': 0.95,
              'sampling_mode.min_p': 0.05,
              'sampling_mode.repetition_penalty': 1.05,
              'sampling_mode.presence_penalty': 0,
              'sampling_mode.seed': 0,
              thinking: false,
              use_default_template: true,
              mtp: 'auto',
           }).outputs.generated_text
         : vars.prompt.positive

      // the flux shift follows the image size
      const model = b.ModelSamplingFlux({
         model: b.ModelAttentionBackend({
            model: b.UNETLoader({ unet_name: 'ming_image_0.2_design_int8_convrot.safetensors', weight_dtype: 'default' }),
            attention: 'comfy kitchen attention',
         }),
         max_shift: 1.15,
         base_shift: 0.5,
         width: vars.size.width,
         height: vars.size.height,
      })
      const clip = b.CLIPLoader({
         clip_name: 'ming_image_0.2_ling_mini_2.0_int8_convrot.safetensors',
         type: 'qwen_image',
         device: 'default',
      })
      const sampled = b.SamplerCustomAdvanced({
         noise: b.RandomNoise({ noise_seed: vars.seed }),
         guider: b.BasicGuider({ model, conditioning: b.CLIPTextEncode({ clip, text }) }),
         sampler: b.KSamplerSelect({ sampler_name: 'euler' }),
         sigmas: b.BasicScheduler({ model, scheduler: 'simple', steps: vars.steps, denoise: 1 }),
         latent_image: b.EmptyLatentImage({ width: vars.size.width, height: vars.size.height, batch_size: 1 }),
      })
      b.SaveImageWebsocket({
         images: b.VAEDecode({
            samples: sampled.outputs.output,
            vae: b.VAELoader({ vae_name: 'ming_image_vae_bf16.safetensors' }),
         }),
      })
   },
})

export default mingT2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) mingT2i.vars.prompt.set(process.argv[2])
   if (process.argv[3]) mingT2i.vars.seed.set(Number(process.argv[3]))
   const execution = await mingT2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/ming-t2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
