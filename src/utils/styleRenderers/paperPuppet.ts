import {
  clamp,
  computeCameraTransform,
  computePlacementTransform,
  containsSinhala,
  easeOutCubic,
  easeOutExpo,
  splitCaptionWords,
} from '../studioLogic';
import {
  buildCaptionLines,
  drawJointedPuppetCharacter,
  drawRoundedRectPath,
  drawStyleNativeProp,
  getActiveCaptionWordIndex,
  getDisplayFont,
  getPaperFiberCanvas,
  getPaperGrainCanvas,
  getSceneCharacterMouthState,
  hashString,
  hexToRgba,
  isCharacterPlacement,
  mapPlacementToStage,
  mulberry32,
  resolveMoodTopBottom,
  wrapTextLines,
} from './drawingPrimitives';
import { STYLE_OPTIONS, type RenderStylePlugin, type SceneRenderContext } from './types';

function drawPaintedCloud(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  tint: string,
  shadowTint: string,
): void {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);

  // Soft underside shadow
  c.fillStyle = shadowTint;
  c.beginPath();
  c.ellipse(0, 14, 92, 22, 0, 0, Math.PI * 2);
  c.fill();

  // Warm painted puffs
  c.fillStyle = tint;
  c.beginPath();
  c.arc(-50, 2, 34, 0, Math.PI * 2);
  c.arc(-10, -14, 46, 0, Math.PI * 2);
  c.arc(38, -2, 36, 0, Math.PI * 2);
  c.arc(68, 8, 22, 0, Math.PI * 2);
  c.arc(-74, 10, 20, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function drawLayeredBackground(rc: SceneRenderContext): void {
  const { ctx: c, W, H, bgTheme, scene, localTime, progress } = rc;
  const mood = resolveMoodTopBottom(scene);
  const cam = computeCameraTransform(scene.camera, progress, W, H);
  const panShift = cam.translateX;

  // Layer 0: Rich painted sky gradient
  const skyGrad = c.createLinearGradient(0, 0, 0, H * 0.78);
  skyGrad.addColorStop(0, mood.skyTop);
  skyGrad.addColorStop(0.55, mood.skyMid);
  skyGrad.addColorStop(1, mood.skyBot);
  c.fillStyle = skyGrad;
  c.fillRect(0, 0, W, H);

  // Soft radial atmospheric sun/lantern glow
  const sunX = W * 0.74 + panShift * 0.08;
  const sunY = H * (bgTheme === 'tunnel_rock' ? 0.42 : 0.27);
  const sunR = Math.min(W, H) * 0.42;
  const sunGlow = c.createRadialGradient(sunX, sunY, 18, sunX, sunY, sunR);
  sunGlow.addColorStop(0, hexToRgba(mood.accent, 0.55));
  sunGlow.addColorStop(0.45, hexToRgba(mood.skyBot, 0.22));
  sunGlow.addColorStop(1, 'transparent');
  c.fillStyle = sunGlow;
  c.fillRect(0, 0, W, H);

  if (bgTheme === 'mountain_sky' || bgTheme === 'clean_studio') {
    // Painted sun disc
    c.save();
    c.fillStyle = '#fff6d8';
    c.globalAlpha = 0.88;
    c.beginPath();
    c.arc(sunX, sunY, Math.min(W, H) * 0.055, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // Parallax drifting clouds
    const driftA = ((localTime * 16 + 180) % (W + 420)) - 210 + panShift * 0.14;
    const driftB = ((localTime * 10 + W * 0.6) % (W + 420)) - 210 + panShift * 0.1;
    drawPaintedCloud(c, driftA, H * 0.22, W > H ? 1.1 : 0.9, 'rgba(255, 248, 232, 0.55)', 'rgba(54, 48, 66, 0.16)');
    drawPaintedCloud(c, driftB, H * 0.34, W > H ? 0.85 : 0.75, 'rgba(255, 244, 224, 0.42)', 'rgba(54, 48, 66, 0.12)');
  }

  if (bgTheme === 'tunnel_rock') {
    // Layered cut-paper rock strata with cutout shadows
    const layers = [
      { y: 0.0, col: '#2d2424', wave: 24 },
      { y: 0.2, col: '#3a2d28', wave: -20 },
      { y: 0.42, col: '#4a382f', wave: 18 },
      { y: 0.66, col: '#2b211e', wave: -14 },
    ];
    layers.forEach((L, i) => {
      c.save();
      c.shadowColor = 'rgba(10, 6, 6, 0.45)';
      c.shadowBlur = 18;
      c.shadowOffsetY = 8;
      c.fillStyle = L.col;
      c.beginPath();
      c.moveTo(-80, H * L.y);
      c.bezierCurveTo(W * 0.3, H * L.y + L.wave, W * 0.7, H * L.y - L.wave, W + 80, H * L.y + L.wave * 0.4);
      c.lineTo(W + 80, H);
      c.lineTo(-80, H);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255, 220, 175, 0.08)';
      c.lineWidth = 3;
      if (i > 0) c.stroke();
      c.restore();
    });

    // Warm arched timber/stone tunnel bore cutout
    const archW = Math.min(W * 0.78, H * 0.92);
    const archR = archW / 2;
    const archFloor = H * 0.73;
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.6)';
    c.shadowBlur = 24;
    c.fillStyle = '#5c4b41';
    c.beginPath();
    c.moveTo(W / 2 - archR - 30, archFloor);
    c.lineTo(W / 2 - archR - 30, archFloor - archR * 0.78);
    c.arc(W / 2, archFloor - archR * 0.78, archR + 30, Math.PI, 0, false);
    c.lineTo(W / 2 + archR + 30, archFloor);
    c.closePath();
    c.fill();
    c.strokeStyle = '#261a14';
    c.lineWidth = 5;
    c.stroke();

    // Inner depth cavity with lantern glow
    const caveGrad = c.createRadialGradient(W / 2, H * 0.5, 20, W / 2, H * 0.5, archW * 0.7);
    caveGrad.addColorStop(0, '#3a2f2e');
    caveGrad.addColorStop(1, '#141013');
    c.fillStyle = caveGrad;
    c.beginPath();
    c.moveTo(W / 2 - archR, archFloor);
    c.lineTo(W / 2 - archR, archFloor - archR * 0.78);
    c.arc(W / 2, archFloor - archR * 0.78, archR, Math.PI, 0, false);
    c.lineTo(W / 2 + archR, archFloor);
    c.closePath();
    c.fill();

    // Hanging warm string bulbs
    [-0.42, 0, 0.42].forEach((frac) => {
      const bx = W / 2 + archR * frac;
      const by = archFloor - archR * (frac === 0 ? 1.56 : 1.38);
      const glow = c.createRadialGradient(bx, by, 4, bx, by, 86);
      glow.addColorStop(0, 'rgba(255, 214, 122, 0.5)');
      glow.addColorStop(1, 'transparent');
      c.fillStyle = glow;
      c.fillRect(bx - 86, by - 86, 172, 172);
      c.fillStyle = '#fff0c2';
      c.beginPath();
      c.arc(bx, by, 9, 0, Math.PI * 2);
      c.fill();
    });

    // Timber plank ground
    c.fillStyle = '#332620';
    c.fillRect(0, archFloor, W, H - archFloor);
    c.strokeStyle = '#1f1512';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(0, archFloor);
    c.lineTo(W, archFloor);
    c.stroke();
    c.restore();
    return;
  }

  if (bgTheme === 'graph_paper') {
    // Vintage cartography parchment backdrop
    c.save();
    c.fillStyle = 'rgba(244, 232, 204, 0.14)';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(255, 236, 198, 0.16)';
    c.lineWidth = 1.6;
    const step = 64;
    for (let x = 0; x < W; x += step) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, H);
      c.stroke();
    }
    for (let y = 0; y < H; y += step) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y);
      c.stroke();
    }
    // Painted topographic contour rings
    c.strokeStyle = hexToRgba(mood.accent, 0.28);
    c.lineWidth = 2.5;
    [0.16, 0.27, 0.39].forEach((rFrac, i) => {
      c.beginPath();
      c.ellipse(W * 0.5, H * 0.54, W * rFrac, H * rFrac * 0.45, i * 0.2, 0, Math.PI * 2);
      c.stroke();
    });
    c.restore();
  }

  // Layer 1: Distant atmospheric mountain silhouette (parallax 0.22x)
  c.save();
  c.translate(panShift * 0.22, 0);
  c.fillStyle = hexToRgba(mood.skyTop, 0.68);
  c.beginPath();
  c.moveTo(-160, H * 0.72);
  c.lineTo(W * 0.12, H * 0.44);
  c.lineTo(W * 0.32, H * 0.56);
  c.lineTo(W * 0.55, H * 0.38);
  c.lineTo(W * 0.78, H * 0.52);
  c.lineTo(W + 160, H * 0.41);
  c.lineTo(W + 160, H);
  c.lineTo(-160, H);
  c.closePath();
  c.fill();
  c.restore();

  // Layer 2: Midground cut-paper hills with drop shadow & sunlit rim (parallax 0.48x)
  c.save();
  c.translate(panShift * 0.48, 0);
  c.shadowColor = 'rgba(18, 12, 16, 0.36)';
  c.shadowBlur = 18;
  c.shadowOffsetY = -6;
  c.fillStyle = mood.ground;
  c.beginPath();
  c.moveTo(-160, H * 0.67);
  c.quadraticCurveTo(W * 0.2, H * 0.52, W * 0.46, H * 0.63);
  c.quadraticCurveTo(W * 0.78, H * 0.71, W + 160, H * 0.57);
  c.lineTo(W + 160, H);
  c.lineTo(-160, H);
  c.closePath();
  c.fill();
  c.shadowColor = 'transparent';
  c.strokeStyle = hexToRgba(mood.skyBot, 0.35);
  c.lineWidth = 4;
  c.stroke();

  // Stage ground ridge for actors
  const stageLine = H * 0.72;
  c.fillStyle = '#2c2422';
  c.beginPath();
  c.moveTo(-160, stageLine + 8);
  c.quadraticCurveTo(W * 0.3, stageLine - 18, W * 0.66, stageLine + 10);
  c.quadraticCurveTo(W * 0.88, stageLine + 24, W + 160, stageLine - 6);
  c.lineTo(W + 160, H);
  c.lineTo(-160, H);
  c.closePath();
  c.fill();
  c.strokeStyle = '#1b1412';
  c.lineWidth = 4;
  c.stroke();
  c.restore();

  // Layer 3: Subtle foreground corner silhouettes (framing depth, parallax 0.85x)
  c.save();
  c.translate(panShift * 0.85, 0);
  c.fillStyle = 'rgba(20, 14, 15, 0.78)';
  // Left grass/rock tuft silhouette
  c.beginPath();
  c.moveTo(-40, H);
  c.lineTo(-40, H * 0.76);
  c.quadraticCurveTo(W * 0.06, H * 0.79, W * 0.14, H);
  c.closePath();
  c.fill();
  // Right grass/rock tuft silhouette
  c.beginPath();
  c.moveTo(W + 40, H);
  c.lineTo(W + 40, H * 0.74);
  c.quadraticCurveTo(W * 0.92, H * 0.79, W * 0.86, H);
  c.closePath();
  c.fill();
  c.restore();
}

function drawWeatherAndAtmosphere(rc: SceneRenderContext): void {
  const { ctx: c, W, H, scene, localTime } = rc;
  const weather = scene.weather || 'none';
  c.save();

  // Always add gentle drifting golden dust motes or mist in Paper Puppet for rich atmosphere
  if (weather === 'none') {
    const rng = mulberry32(hashString(scene.id || 'dust'));
    c.fillStyle = 'rgba(255, 240, 198, 0.42)';
    for (let i = 0; i < 20; i++) {
      const bx = rng() * W;
      const by = rng() * H * 0.82;
      const px = (bx + localTime * (12 + (i % 5) * 4)) % (W + 40) - 20;
      const py = by + Math.sin(localTime * 1.1 + i * 0.9) * 18;
      const r = 2.2 + (i % 3) * 1.6;
      c.globalAlpha = 0.25 + 0.3 * Math.sin(localTime * 1.8 + i);
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fill();
    }
    // Gentle horizon fog drift band
    const fogY = H * 0.62;
    const fogGrad = c.createLinearGradient(0, fogY - 60, 0, fogY + 70);
    fogGrad.addColorStop(0, 'transparent');
    fogGrad.addColorStop(0.5, 'rgba(255, 244, 224, 0.14)');
    fogGrad.addColorStop(1, 'transparent');
    c.globalAlpha = 1;
    c.fillStyle = fogGrad;
    c.fillRect(0, fogY - 60, W, 130);
  }

  if (weather === 'wind' || weather === 'storm') {
    c.strokeStyle = 'rgba(254, 243, 199, 0.32)';
    c.lineWidth = 3;
    c.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const speed = 280 + (i % 4) * 85;
      const y = ((i * 137) % Math.max(180, H - 120)) + 50;
      const x = ((localTime * speed + i * 211) % (W + 260)) - 130;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 90 + (i % 3) * 40, y + 6);
      c.stroke();
    }
  }

  if (weather === 'rain' || weather === 'storm') {
    const count = weather === 'storm' ? 80 : 48;
    c.strokeStyle = weather === 'storm' ? 'rgba(224, 242, 254, 0.45)' : 'rgba(224, 242, 254, 0.32)';
    c.lineWidth = weather === 'storm' ? 3 : 2.2;
    c.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const px = ((i * 97 + localTime * (weather === 'storm' ? 350 : 120)) % (W + 120)) - 60;
      const py = ((i * 193 + localTime * (weather === 'storm' ? 1150 : 880)) % (H + 140)) - 70;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(px + (weather === 'storm' ? -24 : -8), py + 48);
      c.stroke();
    }
  }

  if (weather === 'storm') {
    const cycle = localTime % 4.6;
    if (cycle > 1.3 && cycle < 1.75) {
      const u = (cycle - 1.3) / 0.45;
      const a = (u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8)) * 0.22;
      c.fillStyle = `rgba(255, 248, 224, ${a.toFixed(3)})`;
      c.fillRect(0, 0, W, H);
    }
  }
  c.restore();
}

function drawStorybookHeading(rc: SceneRenderContext): void {
  const { ctx: c, W, metrics, scene, localTime } = rc;
  if (!scene.heading && !scene.beat_role) return;
  const enter = easeOutCubic(localTime / 0.5);
  c.save();
  c.globalAlpha = enter;
  c.textAlign = 'center';
  c.textBaseline = 'top';
  let y = metrics.headingTop;

  if (scene.beat_role) {
    const font = getDisplayFont('storybook', scene.beat_role);
    const sz = Math.round(metrics.isLandscape ? 22 : 24);
    c.font = `italic 700 ${sz}px ${font}`;
    c.fillStyle = 'rgba(254, 243, 199, 0.92)';
    c.shadowColor = 'rgba(18, 10, 8, 0.72)';
    c.shadowBlur = 10;
    c.fillText(scene.beat_role, W / 2, y);
    y += sz * 1.45;
  }

  if (scene.heading) {
    const isSi = containsSinhala(scene.heading);
    const font = getDisplayFont('storybook', scene.heading);
    const sz = Math.round((metrics.isLandscape ? 48 : 54) * (isSi ? 0.92 : 1));
    c.font = `700 ${sz}px ${font}`;
    c.shadowColor = 'rgba(18, 10, 8, 0.8)';
    c.shadowBlur = 14;
    c.shadowOffsetY = 4;
    c.fillStyle = '#fff8e8';
    const lines = wrapTextLines(c, scene.heading, metrics.headingMaxWidth);
    lines.slice(0, 2).forEach((ln) => {
      c.fillText(ln, W / 2, y);
      y += sz * (isSi ? 1.4 : 1.18);
    });
  }
  c.restore();
}

export const paperPuppetRenderer: RenderStylePlugin = {
  id: 'paper_puppet',
  meta: STYLE_OPTIONS.find((s) => s.id === 'paper_puppet')!,
  getTransitionBackdrop: () => '#231c26',

  renderScene: (rc) => {
    const { ctx: c, metrics, scene, localTime, duration } = rc;
    drawLayeredBackground(rc);

    const mouthState = getSceneCharacterMouthState(scene.narration, localTime, duration);
    const centers: Array<{ x: number; y: number; size: number }> = [];

    scene.placements.forEach((p, idx) => {
      const tf = computePlacementTransform(p, localTime, duration);
      const pos = mapPlacementToStage(tf.baseXNorm, tf.baseYNorm, metrics);
      const cx = pos.x + tf.offsetX;
      const cy = pos.y + tf.offsetY;
      const size = metrics.assetBaseSize * (p.scale || 1) * tf.animScale * 1.08;
      centers.push({ x: cx, y: cy, size });
      const seed = hashString(`${scene.id}_${p.asset_id}_${idx}`);

      if (isCharacterPlacement(p.asset_id, p.label)) {
        drawJointedPuppetCharacter(c, {
          x: cx,
          y: cy,
          size,
          skin: 'paper_puppet',
          placement: p,
          localTime,
          dirX: tf.dirX,
          isMoving: tf.isMoving,
          mouthState: p.mouth_state || mouthState,
          seed,
        });
      } else {
        // Warm storybook procedural prop + optional gentle laser/pulse cue
        if (p.animation === 'pulse_ping') {
          c.save();
          for (let i = 0; i < 3; i++) {
            const u = (localTime * 0.65 + i / 3) % 1;
            c.beginPath();
            c.arc(cx, cy, size * (0.34 + u * 0.68), 0, Math.PI * 2);
            c.strokeStyle = i % 2 === 0 ? '#f6b93b' : '#fff3d6';
            c.globalAlpha = (1 - u) * 0.5;
            c.lineWidth = 4;
            c.stroke();
          }
          c.restore();
        }
        drawStyleNativeProp(c, cx, cy, size, 'paper_puppet', p, localTime, seed);
      }

      if (p.label) {
        c.save();
        const font = getDisplayFont('storybook', p.label);
        c.font = `700 ${Math.round(24 * metrics.unit)}px ${font}`;
        const tw = c.measureText(p.label).width;
        const pw = tw + 36;
        const ph = 44 * metrics.unit;
        const px = clamp(cx - pw / 2, 24, metrics.W - pw - 24);
        const py = clamp(cy + size * 0.54, metrics.stageTop, metrics.stageBottom - ph);
        drawRoundedRectPath(c, px, py, pw, ph, 10);
        c.fillStyle = '#fbf3df';
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = '#3b2419';
        c.stroke();
        c.fillStyle = '#2d1c14';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(p.label, px + pw / 2, py + ph / 2 + 1);
        c.restore();
      }
    });

    // Warm dashed storybook laser/sightlines
    scene.placements.forEach((p, idx) => {
      if (p.animation !== 'laser_sweep') return;
      const from = centers[idx];
      const targetIdx = scene.placements.findIndex(
        (o, oi) => oi !== idx && (p.target_asset_id ? o.asset_id === p.target_asset_id : true),
      );
      if (!from || targetIdx < 0 || !centers[targetIdx]) return;
      const to = centers[targetIdx];
      c.save();
      c.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      c.lineWidth = 5;
      c.setLineDash([16, 10]);
      c.lineDashOffset = -localTime * 80;
      c.beginPath();
      c.moveTo(from.x, from.y - from.size * 0.1);
      c.lineTo(to.x, to.y - to.size * 0.05);
      c.stroke();
      c.restore();
    });

    drawWeatherAndAtmosphere(rc);
    drawStorybookHeading(rc);
  },

  postProcess: (rc) => {
    const { ctx: c, W, H } = rc;
    // Soft radial vignette to create storybook stage framing
    const vig = c.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.28, W / 2, H / 2, Math.max(W, H) * 0.72);
    vig.addColorStop(0, 'transparent');
    vig.addColorStop(1, 'rgba(22, 13, 10, 0.48)');
    c.save();
    c.fillStyle = vig;
    c.fillRect(0, 0, W, H);
    c.restore();

    // Procedural offscreen paper fiber texture overlaid with multiply
    const fiber = getPaperFiberCanvas();
    if (fiber) {
      const pat = c.createPattern(fiber, 'repeat');
      if (pat) {
        c.save();
        c.globalCompositeOperation = 'multiply';
        c.globalAlpha = 0.24;
        c.fillStyle = pat;
        c.fillRect(0, 0, W, H);
        c.restore();
      }
    }

    // Subtle fixed-seed painted paper grain overlaid with soft-light
    const grain = getPaperGrainCanvas();
    if (grain) {
      const gpat = c.createPattern(grain, 'repeat');
      if (gpat) {
        c.save();
        c.globalCompositeOperation = 'soft-light';
        c.globalAlpha = 0.28;
        c.fillStyle = gpat;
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

    c.save();
    c.globalAlpha = enter;
    if (card.type === 'stamp') {
      const text = (card.title || 'VERIFIED').toUpperCase();
      const slam = t < 0.22 ? 1.45 - 0.45 * easeOutCubic(t / 0.22) : 1;
      c.translate(metrics.isLandscape ? W * 0.76 : W * 0.52, metrics.isLandscape ? H * 0.34 : H * 0.31);
      c.rotate(-0.14);
      c.scale(slam, slam);
      c.font = `700 ${Math.round(44 * metrics.unit)}px ${getDisplayFont('storybook', text)}`;
      const tw = Math.min(W - 140, c.measureText(text).width + 64);
      drawRoundedRectPath(c, -tw / 2, -38, tw, 76, 10);
      c.fillStyle = '#fbf3df';
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = '#9f2a2b';
      c.stroke();
      c.fillStyle = '#9f2a2b';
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
      c.font = `700 ${Math.round(112 * metrics.unit)}px Georgia, serif`;
      c.lineWidth = 12;
      c.strokeStyle = '#2a1b14';
      c.strokeText(text, 0, 0);
      c.fillStyle = '#ffd166';
      c.fillText(text, 0, 0);
      if (card.subtitle) {
        c.font = `italic 700 ${Math.round(28 * metrics.unit)}px ${getDisplayFont('storybook', card.subtitle)}`;
        c.strokeText(card.subtitle, 0, 68 * metrics.unit);
        c.fillStyle = '#fff6e0';
        c.fillText(card.subtitle, 0, 68 * metrics.unit);
      }
      c.restore();
      return;
    }

    // date_card or name_card rendered as warm parchment ribbon tag
    const text = (card.title || '').trim();
    const sub = (card.subtitle || '').trim();
    if (!text) {
      c.restore();
      return;
    }
    const font = getDisplayFont('storybook', text);
    c.font = `700 ${Math.round(30 * metrics.unit)}px ${font}`;
    const bw = Math.min(W - 120, Math.max(260, c.measureText(text).width + 66));
    const bh = sub ? 94 * metrics.unit : 64 * metrics.unit;
    const x = metrics.padX;
    const y = card.type === 'date_card' ? metrics.stageTop - 16 : metrics.stageBottom - bh - 12;
    c.translate(x + (1 - enter) * -24, y);
    c.shadowColor = 'rgba(18, 10, 8, 0.45)';
    c.shadowBlur = 12;
    drawRoundedRectPath(c, 0, 0, bw, bh, 8);
    c.fillStyle = '#fbf1d7';
    c.fill();
    c.shadowColor = 'transparent';
    c.lineWidth = 3;
    c.strokeStyle = '#3b2419';
    c.stroke();
    c.fillStyle = '#b45309';
    c.fillRect(0, 8, 9, bh - 16);
    c.fillStyle = '#2c1a12';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(text, 24, 14);
    if (sub) {
      c.font = `italic 600 ${Math.round(21 * metrics.unit)}px ${getDisplayFont('storybook', sub)}`;
      c.fillStyle = '#5c4033';
      c.fillText(sub, 24, 52 * metrics.unit);
    }
    c.restore();
  },

  renderCaptions: (rc) => {
    const { ctx: c, W, H, metrics, scene, localTime, duration } = rc;
    const words = splitCaptionWords(scene.narration);
    if (words.length === 0) return;

    const isSi = containsSinhala(scene.narration);
    const font = getDisplayFont('storybook', scene.narration);
    let fontSize = isSi ? Math.min(metrics.captionFontSize, 38) : metrics.captionFontSize;
    const activeIdx = getActiveCaptionWordIndex(words, localTime, duration, scene.word_timings);

    c.save();
    c.font = `700 ${fontSize}px ${font}`;
    const widest = Math.max(...words.map((w) => c.measureText(w).width), 0);
    if (widest > metrics.captionMaxWidth) {
      fontSize = Math.max(24, Math.floor(fontSize * (metrics.captionMaxWidth / widest)));
      c.font = `700 ${fontSize}px ${font}`;
    }

    const spaceW = c.measureText(' ').width * (isSi ? 1.25 : 1.15);
    const lines = buildCaptionLines(c, words, metrics.captionMaxWidth, spaceW, activeIdx, 2);
    const lineH = fontSize * (isSi ? 1.48 : 1.32);
    const padX = 34;
    const padY = 20;
    const maxW = Math.min(metrics.captionMaxWidth, Math.max(...lines.map((l) => l.width), 120));
    const boxW = maxW + padX * 2;
    const boxH = lines.length * lineH + padY * 2;
    const boxX = (W - boxW) / 2;
    const boxY = H - metrics.captionBottomMargin - boxH;

    // Warm cream storybook parchment card with stitched dashed border
    c.shadowColor = 'rgba(18, 10, 8, 0.52)';
    c.shadowBlur = 18;
    c.shadowOffsetY = 6;
    drawRoundedRectPath(c, boxX, boxY, boxW, boxH, 16);
    c.fillStyle = 'rgba(251, 243, 223, 0.96)';
    c.fill();
    c.shadowColor = 'transparent';
    c.lineWidth = 4;
    c.strokeStyle = '#3b2419';
    c.stroke();

    c.setLineDash([8, 6]);
    c.lineWidth = 1.6;
    c.strokeStyle = 'rgba(120, 74, 42, 0.5)';
    drawRoundedRectPath(c, boxX + 8, boxY + 8, boxW - 16, boxH - 16, 10);
    c.stroke();
    c.setLineDash([]);

    c.textAlign = 'left';
    c.textBaseline = 'middle';
    lines.forEach((ln, li) => {
      let cx = (W - ln.width) / 2;
      const cy = boxY + padY + li * lineH + lineH / 2;
      ln.items.forEach((it, ii) => {
        const isActive = it.idx === activeIdx;
        if (isActive) {
          c.fillStyle = 'rgba(217, 119, 6, 0.24)';
          drawRoundedRectPath(c, cx - 7, cy - fontSize * 0.62, it.width + 14, fontSize * 1.24, 8);
          c.fill();
        }
        c.fillStyle = isActive ? '#9a3412' : '#2c1a12';
        c.fillText(it.word, cx, cy);
        cx += it.width + (ii < ln.items.length - 1 ? spaceW : 0);
      });
    });
    c.restore();
  },
};
