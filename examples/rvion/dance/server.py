# a Blender kept running: one figure stays loaded and rigged between jobs, so a change of rig.py or of the motion shows
# in seconds where a cold run loads the glb again each time
# blender -b -P server.py -- <jobs dir>; a job is <jobs>/<id>.json, its answer <jobs>/<id>.done (json)
# relay.py feeds it; preview.ts beside them drives both
# ops: load {glb, npz, faces?} (the learned rig) · dance {motion, out, seconds?, res?, engine?, yaw?, pitch?, bg?}
#      · weights {out} (the weight map, front and back: a colour a bone) · quit
import bpy, sys, os, json, time, glob, math, traceback, importlib
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rig as R

JOBS = sys.argv[sys.argv.index('--') + 1]
fig = {}
motions = {}
stamp = os.path.getmtime(R.__file__)

def fresh():  # rig.py as it is on disk now: the figure lives in blender's scene, so a reload keeps it
    global stamp
    m = os.path.getmtime(R.__file__)
    if m != stamp:
        importlib.reload(R); stamp = m

def load(job):
    body, H, shift = R.load(job['glb'], job.get('faces', 20000))
    rig, roles = R.rig_learned(body, H, shift, job['npz'])
    fig.clear(); fig.update(body=body, H=H, rig=rig, roles=roles)
    return dict(bones=len(rig.data.bones), verts=len(body.data.vertices))

def dance(job):
    mp = job['motion']
    if motions.get(mp, (0, None))[0] != os.path.getmtime(mp):
        motions[mp] = (os.path.getmtime(mp), json.load(open(mp)))
    t0 = time.time()
    n = R.retarget(fig['rig'], fig['roles'], motions[mp][1], fig['H'], job.get('seconds'))
    t1 = time.time()
    out = os.path.abspath(job['out'])
    R.shoot(fig['H'], job.get('bg', '#8c99aa'), math.radians(job.get('yaw', 45)), math.radians(job.get('pitch', 15)), out, job.get('engine', 'workbench'), job.get('res', 384))
    return dict(frames=n, bake=round(t1 - t0, 2), render=round(time.time() - t1, 2), files=[out, out[:-4] + '.png'])

PALETTE = np.array([[0.90, 0.10, 0.10], [0.10, 0.60, 0.95], [0.95, 0.80, 0.10], [0.20, 0.80, 0.30], [0.75, 0.30, 0.90],
                    [1.00, 0.55, 0.10], [0.10, 0.85, 0.85], [0.95, 0.40, 0.70], [0.55, 0.35, 0.15], [0.60, 0.95, 0.20],
                    [0.15, 0.25, 0.70], [0.95, 0.95, 0.95]])

def weights(job):
    scene = bpy.context.scene; body, H, rig = fig['body'], fig['H'], fig['rig']
    rig.animation_data_clear()
    for b in rig.pose.bones:
        b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
    dom = np.array(body['dom'])
    a = body.data.color_attributes.get('dom') or body.data.color_attributes.new('dom', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([PALETTE[dom % len(PALETTE)], np.ones((len(dom), 1))], 1).ravel().astype(np.float32))
    body.data.color_attributes.active_color = a
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading; sh.light = 'FLAT'; sh.color_type = 'VERTEX'
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x = scene.render.resolution_y = job.get('res', 768); scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    cam = R.camera(scene); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.1 * H
    files = []
    for tag, y, turn in (('front', -5, 0), ('back', 5, 180)):
        cam.location = (0, y * H, H / 2); cam.rotation_euler = (math.radians(90), 0, math.radians(turn))
        scene.render.filepath = os.path.abspath(job['out']) + f'-{tag}.png'; bpy.ops.render.render(write_still=True); files.append(scene.render.filepath)
    return dict(files=files)

OPS = dict(load=load, dance=dance, weights=weights, quit=lambda job: {})
os.makedirs(JOBS, exist_ok=True)
print('rig server ready', JOBS, flush=True)
op = None
while op != 'quit':
    for p in sorted(glob.glob(os.path.join(JOBS, '*.json'))):
        try:
            job = json.load(open(p)); os.remove(p)
        except Exception:
            continue  # a job still being written: the next pass reads it
        t = time.time(); op = job.get('op')
        try:
            fresh()
            if op in ('dance', 'weights') and not fig:
                raise SystemExit('no figure is loaded: send a load job first')
            res = OPS[op](job); res['ok'] = True
        except BaseException:  # rig.py ends a bad input with SystemExit: the server tells the caller and lives on
            res = dict(ok=False, error=traceback.format_exc()[-1500:])
        res['seconds'] = round(time.time() - t, 2)
        done = p[:-5] + '.done'
        json.dump(res, open(done + '.tmp', 'w')); os.replace(done + '.tmp', done)
        print(op, res['seconds'], res['ok'], flush=True)
    time.sleep(0.05)
