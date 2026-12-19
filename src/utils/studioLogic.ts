import type {
  AnimationType,
  AssetCategory,
  BackgroundTheme,
  CameraFraming,
  GeminiModelOption,
  Placement,
  ProjectData,
  ResolvedBackgroundTheme,
  SceneAtTimeResult,
  SceneItem,
  StyleConfig,
  TargetLanguage,
  TemplateType,
  TransitionType,
} from '../types/studio';
import {
  ANIMATIONS,
  BACKGROUND_THEMES,
  CAMERA_FRAMINGS,
  DEFAULT_STYLE,
  TEMPLATES,
  TRANSITIONS,
} from './defaults';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

export function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function containsSinhala(text: string): boolean {
  return /[\u0D80-\u0DFF]/.test(String(text || ''));
}

export function getEffectiveFontFamily(baseFont: string, text: string): string {
  const cleanBase = String(baseFont || 'system-ui, sans-serif');
  if (containsSinhala(text)) {
    const sinhalaStack = '"Noto Sans Sinhala", "Nirmala UI", "Iskoola Pota"';
    if (cleanBase.toLowerCase().includes('noto sans sinhala')) {
      return cleanBase;
    }
    return `${sinhalaStack}, ${cleanBase}`;
  }
  return cleanBase;
}

/**
 * Splits narration/captions strictly on whitespace so Sinhala combining marks
 * (hal kirima, pillam, ZWJ ligatures) are never broken mid-character or mid-syllable.
 */
export function splitCaptionWords(text: string): string[] {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  return trimmed.split(/\s+/).filter(Boolean);
}

export function sanitizeSvgContent(rawSvg: string): string {
  let content = String(rawSvg || '').trim();
  content = content.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  content = content.replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '');
  content = content.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  content = content.replace(
    /\s(xlink:href|href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi,
    '',
  );
  return content;
}

export function normalizeSvgMarkup(rawSvg: string, width = 400, height = 400): string {
  let content = sanitizeSvgContent(rawSvg);
  if (/^<svg[\s>]/i.test(content)) {
    const innerMatch = content.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/i);
    if (innerMatch) {
      content = innerMatch[1];
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="${width}" height="${height}">${content}</svg>`;
}

export function normalizeStyle(raw: unknown): StyleConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<StyleConfig>) : {};
  return {
    ...DEFAULT_STYLE,
    ...obj,
    palette: {
      ...DEFAULT_STYLE.palette,
      ...(obj.palette && typeof obj.palette === 'object' ? obj.palette : {}),
    },
    fonts: {
      ...DEFAULT_STYLE.fonts,
      ...(obj.fonts && typeof obj.fonts === 'object' ? obj.fonts : {}),
    },
    caption_pill: {
      ...DEFAULT_STYLE.caption_pill,
      ...(obj.caption_pill && typeof obj.caption_pill === 'object' ? obj.caption_pill : {}),
    },
  };
}

function isValidTemplate(val: unknown): val is TemplateType {
  return TEMPLATES.some((t) => t.value === val);
}

function isValidBackgroundTheme(val: unknown): val is BackgroundTheme {
  return BACKGROUND_THEMES.some((b) => b.value === val);
}

function isValidTransition(val: unknown): val is TransitionType {
  return TRANSITIONS.some((t) => t.value === val);
}

function isValidCameraFraming(val: unknown): val is CameraFraming {
  return CAMERA_FRAMINGS.some((c) => c.value === val);
}

function isValidAnimation(val: unknown): val is AnimationType {
  return ANIMATIONS.some((a) => a.value === val);
}

export function resolveBackgroundTheme(
  scene: Pick<SceneItem, 'background_theme' | 'template' | 'heading' | 'subtext' | 'narration'>,
): ResolvedBackgroundTheme {
  if (
    scene.background_theme &&
    scene.background_theme !== 'auto' &&
    isValidBackgroundTheme(scene.background_theme)
  ) {
    return scene.background_theme;
  }

  const hay = `${scene.heading} ${scene.subtext} ${scene.narration}`.toLowerCase();

  // Tunnel / underground rock cross-section
  if (
    /(tunnel|underground|bore|boring|tbm|drill|excavat|rock strata|geolog|cavern|mine|subway|උමග|උමං|පාෂාණ|භූගත|විදුම්)/.test(
      hay,
    )
  ) {
    return 'tunnel_rock';
  }

  // Surveying / optical / laser / coordinate grid
  if (
    /(survey|total station|prism|theodolite|coordinate|laser|align|topo|blueprint|grid|gps|gnss|satellite|radar|මිනුම්|ප්‍රිස්ම|ලේසර්|චන්ද්‍රිකා|සිතියම්|ජාල)/.test(
      hay,
    )
  ) {
    return 'surveying_grid';
  }

  // Mountain / sky / outdoor terrain
  if (
    /(mountain|hill|valley|sky|cloud|outdoor|terrain|ridge|summit|landscape|highway|bridge|forest|කඳු|කන්ද|අහස|පරිසර)/.test(
      hay,
    )
  ) {
    return 'mountain_sky';
  }

  // Split comparison template or explicit compare keywords
  if (
    scene.template === 'split_comparison' ||
    /(vs\.?|versus|compare|comparison|before.+after|සංසන්දන)/.test(hay)
  ) {
    return 'comparison_backdrop';
  }

  return 'clean_studio';
}

export function classifyAssetCategory(assetId: string, label = ''): AssetCategory {
  const hay = `${assetId} ${label}`.toLowerCase();

  if (
    /(person|engineer|worker|surveyor|human|man|woman|crew|operator|architect|team|people|user|creator|ඉංජිනේරු|සේවක|මිනිසා)/.test(
      hay,
    )
  ) {
    return 'person';
  }
  if (
    /(tbm|drill|bore|boring|cutter|machine|excavator|rig|crane|engine|pump|truck|robot|gear|hammer|saw|යන්ත්‍ර|විදුම්)/.test(
      hay,
    )
  ) {
    return 'machine';
  }
  if (
    /(total_station|totalstation|station|prism|laser|satellite|sensor|beacon|antenna|radar|gnss|gps|optical|camera|lidar|signal|theodolite|ප්‍රිස්ම|චන්ද්‍රිකා|ලේසර්|සංවේදක)/.test(
      hay,
    )
  ) {
    return 'optical';
  }
  if (
    /(mountain|hill|wall|building|tunnel|rock|cliff|bridge|tower|arch|portal|pillar|ground|structure|house|dam|foundation|කන්ද|කඳු|බිත්ති|උමග|ගොඩනැගි)/.test(
      hay,
    )
  ) {
    return 'structure';
  }
  return 'general';
}

export function resolveCharacterAnimation(
  rawAction: unknown,
  assetId: string,
  label = '',
  narration = '',
): AnimationType {
  const category = classifyAssetCategory(assetId, label);
  const actionStr = typeof rawAction === 'string' ? rawAction.trim().toLowerCase() : '';
  const narr = narration.toLowerCase();

  if (category === 'person') {
    if (actionStr === 'walk' || actionStr === 'point_inspect' || actionStr === 'stand_idle') {
      return actionStr;
    }
    if (actionStr === 'fade_in') return 'fade_in';
    if (/(walk|move|step|cross|approach|enter|ඇවිද|ගමන්)/.test(narr)) return 'walk';
    if (/(point|inspect|check|measure|look|examine|verify|පරීක්ෂා|මනි)/.test(narr))
      return 'point_inspect';
    return 'stand_idle';
  }

  if (category === 'structure') {
    if (actionStr === 'static' || actionStr === 'fade_in' || actionStr === 'zoom_in') {
      return actionStr;
    }
    return 'static';
  }

  if (category === 'machine') {
    if (isValidAnimation(actionStr)) {
      if (
        actionStr === 'drill_bore' ||
        actionStr === 'operate_steady' ||
        actionStr === 'fade_in' ||
        actionStr === 'static'
      ) {
        return actionStr;
      }
    }
    if (/(drill|bore|excavat|cut|dig|carve|tunnel|විදුම්|කැණීම්)/.test(narr)) return 'drill_bore';
    return 'operate_steady';
  }

  if (category === 'optical') {
    if (isValidAnimation(actionStr)) {
      if (
        actionStr === 'laser_sweep' ||
        actionStr === 'pulse_ping' ||
        actionStr === 'orbit_float' ||
        actionStr === 'static' ||
        actionStr === 'fade_in'
      ) {
        return actionStr;
      }
    }
    if (/(satellite|orbit|space|aerial|drone|චන්ද්‍රිකා)/.test(`${assetId} ${label} ${narr}`)) {
      return 'orbit_float';
    }
    if (
      /(laser|beam|aim|align|target|sweep|total_station|station|prism|ලේසර්|ප්‍රිස්ම)/.test(
        `${assetId} ${label} ${narr}`,
      )
    ) {
      return 'laser_sweep';
    }
    return 'pulse_ping';
  }

  if (isValidAnimation(actionStr)) {
    return actionStr;
  }

  return 'zoom_in';
}

export function normalizeProject(raw: unknown): ProjectData {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const validStyleIds = ['clean_vector', 'paper_puppet', 'whiteboard_sketch', 'retro_crt', 'pixel_art'];
  const rawStyleId = typeof input.style_id === 'string' ? input.style_id.trim() : '';

  const proj: ProjectData = {
    title:
      typeof input.title === 'string' && input.title.trim() ? input.title : 'Untitled Story',
    style_id: validStyleIds.includes(rawStyleId)
      ? (rawStyleId as import('../types/studio').StyleId)
      : undefined,
    skill_id:
      typeof input.skill_id === 'string' && input.skill_id.trim()
        ? input.skill_id.trim()
        : undefined,
    format: input.format === 'long' ? 'long' : input.format === 'short' ? 'short' : undefined,
    paper_grain: typeof input.paper_grain === 'boolean' ? input.paper_grain : undefined,
    wpm:
      Number.isFinite(Number(input.wpm)) && Number(input.wpm) >= 80 && Number(input.wpm) <= 240
        ? Math.round(Number(input.wpm))
        : undefined,
    assets: {},
    scenes: [],
  };

  if (input.assets && typeof input.assets === 'object') {
    for (const [k, val] of Object.entries(input.assets as Record<string, unknown>)) {
      if (typeof val === 'string') {
        proj.assets[k] = sanitizeSvgContent(val);
      } else if (
        val &&
        typeof val === 'object' &&
        'svg' in val &&
        typeof (val as { svg: unknown }).svg === 'string'
      ) {
        proj.assets[k] = sanitizeSvgContent(String((val as { svg: string }).svg));
      }
    }
  }

  const rawScenes = Array.isArray(input.scenes) ? input.scenes : [];
  proj.scenes = rawScenes.map((item, idx): SceneItem => {
    const s = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const narration = String(s.narration ?? '');
    const placements: Placement[] = [];

    const parsePlacement = (
      p: Record<string, unknown>,
      defaultScale = 1.0,
      defaultY = 0.54,
    ): Placement => {
      const asset_id = String(p.asset_id ?? '');
      const label = String(p.label ?? p.text ?? '');
      const baseX = clamp(Number(p.x ?? p.from_x ?? 0.5), 0, 1);
      const baseY = clamp(Number(p.y ?? p.from_y ?? defaultY), 0, 1);
      const hasFromX = p.from_x !== undefined && Number.isFinite(Number(p.from_x));
      const hasFromY = p.from_y !== undefined && Number.isFinite(Number(p.from_y));
      const hasToX = p.to_x !== undefined && Number.isFinite(Number(p.to_x));
      const hasToY = p.to_y !== undefined && Number.isFinite(Number(p.to_y));

      const rawAct = p.action ?? p.animation;
      const animation = resolveCharacterAnimation(rawAct, asset_id, label, narration);

      const placement: Placement = {
        asset_id,
        x: baseX,
        y: baseY,
        scale: clamp(Number(p.scale ?? defaultScale), 0.1, 4),
        animation,
        label,
      };

      if (hasFromX || hasToX) {
        placement.from_x = clamp(hasFromX ? Number(p.from_x) : baseX, 0, 1);
        placement.to_x = clamp(hasToX ? Number(p.to_x) : baseX, 0, 1);
      }
      if (hasFromY || hasToY) {
        placement.from_y = clamp(hasFromY ? Number(p.from_y) : baseY, 0, 1);
        placement.to_y = clamp(hasToY ? Number(p.to_y) : baseY, 0, 1);
      }
      if (typeof p.target_asset_id === 'string' && p.target_asset_id.trim()) {
        placement.target_asset_id = p.target_asset_id.trim();
      }
      if (typeof p.pose === 'string' && p.pose.trim()) {
        placement.pose = p.pose.trim();
      }
      if (
        p.mouth_state === 'closed' ||
        p.mouth_state === 'small' ||
        p.mouth_state === 'open' ||
        p.mouth_state === 'wide'
      ) {
        placement.mouth_state = p.mouth_state;
      }
      return placement;
    };

    if (Array.isArray(s.placements) && s.placements.length > 0) {
      for (const rawP of s.placements) {
        if (!rawP || typeof rawP !== 'object') continue;
        placements.push(parsePlacement(rawP as Record<string, unknown>, 1.0, 0.54));
      }
    } else if (typeof s.asset_id === 'string' && s.asset_id) {
      placements.push(parsePlacement(s, 1.2, 0.55));
    }

    if (Array.isArray(s.callouts)) {
      for (const rawC of s.callouts) {
        if (!rawC || typeof rawC !== 'object') continue;
        placements.push(parsePlacement(rawC as Record<string, unknown>, 0.8, 0.5));
      }
    }

    const steps = Array.isArray(s.steps)
      ? s.steps.map((rawStep) => {
          const st =
            rawStep && typeof rawStep === 'object' ? (rawStep as Record<string, unknown>) : {};
          return {
            title: String(st.title ?? 'Step'),
            detail: String(st.detail ?? ''),
          };
        })
      : [];

    const numericMetric = Number(s.metric_value);
    const rawBg = s.background_theme ?? s.background;
    const rawTransition = s.transition;
    const rawCamera = s.camera ?? s.camera_framing ?? s.framing;

    const validMoods = ['auto', 'morning', 'noon', 'peach', 'gold', 'violet_storm', 'rose_dawn', 'night'];
    const rawMood = typeof s.palette_mood === 'string' ? s.palette_mood : undefined;
    const validWeather = ['none', 'rain', 'wind', 'storm'];
    const rawWeather = typeof s.weather === 'string' ? s.weather : undefined;
    const validBeds = ['none', 'rain', 'wind', 'sea', 'surf', 'water', 'room'];
    const rawBed = typeof s.sfx_bed === 'string' ? s.sfx_bed : undefined;
    const validShots = [
      'none', 'whoosh', 'thunder', 'hit', 'wood', 'creak', 'splash',
      'stamp', 'pop', 'tick', 'chime', 'bell', 'hammer', 'gull', 'rise',
    ];
    const rawShot = typeof s.sfx_hit === 'string' ? s.sfx_hit : undefined;
    const rawCard =
      s.hud_card && typeof s.hud_card === 'object' ? (s.hud_card as Record<string, unknown>) : null;
    const validCardTypes = ['none', 'name_card', 'big_number', 'stamp', 'date_card'];
    const hud_card =
      rawCard && typeof rawCard.type === 'string' && validCardTypes.includes(rawCard.type)
        ? {
            type: rawCard.type as import('../types/studio').HudCardType,
            title: String(rawCard.title ?? ''),
            subtitle: rawCard.subtitle !== undefined ? String(rawCard.subtitle) : undefined,
            from_value: Number.isFinite(Number(rawCard.from_value))
              ? Number(rawCard.from_value)
              : undefined,
            to_value: Number.isFinite(Number(rawCard.to_value))
              ? Number(rawCard.to_value)
              : undefined,
            suffix: rawCard.suffix !== undefined ? String(rawCard.suffix) : undefined,
            at_pct: Number.isFinite(Number(rawCard.at_pct)) ? Number(rawCard.at_pct) : undefined,
          }
        : undefined;

    return {
      id: typeof s.id === 'string' && s.id ? s.id : `sc_${Date.now()}_${idx}`,
      template: isValidTemplate(s.template) ? s.template : 'story_beat',
      beat_role:
        typeof s.beat_role === 'string' && s.beat_role.trim() ? s.beat_role.trim() : undefined,
      transition: isValidTransition(rawTransition) ? rawTransition : 'fade',
      camera: isValidCameraFraming(rawCamera) ? rawCamera : 'wide',
      background_theme: isValidBackgroundTheme(rawBg) ? rawBg : 'auto',
      palette_mood:
        rawMood && validMoods.includes(rawMood)
          ? (rawMood as import('../types/studio').PaletteMood)
          : undefined,
      weather:
        rawWeather && validWeather.includes(rawWeather)
          ? (rawWeather as import('../types/studio').WeatherType)
          : undefined,
      hud_card,
      sfx_bed:
        rawBed && validBeds.includes(rawBed)
          ? (rawBed as import('../types/studio').SfxBedType)
          : undefined,
      sfx_hit:
        rawShot && validShots.includes(rawShot)
          ? (rawShot as import('../types/studio').SfxOneShotType)
          : undefined,
      heading: String(s.heading ?? ''),
      subtext: String(s.subtext ?? ''),
      narration,
      duration_sec: Math.max(0.5, Number(s.duration_sec) || 5.0),
      placements,
      left_title: String(s.left_title ?? 'Before'),
      left_text: String(s.left_text ?? ''),
      right_title: String(s.right_title ?? 'After'),
      right_text: String(s.right_text ?? ''),
      steps,
      metric_value:
        Number.isFinite(numericMetric) && s.metric_value !== '' && s.metric_value !== undefined
          ? numericMetric
          : 0,
      metric_prefix: String(s.metric_prefix ?? ''),
      metric_suffix: String(s.metric_suffix ?? ''),
      metric_label: String(s.metric_label ?? ''),
    };
  });

  const rawTarget = Number(input.target_duration_sec);
  if (Number.isFinite(rawTarget) && rawTarget >= 10) {
    proj.target_duration_sec = Math.round(clamp(rawTarget, 10, 600));
  } else {
    const sum = getTotalDuration(proj.scenes);
    if (sum > 0) {
      proj.target_duration_sec = Math.round(clamp(sum, 10, 600));
    }
  }

  return proj;
}

export function getTotalDuration(scenes: SceneItem[]): number {
  return Math.round(scenes.reduce((acc, s) => acc + Math.max(0.5, s.duration_sec || 0), 0) * 10) / 10;
}

export function getSceneAtTime(scenes: SceneItem[], t: number): SceneAtTimeResult | null {
  if (scenes.length === 0) return null;
  let elapsed = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const dur = Math.max(0.5, scene.duration_sec || 0);
    if (t < elapsed + dur || i === scenes.length - 1) {
      return {
        scene,
        index: i,
        localTime: clamp(t - elapsed, 0, dur),
        startTime: elapsed,
        duration: dur,
      };
    }
    elapsed += dur;
  }
  return null;
}

export function getSceneStartTime(scenes: SceneItem[], index: number): number {
  let t = 0;
  for (let i = 0; i < index && i < scenes.length; i++) {
    t += Math.max(0.5, scenes[i].duration_sec || 0);
  }
  return t;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

export interface DurationPacing {
  targetDurationSec: number;
  minScenes: number;
  maxScenes: number;
  recommendedScenes: number;
  avgSceneSec: number;
  wordsPerSecond: number;
  totalWords: number;
  wordsPerScene: number;
}

export function computeDurationPacing(
  targetDurationSec: number,
  targetLanguage: TargetLanguage = 'en',
): DurationPacing {
  const target = clamp(Math.round(Number(targetDurationSec) || 60), 10, 600);
  // Natural spoken narration pace: ~144 WPM English, ~108 WPM Sinhala (longer words)
  const wordsPerSecond = targetLanguage === 'si' ? 1.8 : 2.4;
  // Story beat cadence scales smoothly with total video length (5-9s per beat)
  const avgBeatSec = target <= 45 ? 5.5 : target <= 90 ? 6.5 : target <= 180 ? 7.5 : 8.5;
  const recommendedScenes = Math.max(3, Math.round(target / avgBeatSec));
  const minScenes = Math.max(3, recommendedScenes - Math.max(1, Math.floor(recommendedScenes * 0.18)));
  const maxScenes = recommendedScenes + Math.max(1, Math.ceil(recommendedScenes * 0.18));
  const totalWords = Math.round(target * wordsPerSecond);
  const wordsPerScene = Math.max(6, Math.round(totalWords / recommendedScenes));

  return {
    targetDurationSec: target,
    minScenes,
    maxScenes,
    recommendedScenes,
    avgSceneSec: Math.round((target / recommendedScenes) * 10) / 10,
    wordsPerSecond,
    totalWords,
    wordsPerScene,
  };
}

/**
 * Proportionally scales scene durations so their sum matches targetDurationSec precisely,
 * rounding to 0.1s while keeping each scene at least 0.5s when possible.
 */
export function fitScenesToTargetDuration(
  scenes: SceneItem[],
  targetDurationSec: number,
): SceneItem[] {
  if (scenes.length === 0) return [];
  const target = Math.max(scenes.length * 0.5, Math.round(Number(targetDurationSec) * 10) / 10);
  const currentTotal = getTotalDuration(scenes);

  if (currentTotal <= 0) {
    const even = Math.round((target / scenes.length) * 10) / 10;
    const next = scenes.map((sc) => ({ ...sc, duration_sec: Math.max(0.5, even) }));
    const diff = Math.round((target - getTotalDuration(next)) * 10) / 10;
    if (next.length > 0 && Math.abs(diff) > 0) {
      next[next.length - 1] = {
        ...next[next.length - 1],
        duration_sec: Math.max(0.5, Math.round((next[next.length - 1].duration_sec + diff) * 10) / 10),
      };
    }
    return next;
  }

  const ratio = target / currentTotal;
  const scaled = scenes.map((sc) => ({
    ...sc,
    duration_sec: Math.max(0.5, Math.round(Math.max(0.5, sc.duration_sec) * ratio * 10) / 10),
  }));

  // Adjust rounding remainder on the longest scene (that can absorb diff without dropping below 0.5s)
  const remainder = Math.round((target - getTotalDuration(scaled)) * 10) / 10;
  if (Math.abs(remainder) >= 0.05) {
    let bestIdx = scaled.length - 1;
    let bestDur = -1;
    scaled.forEach((sc, idx) => {
      if (sc.duration_sec + remainder >= 0.5 && sc.duration_sec > bestDur) {
        bestDur = sc.duration_sec;
        bestIdx = idx;
      }
    });
    scaled[bestIdx] = {
      ...scaled[bestIdx],
      duration_sec: Math.max(0.5, Math.round((scaled[bestIdx].duration_sec + remainder) * 10) / 10),
    };
  }

  return scaled;
}

export interface CameraTransform {
  scale: number;
  translateX: number;
  translateY: number;
}

export function computeCameraTransform(
  camera: CameraFraming | undefined,
  progress: number,
  width: number,
  height: number,
): CameraTransform {
  const p = easeInOutQuad(clamp(progress, 0, 1));
  switch (camera) {
    case 'medium':
      return { scale: 1.07 + 0.02 * p, translateX: 0, translateY: -height * 0.012 * p };
    case 'close_up':
      return { scale: 1.15 + 0.03 * p, translateX: 0, translateY: -height * 0.02 };
    case 'slow_zoom_in':
      return { scale: 1.0 + 0.12 * p, translateX: 0, translateY: -height * 0.01 * p };
    case 'pan_left':
      return { scale: 1.08, translateX: width * (0.03 - 0.06 * p), translateY: 0 };
    case 'pan_right':
      return { scale: 1.08, translateX: width * (-0.03 + 0.06 * p), translateY: 0 };
    case 'wide':
    default:
      return { scale: 1.0 + 0.015 * p, translateX: 0, translateY: 0 };
  }
}

export function getPlacementPathCoords(p: Placement, progress: number) {
  const startX = p.from_x !== undefined && Number.isFinite(p.from_x) ? p.from_x : p.x;
  const startY = p.from_y !== undefined && Number.isFinite(p.from_y) ? p.from_y : p.y;
  const endX = p.to_x !== undefined && Number.isFinite(p.to_x) ? p.to_x : p.x;
  const endY = p.to_y !== undefined && Number.isFinite(p.to_y) ? p.to_y : p.y;

  const dx = endX - startX;
  const dy = endY - startY;
  const dist = Math.hypot(dx, dy);
  const isMoving = dist > 0.008;
  const eased = easeInOutQuad(progress);

  return {
    x: startX + dx * eased,
    y: startY + dy * eased,
    startX,
    startY,
    endX,
    endY,
    dx,
    dy,
    dirX: dx < -0.005 ? -1 : 1,
    isMoving,
  };
}

export interface PlacementTransform {
  baseXNorm: number;
  baseYNorm: number;
  offsetX: number;
  offsetY: number;
  rotationRad: number;
  animScale: number;
  animScaleX: number;
  animScaleY: number;
  alpha: number;
  isMoving: boolean;
  dirX: number;
  progress: number;
}

export function computePlacementTransform(
  p: Placement,
  localTime: number,
  duration = 5.0,
): PlacementTransform {
  const dur = Math.max(0.5, duration || 5.0);
  const progress = clamp(localTime / dur, 0, 1);
  const path = getPlacementPathCoords(p, progress);
  const enter = easeOutCubic(localTime / 0.55);

  let offsetX = 0;
  let offsetY = 0;
  let rotationRad = 0;
  let animScale = 1;
  let animScaleX = 1;
  let animScaleY = 1;
  let alpha = 1;

  switch (p.animation) {
    case 'walk': {
      alpha = easeOutCubic(localTime / 0.35);
      const stride = localTime * 7.5;
      offsetY = -Math.abs(Math.sin(stride)) * (path.isMoving ? 14 : 6);
      rotationRad = Math.sin(stride) * 0.045 + (path.isMoving ? path.dirX * 0.04 : 0);
      break;
    }
    case 'point_inspect': {
      alpha = enter;
      rotationRad = Math.sin(localTime * 1.9) * 0.035;
      offsetY = Math.sin(localTime * 1.9) * 3;
      break;
    }
    case 'stand_idle': {
      alpha = enter;
      const breath = Math.sin(localTime * 2.2) * 0.018;
      animScaleY = 1 + breath;
      animScaleX = 1 - breath * 0.35;
      break;
    }
    case 'drill_bore': {
      alpha = easeOutCubic(localTime / 0.35);
      offsetX =
        Math.sin(localTime * 34) * 3.2 + (path.isMoving ? path.dirX * 4 * Math.sin(localTime * 8) : 0);
      offsetY = Math.cos(localTime * 29) * 2.4;
      rotationRad = Math.sin(localTime * 24) * 0.018;
      break;
    }
    case 'operate_steady': {
      alpha = enter;
      offsetY = Math.sin(localTime * 18) * 1.6;
      rotationRad = Math.sin(localTime * 12) * 0.008;
      break;
    }
    case 'laser_sweep':
    case 'pulse_ping': {
      alpha = enter;
      break;
    }
    case 'orbit_float': {
      alpha = enter;
      offsetX = Math.sin(localTime * 1.1) * 14;
      offsetY = Math.sin(localTime * 2.2) * 10;
      rotationRad = Math.sin(localTime * 0.9) * 0.05;
      break;
    }
    case 'static': {
      alpha = 1;
      break;
    }
    case 'fade_in': {
      alpha = enter;
      break;
    }
    case 'zoom_in': {
      alpha = enter;
      animScale = 0.72 + 0.28 * enter;
      break;
    }
    case 'slide_left': {
      alpha = enter;
      offsetX = (1 - enter) * 180;
      break;
    }
    case 'slide_right': {
      alpha = enter;
      offsetX = (enter - 1) * 180;
      break;
    }
    case 'float': {
      alpha = enter;
      offsetY = Math.sin(localTime * 2.8) * 14;
      break;
    }
    case 'pulse': {
      alpha = enter;
      animScale = (0.9 + 0.1 * enter) * (1 + Math.sin(localTime * 4) * 0.045);
      break;
    }
    default:
      alpha = enter;
      break;
  }

  return {
    baseXNorm: path.x,
    baseYNorm: path.y,
    offsetX,
    offsetY,
    rotationRad,
    animScale,
    animScaleX,
    animScaleY,
    alpha,
    isMoving: path.isMoving,
    dirX: path.dirX,
    progress,
  };
}

export function buildStrictAIPrompt(
  styleConfig: StyleConfig,
  topic: string,
  durationSec: number,
  targetLanguage: TargetLanguage = 'en',
) {
  const pal = styleConfig.palette;
  const pacing = computeDurationPacing(durationSec, targetLanguage);
  const languageRule =
    targetLanguage === 'si'
      ? `LANGUAGE RULE (SINHALA):
- Write ALL viewer-facing text ("title", "heading", "narration", "label", and "beat_role") in natural, clear, grammatically accurate Sinhala (සිංහල Unicode script).
- Keep ALL JSON keys, "id", "asset_id", "target_asset_id", "template", "background_theme", "transition", "camera", and "action"/"animation" enum values in English snake_case.
- Pace Sinhala narration naturally at ~${pacing.wordsPerSecond} words/sec (approx. ${pacing.wordsPerScene} words per scene, ~${pacing.totalWords} words total).`
      : `LANGUAGE RULE (ENGLISH):
- Write all viewer-facing text in clear, evocative, spoken-style English.
- Pace English narration naturally at ~${pacing.wordsPerSecond} words/sec (approx. ${pacing.wordsPerScene} words per scene, ~${pacing.totalWords} words total).`;

  const systemPrompt = `You are a visual storytelling director and 2D flat-vector animator.
Design a FREEFORM, CONTINUOUS VISUAL STORY — NOT a rigid slide deck or fixed template formula (do NOT use title_hook, step_timeline, split_comparison, or metric_counter slides).
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "title": "Short evocative story title",
  "target_duration_sec": ${pacing.targetDurationSec},
  "assets": {
    "asset_key_snake_case": "<circle .../><rect .../><path .../>"
  },
  "scenes": [
    {
      "id": "sc_1",
      "template": "story_beat",
      "beat_role": "Opening Moment | Developing Situation | Turning Point | Mechanism | Climax | Outcome | Takeaway",
      "transition": "cut | fade | pan_left | zoom_through",
      "camera": "wide | medium | close_up | pan_left | pan_right | slow_zoom_in",
      "background_theme": "clean_studio | mountain_sky | tunnel_rock | surveying_grid | comparison_backdrop",
      "heading": "Optional minimal 0-5 word beat title (leave empty string when pure visual action is stronger)",
      "narration": "Natural spoken story narration timed for this beat.",
      "duration_sec": ${pacing.avgSceneSec},
      "placements": [
        {
          "asset_id": "asset_key_snake_case",
          "from_x": 0.25,
          "from_y": 0.58,
          "to_x": 0.72,
          "to_y": 0.58,
          "scale": 1.0,
          "action": "walk | point_inspect | stand_idle | drill_bore | operate_steady | laser_sweep | pulse_ping | orbit_float | static | fade_in | zoom_in",
          "label": "Optional minimal 1-2 word callout (prefer empty string unless essential)",
          "target_asset_id": "Optional prism/target asset_id when action is laser_sweep"
        }
      ]
    }
  ]
}

${languageRule}

STRICT NARRATIVE ARC & CONTINUITY RULES:
1. Build an ORGANIC VISUAL STORY ARC tailored uniquely to this topic (for example: Opening Moment or Mystery → Developing Situation / Process → Turning Point / Mechanism → Climax / Outcome → Takeaway). Vary beat order, pacing, and visual surprises so every video feels distinct and cinematic rather than repeating a template formula.
2. Carry the SAME characters, machines, and environments naturally across consecutive scenes. Reuse asset keys from "assets" so viewers follow a continuous world.
3. Keep each scene visually clean and full-bleed: match "background_theme" to the physical setting, keep on-screen text minimal (0-5 word heading or empty string, minimal labels), and let physical motion carry the explanation.
4. Vary "camera" framing ("wide", "medium", "close_up", "pan_left", "pan_right", "slow_zoom_in") and "transition" ("cut", "fade", "pan_left", "zoom_through") between beats for cinematic rhythm. Avoid repeating the exact same camera shot three times in a row.

STRICT DURATION & PACING RULES:
5. Target total runtime is EXACTLY ${pacing.targetDurationSec} seconds.
6. Generate between ${pacing.minScenes} and ${pacing.maxScenes} visual story beats (recommended: ${pacing.recommendedScenes} beats, averaging ~${pacing.avgSceneSec}s each, varying short punchy beats with longer explanatory beats).
7. Total spoken narration across all scenes MUST be approximately ${pacing.totalWords} words so it reads comfortably in ${pacing.targetDurationSec} seconds.
8. The EXACT mathematical sum of scenes[].duration_sec MUST equal ${pacing.targetDurationSec} seconds (within ±1.0s).

SVG & CHARACTER-MATCHED PATH MOTION RULES:
9. Every SVG in "assets" MUST contain clean flat-vector primitives (<circle>, <rect>, <path>, <polygon>, <ellipse>, <line>) inside a 0 0 200 200 viewBox using palette colors: primary=${pal.primary}, secondary=${pal.secondary}, accent=${pal.accent}, danger=${pal.danger}, surface=${pal.surface}, text=${pal.text_primary}.
10. For every placement, explicitly pick "action", "from_x", "from_y", "to_x", and "to_y" based on what that asset is physically doing in the narration:
   - People (engineer, worker, surveyor): "walk" (different from_x/to_x along path), "point_inspect", or "stand_idle" — NEVER spinning, floating, or flying.
   - Machines & Tools (TBM, drill, excavator): "drill_bore" (advancing toward target face) or "operate_steady".
   - Optical / Signal Devices (Total Station, Prism, Satellite): "laser_sweep" (include "target_asset_id"), "pulse_ping", or "orbit_float" (satellites only).
   - Static Structures (mountain, building, tunnel wall, arch): firmly anchored with identical from_x/to_x and from_y/to_y using "static", "fade_in", or "zoom_in" — NEVER bouncing or sliding.
11. Keep placements inside safe 9:16 margins (x between 0.16 and 0.84, y between 0.34 and 0.68 so subtle headings at top and captions at bottom remain clear).`;

  const langLabel = targetLanguage === 'si' ? ' in Sinhala (සිංහල)' : ' in English';
  const userPrompt = `Create a ${pacing.targetDurationSec}-second vertical 9:16 freeform flat-vector visual story${langLabel} about: "${topic}". Use ${pacing.minScenes}–${pacing.maxScenes} varied story_beat scenes (~${pacing.totalWords} total spoken words) whose duration_sec values sum to ${pacing.targetDurationSec} seconds.`;
  return { systemPrompt, userPrompt };
}

export function extractJsonFromAIResponse(text: string): unknown {
  let cleaned = String(text || '').trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
}

export function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return structuredClone(fallback);
    return JSON.parse(raw) as T;
  } catch {
    return structuredClone(fallback);
  }
}

export function saveJsonStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in restricted private browsing modes
  }
}

export function downloadJsonFile(filename: string, obj: unknown): void {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

interface RawGeminiModel {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
}

export function parseGeminiModelsList(rawModels: unknown): GeminiModelOption[] {
  if (!Array.isArray(rawModels)) return [];

  const seen = new Set<string>();
  const parsed: GeminiModelOption[] = [];

  for (const item of rawModels) {
    if (!item || typeof item !== 'object') continue;
    const m = item as RawGeminiModel;
    const methods = Array.isArray(m.supportedGenerationMethods)
      ? m.supportedGenerationMethods
      : [];
    if (!methods.includes('generateContent')) continue;

    const rawName = String(m.name || '').trim();
    const id = rawName.replace(/^models\//, '');
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const displayName = String(m.displayName || '').trim();
    const label =
      displayName && displayName.toLowerCase() !== id.toLowerCase()
        ? `${id} — ${displayName}`
        : id;

    parsed.push({
      id,
      label,
      description: m.description ? String(m.description).trim() : undefined,
    });
  }

  return parsed.sort((a, b) => {
    const rank = (id: string) => {
      if (id === 'gemini-helium') return 0;
      if (id.startsWith('gemini-4-')) return 1;
      if (id.startsWith('gemini-3.5-')) return 2;
      if (id.startsWith('gemini-3')) return 3;
      if (id.startsWith('gemini-2.5-')) return 4;
      if (id.startsWith('gemini-')) return 5;
      return 6;
    };
    const diff = rank(a.id) - rank(b.id);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
}

export function buildFullScriptText(scenes: SceneItem[]): string {
  return scenes
    .map((sc) => String(sc.narration || '').trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * Matches total scene durations to a loaded voiceover audio track.
 * Weights each scene by its spoken narration word count so longer lines
 * receive proportionally more time for natural caption and transition sync.
 */
export function matchScenesToAudioDuration(
  scenes: SceneItem[],
  audioDurationSec: number,
): SceneItem[] {
  if (scenes.length === 0) return [];
  const target = Math.max(scenes.length * 0.5, Math.round(Number(audioDurationSec) * 10) / 10);
  const wordCounts = scenes.map((sc) => splitCaptionWords(sc.narration).length);
  const totalWords = wordCounts.reduce((acc, n) => acc + n, 0);

  if (totalWords <= 0) {
    return fitScenesToTargetDuration(scenes, target);
  }

  // Give silent beats a small baseline weight (2 words equivalent) so visuals stay visible
  const weights = wordCounts.map((wc) => Math.max(2, wc));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  const scaled = scenes.map((sc, idx) => ({
    ...sc,
    duration_sec: Math.max(0.5, Math.round(((weights[idx] / totalWeight) * target) * 10) / 10),
  }));

  const remainder = Math.round((target - getTotalDuration(scaled)) * 10) / 10;
  if (Math.abs(remainder) >= 0.05) {
    let bestIdx = scaled.length - 1;
    let bestDur = -1;
    scaled.forEach((sc, idx) => {
      if (sc.duration_sec + remainder >= 0.5 && sc.duration_sec > bestDur) {
        bestDur = sc.duration_sec;
        bestIdx = idx;
      }
    });
    scaled[bestIdx] = {
      ...scaled[bestIdx],
      duration_sec: Math.max(0.5, Math.round((scaled[bestIdx].duration_sec + remainder) * 10) / 10),
    };
  }

  return scaled;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = String(base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Wraps headerless 16-bit mono little-endian PCM bytes in a standard RIFF WAV container.
 */
export function pcm16ToWavBytes(pcmBytes: Uint8Array, sampleRate = 24000, numChannels = 1): Uint8Array {
  const buffer = new ArrayBuffer(44 + pcmBytes.byteLength);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true); // byte rate
  view.setUint16(32, numChannels * 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.byteLength, true);

  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Uint8Array(buffer);
}

export interface ExtractedAudioResult {
  bytes: Uint8Array;
  mimeType: string;
}

export function extractAudioFromGeminiResponse(payload: unknown): ExtractedAudioResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;

  // Modern Interactions API shape: { output_audio: { data, mime_type } }
  const outAudio = obj.output_audio as { data?: unknown; mime_type?: unknown } | undefined;
  if (outAudio && typeof outAudio.data === 'string' && outAudio.data.length > 0) {
    const rawMime = typeof outAudio.mime_type === 'string' ? outAudio.mime_type : 'audio/wav';
    const rawBytes = base64ToUint8Array(outAudio.data);
    if (rawMime.toLowerCase().includes('l16') || rawMime.toLowerCase().includes('pcm')) {
      return { bytes: pcm16ToWavBytes(rawBytes, 24000, 1), mimeType: 'audio/wav' };
    }
    return { bytes: rawBytes, mimeType: rawMime };
  }

  // Interactions API steps[] shape
  if (Array.isArray(obj.steps)) {
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const step = obj.steps[i] as { content?: unknown };
      if (!step || !Array.isArray(step.content)) continue;
      for (const part of step.content) {
        const p = part as { type?: unknown; data?: unknown; mime_type?: unknown };
        if (p && p.type === 'audio' && typeof p.data === 'string' && p.data.length > 0) {
          const rawMime = typeof p.mime_type === 'string' ? p.mime_type : 'audio/wav';
          const rawBytes = base64ToUint8Array(p.data);
          if (rawMime.toLowerCase().includes('l16') || rawMime.toLowerCase().includes('pcm')) {
            return { bytes: pcm16ToWavBytes(rawBytes, 24000, 1), mimeType: 'audio/wav' };
          }
          return { bytes: rawBytes, mimeType: rawMime };
        }
      }
    }
  }

  return null;
}

export interface SimpleVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
}

export function filterVoicesByLanguage<T extends SimpleVoiceOption>(
  voices: T[],
  language: TargetLanguage,
): { matched: T[]; hasExactMatch: boolean } {
  const prefix = language === 'si' ? 'si' : 'en';
  const matched = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  if (matched.length > 0) {
    return { matched, hasExactMatch: true };
  }
  return { matched: voices, hasExactMatch: false };
}
