---
name: puppetcast
description: Make animated 2D story videos from a script and a voiceover, in the "true story told as a cartoon" style used for history, disaster, mystery and biography Shorts. Characters with real faces walk, run, point, cry and talk, in layered painted sets with weather and light, with a new shot every few seconds on the spoken word, big highlighted captions, name cards, big numbers, stamps and sound effects. Everything is drawn in code (SVG + Remotion), so the same scenes render as a 9:16 Short (1080x1920) and a 16:9 long video (1920x1080). Guides the user step by step and waits for their OK at every gate - install the tools, topic and titles, script, voice (their own recording or ElevenLabs), look, sound, render. Use it whenever the user asks for a puppetcast video, a 2D animated story or history video, an animated documentary Short, character animation for YouTube, TikTok or Reels, or says "make a video like those animated history channels".
---

# puppetcast: animated story videos from a script and a voice

You (Claude) run the whole pipeline; the user decides. At each gate show the result, ask one clear question and
wait. If the user says "do it all", merge gates, but still stop before anything that costs money (voice credits)
unless they already agreed to the cost. Talk in plain, friendly language and say what you are about to install or
run before you do it.

```
0. Setup     tools, once per computer                         gate: user OKs the install
1. Topic     researched story, 3 titles, the opening line     gate: user picks
2. Script    facts checked, written to be spoken              gate: user approves
3. Voice     the user's own recording, or ElevenLabs          gate: route and cost
4. Look      the first 10 to 15 s as stills                   gate: user OKs the look
5. Film      one shot per beat, every action on a word        (contact sheets, two passes)
6. Sound     ambience, effects, the user's music              gate: user listens
7. Render    video, checks, captions, upload copy             gate: user watches and uploads
```

Paths: `SKILL` = the folder of this file. Video folders live in `$PUPPETCAST_HOME` (default `~/puppetcast-videos`),
one per video. Commands run inside the video folder unless they say `remotion/`. `./py` is the skill's own Python.

## 0. Setup (first time on a computer)
1. `bash SKILL/scripts/setup.sh check`, show the list.
2. If something is missing, say what and why: Node.js 20+ and Remotion (the video engine), ffmpeg (audio and
   video), Python 3.9 to 3.13 with numpy and faster-whisper (finds the time of every spoken word on this computer).
   Ask "Shall I install these?", wait, then `bash SKILL/scripts/setup.sh install`. On a Mac without Homebrew the
   script prints the official command; it needs the user's password, so they run it themselves. Windows: use WSL.
3. `bash SKILL/scripts/setup.sh demo` renders contact sheets of the demo film (the 1900 Galveston hurricane, 27
   shots, estimated timing). Show them: this is what the style looks like. A new video folder never contains the
demo's shots, title or sounds: it starts with one placeholder shot.

## 1. Topic and titles (gate)
Read `references/research.md`. `bash SKILL/scripts/setup.sh new 001-short-story` makes the folder. Search with
`./py ytsearch.py "query" "query 2"`, fill `brief.md`, then show: why this story, 3 titles, the first spoken
sentence, the length (Short 45 to 60 s, or long 3 to 10 min). Set `"format": "short"` or `"long"` and
`"target_seconds"` in project.json.

## 2. Script (gate)
Read `references/script.md`. Check every fact at a good source and log it in brief.md. Write `script.md`
(`### NN Title` + one fenced block per part). Show it with the word count and wait for changes.

## 3. Voice (gate)
Ask which route, and give the cost of B first.
- **A. Own voice (or any audio they have).** One file of the whole script, or one per part, into `voice/orig/`.
- **B. ElevenLabs.** `./py script2tts.py && ./py tts.py --estimate` prints the characters and the likely
  credits (eleven_v3 has billed about half a credit per character; never more than one).
  After a yes: use the ElevenLabs connector if this Claude has one, or the user runs
  `export ELEVENLABS_API_KEY=...` in their terminal (never paste it in chat or write it into a file) and `./py tts.py`.
  Put the files in `voice/orig/` as 01.mp3, 02.mp3 ...
Narrators read at different speeds. Make part 01 first, check its length against `wpm`, and cut or add words
before making the rest. Ask whether they want a male or female narrator and check the voice's name.
Then `./py voice.py` (add `--fit 50` to shorten long pauses and speed up, 15% at most, toward a 50 s video; writes `voice/voice.wav` and the word timings) and `./py checkcues.py`. Read what it says it
heard differently: names are often only spelled differently; a real misread means that line needs a new take.
You can start step 4 before the voice exists with `./py est-timeline.py`.

## 4 and 5. Look, then film
Read `references/shots.md` and `references/kit.md`, and `references/lessons.md` before drawing anything.
- The film is `remotion/src/film/Video.tsx`: one list of `[Shot, start]`. A shot runs until the next one starts.
  Starts come from the voice: `ps(n)` (part n begins) or `cue(n, 'word')`.
- A new folder has `film/Video.tsx` and `film/shots.tsx` with one placeholder shot. The worked example is the demo
  film in `SKILL/templates/remotion/src/film/` (`shots1.tsx` to `shots3.tsx`, `people.tsx`): read it, then draw
  this story's own sets and acting. Do not ship the demo's scenes in a new video.
- A new shot every 2 to 4 seconds; inside it something new lands on its spoken word.
- **Look gate:** build the first 10 to 15 s, `./py stills.py first 15`, show the sheet, ask "Is this the look?"
- Check: `./py stills.py shots` (one still per shot), then one every 2 s:
  `cd remotion && node stills.mjs Short 0.5 out/s2 $(seq 1 2 55) && cd .. && bash sheet.sh remotion/out/s2`
  (`Long` for 16:9). Read every sheet at full size. Fix empty, flat, overlapping or cut-off frames. Do two passes.
- Real people are drawn as simple period cartoon figures only when the story is historical and treats them with
  respect; living people are not drawn or voiced. Deaths are shown without bodies or gore.

## 6. Sound (gate)
Read `references/sound.md`. `./py mix.py` makes the ambience and effects on this computer (no downloads), adds
the user's music if `"music"` in project.json names a file they have the rights to, and masters to -14 LUFS.
Play or send `out/mix.wav` and ask if anything is too loud or missing.

## 7. Render
```
cd remotion && nohup node render.mjs 1 Short > render.log 2>&1 &      # 1 = 1080p, 2 = 4K; Short or Long
cd .. && bash finish.sh Short                                          # out/<slug>-short.mp4 + flash check
./py srt.py                                                            # out/captions.srt
```
The render runs in the background; a one minute Short takes a few minutes on a recent laptop. Take 2 s stills from
the final file, read them once more, fill `upload.md` and show it. The user watches, uploads, and marks the video
"not made for kids" and, with an AI voice, "altered or synthetic content". Never sign in or upload for them.

## Files
| File | Does |
|---|---|
| `scripts/setup.sh` | check, install, new, demo |
| `scripts/ytsearch.py` | YouTube search results with views, age, length (no API key) |
| `scripts/script2tts.py`, `tts.py` | script to text-to-speech parts; ElevenLabs by API (key from the environment) |
| `scripts/voice.py`, `est-timeline.py` | word timings from the real voice, or an estimate |
| `scripts/checkcues.py`, `sheet.sh`, `flicker.py` | cue and shot order check; contact sheets; one-frame flash check |
| `scripts/sfx.py`, `mix.py`, `voiceband.py` | synthesised sounds; the -14 LUFS mix; music check |
| `scripts/stills.py` | stills and sheets of the opening, or one per shot |
| `scripts/srt.py`, `finish.sh`, `grain.py` | captions; final file; the paper texture |
| `templates/remotion/src/engine/` | the rig, acting, camera planes, sky, sea, weather, sets, captions and cards |
| `templates/remotion/src/film/`, `templates/demo/` | the demo film and its script and sound list |
| `templates/starter/`, `templates/project/` | what a new video starts with |
