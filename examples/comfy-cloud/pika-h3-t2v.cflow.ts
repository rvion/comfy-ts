// pika-h3 t2v on Comfy Cloud — Pika H3 Flex, Pika's lora on the MiniMax H3 int8 video model: text to video WITH sound, 6 lcm steps, 24 fps
// source template: video_pika_h3_flex_t2v.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// note: video outputs PERSIST on the host (upstream ships no websocket saver for video — image examples stream ephemerally)
// run directly:  bun examples/comfy-cloud/pika-h3-t2v.cflow.ts ["prompt"] [seed]
import { v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'

const host = await cloudHost()

export const pikaH3T2v = host.defineWorkflow({
   id: 'pika-h3-t2v',
   vars: {
      // ONE prompt var, positive only, in the three sections Pika was trained on: the shots, the soundscape, the music (`//` lines are comments)
      prompt: v.prompt(
         [
            'integrated_multimodal_description: [Shot 1] Stylized 3D animation, Pixar-inspired cartoon rendering with warm subsurface scattering; a small round cook in a tall floppy white toque rolls dumplings at a flour-dusted counter in a warm kitchen. At about two seconds one dumpling sprouts two stubby legs, shuffles to the edge of the tray and jumps into a pot of broth with a plop. The cook spins round too late, arms out, and freezes, the toque flopping over one eye.',
            '',
            'overall_soundscape: Warm small-kitchen ambience with a low gas burner hiss, three soft doughy footfalls on a metal tray, a short airy whoosh as he turns, a heavy plop into broth, then a gentle simmer.',
            '',
            'non_diegetic_music: A light pizzicato cello figure that follows the footsteps, drops out on the plop and returns on one dry resolved note.',
         ].join('\n'),
      ),
      seed: v.seed(42),
      // the template's 0.98 MP at 16:9, on the 32 px grid
      size: v.size({ width: 1344, height: 768 }),
      // frames at 24 fps, snapped up to the model's 17k+5 grid (124 = about 5 s)
      length: v.int(124, { min: 5, max: 362 }),
   },
   build: (b, vars) => {
      const model = b.LoraLoaderModelOnly({
         model: b.UNETLoader({ unet_name: 'minimax_h3_fl2va_pruned_int8_convrot.safetensors', weight_dtype: 'default' }),
         lora_name: 'pika_h3_flex_fl2va_v1_bf16.safetensors',
         strength_model: 1,
      })
      const vae = b.VAELoader({ vae_name: 'minimax_h3_video_vae_int8_convrot.safetensors' })
      const audioVae = b.VAELoader({ vae_name: 'minimax_h3_audio_vae_fp32.safetensors' })
      // the conditioning node also makes the empty audio+video latent
      const cond = b.MiniMaxH3ImageToVideo({
         clip: b.CLIPLoader({
            clip_name: 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
            type: 'minimax',
            device: 'default',
         }),
         vae,
         prompt: vars.prompt.positive,
         width: vars.size.width,
         height: vars.size.height,
         length: vars.length,
      })
      // distilled: six hand-set sigmas instead of a step count, no cfg
      const sampled = b.SamplerCustomAdvanced({
         noise: b.RandomNoise({ noise_seed: vars.seed }),
         guider: b.BasicGuider({ model, conditioning: cond.outputs.positive }),
         sampler: b.KSamplerSelect({ sampler_name: 'lcm' }),
         sigmas: b.ManualSigmas({ sigmas: '1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0' }),
         latent_image: cond.outputs.LATENT,
      })
      // each decoder reads its own half of the joint latent
      b.SaveVideo({
         video: b.CreateVideo({
            images: b.VAEDecode({ samples: sampled.outputs.output, vae }),
            audio: b.VAEDecodeAudio({ samples: sampled.outputs.output, vae: audioVae }),
            // the model renders at 24 fps and takes no frame rate: another rate would desync the sound
            fps: 24,
            bit_depth: 'auto',
            color_space: 'sRGB',
            chroma_subsampling: 'auto',
            codec: 'none',
         }),
         filename_prefix: 'comfy-ts-zoo/pika-h3-t2v',
         format: 'auto',
         codec: 'auto',
      })
   },
})

export default pikaH3T2v

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) pikaH3T2v.vars.prompt.set(process.argv[2])
   if (process.argv[3]) pikaH3T2v.vars.seed.set(Number(process.argv[3]))
   const execution = await pikaH3T2v.run({ log: true })
   // SaveVideo outputs land host side (no auto-download for video yet)
   console.log(`🟢 ${execution.status}: video saved on the host under comfy-ts-zoo/pika-h3-t2v`)
   host.disconnect()
}
