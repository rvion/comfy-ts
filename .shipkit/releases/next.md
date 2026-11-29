---
"LoRA pictures served as octet-stream show in the panel": commit 544bbb9, weight improvement
---
# next (patch): every LoRA picture shows in the panel

## Panel

### LoRA pictures served as octet-stream show in the panel
A LoRA whose picture LoRA Manager serves as `application/octet-stream` (a `.webp` on a Windows box) showed « no preview » in the LoRA picker: the panel kept only bytes labelled `image/*`. It now reads the image from its bytes, so every picture LoRA Manager has shows. A picture that failed while ComfyUI was down is tried again each time the picker opens, instead of staying blank until a page reload.
