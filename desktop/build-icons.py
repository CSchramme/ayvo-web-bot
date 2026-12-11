# Symbole der Desktop-Apps: Ayvo-Logo als Kachel, rechts unten ein Abzeichen mit Linien-Icon je App.
# Aufruf: python desktop/build-icons.py  (schreibt desktop/icons/: .ico für App und Installer, app.png, badge.png)
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
S = 1024
W = 30  # Strichstärke der Linien-Icons


def folder(d, c):
    d.line([(-150, -95), (-150, 120), (150, 120), (150, -60), (-10, -60), (-45, -95), (-150, -95)], fill=c, width=W, joint='curve')


def badge(img, color, draw_icon):
    d = ImageDraw.Draw(img)
    cx, cy, r = 760, 760, 230
    d.ellipse([cx - r - 24, cy - r - 24, cx + r + 24, cy + r + 24], fill=(12, 12, 14))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
    sub = Image.new('RGBA', (S, S))
    draw_icon(ImageDraw.Draw(sub, 'RGBA'), 'white')
    img.alpha_composite(sub)


def at(fn):
    # Icon-Koordinaten um den Mittelpunkt des Abzeichens
    def draw(d, c):
        class P:
            def line(self, pts, **k): d.line([(760 + x, 760 + y) for x, y in pts], **k)
            def rectangle(self, box, **k): d.rounded_rectangle([760 + box[0], 760 + box[1], 760 + box[2], 760 + box[3]], radius=18, **k)
            def ellipse(self, box, **k): d.ellipse([760 + box[0], 760 + box[1], 760 + box[2], 760 + box[3]], **k)
        fn(P(), c)
    return draw


def code(d, c):
    d.line([(-60, -100), (-150, 0), (-60, 100)], fill=c, width=W, joint='curve')
    d.line([(60, -100), (150, 0), (60, 100)], fill=c, width=W, joint='curve')
    d.line([(25, -125), (-25, 125)], fill=c, width=W)


def cases(d, c):
    d.rectangle([-120, -140, 120, 140], outline=c, width=W)
    for y in (-60, 0, 60):
        d.line([(-65, y), (65, y)], fill=c, width=W)


def tile():
    img = Image.open(ROOT.parent / 'assets' / 'avatar.png').convert('RGBA').resize((S, S), Image.LANCZOS)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=200, fill=255)
    img.putalpha(mask)
    return img


APPS = {'team': None, 'drive': ((37, 99, 235), folder), 'dev': ((124, 58, 237), code), 'cases': ((217, 119, 6), cases)}
(ROOT / 'icons').mkdir(exist_ok=True)
for name, spec in APPS.items():
    img = tile()
    if spec:
        badge(img, spec[0], at(spec[1]))
    img.save(ROOT / 'icons' / f'{name}.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
# App-Bild für Windows-Benachrichtigungen und Zähler-Punkt für das Taskleisten-Symbol
tile().resize((256, 256), Image.LANCZOS).save(ROOT / 'icons' / 'app.png')
dot = Image.new('RGBA', (64, 64))
ImageDraw.Draw(dot).ellipse([2, 2, 61, 61], fill=(229, 72, 77), outline=(5, 5, 6), width=5)
dot.resize((16, 16), Image.LANCZOS).save(ROOT / 'icons' / 'badge.png')
print('Symbole geschrieben:', ', '.join(APPS))
