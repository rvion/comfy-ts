// minimax-h3-image i2i on Comfy Cloud — MiniMax H3 Image int8, an instruction edit of one picture (6 steps, cfg 1), with its own thinking prompt enhancer
// source template: image_minimax_h3_image_edit.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/minimax-h3-image-i2i.cflow.ts [path/to/image.png] ["edit prompt"] [seed]
import { asAbsolutePath, exampleImagePath, MediaImage, v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'
import { MINIMAX_H3_IMAGE_ANSWER_RULE, MINIMAX_H3_IMAGE_EDIT_TURN } from './enhancerPrompts.ts'

const host = await cloudHost()

// bundled default input (examples/images/, ships in the tarball) — the TUI picker or argv[2] swap it
const image = v.image(exampleImagePath('bear_1024x1024.jpg'))

export const minimaxH3ImageI2i = host.defineWorkflow({
   id: 'minimax-h3-image-i2i',
   vars: {
      image,
      // ONE prompt var, positive only: the edit instruction, the picture is <Picture 1> (`//` lines are comments)
      prompt: v.prompt('Put a hand-knitted red wool scarf around the neck of the bear in <Picture 1>, keep its pose, the background and the light unchanged.'),
      seed: v.seed(42),
      // on: a qwen3.5 9b looks at the picture, thinks, then expands the instruction into a detailed caption
      enhance: v.toggle(true, 'enhance prompt'),
      steps: v.int(6, { min: 1, max: 50 }),
   },
   // async build: the input image is uploaded (hash-named, deduped) per run
   build: async (b, vars, wf) => {
      const img = new MediaImage({ path: asAbsolutePath(image.absPath()) })
      const loaded = await img.loadInWorkflow_viaLoadImageNode(wf)
      // the reference at 16 MP on the 32 px grid; the result takes its size
      const ref = b.ImageScaleToTotalPixels({ image: loaded, upscale_method: 'area', megapixels: 16, resolution_steps: 32 })
      const refSize = b.GetImageSize({ image: ref })

      const text = vars.enhance
         ? b.JsonExtractString({
              key: 'expanded_caption',
              json_string: b.TextGenerateV2({
                 clip: b.CLIPLoader({ clip_name: 'qwen3.5_9b_w4a8_gptq.safetensors', type: 'minimax', device: 'default' }),
                 system_prompt: MINIMAX_H3_IMAGE_ANSWER_RULE,
                 prompt: MINIMAX_H3_IMAGE_EDIT_TURN.replaceAll('{input text}', vars.prompt.positive),
                 'images.image1': ref,
                 max_length: 8196,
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
      // with the vae the picture is also anchored as a reference latent
      const cond = b.MiniMaxH3ImageConditioning({
         clip: b.CLIPLoader({
            clip_name: 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
            type: 'minimax',
            device: 'default',
         }),
         vae,
         prompt: text,
         width: refSize.outputs.width,
         height: refSize.outputs.height,
         'images.image_1': ref,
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

export default minimaxH3ImageI2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) minimaxH3ImageI2i.vars.image.set(process.argv[2])
   if (process.argv[3]) minimaxH3ImageI2i.vars.prompt.set(process.argv[3])
   if (process.argv[4]) minimaxH3ImageI2i.vars.seed.set(Number(process.argv[4]))
   const execution = await minimaxH3ImageI2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/minimax-h3-image-i2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
