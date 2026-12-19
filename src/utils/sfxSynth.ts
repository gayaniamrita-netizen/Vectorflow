import type { SceneItem, SfxBedType, SfxOneShotType } from '../types/studio';
import { collectSceneSfxEvents } from './studioLogic';

/**
 * Pure Web Audio API synthesizer ported from puppetcast/scripts/sfx.py.
 * Generates ambience beds and one-shot sound effects 100% locally in the browser
 * with zero downloads or external audio files.
 */

let sharedCtx: AudioContext | null = null;
let activeBedNodes: { source: AudioBufferSourceNode; gain: GainNode; type: SfxBedType } | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic PRNG for clean repeatable texture
  let seed = 1337;
  for (let i = 0; i < len; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 1073741823.5) - 1;
  }
  return buffer;
}

function triggerOneShotOnContext(
  ctx: AudioContext,
  dest: AudioNode,
  kind: SfxOneShotType,
  volume: number,
  whenSec: number,
): void {
  if (!kind || kind === 'none') return;
  const now = Math.max(ctx.currentTime, whenSec);
  const master = ctx.createGain();
  master.gain.setValueAtTime(volume, now);
  master.connect(dest);

  if (kind === 'whoosh') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.55);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.45);
    filter.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.9, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    src.connect(filter).connect(g).connect(master);
    src.start(now);
    src.stop(now + 0.55);
    return;
  }

  if (kind === 'thunder') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 2.2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, now);
    lp.frequency.exponentialRampToValueAtTime(85, now + 2.0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(1.0, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    src.connect(lp).connect(g).connect(master);
    src.start(now);
    src.stop(now + 2.2);
    return;
  }

  if (kind === 'hit' || kind === 'stamp') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startFreq = kind === 'stamp' ? 180 : 130;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.95, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'stamp' ? 0.25 : 0.45));
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.48);

    const snap = ctx.createBufferSource();
    snap.buffer = createNoiseBuffer(ctx, 0.08);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = kind === 'stamp' ? 2100 : 650;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.65, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    snap.connect(hp).connect(sg).connect(master);
    snap.start(now);
    snap.stop(now + 0.08);
    return;
  }

  if (kind === 'pop') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.75, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.16);
    return;
  }

  if (kind === 'tick') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.05);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.6, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    src.connect(bp).connect(g).connect(master);
    src.start(now);
    src.stop(now + 0.05);
    return;
  }

  if (kind === 'chime' || kind === 'bell') {
    const base = kind === 'chime' ? 523.25 : 196.0;
    const partials: ReadonlyArray<[number, number, number]> = [
      [1, 0.65, 1.5],
      [2.0, 0.3, 1.0],
      [2.76, 0.18, 0.7],
    ];
    for (const [mult, amp, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = base * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + decay);
      osc.connect(g).connect(master);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    }
    return;
  }

  if (kind === 'splash' || kind === 'wood') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, kind === 'splash' ? 0.9 : 0.45);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'splash' ? 1800 : 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.7, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'splash' ? 0.85 : 0.4));
    src.connect(bp).connect(g).connect(master);
    src.start(now);
    src.stop(now + (kind === 'splash' ? 0.9 : 0.45));
    return;
  }

  if (kind === 'hammer') {
    [820, 1330, 2170].forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g).connect(master);
      osc.start(now);
      osc.stop(now + 0.16);
    });
    return;
  }

  if (kind === 'creak' || kind === 'gull') {
    const osc = ctx.createOscillator();
    osc.type = kind === 'creak' ? 'sawtooth' : 'sine';
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'creak' ? 680 : 1600;
    if (kind === 'creak') {
      osc.frequency.setValueAtTime(98, now);
      osc.frequency.linearRampToValueAtTime(140, now + 0.5);
      osc.frequency.linearRampToValueAtTime(86, now + 1.0);
    } else {
      osc.frequency.setValueAtTime(1550, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.35);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.35, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'creak' ? 1.05 : 0.45));
    osc.connect(bp).connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 1.1);
    return;
  }

  if (kind === 'step') {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.62, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.1);

    const scuff = ctx.createBufferSource();
    scuff.buffer = createNoiseBuffer(ctx, 0.06);
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 620;
    lp.Q.value = 1.2;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.28, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    scuff.connect(lp).connect(sg).connect(master);
    scuff.start(now);
    scuff.stop(now + 0.06);
    return;
  }

  if (kind === 'cheer') {
    // Celebratory bright major arpeggio + soft applause shimmer
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = now + i * 0.055;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.32, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(g).connect(master);
      osc.start(start);
      osc.stop(start + 0.6);
    });
    const clap = ctx.createBufferSource();
    clap.buffer = createNoiseBuffer(ctx, 0.65);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.linearRampToValueAtTime(2400, now + 0.45);
    bp.Q.value = 0.7;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.001, now);
    cg.gain.linearRampToValueAtTime(0.35, now + 0.06);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    clap.connect(bp).connect(cg).connect(master);
    clap.start(now);
    clap.stop(now + 0.65);
    return;
  }

  if (kind === 'drill') {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(78, now);
    osc.frequency.linearRampToValueAtTime(92, now + 0.25);
    osc.frequency.linearRampToValueAtTime(74, now + 0.5);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 22;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 14;
    lfo.connect(lfoGain).connect(osc.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(bp).connect(g).connect(master);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.55);
    lfo.stop(now + 0.55);
    return;
  }

  if (kind === 'laser') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1760, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + 0.26);
    return;
  }

  if (kind === 'type') {
    [0, 0.075, 0.145].forEach((offset, idx) => {
      const start = now + offset;
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 0.03);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600 + idx * 450;
      bp.Q.value = 2.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.48, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.025);
      src.connect(bp).connect(g).connect(master);
      src.start(start);
      src.stop(start + 0.03);
    });
    return;
  }

  if (kind === 'transition') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.42);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(600, now);
    bp.frequency.exponentialRampToValueAtTime(3200, now + 0.18);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.39);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.65, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    src.connect(bp).connect(g).connect(master);
    src.start(now);
    src.stop(now + 0.42);
    return;
  }

  // 'rise' swell
  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, 1.4);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(220, now);
  bp.frequency.exponentialRampToValueAtTime(2800, now + 1.25);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.exponentialRampToValueAtTime(0.75, now + 1.15);
  g.gain.exponentialRampToValueAtTime(0.001, now + 1.38);
  src.connect(bp).connect(g).connect(master);
  src.start(now);
  src.stop(now + 1.4);
}

export function playSfxOneShot(kind: SfxOneShotType, volume = 0.28): void {
  if (!kind || kind === 'none') return;
  const ctx = getAudioContext();
  if (!ctx) return;
  triggerOneShotOnContext(ctx, ctx.destination, kind, volume, ctx.currentTime);
}

/**
 * Schedules every scene's sfx_hit and event-driven micro-SFX (placements,
 * camera moves, DiagramOverlay reveals, HUD badges) onto an export AudioContext
 * destination so exported videos stay identically synced with live playback.
 */
export function scheduleSfxEventsOffline(
  ctx: AudioContext,
  dest: AudioNode,
  scenes: SceneItem[],
  startOffsetSec?: number,
): number {
  const baseTime = startOffsetSec ?? ctx.currentTime + 0.02;
  let elapsed = 0;
  let scheduledCount = 0;

  for (const scene of scenes) {
    const dur = Math.max(0.5, scene.duration_sec || 5.0);
    if (scene.sfx_hit && scene.sfx_hit !== 'none') {
      triggerOneShotOnContext(ctx, dest, scene.sfx_hit, 0.22, baseTime + elapsed);
      scheduledCount += 1;
    }
    const events = collectSceneSfxEvents(scene);
    for (const ev of events) {
      triggerOneShotOnContext(ctx, dest, ev.sfx, ev.volume, baseTime + elapsed + ev.time);
      scheduledCount += 1;
    }
    elapsed += dur;
  }

  return scheduledCount;
}

export function stopSfxBed(): void {
  if (!activeBedNodes) return;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      activeBedNodes.gain.gain.cancelScheduledValues(ctx.currentTime);
      activeBedNodes.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
      const old = activeBedNodes.source;
      setTimeout(() => {
        try {
          old.stop();
        } catch {
          // Ignore already stopped source
        }
      }, 280);
    } else {
      activeBedNodes.source.stop();
    }
  } catch {
    // Ignore stop errors
  }
  activeBedNodes = null;
}

export function startSfxBed(kind: SfxBedType, volume = 0.09): void {
  if (!kind || kind === 'none') {
    stopSfxBed();
    return;
  }
  if (activeBedNodes && activeBedNodes.type === kind) return;
  stopSfxBed();

  const ctx = getAudioContext();
  if (!ctx) return;

  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, 4.0);
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  if (kind === 'rain') {
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 0.6;
  } else if (kind === 'wind') {
    filter.type = 'bandpass';
    filter.frequency.value = 460;
    filter.Q.value = 1.4;
  } else if (kind === 'sea' || kind === 'surf') {
    filter.type = 'lowpass';
    filter.frequency.value = kind === 'surf' ? 920 : 560;
  } else if (kind === 'water') {
    filter.type = 'bandpass';
    filter.frequency.value = 880;
    filter.Q.value = 0.9;
  } else {
    // room tone
    filter.type = 'lowpass';
    filter.frequency.value = 240;
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.35);

  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start();
  activeBedNodes = { source: src, gain, type: kind };
}
