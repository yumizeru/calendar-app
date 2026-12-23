#!/usr/bin/env python3
"""既存のアイコンから、iOS の起動画面を作る。AppIcon は差し替えない。"""
from pathlib import Path
import sys

from PIL import Image

root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
src = Image.open(root / "icons" / "icon-512.png").convert("RGB")

splash_size = 2732
splash = Image.new("RGB", (splash_size, splash_size), (79, 124, 255))
mark = src.resize((720, 720), Image.Resampling.LANCZOS)
origin = (splash_size - 720) // 2
splash.paste(mark, (origin, origin))
splash_dir = root / "ios/App/App/Assets.xcassets/Splash.imageset"
for name in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
    splash.save(splash_dir / name, format="PNG")

print("iOS の起動画面を作りました")
