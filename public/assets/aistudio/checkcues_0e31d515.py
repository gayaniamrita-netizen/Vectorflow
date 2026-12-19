"""checkcues.py: every cue(part, 'word', occurrence) in remotion/src/*.tsx must be a word the voice says in that part
(as timeline.json has it), and the shots in Video.tsx must start in rising order. Run in the video folder after
every edit; a cue that is not found would stop the render."""
import json, re, glob
TL = json.load(open('remotion/src/timeline.json')); P = {p['n']: p for p in TL['parts']}
norm = lambda w: re.sub(r'[^a-z0-9]', '', w.lower())
def t(n, w, k=0):
    hits = [x['s'] for x in P[n]['words'] if x['w'] == norm(w)] if n in P else []
    return hits[k] if k < len(hits) else None
bad = n_cues = 0
for f in sorted(glob.glob('remotion/src/film/*.tsx')):
    for m in re.finditer(r"""cue\(\s*(\d+)\s*,\s*(['"])(.*?)\2\s*(?:,\s*(\d+)\s*)?\)""", open(f).read()):
        n, w, k = int(m.group(1)), m.group(3), int(m.group(4) or 0); n_cues += 1
        if t(n, w, k) is None:
            bad += 1; said = ' '.join(x['w'] for x in P[n]['words']) if n in P else '(no such part)'
            print(f'NOT FOUND in {f}: cue({n}, "{w}", {k})   part {n} says: {said}')
src = open('remotion/src/film/Video.tsx').read(); body = src[src.index('= [', src.index('LIST')):]; body = body[:body.index('];')]
starts = []
for name, expr in re.findall(r"\[\s*(\w+)\s*,\s*([^\[\]]+?)\s*\]", body):
    e = re.sub(r"cue\(\s*(\d+)\s*,\s*['\"](.*?)['\"]\s*(?:,\s*(\d+)\s*)?\)", lambda m: str(t(int(m.group(1)), m.group(2), int(m.group(3) or 0))), expr)
    e = re.sub(r"ps\((\d+)\)", lambda m: str(P[int(m.group(1))]['start']), e)
    e = re.sub(r"pe\((\d+)\)", lambda m: str(P[int(m.group(1))]['start'] + P[int(m.group(1))]['dur']), e)
    try: starts.append((name, eval(e, {'__builtins__': {}}, {})))
    except Exception: print('could not read the start of', name, ':', expr)
for (a, ta), (b, tb) in zip(starts, starts[1:]):
    if tb <= ta: bad += 1; print(f'ORDER: {b} starts at {tb:.2f} s, before or with {a} at {ta:.2f} s')
    elif tb - ta < 1.2: print(f'short shot: {a} lasts {tb - ta:.2f} s')
import os; os.makedirs('remotion/out', exist_ok=True); json.dump({'end': TL['end'], 'shots': starts}, open('remotion/out/shots.json', 'w'))
print(f'{n_cues} cues, {len(starts)} shots, {"all found, in order" if not bad else str(bad) + " problems"}' + (' (ESTIMATED timeline)' if TL.get('estimated') else ''))
raise SystemExit(1 if bad else 0)
