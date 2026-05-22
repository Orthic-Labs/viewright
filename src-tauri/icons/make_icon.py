"""Placeholder ReadRight app icon — a dog-eared document/page on an indigo tile (NOT copper).
Draws directly with PIL (no SVG-converter dependency) → 1024px PNG for `tauri icon`."""
from PIL import Image, ImageDraw

S = 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

INDIGO = (67, 56, 202, 255)       # #4338CA tile
INDIGO_LT = (99, 102, 241, 255)   # #6366F1 accent (title line)
PAPER = (248, 250, 252, 255)      # #F8FAFC page
FOLD = (203, 213, 225, 255)       # #CBD5E1 fold + text lines
FOLD_EDGE = (148, 163, 184, 255)  # #94A3B8

# rounded-square tile
m = 96
d.rounded_rectangle([m, m, S - m, S - m], radius=200, fill=INDIGO)

# dog-eared portrait page
L, T, R, B = 336, 264, 688, 762
fold = 120
d.polygon([(L, T), (R - fold, T), (R, T + fold), (R, B), (L, B)], fill=PAPER)
d.polygon([(R - fold, T), (R, T + fold), (R - fold, T + fold)], fill=FOLD)          # folded corner
d.line([(R - fold, T), (R - fold, T + fold), (R, T + fold)], fill=FOLD_EDGE, width=4)

# text lines (title accent + body)
lx0, lx1 = L + 46, R - 46
y = T + fold + 76
d.rounded_rectangle([lx0, y, lx0 + (lx1 - lx0) * 0.52, y + 30], radius=14, fill=INDIGO_LT)  # title
y += 80
for i in range(3):
    x1 = lx1 if i < 2 else lx0 + (lx1 - lx0) * 0.62
    d.rounded_rectangle([lx0, y, x1, y + 24], radius=11, fill=FOLD)
    y += 66

out = "D:/Claude/readright/src-tauri/icons/_source.png"
img.save(out)
print("wrote", out)
