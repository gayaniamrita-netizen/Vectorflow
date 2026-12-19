"""srt.py -> out/captions.srt from the timed words (script spelling), for upload as the subtitle file.
Lines up to about 42 characters, broken at sentence ends."""
import json, os
TL = json.load(open('remotion/src/timeline.json'))
def ts(t):
    h, r = divmod(t, 3600); m, s = divmod(r, 60)
    return f'{int(h):02d}:{int(m):02d}:{int(s):02d},{min(999, int(round((s % 1) * 1000))):03d}'
words = [w for p in TL['parts'] for w in p['words']]
cues, line = [], []
for i, w in enumerate(words):
    line.append(w)
    n = len(' '.join(x['t'] for x in line))
    nxt = len(words[i + 1]['t']) if i + 1 < len(words) else 0
    if w['t'][-1] in '.?!' or i == len(words) - 1 or n + nxt > 42:
        cues.append((line[0]['s'], line[-1]['e'] + .15, ' '.join(x['t'] for x in line))); line = []
os.makedirs('out', exist_ok=True)
with open('out/captions.srt', 'w') as f:
    for k, (a, b, t) in enumerate(cues, 1):
        if k < len(cues): b = min(b, cues[k][0] - .02)
        f.write(f'{k}\n{ts(a)} --> {ts(b)}\n{t}\n\n')
print(len(cues), 'captions -> out/captions.srt')
