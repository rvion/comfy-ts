// a photo's subject lifted from its background, as an rgba png: RMBG (BEN2) takes the main subject, or SAM 3 takes
// what `subject` names ("the dog", one name a line, the masks joined). What a video's paper cut outs start from.
// from any repo: comfy-ts run rvion/cutout --image <photo> [--subject "<name>"] --out <png>
// licence: BEN2 MIT (PramaLLC/BEN2), SAM 3 under Meta's SAM licence
// run directly:  bun examples/rvion/22-cutout.cflow.ts [path/to/image.png] ["subject"]
import { ComfyTS, exampleImagePath, v } from 'comfy-ts'

const comfy = ComfyTS.create()
const host = comfy.host({ id: 'windows-1' })
await host.loadSchemaFromCache()

const image = v.image(exampleImagePath('bear_1024x1024.jpg'), {
   presets: { bear: exampleImagePath('bear_1024x1024.jpg'), lioness: exampleImagePath('lioness_768x768.jpg') },
})

export const cutout = host.defineWorkflow({
   id: 'cutout',
   vars: {
      image,
      /** what to lift, one SAM 3 name a line; empty: the main subject (RMBG, BEN2) */
      subject: v.text(''),
   },
   build: async (b, vars, wf) => {
      const picture = await image.loadInWorkflow(wf)
      const names = vars.subject.split('\n').map((s) => s.trim()).filter((s) => s !== '')
      const masks = names.map((prompt) => b['rmbg.SAM3Segment']({ image: picture, model_name: 'sam3', prompt, output_mode: 'Merged', confidence_threshold: 0.2 }).outputs.MASK)
      type Mask = (typeof masks)[number] | ReturnType<typeof b.MaskComposite>['outputs']['MASK']
      const first = masks[0]
      const mask: Mask =
         first == null
            ? b['rmbg.RMBG']({ image: picture, model: 'BEN2', sensitivity: 1, process_res: 1024, mask_blur: 0, mask_offset: 0, invert_output: false, refine_foreground: true, background: 'Alpha' }).outputs.MASK
            : masks.slice(1).reduce<Mask>((acc, m) => b.MaskComposite({ destination: acc, source: m, x: 0, y: 0, operation: 'or' }).outputs.MASK, first)
      // ComfyUI's alpha is the inverse of a mask: the subject (1 in the mask) opaque
      b.SaveImageWebsocket({ images: b.JoinImageWithAlpha({ image: picture.outputs.IMAGE, alpha: b.InvertMask({ mask }) }) })
   },
})

export default cutout

if (import.meta.main) {
   if (process.argv[2]) cutout.vars.image.set(process.argv[2])
   if (process.argv[3] != null) cutout.vars.subject.set(process.argv[3])
   const execution = await cutout.run({ log: true, save: { prefix: 'comfy-ts-example/cutout' } })
   for (const img of execution.images) console.log(`🟢 ${img.absPath}`)
   host.disconnect()
}
