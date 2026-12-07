# Make-It-Animatable on a Windows box with an NVIDIA card, conda and Blender: its checkout, a python env of its own, its weights
# powershell -File mia-install.ps1 [-Root D:\rvn-3d\mia] [-PyEnv C:\rvn-mia\env] [-Blender <blender.exe>]   (make_bones.py beside it)
# then, for dance.ts: MIA_PY=<PyEnv>\python.exe  MIA_DIR=<Root>\Make-It-Animatable
param(
   [string]$Root = 'D:\rvn-3d\mia',
   [string]$PyEnv = 'C:\rvn-mia\env',
   [string]$Blender = 'C:\rvn-3d\blender\blender-4.2.9-windows-x64\blender.exe',
   [string]$Conda = "$env:USERPROFILE\miniconda3\condabin\conda.bat"
)
$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force $Root | Out-Null
Set-Location $Root
if (-not (Test-Path "$Root\Make-It-Animatable")) { git clone https://github.com/jasongzy/Make-It-Animatable --recursive --single-branch }
Set-Location "$Root\Make-It-Animatable"
if (-not (Test-Path "$PyEnv\python.exe")) { & $Conda create -y -p $PyEnv python=3.11 }
$py = "$PyEnv\python.exe"
& $py -m pip install --upgrade pip
& $py -m pip install torch==2.1.2 torchvision==0.16.2 --index-url https://download.pytorch.org/whl/cu121
& $py -m pip install torch-cluster -f https://data.pyg.org/whl/torch-2.1.2+cu121.html
& $py -m pip install pytorch3d==0.7.7+pt2.1.2cu121 --extra-index-url https://miropsota.github.io/torch_packages_builder
& $py -m pip install einops timm PyMCubes bpy==4.3.0 "numpy~=1.26.4" plyfile potpourri3d shapely trimesh tqdm matplotlib huggingface_hub "gradio>=5.25.0" spaces
& "$PyEnv\Scripts\hf.exe" download jasongzy/Make-It-Animatable --include 'output/best/new/**' --local-dir .
& $Blender -b --python "$PSScriptRoot\make_bones.py" -- "$Root\Make-It-Animatable\data\Mixamo"
& $py -c "import torch, pytorch3d, torch_cluster, bpy; print('MIA-OK', torch.__version__, torch.cuda.is_available(), bpy.app.version_string)"
