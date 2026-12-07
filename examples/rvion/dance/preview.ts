// the fast look at a rig: a Blender kept running (server.py) holds one figure loaded, so a change of rig.py or of the
// motion shows in seconds, where dance.ts loads the glb again on each run
//   bun examples/rvion/dance/preview.ts serve                      the server, here or on the box; it stays in the foreground
//   bun examples/rvion/dance/preview.ts load <in.glb> <rig.npz>    the figure and its learned rig (the <out>-rig.npz dance.ts wrote)
//   bun examples/rvion/dance/preview.ts dance <joints.json> <out.mp4> [--seconds 7] [--res 384] [--engine workbench|eevee]
//                                                                  rig.py as it is on disk now, the clip and <out>.png
//   bun examples/rvion/dance/preview.ts weights <out>              <out>-front.png and <out>-back.png: a colour a bone
//   bun examples/rvion/dance/preview.ts quit
// the environment of dance.ts (BLENDER_SSH, BLENDER_EXE, BLENDER_WORK); RELAY_PY is the python that runs relay.py
// (python3 here, python on a box)
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'pathe'
import { parseArgs } from 'node:util'
import { blenderExe, box } from './dance.ts'

const here = (f: string) => join(import.meta.dir, f)
const b = box()
const jobs = b == null ? join(process.env.BLENDER_WORK ?? tmpdir(), 'rig-jobs') : b.at('rig-jobs')
const at = (f: string) => (b == null ? f : b.at(f))

type Answer = { ok: boolean; error?: string; seconds?: number; blobs?: Record<string, string> } & Record<string, unknown>

/** one job to the server, its answer; the files it made land in `dir` */
function job(j: Record<string, unknown>, dir?: string): Answer {
   const py = process.env.RELAY_PY ?? (b == null ? 'python3' : 'python')
   const [cmd, args] = b == null ? [py, [here('relay.py'), jobs]] : ['ssh', [b.ssh, `"${py}" "${b.at('relay.py')}" "${jobs}"`]]
   const r = spawnSync(cmd, args, { input: `${JSON.stringify(j)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 })
   const line = r.stdout?.trim().split('\n').pop() ?? ''
   if (r.status !== 0 || !line.startsWith('{')) throw new Error(`the relay gave no answer (exit ${r.status}): ${r.stderr}${r.stdout}`.trim())
   const a = JSON.parse(line) as Answer
   if (!a.ok) throw new Error(`${String(j.op)} failed on the server:\n${a.error}`)
   if (dir != null && b != null) {
      mkdirSync(dir, { recursive: true })
      for (const [name, data] of Object.entries(a.blobs ?? {})) writeFileSync(join(dir, name), Buffer.from(data, 'base64'))
   }
   return a
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { seconds: { type: 'string' }, res: { type: 'string' }, engine: { type: 'string' } } })
const [verb, one, two] = positionals
const num = (s: string | undefined) => (s == null ? undefined : Number(s))
const t0 = Date.now()
if (verb === 'serve') {
   b?.put([here('rig.py'), here('server.py'), here('relay.py')])
   const exe = blenderExe()
   const r = b == null ? spawnSync(exe, ['-b', '-P', here('server.py'), '--', jobs], { stdio: 'inherit' }) : spawnSync('ssh', [b.ssh, `"${exe}" -b -P "${b.at('server.py')}" -- "${jobs}"`], { stdio: 'inherit' })
   process.exit(r.status ?? 1)
} else if (verb === 'load' && one != null && two != null) {
   b?.put([resolve(one), resolve(two)])
   const a = job({ op: 'load', glb: at(resolve(one)), npz: at(resolve(two)) })
   console.log(`✓ loaded: ${String(a.bones)} bones, ${String(a.verts)} vertices`)
} else if (verb === 'dance' && one != null && two != null) {
   b?.put([here('rig.py'), resolve(one)])
   const out = resolve(two)
   const a = job({ op: 'dance', motion: at(resolve(one)), out: at(out), seconds: num(values.seconds), res: num(values.res), engine: values.engine }, dirname(out))
   console.log(`✓ ${out}   ${String(a.frames)} frames, bake ${String(a.bake)}s, render ${String(a.render)}s`)
} else if (verb === 'weights' && one != null) {
   const out = resolve(one)
   job({ op: 'weights', out: at(out) }, dirname(out))
   console.log(`✓ ${out}-front.png ${out}-back.png`)
} else if (verb === 'quit') {
   job({ op: 'quit' })
} else {
   console.error('usage: bun examples/rvion/dance/preview.ts serve | load <in.glb> <rig.npz> | dance <joints.json> <out.mp4> [--seconds 7] [--res 384] [--engine workbench|eevee] | weights <out> | quit')
   process.exit(1)
}
console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s`)
