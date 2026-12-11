// minimax-h3-image t2i on Comfy Cloud — MiniMax H3 Image int8, the still-image checkpoint (6 steps, cfg 1), with its own thinking prompt enhancer
// source template: image_minimax_h3_image_t2i.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/minimax-h3-image-t2i.cflow.ts ["prompt"] [seed]
import { v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'
import { MINIMAX_H3_IMAGE_ANSWER_RULE, MINIMAX_H3_IMAGE_T2I_TURN } from './enhancerPrompts.ts'

const host = await cloudHost()

export const minimaxH3ImageT2i = host.defineWorkflow({
   id: 'minimax-h3-image-t2i',
   vars: {
      // ONE prompt var, positive only: the negative is the zeroed positive (`//` lines are comments)
      prompt: v.prompt(
         'A cheerful toy-packaging poster: a handmade plush fox in burnt-sienna mohair floating above a summer meadow, holding a small bunch of felt daisies, a tiny cornflower-blue plush bird perched on its tail, felt cloud puffs on strings, bright afternoon sun, the words "HELLO SUMMER" in felted cream letters across the top.',
      ),
      seed: v.seed(42),
      // on: a qwen3.5 9b thinks first, then expands the prompt into a detailed caption
      enhance: v.toggle(true, 'enhance prompt'),
      steps: v.int(6, { min: 1, max: 50 }),
      // the template's 16 MP square; any size on the 32 px grid
      size: v.size({ width: 4096, height: 4096 }),
   },
   build: (b, vars) => {
      const text = vars.enhance
         ? b.JsonExtractString({
              key: 'expanded_caption',
              json_string: b.TextGenerateV2({
                 clip: b.CLIPLoader({ clip_name: 'qwen3.5_9b_w4a8_gptq.safetensors', type: 'minimax', device: 'default' }),
                 system_prompt: MINIMAX_H3_IMAGE_ANSWER_RULE,
                 prompt: MINIMAX_H3_IMAGE_T2I_TURN.replaceAll('{input text}', vars.prompt.positive),
                 max_length: 8192,
                 sampling_mode: 'on',
                 'sampling_mode.temperature': 1,
                 'sampling_mode.top_k': 20,
                 'sampling_mode.top_p': 0.95,
                 'sampling_mode.min_p': 0,
                 'sampling_mode.repetition_penalty': 1,
                 'sampling_mode.presence_penalty': 0,
                 'sampling_mode.seed': 0,
                 thinking: true,
                 use_default_template: true,
                 mtp: 'auto',
              }).outputs.generated_text,
           })
         : vars.prompt.positive

      const vae = b.VAELoader({ vae_name: 'minimax_h3_image_vae_fp16.safetensors' })
      // the conditioning node also makes the empty latent at the asked size
      const cond = b.MiniMaxH3ImageConditioning({
         clip: b.CLIPLoader({
            clip_name: 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
            type: 'minimax',
            device: 'default',
         }),
         vae,
         prompt: text,
         width: vars.size.width,
         height: vars.size.height,
      })
      const samples = b.KSampler({
         model: b.UNETLoader({ unet_name: 'minimax_h3_image_pruned_int8_convrot.safetensors', weight_dtype: 'default' }),
         positive: cond.outputs.positive,
         negative: b.ConditioningZeroOut({ conditioning: cond.outputs.positive }),
         latent_image: cond.outputs.LATENT,
         seed: vars.seed,
         steps: vars.steps,
         cfg: 1,
         sampler_name: 'euler',
         scheduler: 'simple',
         denoise: 1,
      })
      b.SaveImageWebsocket({ images: b.VAEDecode({ samples, vae }) })
   },
})

export default minimaxH3ImageT2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) minimaxH3ImageT2i.vars.prompt.set(process.argv[2])
   if (process.argv[3]) minimaxH3ImageT2i.vars.seed.set(Number(process.argv[3]))
   const execution = await minimaxH3ImageT2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/minimax-h3-image-t2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
