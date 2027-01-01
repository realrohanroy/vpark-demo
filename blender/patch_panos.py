"""Blends strips from `build_2bhk.py --patches` into finished panoramas.

python blender/patch_panos.py patches.json <strip folder> <panorama folder> <output folder>
Strips are rendered with the strip at the image centre, so this rolls them back into place and feathers the sides.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

patches, strips, src, out = sys.argv[1:5]
os.makedirs(out, exist_ok=True)
for spot, items in json.load(open(patches, encoding='utf-8')).items():
    im = np.asarray(Image.open(f'{src}/{spot}.jpg').convert('RGB')).astype(np.float32)
    W = im.shape[1]
    deg = (np.arange(W) + 0.5) / W * 360 - 180
    for i, (yaw, half) in enumerate(items):
        strip = np.asarray(Image.open(f'{strips}/{spot}-{i}.jpg').convert('RGB')).astype(np.float32)
        a = np.clip((half - 0.5 - np.abs(deg)) / 3.5, 0, 1)   # 0.5 deg off the edge, 3.5 deg of feather
        a = (a * a * (3 - 2 * a))[None, :, None]
        shift = round(yaw / 360 * W)
        im = np.roll(np.roll(im, -shift, 1) * (1 - a) + strip * a, shift, 1)
    Image.fromarray(im.round().clip(0, 255).astype(np.uint8)).save(f'{out}/{spot}.jpg', quality=88)
    print(spot, 'patched')
