"""Generate the scroll dialog artwork in public/scroll (paper fibre, knobs, brocade).

Deterministic: the same seed always writes the same files.
Usage: python3 scripts/generate-scroll-assets.py public/scroll
"""
import math, random, sys
out = sys.argv[1]
T = 400  # paper tile size

# ---------- washi paper: fine grain + soft mottling + long kozo fibres ----------
rng = random.Random(20261208)
fibres = []
for i in range(120):
    x, y = rng.uniform(0, T), rng.uniform(0, T)
    ang = rng.uniform(0, math.pi)
    ln = rng.uniform(26, 130)
    bend = rng.uniform(-0.32, 0.32) * ln
    dx, dy = math.cos(ang) * ln, math.sin(ang) * ln
    cx, cy = x + dx / 2 - math.sin(ang) * bend, y + dy / 2 + math.cos(ang) * bend
    light = rng.random() < 0.7
    op = rng.uniform(0.10, 0.30) if light else rng.uniform(0.06, 0.16)
    w = rng.uniform(0.35, 1.05)
    col = '#fff' if light else '#000'
    xs, ys = [x, cx, x + dx], [y, cy, y + dy]
    offs = {(0, 0)}
    if min(xs) < 0: offs.add((T, 0))
    if max(xs) > T: offs.add((-T, 0))
    if min(ys) < 0: offs.add((0, T))
    if max(ys) > T: offs.add((0, -T))
    if len(offs) == 3: offs.add((sum(o[0] for o in offs), sum(o[1] for o in offs)))
    for ox, oy in sorted(offs):
        fibres.append(
            f'<path d="M{x+ox:.1f} {y+oy:.1f}Q{cx+ox:.1f} {cy+oy:.1f} {x+dx+ox:.1f} {y+dy+oy:.1f}" '
            f'stroke="{col}" stroke-opacity="{op:.2f}" stroke-width="{w:.2f}"/>'
        )
paper = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{T}" height="{T}" viewBox="0 0 {T} {T}">
<defs>
<filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" seed="7" stitchTiles="stitch"/>
<feColorMatrix values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0 0.62"/>
</filter>
<filter id="mottle" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.0125" numOctaves="3" seed="23" stitchTiles="stitch"/>
<feColorMatrix values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0 0.42"/>
</filter>
<filter id="soft"><feGaussianBlur stdDeviation="0.35"/></filter>
</defs>
<rect width="{T}" height="{T}" filter="url(#mottle)"/>
<rect width="{T}" height="{T}" filter="url(#grain)"/>
<g fill="none" stroke-linecap="round" filter="url(#soft)">
{chr(10).join(fibres)}
</g>
</svg>
'''
open(f'{out}/paper-fiber.svg', 'w').write(paper)

# ---------- turned wooden end knob (jiku) ----------
def knob(mirror):
    g_open = '<g transform="translate(38 0) scale(-1 1)">' if mirror else '<g>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="38" height="30" viewBox="0 0 38 30">
<defs>
<linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#5d3920"/><stop offset="0.14" stop-color="#c79763"/>
<stop offset="0.3" stop-color="#99653a"/><stop offset="0.62" stop-color="#5a371d"/>
<stop offset="1" stop-color="#1e1008"/>
</linearGradient>
<linearGradient id="brass" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#7a5a1c"/><stop offset="0.18" stop-color="#f8e2a0"/>
<stop offset="0.42" stop-color="#c79a3c"/><stop offset="0.78" stop-color="#7d5a1a"/>
<stop offset="1" stop-color="#33240a"/>
</linearGradient>
<linearGradient id="tip" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#000" stop-opacity="0.45"/><stop offset="0.45" stop-color="#000" stop-opacity="0"/>
</linearGradient>
<linearGradient id="socket" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.62"/>
</linearGradient>
<filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.03 0.62" numOctaves="3" seed="5"/>
<feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.05  0 0 0 0 0.02  1 1 1 0 -1.05"/>
</filter>
<filter id="blur"><feGaussianBlur stdDeviation="0.8"/></filter>
<path id="bulb" d="M23.4 5.2C20 2.4 15.4 2.2 11.6 2.9C5.4 4.1 1.4 9 1.4 15C1.4 21 5.4 25.9 11.6 27.1C15.4 27.8 20 27.6 23.4 24.8Z"/>
<clipPath id="bulbClip"><use href="#bulb"/></clipPath>
</defs>
{g_open}
<rect x="27" y="8.2" width="11" height="13.6" fill="url(#wood)"/>
<rect x="27" y="8.2" width="11" height="13.6" fill="url(#socket)"/>
<use href="#bulb" fill="url(#wood)"/>
<g clip-path="url(#bulbClip)">
<rect width="38" height="30" filter="url(#grain)"/>
<rect width="38" height="30" fill="url(#tip)"/>
<ellipse cx="12.5" cy="6.6" rx="7.2" ry="1.7" fill="#fff" fill-opacity="0.55" filter="url(#blur)"/>
</g>
<rect x="22.6" y="4" width="5" height="22" rx="1.3" fill="url(#brass)"/>
<rect x="22.6" y="4" width="0.9" height="22" fill="#000" fill-opacity="0.26"/>
<rect x="26.7" y="4" width="0.9" height="22" fill="#000" fill-opacity="0.36"/>
</g>
</svg>
'''
open(f'{out}/knob-left.svg', 'w').write(knob(False))
open(f'{out}/knob-right.svg', 'w').write(knob(True))

# ---------- brocade (asanoha / hemp-leaf weave) for the silk side borders ----------
W = 24.0
H = W * math.sqrt(3)
def line(a, b):
    return f'M{a[0]:.2f} {a[1]:.2f}L{b[0]:.2f} {b[1]:.2f}'
segs = []
def tri(p, q, r):
    c = ((p[0]+q[0]+r[0])/3, (p[1]+q[1]+r[1])/3)
    segs.extend([line(p, q), line(q, r), line(r, p), line(p, c), line(q, c), line(r, c)])
for ox, oy in [(0, 0), (-W/2, H/2), (W/2, H/2), (0, H), (-W/2, -H/2), (W/2, -H/2)]:
    a, b, c = (ox, oy), (ox + W, oy), (ox + W/2, oy + H/2)
    d = (ox + W/2, oy - H/2)
    tri(a, b, c); tri(a, b, d)
brocade = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W:.0f}" height="{H:.3f}" viewBox="0 0 {W:.0f} {H:.3f}">
<path d="{''.join(dict.fromkeys(segs))}" fill="none" stroke="#f0d28a" stroke-opacity="0.5" stroke-width="0.7" stroke-linecap="round"/>
</svg>
'''
open(f'{out}/brocade.svg', 'w').write(brocade)
