"""sfx.py -> sfx/*.wav: every sound effect and ambience, made from noise and sine waves on this computer, so nothing
is borrowed from anyone and nothing needs a download. mix.py calls it by itself. Run it alone to hear them.
Beds (looped under a stretch of the film): rain wind sea surf water room
One-shots: whoosh thunder hit wood creak splash stamp pop tick chime hammer gull bell rise"""
import os, wave
import numpy as np

SR = 48000

def noise(n, seed): return np.random.default_rng(seed).standard_normal(n)
def band(x, lo=20, hi=20000, tilt=0.0):
    """keep lo..hi Hz with soft edges; tilt -0.5 = pink, -1 = brown"""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); f[0] = f[1]
    m = 1 / (1 + (lo / f) ** 4) / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * m * (f / 1000) ** tilt, len(x))
def tm(d): return np.arange(int(d * SR)) / SR
def env(t, a, d): return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / d)
def lfo(t, rate, seed):
    """slow random swell 0..1"""
    r = np.random.default_rng(seed); k = int(t[-1] * rate) + 3
    return np.interp(t * rate, np.arange(k), r.random(k))
def sine(f, t): return np.sin(2 * np.pi * np.cumsum(np.broadcast_to(f, t.shape)) / SR)
def stereo(l, r=None):
    r = l if r is None else r
    return np.stack([l, r], 1)

def bed(kind, d=12.0):
    t = tm(d); n = len(t)
    def one(s):
        if kind == 'rain':
            drops = np.zeros(n); r = np.random.default_rng(s + 9)
            drops[r.integers(0, n, int(d * 260))] = r.random(int(d * 260)) ** 3 * 9
            return band(noise(n, s), 900, 9000, -0.2) * (0.8 + 0.2 * lfo(t, 0.6, s)) + band(drops, 1800, 7000) * 1.6
        if kind == 'wind':
            return band(noise(n, s), 180, 900, -0.8) * (0.25 + lfo(t, 0.55, s) ** 2) + band(noise(n, s + 1), 600, 1500, -0.5) * lfo(t, 0.8, s + 2) ** 3 * 0.7
        if kind in ('sea', 'surf'):
            rate = 0.22 if kind == 'sea' else 0.5
            sw = (0.5 - 0.5 * np.cos(2 * np.pi * (t * rate + s * 0.13))) ** 2
            return band(noise(n, s), 80, 700, -0.6) * (0.35 + 0.65 * sw) + band(noise(n, s + 3), 900, 5000, -0.4) * sw ** 3 * 0.5
        if kind == 'water':
            return band(noise(n, s), 120, 900, -0.5) * (0.5 + lfo(t, 1.7, s)) + band(noise(n, s + 4), 700, 2600) * lfo(t, 5, s + 5) ** 5 * 0.5
        if kind == 'room':
            return band(noise(n, s), 60, 500, -1)
        raise SystemExit('unknown bed ' + kind)
    x = stereo(one(1), one(2))
    # seamless loop: cross-fade the tail into the head
    k = SR; w = np.linspace(0, 1, k)[:, None]
    x[:k] = x[:k] * w + x[-k:] * (1 - w)
    return x[:-k]

def shot(kind):
    if kind == 'whoosh':
        t = tm(0.7); e = np.sin(np.pi * np.minimum(1, t / 0.7)) ** 3
        return stereo((band(noise(len(t), 3), 250, 900) * (1 - t / 0.7) + band(noise(len(t), 4), 900, 3500) * t / 0.7) * e)
    if kind == 'thunder':
        t = tm(3.2); e = env(t, 0.03, 0.9) * (0.5 + lfo(t, 7, 5))
        return stereo(band(noise(len(t), 5), 30, 260, -0.6) * e + band(noise(len(t), 6), 400, 3000) * env(t, 0.004, 0.09) * 0.5,
                      band(noise(len(t), 7), 30, 260, -0.6) * e + band(noise(len(t), 6), 400, 3000) * env(t, 0.004, 0.09) * 0.5)
    if kind == 'hit':
        t = tm(1.2)
        return stereo(sine(40 + 90 * np.exp(-t / 0.06), t) * env(t, 0.002, 0.28) + band(noise(len(t), 8), 60, 1400, -0.5) * env(t, 0.001, 0.12) * 0.7)
    if kind == 'wood':   # timber cracking
        t = tm(1.1); x = np.zeros(len(t)); r = np.random.default_rng(9)
        for k in range(16):
            at = 0 if k == 0 else r.random() ** 2 * 0.6
            tt = np.maximum(0, t - at)
            x += band(noise(len(t), 20 + k), 350, 3800) * np.exp(-tt / 0.014) * (t >= at) * (1.0 if k == 0 else 0.35 + r.random() * 0.4)
        return stereo(x + sine(70, t) * env(t, 0.002, 0.1) * 0.8)
    if kind == 'creak':
        t = tm(1.6); f = 95 + 60 * lfo(t, 3, 11)
        saw = (np.cumsum(f) / SR) % 1 - 0.5
        return stereo(band(saw, 250, 2200) * (0.3 + lfo(t, 14, 12)) * np.sin(np.pi * t / 1.6) ** 2)
    if kind == 'splash':
        t = tm(1.5)
        return stereo(band(noise(len(t), 13), 300, 7000, -0.4) * env(t, 0.03, 0.33), band(noise(len(t), 14), 300, 7000, -0.4) * env(t, 0.03, 0.33))
    if kind == 'stamp':
        t = tm(0.5)
        return stereo(sine(60 + 120 * np.exp(-t / 0.02), t) * env(t, 0.001, 0.09) + band(noise(len(t), 15), 900, 6000) * env(t, 0.001, 0.025) * 0.8)
    if kind == 'pop':
        t = tm(0.18)
        return stereo(sine(320 + 700 * t / 0.18, t) * env(t, 0.004, 0.05))
    if kind == 'tick':
        t = tm(0.09)
        return stereo(band(noise(len(t), 16), 1800, 6000) * env(t, 0.001, 0.012))
    if kind in ('chime', 'bell'):
        t = tm(3.0); f = 523.25 if kind == 'chime' else 196.0
        x = sum(sine(f * m, t) * np.exp(-t / (1.3 / (1 + i * 0.7))) * a for i, (m, a) in enumerate([(1, 1), (2.0, 0.45), (2.76, 0.3), (5.4, 0.12)]))
        return stereo(x * np.minimum(1, t / 0.005))
    if kind == 'hammer':
        t = tm(0.35)
        return stereo(sum(sine(f, t) * env(t, 0.001, 0.05) for f in (820, 1330, 2170)) * 0.3 + band(noise(len(t), 17), 500, 4000) * env(t, 0.001, 0.015))
    if kind == 'gull':
        t = tm(1.3); x = np.zeros(len(t))
        for at, d in ((0.0, 0.38), (0.45, 0.3), (0.82, 0.42)):
            m = (t >= at) & (t < at + d); u = (t[m] - at) / d
            x[m] += (sine(1500 - 500 * u + 120 * np.sin(u * 40), t[m]) + 0.4 * sine(3000 - 1000 * u, t[m])) * np.sin(np.pi * u) ** 1.5
        return stereo(x * 0.8, x)
    if kind == 'rise':   # a swell before a big moment
        t = tm(1.8); u = t / 1.8
        return stereo((band(noise(len(t), 18), 150, 800, -0.5) + band(noise(len(t), 19), 800, 4000) * u) * u ** 3 * np.minimum(1, (1.8 - t) / 0.08))
    raise SystemExit('unknown sound ' + kind)

BEDS = ['rain', 'wind', 'sea', 'surf', 'water', 'room']
SHOTS = ['whoosh', 'thunder', 'hit', 'wood', 'creak', 'splash', 'stamp', 'pop', 'tick', 'chime', 'bell', 'hammer', 'gull', 'rise']

def save(path, x):
    x = x / (np.abs(x).max() + 1e-9) * 0.89
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype('<i2').tobytes())

def build():
    os.makedirs('sfx', exist_ok=True)
    for k in BEDS: save(f'sfx/bed-{k}.wav', bed(k))
    for k in SHOTS: save(f'sfx/{k}.wav', shot(k))

if __name__ == '__main__':
    build(); print(len(BEDS), 'beds and', len(SHOTS), 'sounds -> sfx/')
