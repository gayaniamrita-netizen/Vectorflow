"""est-timeline.py -> remotion/src/timeline.json ESTIMATED from script.md (project.json "wpm"), so the film can be built
and previewed before any voice exists. voice.py replaces it with the real timing."""
import json, re
s = open('script.md').read(); cfg = json.load(open('project.json'))
parts = [(int(n), re.sub(r'\[[a-z ]+\]\s*', '', b).split()) for n, b in re.findall(r'### (\d+) [^\n]*\n```\n(.*?)\n```', s, re.S)]
WPM, INTRO, TAIL = cfg.get('wpm', 155), cfg.get('intro', 0.15), cfg.get('tail', 1.4)
norm = lambda w: re.sub(r'[^a-z0-9]', '', w.lower())
out, t = [], INTRO
for n, ws in parts:
    per = [max(.18, len(norm(w)) * .055) + (.35 if w[-1] in '.!?' else .12 if w[-1] in ',;:' else 0) for w in ws]
    k = (len(ws) / WPM * 60) / sum(per); x = 0; words = []
    for w, d in zip(ws, per):
        words.append({'w': norm(w), 't': w, 's': round(t + x, 3), 'e': round(t + x + d * k * .85, 3)}); x += d * k
    out.append({'n': n, 'start': round(t, 3), 'dur': round(x, 3), 'words': words}); t += x + .15
json.dump({'fps': 30, 'intro': INTRO, 'end': round(t + TAIL, 3), 'estimated': True, 'parts': out}, open('remotion/src/timeline.json', 'w'), indent=1)
print(f'ESTIMATED timeline: {t + TAIL:.1f} s, {len(out)} parts')
