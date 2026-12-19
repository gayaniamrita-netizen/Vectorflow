"""stills.py first [seconds=15] | shots  -> stills and contact sheets, without picking times by hand.
  first: one still a second for the opening (the look gate)     shots: one still per shot of Video.tsx
Add --short or --long to override project.json "format". Each run writes a new folder in remotion/out/."""
import sys, json, subprocess, glob, time, os
args = [a for a in sys.argv[1:] if not a.startswith('--')]
mode = args[0] if args else 'shots'
if mode not in ('first', 'shots'): raise SystemExit(__doc__)
if subprocess.run([sys.executable, 'checkcues.py']).returncode: raise SystemExit('fix the cues first')
fmt = 'Long' if '--long' in sys.argv else 'Short' if '--short' in sys.argv else ('Long' if json.load(open('project.json')).get('format') == 'long' else 'Short')
info = json.load(open('remotion/out/shots.json'))
if mode == 'first':
    n = float(args[1]) if len(args) > 1 else 15
    ts = [i + 0.5 for i in range(int(min(n, info['end'])))]
else:
    starts = [t for _, t in info['shots']] + [info['end']]
    ts = [a + (b - a) * 0.65 for a, b in zip(starts, starts[1:])]
out = f'out/{mode}-{fmt.lower()}-{time.strftime("%H%M%S")}'
subprocess.run(['node', 'stills.mjs', fmt, '0.5', out, *[f'{t:.1f}' for t in ts]], cwd='remotion', check=True)
subprocess.run(['bash', 'sheet.sh', 'remotion/' + out], check=True)
