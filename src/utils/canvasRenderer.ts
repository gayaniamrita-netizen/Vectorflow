import type { Placement, ProjectData, SceneItem, StyleConfig } from '../types/studio';
import { DEFAULT_STYLE } from './defaults';
import {
  clamp,
  computePlacementTransform,
  easeOutCubic,
  easeOutExpo,
  getSceneAtTime,
  normalizeSvgMarkup,
} from './studioLogic';

export interface SvgCacheEntry {
  svgMarkup: string;
  img: HTMLImageElement;
  loaded: boolean;
}

export function syncSvgCache(
  cache: Map<string, SvgCacheEntry>,
  assets: Record<string, string>,
  onLoad: () => void,
): void {
  const currentKeys = new Set(Object.keys(assets));
  for (const cachedKey of cache.keys()) {
    if (!currentKeys.has(cachedKey)) cache.delete(cachedKey);
  }

  for (const [assetId, rawSvg] of Object.entries(assets)) {
    const fullSvg = normalizeSvgMarkup(rawSvg, 400, 400);
    const existing = cache.get(assetId);
    if (existing && existing.svgMarkup === fullSvg) continue;

    const encoded = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(fullSvg)));
    const img = new Image();
    const entry: SvgCacheEntry = { svgMarkup: fullSvg, img, loaded: false };
    img.onload = () => {
      entry.loaded = true;
      onLoad();
    };
    img.src = encoded;
    cache.set(assetId, entry);
  }
}

function drawRoundedRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + radius, y);
  c.arcTo(x + w, y, x + w, y + h, radius);
  c.arcTo(x + w, y + h, x, y + h, radius);
  c.arcTo(x, y + h, x, y, radius);
  c.arcTo(x, y, x + w, y, radius);
  c.closePath();
}

function wrapTextLines(c: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [];
  const words = String(text).trim().split(/\s+/);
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

function drawHeadingBlock(
  c: CanvasRenderingContext2D,
  W: number,
  style: StyleConfig,
  heading: string,
  subtext: string,
  yTop: number,
  alpha = 1,
): number {
  const pal = style.palette;
  c.save();
  c.globalAlpha = alpha;
  c.textAlign = 'center';
  c.textBaseline = 'top';

  c.font = `800 62px ${style.fonts.heading}`;
  c.fillStyle = pal.text_primary;
  const lines = wrapTextLines(c, heading, W - 140);
  let y = yTop;
  for (const line of lines) {
    c.fillText(line, W / 2, y);
    y += 74;
  }

  if (subtext) {
    y += 10;
    c.font = `500 34px ${style.fonts.body}`;
    c.fillStyle = pal.text_muted;
    const subLines = wrapTextLines(c, subtext, W - 160);
    for (const sline of subLines) {
      c.fillText(sline, W / 2, y);
      y += 44;
    }
  }
  c.restore();
  return y;
}

function drawPlacementAsset(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  cache: Map<string, SvgCacheEntry>,
  p: Placement,
  localTime: number,
  overrideCenter: { x: number; y: number } | null = null,
) {
  const baseX = overrideCenter ? overrideCenter.x : p.x * W;
  const baseY = overrideCenter ? overrideCenter.y : p.y * H;
  const tf = computePlacementTransform(p, localTime);
  const size = 240 * (p.scale || 1) * tf.animScale;

  const cacheEntry = p.asset_id ? cache.get(p.asset_id) : undefined;
  c.save();
  c.globalAlpha = tf.alpha;
  c.translate(baseX + tf.offsetX, baseY + tf.offsetY);

  if (cacheEntry && cacheEntry.loaded) {
    c.drawImage(cacheEntry.img, -size / 2, -size / 2, size, size);
  } else if (p.asset_id) {
    drawRoundedRectPath(c, -size / 2, -size / 2, size, size, 24);
    c.fillStyle = style.palette.surface;
    c.fill();
    c.strokeStyle = style.palette.primary;
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = style.palette.text_muted;
    c.font = `600 24px ${style.fonts.mono}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(p.asset_id, 0, 0);
  }

  c.restore();
  return {
    cx: baseX + tf.offsetX,
    cy: baseY + tf.offsetY,
    size,
    alpha: tf.alpha,
  };
}

function drawCalloutPill(
  c: CanvasRenderingContext2D,
  W: number,
  style: StyleConfig,
  label: string,
  x: number,
  y: number,
  alpha = 1,
  dotColor: string | null = null,
): void {
  if (!label) return;
  const pal = style.palette;
  c.save();
  c.globalAlpha = alpha;
  c.font = `700 28px ${style.fonts.body}`;
  const textWidth = c.measureText(label).width;
  const pillW = textWidth + 56;
  const pillH = 54;
  const px = clamp(x - pillW / 2, 24, W - pillW - 24);
  const py = y - pillH / 2;

  drawRoundedRectPath(c, px, py, pillW, pillH, 27);
  c.fillStyle = pal.surface;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = dotColor || pal.primary;
  c.stroke();

  c.beginPath();
  c.arc(px + 22, py + pillH / 2, 7, 0, Math.PI * 2);
  c.fillStyle = dotColor || pal.secondary;
  c.fill();

  c.fillStyle = pal.text_primary;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText(label, px + 38, py + pillH / 2 + 1);
  c.restore();
}

function drawAnimatedConnector(
  c: CanvasRenderingContext2D,
  style: StyleConfig,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  localTime: number,
  color: string,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 40) return;

  const ux = dx / dist;
  const uy = dy / dist;
  const startX = x1 + ux * 95;
  const startY = y1 + uy * 95;
  const endX = x2 - ux * 95;
  const endY = y2 - uy * 95;

  const progress = easeOutCubic(localTime / 0.7);
  const curEndX = startX + (endX - startX) * progress;
  const curEndY = startY + (endY - startY) * progress;

  c.save();
  c.strokeStyle = color;
  c.lineWidth = style.stroke_width || 4;
  c.setLineDash([14, 10]);
  c.lineDashOffset = -localTime * 55;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(startX, startY);
  c.lineTo(curEndX, curEndY);
  c.stroke();

  if (progress > 0.35) {
    const angle = Math.atan2(dy, dx);
    const headLen = 18;
    c.setLineDash([]);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(curEndX, curEndY);
    c.lineTo(
      curEndX - headLen * Math.cos(angle - Math.PI / 6),
      curEndY - headLen * Math.sin(angle - Math.PI / 6),
    );
    c.lineTo(
      curEndX - headLen * Math.cos(angle + Math.PI / 6),
      curEndY - headLen * Math.sin(angle + Math.PI / 6),
    );
    c.closePath();
    c.fill();
  }
  c.restore();
}

function renderBackgroundDecor(c: CanvasRenderingContext2D, W: number, H: number, style: StyleConfig): void {
  const pal = style.palette;
  c.fillStyle = pal.background;
  c.fillRect(0, 0, W, H);

  c.save();
  const grad1 = c.createRadialGradient(W * 0.2, H * 0.22, 10, W * 0.2, H * 0.22, 460);
  grad1.addColorStop(0, `${pal.primary}22`);
  grad1.addColorStop(1, 'transparent');
  c.fillStyle = grad1;
  c.fillRect(0, 0, W, H);

  const grad2 = c.createRadialGradient(W * 0.85, H * 0.72, 10, W * 0.85, H * 0.72, 440);
  grad2.addColorStop(0, `${pal.secondary}1c`);
  grad2.addColorStop(1, 'transparent');
  c.fillStyle = grad2;
  c.fillRect(0, 0, W, H);

  c.fillStyle = `${pal.text_muted}18`;
  const step = 90;
  for (let gx = 45; gx < W; gx += step) {
    for (let gy = 45; gy < H; gy += step) {
      c.beginPath();
      c.arc(gx, gy, 2.2, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();
}

function renderTitleHook(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  cache: Map<string, SvgCacheEntry>,
  scene: SceneItem,
  localTime: number,
): void {
  const pal = style.palette;
  const enter = easeOutCubic(localTime / 0.45);

  c.save();
  c.globalAlpha = enter;
  drawRoundedRectPath(c, W / 2 - 140, 120, 280, 48, 24);
  c.fillStyle = `${pal.primary}28`;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = pal.primary;
  c.stroke();
  c.fillStyle = pal.primary;
  c.font = `700 22px ${style.fonts.body}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('QUICK EXPLAINER', W / 2, 145);
  c.restore();

  drawHeadingBlock(c, W, style, scene.heading, scene.subtext, 210, enter);

  if (scene.placements.length > 0) {
    const hero = scene.placements[0];
    const hx = hero.x * W;
    const hy = hero.y * H;
    c.save();
    const ringR = 230 + Math.sin(localTime * 3) * 14;
    c.beginPath();
    c.arc(hx, hy, ringR, 0, Math.PI * 2);
    c.strokeStyle = `${pal.primary}44`;
    c.lineWidth = 4;
    c.setLineDash([18, 14]);
    c.lineDashOffset = -localTime * 30;
    c.stroke();
    c.restore();
  }

  for (const p of scene.placements) {
    const res = drawPlacementAsset(c, W, H, style, cache, p, localTime);
    if (p.label) {
      drawCalloutPill(c, W, style, p.label, res.cx, res.cy + res.size / 2 + 44, res.alpha, pal.secondary);
    }
  }
}

function renderDiagramCallout(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  cache: Map<string, SvgCacheEntry>,
  scene: SceneItem,
  localTime: number,
): void {
  const pal = style.palette;
  const enter = easeOutCubic(localTime / 0.45);
  drawHeadingBlock(c, W, style, scene.heading, scene.subtext, 140, enter);

  const placements = scene.placements;
  if (placements.length > 1) {
    const primary = placements[0];
    const px = primary.x * W;
    const py = primary.y * H;
    for (let i = 1; i < placements.length; i++) {
      const target = placements[i];
      drawAnimatedConnector(
        c,
        style,
        px,
        py,
        target.x * W,
        target.y * H,
        localTime,
        i % 2 === 1 ? pal.secondary : pal.accent,
      );
    }
  }

  placements.forEach((p, idx) => {
    const res = drawPlacementAsset(c, W, H, style, cache, p, localTime);
    if (p.label) {
      const dotColor = idx === 0 ? pal.primary : idx % 2 === 1 ? pal.secondary : pal.accent;
      drawCalloutPill(c, W, style, p.label, res.cx, res.cy + res.size / 2 + 38, res.alpha, dotColor);
    }
  });
}

function renderSplitComparison(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  cache: Map<string, SvgCacheEntry>,
  scene: SceneItem,
  localTime: number,
): void {
  const pal = style.palette;
  const enter = easeOutCubic(localTime / 0.5);
  drawHeadingBlock(c, W, style, scene.heading, scene.subtext, 130, enter);

  const cardW = 450;
  const cardH = 880;
  const cardY = 420;
  const leftX = 64 - (1 - enter) * 140;
  const rightX = W - 64 - cardW + (1 - enter) * 140;

  // Left card
  c.save();
  c.globalAlpha = enter;
  drawRoundedRectPath(c, leftX, cardY, cardW, cardH, style.border_radius || 28);
  c.fillStyle = pal.surface;
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = pal.danger;
  c.stroke();

  drawRoundedRectPath(c, leftX + 30, cardY + 32, cardW - 60, 62, 16);
  c.fillStyle = `${pal.danger}26`;
  c.fill();
  c.fillStyle = pal.danger;
  c.font = `800 32px ${style.fonts.heading}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(scene.left_title || 'Before', leftX + cardW / 2, cardY + 64);

  c.fillStyle = pal.text_muted;
  c.font = `500 30px ${style.fonts.body}`;
  c.textBaseline = 'top';
  const lLines = wrapTextLines(c, scene.left_text || '', cardW - 64);
  lLines.forEach((ln, i) => c.fillText(ln, leftX + cardW / 2, cardY + 650 + i * 40));
  c.restore();

  // Right card
  c.save();
  c.globalAlpha = enter;
  drawRoundedRectPath(c, rightX, cardY, cardW, cardH, style.border_radius || 28);
  c.fillStyle = pal.surface;
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = pal.accent;
  c.stroke();

  drawRoundedRectPath(c, rightX + 30, cardY + 32, cardW - 60, 62, 16);
  c.fillStyle = `${pal.accent}26`;
  c.fill();
  c.fillStyle = pal.accent;
  c.font = `800 32px ${style.fonts.heading}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(scene.right_title || 'After', rightX + cardW / 2, cardY + 64);

  c.fillStyle = pal.text_primary;
  c.font = `500 30px ${style.fonts.body}`;
  c.textBaseline = 'top';
  const rLines = wrapTextLines(c, scene.right_text || '', cardW - 64);
  rLines.forEach((ln, i) => c.fillText(ln, rightX + cardW / 2, cardY + 650 + i * 40));
  c.restore();

  // VS badge
  c.save();
  c.globalAlpha = enter;
  c.beginPath();
  c.arc(W / 2, cardY + cardH / 2, 46, 0, Math.PI * 2);
  c.fillStyle = pal.secondary;
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = pal.background;
  c.stroke();
  c.fillStyle = pal.background;
  c.font = `900 32px ${style.fonts.heading}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('VS', W / 2, cardY + cardH / 2 + 2);
  c.restore();

  scene.placements.forEach((p, idx) => {
    const override =
      idx === 0
        ? { x: leftX + cardW / 2, y: cardY + 370 }
        : idx === 1
          ? { x: rightX + cardW / 2, y: cardY + 370 }
          : null;
    const res = drawPlacementAsset(c, W, H, style, cache, p, localTime, override);
    if (p.label) {
      drawCalloutPill(
        c,
        W,
        style,
        p.label,
        res.cx,
        res.cy + res.size / 2 + 30,
        res.alpha,
        idx === 0 ? pal.danger : pal.accent,
      );
    }
  });
}

function renderStepTimeline(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  cache: Map<string, SvgCacheEntry>,
  scene: SceneItem,
  localTime: number,
  duration: number,
): void {
  const pal = style.palette;
  const enter = easeOutCubic(localTime / 0.45);
  drawHeadingBlock(c, W, style, scene.heading, scene.subtext, 130, enter);

  const steps =
    scene.steps && scene.steps.length > 0
      ? scene.steps
      : [
          { title: 'Step 1', detail: 'Define the concept' },
          { title: 'Step 2', detail: 'Build vector scenes' },
          { title: 'Step 3', detail: 'Export locally' },
        ];

  const startY = 410;
  const stepGap = Math.min(280, 960 / Math.max(1, steps.length));
  const lineX = 160;
  const totalLineH = (steps.length - 1) * stepGap;
  const lineProgress = clamp(localTime / Math.max(0.8, duration * 0.72), 0, 1);

  if (steps.length > 1) {
    c.save();
    c.strokeStyle = pal.surface;
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(lineX, startY + 40);
    c.lineTo(lineX, startY + 40 + totalLineH);
    c.stroke();

    c.strokeStyle = pal.secondary;
    c.lineWidth = 8;
    c.setLineDash([18, 12]);
    c.lineDashOffset = -localTime * 45;
    c.beginPath();
    c.moveTo(lineX, startY + 40);
    c.lineTo(lineX, startY + 40 + totalLineH * lineProgress);
    c.stroke();
    c.restore();
  }

  steps.forEach((st, idx) => {
    const threshold = steps.length > 1 ? (idx / (steps.length - 1)) * 0.75 : 0;
    const stepLocal = clamp((localTime - threshold * duration * 0.65) / 0.45, 0, 1);
    const stepEase = easeOutCubic(stepLocal);
    const cy = startY + idx * stepGap;

    c.save();
    c.globalAlpha = 0.15 + 0.85 * stepEase;

    const cardX = 240 + (1 - stepEase) * 90;
    const cardW = W - cardX - 70;
    const cardH = Math.min(210, stepGap - 34);
    drawRoundedRectPath(c, cardX, cy - 22, cardW, cardH, style.border_radius || 24);
    c.fillStyle = pal.surface;
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = stepEase > 0.5 ? pal.primary : pal.surface;
    c.stroke();

    c.beginPath();
    c.arc(lineX, cy + 40, 38, 0, Math.PI * 2);
    c.fillStyle = stepEase > 0.4 ? pal.primary : pal.surface;
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = pal.background;
    c.stroke();

    c.fillStyle = pal.text_primary;
    c.font = `800 34px ${style.fonts.heading}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(idx + 1), lineX, cy + 42);

    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillStyle = pal.text_primary;
    c.font = `700 36px ${style.fonts.heading}`;
    c.fillText(st.title || `Step ${idx + 1}`, cardX + 34, cy + 8);

    if (st.detail) {
      c.fillStyle = pal.text_muted;
      c.font = `500 28px ${style.fonts.body}`;
      const dLines = wrapTextLines(c, st.detail, cardW - 68);
      dLines.slice(0, 2).forEach((dl, di) => {
        c.fillText(dl, cardX + 34, cy + 62 + di * 36);
      });
    }
    c.restore();
  });

  for (const p of scene.placements) {
    drawPlacementAsset(c, W, H, style, cache, p, localTime);
  }
}

function renderMetricCounter(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  cache: Map<string, SvgCacheEntry>,
  scene: SceneItem,
  localTime: number,
  duration: number,
): void {
  const pal = style.palette;
  const enter = easeOutCubic(localTime / 0.45);
  drawHeadingBlock(c, W, style, scene.heading, scene.subtext, 140, enter);

  for (const p of scene.placements) {
    const res = drawPlacementAsset(c, W, H, style, cache, p, localTime);
    if (p.label) {
      drawCalloutPill(c, W, style, p.label, res.cx, res.cy + res.size / 2 + 34, res.alpha, pal.accent);
    }
  }

  const cardW = W - 140;
  const cardH = 440;
  const cardX = 70;
  const cardY = 980;
  const countProgress = easeOutExpo(clamp(localTime / Math.max(0.8, duration * 0.65), 0, 1));
  const targetVal = Number(scene.metric_value) || 0;
  const displayVal = Number.isInteger(targetVal)
    ? Math.round(targetVal * countProgress)
    : (targetVal * countProgress).toFixed(1);

  c.save();
  c.globalAlpha = enter;
  drawRoundedRectPath(c, cardX, cardY, cardW, cardH, style.border_radius || 28);
  c.fillStyle = pal.surface;
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = pal.primary;
  c.stroke();

  c.fillStyle = pal.secondary;
  c.font = `900 156px ${style.fonts.heading}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const numText = `${scene.metric_prefix || ''}${displayVal}${scene.metric_suffix || ''}`;
  c.fillText(numText, W / 2, cardY + 145);

  c.fillStyle = pal.text_primary;
  c.font = `700 38px ${style.fonts.body}`;
  c.fillText(scene.metric_label || 'Metric Impact', W / 2, cardY + 265);

  const barW = cardW - 120;
  const barH = 34;
  const barX = cardX + 60;
  const barY = cardY + 340;
  drawRoundedRectPath(c, barX, barY, barW, barH, 17);
  c.fillStyle = pal.background;
  c.fill();

  const fillRatio = scene.metric_suffix === '%' ? clamp(targetVal / 100, 0.05, 1) : 0.92;
  const fillW = Math.max(barH, barW * fillRatio * countProgress);
  drawRoundedRectPath(c, barX, barY, fillW, barH, 17);
  const barGrad = c.createLinearGradient(barX, 0, barX + barW, 0);
  barGrad.addColorStop(0, pal.primary);
  barGrad.addColorStop(1, pal.accent);
  c.fillStyle = barGrad;
  c.fill();

  c.restore();
}

function renderCaptions(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  narration: string,
  localTime: number,
  duration: number,
): void {
  if (!narration || !narration.trim()) return;
  const pal = style.palette;
  const cap = style.caption_pill || DEFAULT_STYLE.caption_pill;
  const fontSize = cap.font_size || 44;

  const words = narration.trim().split(/\s+/);
  if (words.length === 0) return;

  const weights = words.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9]/g, '').length + 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const activeDuration = Math.max(0.4, duration * 0.94);
  const targetWeight = clamp(localTime / activeDuration, 0, 0.9999) * totalWeight;

  let accum = 0;
  let activeWordIdx = words.length - 1;
  for (let i = 0; i < words.length; i++) {
    accum += weights[i];
    if (targetWeight < accum) {
      activeWordIdx = i;
      break;
    }
  }

  c.save();
  c.font = `800 ${fontSize}px ${style.fonts.body}`;
  const maxPillTextWidth = W - 160;
  const spaceWidth = c.measureText(' ').width * 1.15;

  interface WordItem {
    word: string;
    idx: number;
    width: number;
  }

  const lines: Array<{ items: WordItem[]; width: number }> = [];
  let currentLine: WordItem[] = [];
  let currentLineW = 0;

  words.forEach((word, idx) => {
    const wWidth = c.measureText(word).width;
    const addedW = currentLine.length === 0 ? wWidth : spaceWidth + wWidth;
    if (currentLine.length > 0 && currentLineW + addedW > maxPillTextWidth) {
      lines.push({ items: currentLine, width: currentLineW });
      currentLine = [{ word, idx, width: wWidth }];
      currentLineW = wWidth;
    } else {
      currentLine.push({ word, idx, width: wWidth });
      currentLineW += addedW;
    }
  });
  if (currentLine.length > 0) {
    lines.push({ items: currentLine, width: currentLineW });
  }

  let visibleLines = lines;
  if (lines.length > 2) {
    let activeLineIdx = lines.findIndex((ln) => ln.items.some((it) => it.idx === activeWordIdx));
    if (activeLineIdx < 0) activeLineIdx = 0;
    const startLine = Math.min(Math.max(0, activeLineIdx), lines.length - 2);
    visibleLines = lines.slice(startLine, startLine + 2);
  }

  const lineHeight = fontSize * 1.32;
  const padX = cap.padding_x || 34;
  const padY = cap.padding_y || 20;
  const maxLineW = Math.max(...visibleLines.map((l) => l.width), 120);
  const pillW = maxLineW + padX * 2;
  const pillH = visibleLines.length * lineHeight + padY * 2;
  const pillX = (W - pillW) / 2;
  const pillY = H - 140 - pillH;

  drawRoundedRectPath(c, pillX, pillY, pillW, pillH, cap.border_radius || 26);
  c.fillStyle = cap.background || 'rgba(15, 23, 42, 0.92)';
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = cap.border_color || 'rgba(148, 163, 184, 0.25)';
  c.stroke();

  c.textAlign = 'left';
  c.textBaseline = 'middle';
  visibleLines.forEach((ln, li) => {
    let cursorX = (W - ln.width) / 2;
    const centerY = pillY + padY + li * lineHeight + lineHeight / 2;

    ln.items.forEach((item, ii) => {
      const isActive = item.idx === activeWordIdx;
      if (isActive) {
        drawRoundedRectPath(
          c,
          cursorX - 8,
          centerY - fontSize * 0.62,
          item.width + 16,
          fontSize * 1.24,
          12,
        );
        c.fillStyle = `${pal.secondary}2a`;
        c.fill();
      }

      c.fillStyle = isActive ? pal.secondary : pal.text_primary;
      c.fillText(item.word, cursorX, centerY);
      cursorX += item.width + (ii < ln.items.length - 1 ? spaceWidth : 0);
    });
  });

  c.restore();
}

export function renderFrameAtTime(
  canvas: HTMLCanvasElement,
  style: StyleConfig,
  project: ProjectData,
  svgCache: Map<string, SvgCacheEntry>,
  t: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = Number(style.width) || 1080;
  const H = Number(style.height) || 1920;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  if (project.scenes.length === 0) {
    renderBackgroundDecor(ctx, W, H, style);
    ctx.save();
    ctx.fillStyle = style.palette.text_muted;
    ctx.font = `600 40px ${style.fonts.heading}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No scenes yet. Add a scene to begin.', W / 2, H / 2);
    ctx.restore();
    return;
  }

  const info = getSceneAtTime(project.scenes, t);
  if (!info) return;
  const { scene, localTime, duration } = info;

  renderBackgroundDecor(ctx, W, H, style);

  switch (scene.template) {
    case 'diagram_callout':
      renderDiagramCallout(ctx, W, H, style, svgCache, scene, localTime);
      break;
    case 'split_comparison':
      renderSplitComparison(ctx, W, H, style, svgCache, scene, localTime);
      break;
    case 'step_timeline':
      renderStepTimeline(ctx, W, H, style, svgCache, scene, localTime, duration);
      break;
    case 'metric_counter':
      renderMetricCounter(ctx, W, H, style, svgCache, scene, localTime, duration);
      break;
    case 'title_hook':
    default:
      renderTitleHook(ctx, W, H, style, svgCache, scene, localTime);
      break;
  }

  renderCaptions(ctx, W, H, style, scene.narration, localTime, duration);
}
