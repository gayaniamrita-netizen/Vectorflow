import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attachSFXToAnimation,
  classifySVGAsset,
  generateSFXParamsFromPrompt,
  SFXEngine,
  syncMasterTimelineSFX,
  type TimelinePlacementPrevState,
} from './sfxEngine';
import { normalizeProject } from './studioLogic';
import { DEFAULT_PROJECT } from './defaults';

function createMockAudioParam(initial = 0) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  return {
    value: initial,
    calls,
    setValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ method: 'setValueAtTime', args: [v, t] });
    },
    linearRampToValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ method: 'linearRampToValueAtTime', args: [v, t] });
    },
    exponentialRampToValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ method: 'exponentialRampToValueAtTime', args: [v, t] });
    },
    setTargetAtTime(v: number, t: number, tc: number) {
      this.value = v;
      calls.push({ method: 'setTargetAtTime', args: [v, t, tc] });
    },
    cancelScheduledValues(t: number) {
      calls.push({ method: 'cancelScheduledValues', args: [t] });
    },
  };
}

function createMockAudioContextClass() {
  const createdOscs: Array<{ type: string; frequency: ReturnType<typeof createMockAudioParam>; stopped: boolean }> = [];
  const createdFilters: Array<{ type: string; frequency: ReturnType<typeof createMockAudioParam>; Q: ReturnType<typeof createMockAudioParam> }> = [];
  const createdGains: Array<{ gain: ReturnType<typeof createMockAudioParam> }> = [];
  const createdPanners: Array<{ pan: ReturnType<typeof createMockAudioParam> }> = [];
  const createdBuffers: Array<{ stopped: boolean; loop: boolean }> = [];

  class MockAudioContext {
    public state: AudioContextState = 'running';
    public currentTime = 1.0;
    public sampleRate = 44100;
    public destination = {} as AudioDestinationNode;

    async resume() {
      this.state = 'running';
    }

    createGain() {
      const node = {
        gain: createMockAudioParam(1),
        connect: (dest: unknown) => dest,
      };
      createdGains.push(node);
      return node;
    }

    createBiquadFilter() {
      const node = {
        type: 'lowpass',
        frequency: createMockAudioParam(1000),
        Q: createMockAudioParam(1),
        connect: (dest: unknown) => dest,
      };
      createdFilters.push(node);
      return node;
    }

    createOscillator() {
      const node = {
        type: 'sine',
        frequency: createMockAudioParam(440),
        stopped: false,
        connect: (dest: unknown) => dest,
        start: () => {},
        stop: () => {
          node.stopped = true;
        },
      };
      createdOscs.push(node);
      return node;
    }

    createBufferSource() {
      const node = {
        buffer: null as AudioBuffer | null,
        loop: false,
        stopped: false,
        connect: (dest: unknown) => dest,
        start: () => {},
        stop: () => {
          node.stopped = true;
        },
      };
      createdBuffers.push(node);
      return node;
    }

    createStereoPanner() {
      const node = {
        pan: createMockAudioParam(0),
        connect: (dest: unknown) => dest,
      };
      createdPanners.push(node);
      return node;
    }

    createBuffer(_ch: number, len: number, sr: number) {
      const data = new Float32Array(len);
      return {
        sampleRate: sr,
        length: len,
        duration: len / sr,
        numberOfChannels: 1,
        getChannelData: () => data,
      } as unknown as AudioBuffer;
    }
  }

  return {
    MockAudioContext,
    createdOscs,
    createdFilters,
    createdGains,
    createdPanners,
    createdBuffers,
  };
}

test('classifySVGAsset assigns expected categories from DOM attributes and metadata', () => {
  const mkDomSvg = (attrs: Record<string, string>, title = '') =>
    ({
      id: attrs.id || '',
      className: { baseVal: attrs.class || '' },
      getAttribute: (name: string) => attrs[name] ?? null,
      querySelector: (sel: string) => (sel.includes('title') && title ? { textContent: title } : null),
    }) as unknown as SVGElement;

  assert.equal(classifySVGAsset(mkDomSvg({ id: 'hero-rocket-1' })).category, 'vehicle');
  assert.equal(classifySVGAsset(mkDomSvg({ 'data-name': 'baseline_chart_arrow' })).category, 'diagram');
  assert.equal(classifySVGAsset(mkDomSvg({ class: 'badge-icon-pill' })).category, 'ui');
  assert.equal(classifySVGAsset(mkDomSvg({ 'aria-label': 'cheerful_engineer_mascot' })).category, 'character');
  assert.equal(classifySVGAsset(mkDomSvg({ id: 'asset_1' }, 'gnss satellite radar')).category, 'tech');
  assert.equal(classifySVGAsset({ id: 'abstract_shape_99' }).category, 'default');
});

test('generateSFXParamsFromPrompt maps descriptive phrases into valid synth params', () => {
  const whoosh = generateSFXParamsFromPrompt('heavy paper airplane whoosh');
  assert.equal(whoosh.waveform, 'noise');
  assert.ok(whoosh.baseFreq < 220);
  assert.ok(whoosh.decay >= 0.35);
  assert.equal(whoosh.modulateByVelocity, true);

  const marker = generateSFXParamsFromPrompt('fast marker squeak');
  assert.ok(marker.filterFreq >= 2000);
  assert.ok(marker.qFactor >= 3);

  const retro = generateSFXParamsFromPrompt('digital retro blip');
  assert.equal(retro.waveform, 'sawtooth');
  assert.ok(retro.baseFreq >= 180);
  assert.ok(retro.attack <= 0.02);
});

test('SFXEngine synthesizes entry, modulates movement by velocity, stops draw at progress=1, and fades loops cleanly', async () => {
  const mock = createMockAudioContextClass();
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window: unknown }).window = { AudioContext: mock.MockAudioContext };

  try {
    const engine = new SFXEngine();
    await engine.unlock();

    // 1. Entry sounds across categories
    engine.playEntry('ui', 0.3);
    engine.playEntry('tech', 0.25);
    engine.playEntry('vehicle', 0.4);
    assert.ok(mock.createdOscs.length >= 4);
    assert.ok(mock.createdBuffers.length >= 1);

    // 2. Movement loop velocity modulation
    const oscCountBeforeMove = mock.createdOscs.length;
    engine.startMoveSound('rocket_1', 'vehicle');
    assert.equal(engine.getActiveLoopCounts().move, 1);
    const filterCountAfterStart = mock.createdFilters.length;
    const moveFilter = mock.createdFilters[filterCountAfterStart - 1];
    const moveOsc = mock.createdOscs[oscCountBeforeMove];

    engine.updateMoveSound('rocket_1', 12, 0.5);
    const highCutCalls = moveFilter.frequency.calls.filter((c) => c.method === 'setTargetAtTime');
    const highCutVal = Number(highCutCalls[highCutCalls.length - 1].args[0]);
    const highPitchCalls = moveOsc.frequency.calls.filter((c) => c.method === 'setTargetAtTime');
    const highPitchVal = Number(highPitchCalls[highPitchCalls.length - 1].args[0]);

    engine.updateMoveSound('rocket_1', 0, 0);
    const lowCutCalls = moveFilter.frequency.calls.filter((c) => c.method === 'setTargetAtTime');
    const lowCutVal = Number(lowCutCalls[lowCutCalls.length - 1].args[0]);
    const lowPitchCalls = moveOsc.frequency.calls.filter((c) => c.method === 'setTargetAtTime');
    const lowPitchVal = Number(lowPitchCalls[lowPitchCalls.length - 1].args[0]);

    assert.ok(highCutVal > lowCutVal, `Expected high speed filter (${highCutVal}) > idle (${lowCutVal})`);
    assert.ok(highPitchVal > lowPitchVal, `Expected high speed pitch (${highPitchVal}) > idle (${lowPitchVal})`);

    // 3. Draw sound stops at progress >= 1
    engine.startDrawSound('stroke_1', 0.45, 0.8);
    assert.equal(engine.getActiveLoopCounts().draw, 1);
    engine.startDrawSound('stroke_1', 1.0, 0.8);
    assert.equal(engine.getActiveLoopCounts().draw, 0);

    // 4. stopAllLoops clears loops with 50ms fade-out ramp
    engine.startDrawSound('stroke_2', 0.3, 0.7);
    assert.equal(engine.getActiveLoopCounts().move, 1);
    assert.equal(engine.getActiveLoopCounts().draw, 1);
    engine.stopAllLoops();
    assert.deepEqual(engine.getActiveLoopCounts(), { move: 0, draw: 0 });
  } finally {
    (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('attachSFXToAnimation and syncMasterTimelineSFX hook lifecycle safely', async () => {
  const mock = createMockAudioContextClass();
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window: unknown }).window = { AudioContext: mock.MockAudioContext };

  try {
    const engine = new SFXEngine();
    await engine.unlock();

    const listeners: Record<string, () => void> = {};
    const fakeSvg = {
      id: 'plane_svg',
      className: { baseVal: 'vehicle' },
      getAttribute: (n: string) => (n === 'id' ? 'plane_svg' : null),
      querySelector: () => null,
      addEventListener: (ev: string, fn: () => void) => {
        listeners[ev] = fn;
      },
      removeEventListener: (ev: string) => {
        delete listeners[ev];
      },
    } as unknown as SVGElement;

    const controller = attachSFXToAnimation(fakeSvg, { engine, durationSec: 1.5 });
    assert.ok(mock.createdBuffers.length >= 1, 'Entry sound should trigger on attach');
    controller.notifyPauseOrScrub();
    controller.destroy();
    assert.deepEqual(engine.getActiveLoopCounts(), { move: 0, draw: 0 });

    // Test syncMasterTimelineSFX with moving placement & dashed_beam overlay
    const project = normalizeProject({
      ...DEFAULT_PROJECT,
      assets: {
        plane: '<svg><path d="M0 0 L50 50"/></svg>',
      },
      scenes: [
        {
          id: 'sc_sfx_test',
          heading: 'Flight',
          narration: 'The plane flies across.',
          duration_sec: 4,
          placements: [
            {
              asset_id: 'plane',
              x: 0.2,
              y: 0.5,
              scale: 1,
              animation: 'slide_right',
              move_to_x: 0.8,
              move_to_y: 0.4,
            },
          ],
          overlays: [
            {
              id: 'ov_beam',
              kind: 'dashed_beam',
              x: 0.2,
              y: 0.5,
              to_x: 0.8,
              to_y: 0.4,
              enter_at: 0,
              duration: 1.0,
            },
          ],
        },
      ],
    });

    const prevMap = new Map<string, TimelinePlacementPrevState>();
    syncMasterTimelineSFX(engine, project, project.scenes[0], 0.2, 4, 1920, 1080, prevMap);
    assert.equal(engine.getActiveLoopCounts().draw, 1);

    syncMasterTimelineSFX(engine, project, project.scenes[0], 0.4, 4, 1920, 1080, prevMap);
    assert.equal(engine.getActiveLoopCounts().move, 1);

    syncMasterTimelineSFX(engine, project, project.scenes[0], 1.2, 4, 1920, 1080, prevMap);
    assert.equal(engine.getActiveLoopCounts().draw, 0);

    engine.stopAllLoops();
  } finally {
    (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('normalizeProject preserves SFX overrides and mixer settings safely', () => {
  const norm = normalizeProject({
    ...DEFAULT_PROJECT,
    sfx_auto_generate: false,
    sfx_muted: true,
    sfx_master_volume: 0.55,
    sfx_asset_overrides: {
      rocket: {
        category: 'vehicle',
        autoGenerate: true,
        prompt: 'heavy rocket thrust',
        params: {
          waveform: 'sawtooth',
          baseFreq: 110,
          filterFreq: 720,
          qFactor: 2.2,
          attack: 0.04,
          decay: 0.65,
          modulateByVelocity: true,
        },
      },
    },
    scenes: [
      {
        ...DEFAULT_PROJECT.scenes[0],
        placements: [
          {
            asset_id: Object.keys(DEFAULT_PROJECT.assets)[0],
            x: 0.5,
            y: 0.5,
            scale: 1,
            animation: 'fade_in',
            sfx_auto: false,
            sfx_prompt: 'crisp pop',
          },
        ],
      },
    ],
  });

  assert.equal(norm.sfx_auto_generate, false);
  assert.equal(norm.sfx_muted, true);
  assert.equal(norm.sfx_master_volume, 0.55);
  assert.equal(norm.sfx_asset_overrides?.rocket?.category, 'vehicle');
  assert.equal(norm.sfx_asset_overrides?.rocket?.params?.waveform, 'sawtooth');
  assert.equal(norm.scenes[0].placements[0].sfx_auto, false);
  assert.equal(norm.scenes[0].placements[0].sfx_prompt, 'crisp pop');
});
