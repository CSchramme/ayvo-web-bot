# AYVO Standard: die eigene Schrift von Ayvo. Großbuchstaben, Ziffern, Umlaute und Satzzeichen, gebaut wie das Logo:
# gleichmäßig kräftiger Strich, Dach-Schräge 2:3 (A, V, Y wie das Hausdach), runde Ecken wie unten rechts im Logo.
# Kleinbuchstaben zeigen die Großbuchstaben (reine Versalschrift für Wortmarke und Überschriften).
# Aufruf: python scripts/build-font.py   (einmalig: pip install fonttools skia-pathops brotli)
# Schreibt assets/fonts/AYVO-Standard.ttf (zum Installieren) und ayvo-standard.woff2 (Web, Desktop-App).
from pathlib import Path
import shutil
from pathops import Path as P, PathOp, LineCap, LineJoin, op, simplify
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
H, S, R, SB = 700, 120, 170, 50  # Versalhöhe, Strichstärke, Außenradius, Abstand links und rechts
K = 0.5523  # Viertelkreis als Bézierkurve
RISE = 2 / 3  # Dachneigung des Logos


def rr(x0, y0, x1, y1, rad=R):
    bl, br, tr, tl = rad if isinstance(rad, tuple) else (rad,) * 4  # unten links, unten rechts, oben rechts, oben links
    p = P()
    pen = p.getPen()
    pen.moveTo((x0 + bl, y0))
    pen.lineTo((x1 - br, y0))
    if br: pen.curveTo((x1 - br + br * K, y0), (x1, y0 + br - br * K), (x1, y0 + br))
    pen.lineTo((x1, y1 - tr))
    if tr: pen.curveTo((x1, y1 - tr + tr * K), (x1 - tr + tr * K, y1), (x1 - tr, y1))
    pen.lineTo((x0 + tl, y1))
    if tl: pen.curveTo((x0 + tl - tl * K, y1), (x0, y1 - tl + tl * K), (x0, y1 - tl))
    pen.lineTo((x0, y0 + bl))
    if bl: pen.curveTo((x0, y0 + bl - bl * K), (x0 + bl - bl * K, y0), (x0 + bl, y0))
    pen.closePath()
    return p


def rect(x0, y0, x1, y1): return rr(x0, y0, x1, y1, 0)


def ring(x0, y0, x1, y1, rad=R):
    rad = rad if isinstance(rad, tuple) else (rad,) * 4
    return cut(rr(x0, y0, x1, y1, rad), rr(x0 + S, y0 + S, x1 - S, y1 - S, tuple(max(0, v - S) for v in rad)))


def line(*pts, w=S):
    # Strich entlang der Punkte, spitze Gehrung an den Knicken; Enden schneidet clip() gerade ab
    p = P()
    pen = p.getPen()
    pen.moveTo(pts[0])
    for pt in pts[1:]: pen.lineTo(pt)
    pen.endPath()
    p.stroke(w, LineCap.BUTT_CAP, LineJoin.MITER_JOIN, 6)
    return p


def poly(*pts):
    p = P()
    pen = p.getPen()
    pen.moveTo(pts[0])
    for pt in pts[1:]: pen.lineTo(pt)
    pen.closePath()
    return p


def add(*ps):
    out = ps[0]
    for p in ps[1:]: out = op(out, p, PathOp.UNION)
    return out


def cut(a, *bs):
    for b in bs: a = op(a, b, PathOp.DIFFERENCE)
    return a


def clip(p, x0=-1000, y0=0, x1=3000, y1=H): return op(p, rect(x0, y0, x1, y1), PathOp.INTERSECTION)


def turn(p, bw): return p.transform(-1, 0, 0, -1, bw, H)  # 180 Grad drehen (aus 6 wird 9)


def roof(bw, up):
    # Hausdach wie im Logo: senkrechte Seiten, Spitze mittig; up=False ergibt das umgedrehte Dach (V)
    tip = 60  # Mittellinie der Spitze; die Gehrung reicht bis an die Kante und wird gerade abgeschnitten
    side = tip + (bw / 2 - S / 2) * RISE
    y = (lambda v: H - v) if up else (lambda v: v)
    pts = [(S / 2, y(H + 80)), (S / 2, y(side)), (bw / 2, y(tip)), (bw - S / 2, y(side)), (bw - S / 2, y(H + 80))]
    return clip(line(*pts))


def dots(bw, base):
    return add(base, rect(bw * 0.3 - 55, 790, bw * 0.3 + 55, 900), rect(bw * 0.7 - 55, 790, bw * 0.7 + 55, 900))


G = {}  # Zeichen: (Breite, Umriss)


def glyph(ch, bw):
    def reg(fn): G[ch] = (bw, fn(bw))
    return reg


@glyph('A', 620)
def _(b): return add(roof(b, True), rect(0, 200, b, 320))
@glyph('B', 580)
def _(b): return add(ring(0, 0, b, 410, (0, R, R, 0)), ring(0, 290, b - 40, H, (0, R, R, 0)))
@glyph('C', 570)
def _(b): return cut(ring(0, 0, b, H), rect(b - R, S, b + 1, H - S))
@glyph('D', 600)
def _(b): return ring(0, 0, b, H, (0, R, R, 0))
@glyph('E', 500)
def _(b): return add(rect(0, 0, S, H), rect(0, 0, b, S), rect(0, H - S, b, H), rect(0, 290, b - 50, 410))
@glyph('F', 490)
def _(b): return add(rect(0, 0, S, H), rect(0, H - S, b, H), rect(0, 290, b - 50, 410))
@glyph('G', 610)
def _(b): return add(cut(ring(0, 0, b, H), rect(b - R, 380, b + 1, H - S)), rect(300, 260, b - S / 2, 380))
@glyph('H', 590)
def _(b): return add(rect(0, 0, S, H), rect(b - S, 0, b, H), rect(0, 290, b, 410))
@glyph('I', S)
def _(b): return rect(0, 0, S, H)
@glyph('J', 520)
def _(b): return cut(clip(ring(0, 0, b, H + 400, (R, R, 0, 0))), rect(-1, 250, S + 1, H + 1))
@glyph('K', 580)
def _(b): return clip(add(rect(0, 0, S, H), line((S - 20, 230), (b - 30, H + 70)), line((240, 370), (b - 10, -70))), 0, 0, b, H)
@glyph('L', 480)
def _(b): return add(rect(0, 0, S, H), rect(0, 0, b, S))
@glyph('M', 740)
def _(b): return add(rect(0, 0, S, H), rect(b - S, 0, b, H), clip(line((S / 2, H + 120), (b / 2, 210), (b - S / 2, H + 120))))
@glyph('N', 610)
def _(b): return add(rect(0, 0, S, H), rect(b - S, 0, b, H), clip(line((S / 2, H + 110), (b - S / 2, -110))))
@glyph('O', 640)
def _(b): return ring(0, 0, b, H)
@glyph('P', 570)
def _(b): return add(ring(0, 260, b, H, (0, R, R, 0)), rect(0, 0, S, H))
@glyph('Q', 640)
def _(b): return add(ring(0, 0, b, H), line((b * 0.55, 210), (b + 40, -110)))
@glyph('R', 590)
def _(b): return add(ring(0, 260, b - 10, H, (0, R, R, 0)), rect(0, 0, S, H), clip(line((b * 0.42, 330), (b - 20, -60)), 0, 0, b, H))
@glyph('S', 570)
def _(b): return add(cut(ring(0, 290, b, H), rect(b - R, 289, b + 1, H - S)), cut(ring(0, 0, b, 410), rect(-1, S, R + 1, 411)))
@glyph('T', 580)
def _(b): return add(rect(0, H - S, b, H), rect(b / 2 - S / 2, 0, b / 2 + S / 2, H))
@glyph('U', 600)
def _(b): return clip(ring(0, 0, b, H + 400, (R, R, 0, 0)))
@glyph('V', 620)
def _(b): return roof(b, False)
@glyph('W', 760)
def _(b): return add(rect(0, 0, S, H), rect(b - S, 0, b, H), clip(line((S / 2, -120), (b / 2, H - 210), (b - S / 2, -120))))
@glyph('X', 600)
def _(b): return clip(add(line((S * 0.4, H + 70), (b - S * 0.4, -70)), line((b - S * 0.4, H + 70), (S * 0.4, -70))), 0, 0, b, H)
@glyph('Y', 620)
def _(b):
    side = 520
    return add(clip(line((S / 2, H + 80), (S / 2, side), (b / 2, side - (b / 2 - S / 2) * RISE), (b - S / 2, side), (b - S / 2, H + 80))),
               rect(b / 2 - S / 2, 0, b / 2 + S / 2, 400))
@glyph('Z', 560)
def _(b): return clip(add(rect(0, H - S, b, H), rect(0, 0, b, S), line((b - S / 2, H - S / 2), (S / 2, S / 2))), 0, 0, b, H)

@glyph('0', 560)
def _(b): return add(ring(0, 0, b, H), clip(line((b / 2, 250), (b / 2, 450)), 0, 250, b, 450))  # Strich in der Mitte, damit 0 und O unterscheidbar sind
@glyph('1', 320)
def _(b): return add(rect(b - S, 0, b, H), clip(line((b - S / 2, H - S / 2), (10, 480)), 0, 0, b, H))
@glyph('2', 550)
def _(b): return add(cut(ring(0, 290, b, H), rect(-1, 289, R + 1, H - S)), rect(0, 0, S, 410), rect(0, 290, R + 10, 410), rect(0, 0, b, S))
@glyph('3', 550)
def _(b): return add(cut(ring(0, 290, b, H), rect(-1, 289, R + 1, H - S)), cut(ring(0, 0, b, 410), rect(-1, S, R + 1, 412)))
@glyph('4', 580)
def _(b): return add(rect(0, 230, S, H), rect(0, 230, b, 350), rect(b - S - 60, 0, b - 60, H))
@glyph('5', 550)
def _(b): return add(rect(0, H - S, b, H), rect(0, 290, S, H), cut(ring(0, 0, b, 410, (R, R, R, 0)), rect(-1, S, R + 1, 289)))
@glyph('6', 570)
def _(b): return add(ring(0, 0, b, 410), cut(ring(0, 0, b, H), rect(b - R, 290, b + 1, H - S)))
@glyph('7', 540)
def _(b): return clip(add(rect(0, H - S, b, H), line((b - S / 2, H - S / 2), (170, -120))), 0, 0, b, H)
@glyph('8', 580)
def _(b): return add(ring(0, 0, b, 410), ring(20, 290, b - 20, H))
@glyph('9', 570)
def _(b): return turn(G['6'][1], b)

@glyph(' ', 200)
def _(b): return P()
@glyph('.', S)
def _(b): return rect(0, 0, S, S)
@glyph(',', S)
def _(b): return add(rect(0, 0, S, S), poly((0, -150), (S * 0.5, -150), (S, 0), (S * 0.5, 0)))
@glyph(':', S)
def _(b): return add(rect(0, 0, S, S), rect(0, 400, S, 520))
@glyph(';', S)
def _(b): return add(G[','][1], rect(0, 400, S, 520))
@glyph('!', S)
def _(b): return add(rect(0, 0, S, S), rect(0, 230, S, H))
@glyph('?', 500)
def _(b): return add(cut(ring(0, 290, b, H), rect(-1, 289, b / 2 - S / 2, H - S)), rect(b / 2 - S / 2, 230, b / 2 + S / 2, 410), rect(b / 2 - S / 2, 0, b / 2 + S / 2, S))
@glyph('-', 360)
def _(b): return rect(0, 290, b, 410)
@glyph('+', 500)
def _(b): return add(rect(0, 290, b, 410), rect(b / 2 - S / 2, 100, b / 2 + S / 2, 600))
@glyph('/', 420)
def _(b): return clip(line((S * 0.4, -60), (b - S * 0.4, H + 60)), 0, 0, b, H)
@glyph('(', 250)
def _(b): return clip(ring(0, -130, 600, H + 130), 0, -131, b, H + 131)
@glyph(')', 250)
def _(b): return clip(ring(b - 600, -130, b, H + 130), 0, -131, b, H + 131)
@glyph("'", S)
def _(b): return rect(0, 470, S, H)
@glyph('"', S * 2 + 70)
def _(b): return add(rect(0, 470, S, H), rect(S + 70, 470, b, H))
@glyph('Ä', G['A'][0])
def _(b): return dots(b, G['A'][1])
@glyph('Ö', G['O'][0])
def _(b): return dots(b, G['O'][1])
@glyph('Ü', G['U'][0])
def _(b): return dots(b, G['U'][1])

NAMES = {' ': 'space', '.': 'period', ',': 'comma', ':': 'colon', ';': 'semicolon', '!': 'exclam', '?': 'question', '-': 'hyphen', '+': 'plus',
         '/': 'slash', '(': 'parenleft', ')': 'parenright', "'": 'quotesingle', '"': 'quotedbl', 'Ä': 'Adieresis', 'Ö': 'Odieresis', 'Ü': 'Udieresis',
         **{d: n for d, n in zip('0123456789', ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'])}}
name = lambda ch: NAMES.get(ch, ch)

order = ['.notdef'] + [name(ch) for ch in G]
cmap = {ord(ch): name(ch) for ch in G}
cmap.update({ord(ch.lower()): name(ch) for ch in G if ch.lower() != ch})  # klein geschrieben = groß dargestellt
glyphs, metrics = {}, {}
notdef = cut(rect(0, 0, 500, H), rect(60, 60, 440, H - 60))
for gname, (bw, path) in [('.notdef', (500, notdef))] + [(name(ch), v) for ch, v in G.items()]:
    path = simplify(path.transform(1, 0, 0, 1, SB, 0), clockwise=True)
    pen = TTGlyphPen(None)
    path.draw(Cu2QuPen(pen, 1, reverse_direction=False))
    glyphs[gname] = pen.glyph()
    x0 = path.bounds[0] if list(path.segments) else 0
    metrics[gname] = (round(bw + 2 * SB), round(x0))

fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=920, descent=-220)
fb.setupNameTable({'familyName': 'AYVO Standard', 'styleName': 'Regular', 'uniqueFontIdentifier': 'AYVO Standard 1.000', 'fullName': 'AYVO Standard',
                   'psName': 'AYVOStandard-Regular', 'version': 'Version 1.000', 'copyright': '© Ayvo', 'manufacturer': 'Ayvo',
                   'description': 'Die Hausschrift von Ayvo, gebaut wie das Logo.'})
fb.setupOS2(sTypoAscender=920, sTypoDescender=-220, sTypoLineGap=0, usWinAscent=950, usWinDescent=250, sCapHeight=H, sxHeight=H,
            achVendID='AYVO', fsType=0, usWeightClass=700)
fb.setupPost()
out = ROOT / 'assets' / 'fonts'
out.mkdir(parents=True, exist_ok=True)
fb.save(out / 'AYVO-Standard.ttf')
font = TTFont(out / 'AYVO-Standard.ttf')
font.flavor = 'woff2'
font.save(out / 'ayvo-standard.woff2')
shutil.copy(out / 'ayvo-standard.woff2', ROOT / 'desktop' / 'shell' / 'ayvo-standard.woff2')
print(f'AYVO Standard: {len(G)} Zeichen, {(out / "ayvo-standard.woff2").stat().st_size} Byte als woff2')
