// minimax-h3 t2v on Comfy Cloud — MiniMax H3 int8 text to video WITH a generated soundtrack, 24 fps (res_multistep, 20 steps, no cfg)
// source template: video_minimax_h3_t2v.json (official workflow-templates)
// needs COMFY_CLOUD_API_KEY (https://cloud.comfy.org, paid tiers)
// note: video outputs PERSIST on the host (upstream ships no websocket saver for video — image examples stream ephemerally)
// run directly:  bun examples/comfy-cloud/minimax-h3-t2v.cflow.ts ["prompt"] [seed]
import { v } from 'comfy-ts'
import { cloudHost, requireCloudKey } from './cloudHost.ts'

const host = await cloudHost()

export const minimaxH3T2v = host.defineWorkflow({
   id: 'minimax-h3-t2v',
   vars: {
      // ONE prompt var, positive only: the guider takes no negative; describe the sound too (`//` lines are comments)
      prompt: v.prompt(
         'Realistic live-action cinematic look: a lighthouse keeper climbs a spiral iron staircase at dusk, holding a storm lantern, the camera rising with him. Rain lashes the windows, the wind howls, his boots ring on the metal steps, and far below the sea crashes against the rocks.',
      ),
      seed: v.seed(42),
      steps: v.int(20, { min: 1, max: 60 }),
      // about 0.4 MP at 16:9, on the 32 px grid
      size: v.size({ width: 864, height: 480 }),
      // frames at 24 fps, snapped up to the model's 17k+5 grid (124 = about 5 s; trained on about 124 to 362)
      length: v.int(124, { min: 5, max: 362 }),
   },
   build: (b, vars) => {
      const model = b.UNETLoader({ unet_name: 'minimax_h3_fl2va_pruned_int8_convrot.safetensors', weight_dtype: 'default' })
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
      const sampled = b.SamplerCustomAdvanced({
         noise: b.RandomNoise({ noise_seed: vars.seed }),
         guider: b.BasicGuider({ model, conditioning: cond.outputs.positive }),
         sampler: b.KSamplerSelect({ sampler_name: 'res_multistep' }),
         sigmas: b.BasicScheduler({ model, scheduler: 'simple', steps: vars.steps, denoise: 1 }),
         latent_image: cond.outputs.LATENT,
      })
      // each decoder reads its own half of the joint latent
      b.SaveVideo({
         video: b.CreateVideo({
            images: b.VAEDecode({ samples: sampled.outputs.output, vae }),
            audio: b.VAEDecodeAudio({ samples: sampled.outputs.output, vae: audioVae }),
            // the model renders at 24 fps and takes no frame rate: another rate would desync the sound
            fps: 24,
            bit_depth: 8,
            color_space: 'sRGB',
            chroma_subsampling: 'auto',
            codec: 'none',
         }),
         filename_prefix: 'comfy-ts-zoo/minimax-h3-t2v',
         format: 'auto',
         codec: 'auto',
      })
   },
})

export default minimaxH3T2v

// standalone run (skipped when another driver — e.g. the TUI — imports this module)
if (import.meta.main) {
   requireCloudKey()
   if (process.argv[2]) minimaxH3T2v.vars.prompt.set(process.argv[2])
   if (process.argv[3]) minimaxH3T2v.vars.seed.set(Number(process.argv[3]))
   const execution = await minimaxH3T2v.run({ log: true })
   // SaveVideo outputs land host side (no auto-download for video yet)
   console.log(`🟢 ${execution.status}: video saved on the host under comfy-ts-zoo/minimax-h3-t2v`)
   host.disconnect()
}
