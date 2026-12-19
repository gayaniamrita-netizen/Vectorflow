import type { MouthState, Placement, SceneItem, StyleId } from '../../types/studio';
import {
  clamp,
  classifyAssetCategory,
  containsSinhala,
  splitCaptionWords,
} from '../studioLogic';
import type { AspectSafeMetrics } from './types';

// --- Deterministic Seeded PRNG (never flickers between frames unless seed changes) ---

export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = String(hex || '').replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
    }
  }
  if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
    }
  }
  return `rgba(148, 163, 184, ${clamp(alpha, 0, 1)})`;
}

// --- Aspect-Ratio Safe Layout Metrics (works for both 9:16 and 16:9 without clipping) ---

export function getAspectSafeMetrics(W: number, H: number): AspectSafeMetrics {
  const isLandscape = W > H;
  const unit = Math.min(W, H) / 1080;
  return {
    W,
    H,
    isLandscape,
    unit,
    padX: Math.round(isLandscape ? W * 0.06 : W * 0.07),
    headingTop: Math.round(isLandscape ? H * 0.06 : H * 0.05),
    headingMaxWidth: Math.round(isLandscape ? W * 0.8 : W - 140),
    stageTop: Math.round(isLandscape ? H * 0.22 : H * 0.24),
    stageBottom: Math.round(isLandscape ? H * 0.77 : H * 0.75),
    assetBaseSize: Math.round(isLandscape ? 210 * unit : 240 * unit),
    captionBottomMargin: Math.round(isLandscape ? 46 : 120),
    captionMaxWidth: Math.round(isLandscape ? W * 0.76 : W - 140),
    captionFontSize: Math.round(isLandscape ? 36 : 42),
  };
}

/**
 * Maps normalized placement coords (x, y in [0,1]) safely inside the visible
 * stage band so characters and captions never clip in either 16:9 or 9:16.
 */
export function mapPlacementToStage(
  normX: number,
  normY: number,
  metrics: AspectSafeMetrics,
): { x: number; y: number } {
  const safeX = clamp(normX, 0.12, 0.88);
  const safeY = clamp(normY, 0.28, 0.74);
  if (metrics.isLandscape) {
    // Remap portrait-oriented authored Y [0.28..0.74] smoothly into landscape stage [0.30..0.72]
    const yRatio = (safeY - 0.28) / (0.74 - 0.28);
    return {
      x: metrics.W * safeX,
      y: metrics.stageTop + yRatio * (metrics.stageBottom - metrics.stageTop - 40),
    };
  }
  return {
    x: metrics.W * safeX,
    y: metrics.H * safeY,
  };
}

// --- Shared Drawing Helpers ---

export function drawRoundedRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + radius, y);
  c.arcTo(x + w, y, x + w, y + h, radius);
  c.arcTo(x + w, y + h, x, y + h, radius);
  c.arcTo(x, y + h, x, y, radius);
  c.arcTo(x, y, x + w, y, radius);
  c.closePath();
}

export function wrapTextLines(
  c: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = splitCaptionWords(text);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (c.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface CaptionLayoutWord {
  word: string;
  idx: number;
  width: number;
}

export interface CaptionLayoutLine {
  items: CaptionLayoutWord[];
  width: number;
}

export function getActiveCaptionWordIndex(
  words: string[],
  localTime: number,
  duration: number,
): number {
  if (words.length === 0) return 0;
  const weights = words.map((w) => {
    const cleaned = w.replace(/[\s.,!?;:"'()[\]{}।]/g, '');
    return Math.max(2, Array.from(cleaned).length + 1);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const activeDuration = Math.max(0.4, duration * 0.94);
  const targetWeight = clamp(localTime / activeDuration, 0, 0.9999) * totalWeight;
  let accum = 0;
  for (let i = 0; i < words.length; i++) {
    accum += weights[i];
    if (targetWeight < accum) return i;
  }
  return words.length - 1;
}

export function buildCaptionLines(
  c: CanvasRenderingContext2D,
  words: string[],
  maxWidth: number,
  spaceWidth: number,
  activeWordIdx: number,
  maxLines = 2,
): CaptionLayoutLine[] {
  const lines: CaptionLayoutLine[] = [];
  let currentLine: CaptionLayoutWord[] = [];
  let currentLineW = 0;
  words.forEach((word, idx) => {
    const wWidth = c.measureText(word).width;
    const addedW = currentLine.length === 0 ? wWidth : spaceWidth + wWidth;
    if (currentLine.length > 0 && currentLineW + addedW > maxWidth) {
      lines.push({ items: currentLine, width: currentLineW });
      currentLine = [{ word, idx, width: wWidth }];
      currentLineW = wWidth;
    } else {
      currentLine.push({ word, idx, width: wWidth });
      currentLineW += addedW;
    }
  });
  if (currentLine.length > 0) lines.push({ items: currentLine, width: currentLineW });
  if (lines.length <= maxLines) return lines;
  let activeLineIdx = lines.findIndex((ln) => ln.items.some((it) => it.idx === activeWordIdx));
  if (activeLineIdx < 0) activeLineIdx = 0;
  const startLine = Math.min(Math.max(0, activeLineIdx), lines.length - maxLines);
  return lines.slice(startLine, startLine + maxLines);
}

// --- Lip-Sync Mouth State & Character Detection ---

export function isCharacterPlacement(assetId: string, label = ''): boolean {
  const cat = classifyAssetCategory(assetId, label);
  if (cat === 'person') return true;
  return /(narrator|host|captain|mayor|citizen|resident|hero|witness|survivor|pilot|captain|sailor|guide|reporter|doctor|teacher|kid|child|person|human|man|woman|boy|girl|figure|character|puppet)/i.test(
    `${assetId} ${label}`,
  );
}

/**
 * Deterministic lip-sync mouth state synced to narration cadence & word timing.
 */
export function getSceneCharacterMouthState(
  narration: string,
  localTime: number,
  duration: number,
  explicit?: MouthState,
): MouthState {
  if (explicit) return explicit;
  const words = splitCaptionWords(narration);
  if (words.length === 0) return 'closed';
  const activeDur = Math.max(0.4, duration * 0.94);
  if (localTime < 0.04 || localTime > activeDur) return 'closed';

  const wordIdx = getActiveCaptionWordIndex(words, localTime, duration);
  const word = words[wordIdx] || '';
  const pulse = Math.sin(localTime * 19.5 + wordIdx * 1.7);
  const vowelOpen = /[aeiouAEIOUආඇඈඉඊඋඌඑඒඔඕ]/.test(word);

  if (pulse < -0.45) return 'closed';
  if (pulse > 0.55 && vowelOpen) return 'wide';
  if (pulse > 0.05) return 'open';
  return 'small';
}

// --- Deterministic Hand-Drawn / Wobbly Ink Geometry (Whiteboard Sketch) ---

export interface Point2D {
  x: number;
  y: number;
}

export function buildWobblyPolyline(
  points: Point2D[],
  seed: number,
  jitter = 3.2,
  stepSize = 18,
  closed = false,
): Point2D[] {
  if (points.length < 2) return points;
  const rng = mulberry32(seed);
  const out: Point2D[] = [];
  const segCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const steps = Math.max(2, Math.round(len / Math.max(8, stepSize)));
    const nx = len > 0.001 ? -dy / len : 0;
    const ny = len > 0.001 ? dx / len : 0;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const edgeFade = s === 0 ? 0.35 : 1;
      const offset = (rng() - 0.5) * 2 * jitter * edgeFade;
      out.push({
        x: a.x + dx * t + nx * offset,
        y: a.y + dy * t + ny * offset,
      });
    }
  }
  const endPt = closed ? out[0] : points[points.length - 1];
  if (endPt) out.push({ x: endPt.x, y: endPt.y });
  return out;
}

/**
 * Draws a polyline progressively from 0..progress and returns the active pen tip coordinate.
 */
export function drawProgressivePolyline(
  c: CanvasRenderingContext2D,
  pts: Point2D[],
  progress = 1,
): Point2D | null {
  if (pts.length < 2 || progress <= 0.001) return null;
  const p = clamp(progress, 0, 1);
  const maxFloat = (pts.length - 1) * p;
  const fullCount = Math.floor(maxFloat);
  const frac = maxFloat - fullCount;

  c.beginPath();
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= Math.min(fullCount, pts.length - 1); i++) {
    c.lineTo(pts[i].x, pts[i].y);
  }
  let tip: Point2D = pts[Math.min(fullCount, pts.length - 1)];
  if (fullCount < pts.length - 1 && frac > 0.01) {
    const a = pts[fullCount];
    const b = pts[fullCount + 1];
    tip = {
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    };
    c.lineTo(tip.x, tip.y);
  }
  c.stroke();
  return tip;
}

export function drawWobblyRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  progress = 1,
  jitter = 3,
): Point2D | null {
  const corners: Point2D[] = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
  const pts = buildWobblyPolyline(corners, seed, jitter, 20, true);
  return drawProgressivePolyline(c, pts, progress);
}

export function drawWobblyCircle(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  progress = 1,
  jitter = 2.6,
  segments = 24,
): Point2D | null {
  const rng = mulberry32(seed);
  const pts: Point2D[] = [];
  for (let i = 0; i <= segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    const rad = r + (rng() - 0.5) * 2 * jitter;
    pts.push({
      x: cx + Math.cos(ang) * rad,
      y: cy + Math.sin(ang) * rad,
    });
  }
  return drawProgressivePolyline(c, pts, progress);
}

export function drawWobblyLine(
  c: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  progress = 1,
  jitter = 2.4,
): Point2D | null {
  const pts = buildWobblyPolyline(
    [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ],
    seed,
    jitter,
    18,
    false,
  );
  return drawProgressivePolyline(c, pts, progress);
}

// --- Cached Procedural Paper & Fiber Grain Canvases ---

let cachedPaperGrainCanvas: HTMLCanvasElement | null = null;
let cachedPaperFiberCanvas: HTMLCanvasElement | null = null;

export function getPaperGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedPaperGrainCanvas) return cachedPaperGrainCanvas;
  const gw = 256;
  const gh = 256;
  const gc = document.createElement('canvas');
  gc.width = gw;
  gc.height = gh;
  const gctx = gc.getContext('2d');
  if (!gctx) return null;
  const img = gctx.createImageData(gw, gh);
  const rng = mulberry32(707);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = rng();
    const v = 104 + Math.floor(n * 54);
    img.data[i] = v;
    img.data[i + 1] = Math.max(0, v - 3);
    img.data[i + 2] = Math.max(0, v - 8);
    img.data[i + 3] = 255;
  }
  gctx.putImageData(img, 0, 0);
  cachedPaperGrainCanvas = gc;
  return gc;
}

export function getPaperFiberCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedPaperFiberCanvas) return cachedPaperFiberCanvas;
  const size = 256;
  const fc = document.createElement('canvas');
  fc.width = size;
  fc.height = size;
  const fctx = fc.getContext('2d');
  if (!fctx) return null;
  const rng = mulberry32(2026);
  fctx.fillStyle = '#faf6ee';
  fctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 180; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 10 + rng() * 28;
    const ang = rng() * Math.PI * 2;
    fctx.strokeStyle = i % 3 === 0 ? 'rgba(130, 102, 72, 0.14)' : 'rgba(255, 250, 235, 0.35)';
    fctx.lineWidth = 0.8 + rng() * 1.1;
    fctx.beginPath();
    fctx.moveTo(x, y);
    fctx.quadraticCurveTo(
      x + Math.cos(ang + 0.3) * len * 0.5,
      y + Math.sin(ang + 0.3) * len * 0.5,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
    );
    fctx.stroke();
  }
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    fctx.fillStyle = i % 2 === 0 ? 'rgba(92, 71, 52, 0.08)' : 'rgba(255, 255, 255, 0.14)';
    fctx.fillRect(x, y, 2, 2);
  }
  cachedPaperFiberCanvas = fc;
  return fc;
}

// --- Limited 16-Color Retro Palette (Pixel Art) ---

export const RETRO_PALETTE: ReadonlyArray<string> = [
  '#0f0f1b', // 0 deep ink night
  '#1d2b53', // 1 navy dusk
  '#29366f', // 2 slate blue
  '#3b5dc9', // 3 cobalt
  '#29adff', // 4 sky cyan
  '#73eff7', // 5 bright ice
  '#1a7a6b', // 6 deep teal
  '#00e436', // 7 emerald
  '#7e2553', // 8 deep plum
  '#ff004d', // 9 coral red
  '#ffa300', // 10 retro orange
  '#ffec27', // 11 sunny gold
  '#ab5236', // 12 warm bark
  '#ffccaa', // 13 peach skin
  '#83769c', // 14 stone lavender
  '#fff1e8', // 15 cream white
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

const RETRO_RGB = RETRO_PALETTE.map((hex) => ({ hex, rgb: parseHexRgb(hex) }));

export function snapToRetroPalette(inputHex: string): string {
  const [r, g, b] = parseHexRgb(inputHex);
  let bestHex = RETRO_PALETTE[0];
  let bestDist = Infinity;
  for (const entry of RETRO_RGB) {
    const dr = r - entry.rgb[0];
    const dg = g - entry.rgb[1];
    const db = b - entry.rgb[2];
    const dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
    if (dist < bestDist) {
      bestDist = dist;
      bestHex = entry.hex;
    }
  }
  return bestHex;
}

// --- Shared Jointed 2D Character Puppet Rig ---

export type CharacterSkin = 'paper_puppet' | 'whiteboard_sketch' | 'retro_crt';

export interface PuppetRigOptions {
  x: number;
  y: number;
  size: number;
  skin: CharacterSkin;
  placement: Placement;
  localTime: number;
  dirX: number;
  isMoving: boolean;
  mouthState: MouthState;
  seed: number;
  drawProgress?: number; // For whiteboard progressive stroke draw-on
  onPenTip?: (pt: Point2D) => void;
}

function getCharacterOutfit(assetId: string, label: string): {
  coat: string;
  pants: string;
  hat: 'hardhat' | 'cap' | 'none';
  hatColor: string;
  skinTone: string;
  accent: string;
} {
  const hay = `${assetId} ${label}`.toLowerCase();
  if (/(engineer|survey|worker|tbm|crew|inspector)/.test(hay)) {
    return {
      coat: '#e07a38',
      pants: '#2e3a4e',
      hat: 'hardhat',
      hatColor: '#f4b41a',
      skinTone: '#f2caa3',
      accent: '#fff3d6',
    };
  }
  if (/(captain|mayor|narrator|lead|host|officer)/.test(hay)) {
    return {
      coat: '#34597a',
      pants: '#242938',
      hat: 'cap',
      hatColor: '#1f364d',
      skinTone: '#f0c49d',
      accent: '#f5b942',
    };
  }
  return {
    coat: '#4f7a6d',
    pants: '#2d3748',
    hat: 'none',
    hatColor: '#4f7a6d',
    skinTone: '#ecc098',
    accent: '#fde68a',
  };
}

/**
 * Draws a genuinely articulated 2D jointed puppet character (head, neck, torso,
 * shoulder/elbow arms, hip/knee legs, boots, blinking eyes, lip-sync mouth, and
 * grounded contact shadow) adapted distinctly per rendering style.
 */
export function drawJointedPuppetCharacter(
  c: CanvasRenderingContext2D,
  opts: PuppetRigOptions,
): void {
  const {
    x,
    y,
    size,
    skin,
    placement,
    localTime,
    dirX,
    isMoving,
    mouthState,
    seed,
    drawProgress = 1,
    onPenTip,
  } = opts;

  const outfit = getCharacterOutfit(placement.asset_id, placement.label);
  const s = size / 220;
  const isWalking = placement.animation === 'walk';
  const isPointing = placement.animation === 'point_inspect';
  const stridePhase = localTime * (isMoving ? 7.2 : 4.2);
  const bob = isWalking ? -Math.abs(Math.sin(stridePhase)) * 11 * s : Math.sin(localTime * 2.1) * 2.5 * s;
  const legSwing = isWalking ? Math.sin(stridePhase) * 0.42 : 0;
  const armSwing = isWalking ? Math.sin(stridePhase + Math.PI) * 0.36 : Math.sin(localTime * 1.9) * 0.08;
  const pointAngle = isPointing ? -0.95 + Math.sin(localTime * 2.6) * 0.14 : -0.1 + armSwing;
  const facing = dirX < 0 ? -1 : 1;

  // Periodic natural blink (~every 3.4s)
  const blinkCycle = (localTime + (seed % 7) * 0.37) % 3.4;
  const isBlinking = blinkCycle > 3.22;

  c.save();

  // 1. Grounded contact shadow under feet
  const footY = y + 98 * s;
  if (skin === 'paper_puppet') {
    const shGrad = c.createRadialGradient(x, footY, 6 * s, x, footY, 54 * s);
    shGrad.addColorStop(0, 'rgba(20, 12, 10, 0.46)');
    shGrad.addColorStop(1, 'rgba(20, 12, 10, 0)');
    c.fillStyle = shGrad;
    c.beginPath();
    c.ellipse(x, footY, 56 * s, 14 * s, 0, 0, Math.PI * 2);
    c.fill();
  } else if (skin === 'whiteboard_sketch') {
    c.strokeStyle = 'rgba(30, 41, 59, 0.25)';
    c.lineWidth = Math.max(1.5, 2.5 * s);
    const tip = drawWobblyLine(c, x - 42 * s, footY + 4 * s, x + 42 * s, footY + 4 * s, seed + 1, drawProgress, 2);
    if (tip && drawProgress < 1 && onPenTip) onPenTip(tip);
  } else if (skin === 'retro_crt') {
    c.strokeStyle = '#22d3ee';
    c.shadowColor = '#22d3ee';
    c.shadowBlur = 12;
    c.lineWidth = 2 * s;
    c.beginPath();
    c.ellipse(x, footY, 44 * s, 9 * s, 0, 0, Math.PI * 2);
    c.stroke();
    c.shadowBlur = 0;
  }

  c.translate(x, y + bob);
  c.scale(facing, 1);

  if (skin === 'paper_puppet') {
    const ink = '#2a1b14';
    const outline = Math.max(2.5, 4.2 * s);
    c.lineJoin = 'round';
    c.lineCap = 'round';

    // Subtle paper cutout drop shadow for whole puppet
    c.save();
    c.shadowColor = 'rgba(18, 10, 8, 0.34)';
    c.shadowBlur = 12 * s;
    c.shadowOffsetX = 4 * s;
    c.shadowOffsetY = 6 * s;

    // Back leg
    c.save();
    c.translate(-12 * s, 32 * s);
    c.rotate(-legSwing);
    c.strokeStyle = ink;
    c.lineWidth = 20 * s;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, 56 * s);
    c.stroke();
    c.strokeStyle = outfit.pants;
    c.lineWidth = 12 * s;
    c.stroke();
    c.fillStyle = '#3b2720';
    drawRoundedRectPath(c, -9 * s, 50 * s, 26 * s, 14 * s, 6 * s);
    c.fill();
    c.lineWidth = outline * 0.7;
    c.strokeStyle = ink;
    c.stroke();
    c.restore();

    // Front leg
    c.save();
    c.translate(12 * s, 32 * s);
    c.rotate(legSwing);
    c.strokeStyle = ink;
    c.lineWidth = 20 * s;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, 56 * s);
    c.stroke();
    c.strokeStyle = outfit.pants;
    c.lineWidth = 12 * s;
    c.stroke();
    c.fillStyle = '#3b2720';
    drawRoundedRectPath(c, -9 * s, 50 * s, 26 * s, 14 * s, 6 * s);
    c.fill();
    c.lineWidth = outline * 0.7;
    c.strokeStyle = ink;
    c.stroke();
    c.restore();

    // Back arm
    c.save();
    c.translate(-22 * s, -12 * s);
    c.rotate(-armSwing + 0.14);
    c.strokeStyle = ink;
    c.lineWidth = 16 * s;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-10 * s, 38 * s);
    c.stroke();
    c.strokeStyle = outfit.coat;
    c.lineWidth = 9 * s;
    c.stroke();
    c.fillStyle = outfit.skinTone;
    c.beginPath();
    c.arc(-10 * s, 42 * s, 7.5 * s, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = outline * 0.65;
    c.strokeStyle = ink;
    c.stroke();
    c.restore();

    // Torso (layered paper jacket)
    drawRoundedRectPath(c, -28 * s, -22 * s, 56 * s, 62 * s, 18 * s);
    c.fillStyle = outfit.coat;
    c.fill();
    c.lineWidth = outline;
    c.strokeStyle = ink;
    c.stroke();

    // Reflective stripes or lapel buttons
    c.fillStyle = outfit.accent;
    c.fillRect(-16 * s, -16 * s, 7 * s, 50 * s);
    c.fillRect(9 * s, -16 * s, 7 * s, 50 * s);
    c.fillStyle = ink;
    c.beginPath();
    c.arc(0, 4 * s, 3 * s, 0, Math.PI * 2);
    c.arc(0, 20 * s, 3 * s, 0, Math.PI * 2);
    c.fill();

    // Front articulated arm (upper + elbow + hand)
    c.save();
    c.translate(22 * s, -12 * s);
    c.rotate(pointAngle);
    c.strokeStyle = ink;
    c.lineWidth = 16 * s;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(14 * s, 26 * s);
    c.lineTo(isPointing ? 42 * s : 20 * s, isPointing ? 18 * s : 46 * s);
    c.stroke();
    c.strokeStyle = outfit.coat;
    c.lineWidth = 9 * s;
    c.stroke();
    const handX = isPointing ? 44 * s : 20 * s;
    const handY = isPointing ? 18 * s : 48 * s;
    c.fillStyle = outfit.skinTone;
    c.beginPath();
    c.arc(handX, handY, 8 * s, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = outline * 0.65;
    c.strokeStyle = ink;
    c.stroke();
    c.restore();

    // Neck + articulated head
    c.save();
    c.translate(0, -48 * s);
    c.rotate(Math.sin(localTime * 1.6) * 0.045);

    c.fillStyle = outfit.skinTone;
    c.beginPath();
    c.arc(0, 0, 28 * s, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = outline;
    c.strokeStyle = ink;
    c.stroke();

    // Subtle rosy cheek highlight
    c.fillStyle = 'rgba(235, 118, 92, 0.28)';
    c.beginPath();
    c.ellipse(-10 * s, 6 * s, 6 * s, 3.8 * s, 0, 0, Math.PI * 2);
    c.ellipse(16 * s, 6 * s, 6 * s, 3.8 * s, 0, 0, Math.PI * 2);
    c.fill();

    // Hat / hair
    if (outfit.hat === 'hardhat') {
      c.fillStyle = outfit.hatColor;
      c.beginPath();
      c.arc(0, -6 * s, 30 * s, Math.PI, 0, false);
      c.closePath();
      c.fill();
      c.stroke();
      drawRoundedRectPath(c, -34 * s, -10 * s, 72 * s, 10 * s, 5 * s);
      c.fill();
      c.stroke();
    } else if (outfit.hat === 'cap') {
      c.fillStyle = outfit.hatColor;
      c.beginPath();
      c.arc(0, -7 * s, 29 * s, Math.PI, 0, false);
      c.closePath();
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(8 * s, -8 * s);
      c.lineTo(40 * s, -3 * s);
      c.lineTo(36 * s, 2 * s);
      c.lineTo(8 * s, -1 * s);
      c.closePath();
      c.fill();
      c.stroke();
    } else {
      c.fillStyle = '#3b2820';
      c.beginPath();
      c.arc(0, -7 * s, 29 * s, Math.PI * 0.92, Math.PI * 0.08, false);
      c.quadraticCurveTo(0, -16 * s, -28 * s, -2 * s);
      c.fill();
      c.stroke();
    }

    c.restore(); // end shadow restore? no end head shadow inside
    c.restore(); // end drop shadow

    // Face features drawn crisp over head (no blurry shadow)
    c.save();
    c.translate(0, -48 * s);
    c.rotate(Math.sin(localTime * 1.6) * 0.045);

    // Eyes with blinking
    c.fillStyle = '#241612';
    c.strokeStyle = '#241612';
    c.lineWidth = Math.max(2, 2.8 * s);
    if (isBlinking) {
      c.beginPath();
      c.moveTo(-6 * s, -2 * s);
      c.lineTo(2 * s, -2 * s);
      c.moveTo(10 * s, -2 * s);
      c.lineTo(18 * s, -2 * s);
      c.stroke();
    } else {
      c.beginPath();
      c.ellipse(-2 * s, -2 * s, 4 * s, 5 * s, 0, 0, Math.PI * 2);
      c.ellipse(14 * s, -2 * s, 4 * s, 5 * s, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff9ec';
      c.beginPath();
      c.arc(-1 * s, -3.6 * s, 1.5 * s, 0, Math.PI * 2);
      c.arc(15 * s, -3.6 * s, 1.5 * s, 0, Math.PI * 2);
      c.fill();
    }

    // Expressive eyebrows
    c.beginPath();
    c.moveTo(-7 * s, -10 * s);
    c.lineTo(2 * s, -12 * s);
    c.moveTo(9 * s, -12 * s);
    c.lineTo(19 * s, -10 * s);
    c.stroke();

    // Lip-sync mouth shapes
    drawPuppetMouth(c, 6 * s, 11 * s, s, mouthState, '#241612', '#c84b4b');
    c.restore();

    c.restore();
    return;
  }

  if (skin === 'whiteboard_sketch') {
    const ink = '#1e293b';
    const accent = '#2563eb';
    const p1 = clamp(drawProgress / 0.25, 0, 1);
    const p2 = clamp((drawProgress - 0.18) / 0.28, 0, 1);
    const p3 = clamp((drawProgress - 0.36) / 0.28, 0, 1);
    const p4 = clamp((drawProgress - 0.54) / 0.28, 0, 1);
    const washAlpha = clamp((drawProgress - 0.72) / 0.28, 0, 1);

    // Subtle marker wash highlight fills in once outlines finish drawing
    if (washAlpha > 0.02) {
      c.save();
      c.globalAlpha = washAlpha * 0.26;
      c.fillStyle = accent;
      c.fillRect(-26 * s, -20 * s, 52 * s, 58 * s);
      c.fillStyle = '#f59e0b';
      c.beginPath();
      c.arc(0, -54 * s, 29 * s, Math.PI, 0, false);
      c.fill();
      c.restore();
    }

    c.strokeStyle = ink;
    c.lineWidth = Math.max(2.5, 4.2 * s);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    const reportTip = (pt: Point2D | null) => {
      if (pt && drawProgress < 1 && onPenTip) {
        onPenTip({
          x: x + facing * pt.x,
          y: y + bob + pt.y,
        });
      }
    };

    // Head outline
    if (p1 > 0) reportTip(drawWobblyCircle(c, 0, -48 * s, 26 * s, seed + 11, p1, 2.2 * s));
    // Torso
    if (p2 > 0) reportTip(drawWobblyRect(c, -26 * s, -20 * s, 52 * s, 58 * s, seed + 22, p2, 2.5 * s));
    // Arms
    if (p3 > 0) {
      reportTip(
        drawWobblyLine(c, -26 * s, -8 * s, -48 * s, 26 * s + armSwing * 22 * s, seed + 33, p3, 2 * s),
      );
      reportTip(
        drawWobblyLine(
          c,
          26 * s,
          -8 * s,
          isPointing ? 66 * s : 48 * s,
          isPointing ? -14 * s : 28 * s - armSwing * 20 * s,
          seed + 44,
          p3,
          2 * s,
        ),
      );
    }
    // Legs
    if (p4 > 0) {
      reportTip(
        drawWobblyLine(c, -12 * s, 38 * s, -18 * s - legSwing * 28 * s, 96 * s, seed + 55, p4, 2.2 * s),
      );
      reportTip(
        drawWobblyLine(c, 12 * s, 38 * s, 18 * s + legSwing * 28 * s, 96 * s, seed + 66, p4, 2.2 * s),
      );
    }
    // Blue marker helmet / accent line
    if (p2 > 0.3) {
      c.strokeStyle = accent;
      c.lineWidth = Math.max(2, 3.6 * s);
      drawWobblyLine(c, -30 * s, -54 * s, 32 * s, -54 * s, seed + 77, p2, 1.8 * s);
      drawWobblyLine(c, -10 * s, -14 * s, -10 * s, 34 * s, seed + 78, p2, 1.5 * s);
    }
    // Face
    if (drawProgress > 0.65) {
      c.fillStyle = ink;
      c.strokeStyle = ink;
      c.lineWidth = Math.max(2, 2.8 * s);
      if (isBlinking) {
        c.beginPath();
        c.moveTo(-8 * s, -50 * s);
        c.lineTo(0, -50 * s);
        c.moveTo(8 * s, -50 * s);
        c.lineTo(16 * s, -50 * s);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(-3 * s, -50 * s, 3.5 * s, 0, Math.PI * 2);
        c.arc(13 * s, -50 * s, 3.5 * s, 0, Math.PI * 2);
        c.fill();
      }
      drawPuppetMouth(c, 5 * s, -36 * s, s, mouthState, ink, '#dc2626');
    }
    c.restore();
    return;
  }

  // Retro CRT Holographic Phosphor Wireframe Character
  const primary = '#22d3ee';
  const hi = '#a5f3fc';
  c.strokeStyle = primary;
  c.shadowColor = primary;
  c.shadowBlur = 14;
  c.lineWidth = Math.max(2, 3.2 * s);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  // Head ring + visor
  c.beginPath();
  c.arc(0, -48 * s, 26 * s, 0, Math.PI * 2);
  c.stroke();

  c.fillStyle = isBlinking ? 'transparent' : '#34d399';
  c.shadowColor = '#34d399';
  c.fillRect(-10 * s, -56 * s, 32 * s, isBlinking ? 2 * s : 10 * s);

  // Waveform lip-sync mouth
  c.strokeStyle = '#fbbf24';
  c.shadowColor = '#fbbf24';
  const mh = mouthState === 'wide' ? 10 : mouthState === 'open' ? 6 : mouthState === 'small' ? 3 : 1;
  c.beginPath();
  c.moveTo(-8 * s, -35 * s);
  c.lineTo(0, (-35 - mh) * s);
  c.lineTo(8 * s, (-35 + mh) * s);
  c.lineTo(16 * s, -35 * s);
  c.stroke();

  // Wireframe torso & glowing joints
  c.strokeStyle = primary;
  c.shadowColor = primary;
  c.strokeRect(-24 * s, -18 * s, 48 * s, 56 * s);
  // Diagonal chest telemetry line
  c.strokeStyle = hexToRgba(hi, 0.55);
  c.beginPath();
  c.moveTo(-20 * s, 4 * s);
  c.lineTo(-8 * s, -4 * s);
  c.lineTo(4 * s, 14 * s);
  c.lineTo(20 * s, 0);
  c.stroke();

  // Jointed arms & legs
  c.strokeStyle = primary;
  c.beginPath();
  c.moveTo(-24 * s, -10 * s);
  c.lineTo(-46 * s, 22 * s + armSwing * 22 * s);
  c.moveTo(24 * s, -10 * s);
  c.lineTo(isPointing ? 64 * s : 46 * s, isPointing ? -14 * s : 24 * s - armSwing * 22 * s);
  c.moveTo(-12 * s, 38 * s);
  c.lineTo(-16 * s - legSwing * 26 * s, 94 * s);
  c.moveTo(12 * s, 38 * s);
  c.lineTo(16 * s + legSwing * 26 * s, 94 * s);
  c.stroke();

  c.fillStyle = hi;
  [
    [-24 * s, -10 * s],
    [24 * s, -10 * s],
    [-12 * s, 38 * s],
    [12 * s, 38 * s],
  ].forEach(([jx, jy]) => {
    c.beginPath();
    c.arc(jx, jy, 4.5 * s, 0, Math.PI * 2);
    c.fill();
  });

  c.restore();
}

function drawPuppetMouth(
  c: CanvasRenderingContext2D,
  mx: number,
  my: number,
  s: number,
  mouthState: MouthState,
  ink: string,
  fill: string,
): void {
  c.save();
  c.strokeStyle = ink;
  c.fillStyle = fill;
  c.lineWidth = Math.max(1.8, 2.5 * s);
  if (mouthState === 'closed') {
    c.beginPath();
    c.moveTo(mx - 7 * s, my);
    c.quadraticCurveTo(mx, my + 4 * s, mx + 7 * s, my);
    c.stroke();
  } else if (mouthState === 'small') {
    c.beginPath();
    c.ellipse(mx, my + 1 * s, 5 * s, 3.8 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (mouthState === 'open') {
    c.beginPath();
    c.ellipse(mx, my + 2 * s, 8 * s, 6.5 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else {
    c.beginPath();
    c.arc(mx, my, 10 * s, 0, Math.PI, false);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#fff9ec';
    c.fillRect(mx - 6 * s, my + 1 * s, 12 * s, 3 * s);
  }
  c.restore();
}

// --- Shared Procedural Style-Native Non-Human Props (Machines, Optical, Structures) ---

export function drawStyleNativeProp(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  skin: CharacterSkin,
  placement: Placement,
  localTime: number,
  seed: number,
  drawProgress = 1,
  onPenTip?: (pt: Point2D) => void,
): void {
  const cat = classifyAssetCategory(placement.asset_id, placement.label);
  const hay = `${placement.asset_id} ${placement.label}`.toLowerCase();
  const s = size / 220;

  c.save();
  if (skin === 'whiteboard_sketch') {
    const ink = '#1e293b';
    const accent = '#2563eb';
    const hi = '#dc2626';
    c.lineWidth = Math.max(2.5, 4 * s);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = ink;

    const tip = (pt: Point2D | null) => {
      if (pt && drawProgress < 1 && onPenTip) onPenTip({ x: pt.x, y: pt.y });
    };

    if (/(satellite|gnss|beacon|radar)/.test(hay)) {
      tip(drawWobblyRect(c, x - 34 * s, y - 34 * s, 68 * s, 68 * s, seed + 1, drawProgress, 2.5 * s));
      c.strokeStyle = accent;
      tip(drawWobblyRect(c, x - 94 * s, y - 20 * s, 54 * s, 40 * s, seed + 2, drawProgress, 2 * s));
      tip(drawWobblyRect(c, x + 40 * s, y - 20 * s, 54 * s, 40 * s, seed + 3, drawProgress, 2 * s));
      c.strokeStyle = hi;
      drawWobblyCircle(c, x, y + 60 * s, 10 * s, seed + 4, drawProgress, 1.5 * s);
    } else if (cat === 'machine' || /(tbm|drill|boring)/.test(hay)) {
      tip(drawWobblyRect(c, x - 86 * s, y - 44 * s, 128 * s, 88 * s, seed + 5, drawProgress, 3 * s));
      c.strokeStyle = accent;
      tip(drawWobblyRect(c, x + 42 * s, y - 54 * s, 32 * s, 108 * s, seed + 6, drawProgress, 2.5 * s));
      c.strokeStyle = hi;
      drawWobblyCircle(c, x - 40 * s, y - 6 * s, 18 * s, seed + 7, drawProgress, 2 * s);
      drawWobblyLine(c, x - 78 * s, y + 54 * s, x + 36 * s, y + 54 * s, seed + 8, drawProgress, 2.5 * s);
    } else if (/(total_station|station|theodolite)/.test(hay)) {
      tip(drawWobblyLine(c, x, y + 4 * s, x - 46 * s, y + 86 * s, seed + 9, drawProgress, 2.4 * s));
      tip(drawWobblyLine(c, x, y + 4 * s, x, y + 88 * s, seed + 10, drawProgress, 2.4 * s));
      tip(drawWobblyLine(c, x, y + 4 * s, x + 46 * s, y + 86 * s, seed + 11, drawProgress, 2.4 * s));
      c.strokeStyle = accent;
      tip(drawWobblyRect(c, x - 34 * s, y - 52 * s, 68 * s, 54 * s, seed + 12, drawProgress, 2.6 * s));
      c.strokeStyle = hi;
      drawWobblyCircle(c, x + 28 * s, y - 24 * s, 11 * s, seed + 13, drawProgress, 1.5 * s);
    } else if (/(prism|target)/.test(hay)) {
      tip(drawWobblyLine(c, x, y + 10 * s, x, y + 84 * s, seed + 14, drawProgress, 2 * s));
      c.strokeStyle = accent;
      tip(
        drawProgressivePolyline(
          c,
          buildWobblyPolyline(
            [
              { x, y: y - 54 * s },
              { x: x + 44 * s, y: y - 10 * s },
              { x, y: y + 34 * s },
              { x: x - 44 * s, y: y - 10 * s },
            ],
            seed + 15,
            2.4 * s,
            16,
            true,
          ),
          drawProgress,
        ),
      );
      c.strokeStyle = hi;
      drawWobblyCircle(c, x, y - 10 * s, 12 * s, seed + 16, drawProgress, 1.5 * s);
    } else if (cat === 'structure' || /(portal|tunnel|arch|chart|map|building)/.test(hay)) {
      const archPts: Point2D[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI + (i / 14) * Math.PI;
        archPts.push({ x: x + Math.cos(a) * 78 * s, y: y + 20 * s + Math.sin(a) * 78 * s });
      }
      tip(drawProgressivePolyline(c, buildWobblyPolyline(archPts, seed + 17, 3 * s, 18, false), drawProgress));
      drawWobblyLine(c, x - 78 * s, y + 20 * s, x - 78 * s, y + 82 * s, seed + 18, drawProgress, 2.5 * s);
      drawWobblyLine(c, x + 78 * s, y + 20 * s, x + 78 * s, y + 82 * s, seed + 19, drawProgress, 2.5 * s);
      c.strokeStyle = accent;
      drawWobblyLine(c, x - 94 * s, y + 82 * s, x + 94 * s, y + 82 * s, seed + 20, drawProgress, 2.2 * s);
    } else {
      tip(drawWobblyRect(c, x - 64 * s, y - 54 * s, 128 * s, 108 * s, seed + 21, drawProgress, 2.8 * s));
      c.strokeStyle = accent;
      drawWobblyCircle(c, x, y, 24 * s, seed + 22, drawProgress, 2.2 * s);
    }
    c.restore();
    return;
  }

  if (skin === 'retro_crt') {
    const cyan = '#22d3ee';
    const green = '#34d399';
    const amber = '#fbbf24';
    c.strokeStyle = cyan;
    c.shadowColor = cyan;
    c.shadowBlur = 14;
    c.lineWidth = Math.max(2, 3 * s);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    if (/(satellite|gnss|beacon|radar)/.test(hay)) {
      c.strokeRect(x - 28 * s, y - 28 * s, 56 * s, 56 * s);
      c.strokeStyle = green;
      c.shadowColor = green;
      c.strokeRect(x - 86 * s, y - 18 * s, 50 * s, 36 * s);
      c.strokeRect(x + 36 * s, y - 18 * s, 50 * s, 36 * s);
      c.beginPath();
      c.moveTo(x - 61 * s, y - 18 * s);
      c.lineTo(x - 61 * s, y + 18 * s);
      c.moveTo(x + 61 * s, y - 18 * s);
      c.lineTo(x + 61 * s, y + 18 * s);
      c.stroke();
      c.strokeStyle = amber;
      c.shadowColor = amber;
      const r = 10 * s + Math.sin(localTime * 6) * 3 * s;
      c.beginPath();
      c.arc(x, y + 54 * s, r, 0, Math.PI * 2);
      c.stroke();
    } else if (cat === 'machine' || /(tbm|drill|boring)/.test(hay)) {
      c.strokeRect(x - 84 * s, y - 42 * s, 126 * s, 84 * s);
      c.strokeStyle = amber;
      c.shadowColor = amber;
      c.strokeRect(x + 42 * s, y - 52 * s, 30 * s, 104 * s);
      // Spinning cutter wheel bars
      const spin = localTime * 8;
      for (let i = 0; i < 4; i++) {
        const yy = y + Math.sin(spin + i * 1.57) * 38 * s;
        c.beginPath();
        c.moveTo(x + 42 * s, yy);
        c.lineTo(x + 72 * s, yy);
        c.stroke();
      }
      c.strokeStyle = green;
      c.shadowColor = green;
      c.strokeRect(x - 64 * s, y - 20 * s, 44 * s, 30 * s);
    } else if (/(total_station|station|theodolite)/.test(hay)) {
      c.beginPath();
      c.moveTo(x, y + 4 * s);
      c.lineTo(x - 42 * s, y + 84 * s);
      c.moveTo(x, y + 4 * s);
      c.lineTo(x, y + 86 * s);
      c.moveTo(x, y + 4 * s);
      c.lineTo(x + 42 * s, y + 84 * s);
      c.stroke();
      c.strokeStyle = amber;
      c.shadowColor = amber;
      c.strokeRect(x - 32 * s, y - 50 * s, 64 * s, 52 * s);
      c.strokeStyle = '#fb7185';
      c.shadowColor = '#fb7185';
      c.beginPath();
      c.arc(x + 28 * s, y - 24 * s, 9 * s, 0, Math.PI * 2);
      c.stroke();
    } else if (/(prism|target)/.test(hay)) {
      c.beginPath();
      c.moveTo(x, y + 26 * s);
      c.lineTo(x, y + 84 * s);
      c.stroke();
      c.strokeStyle = green;
      c.shadowColor = green;
      c.beginPath();
      c.moveTo(x, y - 52 * s);
      c.lineTo(x + 42 * s, y - 10 * s);
      c.lineTo(x, y + 32 * s);
      c.lineTo(x - 42 * s, y - 10 * s);
      c.closePath();
      c.stroke();
    } else if (cat === 'structure' || /(portal|tunnel|arch)/.test(hay)) {
      c.beginPath();
      c.moveTo(x - 76 * s, y + 82 * s);
      c.lineTo(x - 76 * s, y + 8 * s);
      c.arc(x, y + 8 * s, 76 * s, Math.PI, 0, false);
      c.lineTo(x + 76 * s, y + 82 * s);
      c.stroke();
      c.strokeStyle = green;
      c.shadowColor = green;
      c.beginPath();
      c.moveTo(x - 48 * s, y + 82 * s);
      c.lineTo(x - 48 * s, y + 10 * s);
      c.arc(x, y + 10 * s, 48 * s, Math.PI, 0, false);
      c.lineTo(x + 48 * s, y + 82 * s);
      c.stroke();
    } else {
      c.strokeRect(x - 56 * s, y - 48 * s, 112 * s, 96 * s);
      c.strokeStyle = green;
      c.shadowColor = green;
      c.beginPath();
      c.arc(x, y, 24 * s, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
    return;
  }

  // Paper Puppet warm cut-out prop (fallback if custom SVG absent, OR layered prop style)
  const ink = '#2a1b14';
  const outline = Math.max(2.5, 4 * s);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.shadowColor = 'rgba(16, 10, 8, 0.34)';
  c.shadowBlur = 12 * s;
  c.shadowOffsetX = 4 * s;
  c.shadowOffsetY = 6 * s;

  // Ground contact shadow for standing props
  if (!/(satellite|gnss)/.test(hay)) {
    c.save();
    c.shadowColor = 'transparent';
    const shGrad = c.createRadialGradient(x, y + 88 * s, 6 * s, x, y + 88 * s, 76 * s);
    shGrad.addColorStop(0, 'rgba(20, 12, 10, 0.38)');
    shGrad.addColorStop(1, 'transparent');
    c.fillStyle = shGrad;
    c.beginPath();
    c.ellipse(x, y + 88 * s, 76 * s, 14 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  c.strokeStyle = ink;
  c.lineWidth = outline;
  if (/(satellite|gnss)/.test(hay)) {
    drawRoundedRectPath(c, x - 90 * s, y - 20 * s, 52 * s, 40 * s, 6 * s);
    c.fillStyle = '#3b6a9a';
    c.fill();
    c.stroke();
    drawRoundedRectPath(c, x + 38 * s, y - 20 * s, 52 * s, 40 * s, 6 * s);
    c.fill();
    c.stroke();
    drawRoundedRectPath(c, x - 34 * s, y - 34 * s, 68 * s, 68 * s, 14 * s);
    c.fillStyle = '#f8efd9';
    c.fill();
    c.stroke();
    c.fillStyle = '#f59e0b';
    c.beginPath();
    c.arc(x, y + 54 * s, 12 * s, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (cat === 'machine' || /(tbm|drill|boring)/.test(hay)) {
    drawRoundedRectPath(c, x - 86 * s, y - 44 * s, 126 * s, 88 * s, 16 * s);
    c.fillStyle = '#476b8c';
    c.fill();
    c.stroke();
    drawRoundedRectPath(c, x - 68 * s, y - 26 * s, 48 * s, 32 * s, 8 * s);
    c.fillStyle = '#1e2c3a';
    c.fill();
    c.stroke();
    drawRoundedRectPath(c, x + 40 * s, y - 54 * s, 34 * s, 108 * s, 10 * s);
    c.fillStyle = '#e89d2c';
    c.fill();
    c.stroke();
    drawRoundedRectPath(c, x - 82 * s, y + 44 * s, 118 * s, 20 * s, 9 * s);
    c.fillStyle = '#5c4e46';
    c.fill();
    c.stroke();
  } else if (/(total_station|station|theodolite)/.test(hay)) {
    c.lineWidth = 7 * s;
    c.strokeStyle = '#6c5a4a';
    c.beginPath();
    c.moveTo(x, y + 2 * s);
    c.lineTo(x - 42 * s, y + 84 * s);
    c.moveTo(x, y + 2 * s);
    c.lineTo(x, y + 86 * s);
    c.moveTo(x, y + 2 * s);
    c.lineTo(x + 42 * s, y + 84 * s);
    c.stroke();
    c.strokeStyle = ink;
    c.lineWidth = outline;
    drawRoundedRectPath(c, x - 34 * s, y - 52 * s, 68 * s, 54 * s, 12 * s);
    c.fillStyle = '#f0ab29';
    c.fill();
    c.stroke();
    c.fillStyle = '#d94848';
    c.beginPath();
    c.arc(x + 26 * s, y - 25 * s, 12 * s, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (/(prism|target)/.test(hay)) {
    drawRoundedRectPath(c, x - 8 * s, y + 24 * s, 16 * s, 62 * s, 5 * s);
    c.fillStyle = '#736559';
    c.fill();
    c.stroke();
    c.fillStyle = '#f0ab29';
    c.beginPath();
    c.moveTo(x, y - 56 * s);
    c.lineTo(x + 48 * s, y - 8 * s);
    c.lineTo(x, y + 40 * s);
    c.lineTo(x - 48 * s, y - 8 * s);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#4cb89f';
    c.beginPath();
    c.arc(x, y - 8 * s, 14 * s, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (cat === 'structure' || /(portal|tunnel|arch)/.test(hay)) {
    c.fillStyle = '#6d6259';
    c.beginPath();
    c.moveTo(x - 84 * s, y + 82 * s);
    c.lineTo(x - 84 * s, y + 8 * s);
    c.arc(x, y + 8 * s, 84 * s, Math.PI, 0, false);
    c.lineTo(x + 84 * s, y + 82 * s);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#201815';
    c.beginPath();
    c.moveTo(x - 52 * s, y + 82 * s);
    c.lineTo(x - 52 * s, y + 10 * s);
    c.arc(x, y + 10 * s, 52 * s, Math.PI, 0, false);
    c.lineTo(x + 52 * s, y + 82 * s);
    c.closePath();
    c.fill();
    c.stroke();
  } else {
    drawRoundedRectPath(c, x - 62 * s, y - 54 * s, 124 * s, 108 * s, 20 * s);
    c.fillStyle = '#e7c68b';
    c.fill();
    c.stroke();
    c.fillStyle = '#c85a3a';
    c.beginPath();
    c.arc(x, y, 22 * s, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }

  c.restore();
}

export function resolveMoodTopBottom(scene: SceneItem): { skyTop: string; skyMid: string; skyBot: string; accent: string; ground: string } {
  switch (scene.palette_mood) {
    case 'morning':
      return { skyTop: '#3e6f9c', skyMid: '#7fb3d5', skyBot: '#fce3a6', accent: '#f5b942', ground: '#3e4e44' };
    case 'noon':
      return { skyTop: '#2f6da8', skyMid: '#6ab4e3', skyBot: '#d9f0ff', accent: '#ffd166', ground: '#4a5a44' };
    case 'peach':
      return { skyTop: '#5e3c5c', skyMid: '#c46c64', skyBot: '#f7b98b', accent: '#ffc971', ground: '#3f2e32' };
    case 'gold':
      return { skyTop: '#593d2d', skyMid: '#b57b3c', skyBot: '#f8d984', accent: '#ffe169', ground: '#3b2f24' };
    case 'violet_storm':
      return { skyTop: '#1e1b3a', skyMid: '#3a3060', skyBot: '#56647a', accent: '#7dd3fc', ground: '#242333' };
    case 'rose_dawn':
      return { skyTop: '#4c263e', skyMid: '#9f4f63', skyBot: '#f4b5ad', accent: '#ffd2a6', ground: '#362730' };
    case 'night':
      return { skyTop: '#0b1024', skyMid: '#182447', skyBot: '#2e3c63', accent: '#fde68a', ground: '#141a2b' };
    case 'auto':
    default:
      return { skyTop: '#324869', skyMid: '#63809e', skyBot: '#f0cfa0', accent: '#f6b93b', ground: '#373b3e' };
  }
}

export function getDisplayFont(
  kind: 'storybook' | 'handwritten' | 'terminal' | 'pixel' | 'vector',
  text: string,
): string {
  const si = containsSinhala(text);
  switch (kind) {
    case 'storybook':
      return si
        ? '"Noto Sans Sinhala", Georgia, serif'
        : 'Georgia, "Palatino Linotype", "Book Antiqua", "Noto Sans Sinhala", serif';
    case 'handwritten':
      return si
        ? '"Noto Sans Sinhala", "Patrick Hand", system-ui, sans-serif'
        : '"Patrick Hand", "Noto Sans Sinhala", "Comic Sans MS", cursive, sans-serif';
    case 'terminal':
      return si
        ? '"Noto Sans Sinhala", "JetBrains Mono", monospace'
        : '"JetBrains Mono", "Noto Sans Sinhala", ui-monospace, monospace';
    case 'pixel':
      return si
        ? '"Noto Sans Sinhala", "Silkscreen", monospace'
        : '"Silkscreen", "JetBrains Mono", "Noto Sans Sinhala", monospace';
    case 'vector':
    default:
      return si
        ? '"Noto Sans Sinhala", "Plus Jakarta Sans", system-ui, sans-serif'
        : '"Plus Jakarta Sans", "Noto Sans Sinhala", system-ui, sans-serif';
  }
}
