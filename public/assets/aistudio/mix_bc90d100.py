"""mix.py -> out/mix.wav at -14 LUFS: the voice, ambience beds, sound effects and (only if you give one) music.
Reads project.json:
  "beds": [{"name": "rain", "from": "4:then", "to": "7:thirty-two", "db": -32}]   looped, 0.6 s fades
  "sfx":  [{"name": "thunder", "at": "4:1900", "off": 0.1, "db": -16}]          db = peak level before the master
  "music": "music/song.mp3"  (optional, your own file)   "music_lufs": -23        ducked under the voice
A time is seconds, or "part:word" / "part:word:2" (third time that word is said in the part), as cue() in the film.
"file": "path.wav" instead of "name" plays your own sound."""
import json, os, re, subprocess
import sfx as synth

cfg = json.load(open('project.json')); TL = json.load(open('remotion/src/timeline.json'))
END, INTRO = TL['end'], TL.get('intro', 0.15)
if TL.get('estimated'): raise SystemExit('timeline.json is still an estimate: run voice.py on the real voice first')
P = {p['n']: p['words'] for p in TL['parts']}
norm = lambda w: re.sub(r'[^a-z0-9]', '', w.lower())

def when(x):
    if isinstance(x, (int, float)): return float(x)
    bits = x.split(':'); n, w, k = int(bits[0]), norm(bits[1]), int(bits[2]) if len(bits) > 2 else 0
    hits = [y['s'] for y in P.get(n, []) if y['w'] == w]
    if k >= len(hits): raise SystemExit(f'sound time not found: {x}')
    return hits[k]

def ff(*a): return subprocess.run(['ffmpeg', '-hide_banner', *a], capture_output=True, text=True, check=True).stderr
def lufs(p): return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', ff('-i', p, '-af', 'ebur128', '-f', 'null', '-'))[-1])
def peak(p): return float(re.findall(r'max_volume: (-?[\d.]+) dB', ff('-i', p, '-af', 'volumedetect', '-f', 'null', '-'))[-1])

os.makedirs('out', exist_ok=True)
synth.build()
ins, f, fx = [], [], []
def add(path, opts=()):
    ins.extend([*opts, '-i', path]); return ins.count('-i') - 1
FMT = 'aresample=48000,aformat=channel_layouts=stereo'
pad = lambda t: f'adelay={int(t * 1000)}:all=1'

v = add('voice/voice.wav')
f.append(f'[{v}:a]{FMT},highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120,volume={-16 - lufs("voice/voice.wav"):.2f}dB,{pad(INTRO)},apad=whole_dur={END},asplit=2[vm][vs]')

for k, b in enumerate(cfg.get('beds', [])):
    path = b.get('file') or f"sfx/bed-{b['name']}.wav"
    a, z = when(b.get('from', 0)), when(b.get('to', END))
    d = max(0.3, z - a); fade = min(0.6, d / 3)
    i = add(path, ('-stream_loop', '-1'))
    g = b.get('db', -32) - lufs(path)
    f.append(f'[{i}:a]{FMT},atrim=0:{d:.3f},volume={g:.2f}dB,afade=t=in:d={fade:.2f},afade=t=out:st={d - fade:.3f}:d={fade:.2f},{pad(a)}[b{k}]'); fx.append(f'[b{k}]')
for k, e in enumerate(cfg.get('sfx', [])):
    path = e.get('file') or f"sfx/{e['name']}.wav"
    t = max(0.0, when(e['at']) + e.get('off', 0))
    i = add(path)
    f.append(f"[{i}:a]{FMT},volume={e.get('db', -14) - peak(path):.2f}dB,{pad(t)}[s{k}]"); fx.append(f'[s{k}]')

mus = cfg.get('music') or ''
if mus:
    if not os.path.exists(mus): raise SystemExit(f'music file not found: {mus}')
    i = add(mus, ('-stream_loop', '-1'))
    g = cfg.get('music_lufs', -23) - lufs(mus)
    f.append(f'[{i}:a]{FMT},atrim=0:{END},volume={g:.2f}dB,afade=t=in:d=1,afade=t=out:st={END - 2.5:.2f}:d=2.5[mu0]')
    f.append('[vs]asplit=2[vs1][vs2]')
    f.append('[mu0][vs1]sidechaincompress=threshold=0.02:ratio=4:attack=20:release=700[mu]')
    duck = '[vs2]'; fxm = ['[mu]']
else:
    duck = '[vs]'; fxm = []
if fx:
    f.append(f"{''.join(fx)}amix=inputs={len(fx)}:normalize=0,apad=whole_dur={END}[fx0]")
    # effects step back a little while someone is speaking
    f.append(f'[fx0]{duck}sidechaincompress=threshold=0.05:ratio=2:attack=15:release=350[fxd]')
    fxm.append('[fxd]')
else:
    f.append(f'{duck}anullsink')
mix = ['[vm]', *fxm]
f.append(f"{''.join(mix)}amix=inputs={len(mix)}:normalize=0,atrim=0:{END}[o]")
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(f), '-map', '[o]', '-c:a', 'pcm_f32le', 'out/mix-pre.wav'], check=True)

LIMIT = 'aresample=192000,alimiter=limit=0.8:level=false,aresample=48000'
g = -14 - lufs('out/mix-pre.wav')
for _ in range(3):   # the limiter eats a little loudness: correct for it
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'out/mix-pre.wav', '-af', f'volume={g:.2f}dB,{LIMIT}', 'out/mix.wav'], check=True)
    now = lufs('out/mix.wav')
    if abs(now + 14) < 0.25: break
    g += -14 - now
print(f'mix {lufs("out/mix.wav"):.1f} LUFS, peak {peak("out/mix.wav"):.1f} dB, {END:.1f} s, {len(cfg.get("beds", []))} beds, {len(cfg.get("sfx", []))} effects, music: {mus or "none"}')
