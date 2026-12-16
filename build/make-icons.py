"""Génère les icônes de MesNotes : post-it jaune au coin plié sur fond bleu nuit arrondi.
Usage : python3 make-icons.py <dossier_sortie>
"""
import sys, os
from PIL import Image, ImageDraw

OUT = sys.argv[1]
S = 1024  # dessin en grand puis réduction (anti-crénelage)
BG = (30, 42, 74, 255)        # bleu nuit
NOTE = (255, 204, 51, 255)    # jaune post-it
FOLD = (214, 160, 20, 255)    # coin plié
LINE = (120, 90, 20, 200)     # lignes d'écriture
SHADOW = (10, 16, 32, 110)


def draw(maskable=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, S, S], fill=BG)
        scale = 0.62  # zone sûre
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=BG)
        scale = 0.74
    w = S * scale
    x0 = (S - w) / 2
    y0 = (S - w) / 2
    x1, y1 = x0 + w, y0 + w
    f = w * 0.26  # taille du coin plié
    # ombre
    off = w * 0.03
    d.polygon([(x0 + off, y0 + off), (x1 + off, y0 + off), (x1 + off, y1 - f + off),
               (x1 - f + off, y1 + off), (x0 + off, y1 + off)], fill=SHADOW)
    # feuille
    d.polygon([(x0, y0), (x1, y0), (x1, y1 - f), (x1 - f, y1), (x0, y1)], fill=NOTE)
    # coin plié
    d.polygon([(x1, y1 - f), (x1 - f, y1 - f), (x1 - f, y1)], fill=FOLD)
    # lignes
    lw = max(2, int(w * 0.045))
    for i, frac in enumerate([0.30, 0.48, 0.66]):
        y = y0 + w * frac
        xe = x1 - w * (0.16 if i < 2 else 0.42)
        d.rounded_rectangle([x0 + w * 0.16, y - lw / 2, xe, y + lw / 2], radius=lw / 2, fill=LINE)
    return img


os.makedirs(OUT, exist_ok=True)
base = draw()
mask = draw(maskable=True)
for size in (512, 192, 180, 64, 32):
    base.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f"icon-{size}.png"))
for size in (512, 192):
    mask.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f"maskable-{size}.png"))
base.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (256, 256)])
print("ok")
