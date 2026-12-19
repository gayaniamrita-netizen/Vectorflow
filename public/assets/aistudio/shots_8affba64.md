# How a shot is written

```tsx
export const Name: Shot = ({ start, end }) => {
  const { f, at, len } = useShot(start, end);          // f = frame in the shot, at(sec) = shot frame of a time
  const tI = at(cue(2, 'isaac'));                      // the frame where the voice says "Isaac"
  const cam = push(f, len, { x: 0, y: -420, w: 580, h: 740 }, { x: 0, y: -440, w: 460, h: 600 });
  const pose = kfPose(f, [[0, { ...EMO.warm }], [tI, { ...EMO.proud, ...G.lapel }, E.back]]);
  return (
    <Scene cam={cam}>
      <Sky k="gold" horizon={-250} sun={[300, -800, 60]} />
      <L p={0.4}><Sea k="gold" y={-290} /></L>            {/* far */}
      <L p={0.8}><Town y={-60} s={0.6} /></L>             {/* middle */}
      <L><Ground y={0} /><Puppet look={CAST.isaac} pose={pose} x={0} y={30} frame={f} /></L>
      <L p={1.25} blur={2}><Barrel x={-300} y={330} /></L> {/* foreground */}
      <NameCard name="ISAAC CLINE" sub="Weather chief" at={tI - 2} />
    </Scene>
  );
};
```
- World units: the ground is y = 0, up is negative, a grown figure is about 520 tall. The camera is a BOX
  (centre x, y, width, height) that is fitted into the frame, so one shot works in 9:16 and 16:9.
- In 9:16 the captions sit at 72% height and the Big number at the top: keep faces between 25% and 65%.
- Every shot has sky or wall, a far layer, a middle layer, the actors and, where the bottom is bare, a foreground
  prop. Move the camera in every shot (push, pull, pan), shake for impacts.
- Vary the framing shot to shot: wide, medium, close, insert (a paper, a ruler, a window), map, cross-section.
- 16:9 needs its own look at the cards: `const { portrait } = useAspect()` and move a Big to the side when it
  covers the subject.
