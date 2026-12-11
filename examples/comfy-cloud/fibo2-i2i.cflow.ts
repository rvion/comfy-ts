// fibo2 i2i on Comfy Cloud — Fibo 2.0 edit (Bria), an instruction edit of one picture, dev (50 steps, cfg 5) or turbo (4 steps, cfg 1), with its own prompt enhancer
// source template: image_fibo2_edit_dev_pe.json (official workflow-templates), the turbo choice follows image_fibo2_edit_turbo_pe.json
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// run directly:  bun examples/comfy-cloud/fibo2-i2i.cflow.ts [path/to/image.png] ["edit prompt"] [seed]
import { asAbsolutePath, exampleImagePath, MediaImage, v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'
import { FIBO2_EDIT_NEGATIVE, FIBO2_EDIT_SYSTEM } from './enhancerPrompts.ts'

const host = await cloudHost()

// each checkpoint with its own template's sampling; turbo was trained on the empty negative
const MODELS = {
   dev: { unet: 'fibo2_dev_int8_convrot.safetensors', steps: 50, cfg: 5, negative: FIBO2_EDIT_NEGATIVE },
   turbo: { unet: 'fibo2_edit_turbo_int8_convrot.safetensors', steps: 4, cfg: 1, negative: '' },
} as const

// bundled default input (examples/images/, ships in the tarball) — the TUI picker or argv[2] swap it
const image = v.image(exampleImagePath('bear_1024x1024.jpg'))

export const fibo2I2i = host.defineWorkflow({
   id: 'fibo2-i2i',
   vars: {
      image,
      // ONE prompt var: the edit instruction; `- ` lines replace the model's own negative (`//` lines are comments)
      prompt: v.prompt('Change the background to a snow-covered pine forest at blue hour, with soft falling snow and a faint mist between the trees.'),
      seed: v.seed(42),
      model: v.choice(['dev', 'turbo'], 'dev', 'model'),
      // on: a qwen3vl 8b looks at the picture and turns the instruction into Fibo's structured JSON caption
      enhance: v.toggle(true, 'enhance prompt'),
   },
   // async build: the input image is uploaded (hash-named, deduped) per run
   build: async (b, vars, wf) => {
      const m = MODELS[vars.model]
      const img = new MediaImage({ path: asAbsolutePath(image.absPath()) })
      const loaded = await img.loadInWorkflow_viaLoadImageNode(wf)

      const text = vars.enhance
         ? b.TextGenerateV2({
              clip: b.CLIPLoader({ clip_name: 'qwen3vl_8b_int8_convrot.safetensors', type: 'fibo2', device: 'default' }),
              system_prompt: FIBO2_EDIT_SYSTEM,
              prompt: vars.prompt.positive,
              'images.image1': loaded,
              max_length: 3000,
              sampling_mode: 'on',
              'sampling_mode.temperature': 0.3,
              'sampling_mode.top_k': 20,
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

      const vae = b.VAELoader({ vae_name: 'flux2-vae.safetensors' })
      // width and height 0: the size Fibo 2.0 was trained at for the picture's aspect ratio, about 1 MP
      const cond = b.TextEncodeFibo2({
         clip: b.CLIPLoader({ clip_name: 'qwen3vl_4b_bf16.safetensors', type: 'fibo2', device: 'default' }),
         prompt: text,
         negative_prompt: vars.prompt.negative === '' ? m.negative : vars.prompt.negative,
         'images.image_1': loaded,
         vae,
         width: 0,
         height: 0,
         batch_size: 1,
      })
      const samples = b.KSampler({
         model: b.UNETLoader({ unet_name: m.unet, weight_dtype: 'default' }),
         positive: cond.outputs.positive,
         negative: cond.outputs.negative,
         latent_image: cond.outputs.latent,
         seed: vars.seed,
         steps: m.steps,
         cfg: m.cfg,
         sampler_name: 'euler',
         scheduler: 'simple',
         denoise: 1,
      })
      b.SaveImageWebsocket({ images: b.VAEDecode({ samples, vae }) })
   },
})

export default fibo2I2i

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) fibo2I2i.vars.image.set(process.argv[2])
   if (process.argv[3]) fibo2I2i.vars.prompt.set(process.argv[3])
   if (process.argv[4]) fibo2I2i.vars.seed.set(Number(process.argv[4]))
   const execution = await fibo2I2i.run({ log: true, save: { prefix: 'comfy-ts-zoo/fibo2-i2i' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
