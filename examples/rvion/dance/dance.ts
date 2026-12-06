// make a standing figure's glb (a photo-to-model output, best from an A pose picture) dance a captured motion:
//   1. rig.py front: Blender renders it from the front, orthographic, on slate
//   2. DWPose (ComfyUI, comfyui_controlnet_aux) finds its 2D joints on that render
//   3. rig.py dance: the joints lifted to 3D by rays through the mesh, a humanoid skeleton skinned on it, each bone
//      aimed by the motion frame by frame, baked: an animated glb, a Cycles clip in three quarter view, its first frame
// the motion is a json of world joint positions per frame, y up, Genesis 9 joint names:
//   { fps, joints: string[], rest: [x, y, z][], frames: [x, y, z][][] }   (rest: the capture's own zero pose)
//   joints used: pelvis spine3 neck1 head centerbrow, and per side .L .R: upperarm01 lowerarm01 wrist finger3-1
//   upperleg01 lowerleg01 foot toe1-1
// Blender runs locally (BLENDER, else `blender` on the PATH) or on a box over ssh, named by the environment only:
//    BLENDER_SSH=<ssh destination>   BLENDER_EXE=<blender's exe on it>   BLENDER_WORK=<a folder for files>
// on a Windows box each step runs in its own ssh call: a chained cmd.exe line can fail without a word
// run:  bun examples/rvion/dance/dance.ts <in.glb> --motion <joints.json> --out <out.glb> [--comfy http://127.0.0.1:8085]
//       [--yaw 45] [--pitch 15] [--background #8c99aa]   writes <out>.glb (animated), <out>.mp4, <out>.png
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'pathe'
import { parseArgs } from 'node:util'

function run(cmd: string, args: string[]): string {
   const r = spawnSync(cmd, args, { encoding: 'utf8' })
   if (r.error != null) throw new Error(`${cmd} failed to start: ${r.error.message}`)
   if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} exited ${r.status}:\n${r.stderr}${r.stdout}`.trim())
   return `${r.stdout}${r.stderr}`
}

/** one Blender call of rig.py, here or on the box: inputs copied there, outputs copied back */
function blender(args: string[], inputs: string[], outputs: string[]): void {
   const script = join(import.meta.dir, 'rig.py')
   const ssh = process.env.BLENDER_SSH
   if (ssh == null || ssh === '') {
      run(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', script, '--', ...args])
      return
   }
   const exe = process.env.BLENDER_EXE
   const work = process.env.BLENDER_WORK
   if (exe == null || exe === '' || work == null || work === '')
      throw new Error('BLENDER_SSH is set: BLENDER_EXE (blender on the box) and BLENDER_WORK (a folder for files) must be too')
   const win = /^[A-Za-z]:\\/.test(work)
   const at = (p: string) => `${work}${win ? '\\' : '/'}${basename(p)}`
   const fwd = (p: string) => p.replaceAll('\\', '/')
   // mkdir fails when the folder exists, on both shells: the scp below is what proves the folder is there
   spawnSync('ssh', [ssh, win ? `if not exist "${work}" mkdir "${work}"` : `mkdir -p '${work}'`], { encoding: 'utf8' })
   for (const f of [script, ...inputs]) run('scp', ['-q', f, `${ssh}:${fwd(at(f))}`])
   const remote = args.map((a) => (inputs.includes(a) || outputs.includes(a) ? at(a) : a))
   run('ssh', [ssh, `"${exe}" -b --python-exit-code 1 -P "${at(script)}" -- ${remote.map((a) => `"${a}"`).join(' ')}`])
   for (const f of outputs) run('scp', ['-q', `${ssh}:${fwd(at(f))}`, f])
}

/** DWPose on one picture through ComfyUI's http api: its body keypoints json */
async function dwpose(png: string, comfy: string, bbox = 'yolox_l.onnx'): Promise<string> {
   const form = new FormData()
   form.append('image', new Blob([readFileSync(png)], { type: 'image/png' }), basename(png))
   form.append('overwrite', 'true')
   const up = (await (await fetch(`${comfy}/upload/image`, { method: 'POST', body: form })).json()) as { name: string }
   const prefix = `dwpose-${Date.now()}`
   const prompt = {
      '1': { class_type: 'LoadImage', inputs: { image: up.name } },
      '2': {
         class_type: 'DWPreprocessor',
         inputs: { image: ['1', 0], detect_hand: 'disable', detect_body: 'enable', detect_face: 'disable', resolution: 1024, bbox_detector: bbox, pose_estimator: 'dw-ll_ucoco_384_bs5.torchscript.pt', scale_stick_for_xinsr_cn: 'disable' },
      },
      '3': { class_type: 'SavePoseKpsAsJsonFile', inputs: { pose_kps: ['2', 1], filename_prefix: prefix } },
   }
   const r = (await (await fetch(`${comfy}/prompt`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }) })).json()) as { prompt_id?: string }
   if (r.prompt_id == null) throw new Error(`ComfyUI refused the DWPose graph: ${JSON.stringify(r)}`)
   for (let i = 0; ; i++) {
      if (i > 240) throw new Error('DWPose gave no answer in 2 min')
      await Bun.sleep(500)
      const h = (await (await fetch(`${comfy}/history/${r.prompt_id}`)).json()) as Record<string, { status?: { status_str?: string; messages?: unknown } }>
      const s = h[r.prompt_id]?.status
      if (s?.status_str === 'error') throw new Error(`DWPose failed: ${JSON.stringify(s.messages).slice(0, 800)}`)
      if (s?.status_str === 'success') break
   }
   const file = await fetch(`${comfy}/view?filename=${prefix}_00001.json&type=output`)
   if (!file.ok) throw new Error(`DWPose wrote no keypoints (${file.status})`)
   return file.text()
}

export type DanceOptions = { comfy?: string; yaw?: number; pitch?: number; background?: string }

/** `glb` rigged and danced by `motion`: writes `outGlb` (animated), its `.mp4` clip and `.png` first frame beside it */
export async function dance(glb: string, motion: string, outGlb: string, o: DanceOptions = {}): Promise<{ glb: string; mp4: string; png: string }> {
   const dir = dirname(outGlb)
   mkdirSync(dir, { recursive: true })
   const stem = basename(outGlb).replace(/\.glb$/i, '')
   const [front, meta, kps] = [join(dir, `${stem}-front.png`), join(dir, `${stem}-meta.json`), join(dir, `${stem}-keypoints.json`)]
   const [mp4, png] = [join(dir, `${stem}.mp4`), join(dir, `${stem}.png`)]
   blender(['front', glb, front, meta], [glb], [front, meta])
   const comfy = o.comfy ?? 'http://127.0.0.1:8085'
   let found = await dwpose(front, comfy)
   // the person detector needs a face: a figure with a cactus or a lamp for a head is found by no box, so the pose
   // estimator then reads the whole picture as the one figure
   if ((JSON.parse(found) as { people?: unknown[] }[])[0]?.people?.length !== 1) found = await dwpose(front, comfy, 'None')
   writeFileSync(kps, found)
   const tail = [o.background ?? '#8c99aa', String(o.yaw ?? 45), String(o.pitch ?? 15)]
   blender(['dance', glb, meta, kps, motion, outGlb, mp4, ...tail], [glb, meta, kps, motion], [outGlb, mp4, png])
   for (const f of [outGlb, mp4, png]) if (!existsSync(f)) throw new Error(`blender gave no ${f}`)
   return { glb: outGlb, mp4, png }
}

if (import.meta.main) {
   const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { out: { type: 'string' }, motion: { type: 'string' }, comfy: { type: 'string' }, yaw: { type: 'string' }, pitch: { type: 'string' }, background: { type: 'string' } },
   })
   const input = positionals[0]
   if (input == null || values.out == null || values.motion == null) {
      console.error('usage: bun examples/rvion/dance/dance.ts <in.glb> --motion <joints.json> --out <out.glb> [--comfy <url>] [--yaw 45] [--pitch 15] [--background #8c99aa]')
      process.exit(1)
   }
   const num = (s: string | undefined) => (s == null ? undefined : Number(s))
   const t0 = Date.now()
   const out = await dance(resolve(input), resolve(values.motion), resolve(values.out), { comfy: values.comfy, yaw: num(values.yaw), pitch: num(values.pitch), background: values.background })
   for (const f of [out.glb, out.mp4, out.png]) console.log(`✓ ${f}`)
   console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s`)
}
