import {
  clamp,
  classifyAssetCategory,
  computePlacementTransform,
  containsSinhala,
  easeOutCubic,
  easeOutExpo,
  splitCaptionWords,
} from '../studioLogic';
import {
  buildCaptionLines,
  getActiveCaptionWordIndex,
  getDisplayFont,
  getSceneCharacterMouthState,
  hashString,
  isCharacterPlacement,
  RETRO_PALETTE,
  snapToRetroPalette,
  wrapTextLines,
} from './drawingPrimitives';
import { STYLE_OPTIONS, type RenderStylePlugin, type SceneRenderContext } from './types';

let pixelBufferCanvas: HTMLCanvasElement | null = null;

function ensurePixelBuffer(pW: number, pH: number): HTMLCanvasElement {
  if (!pixelBufferCanvas) pixelBufferCanvas = document.createElement('canvas');
  if (pixelBufferCanvas.width !== pW || pixelBufferCanvas.height !== pH) {
    pixelBufferCanvas.width = pW;
    pixelBufferCanvas.height = pH;
  }
  return pixelBufferCanvas;
}

function pxRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawDitheredBand(c: CanvasRenderingContext2D, W: number, y: number, h: number, colA: string, colB: string): void {
  pxRect(c, 0, y, W, h, colA);
  c.fillStyle = colB;
  const yy = Math.round(y + h - 4);
  for (let x = 0; x < W; x += 2) {
    c.fillRect(x, yy + ((x / 2) % 2), 1, 1);
    if (x % 4 === 0) c.fillRect(x, yy - 2, 1, 1);
    c.fillRect(x + 1, yy + 3, 1, 1);
  }
}

function drawPixelSceneBackground(
  pc: CanvasRenderingContext2D,
  pW: number,
  pH: number,
  bgTheme: SceneRenderContext['bgTheme'],
  mood: string | undefined,
  localTime: number,
): void {
  // Strictly 16-color RETRO_PALETTE stepped sky bands
  const isStorm = mood === 'violet_storm' || mood === 'night';
  const isWarm = mood === 'peach' || mood === 'gold' || mood === 'rose_dawn';
  const top = isStorm ? RETRO_PALETTE[0] : isWarm ? RETRO_PALETTE[8] : RETRO_PALETTE[1];
  const mid = isStorm ? RETRO_PALETTE[1] : isWarm ? RETRO_PALETTE[12] : RETRO_PALETTE[2];
  const bot = isStorm ? RETRO_PALETTE[2] : isWarm ? RETRO_PALETTE[10] : RETRO_PALETTE[3];

  drawDitheredBand(pc, pW, 0, pH * 0.25, top, mid);
  drawDitheredBand(pc, pW, pH * 0.25, pH * 0.23, mid, bot);
  pxRect(pc, 0, pH * 0.48, pW, pH * 0.52, bot);

  // Twinkling pixel stars for night/storm
  if (isStorm) {
    for (let i = 0; i < 18; i++) {
      const sx = (i * 47 + 13) % pW;
      const sy = (i * 29 + 7) % Math.round(pH * 0.4);
      const bright = Math.sin(localTime * 4 + i) > 0.2;
      pxRect(pc, sx, sy, 1, 1, bright ? RETRO_PALETTE[15] : RETRO_PALETTE[14]);
    }
  } else {
    // Chunky pixel sun disc
    const sx = Math.round(pW * 0.76);
    const sy = Math.round(pH * 0.23);
    pxRect(pc, sx - 9, sy - 6, 18, 12, RETRO_PALETTE[11]);
    pxRect(pc, sx - 6, sy - 9, 12, 18, RETRO_PALETTE[11]);
    pxRect(pc, sx - 5, sy - 5, 10, 10, RETRO_PALETTE[15]);
  }

  // Drifting chunky pixel clouds
  const cloudX = Math.round(((localTime * 9) % (pW + 60)) - 30);
  pxRect(pc, cloudX, pH * 0.16, 28, 6, RETRO_PALETTE[15]);
  pxRect(pc, cloudX + 4, pH * 0.16 - 4, 18, 4, RETRO_PALETTE[15]);
  pxRect(pc, cloudX, pH * 0.16 + 5, 28, 2, RETRO_PALETTE[14]);

  if (bgTheme === 'tunnel_rock') {
    // Stepped rock cave interior
    pxRect(pc, 0, 0, pW, pH, RETRO_PALETTE[0]);
    const archW = Math.round(pW * 0.76);
    const ax = Math.round((pW - archW) / 2);
    const floorY = Math.round(pH * 0.72);
    pxRect(pc, ax - 8, pH * 0.34, archW + 16, floorY - pH * 0.34, RETRO_PALETTE[14]);
    pxRect(pc, ax, pH * 0.38, archW, floorY - pH * 0.38, RETRO_PALETTE[1]);
    // Ceiling glow strips
    pxRect(pc, pW / 2 - 22, pH * 0.4, 8, 2, RETRO_PALETTE[11]);
    pxRect(pc, pW / 2 - 4, pH * 0.39, 8, 2, RETRO_PALETTE[11]);
    pxRect(pc, pW / 2 + 14, pH * 0.4, 8, 2, RETRO_PALETTE[11]);
    // Floor
    pxRect(pc, 0, floorY, pW, pH - floorY, RETRO_PALETTE[12]);
    pxRect(pc, 0, floorY, pW, 2, RETRO_PALETTE[10]);
    return;
  }

  if (bgTheme === 'night_sky' || bgTheme === 'space_orbit') {
    pxRect(pc, 0, 0, pW, pH, RETRO_PALETTE[0]);
    for (let i = 0; i < 24; i++) {
      const sx = (i * 47 + 13) % pW;
      const sy = (i * 29 + 7) % Math.max(10, Math.round(pH * 0.62));
      pxRect(pc, sx, sy, 1, 1, i % 3 === 0 ? RETRO_PALETTE[15] : RETRO_PALETTE[14]);
    }
    if (bgTheme === 'night_sky') {
      pxRect(pc, pW * 0.78, pH * 0.16, 8, 8, RETRO_PALETTE[11]);
      pxRect(pc, pW * 0.8, pH * 0.15, 7, 7, RETRO_PALETTE[0]);
    }
    pxRect(pc, 0, Math.round(pH * 0.68), pW, Math.round(pH * 0.32), RETRO_PALETTE[1]);
    return;
  }

  const horizonY = Math.round(pH * 0.66);
  if (bgTheme === 'mountain_sky') {
    // Pixel stepped mountains (strictly for mountain_sky)
    for (let x = 0; x < pW; x += 2) {
      const h1 = Math.round(Math.abs(Math.sin(x * 0.025)) * (pH * 0.16) + 12);
      pxRect(pc, x, horizonY - h1, 2, h1 + 8, RETRO_PALETTE[1]);
      const h2 = Math.round(Math.abs(Math.cos(x * 0.035 + 1.1)) * (pH * 0.1) + 6);
      pxRect(pc, x, horizonY - h2 + 4, 2, h2 + 4, RETRO_PALETTE[6]);
    }
  } else if (bgTheme === 'ocean_horizon') {
    pxRect(pc, 0, horizonY - 4, pW, pH - horizonY + 4, RETRO_PALETTE[3]);
    for (let x = 0; x < pW; x += 8) {
      const wy = horizonY + 4 + Math.round(Math.sin(x * 0.12 + localTime * 2) * 2);
      pxRect(pc, x, wy, 5, 1, RETRO_PALETTE[15]);
    }
    return;
  } else if (bgTheme === 'city_skyline') {
    for (let x = 4; x < pW; x += 18) {
      const bh = 14 + ((x * 7) % 24);
      pxRect(pc, x, horizonY - bh, 13, bh, RETRO_PALETTE[1]);
      pxRect(pc, x + 2, horizonY - bh + 4, 2, 2, RETRO_PALETTE[11]);
      pxRect(pc, x + 8, horizonY - bh + 10, 2, 2, RETRO_PALETTE[11]);
    }
  }

  // Ground strip & grass pixels
  pxRect(pc, 0, horizonY, pW, pH - horizonY, RETRO_PALETTE[12]);
  pxRect(pc, 0, horizonY, pW, 4, RETRO_PALETTE[7]);
  pxRect(pc, 0, horizonY + 4, pW, 2, RETRO_PALETTE[6]);

  if (bgTheme === 'graph_paper') {
    pc.fillStyle = RETRO_PALETTE[4];
    for (let x = 0; x < pW; x += 24) {
      for (let y = 0; y < horizonY; y += 24) {
        pc.fillRect(x, y, 1, 1);
      }
    }
  }
}

function drawPixelCharacter(
  pc: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  localTime: number,
  isWalking: boolean,
  isPointing: boolean,
  mouthOpen: boolean,
  dirX: number,
  assetId: string,
): void {
  const s = Math.max(1, Math.round(scale));
  const px = Math.round(x);
  const bob = isWalking ? (Math.floor(localTime * 6) % 2 === 0 ? -s : 0) : 0;
  const py = Math.round(y + bob);
  const legAlt = isWalking ? (Math.floor(localTime * 6) % 2 === 0 ? 1 : -1) : 0;
  const coatHex = /(engineer|worker|tbm)/.test(assetId.toLowerCase()) ? RETRO_PALETTE[10] : RETRO_PALETTE[4];
  const blink = (localTime % 3.5) > 3.3;

  // Ground contact shadow
  pxRect(pc, px - 6 * s, py + 15 * s, 12 * s, 2 * s, RETRO_PALETTE[0]);

  // Legs
  pxRect(pc, px - 4 * s, py + 9 * s, 3 * s, (6 + legAlt) * s, RETRO_PALETTE[1]);
  pxRect(pc, px + 1 * s, py + 9 * s, 3 * s, (6 - legAlt) * s, RETRO_PALETTE[1]);
  // Boots
  pxRect(pc, px - 4 * s, py + (14 + legAlt) * s, 4 * s, 2 * s, RETRO_PALETTE[0]);
  pxRect(pc, px + 1 * s, py + (14 - legAlt) * s, 4 * s, 2 * s, RETRO_PALETTE[0]);

  // Torso jacket + outline
  pxRect(pc, px - 6 * s, py + 1 * s, 12 * s, 9 * s, RETRO_PALETTE[0]);
  pxRect(pc, px - 5 * s, py + 2 * s, 10 * s, 7 * s, coatHex);
  pxRect(pc, px - 2 * s, py + 2 * s, 1 * s, 7 * s, RETRO_PALETTE[15]);
  pxRect(pc, px + 1 * s, py + 2 * s, 1 * s, 7 * s, RETRO_PALETTE[15]);

  // Arms
  pxRect(pc, px - 8 * s, py + 2 * s, 2 * s, 6 * s, coatHex);
  if (isPointing) {
    const reach = dirX < 0 ? -12 * s : 6 * s;
    pxRect(pc, px + reach, py + 2 * s, 6 * s, 2 * s, coatHex);
    pxRect(pc, px + (dirX < 0 ? -13 * s : 12 * s), py + 2 * s, 2 * s, 2 * s, RETRO_PALETTE[13]);
  } else {
    pxRect(pc, px + 6 * s, py + 2 * s, 2 * s, 6 * s, coatHex);
  }

  // Head + hardhat
  pxRect(pc, px - 5 * s, py - 9 * s, 10 * s, 10 * s, RETRO_PALETTE[0]);
  pxRect(pc, px - 4 * s, py - 8 * s, 8 * s, 8 * s, RETRO_PALETTE[13]);
  pxRect(pc, px - 5 * s, py - 11 * s, 10 * s, 4 * s, RETRO_PALETTE[11]);
  pxRect(pc, px - 6 * s, py - 8 * s, 12 * s, 2 * s, RETRO_PALETTE[11]);

  // Eyes & lip-sync mouth
  if (!blink) {
    pxRect(pc, px - 2 * s, py - 5 * s, 1 * s, 2 * s, RETRO_PALETTE[0]);
    pxRect(pc, px + 2 * s, py - 5 * s, 1 * s, 2 * s, RETRO_PALETTE[0]);
  } else {
    pxRect(pc, px - 2 * s, py - 4 * s, 2 * s, 1 * s, RETRO_PALETTE[0]);
    pxRect(pc, px + 1 * s, py - 4 * s, 2 * s, 1 * s, RETRO_PALETTE[0]);
  }
  if (mouthOpen) {
    pxRect(pc, px - 1 * s, py - 2 * s, 3 * s, 2 * s, RETRO_PALETTE[9]);
  } else {
    pxRect(pc, px - 1 * s, py - 2 * s, 3 * s, 1 * s, RETRO_PALETTE[12]);
  }
}

function drawPixelProp(
  pc: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  assetId: string,
  label: string,
): void {
  const s = Math.max(1, Math.round(scale));
  const px = Math.round(x);
  const py = Math.round(y);
  const hay = `${assetId} ${label}`.toLowerCase();
  const cat = classifyAssetCategory(assetId, label);

  if (/(satellite|gnss)/.test(hay)) {
    pxRect(pc, px - 14 * s, py - 3 * s, 8 * s, 6 * s, RETRO_PALETTE[4]);
    pxRect(pc, px + 6 * s, py - 3 * s, 8 * s, 6 * s, RETRO_PALETTE[4]);
    pxRect(pc, px - 5 * s, py - 5 * s, 10 * s, 10 * s, RETRO_PALETTE[15]);
    pxRect(pc, px - 2 * s, py - 2 * s, 4 * s, 4 * s, RETRO_PALETTE[7]);
    pxRect(pc, px - 1 * s, py + 5 * s, 2 * s, 5 * s, RETRO_PALETTE[11]);
  } else if (cat === 'machine' || /(tbm|drill)/.test(hay)) {
    pxRect(pc, px - 13 * s, py - 7 * s, 20 * s, 14 * s, RETRO_PALETTE[0]);
    pxRect(pc, px - 12 * s, py - 6 * s, 18 * s, 12 * s, RETRO_PALETTE[3]);
    pxRect(pc, px - 10 * s, py - 4 * s, 6 * s, 4 * s, RETRO_PALETTE[5]);
    pxRect(pc, px + 7 * s, py - 8 * s, 5 * s, 16 * s, RETRO_PALETTE[10]);
    pxRect(pc, px - 11 * s, py + 6 * s, 16 * s, 3 * s, RETRO_PALETTE[14]);
  } else if (/(total_station|station)/.test(hay)) {
    pxRect(pc, px - 1 * s, py + 2 * s, 2 * s, 12 * s, RETRO_PALETTE[14]);
    pxRect(pc, px - 6 * s, py + 12 * s, 12 * s, 2 * s, RETRO_PALETTE[14]);
    pxRect(pc, px - 5 * s, py - 7 * s, 10 * s, 9 * s, RETRO_PALETTE[10]);
    pxRect(pc, px + 2 * s, py - 4 * s, 3 * s, 3 * s, RETRO_PALETTE[9]);
  } else if (/(prism|target)/.test(hay)) {
    pxRect(pc, px - 1 * s, py + 3 * s, 2 * s, 10 * s, RETRO_PALETTE[14]);
    pxRect(pc, px - 6 * s, py - 8 * s, 12 * s, 12 * s, RETRO_PALETTE[11]);
    pxRect(pc, px - 4 * s, py - 6 * s, 8 * s, 8 * s, RETRO_PALETTE[7]);
    pxRect(pc, px - 1 * s, py - 3 * s, 2 * s, 2 * s, RETRO_PALETTE[15]);
  } else {
    pxRect(pc, px - 12 * s, py - 10 * s, 24 * s, 22 * s, RETRO_PALETTE[14]);
    pxRect(pc, px - 8 * s, py - 6 * s, 16 * s, 18 * s, RETRO_PALETTE[0]);
    pxRect(pc, px - 14 * s, py + 12 * s, 28 * s, 3 * s, RETRO_PALETTE[7]);
  }
}

export const pixelArtRenderer: RenderStylePlugin = {
  id: 'pixel_art',
  meta: STYLE_OPTIONS.find((s) => s.id === 'pixel_art')!,
  getTransitionBackdrop: () => '#0f0f1b',

  renderScene: (rc) => {
    const { ctx, W, H, bgTheme, scene, localTime, duration } = rc;
    const isLandscape = W > H;
    // True low-resolution offscreen canvas (320x180 for 16:9 or 180x320 for 9:16)
    const pW = isLandscape ? 320 : 180;
    const pH = isLandscape ? 180 : 320;
    const buf = ensurePixelBuffer(pW, pH);
    const pc = buf.getContext('2d');
    if (!pc) return;
    pc.imageSmoothingEnabled = false;

    drawPixelSceneBackground(pc, pW, pH, bgTheme, scene.palette_mood, localTime);

    const mouthState = getSceneCharacterMouthState(scene.narration, localTime, duration);
    const mouthOpen = mouthState === 'open' || mouthState === 'wide';

    // Draw pixel placements snapped to integer coordinates
    const centers: Array<{ x: number; y: number }> = [];
    scene.placements.forEach((p) => {
      const tf = computePlacementTransform(p, localTime, duration);
      const sx = Math.round(clamp(tf.baseXNorm, 0.14, 0.86) * pW);
      const sy = Math.round(
        isLandscape
          ? pH * (0.34 + clamp((tf.baseYNorm - 0.28) / 0.46, 0, 1) * 0.32)
          : clamp(tf.baseYNorm, 0.28, 0.68) * pH,
      );
      centers.push({ x: sx, y: sy });
      const unitScale = clamp((p.scale || 1) * (isLandscape ? 2.0 : 2.1), 1.5, 4);

      if (isCharacterPlacement(p.asset_id, p.label)) {
        drawPixelCharacter(
          pc,
          sx,
          sy,
          unitScale,
          localTime,
          p.animation === 'walk',
          p.animation === 'point_inspect',
          mouthOpen,
          tf.dirX,
          p.asset_id,
        );
      } else {
        drawPixelProp(pc, sx, sy, unitScale, p.asset_id, p.label);
      }
    });

    // Pixel laser beams
    scene.placements.forEach((p, idx) => {
      if (p.animation !== 'laser_sweep') return;
      const from = centers[idx];
      const tIdx = scene.placements.findIndex(
        (o, oi) => oi !== idx && (p.target_asset_id ? o.asset_id === p.target_asset_id : true),
      );
      if (!from || tIdx < 0 || !centers[tIdx]) return;
      const to = centers[tIdx];
      const steps = Math.max(8, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 2));
      for (let i = 0; i <= steps; i++) {
        if ((i + Math.floor(localTime * 12)) % 3 === 0) continue;
        const u = i / steps;
        pxRect(
          pc,
          from.x + (to.x - from.x) * u,
          from.y + (to.y - from.y) * u,
          2,
          2,
          snapToRetroPalette('#ff004d'),
        );
      }
    });

    // Pixel rain drops
    if (scene.weather === 'rain' || scene.weather === 'storm') {
      const count = scene.weather === 'storm' ? 42 : 24;
      for (let i = 0; i < count; i++) {
        const rx = (i * 37 + Math.round(localTime * 55)) % pW;
        const ry = (i * 53 + Math.round(localTime * 140)) % pH;
        pxRect(pc, rx, ry, 1, 6, RETRO_PALETTE[5]);
      }
    }

    // Crisp nearest-neighbor upscale onto full display canvas!
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, 0, 0, pW, pH, 0, 0, W, H);
    ctx.restore();

    // Subtle crisp stepped border frame & heading in blocky Silkscreen font
    if (scene.heading || scene.beat_role) {
      const { metrics } = rc;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let y = metrics.headingTop;
      if (scene.beat_role) {
        const sz = Math.round(metrics.isLandscape ? 20 : 22);
        ctx.font = `700 ${sz}px ${getDisplayFont('pixel', scene.beat_role)}`;
        ctx.fillStyle = '#0f0f1b';
        ctx.fillText(scene.beat_role.toUpperCase(), W / 2 + 4, y + 4);
        ctx.fillStyle = '#ffec27';
        ctx.fillText(scene.beat_role.toUpperCase(), W / 2, y);
        y += sz * 1.45;
      }
      if (scene.heading) {
        const isSi = containsSinhala(scene.heading);
        const sz = Math.round((metrics.isLandscape ? 38 : 40) * (isSi ? 0.96 : 1));
        ctx.font = `700 ${sz}px ${getDisplayFont('pixel', scene.heading)}`;
        const lines = wrapTextLines(ctx, isSi ? scene.heading : scene.heading.toUpperCase(), metrics.headingMaxWidth);
        lines.slice(0, 2).forEach((ln) => {
          ctx.fillStyle = '#0f0f1b';
          ctx.fillText(ln, W / 2 + 5, y + 5);
          ctx.fillStyle = '#fff1e8';
          ctx.fillText(ln, W / 2, y);
          y += sz * (isSi ? 1.42 : 1.24);
        });
      }
      ctx.restore();
    }
  },

  postProcess: (rc) => {
    const { ctx: c, W, H } = rc;
    // Ultra-subtle pixel grid lines matching upscale block size so edges feel authentically retro
    const step = Math.round(W / (W > H ? 320 : 180));
    if (step >= 4) {
      c.save();
      c.fillStyle = 'rgba(15, 15, 27, 0.08)';
      for (let x = 0; x < W; x += step) c.fillRect(x, 0, 1, H);
      for (let y = 0; y < H; y += step) c.fillRect(0, y, W, 1);
      c.restore();
    }
  },

  renderHudCard: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    const card = scene.hud_card;
    if (!card || card.type === 'none') return;
    const startSec = clamp(card.at_pct ?? 0.08, 0, 0.7) * duration;
    if (localTime < startSec) return;
    const t = localTime - startSec;
    const enter = easeOutCubic(clamp(t / 0.25, 0, 1));

    c.save();
    c.globalAlpha = enter;
    if (card.type === 'stamp') {
      const text = (card.title || 'ALERT').toUpperCase();
      c.translate(metrics.isLandscape ? W * 0.76 : W * 0.52, metrics.isLandscape ? H * 0.34 : H * 0.31);
      c.font = `700 ${Math.round(34 * metrics.unit)}px ${getDisplayFont('pixel', text)}`;
      const tw = c.measureText(text).width + 44;
      c.fillStyle = '#0f0f1b';
      c.fillRect(-tw / 2 + 8, -32 + 8, tw, 64);
      c.fillStyle = '#ff004d';
      c.fillRect(-tw / 2, -32, tw, 64);
      c.strokeStyle = '#fff1e8';
      c.lineWidth = 6;
      c.strokeRect(-tw / 2 + 4, -28, tw - 8, 56);
      c.fillStyle = '#fff1e8';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, 0, 2);
      c.restore();
      return;
    }

    if (card.type === 'big_number') {
      const countP = easeOutExpo(clamp(t / Math.min(1.5, Math.max(0.6, duration * 0.48)), 0, 1));
      const val = Math.round((card.from_value ?? 0) + ((card.to_value ?? 100) - (card.from_value ?? 0)) * countP);
      const text = `${val.toLocaleString()}${card.suffix || ''}`;
      c.translate(metrics.isLandscape ? W * 0.78 : W / 2, metrics.isLandscape ? H * 0.36 : 310);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${Math.round(84 * metrics.unit)}px "Silkscreen", monospace`;
      c.fillStyle = '#0f0f1b';
      c.fillText(text, 8, 8);
      c.fillStyle = '#ffec27';
      c.fillText(text, 0, 0);
      if (card.subtitle) {
        c.font = `700 ${Math.round(20 * metrics.unit)}px ${getDisplayFont('pixel', card.subtitle)}`;
        c.fillStyle = '#0f0f1b';
        c.fillText(card.subtitle.toUpperCase(), 4, 62 * metrics.unit + 4);
        c.fillStyle = '#fff1e8';
        c.fillText(card.subtitle.toUpperCase(), 0, 62 * metrics.unit);
      }
      c.restore();
      return;
    }

    const text = (card.title || '').trim();
    if (!text) {
      c.restore();
      return;
    }
    const font = getDisplayFont('pixel', text);
    c.font = `700 ${Math.round(22 * metrics.unit)}px ${font}`;
    const bw = Math.min(W - 120, Math.max(240, c.measureText(text).width + 48));
    const bh = card.subtitle ? 78 * metrics.unit : 52 * metrics.unit;
    const x = metrics.padX;
    const y = card.type === 'date_card' ? metrics.stageTop - 10 : metrics.stageBottom - bh - 10;
    c.fillStyle = '#0f0f1b';
    c.fillRect(x + 8, y + 8, bw, bh);
    c.fillStyle = '#1d2b53';
    c.fillRect(x, y, bw, bh);
    c.strokeStyle = '#ffec27';
    c.lineWidth = 6;
    c.strokeRect(x, y, bw, bh);
    c.fillStyle = '#ffec27';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(text.toUpperCase(), x + 16, y + 14);
    if (card.subtitle) {
      c.font = `400 ${Math.round(16 * metrics.unit)}px ${getDisplayFont('pixel', card.subtitle)}`;
      c.fillStyle = '#fff1e8';
      c.fillText(card.subtitle, x + 16, y + 44 * metrics.unit);
    }
    c.restore();
  },

  renderCaptions: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    const words = splitCaptionWords(scene.narration);
    if (words.length === 0) return;

    const isSi = containsSinhala(scene.narration);
    const font = getDisplayFont('pixel', scene.narration);
    let fontSize = Math.round(metrics.captionFontSize * (isSi ? 0.9 : 0.72));
    const activeIdx = getActiveCaptionWordIndex(words, localTime, duration, scene.word_timings);
    const displayWords = isSi ? words : words.map((w) => w.toUpperCase());

    c.save();
    c.font = `700 ${fontSize}px ${font}`;
    const widest = Math.max(...displayWords.map((w) => c.measureText(w).width), 0);
    if (widest > metrics.captionMaxWidth) {
      fontSize = Math.max(18, Math.floor(fontSize * (metrics.captionMaxWidth / widest)));
      c.font = `700 ${fontSize}px ${font}`;
    }

    const spaceW = c.measureText(' ').width * (isSi ? 1.25 : 1.2);
    const lines = buildCaptionLines(c, displayWords, metrics.captionMaxWidth, spaceW, activeIdx, 2);
    const lineH = fontSize * (isSi ? 1.5 : 1.48);
    const padX = 28;
    const padY = 20;
    const maxW = Math.min(metrics.captionMaxWidth, Math.max(...lines.map((l) => l.width), 120));
    const boxW = maxW + padX * 2;
    const boxH = lines.length * lineH + padY * 2;
    const boxX = Math.round((W - boxW) / 2);
    const boxY = Math.round(H - metrics.captionBottomMargin - boxH);

    // Classic 16-bit RPG dialog box: hard offset shadow, stepped double border
    c.fillStyle = '#0f0f1b';
    c.fillRect(boxX + 10, boxY + 10, boxW, boxH);
    c.fillStyle = '#1d2b53';
    c.fillRect(boxX, boxY, boxW, boxH);
    c.strokeStyle = '#fff1e8';
    c.lineWidth = 6;
    c.strokeRect(boxX + 3, boxY + 3, boxW - 6, boxH - 6);
    c.strokeStyle = '#0f0f1b';
    c.lineWidth = 4;
    c.strokeRect(boxX + 9, boxY + 9, boxW - 18, boxH - 18);

    c.textAlign = 'left';
    c.textBaseline = 'middle';
    lines.forEach((ln, li) => {
      let cx = Math.round((W - ln.width) / 2);
      const cy = Math.round(boxY + padY + li * lineH + lineH / 2);
      ln.items.forEach((it, ii) => {
        const isActive = it.idx === activeIdx;
        if (isActive) {
          c.fillStyle = '#ff004d';
          c.fillRect(cx - 6, cy - fontSize * 0.62, it.width + 12, fontSize * 1.24);
        }
        c.fillStyle = '#0f0f1b';
        c.fillText(it.word, cx + 3, cy + 3);
        c.fillStyle = isActive ? '#ffec27' : '#fff1e8';
        c.fillText(it.word, cx, cy);
        cx += it.width + (ii < ln.items.length - 1 ? spaceW : 0);
      });
    });
    c.restore();
  },
};
