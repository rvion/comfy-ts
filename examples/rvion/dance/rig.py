# blender -b -P rig.py -- learned <in.glb> <rig.npz> <motion.json> <out.glb> <out.mp4> [bg] [yaw] [pitch] [faces]
# blender -b -P rig.py -- front <in.glb> <front.png> <meta.json>
# blender -b -P rig.py -- joints <in.glb> <meta.json> <keypoints.json> <motion.json> <out.glb> <out.mp4> [bg] [yaw] [pitch] [faces]
# a standing figure (one fused mesh, no skeleton) rigged and driven by a captured dance, two rigs:
# learned: the skeleton and the skin weights a learned rigger predicted for this mesh (mia_run.py writes the npz)
# joints: front renders the figure from the front with an orthographic camera for a 2D pose estimator; its joints are
#   lifted to 3D by rays through the mesh, a humanoid skeleton is built on them and bound by geodesic voxels
# both: each bone turned by the capture frame by frame (its lengths hers, the hips' travel kept near the spot), baked,
#   an animated glb and a clip
# RIG_STILLS=20,40 also renders those frames as <out>-<frame>.png; RIG_NO_CLIP=1 skips the clip (a fast look)
# driven by dance.ts beside it; server.py imports it to keep a figure loaded between previews
import bpy, sys, json, math, os, time
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

RES = 1024

def load(src, faces):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(src))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in bpy.context.scene.objects:
        o.select_set(o.type == 'MESH')
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o != body:
            bpy.data.objects.remove(o)
    n0 = len(body.data.polygons)
    if n0 > faces:
        dec = body.modifiers.new('dec', 'DECIMATE'); dec.ratio = faces / n0
        bpy.ops.object.modifier_apply(modifier='dec')
    vs = [v.co for v in body.data.vertices]
    zmin = min(v.z for v in vs); zmax = max(v.z for v in vs)
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) / 2; cy = (min(v.y for v in vs) + max(v.y for v in vs)) / 2
    shift = Vector((-cx, -cy, -zmin))
    body.data.transform(Matrix.Translation(shift))
    return body, zmax - zmin, shift

def hexrgb(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))

def cycles(scene, res, samples):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    scene.cycles.device = 'GPU'; scene.cycles.samples = samples; scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x = scene.render.resolution_y = res

def light(scene, bg):
    world = scene.world or bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (*hexrgb(bg), 1)
    world.color = hexrgb(bg)  # what workbench draws behind the figure
    if 'sun' not in bpy.data.objects:
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
        sun.data.energy = 2.5; sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
        scene.collection.objects.link(sun)

def camera(scene):
    cam = scene.camera
    if cam is None:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    return cam

def front(src, png, meta):
    png, meta = os.path.abspath(png), os.path.abspath(meta)
    body, H, _ = load(src, 200000)
    scene = bpy.context.scene
    light(scene, '#8c99aa')  # white tights and skin on white lose the pose estimator: a mid slate keeps the limbs apart
    cam = camera(scene)
    cam.data.type = 'ORTHO'; size = H * 1.1; cam.data.ortho_scale = size
    cam.location = (0, -5 * H, H / 2); cam.rotation_euler = (math.radians(90), 0, 0)
    cycles(scene, RES, 16)
    scene.render.image_settings.file_format = 'PNG'; scene.render.filepath = png
    bpy.ops.render.render(write_still=True)
    json.dump({'H': H, 'size': size, 'res': RES, 'cz': H / 2}, open(meta, 'w'))
    print('front', png)

# what the capture drives, by role; a rig names the bone of each role, a bone with no role rides its parent
TRUNK = {  # a frame of the capture: (up from, up to, side from, side to)
    'hips': (('upperleg01.L', 'upperleg01.R'), 'spine3', 'upperleg01.R', 'upperleg01.L'),
    'spine': (('upperleg01.L', 'upperleg01.R'), 'spine3', 'upperleg01.R', 'upperleg01.L'),
    'chest': ('spine3', 'neck1', 'upperarm01.R', 'upperarm01.L'),
    'head': ('neck1', 'head', 'upperarm01.R', 'upperarm01.L'),
}
LIMB = {}  # a direction of the capture: (from, to)
MIXAMO = {'Hips': 'hips', 'Spine': 'spine', 'Spine2': 'chest', 'Head': 'head'}
for S, s in (('Left', 'L'), ('Right', 'R')):
    LIMB.update({f'upperarm.{s}': (f'upperarm01.{s}', f'lowerarm01.{s}'), f'forearm.{s}': (f'lowerarm01.{s}', f'wrist.{s}'),
                 f'hand.{s}': (f'wrist.{s}', f'finger3-1.{s}'), f'thigh.{s}': (f'upperleg01.{s}', f'lowerleg01.{s}'),
                 f'shin.{s}': (f'lowerleg01.{s}', f'foot.{s}'), f'foot.{s}': (f'foot.{s}', f'toe1-1.{s}')})
    MIXAMO.update({S + 'Arm': f'upperarm.{s}', S + 'ForeArm': f'forearm.{s}', S + 'Hand': f'hand.{s}',
                   S + 'UpLeg': f'thigh.{s}', S + 'Leg': f'shin.{s}', S + 'Foot': f'foot.{s}'})

def rig_learned(body, H, shift, npzf):
    scene = bpy.context.scene
    d = np.load(npzf)
    def gl2b(a):  # the npz is in the glb's own space, y up: blender's z up, then the figure's move to the floor
        a = np.asarray(a, dtype=np.float64); return np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1) + np.array(shift)
    names = [str(n) for n in d['names']]; parents = [str(p) for p in d['parents']]
    head, tail = gl2b(d['head']), gl2b(d['tail'])
    arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm); scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for n, h, t in zip(names, head, tail):
        b = arm.edit_bones.new(n); b.head = Vector(h); b.tail = Vector(t)
        if (b.tail - b.head).length < 1e-4:
            b.tail = b.head + Vector((0, 0, 0.01))
    for n, p in zip(names, parents):
        if p:
            arm.edit_bones[n].parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')
    # the rigger weighed its own vertices: each of ours takes the weights of the nearest one
    src = gl2b(d['verts'])
    kd = KDTree(len(src))
    for i, v in enumerate(src):
        kd.insert(v, i)
    kd.balance()
    co = np.empty(len(body.data.vertices) * 3); body.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    found = [kd.find(Vector(p)) for p in co]
    gap = float(np.median([f[2] for f in found]))
    if gap > 0.01 * H:
        raise SystemExit(f'the rig does not sit on the mesh (median gap {gap / H:.3f} of its height): is {npzf} the rig of this glb ?')
    W = d['bw'][np.array([f[1] for f in found])]
    # top four bones, quantized to 1/64 so each bone takes a few calls (the armature normalises)
    top = np.argsort(-W, 1)[:, :4]
    tw = np.take_along_axis(W, top, 1); tw = tw / np.maximum(tw.sum(1, keepdims=True), 1e-8)
    q = np.round(tw * 64).astype(int)
    for bi, n in enumerate(names):
        vg = body.vertex_groups.new(name=n)
        for s in range(4):
            idx = np.nonzero((top[:, s] == bi) & (q[:, s] > 0))[0]
            for lv in np.unique(q[idx, s]):
                vg.add(idx[q[idx, s] == lv].tolist(), lv / 64, 'REPLACE')
    body['dom'] = top[:, 0].tolist()  # the strongest bone a vertex, what a weight map draws
    body.parent = rig
    mod = body.modifiers.new('rig', 'ARMATURE'); mod.object = rig
    roles = {n: MIXAMO[n.split(':')[-1]] for n in names if n.split(':')[-1] in MIXAMO}
    lost = sorted(set(MIXAMO.values()) - set(roles.values()))
    if lost:
        raise SystemExit(f'the learned rig has no bone for: {lost}')
    print(f'learned rig: {len(names)} bones, median gap {gap / H:.4f} of the height')
    return rig, roles

def rig_joints(body, H, meta, kp):
    scene = bpy.context.scene
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    # the estimator's body keypoints (openpose 18: nose neck rsho relb rwri lsho lelb lwri rhip rknee rank lhip lknee lank reye leye rear lear)
    people = kp[0]['people'] if isinstance(kp, list) else kp['people']
    pts = people[0]['pose_keypoints_2d']
    cw = kp[0].get('canvas_width', meta['res']) if isinstance(kp, list) else meta['res']
    ch = kp[0].get('canvas_height', meta['res']) if isinstance(kp, list) else meta['res']
    def k2(i):
        x, y, c = pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]
        if c <= 0.05:
            return None
        if x <= 1.0 and y <= 1.0:  # normalised
            x, y = x * cw, y * ch
        s = meta['size']
        return Vector(((x / cw - 0.5) * s, 0.0, meta['cz'] + (0.5 - y / ch) * s))
    def depth(p, how):
        # a ray from the front (-y) and one from the back through (x, z): a limb in front of the body takes its first hit
        f = bvh.ray_cast(Vector((p.x, -10 * H, p.z)), Vector((0, 1, 0)))[0]
        b = bvh.ray_cast(Vector((p.x, 10 * H, p.z)), Vector((0, -1, 0)))[0]
        if f is None and b is None:
            return Vector((p.x, 0, p.z))
        if how == 'limb' and f is not None:
            return Vector((p.x, f.y + 0.025 * H, p.z))
        ys = [q.y for q in (f, b) if q is not None]
        return Vector((p.x, sum(ys) / len(ys), p.z))
    names = ['nose', 'neck', 'rsho', 'relb', 'rwri', 'lsho', 'lelb', 'lwri', 'rhip', 'rknee', 'rank', 'lhip', 'lknee', 'lank', 'reye', 'leye', 'rear', 'lear']
    J = {}
    for i, n in enumerate(names):
        p = k2(i)
        if p is not None:
            J[n] = depth(p, 'limb' if n in ('relb', 'rwri', 'lelb', 'lwri') else 'mid')
    need = ['neck', 'rsho', 'relb', 'rwri', 'lsho', 'lelb', 'lwri', 'rhip', 'rknee', 'rank', 'lhip', 'lknee', 'lank']
    lost = [n for n in need if n not in J]
    if lost:
        raise SystemExit(f'pose estimator lost: {lost}')
    # openpose's right is the figure's right: on a front view the figure's right is the image's left (-x)
    pelvis = (J['rhip'] + J['lhip']) / 2
    neck = J['neck']
    headTop = Vector((neck.x, neck.y, H)) if 'nose' not in J else Vector((J['nose'].x, neck.y, H))
    print('joints', {k: tuple(round(c / H, 3) for c in v) for k, v in J.items()})

    # the skeleton: deform bones, each aimed at its child joint
    arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm); scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    chest = pelvis.lerp(neck, 0.55)
    spec = {  # name: (head, tail, parent)
        'hips': (pelvis, pelvis.lerp(neck, 0.2), None),
        'spine': (pelvis.lerp(neck, 0.2), chest, 'hips'),
        'chest': (chest, neck, 'spine'),
        'head': (neck, headTop, 'chest'),
    }
    for s, o in (('R', 'r'), ('L', 'l')):
        foot = J[o + 'ank']
        # the estimator gives no toe: the shoe's most forward point below the ankle, on this side, is the toe
        other = J[('l' if o == 'r' else 'r') + 'ank']
        shoe = [v.co for v in body.data.vertices if v.co.z < foot.z and (v.co - foot).length < (v.co - other).length]
        toe = min(shoe, key=lambda c: c.y).copy() if shoe else foot + Vector((0, -0.06 * H, -0.03 * H))
        toe.z = max(toe.z, 0.015 * H)
        spec.update({
            f'shoulder.{s}': (neck, J[o + 'sho'], 'chest'),
            f'upperarm.{s}': (J[o + 'sho'], J[o + 'elb'], f'shoulder.{s}'),
            f'forearm.{s}': (J[o + 'elb'], J[o + 'wri'], f'upperarm.{s}'),
            f'hand.{s}': (J[o + 'wri'], J[o + 'wri'] + (J[o + 'wri'] - J[o + 'elb']).normalized() * 0.06 * H, f'forearm.{s}'),
            f'thigh.{s}': (J[o + 'hip'], J[o + 'knee'], 'hips'),
            f'shin.{s}': (J[o + 'knee'], foot, f'thigh.{s}'),
            f'foot.{s}': (foot, toe, f'shin.{s}'),
        })
    for n, (h, t, p) in spec.items():
        b = eb.new(n); b.head, b.tail = h, t
        if p:
            b.parent = eb[p]
    segs = {n: (h.copy(), t.copy()) for n, (h, t, _) in spec.items()}
    bpy.ops.object.mode_set(mode='OBJECT')

    # weights: inverse distance to the segments, three nearest; the skirt band leans on the hips, the head's ball on the head
    def seg_dist(p, a, b):
        ab = b - a; t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
        return (p - (a + ab * t)).length
    groups = {n: body.vertex_groups.new(name=n) for n in segs}
    hem = min(J['rknee'].z, J['lknee'].z) + 0.4 * (pelvis.z - min(J['rknee'].z, J['lknee'].z))
    headC = neck.lerp(headTop, 0.45); headR = (headTop - neck).length * 0.55
    WEIGHTS = os.environ.get('RIG_WEIGHTS', 'voxel')  # voxel (the default), heat or distance: the binding methods compared
    for i, v in enumerate(body.data.vertices if WEIGHTS == 'distance' else []):
        p = v.co
        if (p - headC).length < headR and p.z > neck.z:
            groups['head'].add([i], 1.0, 'REPLACE'); continue
        ds = sorted((seg_dist(p, a, b), n) for n, (a, b) in segs.items())[:3]
        ws = []
        for d, n in ds:
            w = 1.0 / (d / H + 0.008) ** 4
            if n.startswith('thigh') and p.z > hem:
                w *= max(0.05, 1 - (p.z - hem) / (0.08 * H))
            if n.startswith('thigh') and p.z > hem - 0.06 * H:
                # the skirt away from the leg rides the hips, never stretched by a kick; continuous, so nothing tears
                w *= max(0.03, min(1.0, (0.075 * H - d) / (0.03 * H)))
            if n.startswith(('upperarm', 'forearm', 'hand')):
                # an arm is thin: what lies farther (the skirt beside a hanging hand) stays on the trunk
                w *= max(0.005, min(1.0, (0.05 * H - d) / (0.02 * H)))
            ws.append((w, n))
        tot = sum(w for w, _ in ws)
        for w, n in ws:
            if w / tot > 0.01:
                groups[n].add([i], w / tot, 'REPLACE')
    if WEIGHTS == 'voxel':
        # geodesic voxel binding: a bone's influence travels through the inside of the body only, never across air (the
        # skirt beside a hanging hand, the dress under an arm): the solid is voxelized, each bone's distance spreads from
        # the voxels its segment crosses through filled voxels alone, and a vertex weighs its bones by that inside distance
        vox = H / 160
        co_np = np.array([v.co[:] for v in body.data.vertices])
        lo = co_np.min(0) - 2 * vox
        dims = np.ceil((co_np.max(0) + 2 * vox - lo) / vox).astype(int)
        solid = np.zeros(dims, dtype=bool)
        # inside by ray parity along x, one ray a (y, z) column, every crossing taken
        for jy in range(dims[1]):
            for jz in range(dims[2]):
                y, z = lo[1] + (jy + 0.5) * vox, lo[2] + (jz + 0.5) * vox
                xs, o = [], Vector((lo[0], y, z))
                while True:
                    hit = bvh.ray_cast(o, Vector((1, 0, 0)))[0]
                    if hit is None:
                        break
                    xs.append(hit.x); o = Vector((hit.x + 1e-5, y, z))
                for a, b in zip(xs[0::2], xs[1::2]):
                    solid[max(0, int((a - lo[0]) / vox)):int((b - lo[0]) / vox) + 1, jy, jz] = True
        # thin shells (a skirt thinner than a voxel) count as solid where their vertices are
        ijk = np.clip(((co_np - lo) / vox).astype(int), 0, dims - 1)
        solid[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = True
        print(f'voxels {dims.tolist()}, solid {int(solid.sum())}')
        INF = np.float32(1e9)
        def spread(seed):
            d = np.where(seed & solid, np.float32(0), INF).astype(np.float32)
            for _ in range(int(dims.sum())):
                m = d.copy()
                for ax in range(3):
                    for s in (1, -1):
                        m = np.minimum(m, np.roll(d, s, axis=ax) + 1)
                m[~solid] = INF
                if np.array_equal(m, d):
                    break
                d = m
            return d
        gd = {}
        for n, (a, b) in segs.items():
            seed = np.zeros(dims, dtype=bool)
            for k in range(41):
                q = (np.array(a[:]) + (np.array(b[:]) - np.array(a[:])) * k / 40 - lo) / vox
                seed[tuple(np.clip(q.astype(int), 0, dims - 1))] = True
            if not (seed & solid).any():  # a segment in air (a bone tip past the mesh): its nearest solid voxel
                q = np.argwhere(solid); c = ((np.array(a[:]) + np.array(b[:])) / 2 - lo) / vox
                seed[tuple(q[np.argmin(((q - c) ** 2).sum(1))])] = True
            gd[n] = spread(seed)[ijk[:, 0], ijk[:, 1], ijk[:, 2]] * vox
        names_b = list(segs)
        G = np.stack([gd[n] for n in names_b], 1)
        for i in range(len(co_np)):
            order = np.argsort(G[i])[:3]
            ws = [(1.0 / (G[i, j] / H + 0.01) ** 4, names_b[j]) for j in order if G[i, j] < 1e8]
            tot = sum(w for w, _ in ws) or 1.0
            for w, n in ws:
                if w / tot > 0.01:
                    groups[n].add([i], w / tot, 'REPLACE')
    elif WEIGHTS == 'heat':
        # blender's bone heat, on the mesh merged by distance (the comparison of the binding methods)
        for g in list(body.vertex_groups):
            body.vertex_groups.remove(g)
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=H * 1e-4); bpy.ops.object.mode_set(mode='OBJECT')
        for o in bpy.context.scene.objects:
            o.select_set(o in (body, rig))
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    if WEIGHTS != 'heat':
        # each shoe is one rigid piece on its foot bone, blended into the shin over a band above the ankle: a shoe split
        # between bones that move apart tears into shards
        for s, o in (('R', 'r'), ('L', 'l')):
            ank = J[o + 'ank']; other = J[('l' if o == 'r' else 'r') + 'ank']
            lo_z, hi_z = ank.z - 0.01 * H, ank.z + 0.035 * H
            for i, v in enumerate(body.data.vertices):
                c = v.co
                if c.z > hi_z or (c - ank).length > (c - other).length:
                    continue
                k = 1.0 if c.z <= lo_z else (hi_z - c.z) / (hi_z - lo_z)
                for g in groups.values():
                    g.remove([i])
                groups[f'foot.{s}'].add([i], k, 'REPLACE')
                if k < 1:
                    groups[f'shin.{s}'].add([i], 1 - k, 'REPLACE')
    # weights smoothed over the surface, then normalised: a seam between two bones bends instead of tearing
    bpy.context.view_layer.objects.active = body
    for o in bpy.context.scene.objects:
        o.select_set(o == body)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.5, repeat=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    if WEIGHTS != 'heat':  # parent_set gave the heat binding its parent and modifier already
        body.parent = rig
        mod = body.modifiers.new('rig', 'ARMATURE'); mod.object = rig
    return rig, {n: n for n in spec if not n.startswith('shoulder')}

def basis(up, side):
    # a turn from two directions: up first, side made square to it
    u = up.normalized(); s = (side - u * side.dot(u)).normalized(); fw = u.cross(s)
    return Matrix((s, u, fw)).transposed().to_quaternion()

def frame_at(role, get):
    a, b, s0, s1 = TRUNK[role]
    if role == 'head':
        # the head's side from its own forward: neck to brow, square to up
        up = get('head') - get('neck1'); fw = get('centerbrow') - get('head')
        return basis(up, fw.cross(up) * -1)
    lo = (get(a[0]) + get(a[1])) / 2 if isinstance(a, tuple) else get(a)
    return basis(get(b) - lo, get(s1) - get(s0))

def retarget(rig, roles, mot, H, seconds=None):
    """keys the rig by the capture, 24 frames a second; roles: bone name → role. returns the frame count"""
    scene = bpy.context.scene; arm = rig.data; pb = rig.pose.bones
    rig.animation_data_clear()
    # the capture: y up (metres of its own size) to blender z up, its front (+z) to -y
    ix = {n: k for k, n in enumerate(mot['joints'])}
    def cap(f, n):
        x, y, z = mot['frames'][f][ix[n]]; return Vector((x, -z, y))
    def capr(n):
        x, y, z = mot['rest'][ix[n]]; return Vector((x, -z, y))
    F = len(mot['frames']); fps = mot['fps']
    scene.render.fps = 24
    out_frames = int(min(F / fps, seconds or 1e9) * 24)
    # the hips' travel, smoothed over a second, taken out so she dances near the spot; the bounce and sway stay
    hip = [cap(f, 'pelvis') for f in range(F)]
    def smooth(f):
        k = range(max(0, f - fps // 2), min(F, f + fps // 2 + 1)); s = Vector()
        for j in k:
            s += hip[j]
        return s / len(k)
    capH = max(cap(0, 'centerbrow').z - min(cap(0, 'foot.L').z, cap(0, 'foot.R').z), 1e-6)
    k = 0.9 * H / capH  # her size over the capture's, eyes to ankles
    frame_rest = {r: frame_at(r, capr) for r in TRUNK}
    order = []  # parents first
    def walk(b):
        order.append(b)
        for c in b.children:
            walk(c)
    for b in arm.bones:
        if b.parent is None:
            walk(b)
    rest = {b.name: b.matrix_local.copy() for b in arm.bones}
    own = {n: (m.to_3x3() @ Vector((0, 1, 0))).normalized() for n, m in rest.items()}
    root = next(n for n, r in roles.items() if r == 'hips')
    for b in pb:
        b.rotation_mode = 'QUATERNION'
    for fo in range(out_frames):
        f = min(F - 1, int(round(fo / 24 * fps)))
        get = lambda j: cap(f, j)
        # each bone's world turn from its rest (a delta), parents first: the trunk and head take the capture's whole turn
        # from its own rest (twist included: their rest shapes differ from hers), a limb takes the capture's direction
        world = {}
        for b in order:
            n = b.name; role = roles.get(n); up = world[b.parent.name] if b.parent else Quaternion()
            if role in TRUNK:
                world[n] = frame_at(role, get) @ frame_rest[role].inverted()
            elif role in LIMB:
                a, c = LIMB[role]; d = cap(f, c) - cap(f, a)
                if role.startswith('foot.'):
                    # a foot turns by the capture's own turn from its rest (a foot at rest stands like hers), never aimed
                    # absolutely: her toe is the mesh's, the capture's toe joint is not on the same line
                    d = (capr(c) - capr(a)).rotation_difference(d) @ own[n]
                # a limb swings from its parent's turned frame, so its twist follows the hips or the chest: the shortest
                # turn from its own rest direction ignored the trunk's turn, and the legs and arms twisted against it
                world[n] = (up @ own[n]).rotation_difference(d.normalized()) @ up
            else:
                world[n] = up
        for b in order:
            n = b.name
            if n not in roles:
                continue  # it rides its parent: its pose stays the rest
            # pose = (parent rest⁻¹ · rest)⁻¹ · (parent world⁻¹ · world), world = delta · rest
            rq = rest[n].to_quaternion(); wq = world[n] @ rq
            if b.parent is None:
                pb[n].rotation_quaternion = rq.inverted() @ wq
            else:
                pr = rest[b.parent.name].to_quaternion(); pw = world[b.parent.name] @ pr
                pb[n].rotation_quaternion = (pr.inverted() @ rq).inverted() @ (pw.inverted() @ wq)
            pb[n].keyframe_insert('rotation_quaternion', frame=fo + 1)
        # the root: the hips at the capture's place, her scale, near the spot
        off = (hip[f] - smooth(f)) * k
        off.z = (hip[f].z - hip[0].z) * k
        pb[root].location = rest[root].to_3x3().inverted() @ off
        pb[root].keyframe_insert('location', frame=fo + 1)
    scene.frame_start, scene.frame_end = 1, out_frames
    return out_frames

def shoot(H, bg, yaw, pitch, out_mp4, engine='eevee', res=768, stills=(), clip=True):
    """the clip in three quarter view, its first frame as <out>.png, each of stills as <out>-<frame>.png"""
    scene = bpy.context.scene
    light(scene, bg)
    cam = camera(scene)
    cam.data.type = 'PERSP'; cam.data.lens = 50
    target = Vector((0, 0, 0.5 * H)); dist = 2.3 * H
    pos = target + Vector((-math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))) * dist
    cam.location = pos; cam.rotation_euler = (target - pos).to_track_quat('-Z', 'Y').to_euler()
    if engine == 'cycles':
        cycles(scene, res, 16)  # a path tracer: about 3 s a frame on a 4090
    elif engine == 'workbench':
        # the viewport's own shading, for a preview: no light is computed
        scene.render.engine = 'BLENDER_WORKBENCH'
        sh = scene.display.shading; sh.light = 'STUDIO'; sh.color_type = 'TEXTURE'
        sh.background_type = 'WORLD'
    else:
        # real time on the gpu: a skinned clip needs no path tracing
        scene.render.engine = 'BLENDER_EEVEE_NEXT'
        scene.eevee.taa_render_samples = 4
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x = scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    for i, fr in enumerate([1, *stills]):
        scene.frame_set(fr)
        scene.render.filepath = out_mp4[:-4] + ('.png' if i == 0 else f'-{fr}.png')
        bpy.ops.render.render(write_still=True)
    if not clip:
        return
    scene.render.image_settings.file_format = 'FFMPEG'; scene.render.ffmpeg.format = 'MPEG4'; scene.render.ffmpeg.codec = 'H264'
    scene.render.ffmpeg.constant_rate_factor = 'HIGH'; scene.render.filepath = out_mp4
    t0 = time.time()
    bpy.ops.render.render(animation=True)
    print(f'clip {scene.frame_end} frames in {time.time() - t0:.1f}s')

def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    mode = argv[0]
    if mode == 'front':
        return front(*argv[1:4])
    if mode == 'learned':
        src, npzf, motf, out_glb, out_mp4 = argv[1:6]; opt = argv[6:]
    elif mode == 'joints':
        src, metaf, kpf, motf, out_glb, out_mp4 = argv[1:7]; opt = argv[7:]
    else:
        raise SystemExit(f'rig.py: no mode {mode} (learned, front, joints)')
    out_glb, out_mp4 = os.path.abspath(out_glb), os.path.abspath(out_mp4)
    bg = opt[0] if len(opt) > 0 else '#8c99aa'
    yaw = math.radians(float(opt[1]) if len(opt) > 1 else 45)
    pitch = math.radians(float(opt[2]) if len(opt) > 2 else 15)
    faces = int(opt[3]) if len(opt) > 3 else 120000
    t0 = time.time()
    body, H, shift = load(src, faces)
    if mode == 'learned':
        rig, roles = rig_learned(body, H, shift, npzf)
    else:
        rig, roles = rig_joints(body, H, json.load(open(metaf)), json.load(open(kpf)))
    t1 = time.time()
    retarget(rig, roles, json.load(open(motf)), H)
    print(f'rig {t1 - t0:.1f}s, bake {time.time() - t1:.1f}s')
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_animations=True, export_image_format='JPEG', export_jpeg_quality=90)
    print('glb', out_glb)
    stills = [int(x) for x in os.environ.get('RIG_STILLS', '').split(',') if x]
    shoot(H, bg, yaw, pitch, out_mp4, os.environ.get('RIG_ENGINE', 'eevee'), 768, stills, os.environ.get('RIG_NO_CLIP') != '1')
    print('mp4', out_mp4)

if __name__ == '__main__':
    main()
