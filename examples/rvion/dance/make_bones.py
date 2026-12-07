# part of the Make-It-Animatable install (mia-install.ps1): the Mixamo bone hierarchy the rigger reads its kinematic
# tree from, since its own template sits in a gated dataset
# blender -b --python make_bones.py -- <its checkout>/data/Mixamo; only the parents matter to its build_skeleton
import bpy, sys, os
from mathutils import Vector
out = sys.argv[sys.argv.index('--') + 1]
P = 'mixamorig:'
tree = [('Hips', None, (0, 0, 1.0)), ('Spine', 'Hips', (0, 0, 1.1)), ('Spine1', 'Spine', (0, 0, 1.2)), ('Spine2', 'Spine1', (0, 0, 1.3)),
        ('Neck', 'Spine2', (0, 0, 1.45)), ('Head', 'Neck', (0, 0, 1.55))]
for S, x in (('Left', 1), ('Right', -1)):
    tree += [(S + 'Shoulder', 'Spine2', (0.05 * x, 0, 1.4)), (S + 'Arm', S + 'Shoulder', (0.15 * x, 0, 1.4)),
             (S + 'ForeArm', S + 'Arm', (0.4 * x, 0, 1.4)), (S + 'Hand', S + 'ForeArm', (0.65 * x, 0, 1.4))]
    for k, f in enumerate(('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')):
        par = S + 'Hand'
        for j in (1, 2, 3):
            tree.append((f'{S}Hand{f}{j}', par, ((0.72 + 0.03 * j) * x, 0.02 * (k - 2), 1.4))); par = f'{S}Hand{f}{j}'
    tree += [(S + 'UpLeg', 'Hips', (0.1 * x, 0, 0.95)), (S + 'Leg', S + 'UpLeg', (0.1 * x, 0, 0.5)),
             (S + 'Foot', S + 'Leg', (0.1 * x, 0, 0.1)), (S + 'ToeBase', S + 'Foot', (0.1 * x, -0.12, 0.02))]
extra = [('LRabbitEar2', 'Head', (0.05, 0, 1.8)), ('RRabbitEar2', 'Head', (-0.05, 0, 1.8))]
par = 'Hips'
for j in range(1, 6):
    extra.append((f'FoxTail{j}', par, (0, 0.1 * j, 0.95))); par = f'FoxTail{j}'

def write(bones, path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm = bpy.data.armatures.new('Armature'); o = bpy.data.objects.new('Armature', arm); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT')
    for n, p, h in bones:
        b = arm.edit_bones.new(P + n); b.head = Vector(h); b.tail = Vector(h) + Vector((0, 0, 0.05))
    for n, p, h in bones:
        if p: arm.edit_bones[P + n].parent = arm.edit_bones[P + p]
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.export_scene.fbx(filepath=path, use_selection=False, add_leaf_bones=False)
    print('wrote', path, len(bones))

os.makedirs(out, exist_ok=True)
write(tree, os.path.join(out, 'bones.fbx'))
write(tree + extra, os.path.join(out, 'bones_vroid.fbx'))
