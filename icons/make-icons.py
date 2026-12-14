#!/usr/bin/env python3
"""Draws Junctura's large icons from the same shapes as site/icon.svg.

  python3 icons/make-icons.py        (needs Pillow: pip install pillow)

Writes
  icons/app-store-1024.png    iPhone app icon and App Store listing: square, no transparency, no rounded corners
  icons/play-store-512.png    Google Play listing icon: square, Google rounds the corners itself
  native/ios/splash.png       iPhone launch screen, same look as the Android one in splash/

The Android launcher icon itself is not a picture: it is drawn from native/android-res/drawable/*.xml,
which use these same shapes. Change the logo in all three places (site/icon.svg, here, those files).
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BRAND, WHITE, GREEN, DARK = (0x5b, 0x4b, 0xff), (255, 255, 255), (0x2e, 0xe6, 0xa6), (0x14, 0x15, 0x1b)
SS = 4  # draw 4 times larger, then shrink: smooth edges


def mark(d, ox, oy, s, left_dot=WHITE):
    """The J: a stem from (66,18) down to (66,58), a half circle to (18,58), a dot at each end.
    Coordinates are those of the <g> in site/icon.svg; (ox, oy) and s place it on the canvas."""
    def P(x, y):
        return (ox + x * s, oy + y * s)

    def dot(x, y, r, c):
        d.ellipse([P(x - r, y - r), P(x + r, y + r)], fill=c)

    d.rectangle([P(66 - 6.5, 18), P(66 + 6.5, 58)], fill=WHITE)
    d.arc([P(42 - 30.5, 58 - 30.5), P(42 + 30.5, 58 + 30.5)], 0, 180, fill=WHITE, width=round(13 * s))
    dot(18, 58, 11, left_dot)
    dot(66, 18, 11, GREEN)


def icon(size, mode='RGB'):
    """Full square in the brand colour; the mark sits exactly where site/icon.svg puts it."""
    u = size * SS / 100
    im = Image.new('RGB', (size * SS, size * SS), BRAND)
    mark(ImageDraw.Draw(im), 16 * u, 14 * u, 0.68 * u)
    return im.resize((size, size), Image.LANCZOS).convert(mode)


def splash(size=2732, mark_w=250):
    """Dark screen with a small mark in the middle (iOS crops the square to the screen from the centre)."""
    s = mark_w / 70 * SS
    c = size * SS / 2
    im = Image.new('RGB', (size * SS, size * SS), DARK)
    mark(ImageDraw.Draw(im), c - 42 * s, c - 47.75 * s, s, left_dot=BRAND)
    return im.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    icon(1024).save(os.path.join(HERE, 'app-store-1024.png'), optimize=True)
    icon(512, 'RGBA').save(os.path.join(HERE, 'play-store-512.png'), optimize=True)
    splash().save(os.path.join(ROOT, 'native', 'ios', 'splash.png'), optimize=True)
    print('done')
