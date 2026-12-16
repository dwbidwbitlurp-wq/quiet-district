#!/usr/bin/env python3
"""Pair original Quiet District game frames from the exact same camera.

Requires Pillow. Expects the names written by the development capture helper:
webgl-street.png, webgl-canopy.png, etc (or canvas-*). Reference images are
intentionally not included in this user-facing proof.
"""
import argparse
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


def render(base, final, destination, renderer, width):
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
    args = cli.parse_args()
    render(args.baseline,args.updated,args.output,args.renderer,args.width)
