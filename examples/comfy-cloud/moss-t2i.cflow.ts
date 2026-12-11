// moss t2i on Comfy Cloud — MOSS-Image SFT int8 (25 steps, cfg 2.5, er_sde, flux2 small vae), with its own prompt enhancer
// source template: image_moss_image_t2i.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/moss-t2i.cflow.ts ["prompt"] [seed]
import { v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'
import { MOSS_T2I_SYSTEM } from './enhancerPrompts.ts'

const host = await cloudHost()

export const mossT2i = host.defineWorkflow({
   id: 'moss-t2i',
   vars: {
      // ONE prompt var: `- ` lines are the NEGATIVE prompt, `//` lines are comments
      prompt: v.prompt(
         'Cinematic night street photograph: a model in an exaggerated balloon-sleeve white wool coat walking toward camera under a huge illuminated theatre marquee, the marquee bulbs spelling "MOSS" in tall capital letters, wet asphalt with long reflections, warm tungsten glow against cold blue night, 35mm film grain, low angle\n- worst quality, bad anatomy, watermark, jpeg artifact',
      ),
      seed: v.seed(42),
      // on: the text encoder itself, a qwen3.5 9b, first rewrites the prompt into a detailed one
      enhance: v.toggle(true, 'enhance prompt'),
      steps: v.int(25, { min: 1, max: 80 }),
      cfg: v.float(2.5, { min: 1, max: 10 }),
      size: v.size({ width: 1024, height: 1024 }),
   },
   build: (b, vars) => {
      const clip = b.CLIPLoader({ clip_name: 'qwen3.5_9b_w4a8_gptq.safetensors', type: 'moss_image', device: 'default' })
      const text = vars.enhance
         ? b.TextGenerateV2({
              clip,
              system_prompt: MOSS_T2I_SYSTEM,
              prompt: vars.prompt.positive,
              max_length: 4096,
              sampling_mode: 'on',
              'sampling_mode.temperature': 0.7,
              'sampling_mode.top_k': 64,
              'sampling_mode.top_p': 0.95,
              'sampling_mode.min_p': 0.05,
              'sampling_mode.repetition_penalty': 1,
              'sampling_mode.presence_penalty': 0,
              'sampling_mode.seed': 0,
              thinking: false,
              use_default_template: true,
              mtp: 'auto',
           }).outputs.generated_text
         : vars.prompt.positive
      const samples = b.KSampler({
         model: b.UNETLoader({ unet_name: 'moss_image_sft_int8_convrot.safetensors', weight_dtype: 'default' }),
         positive: b.CLIPTextEncode({ clip, text }),
         negative: b.CLIPTextEncode({ clip, text: vars.prompt.negative }),
         latent_image: b.EmptyFlux2LatentImage({ width: vars.size.width, height: vars.size.height, batch_size: 1 }),
         seed: vars.seed,
         steps: vars.steps,
         cfg: vars.cfg,
         sampler_name: 'er_sde',
         scheduler: 'simple',
         denoise: 1,
      })
      b.SaveImageWebsocket({
         images: b.VAEDecode({ samples, vae: b.VAELoader({ vae_name: 'flux2-vae_small.safetensors' }) }),
      })
   },
})

export default mossT2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) mossT2i.vars.prompt.set(process.argv[2])
   if (process.argv[3]) mossT2i.vars.seed.set(Number(process.argv[3]))
   const execution = await mossT2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/moss-t2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
