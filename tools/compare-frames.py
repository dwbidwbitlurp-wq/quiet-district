#!/usr/bin/env python3
"""Pair original Quiet District game frames from the exact same camera.

Requires Pillow. Expects the names written by the development capture helper:
webgl-street.png, webgl-canopy.png, etc (or canvas-*). Reference images are
intentionally not included in this user-facing proof.
"""
import argparse
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

VIEWS = [
    ("street", "01  Мокрая улица"),
    ("canopy", "02  Поляна под кронами"),
    ("windows", "03  Окна заросшего дома"),
    ("chapel", "04  Часовня"),
    ("water", "05  Пруд и панорама"),
    ("alley", "06  Кирпичный переулок"),
    ("fan", "07  Тёмная комната"),
]


def font(size, bold=False):
    family = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    return ImageFont.truetype(family, size)


def check_cameras(base, final, renderer, required):
    files = [folder / "capture.json" for folder in (base, final)]
    if not all(path.is_file() for path in files):
        if required:
            raise ValueError("Both captures need capture.json from the same capture harness")
        return
    before, after = [json.loads(path.read_text(encoding="utf-8")) for path in files]
    for key in ("viewport", "quality", "touch", "lockedEye", "gameplay"):
        if before[key] != after[key]:
            raise ValueError(f"{key}: before and after capture settings differ")
    runs = [report["runs"][renderer] for report in (before, after)]
    if any(not run["complete"] or run["errors"] or run["selected"] != renderer for run in runs):
        raise ValueError(f"{renderer}: a capture is incomplete, errored, or uses another renderer")
    for name, _ in VIEWS:
        old, new = [run["shots"][name] for run in runs]
        for key in ("yaw", "pitch", "fov"):
            if not math.isclose(old[key], new[key], rel_tol=0, abs_tol=0.00001):
                raise ValueError(f"{name}: mismatched camera {key}")
        if len(old["camera"]) != 3 or len(new["camera"]) != 3 or \
                math.dist(old["camera"], new["camera"]) > 0.00001:
            raise ValueError(f"{name}: mismatched camera position")
        # A quaternion and its negation describe the same orientation.
        a, b = old["orientation"], new["orientation"]
        if len(a) != 4 or len(b) != 4 or \
                min(math.dist(a, b), math.dist(a, [-n for n in b])) > 0.00001:
            raise ValueError(f"{name}: mismatched camera orientation")
        if any(shot["glError"] for shot in (old, new)):
            raise ValueError(f"{name}: WebGL capture error")


def render(base, final, destination, renderer, width, require_camera=False):
    check_cameras(base, final, renderer, require_camera)
    margin, gap, heading, title_gap = 24, 16, 105, 50
    columns = (width - 2*margin - gap)//2
    pairs = []
    for key, name in VIEWS:
        ims = [Image.open(folder/f"{renderer}-{key}.png").convert("RGB")
               for folder in (base, final)]
        if ims[0].size != ims[1].size:
            raise ValueError(f"{key}: before and after frames must share dimensions")
        h = round(ims[0].height*columns/ims[0].width)
        pairs.append((name, [im.resize((columns,h), Image.Resampling.LANCZOS)
                             for im in ims]))
    height = heading + sum(title_gap + rows[0].height + gap for _, rows in pairs) + margin
    out = Image.new("RGB",(width,height),"#1d2525")
    draw = ImageDraw.Draw(out)
    draw.text((margin,19),"Тихий район",font=font(31,True),fill="#f1e8ce")
    mode = "WebGL 2" if renderer=="webgl" else "Canvas 2D"
    draw.text((margin,60),f"Семь игровых ракурсов · одна камера · {mode}",font=font(20),fill="#c9d1c5")
    y = heading
    for name,pair in pairs:
        draw.line((margin,y,width-margin,y),fill="#51605a",width=1)
        draw.text((margin,y+9),name,font=font(22,True),fill="#f1e8ce")
        for i,image in enumerate(pair):
            x=margin+i*(columns+gap)
            out.paste(image,(x,y+title_gap))
            draw.rectangle((x+10,y+title_gap+10,x+91,y+title_gap+40),fill="#202a28")
            draw.text((x+17,y+title_gap+13),("ДО","ПОСЛЕ")[i],font=font(15,True),fill="#f1e8ce")
        y += title_gap+pair[0].height+gap
    destination.parent.mkdir(parents=True,exist_ok=True)
    out.save(destination,quality=91,subsampling=0,optimize=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("baseline",type=Path)
    cli.add_argument("updated",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--renderer",choices=("webgl","canvas"),default="webgl")
    cli.add_argument("--width",type=int,default=1280)
    cli.add_argument("--require-camera", action="store_true",
                     help="verify matching cameras and completed capture.json in both folders")
    args = cli.parse_args()
    render(args.baseline,args.updated,args.output,args.renderer,args.width,args.require_camera)
