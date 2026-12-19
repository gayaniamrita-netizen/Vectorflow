"""script2tts.py -> voice/voice-tts.json from script.md (each part is "### NN Title" followed by a fenced block).
Prints parts, words, characters and the voice length at project.json "wpm" next to "target_seconds",
and warns about long dashes and questions (both read badly in text to speech)."""
import re, json, os
s = open('script.md').read()
blocks = re.findall(r'### (\d+) (.*?)\n```\n(.*?)\n```', s, re.S)
if not blocks: raise SystemExit('no parts found: every part needs "### NN Title" and a fenced block under it')
d = {n: b.strip() for n, _, b in blocks}
os.makedirs('voice/raw', exist_ok=True); json.dump(d, open('voice/voice-tts.json', 'w'), indent=1)
clean = lambda b: re.sub(r'\[[a-z ]+\]\s*', '', b)
w = sum(len(clean(b).split()) for b in d.values()); c = sum(len(clean(b)) for b in d.values())
cfg = json.load(open('project.json')); wpm = cfg.get('wpm', 155); tail = cfg.get('tail', 1.4)
print(f'{len(d)} parts, {w} words, {c} characters, about {w / wpm * 60 + tail:.0f} s of video at {wpm} words a minute')
tg = cfg.get('target_seconds')
if tg: print(f'target {tg} s: aim for about {round((tg - tail) * wpm / 60)} words (narrators differ; a slow one reads 120, so listen to part 01 first)')
for n, b in d.items():
    if '—' in b or '–' in b: print(f'  part {n}: long dash, rewrite as two sentences')
    if '?' in clean(b): print(f'  part {n}: a question; statements read better in TTS (keep it if you want it)')
    if re.search(r'\d', clean(b)): print(f'  part {n}: digits; write numbers the way they are said')
