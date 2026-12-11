// moss i2i on Comfy Cloud — MOSS-Image SFT int8 with its edit lora, an instruction edit of one picture (30 steps, cfg 4, skip layer guidance)
// source template: image_moss_image_edit.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/moss-i2i.cflow.ts [path/to/image.png] ["edit prompt"] [seed]
import { asAbsolutePath, exampleImagePath, MediaImage, v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'

const host = await cloudHost()

// bundled default input (examples/images/, ships in the tarball) — the TUI picker or argv[2] swap it
const image = v.image(exampleImagePath('bear_1024x1024.jpg'))

export const mossI2i = host.defineWorkflow({
   id: 'moss-i2i',
   vars: {
      image,
      // ONE prompt var: the edit instruction; `- ` lines are the NEGATIVE prompt
      prompt: v.prompt(
         'Put a hand-knitted red wool scarf around the bear\'s neck. Keep the bear, its pose, the background and the light unchanged.\n- worst quality, bad anatomy, watermark, jpeg artifact',
      ),
      seed: v.seed(42),
      steps: v.int(30, { min: 1, max: 80 }),
      cfg: v.float(4, { min: 1, max: 10 }),
   },
   // async build: the input image is uploaded (hash-named, deduped) per run
   build: async (b, vars, wf) => {
      const img = new MediaImage({ path: asAbsolutePath(image.absPath()) })
      const loaded = await img.loadInWorkflow_viaLoadImageNode(wf)

      // the reference at about 1 MP on a 16 px grid; the result takes its size
      const ref = b.ImageScaleToTotalPixels({ image: loaded, upscale_method: 'lanczos', megapixels: 1, resolution_steps: 16 })
      const refSize = b.GetImageSize({ image: ref })

      const model = b.SkipLayerGuidanceDiTSimple({
         model: b.LoraLoaderModelOnly({
            model: b.UNETLoader({ unet_name: 'moss_image_sft_int8_convrot.safetensors', weight_dtype: 'default' }),
            lora_name: 'moss_image_edit_lora_rank_64_bf16.safetensors',
            strength_model: 1,
         }),
         double_layers: '',
         single_layers: '22',
         start_percent: 0,
         end_percent: 1,
      })
      const clip = b.CLIPLoader({ clip_name: 'qwen3.5_9b_w4a8_gptq.safetensors', type: 'moss_image', device: 'default' })
      const vae = b.VAELoader({ vae_name: 'flux2-vae_small.safetensors' })
      // the reference rides on both conditionings, in the layout the edit lora was trained with
      const encode = (prompt: string) =>
         b.TextEncodeMOSSImageEdit({
            clip,
            vae,
            prompt,
            edit_format: 'Moss-Image-Edit',
            image_strength: 1,
            'images.image_0': ref,
         })
      const samples = b.KSampler({
         model,
         positive: encode(vars.prompt.positive),
         negative: encode(vars.prompt.negative),
         latent_image: b.EmptyFlux2LatentImage({
            width: refSize.outputs.width,
            height: refSize.outputs.height,
            batch_size: 1,
         }),
         seed: vars.seed,
         steps: vars.steps,
         cfg: vars.cfg,
         sampler_name: 'euler',
         scheduler: 'normal',
         denoise: 1,
      })
      b.SaveImageWebsocket({ images: b.VAEDecode({ samples, vae }) })
   },
})

export default mossI2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) mossI2i.vars.image.set(process.argv[2])
   if (process.argv[3]) mossI2i.vars.prompt.set(process.argv[3])
   if (process.argv[4]) mossI2i.vars.seed.set(Number(process.argv[4]))
   const execution = await mossI2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/moss-i2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
