import {
  clamp,
  computePlacementTransform,
  containsSinhala,
  easeOutCubic,
  easeOutExpo,
  splitCaptionWords,
} from '../studioLogic';
import {
  buildCaptionLines,
  drawJointedPuppetCharacter,
  drawStyleNativeProp,
  getActiveCaptionWordIndex,
  getDisplayFont,
  getSceneCharacterMouthState,
  hashString,
  hexToRgba,
  isCharacterPlacement,
  mapPlacementToStage,
  wrapTextLines,
} from './drawingPrimitives';
import { STYLE_OPTIONS, type RenderStylePlugin, type SceneRenderContext } from './types';

let crtBufferCanvas: HTMLCanvasElement | null = null;

function ensureCrtBuffer(W: number, H: number): HTMLCanvasElement {
  if (!crtBufferCanvas) crtBufferCanvas = document.createElement('canvas');
  if (crtBufferCanvas.width !== W || crtBufferCanvas.height !== H) {
    crtBufferCanvas.width = W;
    crtBufferCanvas.height = H;
  }
  return crtBufferCanvas;
}

function drawCrtBackground(rc: SceneRenderContext): void {
  const { ctx: c, W, H, bgTheme, localTime } = rc;
  c.fillStyle = '#030812';
  c.fillRect(0, 0, W, H);

  // Deep radial phosphor glow
  const glow = c.createRadialGradient(W / 2, H * 0.48, 20, W / 2, H * 0.48, Math.max(W, H) * 0.65);
  glow.addColorStop(0, 'rgba(8, 145, 178, 0.22)');
  glow.addColorStop(0.6, 'rgba(4, 30, 48, 0.16)');
  glow.addColorStop(1, 'transparent');
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);

  // Perspective neon floor grid
  const horizonY = H * 0.62;
  c.save();
  c.strokeStyle = 'rgba(34, 211, 238, 0.34)';
  c.lineWidth = 2;
  const scroll = (localTime * 48) % 52;
  for (let i = 0; i < 10; i++) {
    const t = (i * 52 + scroll) / 520;
    const y = horizonY + Math.pow(t, 1.7) * (H - horizonY);
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(W, y);
    c.stroke();
  }
  for (let i = -8; i <= 8; i++) {
    c.beginPath();
    c.moveTo(W / 2 + i * 28, horizonY);
    c.lineTo(W / 2 + i * 220, H);
    c.stroke();
  }

  // Horizon wireframe matched to scene theme
  c.strokeStyle = '#34d399';
  c.shadowColor = '#34d399';
  c.shadowBlur = 14;
  c.lineWidth = 3;
  if (bgTheme === 'mountain_sky') {
    c.beginPath();
    c.moveTo(0, horizonY);
    c.lineTo(W * 0.18, H * 0.41);
    c.lineTo(W * 0.36, H * 0.54);
    c.lineTo(W * 0.58, H * 0.36);
    c.lineTo(W * 0.82, H * 0.5);
    c.lineTo(W, horizonY);
    c.stroke();
    // Retro segmented sun disc
    c.strokeStyle = '#fbbf24';
    c.shadowColor = '#fbbf24';
    c.beginPath();
    c.arc(W * 0.78, H * 0.28, Math.min(W, H) * 0.075, 0, Math.PI * 2);
    c.stroke();
  } else if (bgTheme === 'tunnel_rock') {
    const archR = Math.min(W * 0.38, H * 0.42);
    for (let k = 0; k < 4; k++) {
      const r = archR * (1 - k * 0.2);
      c.globalAlpha = 1 - k * 0.22;
      c.beginPath();
      c.arc(W / 2, horizonY, r, Math.PI, 0, false);
      c.stroke();
    }
    c.globalAlpha = 1;
  } else {
    // Oscilloscope / telemetry rings
    c.strokeStyle = 'rgba(34, 211, 238, 0.32)';
    const rBase = Math.min(W, H) * 0.22;
    for (let k = 0; k < 3; k++) {
      c.beginPath();
      c.arc(W / 2, H * 0.46, rBase + k * 75, 0, Math.PI * 2);
      c.stroke();
    }
    // Sweeping radar line
    const ang = localTime * 1.4;
    c.strokeStyle = 'rgba(52, 211, 153, 0.7)';
    c.beginPath();
    c.moveTo(W / 2, H * 0.46);
    c.lineTo(W / 2 + Math.cos(ang) * (rBase + 150), H * 0.46 + Math.sin(ang) * (rBase + 150));
    c.stroke();
  }
  c.restore();

  // Top-left CRT telemetry micro-readout
  c.save();
  c.font = `600 ${Math.max(14, Math.round(W * 0.015))}px "JetBrains Mono", monospace`;
  c.fillStyle = 'rgba(52, 211, 153, 0.72)';
  c.textAlign = 'left';
  c.textBaseline = 'top';
  c.fillText(`SYS//CH-${String(rc.sceneIndex + 1).padStart(2, '0')}  T+${rc.globalTime.toFixed(1)}s`, 32, 24);
  c.restore();
}

export const retroCrtRenderer: RenderStylePlugin = {
  id: 'retro_crt',
  meta: STYLE_OPTIONS.find((s) => s.id === 'retro_crt')!,
  getTransitionBackdrop: () => '#030812',

  renderScene: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    drawCrtBackground(rc);

    // Neon glowing heading
    if (scene.heading || scene.beat_role) {
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'top';
      let y = metrics.headingTop + (metrics.isLandscape ? 14 : 26);
      if (scene.beat_role) {
        const font = getDisplayFont('terminal', scene.beat_role);
        const sz = Math.round(metrics.isLandscape ? 20 : 22);
        c.font = `600 ${sz}px ${font}`;
        c.fillStyle = '#fbbf24';
        c.shadowColor = '#fbbf24';
        c.shadowBlur = 12;
        c.fillText(`[ ${scene.beat_role.toUpperCase()} ]`, W / 2, y);
        y += sz * 1.5;
      }
      if (scene.heading) {
        const isSi = containsSinhala(scene.heading);
        const font = getDisplayFont('terminal', scene.heading);
        const sz = Math.round((metrics.isLandscape ? 44 : 48) * (isSi ? 0.92 : 1));
        c.font = `700 ${sz}px ${font}`;
        c.fillStyle = '#a5f3fc';
        c.shadowColor = '#22d3ee';
        c.shadowBlur = 18;
        const lines = wrapTextLines(c, scene.heading, metrics.headingMaxWidth);
        lines.slice(0, 2).forEach((ln) => {
          c.fillText(ln, W / 2, y);
          y += sz * (isSi ? 1.4 : 1.2);
        });
      }
      c.restore();
    }

    const mouthState = getSceneCharacterMouthState(scene.narration, localTime, duration);
    const centers: Array<{ x: number; y: number; size: number }> = [];

    scene.placements.forEach((p, idx) => {
      const tf = computePlacementTransform(p, localTime, duration);
      const pos = mapPlacementToStage(tf.baseXNorm, tf.baseYNorm, metrics);
      const cx = pos.x + tf.offsetX;
      const cy = pos.y + tf.offsetY;
      const size = metrics.assetBaseSize * (p.scale || 1) * tf.animScale * 1.06;
      centers.push({ x: cx, y: cy, size });
      const seed = hashString(`crt_${scene.id}_${p.asset_id}_${idx}`);

      if (isCharacterPlacement(p.asset_id, p.label)) {
        drawJointedPuppetCharacter(c, {
          x: cx,
          y: cy,
          size,
          skin: 'retro_crt',
          placement: p,
          localTime,
          dirX: tf.dirX,
          isMoving: tf.isMoving,
          mouthState: p.mouth_state || mouthState,
          seed,
        });
      } else {
        drawStyleNativeProp(c, cx, cy, size, 'retro_crt', p, localTime, seed);
      }

      if (p.label) {
        c.save();
        const font = getDisplayFont('terminal', p.label);
        c.font = `600 ${Math.round(22 * metrics.unit)}px ${font}`;
        const tw = c.measureText(p.label).width + 26;
        const px = clamp(cx - tw / 2, 24, W - tw - 24);
        const py = clamp(cy + size * 0.54, metrics.stageTop, metrics.stageBottom - 36);
        c.fillStyle = 'rgba(3, 8, 18, 0.85)';
        c.strokeStyle = '#22d3ee';
        c.shadowColor = '#22d3ee';
        c.shadowBlur = 10;
        c.lineWidth = 2;
        c.fillRect(px, py, tw, 34 * metrics.unit);
        c.strokeRect(px, py, tw, 34 * metrics.unit);
        c.fillStyle = '#a5f3fc';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(p.label, px + tw / 2, py + 17 * metrics.unit);
        c.restore();
      }
    });

    // Phosphor laser beams
    scene.placements.forEach((p, idx) => {
      if (p.animation !== 'laser_sweep') return;
      const from = centers[idx];
      const targetIdx = scene.placements.findIndex(
        (o, oi) => oi !== idx && (p.target_asset_id ? o.asset_id === p.target_asset_id : true),
      );
      if (!from || targetIdx < 0 || !centers[targetIdx]) return;
      const to = centers[targetIdx];
      c.save();
      c.strokeStyle = '#fb7185';
      c.shadowColor = '#fb7185';
      c.shadowBlur = 22;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(from.x, from.y);
      c.lineTo(to.x, to.y);
      c.stroke();
      c.strokeStyle = '#fff1f2';
      c.lineWidth = 1.6;
      c.stroke();
      c.restore();
    });

    // Digital rain glyphs/streaks when weather is rain or storm
    if (scene.weather === 'rain' || scene.weather === 'storm') {
      c.save();
      c.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      c.shadowColor = '#34d399';
      c.shadowBlur = 6;
      c.lineWidth = 2;
      for (let i = 0; i < 48; i++) {
        const px = (i * 89) % W;
        const py = ((i * 173 + localTime * 780) % (H + 80)) - 40;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px, py + 32);
        c.stroke();
      }
      c.restore();
    }
  },

  postProcess: (rc) => {
    const { ctx: c, W, H, globalTime } = rc;
    // Copy current frame to offscreen buffer for genuine RGB chromatic split
    const buf = ensureCrtBuffer(W, H);
    const bctx = buf.getContext('2d');
    if (bctx) {
      bctx.clearRect(0, 0, W, H);
      bctx.drawImage(c.canvas, 0, 0);

      const shift = Math.round(Math.max(3, W * 0.0032));
      c.save();
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = 0.22;
      c.drawImage(buf, -shift, 0);
      c.drawImage(buf, shift, 0);
      // Tint left/right fringe subtly red/cyan
      c.fillStyle = 'rgba(255, 0, 80, 0.06)';
      c.fillRect(0, 0, W, H);
      c.restore();
    }

    // Horizontal CRT scanlines
    c.save();
    c.fillStyle = 'rgba(0, 0, 0, 0.26)';
    const step = H > W ? 5 : 4;
    for (let y = 0; y < H; y += step) {
      c.fillRect(0, y, W, 2);
    }

    // Rolling faint phosphor refresh bar
    const rollY = ((globalTime * 190) % (H + 220)) - 110;
    const barGrad = c.createLinearGradient(0, rollY - 70, 0, rollY + 70);
    barGrad.addColorStop(0, 'transparent');
    barGrad.addColorStop(0.5, 'rgba(34, 211, 238, 0.09)');
    barGrad.addColorStop(1, 'transparent');
    c.fillStyle = barGrad;
    c.fillRect(0, rollY - 70, W, 140);

    // Subtle periodic phosphor flicker (never strobing!)
    const flicker = Math.sin(globalTime * 27.3) * Math.sin(globalTime * 11.7) > 0.88 ? 0.06 : 0;
    if (flicker > 0) {
      c.fillStyle = hexToRgba('#22d3ee', flicker);
      c.fillRect(0, 0, W, H);
    }

    // Screen curvature bezel vignette
    const vig = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.72);
    vig.addColorStop(0, 'transparent');
    vig.addColorStop(0.82, 'rgba(2, 6, 16, 0.28)');
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.86)');
    c.fillStyle = vig;
    c.fillRect(0, 0, W, H);

    // Subtle rounded inner CRT bezel line
    c.strokeStyle = 'rgba(34, 211, 238, 0.28)';
    c.lineWidth = 4;
    c.strokeRect(10, 10, W - 20, H - 20);
    c.restore();
  },

  renderHudCard: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    const card = scene.hud_card;
    if (!card || card.type === 'none') return;
    const startSec = clamp(card.at_pct ?? 0.08, 0, 0.7) * duration;
    if (localTime < startSec) return;
    const t = localTime - startSec;
    const enter = easeOutCubic(clamp(t / 0.3, 0, 1));

    c.save();
    c.globalAlpha = enter;
    if (card.type === 'stamp') {
      const text = (card.title || 'ALERT').toUpperCase();
      c.translate(metrics.isLandscape ? W * 0.76 : W * 0.52, metrics.isLandscape ? H * 0.34 : H * 0.31);
      c.rotate(-0.08);
      c.font = `700 ${Math.round(42 * metrics.unit)}px ${getDisplayFont('terminal', text)}`;
      const tw = c.measureText(text).width + 52;
      c.fillStyle = 'rgba(24, 4, 14, 0.86)';
      c.fillRect(-tw / 2, -36, tw, 72);
      c.strokeStyle = '#fb7185';
      c.shadowColor = '#fb7185';
      c.shadowBlur = 18;
      c.lineWidth = 4;
      c.strokeRect(-tw / 2, -36, tw, 72);
      c.fillStyle = '#fecdd3';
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
      c.font = `700 ${Math.round(104 * metrics.unit)}px "JetBrains Mono", monospace`;
      c.fillStyle = '#34d399';
      c.shadowColor = '#34d399';
      c.shadowBlur = 24;
      c.fillText(text, 0, 0);
      if (card.subtitle) {
        c.font = `600 ${Math.round(24 * metrics.unit)}px ${getDisplayFont('terminal', card.subtitle)}`;
        c.fillStyle = '#a5f3fc';
        c.fillText(`// ${card.subtitle}`, 0, 66 * metrics.unit);
      }
      c.restore();
      return;
    }

    const text = (card.title || '').trim();
    if (!text) {
      c.restore();
      return;
    }
    const font = getDisplayFont('terminal', text);
    c.font = `700 ${Math.round(26 * metrics.unit)}px ${font}`;
    const bw = Math.min(W - 120, Math.max(250, c.measureText(text).width + 52));
    const bh = card.subtitle ? 84 * metrics.unit : 54 * metrics.unit;
    const x = metrics.padX;
    const y = card.type === 'date_card' ? metrics.stageTop - 10 : metrics.stageBottom - bh - 12;
    c.fillStyle = 'rgba(3, 12, 24, 0.9)';
    c.fillRect(x, y, bw, bh);
    c.strokeStyle = '#34d399';
    c.shadowColor = '#34d399';
    c.shadowBlur = 14;
    c.lineWidth = 2.5;
    c.strokeRect(x, y, bw, bh);
    c.fillStyle = '#6ee7b7';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(`> ${text}`, x + 16, y + 12);
    if (card.subtitle) {
      c.font = `500 ${Math.round(19 * metrics.unit)}px ${getDisplayFont('terminal', card.subtitle)}`;
      c.fillStyle = '#67e8f9';
      c.fillText(card.subtitle, x + 18, y + 48 * metrics.unit);
    }
    c.restore();
  },

  renderCaptions: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    const words = splitCaptionWords(scene.narration);
    if (words.length === 0) return;

    const isSi = containsSinhala(scene.narration);
    const font = getDisplayFont('terminal', scene.narration);
    let fontSize = Math.round(metrics.captionFontSize * (isSi ? 0.9 : 0.86));
    const activeIdx = getActiveCaptionWordIndex(words, localTime, duration, scene.word_timings);

    c.save();
    c.font = `600 ${fontSize}px ${font}`;
    const promptPrefix = '> ';
    const promptW = c.measureText(promptPrefix).width;
    const maxLineAllowed = metrics.captionMaxWidth - promptW - 24;
    const widest = Math.max(...words.map((w) => c.measureText(w).width), 0);
    if (widest > maxLineAllowed) {
      fontSize = Math.max(20, Math.floor(fontSize * (maxLineAllowed / widest)));
      c.font = `600 ${fontSize}px ${font}`;
    }

    const spaceW = c.measureText(' ').width * (isSi ? 1.25 : 1.15);
    const lines = buildCaptionLines(c, words, maxLineAllowed, spaceW, activeIdx, 2);
    const lineH = fontSize * (isSi ? 1.48 : 1.38);
    const padX = 28;
    const padY = 18;
    const maxW = Math.min(maxLineAllowed, Math.max(...lines.map((l) => l.width), 120)) + promptW + 18;
    const boxW = maxW + padX * 2;
    const boxH = lines.length * lineH + padY * 2;
    const boxX = (W - boxW) / 2;
    const boxY = H - metrics.captionBottomMargin - boxH;

    // Sharp glowing terminal window frame
    c.fillStyle = 'rgba(2, 8, 18, 0.94)';
    c.fillRect(boxX, boxY, boxW, boxH);
    c.strokeStyle = '#22d3ee';
    c.shadowColor = '#22d3ee';
    c.shadowBlur = 16;
    c.lineWidth = 3;
    c.strokeRect(boxX, boxY, boxW, boxH);
    c.shadowBlur = 0;

    // Small blinking terminal caret on active line end
    const blinkOn = Math.floor(localTime * 3.5) % 2 === 0;
    c.textAlign = 'left';
    c.textBaseline = 'middle';

    lines.forEach((ln, li) => {
      let cx = boxX + padX;
      const cy = boxY + padY + li * lineH + lineH / 2;
      if (li === 0) {
        c.fillStyle = '#34d399';
        c.fillText(promptPrefix, cx, cy);
      }
      cx += promptW;
      ln.items.forEach((it, ii) => {
        const isActive = it.idx === activeIdx;
        if (isActive) {
          c.fillStyle = 'rgba(34, 211, 238, 0.24)';
          c.fillRect(cx - 4, cy - fontSize * 0.62, it.width + 8, fontSize * 1.24);
          c.shadowColor = '#22d3ee';
          c.shadowBlur = 10;
        }
        c.fillStyle = isActive ? '#ecfeff' : '#38bdf8';
        c.fillText(it.word, cx, cy);
        c.shadowBlur = 0;
        cx += it.width + (ii < ln.items.length - 1 ? spaceW : 0);
      });
      if (li === lines.length - 1 && blinkOn) {
        c.fillStyle = '#34d399';
        c.fillRect(cx + 4, cy - fontSize * 0.45, Math.max(8, fontSize * 0.36), fontSize * 0.9);
      }
    });
    c.restore();
  },
};
