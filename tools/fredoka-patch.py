#!/usr/bin/env python3
"""Builds fonts/fredoka.woff2 from Fontsource's Fredoka (variable wght, Latin subset).

    pip install fonttools brotli
    npm pack @fontsource-variable/fredoka && tar xzf fontsource-variable-fredoka-*.tgz
    python3 tools/fredoka-patch.py package/files/fredoka-latin-wght-normal.woff2 fonts/fredoka.woff2

Two changes, both so numbers sit right in the game's chips, buttons and cards:
1. Tabular digits: every digit gets the width of "2" at every weight (Fredoka has no tnum feature), with the
   glyph centered in its slot, so counting coins don't wobble and digits line up in columns.
2. Line metrics: ascent 1025 / descent 325 (was 974 / 236). Caps and digits (700 tall) are then
   centered in the line box, so text is vertically centered in buttons on every browser, Safari too, and the
   normal line height (1.35) keeps buttons close to their old Baloo 2 sizes.
"""
import sys
from fontTools.ttLib import TTFont

src, dst = sys.argv[1:3]
f = TTFont(src)
cmap, glyf, hmtx, gvar = f.getBestCmap(), f['glyf'], f['hmtx'], f['gvar']
ref = cmap[ord('2')]
R = hmtx[ref][0]
dR = gvar.variations[ref][0].coordinates[-3][0] - gvar.variations[ref][0].coordinates[-4][0]
for ch in '0123456789':
    g = cmap[ord(ch)]
    if g == ref: continue
    adv, lsb = hmtx[g]
    dx = round((R - adv) / 2)
    gl = glyf[g]
    gl.coordinates.translate((dx, 0))
    gl.recalcBounds(glyf)
    hmtx[g] = (R, gl.xMin)
    for tv in gvar.variations[g]:
        c = tv.coordinates
        L, Rt = c[-4][0], c[-3][0]
        s = round((dR - (Rt - L)) / 2)
        for i in range(len(c) - 4):
            if c[i] is not None: c[i] = (c[i][0] + s, c[i][1])
        c[-3] = (L + dR, c[-3][1])
# advances now come from gvar's phantom points
del f['HVAR']
for t, a, d in ((f['hhea'], 'ascent', 'descent'), (f['OS/2'], 'sTypoAscender', 'sTypoDescender')):
    setattr(t, a, 1025); setattr(t, d, -325)
f.flavor = 'woff2'
f.save(dst)
