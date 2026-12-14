"""Generates the demo artwork used by `npm run seed` (abstract editorial illustrations, no photos / no text except ad labels).
Usage: python3 seed-assets/generate.py   (needs Pillow + numpy). The generated files are already included in the zip."""
import json, hashlib, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'public')
PAL = {  # three colours per category: deep, mid, light accent
 'national': ('#0b2a55', '#1d5fa8', '#f4a261'), 'international': ('#053b50', '#177e89', '#ffd166'), 'politics': ('#3d0c1f', '#8c2f39', '#e9c46a'),
 'business': ('#0b3d2e', '#1b8a5a', '#f2cc8f'), 'technology': ('#1b1464', '#4f46e5', '#22d3ee'), 'science': ('#2a0a4a', '#7b2cbf', '#5eead4'),
 'sports': ('#7a1f0b', '#e4572e', '#ffd23f'), 'entertainment': ('#4a0a3a', '#c026d3', '#fca5a5'), 'health': ('#064e3b', '#10b981', '#bae6fd'),
 'education': ('#7c2d12', '#d97706', '#93c5fd'), 'lifestyle': ('#831843', '#ec4899', '#fde68a'), 'opinion': ('#1e293b', '#475569', '#fbbf24')}
def hx(c): return np.array([int(c[i:i+2], 16) for i in (1, 3, 5)], dtype=np.float32)
def rng_for(s): return np.random.default_rng(int(hashlib.md5(s.encode()).hexdigest()[:8], 16))
def blob(w, h, cx, cy, r, col, strength):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); d = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r)
    return np.exp(-d)[..., None] * col[None, None, :] * strength, np.exp(-d)[..., None] * strength
def render(name, pal, w, h):
    r = rng_for(name); deep, mid, light = (hx(c) for c in PAL[pal]); y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    ang = r.uniform(0.2, 1.2); t = ((x / w) * math.cos(ang) + (y / h) * math.sin(ang)); t = (t - t.min()) / (t.max() - t.min())
    img = deep[None, None, :] * (1 - t[..., None]) + mid[None, None, :] * t[..., None]
    for _ in range(int(r.integers(3, 6))):  # soft glowing orbs
        col = light if r.random() < .45 else mid * 1.3; c, a = blob(w, h, r.uniform(0, w), r.uniform(0, h), r.uniform(.15, .45) * max(w, h) * .6, col, r.uniform(.35, .85)); img = img * (1 - a * .6) + c
    base = Image.fromarray(np.clip(img, 0, 255).astype('uint8')).convert('RGBA'); ov = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(ov); style = int(r.integers(0, 4)); S = min(w, h)
    lc = tuple(int(v) for v in light)
    if style == 0:  # concentric rings
        cx, cy = r.uniform(.2, .8) * w, r.uniform(.2, .8) * h
        for k in range(1, 9): rad = k * S * .13; d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=lc + (int(70 - k * 6),), width=max(1, int(S / 260)))
    elif style == 1:  # diagonal bands
        for k in range(-6, 14): off = k * S * .16; d.polygon([(off, 0), (off + S * .06, 0), (off + S * .06 - h * .5, h), (off - h * .5, h)], fill=lc + (int(r.integers(14, 42)),))
    elif style == 2:  # dot grid
        step = max(10, int(S / 22))
        for gx in range(step, w, step):
            for gy in range(step, h, step):
                if r.random() < .55: rr = step * .12 * r.uniform(.5, 1.6); d.ellipse([gx - rr, gy - rr, gx + rr, gy + rr], fill=lc + (int(r.integers(30, 90)),))
    else:  # flowing wave lines
        fq = r.uniform(1.2, 2.4); amp = S * r.uniform(.07, .13)
        for k in range(16):
            ph = k * .32; pts = [(px, h * (.12 + k * .052) + math.sin(px / w * math.pi * fq + ph) * amp + math.sin(px / w * math.pi * fq * 2.1 + ph * 1.7) * amp * .3) for px in range(0, w + 8, 6)]; d.line(pts, fill=lc + (int(40 + k * 3),), width=max(2, int(S / 240)))
    ov = ov.filter(ImageFilter.GaussianBlur(radius=max(.4, S / 900))); out = Image.alpha_composite(base, ov).convert('RGB'); a = np.asarray(out, dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); v = 1 - .35 * (((xx / w - .5) ** 2 + (yy / h - .5) ** 2) * 1.6)[..., None]  # vignette + film grain
    a = a * v + r.normal(0, 2.4, a.shape).astype(np.float32); return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))
def font(sz, bold=True):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        if os.path.exists(p): return ImageFont.truetype(p, sz)
    return ImageFont.load_default()
for e in json.load(open(os.path.join(HERE, 'manifest.json'))):
    d = os.path.join(OUT, e['kind']); os.makedirs(d, exist_ok=True); w, h = e['w'], e['h']; im = render(e['name'], e['palette'], w, h); dr = ImageDraw.Draw(im)
    if e['kind'] == 'authors':
        m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).ellipse([0, 0, w, h], fill=255); f = font(150); bb = dr.textbbox((0, 0), e['initials'], font=f); dr.text(((w - (bb[2] - bb[0])) / 2 - bb[0], (h - (bb[3] - bb[1])) / 2 - bb[1]), e['initials'], font=f, fill=(255, 255, 255)); path = os.path.join(d, e['name'] + '.jpg'); im.save(path, quality=88)
    elif e['kind'] == 'ads':
        f1, f2 = font(max(11, h // 9)), font(max(14, h // 5)); dr.text((14, 8), 'ADVERTISEMENT', font=f1, fill=(255, 255, 255, 200)); dr.text((14, h * .38), 'Your ad here  ·  ' + e['label'], font=f2, fill=(255, 255, 255)); path = os.path.join(d, e['name'] + '.jpg'); im.save(path, quality=86)
    else: path = os.path.join(d, e['name'] + '.jpg'); im.save(path, quality=80, optimize=True, progressive=True)
print('generated', sum(len(f) for _, _, f in os.walk(OUT)), 'files')
