import type {
  Placement,
  ProjectData,
  ResolvedBackgroundTheme,
  SceneItem,
  StyleConfig,
  StyleId,
} from '../types/studio';
import { DEFAULT_STYLE } from './defaults';
import {
  clamp,
  computeCameraTransform,
  computePlacementTransform,
  containsSinhala,
  easeInOutQuad,
  easeOutCubic,
  easeOutExpo,
  getEffectiveFontFamily,
  getSceneAtTime,
  normalizeSvgMarkup,
  resolveBackgroundTheme,
  splitCaptionWords,
} from './studioLogic';
import {
  createStyleRenderersRegistry,
  normalizeStyleId,
  STYLE_OPTIONS,
  type RenderStylePlugin,
  type SceneRenderContext,
} from './styleRenderers';
import { getAspectSafeMetrics, mapPlacementToStage } from './styleRenderers/drawingPrimitives';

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

function hexToRgba(hex: string, alpha: number): string {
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
  const headingIsSinhala = containsSinhala(heading);
  const subIsSinhala = containsSinhala(subtext);

  c.save();
  c.globalAlpha = alpha;
  c.textAlign = 'center';
  c.textBaseline = 'top';

  const headingSize = headingIsSinhala ? 56 : 62;
  c.font = `800 ${headingSize}px ${getEffectiveFontFamily(style.fonts.heading, heading)}`;
  c.fillStyle = pal.text_primary;
  const lines = wrapTextLines(c, heading, W - 140);
  const headingLineH = headingIsSinhala ? 80 : 74;
  let y = yTop;
  for (const line of lines) {
    c.fillText(line, W / 2, y);
    y += headingLineH;
  }

  if (subtext) {
    y += 10;
    const subSize = subIsSinhala ? 31 : 34;
    c.font = `500 ${subSize}px ${getEffectiveFontFamily(style.fonts.body, subtext)}`;
    c.fillStyle = pal.text_muted;
    const subLines = wrapTextLines(c, subtext, W - 160);
    const subLineH = subIsSinhala ? 48 : 44;
    for (const sline of subLines) {
      c.fillText(sline, W / 2, y);
      y += subLineH;
    }
  }
  c.restore();
  return y;
}

interface PlacementRenderResult {
  cx: number;
  cy: number;
  size: number;
  alpha: number;
  dirX: number;
  isMoving: boolean;
}

function drawDrillParticles(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  dirX: number,
  localTime: number,
  style: StyleConfig,
): void {
  const pal = style.palette;
  const tipX = cx + dirX * size * 0.44;
  const tipY = cy + size * 0.04;

  c.save();
  // Subtle rotating/pulsing cutting face ring
  const pulseR = 16 + Math.sin(localTime * 28) * 5;
  c.beginPath();
  c.arc(tipX, tipY, pulseR, 0, Math.PI * 2);
  c.fillStyle = hexToRgba(pal.secondary, 0.24);
  c.fill();

  const particleCount = 9;
  for (let i = 0; i < particleCount; i++) {
    const cycle = (localTime * 2.8 + i * 0.19) % 1;
    const spread = ((i % 5) - 2) * 0.42;
    const speed = 58 + (i % 3) * 34;
    const px = tipX + dirX * cycle * speed * 0.85 - dirX * cycle * 22;
    const py = tipY + Math.sin(spread + i * 1.1) * cycle * speed + cycle * cycle * 42;
    const radius = Math.max(2, (1 - cycle) * (i % 2 === 0 ? 7 : 5));
    c.globalAlpha = (1 - cycle) * 0.9;
    c.fillStyle = i % 3 === 0 ? pal.secondary : i % 3 === 1 ? pal.text_muted : pal.danger;
    if (i % 2 === 0) {
      c.beginPath();
      c.arc(px, py, radius, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }
  }
  c.restore();
}

function drawPulsePingRings(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  localTime: number,
  style: StyleConfig,
): void {
  const pal = style.palette;
  c.save();
  for (let i = 0; i < 3; i++) {
    const p = (localTime * 0.7 + i / 3) % 1;
    const r = size * 0.36 + p * size * 0.82;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.strokeStyle = i % 2 === 0 ? pal.accent : pal.primary;
    c.globalAlpha = (1 - p) * 0.55;
    c.lineWidth = 4 - p * 2;
    c.stroke();
  }
  c.restore();
}

function drawLaserSweepBeam(
  c: CanvasRenderingContext2D,
  senderX: number,
  senderY: number,
  senderSize: number,
  targetX: number,
  targetY: number,
  localTime: number,
  style: StyleConfig,
): void {
  const pal = style.palette;
  const dx = targetX - senderX;
  const dy = targetY - senderY;
  const dist = Math.hypot(dx, dy);
  if (dist < 24) return;

  const ux = dx / dist;
  const uy = dy / dist;
  const sx = senderX + ux * (senderSize * 0.24);
  const sy = senderY + uy * (senderSize * 0.14);

  // Subtle vertical sweep oscillation when targeting a prism/surface
  const sweepOffset = Math.sin(localTime * 3.1) * 14;
  const tx = targetX;
  const ty = targetY + sweepOffset;

  c.save();
  // Outer glow beam
  c.strokeStyle = hexToRgba(pal.danger, 0.28);
  c.lineWidth = 14;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(sx, sy);
  c.lineTo(tx, ty);
  c.stroke();

  // Crisp core beam
  c.strokeStyle = pal.danger;
  c.lineWidth = 4;
  c.setLineDash([22, 10]);
  c.lineDashOffset = -localTime * 110;
  c.beginPath();
  c.moveTo(sx, sy);
  c.lineTo(tx, ty);
  c.stroke();

  // Highlight center spark
  c.setLineDash([]);
  c.fillStyle = pal.secondary;
  const dotPulse = 8 + Math.sin(localTime * 10) * 3;
  c.beginPath();
  c.arc(tx, ty, dotPulse, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = pal.text_primary;
  c.beginPath();
  c.arc(tx, ty, 3.5, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function drawPlacementAsset(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  cache: Map<string, SvgCacheEntry>,
  p: Placement,
  localTime: number,
  duration: number,
  overrideCenter: { x: number; y: number } | null = null,
): PlacementRenderResult {
  const tf = computePlacementTransform(p, localTime, duration);
  const metrics = getAspectSafeMetrics(W, H);
  const mapped = overrideCenter ? overrideCenter : mapPlacementToStage(tf.baseXNorm, tf.baseYNorm, metrics);
  const cx = mapped.x + tf.offsetX;
  const cy = mapped.y + tf.offsetY;
  const size = metrics.assetBaseSize * (p.scale || 1) * tf.animScale;

  // Background character VFX drawn behind the asset
  if (p.animation === 'pulse_ping') {
    drawPulsePingRings(c, cx, cy, size, localTime, style);
  }

  const cacheEntry = p.asset_id ? cache.get(p.asset_id) : undefined;
  c.save();
  c.globalAlpha = tf.alpha;
  c.translate(cx, cy);
  if (tf.rotationRad !== 0) c.rotate(tf.rotationRad);
  if (tf.animScaleX !== 1 || tf.animScaleY !== 1) c.scale(tf.animScaleX, tf.animScaleY);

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
    c.font = `600 24px ${getEffectiveFontFamily(style.fonts.mono, p.asset_id)}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(p.asset_id, 0, 0);
  }

  c.restore();

  // Foreground character VFX drawn in front of the asset
  if (p.animation === 'drill_bore') {
    drawDrillParticles(c, cx, cy, size, tf.dirX, localTime, style);
  }

  return {
    cx,
    cy,
    size,
    alpha: tf.alpha,
    dirX: tf.dirX,
    isMoving: tf.isMoving,
  };
}

function renderSceneLaserBeams(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  placements: Placement[],
  results: PlacementRenderResult[],
  localTime: number,
): void {
  placements.forEach((p, idx) => {
    if (p.animation !== 'laser_sweep') return;
    const sender = results[idx];
    if (!sender) return;

    let targetIdx = -1;
    if (p.target_asset_id) {
      targetIdx = placements.findIndex((other, oi) => oi !== idx && other.asset_id === p.target_asset_id);
    }
    if (targetIdx < 0) {
      targetIdx = placements.findIndex(
        (other, oi) => oi !== idx && /(prism|target|wall|tunnel|mirror|sensor|ප්‍රිස්ම)/i.test(`${other.asset_id} ${other.label}`),
      );
    }
    if (targetIdx < 0 && placements.length > 1) {
      targetIdx = idx === 0 ? 1 : 0;
    }

    if (targetIdx >= 0 && results[targetIdx]) {
      drawLaserSweepBeam(
        c,
        sender.cx,
        sender.cy,
        sender.size,
        results[targetIdx].cx,
        results[targetIdx].cy,
        localTime,
        style,
      );
    } else {
      // Solo optical device: gentle forward sweeping fan beam inside canvas bounds
      const aimAngle = Math.sin(localTime * 1.8) * 0.28;
      const reach = W * 0.42;
      const tx = clamp(sender.cx + Math.cos(aimAngle) * reach, 60, W - 60);
      const ty = clamp(sender.cy + Math.sin(aimAngle) * reach * 0.7, H * 0.24, H * 0.76);
      drawLaserSweepBeam(c, sender.cx, sender.cy, sender.size, tx, ty, localTime, style);
    }
  });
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
  const isSinhala = containsSinhala(label);
  c.save();
  c.globalAlpha = alpha;
  c.font = `700 ${isSinhala ? 26 : 28}px ${getEffectiveFontFamily(style.fonts.body, label)}`;
  const textWidth = c.measureText(label).width;
  const pillW = Math.min(W - 48, textWidth + 58);
  const pillH = isSinhala ? 58 : 54;
  const px = clamp(x - pillW / 2, 24, W - pillW - 24);
  const py = y - pillH / 2;

  drawRoundedRectPath(c, px, py, pillW, pillH, pillH / 2);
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
  c.fillText(label, px + 38, py + pillH / 2 + 1, pillW - 52);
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

function drawFlatCloud(c: CanvasRenderingContext2D, x: number, y: number, w: number, color: string): void {
  const h = w * 0.28;
  c.save();
  c.fillStyle = color;
  drawRoundedRectPath(c, x, y, w, h, h / 2);
  c.fill();
  c.beginPath();
  c.arc(x + w * 0.32, y + h * 0.1, h * 0.62, 0, Math.PI * 2);
  c.arc(x + w * 0.56, y - h * 0.08, h * 0.78, 0, Math.PI * 2);
  c.arc(x + w * 0.75, y + h * 0.16, h * 0.48, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function renderMountainSkyBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  localTime: number,
): void {
  const pal = style.palette;
  const skyGrad = c.createLinearGradient(0, 0, 0, H * 0.72);
  skyGrad.addColorStop(0, pal.background);
  skyGrad.addColorStop(0.58, hexToRgba(pal.primary, 0.24));
  skyGrad.addColorStop(1, hexToRgba(pal.secondary, 0.14));
  c.fillStyle = skyGrad;
  c.fillRect(0, 0, W, H);

  // Subtle sun disc & ambient halo
  const sunX = W * 0.78;
  const sunY = H * 0.26;
  const sunGlow = c.createRadialGradient(sunX, sunY, 20, sunX, sunY, 260);
  sunGlow.addColorStop(0, hexToRgba(pal.secondary, 0.32));
  sunGlow.addColorStop(1, 'transparent');
  c.fillStyle = sunGlow;
  c.fillRect(0, 0, W, H);

  c.beginPath();
  c.arc(sunX, sunY, 62, 0, Math.PI * 2);
  c.fillStyle = hexToRgba(pal.secondary, 0.85);
  c.fill();

  // Gently drifting flat clouds
  const drift1 = ((localTime * 10) % (W + 320)) - 180;
  const drift2 = ((localTime * 6 + 460) % (W + 320)) - 180;
  drawFlatCloud(c, drift1, H * 0.18, 220, hexToRgba(pal.text_primary, 0.08));
  drawFlatCloud(c, drift2, H * 0.29, 175, hexToRgba(pal.text_primary, 0.06));

  // Distant mountain range silhouette
  c.fillStyle = hexToRgba(pal.primary, 0.2);
  c.beginPath();
  c.moveTo(0, H * 0.68);
  c.lineTo(W * 0.18, H * 0.44);
  c.lineTo(W * 0.38, H * 0.56);
  c.lineTo(W * 0.62, H * 0.39);
  c.lineTo(W * 0.84, H * 0.52);
  c.lineTo(W, H * 0.43);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.closePath();
  c.fill();

  // Mid mountain range
  c.fillStyle = pal.surface;
  c.beginPath();
  c.moveTo(0, H * 0.72);
  c.lineTo(W * 0.25, H * 0.5);
  c.lineTo(W * 0.48, H * 0.63);
  c.lineTo(W * 0.78, H * 0.47);
  c.lineTo(W, H * 0.61);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.closePath();
  c.fill();

  // Subtle sunlit ridge highlights
  c.strokeStyle = hexToRgba(pal.primary, 0.42);
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(0, H * 0.72);
  c.lineTo(W * 0.25, H * 0.5);
  c.lineTo(W * 0.48, H * 0.63);
  c.lineTo(W * 0.78, H * 0.47);
  c.lineTo(W, H * 0.61);
  c.stroke();

  // Foreground rolling ridge
  c.fillStyle = hexToRgba(pal.background, 0.88);
  c.beginPath();
  c.moveTo(0, H * 0.73);
  c.quadraticCurveTo(W * 0.35, H * 0.66, W * 0.68, H * 0.74);
  c.quadraticCurveTo(W * 0.88, H * 0.79, W, H * 0.71);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.closePath();
  c.fill();

  c.strokeStyle = hexToRgba(pal.accent, 0.28);
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(0, H * 0.73);
  c.quadraticCurveTo(W * 0.35, H * 0.66, W * 0.68, H * 0.74);
  c.quadraticCurveTo(W * 0.88, H * 0.79, W, H * 0.71);
  c.stroke();
}

function renderTunnelRockBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
): void {
  const pal = style.palette;
  c.fillStyle = pal.background;
  c.fillRect(0, 0, W, H);

  // Geological rock strata bands
  const strata = [
    { y: 0.0, h: 0.24, color: hexToRgba(pal.surface, 0.72), wav: 18 },
    { y: 0.22, h: 0.24, color: hexToRgba(pal.text_muted, 0.14), wav: -22 },
    { y: 0.44, h: 0.26, color: hexToRgba(pal.surface, 0.92), wav: 14 },
    { y: 0.66, h: 0.34, color: hexToRgba(pal.primary, 0.12), wav: -16 },
  ];

  strata.forEach((band, i) => {
    const topY = H * band.y;
    c.fillStyle = band.color;
    c.beginPath();
    c.moveTo(0, topY);
    c.bezierCurveTo(
      W * 0.32,
      topY + band.wav * (i % 2 === 0 ? 1 : -1),
      W * 0.68,
      topY - band.wav,
      W,
      topY + band.wav * 0.5,
    );
    c.lineTo(W, H * (band.y + band.h) + 20);
    c.lineTo(0, H * (band.y + band.h) + 20);
    c.closePath();
    c.fill();
  });

  // Flat angular rock facets on side walls
  const facets = [
    [
      [0, 320],
      [150, 390],
      [90, 560],
      [0, 520],
    ],
    [
      [W, 380],
      [W - 140, 440],
      [W - 180, 620],
      [W, 690],
    ],
    [
      [0, 980],
      [130, 1050],
      [75, 1210],
      [0, 1240],
    ],
    [
      [W, 920],
      [W - 120, 980],
      [W - 90, 1180],
      [W, 1210],
    ],
  ];
  c.fillStyle = hexToRgba(pal.text_muted, 0.1);
  for (const poly of facets) {
    c.beginPath();
    c.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1]);
    c.closePath();
    c.fill();
  }

  // Arched tunnel bore cross-section
  const archW = W * 0.78;
  const archX = (W - archW) / 2;
  const archTop = H * 0.36;
  const archFloor = H * 0.72;
  const archR = archW / 2;

  // Outer concrete lining ring
  c.beginPath();
  c.moveTo(archX - 28, archFloor);
  c.lineTo(archX - 28, archTop + archR);
  c.arc(W / 2, archTop + archR, archR + 28, Math.PI, 0, false);
  c.lineTo(archX + archW + 28, archFloor);
  c.closePath();
  c.fillStyle = pal.surface;
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = hexToRgba(pal.primary, 0.55);
  c.stroke();

  // Inner dark tunnel cavity
  c.beginPath();
  c.moveTo(archX, archFloor);
  c.lineTo(archX, archTop + archR);
  c.arc(W / 2, archTop + archR, archR, Math.PI, 0, false);
  c.lineTo(archX + archW, archFloor);
  c.closePath();
  const caveGrad = c.createRadialGradient(W / 2, H * 0.54, 40, W / 2, H * 0.54, archW * 0.72);
  caveGrad.addColorStop(0, hexToRgba(pal.background, 0.85));
  caveGrad.addColorStop(1, pal.background);
  c.fillStyle = caveGrad;
  c.fill();

  // Subtle arch segment ticks
  c.strokeStyle = hexToRgba(pal.text_muted, 0.25);
  c.lineWidth = 3;
  for (let deg = 200; deg <= 340; deg += 28) {
    const rad = (deg * Math.PI) / 180;
    const x1 = W / 2 + Math.cos(rad) * archR;
    const y1 = archTop + archR + Math.sin(rad) * archR;
    const x2 = W / 2 + Math.cos(rad) * (archR + 26);
    const y2 = archTop + archR + Math.sin(rad) * (archR + 26);
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  // Subtle tunnel ceiling strip lights
  [-170, 0, 170].forEach((offset) => {
    const ly = archTop + (offset === 0 ? 48 : 88);
    drawRoundedRectPath(c, W / 2 + offset - 32, ly, 64, 10, 5);
    c.fillStyle = hexToRgba(pal.secondary, 0.58);
    c.fill();
  });

  // Tunnel floor deck & subtle track lines
  c.fillStyle = pal.surface;
  c.fillRect(0, archFloor, W, H - archFloor);
  c.strokeStyle = hexToRgba(pal.secondary, 0.35);
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(0, archFloor);
  c.lineTo(W, archFloor);
  c.stroke();
}

function renderSurveyingGridBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
): void {
  const pal = style.palette;
  c.fillStyle = pal.background;
  c.fillRect(0, 0, W, H);

  // Subtle radial engineering tint
  const glow = c.createRadialGradient(W * 0.5, H * 0.52, 40, W * 0.5, H * 0.52, 560);
  glow.addColorStop(0, hexToRgba(pal.primary, 0.16));
  glow.addColorStop(1, 'transparent');
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);

  // Minor grid lines
  c.strokeStyle = hexToRgba(pal.text_muted, 0.09);
  c.lineWidth = 1.5;
  for (let gx = 0; gx <= W; gx += 54) {
    c.beginPath();
    c.moveTo(gx, 0);
    c.lineTo(gx, H);
    c.stroke();
  }
  for (let gy = 0; gy <= H; gy += 54) {
    c.beginPath();
    c.moveTo(0, gy);
    c.lineTo(W, gy);
    c.stroke();
  }

  // Major grid lines
  c.strokeStyle = hexToRgba(pal.primary, 0.22);
  c.lineWidth = 2;
  for (let gx = 0; gx <= W; gx += 216) {
    c.beginPath();
    c.moveTo(gx, 0);
    c.lineTo(gx, H);
    c.stroke();
  }
  for (let gy = 0; gy <= H; gy += 216) {
    c.beginPath();
    c.moveTo(0, gy);
    c.lineTo(W, gy);
    c.stroke();
  }

  // Topographic elevation contour ellipses
  c.strokeStyle = hexToRgba(pal.accent, 0.18);
  c.lineWidth = 2.5;
  [180, 290, 410].forEach((r, idx) => {
    c.beginPath();
    c.ellipse(W * 0.5, H * 0.53, r, r * 0.68, idx * 0.18, 0, Math.PI * 2);
    c.stroke();
  });

  // Subtle compass reticle ticks at center
  c.strokeStyle = hexToRgba(pal.secondary, 0.28);
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(W / 2 - 42, H * 0.53);
  c.lineTo(W / 2 + 42, H * 0.53);
  c.moveTo(W / 2, H * 0.53 - 42);
  c.lineTo(W / 2, H * 0.53 + 42);
  c.stroke();

  // Corner registration crosshairs
  const corners = [
    [64, 64],
    [W - 64, 64],
    [64, H - 64],
    [W - 64, H - 64],
  ];
  c.strokeStyle = hexToRgba(pal.primary, 0.45);
  c.lineWidth = 3;
  corners.forEach(([cx, cy]) => {
    c.beginPath();
    c.moveTo(cx - 16, cy);
    c.lineTo(cx + 16, cy);
    c.moveTo(cx, cy - 16);
    c.lineTo(cx, cy + 16);
    c.stroke();
  });
}

function renderComparisonBackdrop(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
): void {
  const pal = style.palette;
  c.fillStyle = pal.background;
  c.fillRect(0, 0, W, H);

  const leftGrad = c.createLinearGradient(0, 0, W / 2, 0);
  leftGrad.addColorStop(0, hexToRgba(pal.danger, 0.14));
  leftGrad.addColorStop(1, 'transparent');
  c.fillStyle = leftGrad;
  c.fillRect(0, 0, W / 2, H);

  const rightGrad = c.createLinearGradient(W / 2, 0, W, 0);
  rightGrad.addColorStop(0, 'transparent');
  rightGrad.addColorStop(1, hexToRgba(pal.accent, 0.14));
  c.fillStyle = rightGrad;
  c.fillRect(W / 2, 0, W / 2, H);

  // Clean vertical center divider hairline
  c.strokeStyle = hexToRgba(pal.text_muted, 0.2);
  c.lineWidth = 2;
  c.setLineDash([12, 12]);
  c.beginPath();
  c.moveTo(W / 2, 80);
  c.lineTo(W / 2, H - 80);
  c.stroke();
  c.setLineDash([]);
}

function renderCleanStudioBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
): void {
  const pal = style.palette;
  c.fillStyle = pal.background;
  c.fillRect(0, 0, W, H);

  const grad1 = c.createRadialGradient(W * 0.2, H * 0.22, 10, W * 0.2, H * 0.22, 460);
  grad1.addColorStop(0, hexToRgba(pal.primary, 0.15));
  grad1.addColorStop(1, 'transparent');
  c.fillStyle = grad1;
  c.fillRect(0, 0, W, H);

  const grad2 = c.createRadialGradient(W * 0.85, H * 0.72, 10, W * 0.85, H * 0.72, 440);
  grad2.addColorStop(0, hexToRgba(pal.secondary, 0.12));
  grad2.addColorStop(1, 'transparent');
  c.fillStyle = grad2;
  c.fillRect(0, 0, W, H);

  c.fillStyle = hexToRgba(pal.text_muted, 0.11);
  const step = 90;
  for (let gx = 45; gx < W; gx += step) {
    for (let gy = 45; gy < H; gy += step) {
      c.beginPath();
      c.arc(gx, gy, 2.2, 0, Math.PI * 2);
      c.fill();
    }
  }
}

function renderSceneBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  theme: ResolvedBackgroundTheme,
  localTime: number,
): void {
  c.save();
  c.clearRect(0, 0, W, H);
  c.fillStyle = style.palette.background;
  c.fillRect(0, 0, W, H);
  switch (theme) {
    case 'mountain_sky':
      renderMountainSkyBackground(c, W, H, style, localTime);
      break;
    case 'tunnel_rock':
      renderTunnelRockBackground(c, W, H, style);
      break;
    case 'surveying_grid':
      renderSurveyingGridBackground(c, W, H, style);
      break;
    case 'comparison_backdrop':
      renderComparisonBackdrop(c, W, H, style);
      break;
    case 'clean_studio':
    default:
      renderCleanStudioBackground(c, W, H, style);
      break;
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
  duration: number,
): void {
  const pal = style.palette;
  const enter = easeOutCubic(localTime / 0.45);
  const isSinhala = containsSinhala(scene.heading) || containsSinhala(scene.narration);

  c.save();
  c.globalAlpha = enter;
  const kickerText = isSinhala ? 'විස්තරාත්මක වීඩියෝව' : 'QUICK EXPLAINER';
  c.font = `700 ${isSinhala ? 20 : 22}px ${getEffectiveFontFamily(style.fonts.body, kickerText)}`;
  const kickerW = Math.min(W - 120, Math.max(280, c.measureText(kickerText).width + 64));
  const kickerH = isSinhala ? 52 : 48;
  drawRoundedRectPath(c, W / 2 - kickerW / 2, 120, kickerW, kickerH, kickerH / 2);
  c.fillStyle = hexToRgba(pal.primary, 0.18);
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = pal.primary;
  c.stroke();
  c.fillStyle = pal.primary;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(kickerText, W / 2, 120 + kickerH / 2 + 1);
  c.restore();

  drawHeadingBlock(c, W, style, scene.heading, scene.subtext, 210, enter);

  if (scene.placements.length > 0) {
    const heroTf = computePlacementTransform(scene.placements[0], localTime, duration);
    const hx = heroTf.baseXNorm * W + heroTf.offsetX;
    const hy = heroTf.baseYNorm * H + heroTf.offsetY;
    c.save();
    const ringR = 230 + Math.sin(localTime * 3) * 14;
    c.beginPath();
    c.arc(hx, hy, ringR, 0, Math.PI * 2);
    c.strokeStyle = hexToRgba(pal.primary, 0.28);
    c.lineWidth = 4;
    c.setLineDash([18, 14]);
    c.lineDashOffset = -localTime * 30;
    c.stroke();
    c.restore();
  }

  const results = scene.placements.map((p) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration),
  );
  renderSceneLaserBeams(c, W, H, style, scene.placements, results, localTime);

  scene.placements.forEach((p, idx) => {
    const res = results[idx];
    if (p.label) {
      drawCalloutPill(c, W, style, p.label, res.cx, res.cy + res.size / 2 + 44, res.alpha, pal.secondary);
    }
  });
}

function renderDiagramCallout(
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

  const placements = scene.placements;
  const liveTransforms = placements.map((p) => computePlacementTransform(p, localTime, duration));

  if (placements.length > 1) {
    const px = liveTransforms[0].baseXNorm * W + liveTransforms[0].offsetX;
    const py = liveTransforms[0].baseYNorm * H + liveTransforms[0].offsetY;
    for (let i = 1; i < placements.length; i++) {
      // Skip connector arrow if the primary asset is actively sweeping a laser beam
      if (placements[0].animation === 'laser_sweep') continue;
      const tx = liveTransforms[i].baseXNorm * W + liveTransforms[i].offsetX;
      const ty = liveTransforms[i].baseYNorm * H + liveTransforms[i].offsetY;
      drawAnimatedConnector(
        c,
        style,
        px,
        py,
        tx,
        ty,
        localTime,
        i % 2 === 1 ? pal.secondary : pal.accent,
      );
    }
  }

  const results = placements.map((p) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration),
  );
  renderSceneLaserBeams(c, W, H, style, placements, results, localTime);

  placements.forEach((p, idx) => {
    const res = results[idx];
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
  duration: number,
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
  const leftTitle = scene.left_title || 'Before';
  const leftText = scene.left_text || '';
  c.save();
  c.globalAlpha = enter;
  drawRoundedRectPath(c, leftX, cardY, cardW, cardH, style.border_radius || 28);
  c.fillStyle = pal.surface;
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = pal.danger;
  c.stroke();

  drawRoundedRectPath(c, leftX + 30, cardY + 32, cardW - 60, 62, 16);
  c.fillStyle = hexToRgba(pal.danger, 0.16);
  c.fill();
  c.fillStyle = pal.danger;
  c.font = `800 32px ${getEffectiveFontFamily(style.fonts.heading, leftTitle)}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(leftTitle, leftX + cardW / 2, cardY + 64);

  c.fillStyle = pal.text_muted;
  c.font = `500 30px ${getEffectiveFontFamily(style.fonts.body, leftText)}`;
  c.textBaseline = 'top';
  const lLines = wrapTextLines(c, leftText, cardW - 64);
  lLines.forEach((ln, i) =>
    c.fillText(ln, leftX + cardW / 2, cardY + 650 + i * (containsSinhala(leftText) ? 46 : 40)),
  );
  c.restore();

  // Right card
  const rightTitle = scene.right_title || 'After';
  const rightText = scene.right_text || '';
  c.save();
  c.globalAlpha = enter;
  drawRoundedRectPath(c, rightX, cardY, cardW, cardH, style.border_radius || 28);
  c.fillStyle = pal.surface;
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = pal.accent;
  c.stroke();

  drawRoundedRectPath(c, rightX + 30, cardY + 32, cardW - 60, 62, 16);
  c.fillStyle = hexToRgba(pal.accent, 0.16);
  c.fill();
  c.fillStyle = pal.accent;
  c.font = `800 32px ${getEffectiveFontFamily(style.fonts.heading, rightTitle)}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(rightTitle, rightX + cardW / 2, cardY + 64);

  c.fillStyle = pal.text_primary;
  c.font = `500 30px ${getEffectiveFontFamily(style.fonts.body, rightText)}`;
  c.textBaseline = 'top';
  const rLines = wrapTextLines(c, rightText, cardW - 64);
  rLines.forEach((ln, i) =>
    c.fillText(ln, rightX + cardW / 2, cardY + 650 + i * (containsSinhala(rightText) ? 46 : 40)),
  );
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

  const results = scene.placements.map((p, idx) => {
    const override =
      idx === 0
        ? { x: leftX + cardW / 2, y: cardY + 370 }
        : idx === 1
          ? { x: rightX + cardW / 2, y: cardY + 370 }
          : null;
    return drawPlacementAsset(c, W, H, style, cache, p, localTime, duration, override);
  });
  renderSceneLaserBeams(c, W, H, style, scene.placements, results, localTime);

  scene.placements.forEach((p, idx) => {
    const res = results[idx];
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

    const stepTitle = st.title || `Step ${idx + 1}`;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillStyle = pal.text_primary;
    c.font = `700 ${containsSinhala(stepTitle) ? 33 : 36}px ${getEffectiveFontFamily(style.fonts.heading, stepTitle)}`;
    c.fillText(stepTitle, cardX + 34, cy + 8, cardW - 68);

    if (st.detail) {
      const detailSinhala = containsSinhala(st.detail);
      c.fillStyle = pal.text_muted;
      c.font = `500 ${detailSinhala ? 26 : 28}px ${getEffectiveFontFamily(style.fonts.body, st.detail)}`;
      const dLines = wrapTextLines(c, st.detail, cardW - 68);
      dLines.slice(0, 2).forEach((dl, di) => {
        c.fillText(dl, cardX + 34, cy + 62 + di * (detailSinhala ? 42 : 36));
      });
    }
    c.restore();
  });

  const results = scene.placements.map((p) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration),
  );
  renderSceneLaserBeams(c, W, H, style, scene.placements, results, localTime);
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

  const results = scene.placements.map((p) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration),
  );
  renderSceneLaserBeams(c, W, H, style, scene.placements, results, localTime);

  scene.placements.forEach((p, idx) => {
    const res = results[idx];
    if (p.label) {
      drawCalloutPill(c, W, style, p.label, res.cx, res.cy + res.size / 2 + 34, res.alpha, pal.accent);
    }
  });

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

  const mLabel = scene.metric_label || 'Metric Impact';
  c.fillStyle = pal.text_primary;
  c.font = `700 ${containsSinhala(mLabel) ? 35 : 38}px ${getEffectiveFontFamily(style.fonts.body, mLabel)}`;
  c.fillText(mLabel, W / 2, cardY + 265, cardW - 80);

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
  const words = splitCaptionWords(narration);
  if (words.length === 0) return;

  const pal = style.palette;
  const cap = style.caption_pill || DEFAULT_STYLE.caption_pill;
  const metrics = getAspectSafeMetrics(W, H);
  const isSinhala = containsSinhala(narration);
  const fontFamily = getEffectiveFontFamily(style.fonts.body, narration);
  const baseFontSize = metrics.isLandscape
    ? Math.min(cap.font_size || 44, metrics.captionFontSize)
    : cap.font_size || 44;
  let fontSize = isSinhala ? Math.min(baseFontSize, 40) : baseFontSize;

  // Compute weights safely across Unicode scripts (do not strip Sinhala letters!)
  const weights = words.map((w) => {
    const cleaned = w.replace(/[\s.,!?;:"'()[\]{}।]/g, '');
    return Math.max(2, Array.from(cleaned).length + 1);
  });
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
  const maxPillTextWidth = metrics.captionMaxWidth;
  c.font = `800 ${fontSize}px ${fontFamily}`;

  // Gently reduce font size only if a single intact word exceeds safe margin width
  const widestWord = Math.max(...words.map((w) => c.measureText(w).width), 0);
  if (widestWord > maxPillTextWidth) {
    fontSize = Math.max(26, Math.floor(fontSize * (maxPillTextWidth / widestWord)));
    c.font = `800 ${fontSize}px ${fontFamily}`;
  }

  const spaceWidth = c.measureText(' ').width * (isSinhala ? 1.25 : 1.15);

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

  const lineHeight = fontSize * (isSinhala ? 1.48 : 1.32);
  const padX = cap.padding_x || 34;
  const padY = cap.padding_y || 22;
  const maxLineW = Math.min(maxPillTextWidth, Math.max(...visibleLines.map((l) => l.width), 120));
  const pillW = maxLineW + padX * 2;
  const pillH = visibleLines.length * lineHeight + padY * 2;
  const pillX = (W - pillW) / 2;
  const pillY = H - metrics.captionBottomMargin - pillH;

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
          centerY - fontSize * (isSinhala ? 0.68 : 0.62),
          item.width + 16,
          fontSize * (isSinhala ? 1.36 : 1.24),
          12,
        );
        c.fillStyle = hexToRgba(pal.secondary, 0.19);
        c.fill();
      }

      c.fillStyle = isActive ? pal.secondary : pal.text_primary;
      c.fillText(item.word, cursorX, centerY);
      cursorX += item.width + (ii < ln.items.length - 1 ? spaceWidth : 0);
    });
  });

  c.restore();
}

const TRANSITION_DURATION_SEC = 0.48;

let prevTransitionCanvas: HTMLCanvasElement | null = null;
let currTransitionCanvas: HTMLCanvasElement | null = null;

function ensureOffscreenCanvas(existing: HTMLCanvasElement | null, W: number, H: number): HTMLCanvasElement {
  const c = existing || document.createElement('canvas');
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  return c;
}

function renderStoryBeatWorld(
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

  // Clean full-bleed visual action — assets animated smoothly along their paths
  const results = scene.placements.map((p) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration),
  );
  renderSceneLaserBeams(c, W, H, style, scene.placements, results, localTime);

  // Minimal callout pills ONLY for placements that intentionally include a label
  scene.placements.forEach((p, idx) => {
    const res = results[idx];
    if (p.label) {
      const dotColor = idx === 0 ? pal.secondary : idx % 2 === 1 ? pal.accent : pal.primary;
      drawCalloutPill(c, W, style, p.label, res.cx, res.cy + res.size / 2 + 34, res.alpha, dotColor);
    }
  });
}

function renderStoryBeatOverlay(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  scene: SceneItem,
  localTime: number,
): void {
  if (!scene.heading && !scene.beat_role) return;
  const pal = style.palette;
  const metrics = getAspectSafeMetrics(W, H);
  const enter = easeOutCubic(localTime / 0.5);

  const scrimH = H * (metrics.isLandscape ? 0.28 : 0.24);
  const topScrim = c.createLinearGradient(0, 0, 0, scrimH);
  topScrim.addColorStop(0, hexToRgba(pal.background, 0.72));
  topScrim.addColorStop(1, 'transparent');
  c.save();
  c.fillStyle = topScrim;
  c.fillRect(0, 0, W, scrimH);

  c.globalAlpha = enter;
  c.textAlign = 'center';
  c.textBaseline = 'top';

  let y = metrics.headingTop;
  if (scene.beat_role) {
    const roleText = scene.beat_role.toUpperCase();
    const roleIsSinhala = containsSinhala(scene.beat_role);
    c.font = `700 ${roleIsSinhala ? 22 : metrics.isLandscape ? 18 : 20}px ${getEffectiveFontFamily(style.fonts.body, scene.beat_role)}`;
    c.fillStyle = hexToRgba(pal.secondary, 0.92);
    c.fillText(roleIsSinhala ? scene.beat_role : roleText, W / 2, y);
    y += roleIsSinhala ? 38 : metrics.isLandscape ? 28 : 34;
  }

  if (scene.heading) {
    const hSinhala = containsSinhala(scene.heading);
    const hSize = metrics.isLandscape ? (hSinhala ? 44 : 46) : hSinhala ? 50 : 54;
    c.font = `800 ${hSize}px ${getEffectiveFontFamily(style.fonts.heading, scene.heading)}`;
    c.shadowColor = hexToRgba(pal.background, 0.85);
    c.shadowBlur = 18;
    c.shadowOffsetY = 4;
    c.fillStyle = pal.text_primary;
    const lines = wrapTextLines(c, scene.heading, metrics.headingMaxWidth);
    lines.slice(0, 2).forEach((ln) => {
      c.fillText(ln, W / 2, y);
      y += hSinhala ? hSize * 1.42 : hSize * 1.22;
    });
  }
  c.restore();
}

function renderSingleSceneVisual(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  svgCache: Map<string, SvgCacheEntry>,
  scene: SceneItem,
  localTime: number,
  duration: number,
): void {
  const bgTheme = resolveBackgroundTheme(scene);
  const progress = clamp(localTime / Math.max(0.5, duration), 0, 1);

  if (scene.template === 'story_beat') {
    const cam = computeCameraTransform(scene.camera, progress, W, H);
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = style.palette.background;
    ctx.fillRect(0, 0, W, H);

    // Apply smooth cinematic camera framing around world center
    ctx.translate(W / 2 + cam.translateX, H / 2 + cam.translateY);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-W / 2, -H / 2);
    renderSceneBackground(ctx, W, H, style, bgTheme, localTime);
    ctx.restore();

    // Render story beat world visuals with subtle parallax camera scale
    ctx.save();
    ctx.translate(W / 2 + cam.translateX * 0.65, H / 2 + cam.translateY * 0.65);
    const contentScale = 1 + (cam.scale - 1) * 0.55;
    ctx.scale(contentScale, contentScale);
    ctx.translate(-W / 2, -H / 2);
    renderStoryBeatWorld(ctx, W, H, style, svgCache, scene, localTime, duration);
    ctx.restore();

    // Minimal beat heading & chapter cue always stay cleanly locked in screen space
    renderStoryBeatOverlay(ctx, W, H, style, scene, localTime);
    return;
  }

  renderSceneBackground(ctx, W, H, style, bgTheme, localTime);

  switch (scene.template) {
    case 'diagram_callout':
      renderDiagramCallout(ctx, W, H, style, svgCache, scene, localTime, duration);
      break;
    case 'split_comparison':
      renderSplitComparison(ctx, W, H, style, svgCache, scene, localTime, duration);
      break;
    case 'step_timeline':
      renderStepTimeline(ctx, W, H, style, svgCache, scene, localTime, duration);
      break;
    case 'metric_counter':
      renderMetricCounter(ctx, W, H, style, svgCache, scene, localTime, duration);
      break;
    case 'title_hook':
    default:
      renderTitleHook(ctx, W, H, style, svgCache, scene, localTime, duration);
      break;
  }
}

// --- Puppetcast Visual Craft Enhancements (Palette Moods, Weather, Paper Grain, HUD Cards) ---

const MOOD_GRADIENTS: Record<string, [string, string, number]> = {
  morning: ['#38bdf8', '#fde68a', 0.22],
  noon: ['#0ea5e9', '#e0f2fe', 0.14],
  peach: ['#fb7185', '#fdba74', 0.28],
  gold: ['#f59e0b', '#fef08a', 0.26],
  violet_storm: ['#4c1d95', '#0f766e', 0.36],
  rose_dawn: ['#be123c', '#fda4af', 0.26],
  night: ['#020617', '#1e1b4b', 0.42],
};

let cachedGrainCanvas: HTMLCanvasElement | null = null;

function ensurePaperGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const gw = 256;
  const gh = 256;
  const gc = document.createElement('canvas');
  gc.width = gw;
  gc.height = gh;
  const gctx = gc.getContext('2d');
  if (!gctx) return null;
  const img = gctx.createImageData(gw, gh);
  // Fixed seed matching puppetcast/scripts/grain.py so texture never flickers
  let seed = 7;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = 104 + Math.floor(((seed % 1000) / 1000) * 48);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  gctx.putImageData(img, 0, 0);
  cachedGrainCanvas = gc;
  return gc;
}

function renderPaletteMoodWash(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  mood: SceneItem['palette_mood'],
): void {
  if (!mood || mood === 'auto') return;
  const spec = MOOD_GRADIENTS[mood];
  if (!spec) return;
  const [topColor, botColor, alpha] = spec;
  const grad = c.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, hexToRgba(topColor, alpha));
  grad.addColorStop(0.55, hexToRgba(botColor, alpha * 0.45));
  grad.addColorStop(1, 'transparent');
  c.save();
  c.fillStyle = grad;
  c.fillRect(0, 0, W, H);
  c.restore();
}

function renderWeatherLayer(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  weather: SceneItem['weather'],
  localTime: number,
): void {
  if (!weather || weather === 'none') return;
  c.save();

  if (weather === 'wind' || weather === 'storm') {
    c.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    c.lineWidth = 3;
    c.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const speed = 280 + (i % 4) * 90;
      const y = ((i * 137) % Math.max(200, H - 120)) + 60;
      const x = ((localTime * speed + i * 211) % (W + 260)) - 130;
      const len = 75 + (i % 3) * 45;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + len, y + 6);
      c.stroke();
    }
  }

  if (weather === 'rain' || weather === 'storm') {
    const count = weather === 'storm' ? 75 : 46;
    c.strokeStyle = weather === 'storm' ? 'rgba(186, 230, 253, 0.42)' : 'rgba(186, 230, 253, 0.30)';
    c.lineWidth = weather === 'storm' ? 3 : 2;
    c.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const px = ((i * 97 + localTime * (weather === 'storm' ? 340 : 120)) % (W + 120)) - 60;
      const py = ((i * 193 + localTime * (weather === 'storm' ? 1150 : 880)) % (H + 140)) - 70;
      const slant = weather === 'storm' ? -22 : -8;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(px + slant, py + 44);
      c.stroke();
    }
  }

  // Smoothly ramped lightning for storm mood (never a harsh 1-frame white flash)
  if (weather === 'storm') {
    const cycle = localTime % 4.6;
    if (cycle > 1.3 && cycle < 1.75) {
      const u = (cycle - 1.3) / 0.45;
      const flashAlpha = (u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8)) * 0.22;
      c.fillStyle = `rgba(224, 242, 254, ${flashAlpha.toFixed(3)})`;
      c.fillRect(0, 0, W, H);
    }
  }

  c.restore();
}

function renderPaperGrainOverlay(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
): void {
  const gc = ensurePaperGrainCanvas();
  if (!gc) return;
  const pattern = c.createPattern(gc, 'repeat');
  if (!pattern) return;
  c.save();
  c.globalCompositeOperation = 'soft-light';
  // Kept strictly <= 0.24 so painted characters stay crisp and never muddy
  c.globalAlpha = 0.22;
  c.fillStyle = pattern;
  c.fillRect(0, 0, W, H);
  c.restore();
}

function renderHudCard(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  card: SceneItem['hud_card'],
  localTime: number,
  duration: number,
): void {
  if (!card || card.type === 'none') return;
  const portrait = H >= W;
  const startSec = clamp(card.at_pct ?? 0.08, 0, 0.7) * duration;
  if (localTime < startSec) return;
  const t = localTime - startSec;
  const enter = easeOutCubic(clamp(t / 0.35, 0, 1));
  const pal = style.palette;

  c.save();
  if (card.type === 'date_card') {
    const text = (card.title || '').trim();
    const sub = (card.subtitle || '').trim();
    if (!text) {
      c.restore();
      return;
    }
    const font = getEffectiveFontFamily(style.fonts.heading, text);
    c.font = `800 ${portrait ? 34 : 30}px ${font}`;
    const boxW = Math.min(W - 120, Math.max(290, c.measureText(text).width + 72));
    const boxH = sub ? (portrait ? 108 : 96) : 70;
    const x = portrait ? 54 : 64;
    const y = portrait ? 235 : 64;
    c.globalAlpha = enter;
    c.translate(x, y + (1 - enter) * -18);
    drawRoundedRectPath(c, 0, 0, boxW, boxH, 16);
    c.fillStyle = 'rgba(15, 23, 42, 0.9)';
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = '#FFC93C';
    c.stroke();
    c.fillStyle = '#FFC93C';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(text, 28, 18);
    if (sub) {
      c.font = `600 ${portrait ? 24 : 22}px ${getEffectiveFontFamily(style.fonts.body, sub)}`;
      c.fillStyle = '#e2e8f0';
      c.fillText(sub, 28, portrait ? 62 : 56);
    }
    c.restore();
    return;
  }

  if (card.type === 'name_card') {
    const text = (card.title || '').trim();
    const sub = (card.subtitle || '').trim();
    if (!text) {
      c.restore();
      return;
    }
    const font = getEffectiveFontFamily(style.fonts.heading, text);
    c.font = `800 ${portrait ? 34 : 30}px ${font}`;
    const w = Math.min(W - 140, Math.max(300, c.measureText(text).width + 82));
    const h = sub ? 104 : 68;
    const x = portrait ? 54 : 68;
    const y = portrait ? H * 0.61 : H * 0.62;
    c.globalAlpha = enter;
    c.translate(x + (1 - enter) * -28, y);
    drawRoundedRectPath(c, 0, 0, w, h, 14);
    c.fillStyle = 'rgba(15, 23, 42, 0.92)';
    c.fill();
    c.fillStyle = '#FFC93C';
    c.fillRect(0, 12, 10, h - 24);
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillStyle = '#f8fafc';
    c.fillText(text, 28, 16);
    if (sub) {
      c.font = `600 22px ${getEffectiveFontFamily(style.fonts.body, sub)}`;
      c.fillStyle = '#cbd5e1';
      c.fillText(sub, 28, 60);
    }
    c.restore();
    return;
  }

  if (card.type === 'big_number') {
    const fromVal = Number(card.from_value ?? 0);
    const toVal = Number(card.to_value ?? 100);
    const countP = easeOutExpo(clamp(t / Math.min(1.6, Math.max(0.6, duration * 0.48)), 0, 1));
    const val = Math.round(fromVal + (toVal - fromVal) * countP);
    const text = `${val.toLocaleString()}${card.suffix || ''}`;
    const cx = portrait ? W / 2 : W * 0.78;
    const cy = portrait ? 320 : H * 0.36;
    c.globalAlpha = enter;
    c.translate(cx, cy);
    c.scale(0.84 + 0.16 * enter, 0.84 + 0.16 * enter);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${portrait ? 128 : 112}px ${style.fonts.heading}`;
    c.lineWidth = 14;
    c.strokeStyle = 'rgba(15, 23, 42, 0.92)';
    c.strokeText(text, 0, 0);
    c.fillStyle = '#FFC93C';
    c.fillText(text, 0, 0);
    if (card.subtitle) {
      c.font = `700 ${portrait ? 30 : 26}px ${getEffectiveFontFamily(style.fonts.body, card.subtitle)}`;
      c.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      c.lineWidth = 8;
      c.strokeText(card.subtitle, 0, portrait ? 78 : 70);
      c.fillStyle = pal.text_primary;
      c.fillText(card.subtitle, 0, portrait ? 78 : 70);
    }
    c.restore();
    return;
  }

  if (card.type === 'stamp') {
    const text = (card.title || 'VERIFIED').toUpperCase();
    const slam = t < 0.22 ? 1.5 - 0.5 * easeOutCubic(t / 0.22) : 1;
    const cx = portrait ? W * 0.52 : W * 0.72;
    const cy = portrait ? H * 0.32 : H * 0.34;
    c.globalAlpha = clamp(t / 0.12, 0, 1);
    c.translate(cx, cy);
    c.rotate(-0.14);
    c.scale(slam, slam);
    c.font = `900 ${portrait ? 48 : 42}px ${getEffectiveFontFamily(style.fonts.heading, text)}`;
    const tw = Math.min(W - 140, c.measureText(text).width + 64);
    drawRoundedRectPath(c, -tw / 2, -40, tw, 80, 12);
    c.fillStyle = 'rgba(15, 23, 42, 0.85)';
    c.fill();
    c.lineWidth = 7;
    c.strokeStyle = '#f43f5e';
    c.stroke();
    c.fillStyle = '#fda4af';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 0, 2);
    c.restore();
    return;
  }
  c.restore();
}

const cleanVectorPlugin: RenderStylePlugin = {
  id: 'clean_vector',
  meta: STYLE_OPTIONS.find((s) => s.id === 'clean_vector')!,
  getTransitionBackdrop: (style) => style.palette.background,
  renderScene: (rc) => {
    renderSingleSceneVisual(
      rc.ctx,
      rc.W,
      rc.H,
      rc.style,
      rc.svgCache,
      rc.scene,
      rc.localTime,
      rc.duration,
    );
    renderPaletteMoodWash(rc.ctx, rc.W, rc.H, rc.scene.palette_mood);
    renderWeatherLayer(rc.ctx, rc.W, rc.H, rc.scene.weather, rc.localTime);
  },
  postProcess: (rc) => {
    if (rc.project.paper_grain) {
      renderPaperGrainOverlay(rc.ctx, rc.W, rc.H);
    }
  },
  renderHudCard: (rc) => {
    renderHudCard(rc.ctx, rc.W, rc.H, rc.style, rc.scene.hud_card, rc.localTime, rc.duration);
  },
  renderCaptions: (rc) => {
    if (rc.scene.template === 'story_beat' && rc.scene.narration && rc.scene.narration.trim()) {
      const botScrim = rc.ctx.createLinearGradient(0, rc.H * 0.72, 0, rc.H);
      botScrim.addColorStop(0, 'transparent');
      botScrim.addColorStop(1, hexToRgba(rc.style.palette.background, 0.72));
      rc.ctx.save();
      rc.ctx.fillStyle = botScrim;
      rc.ctx.fillRect(0, rc.H * 0.72, rc.W, rc.H * 0.28);
      rc.ctx.restore();
    }
    renderCaptions(rc.ctx, rc.W, rc.H, rc.style, rc.scene.narration, rc.localTime, rc.duration);
  },
};

export const STYLE_RENDERERS: Record<StyleId, RenderStylePlugin> =
  createStyleRenderersRegistry(cleanVectorPlugin);

export function renderFrameAtTime(
  canvas: HTMLCanvasElement,
  style: StyleConfig,
  project: ProjectData,
  svgCache: Map<string, SvgCacheEntry>,
  t: number,
  styleIdOverride?: StyleId,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const styleId = normalizeStyleId(styleIdOverride ?? project.style_id ?? 'clean_vector');
  const renderer = STYLE_RENDERERS[styleId];

  const isLong = project.format === 'long';
  const W = isLong ? 1920 : Number(style.width) || 1080;
  const H = isLong ? 1080 : Number(style.height) || 1920;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  const metrics = getAspectSafeMetrics(W, H);

  if (project.scenes.length === 0) {
    renderSceneBackground(ctx, W, H, style, 'clean_studio', 0);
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
  const { scene, index, localTime, duration } = info;
  const bgTheme = resolveBackgroundTheme(scene);
  const progress = clamp(localTime / Math.max(0.5, duration), 0, 1);

  const buildSceneRc = (
    targetCtx: CanvasRenderingContext2D,
    sc: SceneItem,
    scIdx: number,
    lt: number,
    dur: number,
    isTransitionPass = false,
  ): SceneRenderContext => ({
    ctx: targetCtx,
    W,
    H,
    metrics,
    style,
    project,
    scene: sc,
    sceneIndex: scIdx,
    bgTheme: resolveBackgroundTheme(sc),
    localTime: lt,
    globalTime: t,
    duration: dur,
    progress: clamp(lt / Math.max(0.5, dur), 0, 1),
    svgCache,
    isTransitionPass,
  });

  const mainRc = buildSceneRc(ctx, scene, index, localTime, duration, false);
  mainRc.bgTheme = bgTheme;
  mainRc.progress = progress;

  const transition = scene.transition || 'fade';
  const prevScene = index > 0 ? project.scenes[index - 1] : null;
  const inTransition =
    prevScene !== null &&
    transition !== 'cut' &&
    localTime < Math.min(TRANSITION_DURATION_SEC, duration * 0.45);

  if (inTransition && prevScene) {
    const trDur = Math.min(TRANSITION_DURATION_SEC, duration * 0.45);
    const p = easeInOutQuad(clamp(localTime / trDur, 0, 1));
    prevTransitionCanvas = ensureOffscreenCanvas(prevTransitionCanvas, W, H);
    currTransitionCanvas = ensureOffscreenCanvas(currTransitionCanvas, W, H);
    const pCtx = prevTransitionCanvas.getContext('2d');
    const cCtx = currTransitionCanvas.getContext('2d');

    if (pCtx && cCtx) {
      const prevDur = Math.max(0.5, prevScene.duration_sec || 4);
      renderer.renderScene(buildSceneRc(pCtx, prevScene, index - 1, prevDur, prevDur, true));
      renderer.renderScene(buildSceneRc(cCtx, scene, index, localTime, duration, true));

      ctx.save();
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = renderer.getTransitionBackdrop(style);
      ctx.fillRect(0, 0, W, H);

      if (transition === 'pan_left') {
        ctx.drawImage(prevTransitionCanvas, -W * p, 0);
        ctx.drawImage(currTransitionCanvas, W * (1 - p), 0);
      } else if (transition === 'zoom_through') {
        const outScale = 1 + 0.14 * p;
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.translate(W / 2, H / 2);
        ctx.scale(outScale, outScale);
        ctx.drawImage(prevTransitionCanvas, -W / 2, -H / 2);
        ctx.restore();

        const inScale = 0.88 + 0.12 * p;
        ctx.save();
        ctx.globalAlpha = p;
        ctx.translate(W / 2, H / 2);
        ctx.scale(inScale, inScale);
        ctx.drawImage(currTransitionCanvas, -W / 2, -H / 2);
        ctx.restore();
      } else {
        ctx.globalAlpha = 1 - p;
        ctx.drawImage(prevTransitionCanvas, 0, 0);
        ctx.globalAlpha = p;
        ctx.drawImage(currTransitionCanvas, 0, 0);
      }
      ctx.restore();
    } else {
      renderer.renderScene(mainRc);
    }
  } else {
    renderer.renderScene(mainRc);
  }

  // Style-specific post-processing pass (grain, paper fibers, CRT scanlines/RGB split, pixel grid)
  if (renderer.postProcess) {
    renderer.postProcess(mainRc);
  }

  // Style-matched HUD story card (date_card, name_card, big_number, stamp)
  if (renderer.renderHudCard) {
    renderer.renderHudCard(mainRc);
  }

  // Style-matched narration captions (always drawn last for crisp legibility)
  renderer.renderCaptions(mainRc);
}
