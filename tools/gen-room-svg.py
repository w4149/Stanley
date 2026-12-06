# -*- coding: utf-8 -*-
"""生成房间中「土埋 RTX」与「半埋石板人行道」两处 SVG，并写入共用房间组件 roomScene.ts。
（房间场景已抽成共享 JS 组件，只需改这一处，三张模块页自动同步。）

- RTX：按用户要求改回早期版本——矩形三风扇显卡（无文字）+ 深棕土堆，约一半埋土（显卡下移 6px、土堆上缘抬高 8px）；
- 石板：四块长条石板按约 75 度斜向铺在深褐土床上，边缘被碎土掩埋（保持现状，不再调整）。

土的画法要点（仅针对石板）：颗粒细密且颜色接近底色（不能有大块亮斑）、
底边用斑驳接触阴影 + 向外递减的散沙过渡，不能出现笔直的剪影边。
"""
from pathlib import Path
import math
import random

ROOT = Path(r'D:\Projects\ESP32S3-Button-WiFi\web\modules')
FILES = ['roomScene.ts']

ZEB_SOIL = ('M8 112 Q22 96 42 92 Q60 86 78 90 Q98 84 118 88 Q140 84 160 90 '
            'Q182 86 202 92 Q228 96 246 108 C254 116 258 128 258 140 '
            'Q244 144 228 140 Q208 146 188 140 Q166 145 146 140 Q124 146 104 140 '
            'Q82 145 62 140 Q40 145 22 140 Q10 138 6 130 Q4 120 8 112 Z')


def clods(rng, count, xr, ytop, ybot, colors, rmin, rmax, opmin=.28, opmax=.72):
    """细小、压扁、颜色接近底色的不规则碎土块（避免大块亮斑）。"""
    out = []
    for _ in range(count):
        x = rng.uniform(*xr)
        y = rng.uniform(ytop(x), ybot)
        r = rng.uniform(rmin, rmax)
        c = rng.choice(colors)
        op = rng.uniform(opmin, opmax)
        n = rng.choice((3, 4, 5))
        pts = []
        for k in range(n):
            a = 2 * math.pi * k / n + rng.uniform(-.5, .5)
            rr = r * rng.uniform(.6, 1.15)
            pts.append(f'{x + math.cos(a) * rr:.1f},{y + math.sin(a) * rr * .55:.1f}')
        out.append(f'<polygon points="{" ".join(pts)}" fill="{c}" opacity="{op:.2f}"/>')
    return out


def dust(rng, xr, yc, spread, count, colors, rmin=.35, rmax=1.1):
    """底边向外递减的细散沙，形成与地面的自然过渡。"""
    out = []
    for _ in range(count):
        x = rng.uniform(*xr)
        y = yc + rng.gauss(0, spread / 2.2)
        d = abs(y - yc) / spread
        if d >= 1:
            continue
        r = rng.uniform(rmin, rmax)
        c = rng.choice(colors)
        op = rng.uniform(.15, .5) * (1 - d)
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{c}" opacity="{op:.2f}"/>')
    return ''.join(out)


def ground_shadow(rng, cx, cy, rx, count=9):
    """斑驳的接触阴影，取代笔直的椭圆阴影线。"""
    out = []
    for i in range(count):
        x = cx - rx + (2 * rx) * i / (count - 1) + rng.uniform(-11, 11)
        rxx = rng.uniform(14, 30)
        ryy = rng.uniform(1.5, 3)
        op = rng.uniform(.03, .09)
        out.append(f'<ellipse cx="{x:.1f}" cy="{cy + rng.uniform(-3, 3):.1f}" '
                   f'rx="{rxx:.1f}" ry="{ryy:.1f}" fill="rgba(0,0,0,{op:.2f})"/>')
    return ''.join(out)


# --------------------------------------------------------------- 土埋 RTX
# 按用户要求恢复早期版本：矩形三风扇显卡（无文字）+ 深棕土堆。
GPU = '''  <div class="buried-gpu" title="一堆土埋着一个 RTX 4090">
    <svg viewBox="0 0 240 120" aria-hidden="true">
      <ellipse cx="120" cy="112" rx="110" ry="6" fill="rgba(0,0,0,.22)"/>
      <g transform="translate(56,24) rotate(-9)">
        <rect x="0" y="0" width="126" height="46" rx="4" fill="#27272c"/>
        <rect x="0" y="0" width="126" height="6" fill="#3a3a42"/>
        <circle cx="27" cy="24" r="16" fill="#151518" stroke="#4a4a52" stroke-width="2"/>
        <circle cx="63" cy="24" r="16" fill="#151518" stroke="#4a4a52" stroke-width="2"/>
        <circle cx="99" cy="24" r="16" fill="#151518" stroke="#4a4a52" stroke-width="2"/>
        <path d="M27 10 v28 M11 24 h32 M63 10 v28 M47 24 h32 M99 10 v28 M83 24 h32" stroke="#303038" stroke-width="2"/>
        <rect x="4" y="46" width="78" height="7" fill="#b89236"/>
      </g>
      <path d="M4 108 Q38 44 84 62 Q120 30 158 58 Q202 36 236 108 Z" fill="#4a3d31"/>
      <path d="M4 108 Q38 44 84 62 Q120 30 158 58 Q202 36 236 108 Z" fill="none" stroke="#5b4c3d" stroke-width="2"/>
      <path d="M18 98 q26-30 52-26 M148 94 q26-24 56-18" stroke="#6a5846" stroke-width="3" fill="none" opacity=".7"/>
    </svg>
  </div>'''


# --------------------------------------------------- 半埋石板人行道
mud = ['#6b4528', '#543520', '#422914', '#7a5333', '#321e0e', '#8a5d38', '#5c3c22', '#744b2d']
slabs, grains, shadows, edge_mud = [], [], [], []
rng2 = random.Random(19840929)
speck = ['#dfe6e6', '#eef2f1', '#798486', '#9aa5a7', '#c6cecf']

for (x0, y0, yfar) in [(16, 136, 96), (68, 134, 92), (120, 137, 98), (172, 133, 94)]:
    dx, wn, wf = 11, 46, 30
    farL, farR, nearL, nearR = x0 + dx, x0 + dx + wf, x0, x0 + wn
    shadows.append(f'<ellipse cx="{x0 + wn / 2:.0f}" cy="{y0 + 3}" rx="{wn * .65:.0f}" ry="3" fill="rgba(0,0,0,.24)"/>')
    slabs.append(f'''
      <g>
        <path d="M{nearR} {y0} L{farR} {yfar} L{farR + 5} {yfar + 5} L{nearR + 5} {y0 + 5} Z" fill="#5d6769" stroke="#4b5557" stroke-width=".8"/>
        <path d="M{nearL} {y0} L{nearR} {y0} L{farR} {yfar} L{farL} {yfar} Z" fill="url(#slabFace)" stroke="#5c6668" stroke-width="1.4"/>
        <path d="M{nearL} {y0} L{nearR} {y0} L{nearR} {y0 + 3} L{nearL} {y0 + 3} Z" fill="#5f696b"/>
        <path d="M{nearL + 1.5} {y0 - 2} L{farL + 1.5} {yfar + 2}" stroke="#cbd3d4" stroke-width="1.4" opacity=".5"/>
        <path d="M{nearR - 1.5} {y0 - 2} L{farR - 1.5} {yfar + 2}" stroke="#687274" stroke-width="1" opacity=".55"/>
      </g>''')
    for _ in range(20):
        t = rng2.uniform(.05, .95)
        u = rng2.uniform(.05, .95)
        w = wf + (wn - wf) * t
        xl = farL + (nearL - farL) * t
        x = xl + u * w
        y = yfar + (y0 - yfar) * t
        r = rng2.uniform(.5, 1.5)
        c = rng2.choice(speck)
        grains.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{c}" opacity="{rng2.uniform(.4, .85):.2f}"/>')
    for _ in range(12):
        t = rng2.uniform(.05, .98)
        w = wf + (wn - wf) * t
        xl = farL + (nearL - farL) * t
        y = yfar + (y0 - yfar) * t
        side = rng2.choice([0, 1])
        x = xl + rng2.uniform(-1, 1.5) if side == 0 else xl + w + rng2.uniform(-1.5, 1)
        r = rng2.uniform(.9, 2.4)
        edge_mud.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{rng2.choice(mud)}" opacity="{rng2.uniform(.65, .95):.2f}"/>')


def soil_top(x):
    return 88 + 52 * abs((x - 130) / 128) ** 1.7


edge_clods = clods(rng2, 140, (8, 254), soil_top, 141, mud, .5, 2.4)
cover = clods(rng2, 70, (10, 250), lambda x: 132, 143, mud, .5, 2.0, .35, .8)
zeb_dust = dust(rng2, (0, 260), 142, 16, 150, mud)

ZEBRA = f'''  <!-- 四块浅灰蓝石板：按 75 度斜向平躺、半埋在深褐松散泥土里 -->
  <div class="floor-zebra" title="平躺在地上、斜向墙边的四块石板斑马线" aria-hidden="true">
    <svg viewBox="0 0 260 160">
      <defs>
        <linearGradient id="zebraMud" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#8a5e3a"/><stop offset=".4" stop-color="#6b4528"/>
          <stop offset=".75" stop-color="#4d3019"/><stop offset="1" stop-color="#35200f"/>
        </linearGradient>
        <linearGradient id="slabFace" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#c4cccd"/><stop offset="1" stop-color="#9aa5a7"/>
        </linearGradient>
        <filter id="mudGrain" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="4" seed="11" result="n"/>
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.18  0 0 0 0 0.10  0 0 0 0 0.04  0 0 0 0.75 -0.25"/>
          <feComposite in2="SourceGraphic" operator="in"/>
        </filter>
      </defs>
      {ground_shadow(rng2, 130, 143, 122)}
      <path d="{ZEB_SOIL}" fill="url(#zebraMud)"/>
      <path d="{ZEB_SOIL}" fill="#000" filter="url(#mudGrain)" opacity=".65"/>
      <g>{''.join(edge_clods)}</g>
      <g>{''.join(shadows)}</g>
      {''.join(slabs)}
      <g>{''.join(grains)}</g>
      <path d="M12 141 C34 137 54 139 74 136 C96 134 114 139 134 135 C156 133 176 138 196 134 C220 132 240 137 258 141 Z" fill="#3d2714" opacity=".75"/>
      <g>{''.join(edge_mud)}</g>
      <g>{''.join(cover)}</g>
      <g>{zeb_dust}</g>
    </svg>
  </div>'''


def replace_block(text, start_key, new_block):
    start = text.index(start_key)
    end = text.index('\n  </div>', start) + len('\n  </div>')
    return text[:start] + new_block + text[end:]


for name in FILES:
    p = ROOT / name
    t = p.read_text(encoding='utf-8')
    t = replace_block(t, '  <div class="buried-gpu"', GPU)
    t = replace_block(t, '  <!-- 四块浅灰蓝石板', ZEBRA)
    p.write_text(t, encoding='utf-8')
    print(name, 'ok', len(t))
