"""grain.py [out.png] : the paper-grain texture laid over every frame (soft-light), which gives the flat vector art a
painted surface. Fixed seed, so it is the same every time and never flickers."""
import sys, subprocess, numpy as np
W, H = 1080, 1920
r = np.random.default_rng(7)
def layer(cell):
    a = r.random((H // cell + 2, W // cell + 2)).astype(np.float32)
    y = np.linspace(0, a.shape[0] - 2, H); x = np.linspace(0, a.shape[1] - 2, W)
    yi, xi = y.astype(int), x.astype(int); fy, fx = (y - yi)[:, None], (x - xi)[None, :]
    return a[yi][:, xi] * (1 - fy) * (1 - fx) + a[yi + 1][:, xi] * fy * (1 - fx) + a[yi][:, xi + 1] * (1 - fy) * fx + a[yi + 1][:, xi + 1] * fy * fx
v = 0.5 + (layer(2) - .5) * .5 + (layer(9) - .5) * .35 + (layer(60) - .5) * .3 + (layer(220) - .5) * .25
img = (np.clip(v, 0, 1) * 255).astype(np.uint8)
out = sys.argv[1] if len(sys.argv) > 1 else 'remotion/public/grain.png'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{W}x{H}', '-i', '-', '-frames:v', '1', out], input=img.tobytes(), check=True)
print(out)
