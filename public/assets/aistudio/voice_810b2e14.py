"""voice.py [audio file(s)] [--fit SECONDS] -> voice/voice.wav + remotion/src/timeline.json (every word with its time).
Takes the user's own recording or any text-to-speech audio: ONE file with the whole script, or one file per part
(voice/orig/01.mp3, 02.mp3 ...). With no argument it looks in voice/orig/. The audio itself is not changed unless you pass
--fit: then long pauses are shortened and the voice is sped up (15% at most) toward a video of that many seconds.
Words are found with faster-whisper on this computer, then matched to the script's own spelling, so captions and
every cue('...') read like the script. Prints what did not match, to spot a misread line.
MODEL=small.en by default; for another language set MODEL=large-v3-turbo and WLANG=hi / es / ..."""
import sys, os, re, json, glob, difflib, subprocess
import numpy as np

AUDIO = ('.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg')
argv = sys.argv[1:]; fit = None
if '--fit' in argv:
    i = argv.index('--fit'); fit = float(argv[i + 1]); del argv[i:i + 2]
files = argv or sorted(f for f in glob.glob('voice/orig/*') if f.lower().endswith(AUDIO))
if not files: raise SystemExit('no audio: put the voice in voice/orig/ or pass the file path')
s = open('script.md').read()
blocks = re.findall(r'### (\d+) [^\n]*\n```\n(.*?)\n```', s, re.S)
if not blocks: raise SystemExit('script.md: every part needs "### NN Title" and a fenced block under it')
parts = [(int(n), re.sub(r'\[[a-z ]+\]\s*', '', b).split()) for n, b in blocks]
cfg = json.load(open('project.json'))
INTRO, TAIL = cfg.get('intro', 0.15), cfg.get('tail', 1.4)
os.makedirs('voice', exist_ok=True)
ins = sum((['-i', f] for f in files), [])
flt = ''.join(f'[{i}:a]aresample=48000,aformat=channel_layouts=mono,apad=pad_dur={0.25 if i < len(files) - 1 else 0}[a{i}];' for i in range(len(files)))
flt += ''.join(f'[a{i}]' for i in range(len(files))) + f'concat=n={len(files)}:v=0:a=1[o]'
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', flt, '-map', '[o]', 'voice/voice.wav'], check=True)
if fit:
    def length(p): return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True, check=True).stdout)
    def filt(af, out): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'voice/voice.wav', '-af', af, out], check=True); os.replace(out, 'voice/voice.wav')
    was = length('voice/voice.wav')
    filt('silenceremove=stop_periods=-1:stop_duration=0.35:stop_threshold=-45dB:stop_silence=0.3', 'voice/fit.wav')
    want = max(1.0, fit - INTRO - TAIL)
    tempo = min(1.15, max(1.0, length('voice/voice.wav') / want))
    if tempo > 1.005: filt(f'atempo={tempo:.3f}', 'voice/fit.wav')
    now = length('voice/voice.wav')
    print(f'fit: voice {was:.1f} s -> {now:.1f} s (tempo {tempo:.2f})' + (f'; still over the target, cut about {now - want:.0f} s of script' if now > want + 1.5 else ''))
a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', 'voice/voice.wav', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
dur = len(a) / 16000
from faster_whisper import WhisperModel
m = WhisperModel(os.environ.get('MODEL', 'small.en'), device='cpu', compute_type='int8')
segs, _ = m.transcribe(a, word_timestamps=True, beam_size=5, language=os.environ.get('WLANG') or None)
ww = [{'text': w.word.strip(), 'start': w.start, 'end': w.end} for g in segs for w in g.words if w.end > w.start]
norm = lambda w: re.sub(r'[^a-z0-9]', '', w.lower())
sw = [w for _, ws in parts for w in ws]
A, B = [norm(w) for w in sw], [norm(w['text']) for w in ww]
out = [None] * len(sw)
sm = difflib.SequenceMatcher(None, A, B, autojunk=False)
bad = []
for tag, i1, i2, j1, j2 in sm.get_opcodes():
    if tag == 'equal':
        for q in range(i2 - i1): out[i1 + q] = (ww[j1 + q]['start'], ww[j1 + q]['end'])
        continue
    bad.append((' '.join(sw[i1:i2]), ' '.join(w['text'] for w in ww[j1:j2])))
    if i2 > i1:
        if j2 > j1: a0, b0 = ww[j1]['start'], ww[j2 - 1]['end']
        else:
            a0 = ww[j1 - 1]['end'] if j1 else 0
            b0 = ww[j1]['start'] if j1 < len(ww) else min(dur, a0 + 0.3 * (i2 - i1))
        weights = [len(norm(w)) + 2 for w in sw[i1:i2]]
        t = a0
        for q, wt in enumerate(weights):
            step = (b0 - a0) * wt / sum(weights); out[i1 + q] = (t, t + step); t += step
tl, i = [], 0
for n, ws in parts:
    words = [{'w': norm(w), 't': w, 's': round(INTRO + out[i + k][0], 3), 'e': round(INTRO + out[i + k][1], 3)} for k, w in enumerate(ws)]
    i += len(ws)
    tl.append({'n': n, 'start': words[0]['s'], 'dur': round(words[-1]['e'] - words[0]['s'], 3), 'words': words})
end = round(INTRO + dur + TAIL, 3)
json.dump({'fps': 30, 'intro': INTRO, 'end': end, 'estimated': False, 'parts': tl}, open('remotion/src/timeline.json', 'w'), indent=1)
matched = sum(x == 'equal' and (i2 - i1) or 0 for x, i1, i2, j1, j2 in sm.get_opcodes())
print(f'voice {dur:.1f} s, video {end:.1f} s; {matched}/{len(sw)} words heard exactly as written')
for x, y in bad: print(f'  script "{x}"  heard "{y}"')
