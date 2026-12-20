import type {
  AssetVisualMeta,
  DiagramOverlay,
  LayeredAssetDefinition,
  ModularPartRole,
  Placement,
  ProjectData,
  ResolvedBackgroundTheme,
  SceneItem,
  StyleConfig,
  StyleId,
  WordTiming,
} from '../types/studio';
import { DEFAULT_STYLE, DIAGRAM_EXPLAINER_STYLE } from './defaults';
import {
  chunkKineticCaptionPhrases,
  clamp,
  computeKeyframedCameraTransform,
  computePlacementTransform,
  containsSinhala,
  easeInOutQuad,
  easeOutCubic,
  easeOutExpo,
  getActiveWordIndexWithTimings,
  getEffectiveFontFamily,
  getLayerParallaxFactor,
  getSceneAtTime,
  isAssetGeneratedByAI,
  isAssetGroundedRole,
  isRasterOrUrlAsset,
  normalizeBackdropSvgMarkup,
  normalizeSvgMarkup,
  resolveActiveBackgroundCue,
  resolveActiveScriptPerformance,
  resolveBackgroundTheme,
  splitCaptionWords,
  springPopScale,
  type ActiveScriptPerformance,
} from './studioLogic';
import {
  draw25DSpecularAura,
  draw3DGroundShadow,
  drawArticulated25DCharacter,
  drawCheerConfettiBurst,
  drawLayeredModularAsset,
  shouldUseArticulatedCharacterRig,
} from './rigRenderer';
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

export function getCustomBackgroundCacheKey(sceneId: string): string {
  return `__bg__:${sceneId}`;
}

export function getBackgroundImageCacheKey(url: string): string {
  return `__img__:${url}`;
}

export function getAssetLayerCacheKey(assetId: string, role: ModularPartRole, index: number): string {
  return `__layer__:${assetId}:${index}:${role}`;
}

function encodeSvgOrImageSource(raw: string): string {
  if (isRasterOrUrlAsset(raw)) {
    return raw.trim();
  }
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(raw)));
}

export function syncSvgCache(
  cache: Map<string, SvgCacheEntry>,
  assets: Record<string, string>,
  onLoad: () => void,
  scenes?: SceneItem[],
  assetLayers?: Record<string, LayeredAssetDefinition>,
): void {
  const desiredEntries = new Map<string, string>();
  const desiredImages = new Set<string>();

  for (const [assetId, rawSvg] of Object.entries(assets)) {
    if (isRasterOrUrlAsset(rawSvg)) {
      desiredEntries.set(assetId, rawSvg.trim());
    } else {
      desiredEntries.set(assetId, normalizeSvgMarkup(rawSvg, 400, 400));
    }
  }
  if (assetLayers) {
    for (const [assetId, layerDef] of Object.entries(assetLayers)) {
      (layerDef.parts || []).forEach((part, idx) => {
        const key = getAssetLayerCacheKey(assetId, part.role, idx);
        if (isRasterOrUrlAsset(part.src)) {
          desiredEntries.set(key, part.src.trim());
        } else {
          desiredEntries.set(key, normalizeSvgMarkup(part.src, 400, 400));
        }
      });
    }
  }
  if (scenes && scenes.length > 0) {
    for (const sc of scenes) {
      if (sc.custom_background_svg && sc.custom_background_svg.trim()) {
        const bgSvg = normalizeBackdropSvgMarkup(sc.custom_background_svg);
        if (bgSvg) desiredEntries.set(getCustomBackgroundCacheKey(sc.id), bgSvg);
      }
      if (sc.background_image_url && sc.background_image_url.trim()) {
        desiredImages.add(sc.background_image_url.trim());
      }
      if (Array.isArray(sc.background_cues)) {
        for (const bc of sc.background_cues) {
          if (bc.image_url && bc.image_url.trim()) {
            desiredImages.add(bc.image_url.trim());
          }
        }
      }
    }
  }

  for (const cachedKey of cache.keys()) {
    if (cachedKey.startsWith('__img__:')) {
      const url = cachedKey.slice('__img__:'.length);
      if (!desiredImages.has(url)) cache.delete(cachedKey);
    } else if (!desiredEntries.has(cachedKey)) {
      cache.delete(cachedKey);
    }
  }

  for (const [entryKey, normalizedSource] of desiredEntries.entries()) {
    const existing = cache.get(entryKey);
    if (existing && existing.svgMarkup === normalizedSource) continue;

    const encoded = encodeSvgOrImageSource(normalizedSource);
    const img = new Image();
    if (/^https?:\/\//i.test(encoded)) {
      img.crossOrigin = 'anonymous';
    }
    const entry: SvgCacheEntry = { svgMarkup: normalizedSource, img, loaded: false };
    img.onload = () => {
      entry.loaded = true;
      onLoad();
    };
    img.src = encoded;
    cache.set(entryKey, entry);
  }

  for (const imageUrl of desiredImages) {
    const key = getBackgroundImageCacheKey(imageUrl);
    const existing = cache.get(key);
    if (existing && existing.svgMarkup === imageUrl) continue;

    const img = new Image();
    if (/^https?:\/\//i.test(imageUrl)) {
      img.crossOrigin = 'anonymous';
    }
    const entry: SvgCacheEntry = { svgMarkup: imageUrl, img, loaded: false };
    img.onload = () => {
      entry.loaded = true;
      onLoad();
    };
    img.src = imageUrl;
    cache.set(key, entry);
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

interface DrawPlacementOptions {
  perf?: ActiveScriptPerformance;
  enable3DDepth?: boolean;
  isLightBg?: boolean;
  camFocalX?: number;
  parallaxOffsetX?: number;
  parallaxOffsetY?: number;
  assetLayers?: Record<string, LayeredAssetDefinition>;
  assetMeta?: Record<string, AssetVisualMeta>;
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
  options: DrawPlacementOptions = {},
): PlacementRenderResult {
  const enterAt = p.enter_at ?? 0;
  const exitAt = p.exit_at;
  const effectiveLocal = localTime - enterAt;
  if (effectiveLocal < -0.001) {
    const metrics = getAspectSafeMetrics(W, H);
    const mapped = overrideCenter ? overrideCenter : mapPlacementToStage(p.x, p.y, metrics);
    return { cx: mapped.x, cy: mapped.y, size: 0, alpha: 0, dirX: 1, isMoving: false };
  }

  let exitFactor = 1;
  if (exitAt !== undefined && localTime > exitAt) {
    exitFactor = clamp(1 - (localTime - exitAt) / 0.28, 0, 1);
  }
  if (exitFactor <= 0.001) {
    const metrics = getAspectSafeMetrics(W, H);
    const mapped = overrideCenter ? overrideCenter : mapPlacementToStage(p.x, p.y, metrics);
    return { cx: mapped.x, cy: mapped.y, size: 0, alpha: 0, dirX: 1, isMoving: false };
  }

  const activeAction = options.perf?.action ?? p.animation;
  const effectivePlacement: Placement =
    activeAction !== p.animation ? { ...p, animation: activeAction } : p;

  const tf = computePlacementTransform(effectivePlacement, Math.max(0, effectiveLocal), duration);
  const metrics = getAspectSafeMetrics(W, H);
  const mapped = overrideCenter ? overrideCenter : mapPlacementToStage(tf.baseXNorm, tf.baseYNorm, metrics);

  // Ambient continuous motion loops (run even during paused narration)
  let ambX = 0;
  let ambY = 0;
  let ambRot = 0;
  let ambScale = 1;
  let showPulseGlow = false;
  switch (p.ambient) {
    case 'drift_x':
      ambX = Math.sin(localTime * 0.75) * 28;
      break;
    case 'pulse_glow':
      showPulseGlow = true;
      ambScale = 1 + Math.sin(localTime * 3.6) * 0.035;
      break;
    case 'spin':
      ambRot = localTime * 1.4;
      break;
    case 'vibrate':
      ambX = Math.sin(localTime * 38) * 2.4;
      ambY = Math.cos(localTime * 31) * 1.8;
      break;
    default:
      break;
  }

  const enterPop = enterAt > 0.01 ? springPopScale(effectiveLocal, 0.28, 1.1) : 1;
  const finalAlpha = tf.alpha * exitFactor;
  const cx = mapped.x + tf.offsetX + ambX + (options.parallaxOffsetX ?? 0);
  const cy = mapped.y + tf.offsetY + ambY + (options.parallaxOffsetY ?? 0);
  const size = metrics.assetBaseSize * (p.scale || 1) * tf.animScale * ambScale * enterPop * (0.85 + 0.15 * exitFactor);

  const depthEnabled = options.enable3DDepth !== false && p.realism_mode !== 'flat';
  const depthStrength = p.depth_3d ?? 0.8;

  // Grounded 2.5D ambient occlusion + cast shadow (except floating orbital objects)
  if (depthEnabled && activeAction !== 'orbit_float' && activeAction !== 'float' && size > 12) {
    const elevation = Math.max(0, -tf.offsetY);
    c.save();
    c.globalAlpha = finalAlpha;
    draw3DGroundShadow(c, cx, cy, size, elevation, tf.dirX, Boolean(options.isLightBg), depthStrength);
    c.restore();
  }

  // Background character VFX drawn behind the asset
  if (activeAction === 'pulse_ping') {
    drawPulsePingRings(c, cx, cy, size, localTime, style);
  }
  if (showPulseGlow && size > 4) {
    c.save();
    const glowR = size * (0.62 + Math.sin(localTime * 3.6) * 0.08);
    const glow = c.createRadialGradient(cx, cy, size * 0.12, cx, cy, glowR);
    glow.addColorStop(0, hexToRgba(p.callout_color || style.palette.primary, 0.28));
    glow.addColorStop(1, 'transparent');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(cx, cy, glowR, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  const layerDef = p.asset_id ? options.assetLayers?.[p.asset_id] : undefined;
  const hasLayers = Boolean(layerDef && layerDef.parts && layerDef.parts.length > 0);
  const cacheEntry = p.asset_id ? cache.get(p.asset_id) : undefined;
  const meta = p.asset_id ? options.assetMeta?.[p.asset_id] : undefined;
  const isAiAsset = isAssetGeneratedByAI(options.assetMeta, p.asset_id);
  const isRasterAsset = Boolean(cacheEntry && isRasterOrUrlAsset(cacheEntry.svgMarkup));
  const useRig =
    !hasLayers &&
    !isAiAsset &&
    !isRasterAsset &&
    shouldUseArticulatedCharacterRig(p.asset_id, p.realism_mode);
  const rigPerf: ActiveScriptPerformance = options.perf ?? {
    action: activeAction,
    expression: p.expression ?? (activeAction === 'cheer' ? 'excited' : activeAction === 'wave' ? 'happy' : 'neutral'),
    blinkOpen: 1,
    eyeState: 'eyes_open',
    gazeX: 0,
    gazeY: 0,
    mouthState: p.mouth_state ?? (activeAction === 'cheer' ? 'wide' : 'closed'),
    mouthLayerState: activeAction === 'cheer' ? 'mouth_happy' : 'mouth_neutral',
  };

  c.save();
  c.globalAlpha = finalAlpha;
  c.translate(cx, cy);
  if (tf.rotationRad + ambRot !== 0) c.rotate(tf.rotationRad + ambRot);
  if (tf.animScaleX !== 1 || tf.animScaleY !== 1) c.scale(tf.animScaleX, tf.animScaleY);

  if (hasLayers && layerDef) {
    drawLayeredModularAsset(
      c,
      size,
      localTime,
      rigPerf,
      tf.dirX,
      tf.isMoving,
      layerDef,
      (part, partIdx) => {
        const partEntry = cache.get(getAssetLayerCacheKey(p.asset_id, part.role, partIdx));
        return partEntry && partEntry.loaded ? partEntry.img : null;
      },
    );
  } else if (useRig) {
    const variant = p.asset_id.toLowerCase().includes('worker') ? 'worker' : 'engineer';
    drawArticulated25DCharacter(c, size, localTime, rigPerf, tf.dirX, tf.isMoving, variant);
  } else if (cacheEntry && cacheEntry.loaded) {
    const iw = cacheEntry.img.naturalWidth || 200;
    const ih = cacheEntry.img.naturalHeight || 200;
    const aspect = meta?.aspectRatio && meta.aspectRatio > 0 ? meta.aspectRatio : iw > 0 && ih > 0 ? iw / ih : 1;
    const drawW = aspect >= 1 ? size : size * aspect;
    const drawH = aspect >= 1 ? size / aspect : size;
    const grounded = isAssetGroundedRole(meta?.role);
    // Align grounded assets (people, buildings, vehicles, landmarks) to shared baseline y = +size*0.44
    const drawY = grounded ? size * 0.44 - drawH : -drawH / 2;
    const isAliveChar = meta?.role === 'character';
    const breathe = isAliveChar ? 1 + Math.sin(localTime * 2.6) * 0.018 : 1;
    const secBobY =
      !grounded && (activeAction === 'static' || activeAction === 'fade_in')
        ? Math.sin(localTime * 2.2) * size * 0.012
        : 0;
    c.save();
    if (isAliveChar && grounded) {
      c.translate(0, size * 0.44);
      c.scale(1 / Math.sqrt(breathe), breathe);
      c.translate(0, -size * 0.44);
    }
    c.drawImage(cacheEntry.img, -drawW / 2, drawY + secBobY, drawW, drawH);
    c.restore();
    if (depthEnabled && size > 24 && !isAiAsset) {
      draw25DSpecularAura(c, 0, secBobY, size, depthStrength * 0.72, options.camFocalX ?? 0.5);
    }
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
  if (activeAction === 'drill_bore') {
    drawDrillParticles(c, cx, cy, size, tf.dirX, localTime, style);
  } else if (activeAction === 'cheer') {
    c.save();
    c.globalAlpha = finalAlpha;
    drawCheerConfettiBurst(c, cx, cy, size, localTime);
    c.restore();
  }

  return {
    cx,
    cy,
    size,
    alpha: finalAlpha,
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
  options?: {
    H?: number;
    anchorX?: number;
    anchorY?: number;
    localTime?: number;
    enterAt?: number;
    exitAt?: number;
    isLightBg?: boolean;
  },
): void {
  if (!label || alpha <= 0.01) return;
  const enterAt = options?.enterAt ?? 0;
  const localTime = options?.localTime;
  let springScale = 1;
  let visAlpha = alpha;
  if (localTime !== undefined) {
    const elapsed = localTime - enterAt;
    if (elapsed <= 0) return;
    springScale = springPopScale(elapsed, 0.28, 1.12);
    if (options?.exitAt !== undefined && localTime > options.exitAt) {
      const outP = clamp((localTime - options.exitAt) / 0.24, 0, 1);
      springScale *= 1 - outP * 0.25;
      visAlpha *= 1 - outP;
    }
  }
  if (visAlpha <= 0.01 || springScale <= 0.01) return;

  const accent = dotColor || '#F5A623';
  const isSinhala = containsSinhala(label);
  const H = options?.H ?? 1920;

  c.save();
  c.font = `800 ${isSinhala ? 24 : 26}px ${getEffectiveFontFamily(style.fonts.body, label)}`;
  const textWidth = c.measureText(label).width;
  const pillW = Math.min(W - 64, Math.max(108, textWidth + 40));
  const pillH = isSinhala ? 52 : 48;

  const pillCX = clamp(x, 32 + pillW / 2, W - 32 - pillW / 2);
  const pillCY = clamp(y, 44 + pillH / 2, H - 44 - pillH / 2);
  const hasLeader = options?.anchorX !== undefined && options?.anchorY !== undefined;

  c.globalAlpha = visAlpha;

  if (hasLeader) {
    const ax = options!.anchorX!;
    const ay = options!.anchorY!;
    // Closest point on the pill bounding box to the anchor dot
    const edgeX = clamp(ax, pillCX - pillW / 2, pillCX + pillW / 2);
    const edgeY = clamp(ay, pillCY - pillH / 2, pillCY + pillH / 2);

    // Optional dark casing behind golden line over bright white canvases
    if (options?.isLightBg) {
      c.strokeStyle = 'rgba(30, 32, 36, 0.22)';
      c.lineWidth = 6;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(edgeX, edgeY);
      c.stroke();
    }

    c.strokeStyle = accent;
    c.lineWidth = 3.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(ax, ay);
    c.lineTo(edgeX, edgeY);
    c.stroke();

    // Anchor dot
    c.beginPath();
    c.arc(ax, ay, 6.5 * Math.min(1, springScale), 0, Math.PI * 2);
    c.fillStyle = accent;
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = '#1E2024';
    c.stroke();
  }

  // Callout pill with spring pop around pill center
  c.translate(pillCX, pillCY);
  c.scale(springScale, springScale);
  c.shadowColor = 'rgba(0, 0, 0, 0.14)';
  c.shadowBlur = 12;
  c.shadowOffsetY = 4;

  drawRoundedRectPath(c, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
  c.fillStyle = '#FFFFFF';
  c.fill();
  c.shadowColor = 'transparent';
  c.lineWidth = 3;
  c.strokeStyle = '#1E2024';
  c.stroke();

  c.fillStyle = '#111827';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, 0, 1, pillW - 28);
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

function renderDiagramMountainSky(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime: number,
): void {
  const skyGrad = c.createLinearGradient(0, 0, 0, H * 0.72);
  skyGrad.addColorStop(0, '#BAE6FD');
  skyGrad.addColorStop(1, '#EFF6FF');
  c.fillStyle = skyGrad;
  c.fillRect(0, 0, W, H);

  // Subtle pulsing radial sun glow
  const sunX = W * 0.78;
  const sunY = H * 0.22;
  const sunPulse = 1 + Math.sin(localTime * 1.8) * 0.08;
  const sunGlow = c.createRadialGradient(sunX, sunY, 18, sunX, sunY, 220 * sunPulse);
  sunGlow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
  sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
  c.fillStyle = sunGlow;
  c.fillRect(0, 0, W, H);

  c.beginPath();
  c.arc(sunX, sunY, 54, 0, Math.PI * 2);
  c.fillStyle = '#FDE047';
  c.fill();

  // Stroke-free slowly drifting flat white clouds
  const drift1 = ((localTime * 12) % (W + 340)) - 200;
  const drift2 = ((localTime * 7 + W * 0.48) % (W + 340)) - 200;
  drawFlatCloud(c, drift1, H * 0.16, 210, 'rgba(255, 255, 255, 0.92)');
  drawFlatCloud(c, drift2, H * 0.27, 165, 'rgba(255, 255, 255, 0.78)');

  // Distant low-opacity mountain range (no stroke for crisp depth separation)
  c.fillStyle = 'rgba(148, 163, 184, 0.35)';
  c.beginPath();
  c.moveTo(0, H * 0.7);
  c.lineTo(W * 0.2, H * 0.48);
  c.lineTo(W * 0.42, H * 0.58);
  c.lineTo(W * 0.68, H * 0.44);
  c.lineTo(W, H * 0.56);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.closePath();
  c.fill();

  // Main dark-outlined layered mountain silhouette with snow cap & strata lines
  const peakX = W * 0.5;
  const peakY = H * 0.4;
  const baseY = H * 0.71;
  c.fillStyle = '#94A3B8';
  c.strokeStyle = '#1E2024';
  c.lineWidth = 4;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(-20, baseY);
  c.lineTo(W * 0.18, H * 0.52);
  c.lineTo(W * 0.31, H * 0.57);
  c.lineTo(peakX, peakY);
  c.lineTo(W * 0.71, H * 0.56);
  c.lineTo(W * 0.85, H * 0.5);
  c.lineTo(W + 20, baseY);
  c.closePath();
  c.fill();
  c.stroke();

  // Shaded right face for crisp flat-vector dimension
  c.fillStyle = 'rgba(30, 41, 59, 0.16)';
  c.beginPath();
  c.moveTo(peakX, peakY);
  c.lineTo(W * 0.56, H * 0.58);
  c.lineTo(W * 0.71, H * 0.56);
  c.lineTo(W * 0.85, H * 0.5);
  c.lineTo(W + 20, baseY);
  c.lineTo(W * 0.5, baseY);
  c.closePath();
  c.fill();

  // Light internal geological strata lines
  c.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(W * 0.24, H * 0.62);
  c.lineTo(W * 0.42, H * 0.57);
  c.lineTo(W * 0.64, H * 0.63);
  c.moveTo(W * 0.33, H * 0.67);
  c.lineTo(W * 0.55, H * 0.64);
  c.lineTo(W * 0.78, H * 0.67);
  c.stroke();

  // Crisp snow cap on central peak
  c.fillStyle = '#FFFFFF';
  c.strokeStyle = '#1E2024';
  c.lineWidth = 3.5;
  c.beginPath();
  c.moveTo(peakX, peakY);
  c.lineTo(peakX - W * 0.08, peakY + H * 0.075);
  c.lineTo(peakX - W * 0.03, peakY + H * 0.06);
  c.lineTo(peakX + W * 0.01, peakY + H * 0.085);
  c.lineTo(peakX + W * 0.05, peakY + H * 0.06);
  c.lineTo(peakX + W * 0.085, peakY + H * 0.072);
  c.closePath();
  c.fill();
  c.stroke();

  // Clean flat ground strip
  c.fillStyle = '#E2E8F0';
  c.fillRect(0, baseY, W, H - baseY);
  c.fillStyle = '#86EFAC';
  c.fillRect(0, baseY, W, 18);
  c.strokeStyle = '#1E2024';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(0, baseY);
  c.lineTo(W, baseY);
  c.stroke();
}

function renderDiagramSurveyingGrid(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime = 0,
): void {
  c.fillStyle = '#FAFBFD';
  c.fillRect(0, 0, W, H);

  // Subtle cohesive minor graph-paper grid lines every 40px
  c.strokeStyle = '#E2E8F0';
  c.lineWidth = 1;
  for (let gx = 0; gx <= W; gx += 40) {
    c.beginPath();
    c.moveTo(gx, 0);
    c.lineTo(gx, H);
    c.stroke();
  }
  for (let gy = 0; gy <= H; gy += 40) {
    c.beginPath();
    c.moveTo(0, gy);
    c.lineTo(W, gy);
    c.stroke();
  }

  // Major graph-paper grid lines every 160px
  c.strokeStyle = '#CBD5E1';
  c.lineWidth = 2;
  for (let gx = 0; gx <= W; gx += 160) {
    c.beginPath();
    c.moveTo(gx, 0);
    c.lineTo(gx, H);
    c.stroke();
  }
  for (let gy = 0; gy <= H; gy += 160) {
    c.beginPath();
    c.moveTo(0, gy);
    c.lineTo(W, gy);
    c.stroke();
  }

  // Animated subtle drafting crosshairs & timeline calibration marker sweep for secondary grid motion
  const sweepX = ((localTime * 85) % (W + 160)) - 80;
  c.save();
  c.strokeStyle = 'rgba(245, 166, 35, 0.24)';
  c.lineWidth = 2;
  c.setLineDash([12, 16]);
  c.lineDashOffset = -localTime * 28;
  c.beginPath();
  c.moveTo(sweepX, 0);
  c.lineTo(sweepX, H);
  c.stroke();
  c.setLineDash([]);

  for (let gx = 160; gx < W; gx += 320) {
    for (let gy = 160; gy < H; gy += 320) {
      const pulse = 0.28 + 0.22 * Math.sin(localTime * 2.1 + (gx + gy) * 0.01);
      c.strokeStyle = `rgba(30, 32, 36, ${pulse.toFixed(3)})`;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(gx - 8, gy);
      c.lineTo(gx + 8, gy);
      c.moveTo(gx, gy - 8);
      c.lineTo(gx, gy + 8);
      c.stroke();
    }
  }
  c.restore();
}

function renderDiagramTunnelCutaway(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime = 0,
): void {
  // Dark subterranean cutaway strata (#3E3730 -> #26221E)
  const rockGrad = c.createLinearGradient(0, 0, 0, H);
  rockGrad.addColorStop(0, '#3E3730');
  rockGrad.addColorStop(0.5, '#302A24');
  rockGrad.addColorStop(1, '#26221E');
  c.fillStyle = rockGrad;
  c.fillRect(0, 0, W, H);

  // Geological rock strata bands
  const bands = [0.14, 0.28, 0.74, 0.87];
  bands.forEach((by, i) => {
    c.strokeStyle = i % 2 === 0 ? 'rgba(255, 245, 230, 0.08)' : 'rgba(0, 0, 0, 0.24)';
    c.lineWidth = 10;
    c.beginPath();
    c.moveTo(0, H * by);
    c.bezierCurveTo(W * 0.35, H * (by + (i % 2 === 0 ? 0.025 : -0.02)), W * 0.7, H * (by - 0.015), W, H * by);
    c.stroke();
  });

  // Horizontal tunnel corridor cutaway
  const topY = H * 0.38;
  const botY = H * 0.7;
  c.fillStyle = '#1E1B18';
  c.fillRect(0, topY, W, botY - topY);

  c.strokeStyle = '#57534E';
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(0, topY);
  c.lineTo(W, topY);
  c.moveTo(0, botY);
  c.lineTo(W, botY);
  c.stroke();

  // Warm glowing ceiling lamps with subtle soft flicker
  const lampCount = W > H ? 7 : 4;
  for (let i = 0; i < lampCount; i++) {
    const lx = ((i + 0.5) / lampCount) * W;
    const flicker = 0.92 + 0.08 * Math.sin(localTime * 3.1 + i * 2.1);
    const cone = c.createRadialGradient(lx, topY + 12, 6, lx, topY + 110, 175 * flicker);
    cone.addColorStop(0, `rgba(253, 224, 71, ${(0.22 * flicker).toFixed(3)})`);
    cone.addColorStop(1, 'rgba(253, 224, 71, 0)');
    c.fillStyle = cone;
    c.fillRect(lx - 180, topY, 360, botY - topY);

    drawRoundedRectPath(c, lx - 24, topY + 4, 48, 9, 4);
    c.fillStyle = '#FEF08A';
    c.fill();
  }

  // Dashed road/rail track base
  c.fillStyle = '#332E29';
  c.fillRect(0, botY - 22, W, 22);
  c.strokeStyle = '#F5A623';
  c.lineWidth = 4;
  c.setLineDash([28, 22]);
  c.beginPath();
  c.moveTo(0, botY - 11);
  c.lineTo(W, botY - 11);
  c.stroke();
  c.setLineDash([]);
}

function renderDiagramMinimalWhite(c: CanvasRenderingContext2D, W: number, H: number): void {
  c.fillStyle = '#FFFFFF';
  c.fillRect(0, 0, W, H);
}

function renderDiagramComparisonBackdrop(c: CanvasRenderingContext2D, W: number, H: number): void {
  c.fillStyle = '#FFFFFF';
  c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(239, 68, 68, 0.045)';
  c.fillRect(0, 0, W / 2, H);
  c.fillStyle = 'rgba(16, 185, 129, 0.045)';
  c.fillRect(W / 2, 0, W / 2, H);

  c.strokeStyle = '#CBD5E1';
  c.lineWidth = 3;
  c.setLineDash([12, 10]);
  c.beginPath();
  c.moveTo(W / 2, 60);
  c.lineTo(W / 2, H - 60);
  c.stroke();
  c.setLineDash([]);
}

function renderDaylightOutdoorBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime: number,
  isLight: boolean,
): void {
  const skyGrad = c.createLinearGradient(0, 0, 0, H * 0.74);
  if (isLight) {
    skyGrad.addColorStop(0, '#DBEAFE');
    skyGrad.addColorStop(1, '#F8FAFC');
  } else {
    skyGrad.addColorStop(0, '#1E3A5F');
    skyGrad.addColorStop(1, '#3B6E9C');
  }
  c.fillStyle = skyGrad;
  c.fillRect(0, 0, W, H);

  // Soft pulsing sun disc
  const sunX = W * 0.78;
  const sunY = H * 0.21;
  const sunPulse = 1 + Math.sin(localTime * 1.4) * 0.05;
  const sunGlow = c.createRadialGradient(sunX, sunY, 16, sunX, sunY, 190 * sunPulse);
  sunGlow.addColorStop(0, isLight ? 'rgba(253, 224, 71, 0.45)' : 'rgba(253, 224, 71, 0.28)');
  sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
  c.fillStyle = sunGlow;
  c.fillRect(0, 0, W, H);
  c.beginPath();
  c.arc(sunX, sunY, 44, 0, Math.PI * 2);
  c.fillStyle = '#FDE047';
  c.fill();

  // Gently drifting flat clouds (stroke-free for visual calm)
  const drift1 = ((localTime * 11) % (W + 340)) - 190;
  const drift2 = ((localTime * 6.5 + W * 0.46) % (W + 340)) - 190;
  const cloudCol = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(241, 245, 249, 0.26)';
  drawFlatCloud(c, drift1, H * 0.16, 195, cloudCol);
  drawFlatCloud(c, drift2, H * 0.26, 150, cloudCol);

  // Low subtle rolling horizon hills (intentionally calm — NO giant mountain peak)
  const horizonY = H * 0.71;
  c.fillStyle = isLight ? '#CBD5E1' : '#254259';
  c.beginPath();
  c.moveTo(0, horizonY);
  c.quadraticCurveTo(W * 0.28, horizonY - H * 0.055, W * 0.56, horizonY - H * 0.015);
  c.quadraticCurveTo(W * 0.82, horizonY - H * 0.06, W, horizonY - H * 0.02);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.closePath();
  c.fill();

  c.fillStyle = isLight ? '#D9F99D' : '#1E3A2F';
  c.beginPath();
  c.moveTo(0, horizonY + H * 0.01);
  c.quadraticCurveTo(W * 0.36, horizonY - H * 0.02, W * 0.7, horizonY + H * 0.02);
  c.quadraticCurveTo(W * 0.88, horizonY - H * 0.01, W, horizonY + H * 0.01);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.closePath();
  c.fill();

  // Clean flat ground strip
  c.fillStyle = isLight ? '#E2E8F0' : '#172821';
  c.fillRect(0, horizonY + H * 0.03, W, H);
  c.strokeStyle = isLight ? '#94A3B8' : 'rgba(148, 163, 184, 0.35)';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, horizonY + H * 0.03);
  c.lineTo(W, horizonY + H * 0.03);
  c.stroke();
}

function renderOceanHorizonBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime: number,
  isLight: boolean,
): void {
  const horizonY = H * 0.56;
  const skyGrad = c.createLinearGradient(0, 0, 0, horizonY);
  if (isLight) {
    skyGrad.addColorStop(0, '#BAE6FD');
    skyGrad.addColorStop(1, '#F0F9FF');
  } else {
    skyGrad.addColorStop(0, '#102A43');
    skyGrad.addColorStop(1, '#2B6CB0');
  }
  c.fillStyle = skyGrad;
  c.fillRect(0, 0, W, horizonY + 12);

  // Soft horizon sun reflection orb
  const sunX = W * 0.52;
  const sunY = horizonY - H * 0.09;
  const sunGlow = c.createRadialGradient(sunX, sunY, 12, sunX, sunY, 190);
  sunGlow.addColorStop(0, isLight ? 'rgba(253, 224, 71, 0.52)' : 'rgba(251, 191, 36, 0.3)');
  sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
  c.fillStyle = sunGlow;
  c.fillRect(0, 0, W, horizonY + 40);
  c.beginPath();
  c.arc(sunX, sunY, 44, 0, Math.PI * 2);
  c.fillStyle = isLight ? '#FEF08A' : '#FDE68A';
  c.fill();

  // Slowly drifting ocean clouds
  const c1 = ((localTime * 10) % (W + 340)) - 180;
  const c2 = ((localTime * 6 + W * 0.52) % (W + 340)) - 180;
  drawFlatCloud(c, c1, H * 0.17, 190, isLight ? 'rgba(255,255,255,0.86)' : 'rgba(226,232,240,0.22)');
  drawFlatCloud(c, c2, H * 0.28, 150, isLight ? 'rgba(255,255,255,0.72)' : 'rgba(226,232,240,0.16)');

  // Deep-to-near layered sea gradient
  const seaGrad = c.createLinearGradient(0, horizonY, 0, H);
  if (isLight) {
    seaGrad.addColorStop(0, '#60A5FA');
    seaGrad.addColorStop(0.45, '#3B82F6');
    seaGrad.addColorStop(1, '#1D4ED8');
  } else {
    seaGrad.addColorStop(0, '#1E4E79');
    seaGrad.addColorStop(0.5, '#133758');
    seaGrad.addColorStop(1, '#0A2036');
  }
  c.fillStyle = seaGrad;
  c.fillRect(0, horizonY, W, H - horizonY);

  // Subtle vertical horizon sun shimmer bars
  c.fillStyle = 'rgba(255, 251, 235, 0.28)';
  for (let i = 0; i < 5; i++) {
    const wy = horizonY + 18 + i * 24;
    const wWidth = 96 - i * 11 + Math.sin(localTime * 2 + i) * 14;
    drawRoundedRectPath(c, sunX - wWidth / 2, wy, wWidth, 5, 3);
    c.fill();
  }

  // Calm layered sinusoidal wave bands with gentle bobbing motion
  const bands = [
    { frac: 0.08, amp: 8, speed: 0.9, freq: 0.012, col: isLight ? 'rgba(255,255,255,0.16)' : 'rgba(147,197,253,0.14)' },
    { frac: 0.24, amp: 12, speed: 1.25, freq: 0.01, col: isLight ? 'rgba(191,219,254,0.22)' : 'rgba(56,189,248,0.16)' },
    { frac: 0.44, amp: 14, speed: 1.05, freq: 0.008, col: isLight ? 'rgba(255,255,255,0.14)' : 'rgba(186,230,253,0.12)' },
  ];
  bands.forEach((b, idx) => {
    const baseY = horizonY + (H - horizonY) * b.frac;
    c.beginPath();
    c.moveTo(0, baseY);
    for (let x = 0; x <= W; x += 28) {
      const y = baseY + Math.sin(x * b.freq + localTime * b.speed + idx * 1.7) * b.amp;
      c.lineTo(x, y);
    }
    c.strokeStyle = b.col;
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.stroke();
  });

  // Calm horizon line
  c.strokeStyle = isLight ? 'rgba(30, 58, 138, 0.28)' : 'rgba(191, 219, 254, 0.28)';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, horizonY);
  c.lineTo(W, horizonY);
  c.stroke();
}

function renderNightSkyBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime: number,
): void {
  const skyGrad = c.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0, '#0F172A');
  skyGrad.addColorStop(0.62, '#1E293B');
  skyGrad.addColorStop(1, '#111827');
  c.fillStyle = skyGrad;
  c.fillRect(0, 0, W, H);

  // Subtle deterministic twinkling stars
  for (let i = 0; i < 42; i++) {
    const sx = ((i * 197 + 41) % 997) / 997 * W;
    const sy = ((i * 313 + 73) % 613) / 613 * (H * 0.64);
    const r = i % 5 === 0 ? 2.6 : 1.7;
    const twinkle = 0.28 + 0.52 * (0.5 + 0.5 * Math.sin(localTime * (1.2 + (i % 4) * 0.35) + i));
    c.fillStyle = `rgba(248, 250, 252, ${twinkle.toFixed(3)})`;
    c.beginPath();
    c.arc(sx, sy, r, 0, Math.PI * 2);
    c.fill();
  }

  // Crescent moon with soft ambient halo
  const mx = W * 0.78;
  const my = H * 0.2;
  const glow = c.createRadialGradient(mx, my, 18, mx, my, 170);
  glow.addColorStop(0, 'rgba(254, 249, 195, 0.26)');
  glow.addColorStop(1, 'rgba(254, 249, 195, 0)');
  c.fillStyle = glow;
  c.fillRect(mx - 180, my - 180, 360, 360);

  c.fillStyle = '#FEF3C7';
  c.beginPath();
  c.arc(mx, my, 46, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#142038';
  c.beginPath();
  c.arc(mx + 16, my - 10, 42, 0, Math.PI * 2);
  c.fill();

  // Soft muted night horizon strip
  const horizonY = H * 0.72;
  c.fillStyle = '#1E293B';
  c.beginPath();
  c.moveTo(0, horizonY);
  c.quadraticCurveTo(W * 0.3, horizonY - H * 0.03, W * 0.62, horizonY - H * 0.008);
  c.quadraticCurveTo(W * 0.85, horizonY - H * 0.035, W, horizonY);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.closePath();
  c.fill();

  c.fillStyle = '#0F172A';
  c.fillRect(0, horizonY + 14, W, H - horizonY);
  c.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(0, horizonY + 14);
  c.lineTo(W, horizonY + 14);
  c.stroke();
}

function renderSpaceOrbitBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime: number,
): void {
  const grad = c.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.45, Math.max(W, H) * 0.82);
  grad.addColorStop(0, '#1B2541');
  grad.addColorStop(0.55, '#0F172A');
  grad.addColorStop(1, '#050814');
  c.fillStyle = grad;
  c.fillRect(0, 0, W, H);

  // Twinkling cosmic starfield
  for (let i = 0; i < 64; i++) {
    const sx = ((i * 229 + 37) % 991) / 991 * W;
    const sy = ((i * 389 + 53) % 997) / 997 * H;
    const r = i % 7 === 0 ? 2.5 : i % 3 === 0 ? 1.8 : 1.2;
    const twinkle = 0.22 + 0.58 * (0.5 + 0.5 * Math.sin(localTime * (0.9 + (i % 5) * 0.3) + i * 1.3));
    c.fillStyle = i % 9 === 0 ? `rgba(186, 230, 253, ${twinkle.toFixed(3)})` : `rgba(248, 250, 252, ${twinkle.toFixed(3)})`;
    c.beginPath();
    c.arc(sx, sy, r, 0, Math.PI * 2);
    c.fill();
  }

  // Faint elliptical orbital rings
  const cx = W * 0.5;
  const cy = H * 0.48;
  const baseR = Math.min(W, H) * 0.3;
  c.save();
  c.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  c.lineWidth = 2;
  c.setLineDash([10, 12]);
  c.lineDashOffset = -localTime * 14;
  [1.0, 1.38, 1.78].forEach((mult, idx) => {
    c.beginPath();
    c.ellipse(cx, cy, baseR * mult, baseR * mult * 0.48, -0.18 + idx * 0.08, 0, Math.PI * 2);
    c.stroke();
  });
  c.setLineDash([]);
  c.restore();

  // Subtle curved distant planet horizon at bottom
  const planetR = Math.max(W, H) * 0.95;
  const planetCy = H + planetR * 0.86;
  const pGlow = c.createRadialGradient(W * 0.5, H * 0.9, 60, W * 0.5, H * 0.9, Math.max(W, H) * 0.55);
  pGlow.addColorStop(0, 'rgba(56, 189, 248, 0.2)');
  pGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  c.fillStyle = pGlow;
  c.fillRect(0, 0, W, H);

  c.fillStyle = '#1E3A5F';
  c.strokeStyle = 'rgba(125, 211, 252, 0.38)';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(W * 0.5, planetCy, planetR, Math.PI * 1.1, Math.PI * 1.9);
  c.fill();
  c.stroke();
}

function renderCitySkylineBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  localTime: number,
  isLight: boolean,
): void {
  const roadTop = H * 0.69;
  const skyGrad = c.createLinearGradient(0, 0, 0, roadTop);
  if (isLight) {
    skyGrad.addColorStop(0, '#E0F2FE');
    skyGrad.addColorStop(1, '#F8FAFC');
  } else {
    skyGrad.addColorStop(0, '#1E293B');
    skyGrad.addColorStop(1, '#334155');
  }
  c.fillStyle = skyGrad;
  c.fillRect(0, 0, W, H);

  const cloudX = ((localTime * 8 + W * 0.15) % (W + 320)) - 170;
  drawFlatCloud(c, cloudX, H * 0.18, 175, isLight ? 'rgba(255,255,255,0.86)' : 'rgba(203,213,225,0.18)');

  // Muted far skyline silhouettes (no heavy strokes for depth calm)
  const farBuildings = [
    [0.0, 0.11, 0.2], [0.1, 0.09, 0.29], [0.18, 0.12, 0.17], [0.29, 0.1, 0.32],
    [0.38, 0.11, 0.22], [0.48, 0.13, 0.27], [0.6, 0.1, 0.35], [0.69, 0.12, 0.2],
    [0.8, 0.11, 0.28], [0.9, 0.11, 0.19],
  ];
  farBuildings.forEach(([fx, fw, fh]) => {
    const bx = fx * W;
    const bw = fw * W + 2;
    const bh = fh * H;
    c.fillStyle = isLight ? '#CBD5E1' : '#1F2937';
    c.fillRect(bx, roadTop - bh, bw, bh);
  });

  // Closer calm flat-outlined city blocks with subtle windows
  const nearBuildings = [
    [0.04, 0.12, 0.14], [0.2, 0.11, 0.22], [0.36, 0.1, 0.16],
    [0.54, 0.12, 0.2], [0.71, 0.11, 0.15], [0.85, 0.11, 0.19],
  ];
  nearBuildings.forEach(([nx, nw, nh], idx) => {
    const bx = nx * W;
    const bw = nw * W;
    const bh = nh * H;
    c.fillStyle = isLight ? '#E2E8F0' : '#2D3748';
    c.strokeStyle = isLight ? '#64748B' : 'rgba(148, 163, 184, 0.35)';
    c.lineWidth = 2.5;
    c.fillRect(bx, roadTop - bh, bw, bh);
    c.strokeRect(bx, roadTop - bh, bw, bh);

    // Subtle soft window grid
    const cols = 3;
    const rows = Math.max(2, Math.floor(bh / 48));
    c.fillStyle = isLight ? 'rgba(255,255,255,0.68)' : 'rgba(253, 224, 71, 0.26)';
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if ((r + col + idx) % 4 === 0) continue;
        const wx = bx + 12 + col * ((bw - 24) / cols);
        const wy = roadTop - bh + 16 + r * 36;
        if (wy + 16 < roadTop - 8) {
          c.fillRect(wx, wy, Math.max(8, (bw - 44) / cols), 14);
        }
      }
    }
  });

  // Sidewalk & calm asphalt road strip
  c.fillStyle = isLight ? '#CBD5E1' : '#334155';
  c.fillRect(0, roadTop, W, 16);
  c.fillStyle = isLight ? '#475569' : '#111827';
  c.fillRect(0, roadTop + 16, W, H - roadTop - 16);

  c.strokeStyle = isLight ? 'rgba(248, 250, 252, 0.65)' : 'rgba(245, 166, 35, 0.55)';
  c.lineWidth = 4;
  c.setLineDash([28, 24]);
  c.beginPath();
  c.moveTo(0, roadTop + 56);
  c.lineTo(W, roadTop + 56);
  c.stroke();
  c.setLineDash([]);
}

function renderInteriorRoomBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  isLight: boolean,
): void {
  const floorY = H * 0.7;

  // Calm painted wall
  c.fillStyle = isLight ? '#F5F3EE' : '#1E2430';
  c.fillRect(0, 0, W, floorY);

  // Subtle vertical wainscoting panel lines
  c.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.08)';
  c.lineWidth = 2;
  for (let x = W * 0.12; x < W; x += W * 0.24) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, floorY - 22);
    c.stroke();
  }

  // Framed window with soft diagonal daylight beam
  const winW = Math.min(W * 0.24, 240);
  const winH = Math.min(H * 0.22, 260);
  const winX = W * 0.66;
  const winY = H * 0.2;

  c.fillStyle = isLight ? '#DBEAFE' : '#253852';
  c.strokeStyle = isLight ? '#94A3B8' : '#475569';
  c.lineWidth = 4;
  drawRoundedRectPath(c, winX, winY, winW, winH, 8);
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(winX + winW / 2, winY);
  c.lineTo(winX + winW / 2, winY + winH);
  c.moveTo(winX, winY + winH / 2);
  c.lineTo(winX + winW, winY + winH / 2);
  c.stroke();

  // Soft angled daylight shaft from window
  c.fillStyle = isLight ? 'rgba(255, 251, 235, 0.35)' : 'rgba(147, 197, 253, 0.07)';
  c.beginPath();
  c.moveTo(winX, winY + winH);
  c.lineTo(winX + winW, winY + winH);
  c.lineTo(winX + winW - 40, floorY + 80);
  c.lineTo(winX - 180, floorY + 80);
  c.closePath();
  c.fill();

  // Subtle floating wall shelf on left
  c.fillStyle = isLight ? '#CBD5E1' : '#334155';
  drawRoundedRectPath(c, W * 0.1, H * 0.34, Math.min(W * 0.22, 220), 10, 4);
  c.fill();

  // Baseboard molding + clean floor plane
  c.fillStyle = isLight ? '#E2E8F0' : '#28303E';
  c.fillRect(0, floorY - 22, W, 22);
  c.fillStyle = isLight ? '#E7E1D6' : '#141922';
  c.fillRect(0, floorY, W, H - floorY);
  c.strokeStyle = isLight ? '#94A3B8' : 'rgba(148, 163, 184, 0.32)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(0, floorY);
  c.lineTo(W, floorY);
  c.stroke();
}

function drawCoverImage(
  c: CanvasRenderingContext2D,
  img: HTMLImageElement,
  W: number,
  H: number,
  kenBurnsProgress = 0,
): void {
  const iw = img.naturalWidth || W;
  const ih = img.naturalHeight || H;
  const driftZoom = 1 + 0.06 * clamp(kenBurnsProgress, 0, 1);
  const scale = Math.max(W / iw, H / ih) * driftZoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (W - dw) / 2 + Math.sin(kenBurnsProgress * Math.PI) * W * 0.012;
  const dy = (H - dh) / 2;
  c.drawImage(img, dx, dy, dw, dh);
}

function renderSceneBackground(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  theme: ResolvedBackgroundTheme,
  localTime: number,
  isDiagramStyle = false,
  customBgEntry?: SvgCacheEntry,
  bgImageEntry?: SvgCacheEntry,
  duration = 5.0,
): void {
  c.save();
  if (bgImageEntry && bgImageEntry.loaded) {
    c.fillStyle = '#0F172A';
    c.fillRect(0, 0, W, H);
    drawCoverImage(c, bgImageEntry.img, W, H, clamp(localTime / Math.max(0.5, duration), 0, 1));
    // Soft atmospheric vignette & readability scrim so 2.5D actors pop cleanly over photos
    const vig = c.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.22, W / 2, H / 2, Math.max(W, H) * 0.72);
    vig.addColorStop(0, 'rgba(15, 23, 42, 0.14)');
    vig.addColorStop(1, 'rgba(15, 23, 42, 0.56)');
    c.fillStyle = vig;
    c.fillRect(0, 0, W, H);
    c.restore();
    return;
  }

  if (customBgEntry && customBgEntry.loaded) {
    c.fillStyle = isDiagramStyle ? '#FFFFFF' : style.palette.background;
    c.fillRect(0, 0, W, H);
    drawCoverImage(c, customBgEntry.img, W, H);
    c.restore();
    return;
  }

  if (isDiagramStyle) {
    switch (theme) {
      case 'mountain_sky':
        renderDiagramMountainSky(c, W, H, localTime);
        break;
      case 'daylight_outdoor':
        renderDaylightOutdoorBackground(c, W, H, localTime, true);
        break;
      case 'ocean_horizon':
        renderOceanHorizonBackground(c, W, H, localTime, true);
        break;
      case 'night_sky':
        renderNightSkyBackground(c, W, H, localTime);
        break;
      case 'space_orbit':
        renderSpaceOrbitBackground(c, W, H, localTime);
        break;
      case 'city_skyline':
        renderCitySkylineBackground(c, W, H, localTime, true);
        break;
      case 'interior_room':
        renderInteriorRoomBackground(c, W, H, true);
        break;
      case 'tunnel_rock':
        renderDiagramTunnelCutaway(c, W, H, localTime);
        break;
      case 'graph_paper':
        renderDiagramSurveyingGrid(c, W, H, localTime);
        break;
      case 'comparison_backdrop':
        renderDiagramComparisonBackdrop(c, W, H);
        break;
      case 'minimal_white':
      case 'clean_studio':
      default:
        renderDiagramMinimalWhite(c, W, H);
        break;
    }
    c.restore();
    return;
  }

  c.fillStyle = style.palette.background;
  c.fillRect(0, 0, W, H);
  switch (theme) {
    case 'mountain_sky':
      renderMountainSkyBackground(c, W, H, style, localTime);
      break;
    case 'daylight_outdoor':
      renderDaylightOutdoorBackground(c, W, H, localTime, false);
      break;
    case 'ocean_horizon':
      renderOceanHorizonBackground(c, W, H, localTime, false);
      break;
    case 'night_sky':
      renderNightSkyBackground(c, W, H, localTime);
      break;
    case 'space_orbit':
      renderSpaceOrbitBackground(c, W, H, localTime);
      break;
    case 'city_skyline':
      renderCitySkylineBackground(c, W, H, localTime, false);
      break;
    case 'interior_room':
      renderInteriorRoomBackground(c, W, H, false);
      break;
    case 'tunnel_rock':
      renderTunnelRockBackground(c, W, H, style);
      break;
    case 'graph_paper':
      renderSurveyingGridBackground(c, W, H, style);
      break;
    case 'minimal_white':
      renderDiagramMinimalWhite(c, W, H);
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
  assetLayers?: Record<string, LayeredAssetDefinition>,
  assetMeta?: Record<string, AssetVisualMeta>,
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

  const results = scene.placements.map((p, idx) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration, null, {
      perf: resolveActiveScriptPerformance(p, idx, scene, localTime, duration),
      assetLayers,
      assetMeta,
    }),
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
  assetLayers?: Record<string, LayeredAssetDefinition>,
  assetMeta?: Record<string, AssetVisualMeta>,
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

  const results = placements.map((p, idx) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration, null, {
      perf: resolveActiveScriptPerformance(p, idx, scene, localTime, duration),
      assetLayers,
      assetMeta,
    }),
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
  assetLayers?: Record<string, LayeredAssetDefinition>,
  assetMeta?: Record<string, AssetVisualMeta>,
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
    return drawPlacementAsset(c, W, H, style, cache, p, localTime, duration, override, {
      perf: resolveActiveScriptPerformance(p, idx, scene, localTime, duration),
      assetLayers,
      assetMeta,
    });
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
  assetLayers?: Record<string, LayeredAssetDefinition>,
  assetMeta?: Record<string, AssetVisualMeta>,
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

  const results = scene.placements.map((p, idx) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration, null, {
      perf: resolveActiveScriptPerformance(p, idx, scene, localTime, duration),
      assetLayers,
      assetMeta,
    }),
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
  assetLayers?: Record<string, LayeredAssetDefinition>,
  assetMeta?: Record<string, AssetVisualMeta>,
): void {
  const pal = style.palette;
  const enter = easeOutCubic(localTime / 0.45);
  drawHeadingBlock(c, W, style, scene.heading, scene.subtext, 140, enter);

  const results = scene.placements.map((p, idx) =>
    drawPlacementAsset(c, W, H, style, cache, p, localTime, duration, null, {
      perf: resolveActiveScriptPerformance(p, idx, scene, localTime, duration),
      assetLayers,
      assetMeta,
    }),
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

function isLightBackgroundTheme(
  theme: ResolvedBackgroundTheme,
  style: StyleConfig,
  isDiagramStyle: boolean,
): boolean {
  if (theme === 'minimal_white') return true;
  if (theme === 'tunnel_rock' || theme === 'night_sky' || theme === 'space_orbit') return false;
  if (isDiagramStyle) {
    return true;
  }
  const bg = String(style.palette.background || '').toLowerCase();
  return bg === '#ffffff' || bg === '#fefefc' || bg === '#f8fafc';
}

function isLightCaptionBottom(
  theme: ResolvedBackgroundTheme,
  style: StyleConfig,
  isDiagramStyle: boolean,
): boolean {
  if (theme === 'ocean_horizon' || theme === 'city_skyline') return false;
  return isLightBackgroundTheme(theme, style, isDiagramStyle);
}

function renderKineticMinimalCaptions(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  narration: string,
  localTime: number,
  duration: number,
  isLightBg: boolean,
  wordTimings?: WordTiming[],
  highlightColor?: string,
): void {
  const words = splitCaptionWords(narration);
  if (words.length === 0) return;

  const metrics = getAspectSafeMetrics(W, H);
  const isSinhala = containsSinhala(narration);
  const fontFamily = getEffectiveFontFamily(style.fonts.body, narration);
  let fontSize = metrics.isLandscape
    ? isSinhala ? 42 : 50
    : isSinhala ? 44 : 52;

  const activeWordIdx = getActiveWordIndexWithTimings(words, localTime, duration, wordTimings);

  // Group intact words into balanced 2-4 word phrases
  const phrases = chunkKineticCaptionPhrases(words, 4);
  let globalIdx = 0;
  let activePhraseWords: Array<{ word: string; idx: number }> = [];
  for (const phrase of phrases) {
    const mapped = phrase.map((w) => ({ word: w, idx: globalIdx++ }));
    if (mapped.some((it) => it.idx === activeWordIdx)) {
      activePhraseWords = mapped;
      break;
    }
  }
  if (activePhraseWords.length === 0) return;

  // Compute smooth phrase entrance fade & slide transition synced to audio/word pacing
  const firstWordIdx = activePhraseWords[0].idx;
  let phraseStartSec = 0;
  if (wordTimings && wordTimings.length === words.length) {
    phraseStartSec = wordTimings[firstWordIdx]?.start ?? 0;
  } else {
    const weights = words.map((w) => Math.max(2, Array.from(w.replace(/[\s.,!?;:"'()[\]{}।]/g, '')).length + 1));
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    const prefixW = weights.slice(0, firstWordIdx).reduce((a, b) => a + b, 0);
    phraseStartSec = (prefixW / totalW) * Math.max(0.4, duration * 0.94);
  }
  const phraseElapsed = Math.max(0, localTime - phraseStartSec);
  const phraseEnter = easeOutCubic(clamp(phraseElapsed / 0.18, 0, 1));
  const sceneExitFade =
    duration > 0.6 && localTime > duration - 0.18
      ? clamp((duration - localTime) / 0.18, 0, 1)
      : 1;
  const captionAlpha = clamp(phraseEnter * sceneExitFade, 0.15, 1);
  const slideY = (1 - phraseEnter) * 14;

  c.save();
  c.globalAlpha = captionAlpha;
  c.font = `800 ${fontSize}px ${fontFamily}`;
  const spaceW = c.measureText(' ').width * (isSinhala ? 1.48 : 1.42);
  const measurePhrase = () =>
    activePhraseWords.reduce((sum, it, i) => sum + c.measureText(it.word).width + (i > 0 ? spaceW : 0), 0);

  let totalW = measurePhrase();
  if (totalW > metrics.captionMaxWidth) {
    fontSize = Math.max(26, Math.floor(fontSize * (metrics.captionMaxWidth / totalW)));
    c.font = `800 ${fontSize}px ${fontFamily}`;
    totalW = measurePhrase();
  }

  // Centered around ~85% canvas height with smooth slide-up entrance (no bulky caption box!)
  const centerY = H - metrics.captionBottomMargin - fontSize * 0.6 + slideY;
  let cursorX = (W - totalW) / 2;

  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';

  const baseFill = isLightBg ? '#111827' : '#FFFFFF';
  const haloStroke = isLightBg ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.92)';

  activePhraseWords.forEach((item, i) => {
    const w = c.measureText(item.word).width;
    const cx = cursorX + w / 2;
    const isActive = item.idx === activeWordIdx;

    c.save();
    c.translate(cx, centerY);
    if (isActive) c.scale(1.06, 1.06);

    c.lineWidth = isLightBg ? 8 : 10;
    c.strokeStyle = haloStroke;
    if (!isLightBg) {
      c.shadowColor = 'rgba(0, 0, 0, 0.5)';
      c.shadowBlur = 10;
      c.shadowOffsetY = 3;
    }
    c.strokeText(item.word, 0, 0);
    c.shadowColor = 'transparent';
    c.fillStyle = isActive ? (highlightColor || (isLightBg ? '#DC2626' : '#FF453A')) : baseFill;
    c.fillText(item.word, 0, 0);
    c.restore();

    cursorX += w + (i < activePhraseWords.length - 1 ? spaceW : 0);
  });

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
  options?: {
    mode?: 'boxed' | 'kinetic_minimal';
    isLightBg?: boolean;
    wordTimings?: WordTiming[];
    highlightColor?: string;
  },
): void {
  if (options?.mode === 'kinetic_minimal') {
    renderKineticMinimalCaptions(
      c,
      W,
      H,
      style,
      narration,
      localTime,
      duration,
      Boolean(options.isLightBg),
      options.wordTimings,
      options.highlightColor,
    );
    return;
  }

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

  const activeWordIdx = getActiveWordIndexWithTimings(
    words,
    localTime,
    duration,
    options?.wordTimings,
  );

  const boxEnter = easeOutCubic(clamp(localTime / 0.22, 0, 1));
  const boxExit =
    duration > 0.6 && localTime > duration - 0.18
      ? clamp((duration - localTime) / 0.18, 0, 1)
      : 1;
  c.save();
  c.globalAlpha = clamp(boxEnter * boxExit, 0.2, 1);
  c.translate(0, (1 - boxEnter) * 12);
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
      const activeColor = options?.highlightColor || pal.secondary;
      if (isActive) {
        drawRoundedRectPath(
          c,
          cursorX - 8,
          centerY - fontSize * (isSinhala ? 0.68 : 0.62),
          item.width + 16,
          fontSize * (isSinhala ? 1.36 : 1.24),
          12,
        );
        c.fillStyle = hexToRgba(activeColor, 0.19);
        c.fill();
      }

      c.fillStyle = isActive ? activeColor : pal.text_primary;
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

function renderDiagramOverlays(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  style: StyleConfig,
  overlays: DiagramOverlay[] | undefined,
  localTime: number,
  isLightBg: boolean,
): void {
  if (!overlays || overlays.length === 0) return;
  const metrics = getAspectSafeMetrics(W, H);
  const toStage = (nx: number, ny: number) => mapPlacementToStage(nx, ny, metrics);

  for (const ov of overlays) {
    const elapsed = localTime - (ov.enter_at ?? 0);
    if (elapsed <= 0) continue;
    const drawDur = Math.max(0.1, ov.duration ?? 0.5);
    const p = easeOutCubic(clamp(elapsed / drawDur, 0, 1));
    let alpha = 1;
    if (ov.exit_at !== undefined && localTime > ov.exit_at) {
      alpha = clamp(1 - (localTime - ov.exit_at) / 0.25, 0, 1);
    }
    if (alpha <= 0.01) continue;

    const pt1 = toStage(ov.x1, ov.y1);
    const pt2 = ov.x2 !== undefined && ov.y2 !== undefined ? toStage(ov.x2, ov.y2) : pt1;
    const color = ov.color || '#F5A623';
    const sw = ov.stroke_width ?? 4;

    c.save();
    c.globalAlpha = alpha;
    c.lineCap = 'round';
    c.lineJoin = 'round';

    if (ov.kind === 'dashed_beam') {
      const cx = pt1.x + (pt2.x - pt1.x) * p;
      const cy = pt1.y + (pt2.y - pt1.y) * p;
      c.strokeStyle = hexToRgba(color, 0.28);
      c.lineWidth = sw * 2.8;
      c.beginPath();
      c.moveTo(pt1.x, pt1.y);
      c.lineTo(cx, cy);
      c.stroke();

      c.strokeStyle = color;
      c.lineWidth = sw;
      c.setLineDash(ov.dash ?? [18, 12]);
      c.lineDashOffset = -localTime * 68;
      c.beginPath();
      c.moveTo(pt1.x, pt1.y);
      c.lineTo(cx, cy);
      c.stroke();
      c.setLineDash([]);

      // Glowing tip dot
      c.fillStyle = color;
      c.beginPath();
      c.arc(cx, cy, sw * 1.9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(cx, cy, sw * 0.85, 0, Math.PI * 2);
      c.fill();
    } else if (ov.kind === 'dimension_bar') {
      const mx = (pt1.x + pt2.x) / 2;
      const my = (pt1.y + pt2.y) / 2;
      const lx = mx + (pt1.x - mx) * p;
      const ly = my + (pt1.y - my) * p;
      const rx = mx + (pt2.x - mx) * p;
      const ry = my + (pt2.y - my) * p;
      const dx = pt2.x - pt1.x;
      const dy = pt2.y - pt1.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const cap = 16;

      c.strokeStyle = color;
      c.lineWidth = sw;
      c.beginPath();
      c.moveTo(lx, ly);
      c.lineTo(rx, ry);
      // Symmetrical end brackets |----|
      c.moveTo(lx - nx * cap, ly - ny * cap);
      c.lineTo(lx + nx * cap, ly + ny * cap);
      c.moveTo(rx - nx * cap, ry - ny * cap);
      c.lineTo(rx + nx * cap, ry + ny * cap);
      c.stroke();

      if (ov.label && p > 0.2) {
        const pop = springPopScale(elapsed - 0.1, 0.26, 1.1);
        c.font = `800 ${containsSinhala(ov.label) ? 22 : 24}px ${getEffectiveFontFamily(style.fonts.body, ov.label)}`;
        const lw = c.measureText(ov.label).width + 30;
        const lh = 40;
        c.save();
        c.translate(mx, my);
        c.scale(pop, pop);
        drawRoundedRectPath(c, -lw / 2, -lh / 2, lw, lh, lh / 2);
        c.fillStyle = '#FFFFFF';
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = '#F5A623';
        c.stroke();
        c.fillStyle = '#111827';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(ov.label, 0, 1);
        c.restore();
      }
    } else if (ov.kind === 'progress_mask') {
      const dx = pt2.x - pt1.x;
      const dy = pt2.y - pt1.y;
      const totalLen = Math.max(10, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      const trackH = Math.max(12, ov.stroke_width ?? 18);

      c.translate(pt1.x, pt1.y);
      c.rotate(angle);
      // Background track tube
      drawRoundedRectPath(c, 0, -trackH / 2, totalLen, trackH, trackH / 2);
      c.fillStyle = isLightBg ? 'rgba(17, 24, 39, 0.12)' : 'rgba(255, 255, 255, 0.14)';
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = '#1E2024';
      c.stroke();

      // Clipped growing progress fill
      c.save();
      drawRoundedRectPath(c, 0, -trackH / 2, totalLen, trackH, trackH / 2);
      c.clip();
      const fillW = totalLen * p;
      c.fillStyle = color;
      c.fillRect(0, -trackH / 2, fillW, trackH);
      c.restore();

      if (ov.label) {
        c.font = `800 20px ${getEffectiveFontFamily(style.fonts.body, ov.label)}`;
        c.textAlign = 'center';
        c.textBaseline = 'bottom';
        c.lineWidth = 5;
        c.strokeStyle = isLightBg ? 'rgba(255,255,255,0.9)' : 'rgba(24,20,17,0.9)';
        c.strokeText(ov.label, totalLen / 2, -trackH / 2 - 8);
        c.fillStyle = isLightBg ? '#111827' : '#FEF08A';
        c.fillText(ov.label, totalLen / 2, -trackH / 2 - 8);
      }
    } else if (ov.kind === 'angle_arc') {
      const r = (ov.radius ?? 0.09) * Math.min(W, H);
      const startDeg = ov.start_angle_deg ?? -25;
      const endDeg = ov.end_angle_deg ?? 10;
      const startRad = (startDeg * Math.PI) / 180;
      const endRad = ((startDeg + (endDeg - startDeg) * p) * Math.PI) / 180;

      // Baseline reference rays
      c.strokeStyle = isLightBg ? 'rgba(30, 32, 36, 0.35)' : 'rgba(255, 255, 255, 0.35)';
      c.lineWidth = 2.5;
      c.setLineDash([8, 8]);
      c.beginPath();
      c.moveTo(pt1.x, pt1.y);
      c.lineTo(pt1.x + Math.cos(startRad) * r * 1.18, pt1.y + Math.sin(startRad) * r * 1.18);
      c.moveTo(pt1.x, pt1.y);
      c.lineTo(pt1.x + Math.cos(endRad) * r * 1.18, pt1.y + Math.sin(endRad) * r * 1.18);
      c.stroke();
      c.setLineDash([]);

      // Sweeping arc
      c.strokeStyle = color;
      c.lineWidth = 5;
      c.beginPath();
      c.arc(pt1.x, pt1.y, r, startRad, endRad, endDeg < startDeg);
      c.stroke();

      if (ov.label) {
        const midRad = (startRad + endRad) / 2;
        const bx = pt1.x + Math.cos(midRad) * (r + 36);
        const by = pt1.y + Math.sin(midRad) * (r + 36);
        c.font = `800 22px ${getEffectiveFontFamily(style.fonts.body, ov.label)}`;
        const lw = c.measureText(ov.label).width + 24;
        drawRoundedRectPath(c, bx - lw / 2, by - 18, lw, 36, 18);
        c.fillStyle = '#1F2429';
        c.fill();
        c.lineWidth = 2.5;
        c.strokeStyle = color;
        c.stroke();
        c.fillStyle = '#FEF08A';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(ov.label, bx, by + 1);
      }
    } else if (ov.kind === 'target_reticle') {
      const baseR = (ov.radius ?? 0.055) * Math.min(W, H);
      const r = baseR * (1.35 - 0.35 * p) * (1 + Math.sin(localTime * 5) * 0.04);
      c.strokeStyle = color;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(pt1.x, pt1.y, r, 0, Math.PI * 2);
      c.stroke();

      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(pt1.x, pt1.y, r * 0.56, 0, Math.PI * 2);
      c.stroke();

      const tick = r * 1.28;
      c.beginPath();
      c.moveTo(pt1.x - tick, pt1.y);
      c.lineTo(pt1.x - r * 0.7, pt1.y);
      c.moveTo(pt1.x + r * 0.7, pt1.y);
      c.lineTo(pt1.x + tick, pt1.y);
      c.moveTo(pt1.x, pt1.y - tick);
      c.lineTo(pt1.x, pt1.y - r * 0.7);
      c.moveTo(pt1.x, pt1.y + r * 0.7);
      c.lineTo(pt1.x, pt1.y + tick);
      c.stroke();
    } else if (ov.kind === 'status_check' || ov.kind === 'status_error') {
      const pop = springPopScale(elapsed, 0.3, 1.18);
      const r = (ov.radius ?? 0.048) * Math.min(W, H);
      const badgeColor = ov.kind === 'status_check' ? ov.color || '#10B981' : ov.color || '#DC2626';
      c.translate(pt1.x, pt1.y);
      c.scale(pop, pop);
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fillStyle = badgeColor;
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = '#1E2024';
      c.stroke();

      c.strokeStyle = '#FFFFFF';
      c.lineWidth = Math.max(5, r * 0.16);
      c.beginPath();
      if (ov.kind === 'status_check') {
        c.moveTo(-r * 0.38, r * 0.04);
        c.lineTo(-r * 0.1, r * 0.32);
        c.lineTo(r * 0.4, -r * 0.28);
      } else {
        c.moveTo(-r * 0.3, -r * 0.3);
        c.lineTo(r * 0.3, r * 0.3);
        c.moveTo(r * 0.3, -r * 0.3);
        c.lineTo(-r * 0.3, r * 0.3);
      }
      c.stroke();
    } else if (ov.kind === 'xray_loupe') {
      const pop = springPopScale(elapsed, 0.34, 1.12);
      const r = (ov.radius ?? 0.145) * Math.min(W, H);
      c.translate(pt1.x, pt1.y);
      c.scale(pop, pop);

      // Soft cutaway drop shadow
      c.shadowColor = 'rgba(0, 0, 0, 0.34)';
      c.shadowBlur = 22;
      c.shadowOffsetY = 8;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fillStyle = '#26221E';
      c.fill();
      c.shadowColor = 'transparent';

      // Inner geological strata rings & opposing bore arrows inside lens
      c.save();
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.clip();

      c.strokeStyle = 'rgba(245, 166, 35, 0.22)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      c.stroke();

      c.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(-r, -r * 0.22);
      c.quadraticCurveTo(0, -r * 0.36, r, -r * 0.18);
      c.moveTo(-r, r * 0.34);
      c.quadraticCurveTo(0, r * 0.2, r, r * 0.38);
      c.stroke();

      // Dashed internal alignment corridor + opposing arrows
      const arrowProg = clamp(p * 1.15, 0, 1);
      c.strokeStyle = color;
      c.lineWidth = 4;
      c.setLineDash([10, 8]);
      c.lineDashOffset = -localTime * 42;
      c.beginPath();
      c.moveTo(-r * 0.78, 0);
      c.lineTo(r * 0.78, 0);
      c.stroke();
      c.setLineDash([]);

      // Left & right inward arrows
      const leftX = -r * (0.72 - 0.32 * arrowProg);
      const rightX = r * (0.72 - 0.32 * arrowProg);
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(leftX + 12, 0);
      c.lineTo(leftX - 8, -10);
      c.lineTo(leftX - 8, 10);
      c.closePath();
      c.fill();

      c.beginPath();
      c.moveTo(rightX - 12, 0);
      c.lineTo(rightX + 8, -10);
      c.lineTo(rightX + 8, 10);
      c.closePath();
      c.fill();

      // Central mystery / focus marker
      const badgeLabel = ov.label || '?';
      c.fillStyle = '#FEF08A';
      c.font = `900 ${Math.round(r * 0.34)}px ${getEffectiveFontFamily(style.fonts.heading, badgeLabel)}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(badgeLabel, 0, 2);
      c.restore();

      // Outer golden & dark-ink magnifying bezel
      c.lineWidth = 7;
      c.strokeStyle = '#1E2024';
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();

      c.lineWidth = 3.5;
      c.strokeStyle = color;
      c.beginPath();
      c.arc(0, 0, r - 4, 0, Math.PI * 2);
      c.stroke();
    } else if (ov.kind === 'error_bars') {
      const spanX = Math.max(120, Math.abs(pt2.x - pt1.x) || W * 0.42);
      const baseLeft = Math.min(pt1.x, pt2.x);
      const baseBottomY = Math.max(pt1.y, pt2.y);
      const maxBarH = (ov.radius ?? 0.14) * H;
      const barCount = 5;
      const gap = spanX * 0.055;
      const barW = (spanX - gap * (barCount - 1)) / barCount;
      const barColor = color || '#EF4444';

      // Baseline axis
      c.strokeStyle = isLightBg ? '#1E2024' : '#F8FAFC';
      c.lineWidth = 3.5;
      c.beginPath();
      c.moveTo(baseLeft - 14, baseBottomY);
      c.lineTo(baseLeft + spanX + 14, baseBottomY);
      c.stroke();

      const peakPoints: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < barCount; i++) {
        const localP = clamp((p * 1.35 - i * 0.12) / 0.55, 0, 1);
        const easedBar = easeOutCubic(localP);
        const ratio = Math.pow((i + 1) / barCount, 1.35);
        const h = Math.max(6, maxBarH * ratio * easedBar);
        const bx = baseLeft + i * (barW + gap);
        const by = baseBottomY - h;
        peakPoints.push({ x: bx + barW / 2, y: by });

        drawRoundedRectPath(c, bx, by, barW, h, 6);
        c.fillStyle = barColor;
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = '#1E2024';
        c.stroke();
      }

      // Exponential deviation curve connecting bar tops
      if (peakPoints.length >= 2) {
        c.strokeStyle = '#DC2626';
        c.lineWidth = 4;
        c.beginPath();
        peakPoints.forEach((pt, idx) => {
          if (idx === 0) c.moveTo(pt.x, pt.y - 10);
          else c.lineTo(pt.x, pt.y - 10);
        });
        c.stroke();
      }

      if (ov.label && p > 0.35) {
        const lastPt = peakPoints[peakPoints.length - 1];
        c.font = `800 21px ${getEffectiveFontFamily(style.fonts.body, ov.label)}`;
        const lw = c.measureText(ov.label).width + 26;
        drawRoundedRectPath(c, lastPt.x - lw / 2, lastPt.y - 54, lw, 34, 17);
        c.fillStyle = '#1F2429';
        c.fill();
        c.lineWidth = 2.5;
        c.strokeStyle = '#EF4444';
        c.stroke();
        c.fillStyle = '#FCA5A5';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(ov.label, lastPt.x, lastPt.y - 36);
      }
    }

    c.restore();
  }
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
  isLightBg = false,
  cam?: { translateX: number; translateY: number; focalX: number },
  assetLayers?: Record<string, LayeredAssetDefinition>,
  assetMeta?: Record<string, AssetVisualMeta>,
): void {
  const layerOrder = { background: 0, midground: 1, foreground: 2 };
  const indexed = scene.placements.map((p, idx) => ({ p, idx }));
  const sorted = [...indexed].sort(
    (a, b) => layerOrder[a.p.layer ?? 'midground'] - layerOrder[b.p.layer ?? 'midground'],
  );

  const enable3DDepth = scene.enable_3d_depth !== false;
  const results: PlacementRenderResult[] = new Array(scene.placements.length);
  for (const item of sorted) {
    const perf = resolveActiveScriptPerformance(item.p, item.idx, scene, localTime, duration);
    const parallaxFactor = getLayerParallaxFactor(item.p.layer);
    const parallaxOffsetX = cam ? (parallaxFactor - 1) * -cam.translateX * 0.28 : 0;
    const parallaxOffsetY = cam ? (parallaxFactor - 1) * -cam.translateY * 0.16 : 0;
    results[item.idx] = drawPlacementAsset(
      c,
      W,
      H,
      style,
      cache,
      item.p,
      localTime,
      duration,
      null,
      {
        perf,
        enable3DDepth,
        isLightBg,
        camFocalX: cam?.focalX ?? 0.5,
        parallaxOffsetX,
        parallaxOffsetY,
        assetLayers,
        assetMeta,
      },
    );
  }

  renderSceneLaserBeams(c, W, H, style, scene.placements, results, localTime);
  renderDiagramOverlays(c, W, H, style, scene.overlays, localTime, isLightBg);

  // Leader-line callout pills (anchor dot + line + spring-popped pill)
  scene.placements.forEach((p, idx) => {
    const res = results[idx];
    if (!p.label || !res || res.alpha <= 0.01) return;
    const anchorOff = p.anchor_offset ?? [0, -0.35];
    const pillOff = p.pill_offset ?? [0, -96];
    const anchorX = res.cx + anchorOff[0] * res.size;
    const anchorY = res.cy + anchorOff[1] * res.size;
    const pillX = anchorX + pillOff[0];
    const pillY = anchorY + pillOff[1];
    const accent = p.callout_color || (idx === 0 ? '#F5A623' : idx % 2 === 1 ? '#F5A623' : '#10B981');

    drawCalloutPill(c, W, style, p.label, pillX, pillY, res.alpha, accent, {
      H,
      anchorX,
      anchorY,
      localTime,
      enterAt: p.enter_at ?? 0,
      exitAt: p.exit_at,
      isLightBg,
    });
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
  // Keep top canvas clean and open unless show_heading_overlay === true
  if (scene.show_heading_overlay !== true) return;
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
  isDiagramStyle = false,
  assetLayers?: Record<string, LayeredAssetDefinition>,
  assetMeta?: Record<string, AssetVisualMeta>,
): void {
  const styleId: StyleId = isDiagramStyle ? 'diagram_explainer' : 'clean_vector';
  const bgState = resolveActiveBackgroundCue(scene, localTime, duration, styleId);
  const bgTheme = bgState.currentTheme;
  const isLightBg = isLightBackgroundTheme(bgTheme, style, isDiagramStyle);
  const cam = computeKeyframedCameraTransform(scene, localTime, duration, W, H);
  const customBgEntry = scene.custom_background_svg
    ? svgCache.get(getCustomBackgroundCacheKey(scene.id))
    : undefined;
  const currentBgImgEntry = bgState.currentImageUrl
    ? svgCache.get(getBackgroundImageCacheKey(bgState.currentImageUrl))
    : undefined;
  const prevBgImgEntry = bgState.prevImageUrl
    ? svgCache.get(getBackgroundImageCacheKey(bgState.prevImageUrl))
    : undefined;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = isLightBg
    ? '#FFFFFF'
    : bgTheme === 'night_sky' || bgTheme === 'space_orbit'
      ? '#0F172A'
      : isDiagramStyle
        ? '#26221E'
        : style.palette.background;
  ctx.fillRect(0, 0, W, H);

  // Unified edge-clamped studio camera transform (optical log-zoom & moving-asset tracking)
  ctx.translate(W / 2 + cam.translateX, H / 2 + cam.translateY);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-W / 2, -H / 2);

  // Dynamic background layer (supports mid-scene crossfade / wipe / zoom switches + real photos!)
  if (bgState.prevTheme && bgState.blend < 0.999) {
    renderSceneBackground(
      ctx,
      W,
      H,
      style,
      bgState.prevTheme,
      localTime,
      isDiagramStyle,
      customBgEntry,
      prevBgImgEntry,
      duration,
    );
    ctx.save();
    if (bgState.transition === 'wipe') {
      ctx.beginPath();
      ctx.rect(0, 0, W * bgState.blend, H);
      ctx.clip();
    } else if (bgState.transition === 'zoom') {
      const z = 1.08 - 0.08 * bgState.blend;
      ctx.globalAlpha = bgState.blend;
      ctx.translate(W / 2, H / 2);
      ctx.scale(z, z);
      ctx.translate(-W / 2, -H / 2);
    } else {
      ctx.globalAlpha = bgState.blend;
    }
    renderSceneBackground(
      ctx,
      W,
      H,
      style,
      bgTheme,
      localTime,
      isDiagramStyle,
      bgState.currentImageUrl ? undefined : customBgEntry,
      currentBgImgEntry,
      duration,
    );
    ctx.restore();
  } else {
    renderSceneBackground(
      ctx,
      W,
      H,
      style,
      bgTheme,
      localTime,
      isDiagramStyle,
      bgState.currentImageUrl ? undefined : customBgEntry,
      currentBgImgEntry,
      duration,
    );
  }

  switch (scene.template) {
    case 'story_beat':
      renderStoryBeatWorld(ctx, W, H, style, svgCache, scene, localTime, duration, isLightBg, cam, assetLayers, assetMeta);
      break;
    case 'diagram_callout':
      renderDiagramCallout(ctx, W, H, style, svgCache, scene, localTime, duration, assetLayers, assetMeta);
      renderDiagramOverlays(ctx, W, H, style, scene.overlays, localTime, isLightBg);
      break;
    case 'split_comparison':
      renderSplitComparison(ctx, W, H, style, svgCache, scene, localTime, duration, assetLayers, assetMeta);
      renderDiagramOverlays(ctx, W, H, style, scene.overlays, localTime, isLightBg);
      break;
    case 'step_timeline':
      renderStepTimeline(ctx, W, H, style, svgCache, scene, localTime, duration, assetLayers, assetMeta);
      renderDiagramOverlays(ctx, W, H, style, scene.overlays, localTime, isLightBg);
      break;
    case 'metric_counter':
      renderMetricCounter(ctx, W, H, style, svgCache, scene, localTime, duration, assetLayers, assetMeta);
      renderDiagramOverlays(ctx, W, H, style, scene.overlays, localTime, isLightBg);
      break;
    case 'title_hook':
    default:
      renderTitleHook(ctx, W, H, style, svgCache, scene, localTime, duration, assetLayers, assetMeta);
      renderDiagramOverlays(ctx, W, H, style, scene.overlays, localTime, isLightBg);
      break;
  }
  ctx.restore();

  // Optional screen-space heading overlay (hidden by default on story_beat)
  if (scene.template === 'story_beat') {
    renderStoryBeatOverlay(ctx, W, H, style, scene, localTime);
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

function renderDiagramHudCard(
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
  const pop = springPopScale(t, 0.3, 1.12);
  const alpha = clamp(t / 0.14, 0, 1);

  c.save();
  c.globalAlpha = alpha;

  if (card.type === 'big_number') {
    const fromVal = Number(card.from_value ?? 0);
    const toVal = Number(card.to_value ?? 100);
    const countP = easeOutExpo(clamp(t / Math.min(1.4, Math.max(0.55, duration * 0.42)), 0, 1));
    const val = Math.round(fromVal + (toVal - fromVal) * countP);
    const numStr = `${val.toLocaleString()}${card.suffix || ''}`;
    const subStr = (card.subtitle || '').trim();

    c.font = `900 ${portrait ? 56 : 52}px ${getEffectiveFontFamily(style.fonts.heading, numStr)}`;
    const numW = c.measureText(numStr).width;
    c.font = `700 ${portrait ? 20 : 18}px ${getEffectiveFontFamily(style.fonts.body, subStr)}`;
    const subW = subStr ? c.measureText(subStr).width : 0;
    const pillW = Math.min(W - 96, Math.max(190, Math.max(numW, subW) + 56));
    const pillH = subStr ? (portrait ? 114 : 106) : portrait ? 86 : 80;
    const cx = portrait ? W * 0.5 : W - pillW / 2 - 58;
    const cy = portrait ? 132 : 98;

    c.translate(cx, cy);
    c.scale(pop, pop);
    c.shadowColor = 'rgba(0, 0, 0, 0.18)';
    c.shadowBlur = 16;
    c.shadowOffsetY = 6;
    drawRoundedRectPath(c, -pillW / 2, -pillH / 2, pillW, pillH, 20);
    c.fillStyle = '#1F2429';
    c.fill();
    c.shadowColor = 'transparent';
    c.lineWidth = 3.5;
    c.strokeStyle = '#F5A623';
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#F5A623';
    c.font = `900 ${portrait ? 56 : 52}px ${getEffectiveFontFamily(style.fonts.heading, numStr)}`;
    c.fillText(numStr, 0, subStr ? -14 : 2);

    if (subStr) {
      c.fillStyle = '#F3F4F6';
      c.font = `700 ${portrait ? 19 : 17}px ${getEffectiveFontFamily(style.fonts.body, subStr)}`;
      c.fillText(subStr, 0, portrait ? 32 : 28);
    }
    c.restore();
    return;
  }

  if (card.type === 'date_card') {
    const title = (card.title || '').trim();
    const sub = (card.subtitle || '').trim();
    if (!title) {
      c.restore();
      return;
    }
    const parts = title.split(/\s+/);
    const headerLabel = parts.length > 1 ? parts[0] : 'DATE';
    const bodyLabel = parts.length > 1 ? parts.slice(1).join(' ') : title;
    const flipScaleY = t < 0.34 ? Math.max(0.15, Math.abs(Math.cos(((0.34 - t) / 0.34) * Math.PI * 0.5))) : 1;

    const cardW = portrait ? 210 : 196;
    const cardH = sub ? 148 : 122;
    const cx = portrait ? 64 + cardW / 2 : 68 + cardW / 2;
    const cy = portrait ? 132 : 106;

    c.translate(cx, cy);
    c.scale(pop, pop * flipScaleY);
    c.shadowColor = 'rgba(0, 0, 0, 0.16)';
    c.shadowBlur = 14;
    c.shadowOffsetY = 6;
    drawRoundedRectPath(c, -cardW / 2, -cardH / 2, cardW, cardH, 18);
    c.fillStyle = '#FFFFFF';
    c.fill();
    c.shadowColor = 'transparent';

    // Red calendar top bar
    c.save();
    drawRoundedRectPath(c, -cardW / 2, -cardH / 2, cardW, cardH, 18);
    c.clip();
    c.fillStyle = '#DC2626';
    c.fillRect(-cardW / 2, -cardH / 2, cardW, 42);
    c.restore();

    drawRoundedRectPath(c, -cardW / 2, -cardH / 2, cardW, cardH, 18);
    c.lineWidth = 3.5;
    c.strokeStyle = '#1E2024';
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#FFFFFF';
    c.font = `800 22px ${getEffectiveFontFamily(style.fonts.heading, headerLabel)}`;
    c.fillText(headerLabel.toUpperCase(), 0, -cardH / 2 + 22);

    c.fillStyle = '#111827';
    c.font = `900 ${portrait ? 46 : 42}px ${getEffectiveFontFamily(style.fonts.heading, bodyLabel)}`;
    c.fillText(bodyLabel, 0, sub ? 6 : 18);

    if (sub) {
      c.fillStyle = '#6B7280';
      c.font = `700 17px ${getEffectiveFontFamily(style.fonts.body, sub)}`;
      c.fillText(sub, 0, cardH / 2 - 20, cardW - 24);
    }
    c.restore();
    return;
  }

  c.restore();
  // Fall back to standard card renderer for name_card / stamp
  renderHudCard(c, W, H, style, card, localTime, duration);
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
      false,
      rc.project.asset_layers,
      rc.project.asset_meta,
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
    const mode = rc.scene.caption_style === 'kinetic_minimal' ? 'kinetic_minimal' : 'boxed';
    const isLightBg = isLightCaptionBottom(rc.bgTheme, rc.style, false);
    if (mode === 'boxed' && rc.scene.template === 'story_beat' && rc.scene.narration && rc.scene.narration.trim()) {
      const botScrim = rc.ctx.createLinearGradient(0, rc.H * 0.72, 0, rc.H);
      botScrim.addColorStop(0, 'transparent');
      botScrim.addColorStop(1, hexToRgba(rc.style.palette.background, 0.72));
      rc.ctx.save();
      rc.ctx.fillStyle = botScrim;
      rc.ctx.fillRect(0, rc.H * 0.72, rc.W, rc.H * 0.28);
      rc.ctx.restore();
    }
    renderCaptions(rc.ctx, rc.W, rc.H, rc.style, rc.scene.narration, rc.localTime, rc.duration, {
      mode,
      isLightBg,
      wordTimings: rc.scene.word_timings,
      highlightColor: rc.scene.caption_highlight_color,
    });
  },
};

const diagramExplainerPlugin: RenderStylePlugin = {
  id: 'diagram_explainer',
  meta: STYLE_OPTIONS.find((s) => s.id === 'diagram_explainer')!,
  getTransitionBackdrop: () => '#FFFFFF',
  renderScene: (rc) => {
    renderSingleSceneVisual(
      rc.ctx,
      rc.W,
      rc.H,
      DIAGRAM_EXPLAINER_STYLE,
      rc.svgCache,
      rc.scene,
      rc.localTime,
      rc.duration,
      true,
      rc.project.asset_layers,
      rc.project.asset_meta,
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
    renderDiagramHudCard(
      rc.ctx,
      rc.W,
      rc.H,
      DIAGRAM_EXPLAINER_STYLE,
      rc.scene.hud_card,
      rc.localTime,
      rc.duration,
    );
  },
  renderCaptions: (rc) => {
    const mode = rc.scene.caption_style ?? 'kinetic_minimal';
    const hasNarration = Boolean(rc.scene.narration && rc.scene.narration.trim());
    // Soft frosted white bottom zone ensures crisp dark ink + red highlight subtitles across all backgrounds
    if (mode === 'kinetic_minimal' && hasNarration) {
      const scrimTop = rc.H * 0.77;
      const botScrim = rc.ctx.createLinearGradient(0, scrimTop, 0, rc.H);
      botScrim.addColorStop(0, 'rgba(255, 255, 255, 0)');
      botScrim.addColorStop(0.38, 'rgba(255, 255, 255, 0.86)');
      botScrim.addColorStop(1, 'rgba(255, 255, 255, 0.98)');
      rc.ctx.save();
      rc.ctx.fillStyle = botScrim;
      rc.ctx.fillRect(0, scrimTop, rc.W, rc.H - scrimTop);
      rc.ctx.restore();
    }
    const isLightBg =
      mode === 'kinetic_minimal'
        ? true
        : isLightCaptionBottom(rc.bgTheme, DIAGRAM_EXPLAINER_STYLE, true);
    renderCaptions(
      rc.ctx,
      rc.W,
      rc.H,
      DIAGRAM_EXPLAINER_STYLE,
      rc.scene.narration,
      rc.localTime,
      rc.duration,
      {
        mode,
        isLightBg,
        wordTimings: rc.scene.word_timings,
        highlightColor: rc.scene.caption_highlight_color || '#DC2626',
      },
    );
  },
};

export const STYLE_RENDERERS: Record<StyleId, RenderStylePlugin> =
  createStyleRenderersRegistry(cleanVectorPlugin, diagramExplainerPlugin);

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
    renderSceneBackground(ctx, W, H, style, 'clean_studio', 0, styleId === 'diagram_explainer');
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
  const bgTheme = resolveBackgroundTheme(scene, styleId);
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
    bgTheme: resolveBackgroundTheme(sc, styleId),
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
      } else if (transition === 'wipe_left') {
        const wipeX = W * (1 - p);
        ctx.drawImage(prevTransitionCanvas, 0, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(wipeX, 0, W - wipeX, H);
        ctx.clip();
        ctx.drawImage(currTransitionCanvas, 0, 0);
        ctx.restore();
        if (p > 0.02 && p < 0.98) {
          ctx.save();
          ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
          ctx.fillRect(wipeX - 18, 0, 18, H);
          ctx.strokeStyle = '#1E2024';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(wipeX, 0);
          ctx.lineTo(wipeX, H);
          ctx.stroke();
          ctx.restore();
        }
      } else if (transition === 'zoom_through') {
        const tgt = scene.transition_target ?? [0.5, 0.5];
        const fx = clamp(tgt[0], 0.1, 0.9) * W;
        const fy = clamp(tgt[1], 0.1, 0.9) * H;
        const maxR = Math.hypot(Math.max(fx, W - fx), Math.max(fy, H - fy)) * 1.08;
        const portalR = Math.max(4, maxR * easeOutCubic(p));

        // Zoom outgoing scene into the focal portal target
        const outScale = 1 + 0.55 * p;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.scale(outScale, outScale);
        ctx.drawImage(prevTransitionCanvas, -fx, -fy);
        ctx.restore();

        // Circular portal reveal of incoming scene
        ctx.save();
        ctx.beginPath();
        ctx.arc(fx, fy, portalR, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(currTransitionCanvas, 0, 0);
        ctx.restore();

        // Crisp glowing portal ring edge
        if (p > 0.02 && p < 0.96) {
          ctx.save();
          ctx.strokeStyle = '#F5A623';
          ctx.lineWidth = Math.max(3, 14 * (1 - p));
          ctx.beginPath();
          ctx.arc(fx, fy, portalR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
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
