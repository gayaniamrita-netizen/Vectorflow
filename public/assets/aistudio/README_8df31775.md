# puppetcast

A Claude Code skill that turns a script and a voiceover into an animated 2D story video: characters that walk, act
and talk, painted layered sets with weather, a new shot on the spoken word, big captions and sound effects. It makes
9:16 Shorts and 16:9 long videos from the same scenes. Every picture is drawn in code.

## Install
```
git clone https://github.com/rkstory1/puppetcast.git ~/.claude/skills/puppetcast
```
Then in Claude Code, say: **make a puppetcast video about ...**

Claude checks your computer and installs what is missing (Node, ffmpeg, Python packages, Remotion), then asks for
your OK at each step: topic and titles, script, voice (record your own or use ElevenLabs), look, sound, render.

Needs macOS or Linux (Windows through WSL). ElevenLabs is optional and uses your own account. Music is yours to
supply. Remotion has its own licence terms: check them at remotion.dev if you use it for a company.

## Licence
MIT
