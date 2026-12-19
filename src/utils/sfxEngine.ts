import type {
  AISettings,
  Placement,
  ProjectData,
  SceneItem,
  SFXCategory,
  SFXCustomParams,
  SFXWaveform,
} from '../types/studio';
import { clamp, computePlacementTransform, extractJsonFromAIResponse } from './studioLogic';

// ============================================================================
// 1. SEMANTIC ASSET CLASSIFIER (AUTO-TAGGING)
// ============================================================================

export interface SVGAssetMetadataInput {
  id?: string;
  className?: string;
  dataName?: string;
  ariaLabel?: string;
  prompt?: string;
  label?: string;
  svgMarkup?: string;
}

export interface SVGClassificationResult {
  category: SFXCategory;
  matchedKeywords: string[];
  description: string;
}

const CATEGORY_RULES: Array<{
  category: SFXCategory;
  rx: RegExp;
  description: string;
}> = [
  {
    category: 'vehicle',
    rx: /\b(vehicle|plane|airplane|aircraft|jet|rocket|spacecraft|ship|boat|vessel|car|truck|train|helicopter|drone|submarine|shuttle|ufo)\b/i,
    description: 'Turbine hum & jet whoosh with velocity pitch shift',
  },
  {
    category: 'diagram',
    rx: /\b(diagram|chart|graph|line|arrow|pencil|marker|pen|path|axis|grid|ruler|curve|plot|blueprint|baseline|prism_line|arc)\b/i,
    description: 'Crisp pen/marker stroke scribble tied to drawing speed',
  },
  {
    category: 'ui',
    rx: /\b(ui|icon|badge|button|star|check|checkmark|card|pill|stamp|lock|shield|emblem|award|coin|tag|hud)\b/i,
    description: 'Clean tactile pop, chime, or soft wooden click',
  },
  {
    category: 'character',
    rx: /\b(character|organic|blob|person|human|engineer|worker|surveyor|hero|narrator|pilot|captain|host|mascot|creature|figure|boy|girl|man|woman|crew)\b/i,
    description: 'Playful rubbery bounce, airy pop & subtle cadence',
  },
  {
    category: 'tech',
    rx: /\b(tech|circuit|data|gear|cog|satellite|gnss|gps|laser|drill|tbm|total_station|prism|chip|cpu|robot|radar|sensor|machine|turbine|engine)\b/i,
    description: 'Digital FM blip, synth chirp & precision servo tick',
  },
];

function extractMetadataTokens(input: SVGElement | SVGAssetMetadataInput | string): string[] {
  if (typeof input === 'string') return [input];

  // Duck-typed DOM SVGElement check (safe in Node & SSR tests)
  if (typeof (input as SVGElement).getAttribute === 'function') {
    const el = input as SVGElement;
    const cls =
      typeof el.className === 'object' && el.className && 'baseVal' in el.className
        ? el.className.baseVal
        : el.getAttribute('class') || '';
    const titleEl = typeof el.querySelector === 'function' ? el.querySelector('title, desc') : null;
    return [
      el.id || el.getAttribute('id') || '',
      cls,
      el.getAttribute('data-name') || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('data-prompt') || '',
      titleEl?.textContent || '',
    ];
  }

  const meta = input as SVGAssetMetadataInput;
  return [
    meta.id || '',
    meta.className || '',
    meta.dataName || '',
    meta.ariaLabel || '',
    meta.prompt || '',
    meta.label || '',
    // Inspect explicit metadata inside raw SVG string too (id/data-name/aria-label)
    ...(meta.svgMarkup
      ? Array.from(meta.svgMarkup.matchAll(/(?:id|data-name|aria-label|class)=["']([^"']+)["']/gi)).map(
          (m) => m[1] || '',
        )
      : []),
  ];
}

/**
 * Inspects an SVG DOM element's `id`, `class`, `data-name`, `aria-label`, or prompt
 * metadata (or headless metadata object) to assign a semantic sound profile category.
 */
export function classifySVGAsset(
  svgElement: SVGElement | SVGAssetMetadataInput | string,
): SVGClassificationResult {
  const rawTokens = extractMetadataTokens(svgElement)
    .join(' ')
    .replace(/[_-]+/g, ' ')
    .trim();

  if (!rawTokens) {
    return {
      category: 'default',
      matchedKeywords: [],
      description: 'Smooth air whoosh on entry & subtle slide on motion',
    };
  }

  for (const rule of CATEGORY_RULES) {
    const matches = rawTokens.match(new RegExp(rule.rx.source, 'gi'));
    if (matches && matches.length > 0) {
      const unique = Array.from(new Set(matches.map((m) => m.toLowerCase())));
      return {
        category: rule.category,
        matchedKeywords: unique,
        description: rule.description,
      };
    }
  }

  return {
    category: 'default',
    matchedKeywords: [],
    description: 'Smooth air whoosh on entry & subtle slide on motion',
  };
}

// ============================================================================
// 2. AI SOUND PROMPT MAPPER (PROMPT -> WEB AUDIO PARAMETERS JSON)
// ============================================================================

export function generateSFXParamsFromPrompt(promptText: string): SFXCustomParams {
  const text = (promptText || '').toLowerCase().trim();
  let waveform: SFXWaveform = 'noise';
  let baseFreq = 380;
  let filterFreq = 1200;
  let qFactor = 2.2;
  let attack = 0.04;
  let decay = 0.32;
  let modulateByVelocity = true;

  if (!text) {
    return { waveform, baseFreq, filterFreq, qFactor, attack, decay, modulateByVelocity };
  }

  // Waveform inference
  if (/(buzz|saw|engine|turbine|drill|motor|laser|synth|sci[- ]?fi|retro|arcade|robot)/.test(text)) {
    waveform = 'sawtooth';
    baseFreq = 190;
    filterFreq = 1400;
    qFactor = 3.2;
  } else if (/(marker|squeak|chime|flute|wood|marimba|triangle|boing|bounce|bubble)/.test(text)) {
    waveform = 'triangle';
    baseFreq = 540;
    filterFreq = 1900;
    qFactor = 2.8;
  } else if (/(pop|bell|bling|ping|pure|soft|drop|water|glass|sparkle|ding)/.test(text)) {
    waveform = 'sine';
    baseFreq = 680;
    filterFreq = 2600;
    qFactor = 1.6;
  } else if (/(whoosh|wind|paper|airplane|air|brush|chalk|pencil|scribble|rustle|steam|rush)/.test(text)) {
    waveform = 'noise';
    baseFreq = 260;
    filterFreq = 1350;
    qFactor = 2.5;
  }

  // Specific object presets first, then apply acoustic weight/speed modifiers
  if (/(paper airplane|paper|wing|glide)/.test(text)) {
    waveform = 'noise';
    baseFreq = 320;
    filterFreq = 1150;
    qFactor = 2.9;
    attack = 0.05;
    decay = 0.36;
  } else if (/(marker squeak|dry[- ]?erase|chalk)/.test(text)) {
    waveform = /squeak/.test(text) ? 'triangle' : 'noise';
    baseFreq = /squeak/.test(text) ? 1120 : 840;
    filterFreq = 2900;
    qFactor = 5.4;
    attack = 0.015;
    decay = 0.18;
  }

  // Acoustic modifiers
  if (/(heavy|deep|bass|low|thunder|rumble|big|jet|boom)/.test(text)) {
    baseFreq = Math.max(65, Math.round(baseFreq * 0.48));
    filterFreq = Math.max(220, Math.round(filterFreq * 0.55));
    decay = Math.min(1.4, decay + 0.25);
  }
  if (/(light|tiny|high|chirp|squeak|crisp|sharp|spark|tick|click)/.test(text)) {
    baseFreq = Math.min(1800, Math.round(baseFreq * 1.45));
    filterFreq = Math.min(4800, Math.round(filterFreq * 1.55));
    qFactor = Math.min(8.5, qFactor + 1.5);
  }
  if (/(fast|quick|snappy|short|instant|blip|tap)/.test(text)) {
    attack = 0.01;
    decay = 0.14;
  } else if (/(slow|long|swell|fade|ambient|glide|smooth|soft)/.test(text)) {
    attack = 0.08;
    decay = 0.58;
  }
  if (/(static|fixed|constant|no velocity)/.test(text)) {
    modulateByVelocity = false;
  }

  return {
    waveform,
    baseFreq,
    filterFreq,
    qFactor: Math.round(qFactor * 10) / 10,
    attack: Math.round(attack * 1000) / 1000,
    decay: Math.round(decay * 1000) / 1000,
    modulateByVelocity,
  };
}

/**
 * Optional LLM-assisted refinement when the user has configured Gemini/OpenAI in AI Settings;
 * falls back cleanly to `generateSFXParamsFromPrompt` in offline/zero-key mode.
 */
export async function generateSFXParamsWithAI(
  promptText: string,
  aiSettings?: AISettings,
): Promise<{ params: SFXCustomParams; source: 'ai' | 'local' }> {
  const local = generateSFXParamsFromPrompt(promptText);
  if (!promptText.trim() || !aiSettings || aiSettings.provider === 'manual') {
    return { params: local, source: 'local' };
  }

  const sysPrompt = `Convert this sound description into Web Audio synthesizer JSON parameters ONLY:
{ "waveform": "noise"|"sine"|"triangle"|"sawtooth", "baseFreq": number(60..2400), "filterFreq": number(150..6000), "qFactor": number(0.5..12), "attack": number(0.005..0.5), "decay": number(0.05..1.5), "modulateByVelocity": boolean }
Description: "${promptText.replace(/"/g, '\\"')}"`;

  try {
    let rawText = '';
    if (aiSettings.provider === 'gemini' && aiSettings.geminiKey.trim()) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(aiSettings.geminiKey.trim())}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: aiSettings.geminiModel || 'gemini-2.5-flash',
            input: sysPrompt,
            store: false,
          }),
        },
      );
      if (res.ok) {
        const data = await res.json();
        rawText =
          (data?.outputs || []).find((o: { text?: string }) => o.text)?.text || '';
      }
    } else if (aiSettings.provider === 'openai' && aiSettings.openaiUrl.trim()) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (aiSettings.openaiKey.trim()) headers.Authorization = `Bearer ${aiSettings.openaiKey.trim()}`;
      const res = await fetch(`${aiSettings.openaiUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: aiSettings.openaiModel || 'gpt-4o-mini',
          messages: [{ role: 'user', content: sysPrompt }],
          temperature: 0.2,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        rawText = data?.choices?.[0]?.message?.content || '';
      }
    }

    if (rawText) {
      const parsed = extractJsonFromAIResponse(rawText) as Record<string, unknown>;
      const wf: SFXWaveform =
        parsed.waveform === 'sine' ||
        parsed.waveform === 'triangle' ||
        parsed.waveform === 'sawtooth' ||
        parsed.waveform === 'noise'
          ? parsed.waveform
          : local.waveform;
      return {
        source: 'ai',
        params: {
          waveform: wf,
          baseFreq: clamp(Number(parsed.baseFreq ?? local.baseFreq), 50, 3200),
          filterFreq: clamp(Number(parsed.filterFreq ?? local.filterFreq), 120, 8000),
          qFactor: clamp(Number(parsed.qFactor ?? local.qFactor), 0.4, 15),
          attack: clamp(Number(parsed.attack ?? local.attack), 0.005, 0.8),
          decay: clamp(Number(parsed.decay ?? local.decay), 0.04, 2.0),
          modulateByVelocity:
            typeof parsed.modulateByVelocity === 'boolean'
              ? parsed.modulateByVelocity
              : local.modulateByVelocity,
        },
      };
    }
  } catch {
    // Offline or network failure cleanly uses deterministic acoustic mapper
  }

  return { params: local, source: 'local' };
}

// ============================================================================
// 3. WEB AUDIO PROCEDURAL SYNTHESIZER (SFXEngine)
// ============================================================================

interface ActiveMoveLoop {
  id: string;
  category: SFXCategory;
  gainNode: GainNode;
  filterNode: BiquadFilterNode;
  osc?: OscillatorNode;
  subOsc?: OscillatorNode;
  noiseSrc?: AudioBufferSourceNode;
  panner?: StereoPannerNode;
  params?: SFXCustomParams;
  lastUpdateMs: number;
}

interface ActiveDrawLoop {
  id: string;
  gainNode: GainNode;
  filterNode: BiquadFilterNode;
  lfoOsc: OscillatorNode;
  lfoGain: GainNode;
  noiseSrc: AudioBufferSourceNode;
  squeakOsc?: OscillatorNode;
  lastProgress: number;
}

export class SFXEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 0.72;
  private autoGenerate = true;
  private moveLoops = new Map<string, ActiveMoveLoop>();
  private drawLoops = new Map<string, ActiveDrawLoop>();
  private unlockBound = false;

  constructor() {
    this.bindAutoplayUnlock();
  }

  private bindAutoplayUnlock(): void {
    if (
      this.unlockBound ||
      typeof window === 'undefined' ||
      typeof window.addEventListener !== 'function'
    ) {
      return;
    }
    this.unlockBound = true;
    const handler = () => {
      void this.unlock();
    };
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('keydown', handler, { passive: true });
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
    if (muted) this.stopAllLoops();
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clamp(Number(volume) || 0, 0, 1);
    this.syncMasterGain();
  }

  public isAutoGenerateEnabled(): boolean {
    return this.autoGenerate;
  }

  public setAutoGenerate(enabled: boolean): void {
    this.autoGenerate = enabled;
    if (!enabled) this.stopAllLoops();
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.masterVolume;
    try {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    } catch {
      // Ignore torn-down contexts
    }
  }

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = null;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    return ctx.state === 'running';
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    // 2.5s deterministic pink-tinted noise buffer for smooth, non-harsh sweeps & draw textures
    const len = Math.floor(ctx.sampleRate * 2.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const out = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let seed = 4242;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = seed / 1073741823.5 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      out[i] = clamp((b0 + b1 + b2 + white * 0.18) * 1.4, -1, 1);
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  // --- 1) ENTRY SFX ---

  public playEntry(
    category: SFXCategory,
    duration = 0.35,
    customParams?: SFXCustomParams,
  ): void {
    if (this.muted || !this.autoGenerate) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const dur = clamp(duration, 0.08, 1.8);

    // Custom AI Prompt Parameter Synth
    if (customParams) {
      this.playCustomParamsOneShot(ctx, this.masterGain, now, customParams, 0.32);
      return;
    }

    if (category === 'ui') {
      // Crisp pop + bright chime harmonic
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + Math.min(0.14, dur * 0.45));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + Math.min(0.28, dur));
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + Math.min(0.32, dur + 0.04));

      const bell = ctx.createOscillator();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(1318.5, now + 0.02);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.001, now + 0.02);
      bg.gain.linearRampToValueAtTime(0.12, now + 0.035);
      bg.gain.exponentialRampToValueAtTime(0.0008, now + Math.min(0.4, dur));
      bell.connect(bg).connect(this.masterGain);
      bell.start(now + 0.02);
      bell.stop(now + Math.min(0.45, dur + 0.05));
      return;
    }

    if (category === 'tech') {
      // Fast FM digital synth chirp / blip
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      carrier.type = 'square';
      carrier.frequency.setValueAtTime(520, now);
      carrier.frequency.exponentialRampToValueAtTime(1380, now + 0.08);
      mod.type = 'sine';
      mod.frequency.setValueAtTime(140, now);
      modGain.gain.setValueAtTime(280, now);
      modGain.gain.exponentialRampToValueAtTime(20, now + 0.14);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2600, now);
      lp.Q.value = 3.0;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);

      mod.connect(modGain).connect(carrier.frequency);
      carrier.connect(lp).connect(g).connect(this.masterGain);
      mod.start(now);
      carrier.start(now);
      mod.stop(now + 0.2);
      carrier.stop(now + 0.2);
      return;
    }

    if (category === 'character') {
      // Playful rubbery bounce / airy pop
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(490, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(310, now + 0.22);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.3, now + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
      return;
    }

    if (category === 'diagram') {
      // Crisp marker tap & short dry-erase brush
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1900, now);
      hp.frequency.exponentialRampToValueAtTime(3400, now + 0.14);
      hp.Q.value = 3.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
      src.connect(hp).connect(g).connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.2);
      return;
    }

    // 'vehicle' or 'default': bandpass noise sweep + subtle turbine harmonic for vehicles
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(category === 'vehicle' ? 220 : 340, now);
    bp.frequency.exponentialRampToValueAtTime(category === 'vehicle' ? 1900 : 1600, now + dur * 0.72);
    bp.Q.value = category === 'vehicle' ? 2.8 : 1.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(category === 'vehicle' ? 0.34 : 0.24, now + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    noise.connect(bp).connect(g).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + dur + 0.04);

    if (category === 'vehicle') {
      const turb = ctx.createOscillator();
      turb.type = 'sawtooth';
      turb.frequency.setValueAtTime(92, now);
      turb.frequency.exponentialRampToValueAtTime(165, now + dur * 0.8);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.001, now);
      tg.gain.linearRampToValueAtTime(0.11, now + dur * 0.25);
      tg.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      turb.connect(lp).connect(tg).connect(this.masterGain);
      turb.start(now);
      turb.stop(now + dur + 0.04);
    }
  }

  private playCustomParamsOneShot(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    p: SFXCustomParams,
    peakVol = 0.28,
  ): void {
    const atk = clamp(p.attack, 0.005, 0.6);
    const dec = clamp(p.decay, 0.04, 1.8);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(clamp(p.filterFreq * 0.65, 80, 9000), now);
    filter.frequency.exponentialRampToValueAtTime(clamp(p.filterFreq, 120, 10000), now + atk + dec * 0.5);
    filter.Q.value = clamp(p.qFactor, 0.4, 14);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peakVol, now + atk);
    g.gain.exponentialRampToValueAtTime(0.0008, now + atk + dec);

    filter.connect(g).connect(dest);

    if (p.waveform === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      src.loop = true;
      src.connect(filter);
      src.start(now);
      src.stop(now + atk + dec + 0.05);
    } else {
      const osc = ctx.createOscillator();
      osc.type = p.waveform;
      osc.frequency.setValueAtTime(clamp(p.baseFreq, 40, 4000), now);
      osc.frequency.exponentialRampToValueAtTime(clamp(p.baseFreq * 1.35, 50, 4500), now + atk + dec * 0.6);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + atk + dec + 0.05);
    }
  }

  // --- 2) CONTINUOUS VELOCITY-MODULATED MOVEMENT SFX ---

  public startMoveSound(
    id: string,
    category: SFXCategory,
    customParams?: SFXCustomParams,
  ): void {
    if (this.muted || !this.autoGenerate || this.moveLoops.has(id)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, now);

    const filterNode = ctx.createBiquadFilter();
    filterNode.type = 'bandpass';
    filterNode.frequency.setValueAtTime(
      customParams ? customParams.filterFreq : category === 'vehicle' ? 320 : 620,
      now,
    );
    filterNode.Q.value = customParams ? customParams.qFactor : category === 'vehicle' ? 2.6 : 1.3;

    let panner: StereoPannerNode | undefined;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      filterNode.connect(gainNode).connect(panner).connect(this.masterGain);
    } else {
      filterNode.connect(gainNode).connect(this.masterGain);
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.getNoiseBuffer(ctx);
    noiseSrc.loop = true;

    let osc: OscillatorNode | undefined;
    let subOsc: OscillatorNode | undefined;

    if (customParams && customParams.waveform !== 'noise') {
      osc = ctx.createOscillator();
      osc.type = customParams.waveform;
      osc.frequency.setValueAtTime(clamp(customParams.baseFreq, 40, 3600), now);
      const oscG = ctx.createGain();
      oscG.gain.value = 0.55;
      osc.connect(oscG).connect(filterNode);
      osc.start(now);
    } else if (category === 'vehicle' || category === 'tech') {
      osc = ctx.createOscillator();
      osc.type = category === 'vehicle' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(category === 'vehicle' ? 88 : 260, now);
      const oscGain = ctx.createGain();
      oscGain.gain.value = category === 'vehicle' ? 0.25 : 0.16;
      osc.connect(oscGain).connect(filterNode);
      osc.start(now);

      if (category === 'vehicle') {
        subOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(46, now);
        const subG = ctx.createGain();
        subG.gain.value = 0.35;
        subOsc.connect(subG).connect(gainNode);
        subOsc.start(now);
      }
    }

    const noiseG = ctx.createGain();
    noiseG.gain.value = customParams && customParams.waveform !== 'noise' ? 0.22 : 0.72;
    noiseSrc.connect(noiseG).connect(filterNode);
    noiseSrc.start(now);

    this.moveLoops.set(id, {
      id,
      category,
      gainNode,
      filterNode,
      osc,
      subOsc,
      noiseSrc,
      panner,
      params: customParams,
      lastUpdateMs: performance.now(),
    });
  }

  /**
   * Maps pixel-per-frame speed (`velocity = Math.hypot(vx, vy)`) & horizontal direction
   * continuously to filter cutoff frequency, gain, and engine/synth pitch.
   */
  public updateMoveSound(
    id: string,
    velocity: number,
    direction = 0,
    customParams?: SFXCustomParams,
  ): void {
    if (this.muted || !this.autoGenerate) return;
    const loop = this.moveLoops.get(id);
    const ctx = this.ctx;
    if (!loop || !ctx) return;

    const now = ctx.currentTime;
    const speedNorm = clamp(velocity / 14, 0, 1); // ~14 px/frame saturates smoothly
    const params = customParams ?? loop.params;
    const modEnabled = params ? params.modulateByVelocity : true;
    const effectiveSpeed = modEnabled ? speedNorm : speedNorm > 0.02 ? 0.65 : 0;

    // Velocity below threshold cleanly fades gain to 0
    const targetGain =
      velocity <= 0.15
        ? 0.0001
        : (loop.category === 'vehicle' ? 0.22 : 0.14) * clamp(0.2 + effectiveSpeed * 0.8, 0, 1);

    const baseCut = params ? params.filterFreq * 0.55 : loop.category === 'vehicle' ? 240 : 420;
    const topCut = params ? params.filterFreq * 1.95 : loop.category === 'vehicle' ? 2200 : 1750;
    const cutoff = baseCut + (topCut - baseCut) * effectiveSpeed;

    loop.gainNode.gain.setTargetAtTime(targetGain, now, 0.035);
    loop.filterNode.frequency.setTargetAtTime(clamp(cutoff, 90, 9000), now, 0.04);

    if (loop.osc) {
      const baseF = params
        ? params.baseFreq
        : loop.category === 'vehicle'
          ? 76
          : loop.category === 'tech'
            ? 240
            : 180;
      const pitchMult = 1 + effectiveSpeed * (loop.category === 'vehicle' ? 1.25 : 0.75);
      loop.osc.frequency.setTargetAtTime(clamp(baseF * pitchMult, 40, 4000), now, 0.04);
    }
    if (loop.subOsc) {
      loop.subOsc.frequency.setTargetAtTime(42 + effectiveSpeed * 38, now, 0.04);
    }
    if (loop.panner) {
      loop.panner.pan.setTargetAtTime(clamp(direction, -0.75, 0.75), now, 0.05);
    }
    loop.lastUpdateMs = performance.now();
  }

  public stopMoveSound(id: string): void {
    const loop = this.moveLoops.get(id);
    if (!loop) return;
    this.moveLoops.delete(id);
    const ctx = this.ctx;
    if (ctx) {
      const now = ctx.currentTime;
      try {
        // 50ms fade-out ramp prevents audio clicking/popping
        loop.gainNode.gain.cancelScheduledValues(now);
        loop.gainNode.gain.setValueAtTime(Math.max(0.0001, loop.gainNode.gain.value), now);
        loop.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.05);
      } catch {
        // Ignore ramp errors on closed context
      }
      setTimeout(() => {
        try {
          loop.noiseSrc?.stop();
          loop.osc?.stop();
          loop.subOsc?.stop();
        } catch {
          // Already stopped
        }
      }, 70);
    }
  }

  // --- 3) REAL-TIME STROKE / PATH DRAWING SFX ---

  /**
   * Triggers/modulates pen-on-paper / dry-erase marker sound synced to SVG
   * `stroke-dashoffset` or progress reveals (`0..1`). Stops cleanly when `progress >= 1`.
   */
  public startDrawSound(
    id: string,
    progress: number,
    speed: number,
    customParams?: SFXCustomParams,
  ): void {
    if (progress >= 1 || speed <= 0.001 || this.muted || !this.autoGenerate) {
      this.stopDrawSound(id);
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    let loop = this.drawLoops.get(id);
    if (!loop) {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getNoiseBuffer(ctx);
      noiseSrc.loop = true;

      const filterNode = ctx.createBiquadFilter();
      filterNode.type = 'bandpass';
      filterNode.frequency.setValueAtTime(customParams?.filterFreq || 2650, now);
      filterNode.Q.value = customParams?.qFactor || 3.4;

      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, now);

      // LFO modulates micro-amplitude grain to emulate pen nib friction on paper
      const lfoOsc = ctx.createOscillator();
      lfoOsc.type = 'sine';
      lfoOsc.frequency.setValueAtTime(24, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0.035, now);

      lfoOsc.connect(lfoGain).connect(gainNode.gain);
      noiseSrc.connect(filterNode).connect(gainNode).connect(this.masterGain);

      let squeakOsc: OscillatorNode | undefined;
      if (customParams && customParams.waveform !== 'noise') {
        squeakOsc = ctx.createOscillator();
        squeakOsc.type = customParams.waveform;
        squeakOsc.frequency.setValueAtTime(customParams.baseFreq, now);
        const sqG = ctx.createGain();
        sqG.gain.value = 0.14;
        squeakOsc.connect(sqG).connect(filterNode);
        squeakOsc.start(now);
      }

      noiseSrc.start(now);
      lfoOsc.start(now);

      loop = {
        id,
        gainNode,
        filterNode,
        lfoOsc,
        lfoGain,
        noiseSrc,
        squeakOsc,
        lastProgress: progress,
      };
      this.drawLoops.set(id, loop);
    }

    const normSpeed = clamp(speed * 2.2, 0, 1);
    const targetVol = clamp(0.045 + normSpeed * 0.12, 0, 0.18);
    const centerHz = (customParams?.filterFreq || 2400) + normSpeed * 1400;
    loop.gainNode.gain.setTargetAtTime(targetVol, now, 0.025);
    loop.filterNode.frequency.setTargetAtTime(clamp(centerHz, 700, 7500), now, 0.03);
    loop.lfoOsc.frequency.setTargetAtTime(16 + normSpeed * 28, now, 0.03);
    loop.lastProgress = progress;
  }

  public stopDrawSound(id: string): void {
    const loop = this.drawLoops.get(id);
    if (!loop) return;
    this.drawLoops.delete(id);
    const ctx = this.ctx;
    if (ctx) {
      const now = ctx.currentTime;
      try {
        loop.gainNode.gain.cancelScheduledValues(now);
        loop.gainNode.gain.setValueAtTime(Math.max(0.0001, loop.gainNode.gain.value), now);
        loop.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.05);
      } catch {
        // Ignore ramp errors
      }
      setTimeout(() => {
        try {
          loop.noiseSrc.stop();
          loop.lfoOsc.stop();
          loop.squeakOsc?.stop();
        } catch {
          // Already stopped
        }
      }, 70);
    }
  }

  public stopAllLoops(): void {
    for (const id of Array.from(this.moveLoops.keys())) {
      this.stopMoveSound(id);
    }
    for (const id of Array.from(this.drawLoops.keys())) {
      this.stopDrawSound(id);
    }
  }

  public getActiveLoopCounts(): { move: number; draw: number } {
    return { move: this.moveLoops.size, draw: this.drawLoops.size };
  }
}

export const sfxEngine = new SFXEngine();

// ============================================================================
// 4. DOM ANIMATION INTEGRATION HOOK (attachSFXToAnimation)
// ============================================================================

export interface SVGAnimationHookConfig {
  id?: string;
  category?: SFXCategory;
  prompt?: string;
  customParams?: SFXCustomParams;
  durationSec?: number;
  paused?: boolean;
  engine?: SFXEngine;
}

export interface AttachedSFXController {
  notifyStart: () => void;
  notifyPauseOrScrub: () => void;
  destroy: () => void;
}

/**
 * Attaches automatic real-time entry, velocity movement (`dx, dy`), and
 * `stroke-dashoffset` drawing sounds to an animated SVG DOM element.
 */
export function attachSFXToAnimation(
  svgElement: SVGElement,
  animationConfig: SVGAnimationHookConfig = {},
): AttachedSFXController {
  const engine = animationConfig.engine ?? sfxEngine;
  const classified = classifySVGAsset(svgElement);
  const category = animationConfig.category ?? classified.category;
  const customParams =
    animationConfig.customParams ??
    (animationConfig.prompt ? generateSFXParamsFromPrompt(animationConfig.prompt) : undefined);
  const id = animationConfig.id || svgElement.id || `svg_anim_${Date.now()}`;

  let rafId: number | null = null;
  let lastX: number | null = null;
  let lastY: number | null = null;
  let lastDashOffset: number | null = null;
  let started = false;
  let destroyed = false;

  const sampleMotion = () => {
    if (destroyed) return;
    if (animationConfig.paused) {
      engine.stopMoveSound(id);
      engine.stopDrawSound(id);
      rafId = requestAnimationFrame(sampleMotion);
      return;
    }

    if (typeof svgElement.getBoundingClientRect === 'function') {
      const rect = svgElement.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      if (lastX !== null && lastY !== null) {
        const dx = cx - lastX;
        const dy = cy - lastY;
        const vel = Math.hypot(dx, dy);
        if (vel > 0.25) {
          engine.startMoveSound(id, category, customParams);
          engine.updateMoveSound(id, vel, clamp(dx / 10, -1, 1), customParams);
        } else {
          engine.updateMoveSound(id, 0, 0, customParams);
        }
      }
      lastX = cx;
      lastY = cy;
    }

    // Track SVG stroke-dashoffset reveal if any <path> child is animating strokeDashoffset
    const pathEl =
      typeof svgElement.querySelector === 'function'
        ? (svgElement.querySelector('path') as SVGGeometryElement | null)
        : null;
    if (pathEl && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const cs = window.getComputedStyle(pathEl);
      const offset = parseFloat(cs.strokeDashoffset || '0');
      const totalLen =
        typeof pathEl.getTotalLength === 'function' ? Math.max(1, pathEl.getTotalLength()) : 200;
      if (Number.isFinite(offset) && offset > 0.5) {
        const progress = clamp(1 - offset / totalLen, 0, 1);
        const dOffset = lastDashOffset !== null ? Math.abs(lastDashOffset - offset) : 0;
        const drawSpeed = dOffset / Math.max(1, totalLen * 0.016);
        if (drawSpeed > 0.01 && progress < 1) {
          engine.startDrawSound(id, progress, drawSpeed, customParams);
        } else if (progress >= 1) {
          engine.stopDrawSound(id);
        }
        lastDashOffset = offset;
      } else if (lastDashOffset !== null) {
        engine.stopDrawSound(id);
        lastDashOffset = null;
      }
    }

    rafId = requestAnimationFrame(sampleMotion);
  };

  const notifyStart = () => {
    if (destroyed || started) return;
    started = true;
    engine.playEntry(category, Math.min(0.45, (animationConfig.durationSec || 1.2) * 0.35), customParams);
    if (rafId === null && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(sampleMotion);
    }
  };

  const notifyPauseOrScrub = () => {
    engine.stopMoveSound(id);
    engine.stopDrawSound(id);
    lastX = null;
    lastY = null;
    lastDashOffset = null;
    started = false;
  };

  const onAnimEnd = () => {
    engine.stopMoveSound(id);
    engine.stopDrawSound(id);
  };

  if (typeof svgElement.addEventListener === 'function') {
    svgElement.addEventListener('animationstart', notifyStart);
    svgElement.addEventListener('animationend', onAnimEnd);
  }
  notifyStart();

  return {
    notifyStart,
    notifyPauseOrScrub,
    destroy: () => {
      destroyed = true;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (typeof svgElement.removeEventListener === 'function') {
        svgElement.removeEventListener('animationstart', notifyStart);
        svgElement.removeEventListener('animationend', onAnimEnd);
      }
      engine.stopMoveSound(id);
      engine.stopDrawSound(id);
    },
  };
}

// ============================================================================
// 5. MASTER TIMELINE SYNC FOR CANVAS ENGINE
// ============================================================================

export interface TimelinePlacementPrevState {
  xPx: number;
  yPx: number;
  entered: boolean;
}

export function resolvePlacementSFXProfile(
  placement: Placement,
  project: ProjectData,
): {
  category: SFXCategory;
  autoEnabled: boolean;
  customParams?: SFXCustomParams;
} {
  const override = project.sfx_asset_overrides?.[placement.asset_id];
  const svgMarkup = project.assets[placement.asset_id] || '';
  const detected = classifySVGAsset({
    id: placement.asset_id,
    label: placement.label,
    prompt: placement.sfx_prompt || override?.prompt,
    svgMarkup,
  });
  const category = override?.category ?? detected.category;
  const autoEnabled =
    placement.sfx_auto ?? override?.autoGenerate ?? project.sfx_auto_generate ?? true;
  const customParams = placement.sfx_custom_params ?? override?.params;
  return { category, autoEnabled, customParams };
}

/**
 * Called every playback frame in App.tsx (`tick()`): drives automatic semantic entry chimes/whooshes,
 * pixel-velocity-modulated movement loops, and diagram stroke-draw textures in lockstep with playback.
 */
export function syncMasterTimelineSFX(
  engine: SFXEngine,
  project: ProjectData,
  scene: SceneItem,
  localTime: number,
  duration: number,
  canvasWidth: number,
  canvasHeight: number,
  prevPositions: Map<string, TimelinePlacementPrevState>,
): void {
  if (engine.isMuted() || !engine.isAutoGenerateEnabled()) {
    engine.stopAllLoops();
    return;
  }

  const activeLoopKeys = new Set<string>();

  (scene.placements || []).forEach((p, idx) => {
    const key = `${scene.id}:pl:${idx}:${p.asset_id}`;
    const { category, autoEnabled, customParams } = resolvePlacementSFXProfile(p, project);
    if (!autoEnabled) return;

    const tx = computePlacementTransform(p, localTime, duration);
    const cx = tx.baseXNorm * canvasWidth + tx.offsetX;
    const cy = tx.baseYNorm * canvasHeight + tx.offsetY;
    const enterAt = p.enter_at ?? 0;
    const isVisible = localTime >= enterAt && (p.exit_at === undefined || localTime <= p.exit_at);
    const prev = prevPositions.get(key);

    if (isVisible && (!prev || !prev.entered)) {
      // Automatic entry SFX when element first enters frame (if no manual override suppressed it)
      if (p.sfx !== 'none') {
        engine.playEntry(category, 0.34, customParams);
      }
    }

    if (isVisible && prev && prev.entered) {
      const vx = cx - prev.xPx;
      const vy = cy - prev.yPx;
      const speed = Math.hypot(vx, vy);
      if (speed > 0.35) {
        activeLoopKeys.add(key);
        engine.startMoveSound(key, category, customParams);
        engine.updateMoveSound(key, speed, clamp(vx / 12, -1, 1), customParams);
      } else {
        engine.stopMoveSound(key);
      }
    }

    prevPositions.set(key, { xPx: cx, yPx: cy, entered: isVisible });
  });

  // Modulate drawing SFX whenever diagram overlays (dashed_beam, dimension_bar, progress_mask, angle_arc) stroke-reveal
  (scene.overlays || []).forEach((ov, oi) => {
    const drawKey = `${scene.id}:draw:${ov.id || oi}`;
    const enterAt = ov.enter_at ?? 0;
    const revealDur = Math.max(0.25, ov.duration ?? 0.65);
    const progress = clamp((localTime - enterAt) / revealDur, 0, 1);
    const isStrokeKind =
      ov.kind === 'dashed_beam' ||
      ov.kind === 'dimension_bar' ||
      ov.kind === 'progress_mask' ||
      ov.kind === 'angle_arc';
    if (isStrokeKind && localTime >= enterAt && progress > 0 && progress < 1 && ov.sfx !== 'none') {
      activeLoopKeys.add(drawKey);
      engine.startDrawSound(drawKey, progress, 1 / revealDur);
    } else {
      engine.stopDrawSound(drawKey);
    }
  });
}
