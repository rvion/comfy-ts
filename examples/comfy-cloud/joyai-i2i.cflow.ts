// joyai i2i on Comfy Cloud — JoyAI Image Edit int8, an instruction edit of one picture (40 steps, cfg 4, CFGNorm, wan 2.1 vae)
// source template: image_joyai_image_edit.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/joyai-i2i.cflow.ts [path/to/image.png] ["edit prompt"] [seed]
import { asAbsolutePath, exampleImagePath, MediaImage, v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'

const host = await cloudHost()

// bundled default input (examples/images/, ships in the tarball) — the TUI picker or argv[2] swap it
const image = v.image(exampleImagePath('bear_1024x1024.jpg'))

export const joyaiI2i = host.defineWorkflow({
   id: 'joyai-i2i',
   vars: {
      image,
      // ONE prompt var: the edit instruction; `- ` lines are the NEGATIVE prompt
      prompt: v.prompt('Change the background to a glacial scene.'),
      seed: v.seed(42),
      steps: v.int(40, { min: 1, max: 100 }),
      cfg: v.float(4, { min: 1, max: 10 }),
   },
   // async build: the input image is uploaded (hash-named, deduped) per run
   build: async (b, vars, wf) => {
      const img = new MediaImage({ path: asAbsolutePath(image.absPath()) })
      const loaded = await img.loadInWorkflow_viaLoadImageNode(wf)

      // the reference at about 1 MP on a 16 px grid; the result takes its size
      const ref = b.ImageScaleToTotalPixels({
         image: loaded,
         upscale_method: 'nearest-exact',
         megapixels: 1,
         resolution_steps: 16,
      })
      const refSize = b.GetImageSize({ image: ref })

      const clip = b.CLIPLoader({
         clip_name: 'qwen3vl_8b_joyimage_edit_int8_convrot.safetensors',
         type: 'joyimage',
         device: 'default',
      })
      const vae = b.VAELoader({ vae_name: 'wan_2.1_vae.safetensors' })
      // the reference rides on both conditionings
      const encode = (prompt: string) => b.TextEncodeJoyImageEdit({ clip, vae, prompt, 'images.image0': ref })
      const samples = b.KSampler({
         model: b.CFGNorm({
            model: b.UNETLoader({ unet_name: 'joyai_image_edit_int8_convrot.safetensors', weight_dtype: 'default' }),
            strength: 1,
            pre_cfg: true,
         }),
         positive: encode(vars.prompt.positive),
         negative: encode(vars.prompt.negative),
         latent_image: b.EmptySD3LatentImage({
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

export default joyaiI2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) joyaiI2i.vars.image.set(process.argv[2])
   if (process.argv[3]) joyaiI2i.vars.prompt.set(process.argv[3])
   if (process.argv[4]) joyaiI2i.vars.seed.set(Number(process.argv[4]))
   const execution = await joyaiI2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/joyai-i2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
