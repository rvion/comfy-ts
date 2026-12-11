// ming i2i on Comfy Cloud — Ming Image 0.2 design int8, a picture redrawn from a layered JSON design prompt (12 LCM steps, no cfg)
// source template: image_ming_image_01_design_image_edit.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/ming-i2i.cflow.ts [path/to/image.png] ["prompt"] [seed]
import { asAbsolutePath, exampleImagePath, MediaImage, v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'

const host = await cloudHost()

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/**
 * the design prompt the template writes with its box editor and string nodes: canvas settings, then layers,
 * here one base layer over the whole canvas (the template's own first layer), in its exact key order and spacing
 */
function designPrompt(p: { description: string; lighting: string; style: string; width: number; height: number }): string {
   const g = gcd(p.width, p.height)
   const q = (s: string) => JSON.stringify(s)
   const aspect = `${p.width / g}:${p.height / g}, ${p.width} × ${p.height} px`
   const base = `  {"description": ${q(p.description)}, "coordinates": "cx: 0.500, cy: 0.500, w: 1.000, h: 1.000", "hierarchy_and_relation": "Base layer: fills the whole canvas, behind every other layer.", "color_specs": []}`
   return `{"canvas_settings": {"aspect_ratio": ${q(aspect)}, "ambient_lighting": ${q(p.lighting)}, "image_style": ${q(p.style)}}, "layers": [\n${base}\n]}`
}

// bundled default input (examples/images/, ships in the tarball) — the TUI picker or argv[2] swap it
const image = v.image(exampleImagePath('bear_1024x1024.jpg'))

export const mingI2i = host.defineWorkflow({
   id: 'ming-i2i',
   vars: {
      image,
      // ONE prompt var, positive only: what the redrawn picture shows, the base layer's description (`//` lines are comments)
      prompt: v.prompt(
         'A mid-century screen-print poster of the bear from the picture: the same pose and framing, its fur reduced to two or three flat brown tones with hand-cut stencil edges, the background a flat ochre plane with one pale-blue band of sky, warm off-white paper stock with fine print grain and one faint ink misregistration.',
      ),
      // the canvas settings of the design prompt
      style: v.text(
         'graphic_design; mid-century screen-print poster illustration, flat unmodulated colour planes, hand-cut stencil edges, posterised simplification; aesthetics: mid-century modern, vintage print-era poster, artful',
      ),
      lighting: v.text('bright even daylight, flat poster light, no gradients, no lens effects'),
      seed: v.seed(42),
      steps: v.int(12, { min: 1, max: 50 }),
   },
   // async build: the input image is uploaded (hash-named, deduped) per run
   build: async (b, vars, wf) => {
      const img = new MediaImage({ path: asAbsolutePath(image.absPath()) })
      const loaded = await img.loadInWorkflow_viaLoadImageNode(wf)
      // the result keeps the picture's size
      const size = b.GetImageSize({ image: loaded })

      // the flux shift follows the image size
      const model = b.ModelSamplingFlux({
         model: b.ModelAttentionBackend({
            model: b.UNETLoader({ unet_name: 'ming_image_0.2_design_int8_convrot.safetensors', weight_dtype: 'default' }),
            attention: 'comfy kitchen attention',
         }),
         max_shift: 1.15,
         base_shift: 0.5,
         width: size.outputs.width,
         height: size.outputs.height,
      })
      const vae = b.VAELoader({ vae_name: 'ming_image_vae_bf16.safetensors' })
      // the picture is seen by the encoder and appended to the latent sequence as a clean frame
      const conditioning = b.TextEncodeMingImageEdit({
         clip: b.CLIPLoader({
            clip_name: 'ming_image_0.2_ling_mini_2.0_int8_convrot.safetensors',
            type: 'qwen_image',
            device: 'default',
         }),
         vae,
         prompt: designPrompt({
            description: vars.prompt.positive,
            lighting: vars.lighting,
            style: vars.style,
            width: img.width_orCrash,
            height: img.height_orCrash,
         }),
         'images.image_1': loaded,
      })
      const sampled = b.SamplerCustomAdvanced({
         noise: b.RandomNoise({ noise_seed: vars.seed }),
         guider: b.BasicGuider({ model, conditioning }),
         sampler: b.SamplerLCM({ s_noise: 1.02, s_noise_end: 1, noise_clip_std: 0 }),
         sigmas: b.BasicScheduler({ model, scheduler: 'simple', steps: vars.steps, denoise: 1 }),
         latent_image: b.EmptyLatentImage({ width: size.outputs.width, height: size.outputs.height, batch_size: 1 }),
      })
      b.SaveImageWebsocket({ images: b.VAEDecode({ samples: sampled.outputs.output, vae }) })
   },
})

export default mingI2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) mingI2i.vars.image.set(process.argv[2])
   if (process.argv[3]) mingI2i.vars.prompt.set(process.argv[3])
   if (process.argv[4]) mingI2i.vars.seed.set(Number(process.argv[4]))
   const execution = await mingI2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/ming-i2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
