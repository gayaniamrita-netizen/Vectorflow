# The kit (remotion/src/engine)

**Characters** `<Puppet look pose x y s frame light rim tint tintK handL handR holdL holdR legs shadow rot />`
- `look`: skin, hair (slick side short updo long braids curly bob bald), hairColor, outfit (suit vest dress girl
  coat), top, trim, vest, tie, bottom, shoe, hat (bowler flatcap boater bonnet), hatColor, mustache, goatee,
  beard, glasses, child, pregnant, suspenders, bow, eye, seed. Ready: `CAST` in cast.ts, `crowd(i)` for extras.
- `pose`: lean hipY headTilt headX headY turn eyeX eyeY blink lids wide pupil browUp browIn smile open round
  mouthW talk tear sweat blush tremble shrug, hands lhx lhy rhx rhy (rest -70,-204 / 70,-204), feet lfx lfy rfx rfy.
- `EMO`: neutral warm happy proud determined worried scared shocked grieving tender.
- `G` gestures: hips behind lapel chin chest dismiss point pointUp raise cheer protect face belly clasp brace reach
  paper. `walk(f, {cps, stride, dir, phase})` and `run(...)` give `{pose, dx}`. `nod(f, at)`, `kfPose(f, keys)`.

**Camera and layers** `Scene cam shake vignette`, `L p blur` (p: 0 sky, 0.5 middle, 1 actors, 1.3 foreground),
`Wash`, `Glow`, `Grad`.

**Nature** `Sky k` (morning noon peach gold clear dusk dawn storm night), `Clouds`, `Sea`, `Wave`, `Rain`, `Wind`,
`Lightning at={[frames]}`, `Palm`, `Grass`, `Gull`, `Motes`, `Splash`.

**Sets** `House`, `Town`, `Ground`, `Boards`, `Seawall`, `Trestle`, `Plank`, `Jack`, `CoastMap`, `Lamppost`,
`Lantern`, `Wall`, `Window`, `Desk`, `OilLamp`, `Barometer`, `Frame`, `Chair`, `Barrel`, `Crate`, `Pot`.
A story needs its own sets: draw them in the same manner (dark outline, flat fill, one darker side, one light edge)
in the shot file.

**Words** (`at` = shot frame) `NameCard name sub`, `Big text sub count={[from,to,frames]} suffix`, `Stamp`,
`DateCard month day year`, `Tag text x y`. Captions are automatic; `theme.json` sets highlight colour and chunk size.
