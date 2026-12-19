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
  buildWobblyPolyline,
  drawJointedPuppetCharacter,
  drawProgressivePolyline,
  drawStyleNativeProp,
  drawWobblyCircle,
  drawWobblyLine,
  drawWobblyRect,
  getActiveCaptionWordIndex,
  getDisplayFont,
  getPaperFiberCanvas,
  getSceneCharacterMouthState,
  hashString,
  isCharacterPlacement,
  mapPlacementToStage,
  wrapTextLines,
  type Point2D,
} from './drawingPrimitives';
import { STYLE_OPTIONS, type RenderStylePlugin, type SceneRenderContext } from './types';

function drawWhiteboardBackground(rc: SceneRenderContext): Point2D | null {
  const { ctx: c, W, H, bgTheme, scene, localTime } = rc;
  // Crisp off-white studio whiteboard paper (#FEFEFC)
  c.fillStyle = '#FEFEFC';
  c.fillRect(0, 0, W, H);

  // Subtle faint drafting dots so background feels physical and tactile
  c.fillStyle = 'rgba(100, 116, 139, 0.14)';
  const gap = 56;
  for (let gx = gap; gx < W; gx += gap) {
    for (let gy = gap; gy < H; gy += gap) {
      c.fillRect(gx - 1.5, gy - 1.5, 3, 3);
    }
  }

  // Sketchy border frame corners
  const seed = hashString(`wb_bg_${scene.id}`);
  const bgProg = clamp(localTime / 0.55, 0.25, 1);
  let lastTip: Point2D | null = null;
  c.save();
  c.strokeStyle = 'rgba(30, 41, 59, 0.24)';
  c.lineWidth = 3;
  c.lineCap = 'round';
  const m = 24;
  lastTip = drawWobblyRect(c, m, m, W - m * 2, H - m * 2, seed, bgProg, 2.2) || lastTip;

  // Theme-matched hand-sketched background strokes
  c.lineWidth = 3.5;
  if (bgTheme === 'mountain_sky') {
    c.strokeStyle = 'rgba(37, 99, 235, 0.36)';
    const pts = buildWobblyPolyline(
      [
        { x: 40, y: H * 0.68 },
        { x: W * 0.24, y: H * 0.45 },
        { x: W * 0.46, y: H * 0.58 },
        { x: W * 0.72, y: H * 0.41 },
        { x: W - 40, y: H * 0.62 },
      ],
      seed + 10,
      5,
      28,
    );
    lastTip = drawProgressivePolyline(c, pts, bgProg) || lastTip;
    // Sketchy sun with rays
    c.strokeStyle = 'rgba(217, 119, 6, 0.45)';
    drawWobblyCircle(c, W * 0.8, H * 0.23, 44, seed + 11, bgProg, 2.5);
  } else if (bgTheme === 'tunnel_rock') {
    c.strokeStyle = 'rgba(51, 65, 85, 0.42)';
    const archR = Math.min(W * 0.36, H * 0.4);
    const floorY = H * 0.72;
    const archPts: Point2D[] = [];
    for (let i = 0; i <= 18; i++) {
      const a = Math.PI + (i / 18) * Math.PI;
      archPts.push({ x: W / 2 + Math.cos(a) * archR, y: floorY - archR * 0.72 + Math.sin(a) * archR });
    }
    lastTip = drawProgressivePolyline(c, buildWobblyPolyline(archPts, seed + 20, 4, 24), bgProg) || lastTip;
    // Crosshatch rock shading on left/right margins
    c.strokeStyle = 'rgba(100, 116, 139, 0.22)';
    c.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      drawWobblyLine(c, 32, H * 0.3 + i * 38, 120, H * 0.26 + i * 38, seed + 30 + i, bgProg, 1.5);
      drawWobblyLine(c, W - 120, H * 0.26 + i * 38, W - 32, H * 0.3 + i * 38, seed + 50 + i, bgProg, 1.5);
    }
  } else if (bgTheme === 'graph_paper') {
    c.strokeStyle = 'rgba(37, 99, 235, 0.24)';
    c.lineWidth = 2;
    for (let y = H * 0.22; y < H * 0.78; y += 84) {
      drawWobblyLine(c, 48, y, W - 48, y, seed + Math.round(y), bgProg, 1.8);
    }
    for (let x = W * 0.16; x < W * 0.9; x += 130) {
      drawWobblyLine(c, x, H * 0.18, x, H * 0.78, seed + Math.round(x), bgProg, 1.8);
    }
  }
  c.restore();
  return bgProg < 1 ? lastTip : null;
}

function drawMarkerCursorTip(c: CanvasRenderingContext2D, tip: Point2D, unit: number): void {
  c.save();
  c.translate(tip.x, tip.y);
  c.rotate(-0.62);
  const s = Math.max(0.8, unit);
  // Contact shadow
  c.fillStyle = 'rgba(15, 23, 42, 0.16)';
  c.beginPath();
  c.ellipse(18 * s, 10 * s, 32 * s, 8 * s, 0.2, 0, Math.PI * 2);
  c.fill();
  // Marker nib
  c.fillStyle = '#1e293b';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(14 * s, -8 * s);
  c.lineTo(14 * s, 8 * s);
  c.closePath();
  c.fill();
  // White collar + blue barrel
  c.fillStyle = '#e2e8f0';
  c.strokeStyle = '#1e293b';
  c.lineWidth = 2.5 * s;
  c.fillRect(14 * s, -10 * s, 18 * s, 20 * s);
  c.strokeRect(14 * s, -10 * s, 18 * s, 20 * s);
  c.fillStyle = '#2563eb';
  c.fillRect(32 * s, -12 * s, 92 * s, 24 * s);
  c.strokeRect(32 * s, -12 * s, 92 * s, 24 * s);
  // End cap
  c.fillStyle = '#1d4ed8';
  c.fillRect(124 * s, -11 * s, 14 * s, 22 * s);
  c.strokeRect(124 * s, -11 * s, 14 * s, 22 * s);
  c.restore();
}

export const whiteboardSketchRenderer: RenderStylePlugin = {
  id: 'whiteboard_sketch',
  meta: STYLE_OPTIONS.find((s) => s.id === 'whiteboard_sketch')!,
  getTransitionBackdrop: () => '#FEFEFC',

  renderScene: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    let activePenTip: Point2D | null = drawWhiteboardBackground(rc);

    // Heading drawn progressively with blue marker underline
    if (scene.heading || scene.beat_role) {
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'top';
      let y = metrics.headingTop;
      if (scene.beat_role) {
        const isSi = containsSinhala(scene.beat_role);
        const font = getDisplayFont('handwritten', scene.beat_role);
        const sz = Math.round(metrics.isLandscape ? 28 : 32);
        c.font = `${isSi ? 700 : 400} ${sz}px ${font}`;
        c.fillStyle = '#2563eb';
        c.fillText(scene.beat_role.toUpperCase(), W / 2, y);
        y += sz * 1.25;
      }
      if (scene.heading) {
        const isSi = containsSinhala(scene.heading);
        const font = getDisplayFont('handwritten', scene.heading);
        const sz = Math.round((metrics.isLandscape ? 60 : 68) * (isSi ? 0.85 : 1));
        c.font = `${isSi ? 700 : 400} ${sz}px ${font}`;
        c.fillStyle = '#1e293b';
        const lines = wrapTextLines(c, scene.heading, metrics.headingMaxWidth);
        lines.slice(0, 2).forEach((ln) => {
          c.fillText(ln, W / 2, y);
          const tw = Math.min(metrics.headingMaxWidth, c.measureText(ln).width);
          c.strokeStyle = 'rgba(245, 158, 11, 0.72)';
          c.lineWidth = 7;
          c.lineCap = 'round';
          drawWobblyLine(c, W / 2 - tw / 2, y + sz * 1.05, W / 2 + tw / 2, y + sz * 1.05, hashString(ln), clamp(localTime / 0.75, 0, 1), 2.5);
          y += sz * (isSi ? 1.38 : 1.18);
        });
      }
      c.restore();
    }

    // Progressive stroke draw-on window synced to shot start time
    const drawWindow = Math.min(1.5, Math.max(0.75, duration * 0.42));
    const overallDraw = clamp((localTime + 0.08) / drawWindow, 0.08, 1);
    const mouthState = getSceneCharacterMouthState(scene.narration, localTime, duration);
    const centers: Array<{ x: number; y: number; size: number }> = [];

    scene.placements.forEach((p, idx) => {
      const tf = computePlacementTransform(p, localTime, duration);
      const pos = mapPlacementToStage(tf.baseXNorm, tf.baseYNorm, metrics);
      const cx = pos.x + tf.offsetX;
      const cy = pos.y + tf.offsetY;
      const size = metrics.assetBaseSize * (p.scale || 1) * tf.animScale * 1.05;
      centers.push({ x: cx, y: cy, size });
      const seed = hashString(`wb_${scene.id}_${p.asset_id}_${idx}`);

      // Stagger each placement slightly so marker visibly moves from one actor to the next
      const staggerStart = idx * 0.16;
      const itemProgress = clamp((overallDraw - staggerStart) / Math.max(0.35, 1 - staggerStart), 0, 1);
      if (itemProgress <= 0.01) return;

      const onTip = (pt: Point2D) => {
        if (itemProgress > 0.02 && itemProgress < 0.99) {
          activePenTip = pt;
        }
      };

      if (isCharacterPlacement(p.asset_id, p.label)) {
        drawJointedPuppetCharacter(c, {
          x: cx,
          y: cy,
          size,
          skin: 'whiteboard_sketch',
          placement: p,
          localTime,
          dirX: tf.dirX,
          isMoving: tf.isMoving,
          mouthState: p.mouth_state || mouthState,
          seed,
          drawProgress: itemProgress,
          onPenTip: onTip,
        });
      } else {
        drawStyleNativeProp(c, cx, cy, size, 'whiteboard_sketch', p, localTime, seed, itemProgress, onTip);
      }

      if (p.label && itemProgress > 0.5) {
        c.save();
        c.globalAlpha = clamp((itemProgress - 0.5) / 0.35, 0, 1);
        const isSi = containsSinhala(p.label);
        const font = getDisplayFont('handwritten', p.label);
        c.font = `${isSi ? 700 : 400} ${Math.round(30 * metrics.unit)}px ${font}`;
        c.fillStyle = '#2563eb';
        c.textAlign = 'center';
        c.textBaseline = 'top';
        c.fillText(p.label, cx, clamp(cy + size * 0.54, metrics.stageTop, metrics.stageBottom - 36));
        c.restore();
      }
    });

    // Sketchy red marker laser/arrow connectors
    scene.placements.forEach((p, idx) => {
      if (p.animation !== 'laser_sweep') return;
      const from = centers[idx];
      const targetIdx = scene.placements.findIndex(
        (o, oi) => oi !== idx && (p.target_asset_id ? o.asset_id === p.target_asset_id : true),
      );
      if (!from || targetIdx < 0 || !centers[targetIdx]) return;
      const to = centers[targetIdx];
      c.save();
      c.strokeStyle = '#dc2626';
      c.lineWidth = 4;
      c.setLineDash([12, 10]);
      drawWobblyLine(c, from.x, from.y, to.x, to.y, hashString(`wb_l_${idx}`), clamp(localTime / 0.9, 0, 1), 3);
      c.restore();
    });

    // Weather drawn in sketchy blue marker dashes
    if (scene.weather === 'rain' || scene.weather === 'storm') {
      c.save();
      c.strokeStyle = 'rgba(37, 99, 235, 0.45)';
      c.lineWidth = 2.8;
      c.lineCap = 'round';
      for (let i = 0; i < 42; i++) {
        const px = ((i * 113 + localTime * 210) % (W + 100)) - 50;
        const py = ((i * 179 + localTime * 900) % (H + 120)) - 60;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px - 10, py + 34);
        c.stroke();
      }
      c.restore();
    }

    // Active moving pen / marker cursor tip while progressive draw-on is running
    if (activePenTip && overallDraw < 0.99 && !rc.isTransitionPass) {
      drawMarkerCursorTip(c, activePenTip, metrics.unit);
    }
  },

  postProcess: (rc) => {
    const { ctx: c, W, H } = rc;
    const fiber = getPaperFiberCanvas();
    if (fiber) {
      const pat = c.createPattern(fiber, 'repeat');
      if (pat) {
        c.save();
        c.globalCompositeOperation = 'multiply';
        c.globalAlpha = 0.14;
        c.fillStyle = pat;
        c.fillRect(0, 0, W, H);
        c.restore();
      }
    }
  },

  renderHudCard: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    const card = scene.hud_card;
    if (!card || card.type === 'none') return;
    const startSec = clamp(card.at_pct ?? 0.08, 0, 0.7) * duration;
    if (localTime < startSec) return;
    const t = localTime - startSec;
    const enter = easeOutCubic(clamp(t / 0.35, 0, 1));
    const seed = hashString(`wb_hud_${scene.id}`);

    c.save();
    c.globalAlpha = enter;
    if (card.type === 'stamp') {
      const text = (card.title || 'NOTE').toUpperCase();
      const isSi = containsSinhala(text);
      c.translate(metrics.isLandscape ? W * 0.76 : W * 0.52, metrics.isLandscape ? H * 0.34 : H * 0.31);
      c.rotate(-0.12);
      c.font = `${isSi ? 700 : 400} ${Math.round(56 * metrics.unit)}px ${getDisplayFont('handwritten', text)}`;
      const tw = c.measureText(text).width + 58;
      c.strokeStyle = '#dc2626';
      c.lineWidth = 5;
      drawWobblyRect(c, -tw / 2, -38, tw, 76, seed, enter, 3);
      c.fillStyle = '#dc2626';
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
      c.font = `400 ${Math.round(132 * metrics.unit)}px ${getDisplayFont('handwritten', text)}`;
      c.fillStyle = '#2563eb';
      c.fillText(text, 0, 0);
      if (card.subtitle) {
        const subSi = containsSinhala(card.subtitle);
        c.font = `${subSi ? 700 : 400} ${Math.round(34 * metrics.unit)}px ${getDisplayFont('handwritten', card.subtitle)}`;
        c.fillStyle = '#1e293b';
        c.fillText(card.subtitle, 0, 68 * metrics.unit);
      }
      c.restore();
      return;
    }

    const text = (card.title || '').trim();
    if (!text) {
      c.restore();
      return;
    }
    const titleSi = containsSinhala(text);
    const font = getDisplayFont('handwritten', text);
    c.font = `${titleSi ? 700 : 400} ${Math.round(36 * metrics.unit)}px ${font}`;
    const bw = Math.min(W - 120, Math.max(240, c.measureText(text).width + 54));
    const bh = card.subtitle ? 90 * metrics.unit : 60 * metrics.unit;
    const x = metrics.padX;
    const y = card.type === 'date_card' ? metrics.stageTop - 16 : metrics.stageBottom - bh - 12;
    c.fillStyle = 'rgba(254, 240, 138, 0.72)';
    c.fillRect(x, y, bw, bh);
    c.strokeStyle = '#1e293b';
    c.lineWidth = 3.2;
    drawWobblyRect(c, x, y, bw, bh, seed, enter, 2.4);
    c.fillStyle = '#1e293b';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(text, x + 20, y + 10);
    if (card.subtitle) {
      const subSi = containsSinhala(card.subtitle);
      c.font = `${subSi ? 700 : 400} ${Math.round(26 * metrics.unit)}px ${getDisplayFont('handwritten', card.subtitle)}`;
      c.fillStyle = '#475569';
      c.fillText(card.subtitle, x + 20, y + 48 * metrics.unit);
    }
    c.restore();
  },

  renderCaptions: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    const words = splitCaptionWords(scene.narration);
    if (words.length === 0) return;

    const isSi = containsSinhala(scene.narration);
    const font = getDisplayFont('handwritten', scene.narration);
    const fontWeight = isSi ? 700 : 400;
    let fontSize = Math.round(metrics.captionFontSize * (isSi ? 0.92 : 1.24));
    const activeIdx = getActiveCaptionWordIndex(words, localTime, duration, scene.word_timings);

    c.save();
    c.font = `${fontWeight} ${fontSize}px ${font}`;
    const widest = Math.max(...words.map((w) => c.measureText(w).width), 0);
    if (widest > metrics.captionMaxWidth) {
      fontSize = Math.max(24, Math.floor(fontSize * (metrics.captionMaxWidth / widest)));
      c.font = `${fontWeight} ${fontSize}px ${font}`;
    }

    const spaceW = c.measureText(' ').width * (isSi ? 1.25 : 1.15);
    const lines = buildCaptionLines(c, words, metrics.captionMaxWidth, spaceW, activeIdx, 2);
    const lineH = fontSize * (isSi ? 1.48 : 1.28);
    const padX = 32;
    const padY = 18;
    const maxW = Math.min(metrics.captionMaxWidth, Math.max(...lines.map((l) => l.width), 120));
    const boxW = maxW + padX * 2;
    const boxH = lines.length * lineH + padY * 2;
    const boxX = (W - boxW) / 2;
    const boxY = H - metrics.captionBottomMargin - boxH;

    // Clean whiteboard sticky-note caption backing with sketchy ink border
    c.fillStyle = 'rgba(254, 254, 252, 0.96)';
    c.fillRect(boxX, boxY, boxW, boxH);
    c.strokeStyle = '#1e293b';
    c.lineWidth = 3.6;
    drawWobblyRect(c, boxX, boxY, boxW, boxH, hashString(`wb_cap_${scene.id}`), 1, 2.8);

    c.textAlign = 'left';
    c.textBaseline = 'middle';
    lines.forEach((ln, li) => {
      let cx = (W - ln.width) / 2;
      const cy = boxY + padY + li * lineH + lineH / 2;
      ln.items.forEach((it, ii) => {
        const isActive = it.idx === activeIdx;
        if (isActive) {
          // Highlighter marker swoosh behind active word
          c.fillStyle = 'rgba(250, 204, 21, 0.62)';
          c.save();
          c.translate(cx - 5, cy);
          c.rotate(-0.02);
          c.fillRect(0, -fontSize * 0.45, it.width + 10, fontSize * 0.92);
          c.restore();
        }
        c.fillStyle = isActive ? '#0f172a' : '#334155';
        c.fillText(it.word, cx, cy);
        cx += it.width + (ii < ln.items.length - 1 ? spaceW : 0);
      });
    });
    c.restore();
  },
};
