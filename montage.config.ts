// what this repo adds to every cut under trailer/: its narrator, its title presets, its start image's recipe
// (rvlib-montage README, Project config). Read by `sk trailer` and `rvlib-montage` alike
import type { MontageConfig } from 'rvlib-montage'

export default {
   // every `voice "<line>"`: the picked ElevenLabs voice (liam: young, articulate, calm)
   voice: { eleven: 'TX3LPaxmHKxFdv7VOQHJ', stability: 0.5 },
   // the cut's titles: a beat's claim in the band above the product, the name in the corner, the end card's name
   presets: {
      claim: 'font "Inter" weight 800 size 74 color #eaf1ff place top in rise out fade',
      mark: 'font "JetBrains Mono" weight 700 size 46 in none out none',
      hook: 'font "Inter" weight 800 size 104 color #eaf1ff inner 0 place middle shade 0.6 sub 0.8 in pop',
      flash: 'font "Inter" weight 800 size 88 color #eaf1ff inner 0 place middle shade 0.55 in pop out none',
      name: 'font "Inter" weight 800 size 150 color #eaf1ff inner 0 sub 0.3 in pop',
   },
   thumbnails: {
      // the web panel with the latent forming, cropped, beside the name, the tagline and the install line
      default: { from: 'card', shot: 'panel', at: 5.2, crop: '515,272,705,432', line: 'ComfyUI, typed.', chip: 'bun add comfy-ts' },
   },
} satisfies MontageConfig
