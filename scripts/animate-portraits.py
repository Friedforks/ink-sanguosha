"""Render seamless, locally rigged portrait loops from the project's painted square portraits.

Run with Python 3, Pillow, NumPy and ffmpeg. The JSON atlas map uses row-major cells.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import hashlib
import json
import subprocess

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/assets/heroes'
SIZE = 256
GRID = 16
STEPS = 80


def render(item):
    name, atlas, cols, rows, cell = item
    asset = '-'.join(format(ord(c),'x') for c in name)
    with Image.open(ROOT / atlas) as image:
        w, h = image.size
        col, row = cell % cols, cell // cols
        box = (round(col*w/cols), round(row*h/rows), round((col+1)*w/cols), round((row+1)*h/rows))
        poster = image.crop(box).convert('RGB').resize((384, 384), Image.Resampling.LANCZOS)
    poster.save(OUT / (asset+'.webp'), quality=87, method=5)
    source = poster.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    step = SIZE // GRID
    yy, xx = np.mgrid[0:GRID+1, 0:GRID+1] / GRID
    # Stationary paper at the edges, an articulated head above the neck, expanding
    # chest and separate cloth/plume anchors. Each movement has its own phase.
    seed = hashlib.sha256(name.encode()).digest()
    phase, side = seed[0]/255*2*np.pi, 1 if seed[1]%2 else -1
    cx = .52 + .045 * side
    head = np.exp(-((xx-cx)/.25)**4 - ((yy-.40)/.30)**4)
    torso = np.exp(-((xx-.5)/.45)**4 - ((yy-.80)/.23)**2)
    cloth = np.exp(-((xx-(.22 if side>0 else .78))/.17)**2 - ((yy-.70)/.36)**2)
    plume = np.exp(-((xx-(cx-side*.17))/.19)**2 - ((yy-.20)/.20)**2)
    pin = np.minimum(1, np.minimum(xx,1-xx)*12) * np.minimum(1, np.minimum(yy,1-yy)*12)
    dest = OUT / (asset+'.mp4')
    proc = subprocess.Popen(['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pixel_format','rgb24',
        '-video_size',f'{SIZE}x{SIZE}','-framerate','20','-i','-','-an','-c:v','libx264','-preset','veryfast',
        '-threads','1','-crf','22','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=subprocess.PIPE)
    assert proc.stdin is not None
    try:
        for frame in range(STEPS):
            t = frame/STEPS*2*np.pi
            breath = np.sin(t+phase)
            turn = .010*np.sin(t+phase*.5)
            dx = head*(.012*np.sin(t)+turn*(yy-.6)) + torso*(xx-.5)*.053*breath
            dx += cloth*.025*np.sin(t+yy*4+phase) + plume*.018*np.sin(t*2+phase)
            dy = head*(.011*breath+turn*(xx-cx)) + torso*.024*breath + cloth*.012*np.sin(t*2+xx*3)
            points = np.stack(((xx-dx*pin)*SIZE,(yy-dy*pin)*SIZE),axis=-1)
            mesh = [((x*step,y*step,(x+1)*step,(y+1)*step),
                    tuple(points[[y,y+1,y+1,y],[x,x,x+1,x+1]].flatten()))
                    for y in range(GRID) for x in range(GRID)]
            frame_image = source.transform(source.size, Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
            proc.stdin.write(frame_image.tobytes())
    finally:
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError('Could not encode '+name)
    return name


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pack')
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True, parents=True)
    items = []
    for group in json.loads((ROOT/'art/portrait-atlases.json').read_text('utf-8')):
        if args.pack and group['pack'] != args.pack:
            continue
        for cell, name in enumerate(group['names']):
            items.append((name,group['file'],group['columns'],group['rows'],cell))
    with ThreadPoolExecutor(max_workers=4) as workers:
        for name in workers.map(render,items):
            print(name,flush=True)


if __name__ == '__main__':
    main()
