"""Makes the light copies of the pictures the website shows (public/vpark/web/*.webp) from the originals next to them.

Run from the repo root after changing a picture:  python tools/images/web_images.py   (needs Pillow)
The originals stay: they are the reference the 3D work is matched to.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / 'public' / 'vpark'
OUT = ROOT / 'web'
EXTERIOR = ['aerial-front-dusk', 'swimming-pool', 'porch', 'rooftop']
AMENITIES = ['gymnasium', 'yoga-pilates-studio', 'kids-play-area', 'indoor-games', 'multipurpose-hall', 'senior-wellness-hub']
JOBS = (
    [(ROOT / 'renders/exterior' / f'{n}.jpg', n, 900, 78) for n in EXTERIOR]
    + [(ROOT / 'renders/amenities' / f'{n}.png', n, 900, 82) for n in AMENITIES]
    + [(ROOT / 'thumbs' / f'{n}.jpg', f'thumb-{n}', 800, 80) for n in ('1rk', '2bhk')]
)

OUT.mkdir(exist_ok=True)
before = after = 0
for src, name, width, quality in JOBS:
    im = Image.open(src).convert('RGB')
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    out = OUT / f'{name}.webp'
    im.save(out, 'WEBP', quality=quality, method=6)
    before += src.stat().st_size
    after += out.stat().st_size
    print(f'{out.name:28} {src.stat().st_size // 1024:4} KB -> {out.stat().st_size // 1024:3} KB')
print(f'total {before // 1024} KB -> {after // 1024} KB')
