from PIL import Image
from pathlib import Path

SRC = Path(r"C:\Users\nicon\.grok\agent-host-daemon\projects\C-TravelApp-TravelApp\assets\wander-icon-curved.jpg")
OUT = Path(r"C:\TravelApp\TravelApp\assets\images")


def dist(a, b):
    return sum((a[i] - b[i]) ** 2 for i in range(3)) ** 0.5


def key_background(img: Image.Image, teal, threshold=38, fade=26) -> Image.Image:
    out = img.copy()
    pixels = out.load()
    width, height = out.size
    for y in range(height):
        for x in range(width):
            r, g, b, a = pixels[x, y]
            d = dist((r, g, b), teal)
            if d <= threshold:
                pixels[x, y] = (0, 0, 0, 0)
            elif d < threshold + fade:
                alpha = int(255 * (d - threshold) / fade)
                pixels[x, y] = (r, g, b, min(a, alpha))
    return out


def to_monochrome(img: Image.Image, teal, threshold=38, fade=26) -> Image.Image:
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    src = img.load()
    dst = out.load()
    width, height = img.size
    for y in range(height):
        for x in range(width):
            r, g, b, a = src[x, y]
            d = dist((r, g, b), teal)
            if d <= threshold:
                dst[x, y] = (255, 255, 255, 0)
            elif d < threshold + fade:
                alpha = int(255 * (d - threshold) / fade)
                dst[x, y] = (255, 255, 255, alpha)
            else:
                dst[x, y] = (255, 255, 255, 255)
    return out


def main():
    src = Image.open(SRC).convert("RGBA").resize((1024, 1024), Image.Resampling.LANCZOS)
    teal = src.getpixel((12, 12))[:3]
    print("teal", teal)

    src.save(OUT / "icon.png", "PNG")
    src.resize((48, 48), Image.Resampling.LANCZOS).save(OUT / "favicon.png", "PNG")

    keyed = key_background(src, teal)
    keyed.save(OUT / "logo.png", "PNG")
    keyed.save(OUT / "splash-icon.png", "PNG")
    keyed.save(OUT / "android-icon-foreground.png", "PNG")

    background = Image.new("RGBA", (1024, 1024), teal + (255,))
    background.save(OUT / "android-icon-background.png", "PNG")
    to_monochrome(src, teal).save(OUT / "android-icon-monochrome.png", "PNG")
    print("wrote logo assets")


if __name__ == "__main__":
    main()
