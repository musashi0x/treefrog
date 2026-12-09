"""Generate the ink-wash page backdrop artwork in public/backdrop.

Every file is a silhouette used as a CSS mask, so the themes colour it; only the
alpha channel matters. Ridges, treeline and mist tile horizontally without a seam.

Deterministic: the same seed always writes the same files.
Usage: python3 scripts/generate-backdrop-assets.py public/backdrop
"""
import math, random, sys

out = sys.argv[1]


def write(name, svg):
    with open(f'{out}/{name}', 'w') as fh:
        fh.write(svg)


# ---------- mountain ridges: sharp peaks, dense ink on top fading into mist below ----------
def ridge(name, seed, width, height, peak, harmonics, wobble, noise_seed):
    rng = random.Random(seed)
    waves = [(k, amp, rng.uniform(0, math.pi), sharp) for k, amp, sharp in harmonics]
    step = 10
    xs = list(range(0, width + step, step))
    ys = []
    for x in xs[:-1]:
        h = 0.0
        for k, amp, phase, sharp in waves:
            # 1 - |sin| has a crease at every crest, which reads as a mountain peak.
            h += amp * (1 - abs(math.sin(math.pi * k * x / width + phase))) ** sharp
        ys.append(h + rng.uniform(-wobble, wobble))
    ys.append(ys[0])  # the tile ends where it began
    top = max(ys)
    scale = peak / top
    pts = [(x, height - y * scale) for x, y in zip(xs, ys)]
    crest = min(y for _, y in pts)
    # Overdraw past both edges so the brushed edge has ink to pull from at the seam.
    bleed = 6
    pts = [(x - width, y) for x, y in pts[-bleed - 1:-1]] + pts + [(x + width, y) for x, y in pts[1:bleed + 1]]
    d = f'M{pts[0][0]} {height}' + ''.join(f'L{x} {y:.1f}' for x, y in pts) + f'L{pts[-1][0]} {height}Z'
    write(name, f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">
<defs>
<linearGradient id="wash" gradientUnits="userSpaceOnUse" x1="0" y1="{crest:.0f}" x2="0" y2="{height}">
<stop offset="0" stop-opacity="1"/>
<stop offset="0.32" stop-opacity="0.78"/>
<stop offset="0.7" stop-opacity="0.3"/>
<stop offset="1" stop-opacity="0.04"/>
</linearGradient>
<filter id="ink" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency="0.011 0.028" numOctaves="3" seed="{noise_seed}" stitchTiles="stitch" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="16" xChannelSelector="R" yChannelSelector="G" result="edge"/>
<feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.7 0 0 0 -0.2" result="pool"/>
<feComposite in="edge" in2="pool" operator="arithmetic" k1="0.5" k2="0.5" k3="0" k4="0"/>
</filter>
</defs>
<path d="{d}" fill="url(#wash)" filter="url(#ink)"/>
</svg>
''')


ridge('ridge-far.svg', 411, 1600, 400, 330,
      [(2, 1.0, 1.5), (3, 0.62, 1.7), (7, 0.26, 1.3), (13, 0.1, 1.0)], 0.012, 5)
ridge('ridge-near.svg', 977, 1600, 300, 235,
      [(3, 1.0, 1.25), (5, 0.5, 1.5), (11, 0.2, 1.2), (19, 0.08, 1.0)], 0.014, 12)

# ---------- cedar treeline: a hand-cut row of conifers in front of the ridges ----------
TW, TH = 1200, 170
rng = random.Random(5150)
trees = []
x = 0.0
while x < TW:
    h = rng.uniform(34, 104) if rng.random() < 0.8 else rng.uniform(112, 156)
    w = h * rng.uniform(0.3, 0.5)
    lean = rng.uniform(-0.05, 0.05) * h
    tiers = 3 if h < 80 else rng.choice([4, 5])
    base = TH - rng.uniform(10, 26)
    left, right = [], []
    for t in range(tiers):
        # Each tier flares out then tucks back under the one above it.
        y_low = base - h * t / tiers * 0.86
        y_high = base - h * (t + 1) / tiers * 0.86
        half = (w / 2) * (1 - t / (tiers + 0.6))
        tuck = half * rng.uniform(0.38, 0.52)
        cx = x + lean * t / tiers
        left += [(cx - half, y_low), (cx - tuck, y_high)]
        right += [(cx + half, y_low), (cx + tuck, y_high)]
    tip = (x + lean, base - h)
    outline = left + [tip] + right[::-1]
    for ox in (0, TW) if x < 90 else ((0, -TW) if x > TW - 90 else (0,)):
        trees.append('M' + 'L'.join(f'{px + ox:.1f} {py:.1f}' for px, py in outline) + 'Z')
    x += w * rng.uniform(0.35, 1.25)
write('treeline.svg', f'''<svg xmlns="http://www.w3.org/2000/svg" width="{TW}" height="{TH}" viewBox="0 0 {TW} {TH}">
<defs>
<linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-opacity="0.62"/>
<stop offset="0.55" stop-opacity="0.9"/>
<stop offset="1" stop-opacity="1"/>
</linearGradient>
<filter id="ink" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency="0.05 0.03" numOctaves="2" seed="9" stitchTiles="stitch" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G"/>
</filter>
</defs>
<path d="{''.join(trees)}M-20 {TH - 22}H{TW + 20}V{TH}H-20Z" fill="url(#wash)" filter="url(#ink)"/>
</svg>
''')

# ---------- kasumi: the stepped bands of mist drawn across ukiyo-e landscapes ----------
MW, MH = 1800, 300
rng = random.Random(88)
bars = []
BAR = 26
cx = 60.0
while cx < MW:
    rows = rng.choice([3, 3, 4, 5])
    y0 = rng.uniform(10, MH - rows * BAR - 10)
    x0 = cx
    longest = 0.0
    for r in range(rows):
        length = rng.uniform(240, 640)
        shift = rng.uniform(-120, 150)
        bx = x0 + shift
        longest = max(longest, bx + length - cx)
        for ox in ((0, -MW) if bx + length > MW else ((0, MW) if bx < 0 else (0,))):
            bars.append(f'<rect x="{bx + ox:.0f}" y="{y0 + r * BAR:.0f}" width="{length:.0f}" height="{BAR}" rx="{BAR / 2}"/>')
    cx += longest + rng.uniform(120, 340)
write('mist.svg', f'''<svg xmlns="http://www.w3.org/2000/svg" width="{MW}" height="{MH}" viewBox="0 0 {MW} {MH}">
{''.join(bars)}
</svg>
''')

# ---------- a single leaf: blade with a slit for the midrib, short stem ----------
write('leaf.svg', '''<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
<path fill-rule="evenodd" d="M20 1.5C29.5 9 31.5 23 20.6 34.2L21 39h-2l.4-4.8C8.5 23 10.500 9 20 1.500ZM20 9l-.7 20h1.400Z"/>
</svg>
''')
print('wrote ridge-far.svg ridge-near.svg treeline.svg mist.svg leaf.svg to', out)
