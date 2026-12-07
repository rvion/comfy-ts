# Make-It-Animatable (jasongzy, CVPR 2025, MIT) on one glb, no UI: a Mixamo skeleton and skin weights predicted from the mesh
# <the python of its env> mia_run.py <its checkout> <in.glb> <out.npz>
# the npz: verts (the glb's own space, y up), head and tail of each joint (same space), bw (a row a vertex, a column a
# bone), names, parents ('' for the root)
import os, sys, time
import numpy as np
import torch

mia, src, out = sys.argv[1], os.path.abspath(sys.argv[2]), os.path.abspath(sys.argv[3])
sys.argv = sys.argv[:1]
os.chdir(mia); sys.path.insert(0, mia)  # its app reads its weights and its bone template by relative paths
import app

t0 = time.time()
app.init_models()
for g in ('state', 'output_joints_coarse', 'output_normed_input', 'output_sample', 'output_joints', 'output_bw', 'output_rest_lbs'):
    setattr(app, g, g)  # the gradio components the steps key their answers by; no UI is built
app.gr.Info = app.gr.Warning = lambda *a, **k: print(*a, flush=True)
print(f'models loaded in {time.time() - t0:.1f}s', flush=True)
t1 = time.time()
db = app.DB()
app.prepare_input(src, db=db)
verts = np.array(db.mesh.vertices, dtype=np.float32)
app.preprocess(db)
app.infer(False, db)
app.vis(True, 'LeftArm', False, db)
inv = db.global_transform.inverse()
head = inv.transform_points(torch.from_numpy(db.joints).float().unsqueeze(0)).squeeze(0).numpy()
tail = inv.transform_points(torch.from_numpy(db.joints_tail).float().unsqueeze(0)).squeeze(0).numpy()
names = [n for n, _ in sorted(dict(app.bones_idx_dict_joints).items(), key=lambda kv: kv[1])]
tree = app.KINEMATIC_TREE_ADD if app.joints_additional else app.KINEMATIC_TREE
parents = [names[p] if p is not None and p >= 0 else '' for p in tree.parent_indices]
bw = np.asarray(db.bw, dtype=np.float32)
np.savez_compressed(out, verts=verts, head=head, tail=tail, bw=bw, names=np.array(names), parents=np.array(parents))
print(f'{out}: {len(verts)} verts, {len(names)} bones, {time.time() - t1:.1f}s', flush=True)
