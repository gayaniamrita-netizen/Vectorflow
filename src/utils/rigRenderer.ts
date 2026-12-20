import type {
  AnimationType,
  CharacterExpression,
  LayeredAssetDefinition,
  LayeredAssetPart,
  ModularPartRole,
  MouthState,
} from '../types/studio';
import { clamp, easeInOutCubic, springPopScale, type ActiveScriptPerformance } from './studioLogic';

/**
 * 2.5D Volumetric Depth, Modular Layered Part & Articulated Character Rig Engine.
 *
 * Supports:
 *  1. Pivot-aware layered character & prop rendering (`drawLayeredModularAsset`) from custom SVGs/PNGs
 *     or built-in vector parts (`torso`, `head`, `hair`, `eyes_open`/`eyes_half`/`eyes_closed`,
 *     `mouth_neutral`/`mouth_happy`/`mouth_surprised`, `left_arm`, `right_arm`, `prop`, `badge`).
 *  2. Grounded ambient occlusion shadows, subtle key-light rim depth, and full procedural 2.5D character rigs.
 */

const BUILTIN_ARTICULATED_CHARACTER_IDS = new Set([
  'site_engineer',
  'engineer',
  'surveyor',
  'worker',
  'surveyor_lead',
  'narrator_lead',
  'townsperson',
]);

export function shouldUseArticulatedCharacterRig(
  assetId: string,
  realismMode?: 'auto' | 'stylized_3d' | 'flat',
): boolean {
  if (realismMode === 'flat') return false;
  const id = String(assetId || '').trim().toLowerCase();
  return BUILTIN_ARTICULATED_CHARACTER_IDS.has(id);
}

/**
 * Grounded dual-layer ambient occlusion + directional cast shadow under an asset.
 * Shrinks and softens automatically when a character jumps or bounces during cheer/walk.
 */
export function draw3DGroundShadow(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  elevationPx = 0,
  dirX = 1,
  isLightBg = false,
  strength = 0.75,
): void {
  if (size <= 6 || strength <= 0.01) return;
  const liftFactor = Math.max(0.42, 1 - Math.max(0, elevationPx) / (size * 0.9));
  const groundY = cy + size * 0.44 + Math.max(0, elevationPx);
  const rx = size * 0.34 * liftFactor;
  const ry = size * 0.075 * liftFactor;
  const alphaBase = (isLightBg ? 0.22 : 0.38) * strength * liftFactor;

  c.save();
  // Soft directional cast shadow
  c.beginPath();
  c.ellipse(cx + dirX * size * 0.06, groundY + 4, rx * 1.28, ry * 1.15, 0, 0, Math.PI * 2);
  const castGrad = c.createRadialGradient(
    cx + dirX * size * 0.06,
    groundY + 4,
    ry * 0.2,
    cx + dirX * size * 0.06,
    groundY + 4,
    rx * 1.28,
  );
  castGrad.addColorStop(0, `rgba(15, 23, 42, ${alphaBase * 0.85})`);
  castGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  c.fillStyle = castGrad;
  c.fill();

  // Tight contact AO shadow directly under feet/base
  c.beginPath();
  c.ellipse(cx, groundY, rx * 0.78, ry * 0.68, 0, 0, Math.PI * 2);
  c.fillStyle = `rgba(15, 23, 42, ${alphaBase * 1.05})`;
  c.fill();
  c.restore();
}

/**
 * Subtle studio rim-light + specular sheen pass giving static/custom SVG assets
 * a gentle volumetric 2.5D feel responding dynamically to camera panning.
 */
export function draw25DSpecularAura(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  strength = 0.65,
  cameraFocalX = 0.5,
): void {
  if (size <= 16 || strength <= 0.05) return;
  const lightShiftX = (0.5 - cameraFocalX) * size * 0.16;
  const lx = cx - size * 0.18 + lightShiftX;
  const ly = cy - size * 0.22;
  c.save();
  const aura = c.createRadialGradient(lx, ly, size * 0.02, cx, cy, size * 0.58);
  aura.addColorStop(0, `rgba(255, 255, 255, ${0.14 * strength})`);
  aura.addColorStop(0.55, `rgba(255, 255, 255, ${0.02 * strength})`);
  aura.addColorStop(1, 'rgba(15, 23, 42, 0)');
  c.fillStyle = aura;
  c.beginPath();
  c.arc(cx, cy, size * 0.56, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/**
 * Vibrant floating celebration confetti & spark burst around a cheering character.
 */
export function drawCheerConfettiBurst(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  localTime: number,
): void {
  if (size <= 12) return;
  const colors = ['#F59E0B', '#10B981', '#38BDF8', '#F43F5E', '#FDE047', '#A78BFA'];
  const count = 12;
  c.save();
  for (let i = 0; i < count; i++) {
    const cycle = (localTime * 1.15 + i * 0.17) % 1;
    const angle = -Math.PI * 0.92 + (i / (count - 1)) * Math.PI * 0.84;
    const dist = size * (0.28 + cycle * 0.58);
    const px = cx + Math.cos(angle) * dist;
    const py = cy - size * 0.18 + Math.sin(angle) * dist + cycle * cycle * size * 0.28;
    const alpha = cycle < 0.15 ? cycle / 0.15 : 1 - (cycle - 0.15) / 0.85;
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    c.translate(px, py);
    c.rotate(localTime * (i % 2 === 0 ? 5 : -5) + i);
    c.fillStyle = colors[i % colors.length];
    const r = Math.max(3, size * 0.028 * (1 - cycle * 0.3));
    if (i % 3 === 0) {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillRect(-r * 1.2, -r * 0.65, r * 2.4, r * 1.3);
    }
    c.restore();
  }
  c.restore();
}

/**
 * Subtle curved motion arcs drawn near waving/explaining hands to reinforce animation clarity.
 */
export function drawGestureArcs(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  localTime: number,
  side: 1 | -1 = 1,
): void {
  const pulse = 0.45 + 0.45 * Math.sin(localTime * 7.5);
  c.save();
  c.strokeStyle = `rgba(253, 224, 71, ${pulse * 0.85})`;
  c.lineWidth = Math.max(2, size * 0.016);
  c.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const r = size * (0.09 + i * 0.055);
    c.beginPath();
    if (side === 1) {
      c.arc(x, y, r, -Math.PI * 0.42, Math.PI * 0.18);
    } else {
      c.arc(x, y, r, Math.PI * 0.82, Math.PI * 1.42);
    }
    c.stroke();
  }
  c.restore();
}

function drawCapsuleLimb(
  c: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  fillTop: string,
  fillBottom: string,
  strokeColor: string,
  strokeW: number,
): void {
  const grad = c.createLinearGradient(x1, y1, x2, y2);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(1, fillBottom);
  c.save();
  c.lineCap = 'round';
  // Outer dark outline
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.strokeStyle = strokeColor;
  c.lineWidth = thickness + strokeW * 2;
  c.stroke();
  // Shaded inner limb fill
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.strokeStyle = grad;
  c.lineWidth = thickness;
  c.stroke();
  // Soft top highlight rim
  c.beginPath();
  c.moveTo(x1, y1 - thickness * 0.18);
  c.lineTo(x2, y2 - thickness * 0.18);
  c.strokeStyle = 'rgba(255,255,255,0.28)';
  c.lineWidth = Math.max(1.5, thickness * 0.22);
  c.stroke();
  c.restore();
}

interface ArmPose {
  leftShoulderAngle: number; // radians from straight down (left side negative = outward)
  leftElbowAngle: number;
  rightShoulderAngle: number;
  rightElbowAngle: number;
  showLeftWaveArc?: boolean;
  showRightWaveArc?: boolean;
  holdingTablet?: boolean;
}

function computeArmPose(
  action: AnimationType,
  localTime: number,
  isMoving: boolean,
): ArmPose {
  switch (action) {
    case 'cheer': {
      const pump = Math.sin(localTime * 8.6) * 0.18;
      return {
        leftShoulderAngle: -2.55 + pump,
        leftElbowAngle: -0.25 - pump * 0.6,
        rightShoulderAngle: 2.55 - pump,
        rightElbowAngle: 0.25 + pump * 0.6,
        showLeftWaveArc: true,
        showRightWaveArc: true,
      };
    }
    case 'wave': {
      const wag = Math.sin(localTime * 9.5) * 0.42;
      return {
        leftShoulderAngle: -0.32 + Math.sin(localTime * 2.2) * 0.04,
        leftElbowAngle: 0.18,
        rightShoulderAngle: 2.38,
        rightElbowAngle: -0.25 + wag,
        showRightWaveArc: true,
      };
    }
    case 'explain': {
      const g1 = Math.sin(localTime * 4.4) * 0.34;
      const g2 = Math.cos(localTime * 3.6) * 0.28;
      return {
        leftShoulderAngle: -0.85 + g1,
        leftElbowAngle: -0.55 + g2 * 0.6,
        rightShoulderAngle: 1.05 + g2,
        rightElbowAngle: -0.65 - g1 * 0.7,
        showRightWaveArc: Math.abs(g2) > 0.18,
      };
    }
    case 'point_inspect': {
      const bob = Math.sin(localTime * 2.8) * 0.08;
      return {
        leftShoulderAngle: -0.42,
        leftElbowAngle: -0.65,
        rightShoulderAngle: 1.52 + bob,
        rightElbowAngle: -0.08,
        holdingTablet: true,
      };
    }
    case 'work_type': {
      const t1 = Math.sin(localTime * 15) * 0.14;
      const t2 = Math.cos(localTime * 17) * 0.14;
      return {
        leftShoulderAngle: -0.58 + t1,
        leftElbowAngle: -0.95 - t1,
        rightShoulderAngle: 0.58 + t2,
        rightElbowAngle: 0.95 - t2,
        holdingTablet: true,
      };
    }
    case 'walk': {
      const stride = Math.sin(localTime * 7.5) * (isMoving ? 0.55 : 0.32);
      return {
        leftShoulderAngle: -0.24 - stride * 0.65,
        leftElbowAngle: -0.35,
        rightShoulderAngle: 0.24 - stride * 0.65,
        rightElbowAngle: -0.35,
      };
    }
    case 'nod': {
      return {
        leftShoulderAngle: -0.3 + Math.sin(localTime * 2.6) * 0.04,
        leftElbowAngle: -0.35,
        rightShoulderAngle: 0.42,
        rightElbowAngle: -0.45,
      };
    }
    case 'stand_idle':
    default: {
      const breathe = Math.sin(localTime * 2.2) * 0.06;
      return {
        leftShoulderAngle: -0.26 - breathe,
        leftElbowAngle: -0.18,
        rightShoulderAngle: 0.26 + breathe,
        rightElbowAngle: 0.18,
      };
    }
  }
}

/**
 * Draws the volumetric 2.5D articulated Engineer / Character rig directly on Canvas.
 * Coordinates are centered at (0, 0) within a virtual box of [-size/2 .. size/2].
 */
export function drawArticulated25DCharacter(
  c: CanvasRenderingContext2D,
  size: number,
  localTime: number,
  perf: ActiveScriptPerformance,
  dirX: number,
  isMoving: boolean,
  variant: 'engineer' | 'worker' = 'engineer',
): void {
  const s = size / 200; // Virtual 200x200 coordinate space matching SVG viewBox
  const strokeColor = '#1E2024';
  const strokeW = Math.max(2.2, 3.6 * s);
  const facing = dirX < 0 ? -1 : 1;

  const action = perf.action;
  const expr: CharacterExpression = perf.expression;
  const mouth: MouthState = perf.mouthState;
  const armPose = computeArmPose(action, localTime, isMoving);

  // Subtle head nod/tilt matched to expression & action
  const headTilt =
    action === 'nod'
      ? Math.sin(localTime * 6.0) * 0.11
      : action === 'cheer'
        ? Math.sin(localTime * 6.5) * 0.08
        : action === 'explain'
          ? Math.sin(localTime * 2.6) * 0.06
          : perf.gazeX * 0.05;
  const headNodY =
    action === 'nod'
      ? Math.max(0, Math.sin(localTime * 6.0)) * 4.5 * s
      : action === 'explain'
        ? Math.sin(localTime * 4.0) * 2.2 * s
        : Math.sin(localTime * 2.2) * 1.1 * s;

  // Stride legs kinematics
  const stridePhase = action === 'walk' ? Math.sin(localTime * 7.5) : 0;
  const legSwing = action === 'walk' ? stridePhase * (isMoving ? 14 : 8) * s : 0;
  const cheerLegSpread = action === 'cheer' ? Math.abs(Math.sin(localTime * 8.2)) * 6 * s : 0;

  c.save();
  c.scale(facing, 1);

  // 1. Back / Left & Right articulated legs with 2.5D shading
  const hipY = 30 * s;
  const footY = 76 * s;
  const drawLeg = (hipX: number, swingX: number, liftY: number) => {
    const kneeX = hipX + swingX * 0.48;
    const kneeY = hipY + (footY - hipY) * 0.52 - liftY * 0.6;
    const ankleX = hipX + swingX;
    const ankleY = footY - liftY;
    drawCapsuleLimb(c, hipX, hipY, kneeX, kneeY, 17 * s, '#475569', '#1E293B', strokeColor, strokeW * 0.85);
    drawCapsuleLimb(c, kneeX, kneeY, ankleX, ankleY, 15.5 * s, '#334155', '#0F172A', strokeColor, strokeW * 0.85);
    // Volumetric boot
    c.save();
    const bootGrad = c.createLinearGradient(ankleX - 10 * s, ankleY, ankleX + 18 * s, ankleY + 12 * s);
    bootGrad.addColorStop(0, '#334155');
    bootGrad.addColorStop(1, '#0F172A');
    c.fillStyle = bootGrad;
    c.strokeStyle = strokeColor;
    c.lineWidth = strokeW * 0.8;
    c.beginPath();
    c.roundRect(ankleX - 12 * s, ankleY - 2 * s, 28 * s, 12.5 * s, 6 * s);
    c.fill();
    c.stroke();
    // Boot toe highlight
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.beginPath();
    c.ellipse(ankleX + 7 * s, ankleY + 2 * s, 6 * s, 2.2 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  };

  drawLeg(-16 * s - cheerLegSpread, -legSwing, Math.max(0, -stridePhase) * 8 * s);
  drawLeg(16 * s + cheerLegSpread, legSwing, Math.max(0, stridePhase) * 8 * s);

  // 2. Pivot-aware 2-segment Arm (shoulder pivot -> upper segment -> elbow pivot -> forearm + hand)
  const drawArm = (
    shoulderX: number,
    shoulderY: number,
    upperAngle: number,
    elbowOffsetAngle: number,
    showArc?: boolean,
    side: 1 | -1 = 1,
  ) => {
    const upperLen = 22 * s;
    const foreLen = 21 * s;
    const sleeveTop = variant === 'worker' ? '#60A5FA' : '#FCD34D';
    const sleeveBot = variant === 'worker' ? '#1D4ED8' : '#D97706';

    c.save();
    c.translate(shoulderX, shoulderY);
    c.rotate(-upperAngle);
    drawCapsuleLimb(c, 0, 0, 0, upperLen, 11.5 * s, sleeveTop, sleeveBot, strokeColor, strokeW * 0.72);

    c.translate(0, upperLen);
    c.rotate(-elbowOffsetAngle);
    drawCapsuleLimb(c, 0, 0, 0, foreLen, 10 * s, '#FDE68A', '#D97706', strokeColor, strokeW * 0.68);

    // Expressive rounded hand with radial shading
    const handGrad = c.createRadialGradient(-2 * s, foreLen - 2 * s, 1 * s, 0, foreLen, 9 * s);
    handGrad.addColorStop(0, '#FEF3C7');
    handGrad.addColorStop(0.65, '#FCD34D');
    handGrad.addColorStop(1, '#D97706');
    c.fillStyle = handGrad;
    c.strokeStyle = strokeColor;
    c.lineWidth = strokeW * 0.65;
    c.beginPath();
    c.arc(0, foreLen, 7.6 * s, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();

    const ex = shoulderX + Math.sin(upperAngle) * upperLen;
    const ey = shoulderY + Math.cos(upperAngle) * upperLen;
    const foreAngle = upperAngle + elbowOffsetAngle;
    const hx = ex + Math.sin(foreAngle) * foreLen;
    const hy = ey + Math.cos(foreAngle) * foreLen;

    if (showArc) {
      drawGestureArcs(c, hx + side * 6 * s, hy - 6 * s, size, localTime, side);
    }
    return { hx, hy };
  };

  const torsoY = -8 * s;
  const shoulderY = torsoY + 10 * s;

  // Draw left arm
  const leftHand = drawArm(
    -33 * s,
    shoulderY,
    armPose.leftShoulderAngle,
    armPose.leftElbowAngle,
    armPose.showLeftWaveArc,
    -1,
  );

  // 3. Volumetric 2.5D Torso (high-vis vest or work shirt)
  c.save();
  const vestGrad = c.createLinearGradient(-36 * s, torsoY, 36 * s, torsoY + 46 * s);
  if (variant === 'worker') {
    vestGrad.addColorStop(0, '#60A5FA');
    vestGrad.addColorStop(0.55, '#2563EB');
    vestGrad.addColorStop(1, '#1E3A8A');
  } else {
    vestGrad.addColorStop(0, '#FDE047');
    vestGrad.addColorStop(0.5, '#F59E0B');
    vestGrad.addColorStop(1, '#B45309');
  }
  c.fillStyle = vestGrad;
  c.strokeStyle = strokeColor;
  c.lineWidth = strokeW;
  c.beginPath();
  c.roundRect(-34 * s, torsoY - 2 * s, 68 * s, 48 * s, 16 * s);
  c.fill();
  c.stroke();

  // Specular chest highlight
  c.fillStyle = 'rgba(255,255,255,0.28)';
  c.beginPath();
  c.roundRect(-27 * s, torsoY + 3 * s, 18 * s, 32 * s, 8 * s);
  c.fill();

  // Reflective safety stripes
  c.fillStyle = '#FEF9C3';
  c.strokeStyle = 'rgba(30,32,36,0.6)';
  c.lineWidth = Math.max(1, 1.8 * s);
  c.fillRect(-20 * s, torsoY, 9.5 * s, 44 * s);
  c.strokeRect(-20 * s, torsoY, 9.5 * s, 44 * s);
  c.fillRect(10.5 * s, torsoY, 9.5 * s, 44 * s);
  c.strokeRect(10.5 * s, torsoY, 9.5 * s, 44 * s);
  c.fillRect(-33 * s, torsoY + 26 * s, 66 * s, 8.5 * s);
  c.strokeRect(-33 * s, torsoY + 26 * s, 66 * s, 8.5 * s);

  // Inner collar shirt notch
  c.fillStyle = '#E2E8F0';
  c.beginPath();
  c.moveTo(-10 * s, torsoY - 2 * s);
  c.lineTo(10 * s, torsoY - 2 * s);
  c.lineTo(0, torsoY + 12 * s);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();

  // Tablet prop when inspecting / working
  if (armPose.holdingTablet) {
    c.save();
    c.translate(leftHand.hx + 10 * s, leftHand.hy + 2 * s);
    c.rotate(-0.18);
    c.fillStyle = '#334155';
    c.strokeStyle = strokeColor;
    c.lineWidth = strokeW * 0.65;
    c.beginPath();
    c.roundRect(-14 * s, -10 * s, 28 * s, 20 * s, 4 * s);
    c.fill();
    c.stroke();
    c.fillStyle = '#38BDF8';
    c.fillRect(-10 * s, -6 * s, 20 * s, 12 * s);
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.fillRect(-9 * s, -5 * s, 9 * s, 4 * s);
    c.restore();
  }

  // 4. Right Arm (foreground gesturing arm)
  drawArm(
    33 * s,
    shoulderY,
    armPose.rightShoulderAngle,
    armPose.rightElbowAngle,
    armPose.showRightWaveArc,
    1,
  );

  // 5. Volumetric 2.5D Head, Animated Eyes, Eyebrows, Mouth & Hard Hat
  const headCenterY = -36 * s + headNodY;
  c.save();
  c.translate(0, headCenterY);
  c.rotate(headTilt);

  // Neck
  c.fillStyle = '#EAB308';
  c.strokeStyle = strokeColor;
  c.lineWidth = strokeW * 0.7;
  c.fillRect(-7 * s, 18 * s, 14 * s, 12 * s);

  // Head sphere with radial 3D skin shading
  const headGrad = c.createRadialGradient(-8 * s, -10 * s, 3 * s, 0, 0, 28 * s);
  headGrad.addColorStop(0, '#FEF3C7');
  headGrad.addColorStop(0.62, '#FCD34D');
  headGrad.addColorStop(1, '#D97706');
  c.fillStyle = headGrad;
  c.strokeStyle = strokeColor;
  c.lineWidth = strokeW;
  c.beginPath();
  c.arc(0, 0, 24.5 * s, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  // Warm cheek blush for happy/excited expressions
  if (expr === 'happy' || expr === 'excited' || action === 'cheer' || action === 'wave') {
    c.fillStyle = 'rgba(244, 63, 94, 0.28)';
    c.beginPath();
    c.ellipse(-12 * s, 7 * s, 5.5 * s, 3.2 * s, 0, 0, Math.PI * 2);
    c.ellipse(12 * s, 7 * s, 5.5 * s, 3.2 * s, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Animated Eyes (3-state blink: eyes_open -> eyes_half -> eyes_closed + live gaze-tracking pupils)
  const gx = perf.gazeX * facing * 2.8 * s;
  const gy = perf.gazeY * 2.2 * s;
  const eyeOpenScale = Math.max(0.12, perf.blinkOpen);
  const drawEye = (ex: number) => {
    const ey = 0.5 * s;
    c.save();
    c.translate(ex, ey);
    if (perf.eyeState === 'eyes_closed' || eyeOpenScale < 0.28) {
      // Closed blink / happy arc
      c.strokeStyle = strokeColor;
      c.lineWidth = Math.max(1.8, 2.6 * s);
      c.lineCap = 'round';
      c.beginPath();
      if (expr === 'excited' || action === 'cheer') {
        c.arc(0, 1.5 * s, 4.5 * s, Math.PI * 1.1, Math.PI * 1.9);
      } else {
        c.moveTo(-4.5 * s, 0);
        c.lineTo(4.5 * s, 0);
      }
      c.stroke();
    } else if (perf.eyeState === 'eyes_half' || eyeOpenScale < 0.72) {
      c.scale(1, 0.52);
      c.fillStyle = '#FFFFFF';
      c.strokeStyle = strokeColor;
      c.lineWidth = Math.max(1.4, 2.0 * s);
      c.beginPath();
      c.ellipse(0, 0, 5.1 * s, 5.6 * s, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#0F172A';
      c.beginPath();
      c.arc(gx * 0.6, gy * 0.5, 2.7 * s, 0, Math.PI * 2);
      c.fill();
      // Upper half-droop eyelid line
      c.strokeStyle = strokeColor;
      c.lineWidth = Math.max(1.8, 2.6 * s);
      c.beginPath();
      c.moveTo(-5.2 * s, -2.5 * s);
      c.lineTo(5.2 * s, -2.5 * s);
      c.stroke();
    } else {
      c.scale(1, eyeOpenScale);
      // White sclera
      c.fillStyle = '#FFFFFF';
      c.strokeStyle = strokeColor;
      c.lineWidth = Math.max(1.2, 1.7 * s);
      c.beginPath();
      c.ellipse(0, 0, 5.1 * s, 5.6 * s, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      // Pupil tracking target
      c.fillStyle = '#0F172A';
      c.beginPath();
      c.arc(gx * 0.72, gy * 0.65, 2.9 * s, 0, Math.PI * 2);
      c.fill();
      // Specular eye catchlight
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(gx * 0.72 - 1.0 * s, gy * 0.65 - 1.2 * s, 1.1 * s, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  };

  drawEye(-8.5 * s);
  drawEye(8.5 * s);

  // Expressive eyebrows
  const browLift =
    expr === 'excited' || expr === 'surprised'
      ? -4.2 * s
      : expr === 'happy'
        ? -2.2 * s
        : expr === 'focused'
          ? 1.5 * s
          : 0;
  const browTilt = expr === 'focused' ? 2.1 * s : expr === 'worried' ? -2.2 * s : 0;
  c.save();
  c.strokeStyle = strokeColor;
  c.lineWidth = Math.max(1.6, 2.4 * s);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-13 * s, -7.8 * s + browLift - browTilt * 0.4);
  c.lineTo(-4.5 * s, -8.5 * s + browLift + browTilt);
  c.moveTo(4.5 * s, -8.5 * s + browLift + browTilt);
  c.lineTo(13 * s, -7.8 * s + browLift - browTilt * 0.4);
  c.stroke();
  c.restore();

  // Expressive lip-sync / cheering mouth
  c.save();
  c.strokeStyle = strokeColor;
  c.lineWidth = Math.max(1.6, 2.5 * s);
  c.lineCap = 'round';
  if (mouth === 'wide') {
    c.fillStyle = '#7F1D1D';
    c.beginPath();
    c.arc(0, 9.5 * s, 7.6 * s, 0.08, Math.PI - 0.08);
    c.closePath();
    c.fill();
    c.stroke();
    // Bright teeth arc
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.rect(-5.4 * s, 9.8 * s, 10.8 * s, 2.8 * s);
    c.fill();
  } else if (mouth === 'open') {
    c.fillStyle = '#7F1D1D';
    c.beginPath();
    c.ellipse(0, 11.8 * s, 5.2 * s, 4.4 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (mouth === 'small') {
    c.fillStyle = '#991B1B';
    c.beginPath();
    c.ellipse(0, 11.5 * s, 3.6 * s, 2.3 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else {
    c.beginPath();
    if (expr === 'happy' || expr === 'excited') {
      c.moveTo(-7.5 * s, 9.5 * s);
      c.quadraticCurveTo(0, 16.5 * s, 7.5 * s, 9.5 * s);
    } else if (expr === 'worried') {
      c.moveTo(-6.5 * s, 13.5 * s);
      c.quadraticCurveTo(0, 8.8 * s, 6.5 * s, 13.5 * s);
    } else {
      c.moveTo(-6.5 * s, 10.5 * s);
      c.quadraticCurveTo(0, 14.5 * s, 6.5 * s, 10.5 * s);
    }
    c.stroke();
  }
  c.restore();

  // 2.5D Hard Hat Dome with gradient + specular crescent highlight
  const hatGrad = c.createLinearGradient(-28 * s, -30 * s, 26 * s, -8 * s);
  hatGrad.addColorStop(0, variant === 'worker' ? '#FFFFFF' : '#FDE047');
  hatGrad.addColorStop(0.5, variant === 'worker' ? '#E2E8F0' : '#F59E0B');
  hatGrad.addColorStop(1, variant === 'worker' ? '#94A3B8' : '#B45309');
  c.fillStyle = hatGrad;
  c.strokeStyle = strokeColor;
  c.lineWidth = strokeW;
  c.beginPath();
  c.moveTo(-27 * s, -7 * s);
  c.bezierCurveTo(-26 * s, -36 * s, 26 * s, -36 * s, 27 * s, -7 * s);
  c.closePath();
  c.fill();
  c.stroke();

  // Center helmet ridge
  c.fillStyle = variant === 'worker' ? '#CBD5E1' : '#D97706';
  c.beginPath();
  c.roundRect(-5 * s, -30 * s, 10 * s, 22 * s, 4 * s);
  c.fill();
  c.stroke();

  // Specular rim sheen on hat
  c.save();
  c.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  c.lineWidth = Math.max(1.8, 3.2 * s);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-16 * s, -15 * s);
  c.quadraticCurveTo(-11 * s, -27 * s, 2 * s, -26 * s);
  c.stroke();
  c.restore();

  // Brim
  c.fillStyle = variant === 'worker' ? '#CBD5E1' : '#D97706';
  c.beginPath();
  c.roundRect(-34 * s, -11.5 * s, 68 * s, 9 * s, 4.5 * s);
  c.fill();
  c.stroke();

  c.restore(); // head
  c.restore(); // facing flip
}

const DEFAULT_PART_Z_INDEX: Record<ModularPartRole, number> = {
  left_arm: 8,
  torso: 10,
  prop: 14,
  right_arm: 18,
  head: 20,
  eyes_open: 22,
  eyes_half: 22,
  eyes_closed: 22,
  mouth_neutral: 23,
  mouth_happy: 23,
  mouth_surprised: 23,
  hair: 24,
  badge: 26,
};

/**
 * Renders an asset composed of modular layered SVG/PNG parts with explicit pivot-aware transforms
 * (`ctx.translate(pivotX, pivotY); ctx.rotate(angleRad);`), 3-state blink swapping,
 * facial expression switching, eased arm gestures, breathing idle motion, and secondary prop motion.
 */
export function drawLayeredModularAsset(
  c: CanvasRenderingContext2D,
  size: number,
  localTime: number,
  perf: ActiveScriptPerformance,
  dirX: number,
  isMoving: boolean,
  layerDef: LayeredAssetDefinition,
  resolvePartImage: (part: LayeredAssetPart, index: number) => HTMLImageElement | null,
): void {
  const parts = layerDef.parts || [];
  if (parts.length === 0 || size <= 4) return;

  const isChar = layerDef.mode !== 'prop';
  const facing = dirX < 0 ? -1 : 1;
  const action = perf.action;
  const armPose = computeArmPose(action, localTime, isMoving);
  const gestureBlend = easeInOutCubic(clamp(localTime / 0.32, 0, 1));

  // Determine active eye state part role (with squash fallback if only eyes_open is supplied)
  const hasEyeOpen = parts.some((p) => p.role === 'eyes_open');
  const hasEyeHalf = parts.some((p) => p.role === 'eyes_half');
  const hasEyeClosed = parts.some((p) => p.role === 'eyes_closed');
  let activeEyeRole: ModularPartRole | null = perf.eyeState;
  let eyeBlinkFallbackScaleY = 1;
  if (activeEyeRole === 'eyes_closed' && !hasEyeClosed) {
    activeEyeRole = hasEyeHalf ? 'eyes_half' : hasEyeOpen ? 'eyes_open' : null;
    eyeBlinkFallbackScaleY = hasEyeHalf ? 0.25 : 0.14;
  } else if (activeEyeRole === 'eyes_half' && !hasEyeHalf) {
    activeEyeRole = hasEyeOpen ? 'eyes_open' : null;
    eyeBlinkFallbackScaleY = 0.5;
  } else if (activeEyeRole === 'eyes_open' && !hasEyeOpen) {
    activeEyeRole = hasEyeHalf ? 'eyes_half' : hasEyeClosed ? 'eyes_closed' : null;
  }

  // Determine active mouth state part role
  const hasMouthNeutral = parts.some((p) => p.role === 'mouth_neutral');
  const hasMouthHappy = parts.some((p) => p.role === 'mouth_happy');
  const hasMouthSurprised = parts.some((p) => p.role === 'mouth_surprised');
  let activeMouthRole: ModularPartRole | null = perf.mouthLayerState;
  if (activeMouthRole === 'mouth_surprised' && !hasMouthSurprised) {
    activeMouthRole = hasMouthHappy ? 'mouth_happy' : hasMouthNeutral ? 'mouth_neutral' : null;
  } else if (activeMouthRole === 'mouth_happy' && !hasMouthHappy) {
    activeMouthRole = hasMouthNeutral ? 'mouth_neutral' : hasMouthSurprised ? 'mouth_surprised' : null;
  } else if (activeMouthRole === 'mouth_neutral' && !hasMouthNeutral) {
    activeMouthRole = hasMouthHappy ? 'mouth_happy' : hasMouthSurprised ? 'mouth_surprised' : null;
  }

  // Shared eased secondary motion channels
  const breath = Math.sin(localTime * 2.2);
  const headTilt =
    action === 'nod'
      ? Math.sin(localTime * 6.0) * 0.1
      : action === 'cheer'
        ? Math.sin(localTime * 6.5) * 0.075
        : action === 'explain'
          ? Math.sin(localTime * 2.6) * 0.055
          : perf.gazeX * 0.045;
  const headBobY =
    action === 'nod'
      ? Math.max(0, Math.sin(localTime * 6.0)) * 0.025 * size
      : action === 'explain'
        ? Math.sin(localTime * 4.0) * 0.012 * size
        : breath * 0.008 * size;

  const indexed = parts
    .map((part, idx) => ({ part, idx, z: part.zIndex ?? DEFAULT_PART_Z_INDEX[part.role] ?? idx * 2 }))
    .sort((a, b) => a.z - b.z);

  c.save();
  if (isChar) {
    c.scale(facing, 1);
  }

  for (const item of indexed) {
    const { part, idx } = item;
    if (
      (part.role === 'eyes_open' || part.role === 'eyes_half' || part.role === 'eyes_closed') &&
      part.role !== activeEyeRole
    ) {
      continue;
    }
    if (
      (part.role === 'mouth_neutral' || part.role === 'mouth_happy' || part.role === 'mouth_surprised') &&
      part.role !== activeMouthRole
    ) {
      continue;
    }

    const img = resolvePartImage(part, idx);
    if (!img) continue;

    const iw = img.naturalWidth || 200;
    const ih = img.naturalHeight || 200;
    const aspect = iw > 0 && ih > 0 ? iw / ih : 1;
    const partBox = size * (part.scale ?? 1);
    const drawW = aspect >= 1 ? partBox : partBox * aspect;
    const drawH = aspect >= 1 ? partBox / aspect : partBox;
    const baseCx = (part.x ?? 0) * size;
    const baseCy = (part.y ?? 0) * size;
    const px = clamp(part.pivotX ?? 0.5, 0, 1);
    const py = clamp(part.pivotY ?? 0.5, 0, 1);

    let rotRad = ((part.rotationDeg ?? 0) * Math.PI) / 180;
    let scaleX = 1;
    let scaleY = 1;
    let shiftX = 0;
    let shiftY = 0;

    switch (part.role) {
      case 'torso': {
        scaleY = 1 + breath * 0.018;
        scaleX = 1 - breath * 0.008;
        break;
      }
      case 'head':
      case 'hair': {
        rotRad += headTilt * gestureBlend;
        shiftY += headBobY;
        break;
      }
      case 'eyes_open':
      case 'eyes_half':
      case 'eyes_closed': {
        rotRad += headTilt * gestureBlend;
        shiftY += headBobY;
        if (part.role === 'eyes_open' || part.role === 'eyes_half') {
          shiftX += perf.gazeX * facing * size * 0.008;
          shiftY += perf.gazeY * size * 0.006;
        }
        scaleY *= eyeBlinkFallbackScaleY;
        break;
      }
      case 'mouth_neutral':
      case 'mouth_happy':
      case 'mouth_surprised': {
        rotRad += headTilt * gestureBlend;
        shiftY += headBobY;
        if (perf.mouthState === 'open' || perf.mouthState === 'wide') {
          scaleY *= 1 + Math.abs(Math.sin(localTime * 11)) * 0.14;
        }
        break;
      }
      case 'left_arm': {
        // Eased delta from natural neutral left arm angle (-0.26 rad) around shoulder pivot
        rotRad += -(armPose.leftShoulderAngle - -0.26) * gestureBlend;
        shiftY += breath * 0.006 * size;
        break;
      }
      case 'right_arm': {
        // Eased delta from natural neutral right arm angle (+0.26 rad) around shoulder pivot
        rotRad += -(armPose.rightShoulderAngle - 0.26) * gestureBlend;
        shiftY += breath * 0.006 * size;
        break;
      }
      case 'badge':
      case 'prop': {
        const pop = springPopScale(localTime, 0.34, 1.08);
        const bob = Math.sin(localTime * 2.5 + idx) * 0.012 * size;
        const sway = Math.sin(localTime * 1.9 + idx) * 0.05;
        rotRad += sway;
        shiftY += bob + (part.role === 'badge' ? breath * 0.006 * size : 0);
        scaleX *= pop;
        scaleY *= pop;
        break;
      }
    }

    const pivotStageX = baseCx - drawW / 2 + px * drawW + shiftX;
    const pivotStageY = baseCy - drawH / 2 + py * drawH + shiftY;

    c.save();
    c.translate(pivotStageX, pivotStageY);
    if (rotRad !== 0) c.rotate(rotRad);
    if (scaleX !== 1 || scaleY !== 1) c.scale(scaleX, scaleY);
    c.drawImage(img, -px * drawW, -py * drawH, drawW, drawH);
    c.restore();
  }

  // Gesture motion arcs cleanly layered near gesturing hands when cheering/waving/explaining
  if (isChar && (armPose.showLeftWaveArc || armPose.showRightWaveArc)) {
    if (armPose.showLeftWaveArc) {
      drawGestureArcs(c, -size * 0.32, -size * 0.28, size, localTime, -1);
    }
    if (armPose.showRightWaveArc) {
      drawGestureArcs(c, size * 0.32, -size * 0.28, size, localTime, 1);
    }
  }

  c.restore();
}
