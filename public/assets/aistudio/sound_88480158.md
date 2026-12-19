# Sound

Everything except the voice and music is synthesised by `sfx.py` from noise and tones.
- Beds (looped): rain wind sea surf water room. Effects: whoosh thunder hit wood creak splash stamp pop tick chime
  bell hammer gull rise.
- project.json: `"beds": [{"name":"rain","from":"4:then","to":"7:one","db":-31}]`,
  `"sfx": [{"name":"thunder","at":"4:1900","off":0.1,"db":-14}]`. Times are seconds or `part:word[:n]`.
  `db` for a bed is its loudness (LUFS, about -27 loud storm to -40 quiet room), for an effect its peak.
- `"file": "sfx/mine.wav"` plays the user's own sound.
- Music: the user puts a file they have the rights to in `music/` and names it in `"music"`; `music_lufs` -23 keeps
  it under the voice, and it ducks while someone speaks. Check it with `./py voiceband.py music/x.mp3`.
- A change of scene gets a whoosh, a number a hit, a card a pop, weather a bed. Quiet moments get less, not more.
