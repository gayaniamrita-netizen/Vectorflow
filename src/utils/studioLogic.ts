import type {
  AnimationType,
  AssetCategory,
  BackgroundTheme,
  CameraEase,
  CameraFraming,
  CameraKeyframe,
  CaptionStyleMode,
  DiagramOverlay,
  DiagramOverlayKind,
  ElevenLabsVoiceOption,
  GeminiModelOption,
  Placement,
  PlacementAmbient,
  PlacementLayer,
  ProjectData,
  ResolvedBackgroundTheme,
  SceneAtTimeResult,
  SceneItem,
  SfxOneShotType,
  StyleConfig,
  StyleId,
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

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeInOutQuint(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
}

export function applyCameraEase(t: number, ease: CameraEase = 'inOutCubic'): number {
  const x = clamp(t, 0, 1);
  switch (ease) {
    case 'inOutQuint':
      return easeInOutQuint(x);
    case 'outCubic':
      return easeOutCubic(x);
    case 'linear':
      return x;
    case 'inOutCubic':
    default:
      return easeInOutCubic(x);
  }
}

export function springPopScale(elapsedSec: number, durationSec = 0.28, overshoot = 1.12): number {
  if (elapsedSec <= 0) return 0;
  const dur = Math.max(0.08, durationSec);
  const p = clamp(elapsedSec / dur, 0, 1);
  if (p < 0.65) {
    return overshoot * easeOutCubic(p / 0.65);
  }
  const settle = (p - 0.65) / 0.35;
  return overshoot + (1 - overshoot) * easeInOutCubic(settle);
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

/**
 * Normalizes a scene-level custom backdrop SVG while preserving its authored viewBox
 * when present (defaulting to wide 16:9 1920x1080) and using cover framing so it fills
 * both 16:9 and 9:16 canvases without distortion.
 */
export function normalizeBackdropSvgMarkup(rawSvg: string): string {
  const cleaned = sanitizeSvgContent(rawSvg);
  if (!cleaned) return '';
  if (/^<svg[\s>]/i.test(cleaned)) {
    const viewBoxMatch = cleaned.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
    const innerMatch = cleaned.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/i);
    const viewBox = viewBoxMatch ? viewBoxMatch[1].trim() : '0 0 1920 1080';
    const inner = innerMatch ? innerMatch[1] : cleaned;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="1920" height="1080" preserveAspectRatio="xMidYMid slice">${inner}</svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080" preserveAspectRatio="xMidYMid slice">${cleaned}</svg>`;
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

function normalizeBackgroundThemeAlias(val: unknown): BackgroundTheme | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (trimmed === 'surveying_grid') return 'graph_paper';
  return isValidBackgroundTheme(trimmed) ? trimmed : undefined;
}

export function resolveBackgroundTheme(
  scene: Pick<SceneItem, 'background_theme' | 'template' | 'heading' | 'subtext' | 'narration'>,
  styleId?: import('../types/studio').StyleId,
): ResolvedBackgroundTheme {
  const normalizedExplicit = normalizeBackgroundThemeAlias(scene.background_theme);
  if (normalizedExplicit && normalizedExplicit !== 'auto') {
    return normalizedExplicit;
  }

  const hay = `${scene.heading} ${scene.subtext} ${scene.narration}`.toLowerCase();

  // 1. Tunnel / underground rock cross-section (strictly subterranean)
  if (
    /(tunnel|underground|bore|boring|tbm|drill|excavat|rock strata|geolog|cavern|subway|\bmine\b|mining|උමග|උමං|පාෂාණ|භූගත|විදුම්|පතල්)/.test(
      hay,
    )
  ) {
    return 'tunnel_rock';
  }

  // 2. Space / orbital / satellites / astronomy physics
  if (
    /(space|orbit|orbital|satellite|gnss|gps|planet|mars|jupiter|saturn|galaxy|cosmic|cosmos|astronaut|rocket|solar system|gravity|universe|nebula|comet|asteroid|අභ්‍යවකාශ|චන්ද්‍රිකා|කක්ෂ|ග්‍රහලෝක|රොකට්|ගුරුත්ව)/.test(
      hay,
    )
  ) {
    return 'space_orbit';
  }

  // 3. Ocean / sea voyages / naval / climate water topics
  if (
    /(ocean|sea|ship|sail|voyage|columbus|naval|navy|boat|harbor|harbour|port|island|wave|coast|tsunami|submarine|tide|marine|climate|fleet|pirate|anchor|සාගර|මුහුද|නැව|නාවික|යාත්‍රා|දූපත|රළ|වෙරළ|ජලය)/.test(
      hay,
    )
  ) {
    return 'ocean_horizon';
  }

  // 4. Night sky / moon / stars / evening mystery
  if (
    /(night|midnight|moon|crescent|\bstars?\b|astronomy|telescope|constellation|eclipse|twilight|dusk|evening|starlight|රාත්‍රි|රෑ|සඳ|හඳ|තරු|තාරකා|චන්ද්‍ර)/.test(
      hay,
    )
  ) {
    return 'night_sky';
  }

  // 5. Split comparison template or explicit compare keywords
  if (
    scene.template === 'split_comparison' ||
    /(\bvs\.?\b|versus|compare|comparison|before.+after|සංසන්දන)/.test(hay)
  ) {
    return 'comparison_backdrop';
  }

  // 6. Surveying / math / measurements / angles / timelines / errors / data
  if (
    /(survey|total station|prism|theodolite|coordinate|laser|align|topo|blueprint|grid|radar|math|equation|formula|angle|degree|percent|chart|graph|data|timeline|error|mistake|drift|measure|metric|calculate|number|ratio|statistic|මිනුම්|ප්‍රිස්ම|ලේසර්|ජාල|ගණිත|කෝණ|ප්‍රස්තාර|දත්ත|කාලරේඛා|වරද|සංඛ්‍යා)/.test(
      hay,
    )
  ) {
    return 'graph_paper';
  }

  // 7. Pure white diagram canvas for maps, globes, compasses, schematics
  if (
    /(top-down|schematic|compass|globe|world map|\bmap\b|diagram|minimal white|flowchart|icon|symbol|සිතියම්|මාලිමා|රූප සටහන|සංකේත)/.test(
      hay,
    )
  ) {
    return 'minimal_white';
  }

  // 8. Mountain / alpine peaks (ONLY explicit mountain keywords — never generic sky/outdoor!)
  if (
    /(mountain|peak|summit|alps|alpine|everest|volcano|cliff|himalaya|කන්ද|කඳු|කඳුකර)/.test(hay)
  ) {
    return 'mountain_sky';
  }

  // 9. City / urban / economy / transport / society
  if (
    /(city|urban|skyline|traffic|street|highway|economy|economic|market|bank|stock|society|building|tower|downtown|metro|transport|train|bus|bridge|factory|industry|නගර|වීදි|මාර්ග|ආර්ථික|වෙළඳ|සමාජ|ගොඩනැගිලි|ප්‍රවාහන|පාලම)/.test(
      hay,
    )
  ) {
    return 'city_skyline';
  }

  // 10. Interior room / lab / office / classroom / historical indoor
  if (
    /(room|office|\blab\b|laboratory|experiment|classroom|school|library|museum|court|hospital|workshop|studio|house|home|indoor|desk|window|kitchen|hall|dna|microscope|කාමර|කාර්යාල|විද්‍යාගාර|පරීක්ෂණ|පාසල්|ගෙදර|ගෘහස්ථ)/.test(
      hay,
    )
  ) {
    return 'interior_room';
  }

  // 11. Generic daylight outdoor (sky, cloud, horizon, path, park, village — NO giant mountain)
  if (
    /(sky|cloud|outdoor|sun|sunny|daylight|terrain|landscape|horizon|path|road|park|field|meadow|garden|walk|forest|tree|village|අහස|පරිසර|එළිමහන්|හිරු|වලාකුළු|මාවත|ගම්මාන)/.test(
      hay,
    )
  ) {
    return 'daylight_outdoor';
  }

  return styleId === 'diagram_explainer' ? 'graph_paper' : 'clean_studio';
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
  const validStyleIds: ReadonlyArray<StyleId> = [
    'clean_vector',
    'diagram_explainer',
    'paper_puppet',
    'whiteboard_sketch',
    'retro_crt',
    'pixel_art',
  ];
  const rawStyleId = typeof input.style_id === 'string' ? input.style_id.trim() : '';

  const proj: ProjectData = {
    title:
      typeof input.title === 'string' && input.title.trim() ? input.title : 'Untitled Story',
    style_id: (validStyleIds as readonly string[]).includes(rawStyleId)
      ? (rawStyleId as StyleId)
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

      const validShotsList: ReadonlyArray<SfxOneShotType> = [
        'none', 'whoosh', 'thunder', 'hit', 'wood', 'creak', 'splash',
        'stamp', 'pop', 'tick', 'chime', 'bell', 'hammer', 'gull', 'rise',
      ];
      if (p.enter_at !== undefined && Number.isFinite(Number(p.enter_at))) {
        placement.enter_at = Math.max(0, Number(p.enter_at));
      }
      if (p.exit_at !== undefined && Number.isFinite(Number(p.exit_at))) {
        placement.exit_at = Math.max(0, Number(p.exit_at));
      }
      if (
        Array.isArray(p.anchor_offset) &&
        p.anchor_offset.length >= 2 &&
        Number.isFinite(Number(p.anchor_offset[0])) &&
        Number.isFinite(Number(p.anchor_offset[1]))
      ) {
        placement.anchor_offset = [
          clamp(Number(p.anchor_offset[0]), -0.8, 0.8),
          clamp(Number(p.anchor_offset[1]), -0.8, 0.8),
        ];
      }
      if (
        Array.isArray(p.pill_offset) &&
        p.pill_offset.length >= 2 &&
        Number.isFinite(Number(p.pill_offset[0])) &&
        Number.isFinite(Number(p.pill_offset[1]))
      ) {
        placement.pill_offset = [Number(p.pill_offset[0]), Number(p.pill_offset[1])];
      }
      if (typeof p.callout_color === 'string' && p.callout_color.trim()) {
        placement.callout_color = p.callout_color.trim();
      }
      if (typeof p.sfx === 'string' && (validShotsList as readonly string[]).includes(p.sfx)) {
        placement.sfx = p.sfx as SfxOneShotType;
      }
      if (
        typeof p.callout_sfx === 'string' &&
        (validShotsList as readonly string[]).includes(p.callout_sfx)
      ) {
        placement.callout_sfx = p.callout_sfx as SfxOneShotType;
      }
      if (p.layer === 'background' || p.layer === 'midground' || p.layer === 'foreground') {
        placement.layer = p.layer as PlacementLayer;
      }
      if (
        p.ambient === 'none' ||
        p.ambient === 'drift_x' ||
        p.ambient === 'pulse_glow' ||
        p.ambient === 'spin' ||
        p.ambient === 'vibrate'
      ) {
        placement.ambient = p.ambient as PlacementAmbient;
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
    const validEases: ReadonlyArray<CameraEase> = ['inOutCubic', 'inOutQuint', 'outCubic', 'linear'];
    const camera_keyframes: CameraKeyframe[] | undefined = Array.isArray(s.camera_keyframes)
      ? s.camera_keyframes
          .filter((k): k is Record<string, unknown> => Boolean(k && typeof k === 'object'))
          .map((k) => {
            const kf: CameraKeyframe = {
              t: Math.max(0, Number(k.t) || 0),
              x: clamp(Number(k.x ?? 0.5), 0, 1),
              y: clamp(Number(k.y ?? 0.5), 0, 1),
              zoom: clamp(Number(k.zoom ?? 1.0) || 1.0, 0.5, 4.0),
            };
            if (typeof k.ease === 'string' && (validEases as readonly string[]).includes(k.ease)) {
              kf.ease = k.ease as CameraEase;
            }
            if (typeof k.sfx === 'string' && validShots.includes(k.sfx)) {
              kf.sfx = k.sfx as SfxOneShotType;
            }
            return kf;
          })
          .sort((a, b) => a.t - b.t)
      : undefined;

    const validOverlayKinds: ReadonlyArray<DiagramOverlayKind> = [
      'dashed_beam',
      'dimension_bar',
      'progress_mask',
      'angle_arc',
      'target_reticle',
      'status_check',
      'status_error',
    ];
    const overlays: DiagramOverlay[] | undefined = Array.isArray(s.overlays)
      ? s.overlays
          .filter(
            (ov): ov is Record<string, unknown> =>
              Boolean(
                ov &&
                  typeof ov === 'object' &&
                  typeof (ov as Record<string, unknown>).kind === 'string' &&
                  (validOverlayKinds as readonly string[]).includes(
                    String((ov as Record<string, unknown>).kind),
                  ),
              ),
          )
          .map((ov, oIdx) => {
            const item: DiagramOverlay = {
              id: typeof ov.id === 'string' && ov.id.trim() ? ov.id.trim() : `ov_${idx}_${oIdx}`,
              kind: ov.kind as DiagramOverlayKind,
              x1: clamp(Number(ov.x1 ?? 0.5), 0, 1),
              y1: clamp(Number(ov.y1 ?? 0.5), 0, 1),
              enter_at: Math.max(0, Number(ov.enter_at) || 0),
            };
            if (ov.x2 !== undefined && Number.isFinite(Number(ov.x2))) {
              item.x2 = clamp(Number(ov.x2), 0, 1);
            }
            if (ov.y2 !== undefined && Number.isFinite(Number(ov.y2))) {
              item.y2 = clamp(Number(ov.y2), 0, 1);
            }
            if (ov.radius !== undefined && Number.isFinite(Number(ov.radius))) {
              item.radius = clamp(Number(ov.radius), 0.01, 0.5);
            }
            if (ov.start_angle_deg !== undefined && Number.isFinite(Number(ov.start_angle_deg))) {
              item.start_angle_deg = Number(ov.start_angle_deg);
            }
            if (ov.end_angle_deg !== undefined && Number.isFinite(Number(ov.end_angle_deg))) {
              item.end_angle_deg = Number(ov.end_angle_deg);
            }
            if (ov.label !== undefined && String(ov.label).trim()) {
              item.label = String(ov.label);
            }
            if (typeof ov.color === 'string' && ov.color.trim()) {
              item.color = ov.color.trim();
            }
            if (Array.isArray(ov.dash)) {
              const cleanedDash = ov.dash.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 0);
              if (cleanedDash.length > 0) item.dash = cleanedDash;
            }
            if (ov.stroke_width !== undefined && Number.isFinite(Number(ov.stroke_width))) {
              item.stroke_width = clamp(Number(ov.stroke_width), 1, 60);
            }
            if (ov.duration !== undefined && Number.isFinite(Number(ov.duration))) {
              item.duration = Math.max(0.05, Number(ov.duration));
            }
            if (ov.exit_at !== undefined && Number.isFinite(Number(ov.exit_at))) {
              item.exit_at = Math.max(0, Number(ov.exit_at));
            }
            if (typeof ov.sfx === 'string' && validShots.includes(ov.sfx)) {
              item.sfx = ov.sfx as SfxOneShotType;
            }
            return item;
          })
      : undefined;

    const transition_target: [number, number] | undefined =
      Array.isArray(s.transition_target) &&
      s.transition_target.length >= 2 &&
      Number.isFinite(Number(s.transition_target[0])) &&
      Number.isFinite(Number(s.transition_target[1]))
        ? [clamp(Number(s.transition_target[0]), 0, 1), clamp(Number(s.transition_target[1]), 0, 1)]
        : undefined;

    const caption_style: CaptionStyleMode | undefined =
      s.caption_style === 'boxed' || s.caption_style === 'kinetic_minimal'
        ? s.caption_style
        : undefined;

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
      camera_keyframes: camera_keyframes && camera_keyframes.length > 0 ? camera_keyframes : undefined,
      show_heading_overlay:
        typeof s.show_heading_overlay === 'boolean' ? s.show_heading_overlay : undefined,
      background_theme: normalizeBackgroundThemeAlias(rawBg) ?? 'auto',
      custom_background_svg:
        typeof s.custom_background_svg === 'string' && sanitizeSvgContent(s.custom_background_svg).trim()
          ? sanitizeSvgContent(s.custom_background_svg)
          : undefined,
      palette_mood:
        rawMood && validMoods.includes(rawMood)
          ? (rawMood as import('../types/studio').PaletteMood)
          : undefined,
      weather:
        rawWeather && validWeather.includes(rawWeather)
          ? (rawWeather as import('../types/studio').WeatherType)
          : undefined,
      hud_card,
      overlays: overlays && overlays.length > 0 ? overlays : undefined,
      transition_target,
      caption_style,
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

export interface InterpolatedCameraState {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Sorts keyframes by t, clamps before/after endpoints, and smoothly interpolates
 * normalized focal point (x, y) and zoom using the target keyframe's ease curve.
 */
export function interpolateCameraKeyframes(
  keyframes: CameraKeyframe[],
  localTime: number,
): InterpolatedCameraState {
  if (!keyframes || keyframes.length === 0) {
    return { x: 0.5, y: 0.5, zoom: 1.0 };
  }
  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  if (sorted.length === 1 || localTime <= sorted[0].t) {
    return {
      x: clamp(sorted[0].x, 0, 1),
      y: clamp(sorted[0].y, 0, 1),
      zoom: clamp(sorted[0].zoom || 1, 0.5, 4),
    };
  }
  const last = sorted[sorted.length - 1];
  if (localTime >= last.t) {
    return {
      x: clamp(last.x, 0, 1),
      y: clamp(last.y, 0, 1),
      zoom: clamp(last.zoom || 1, 0.5, 4),
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.t && localTime <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const u = applyCameraEase((localTime - a.t) / span, b.ease || a.ease || 'inOutCubic');
      return {
        x: clamp(a.x + (b.x - a.x) * u, 0, 1),
        y: clamp(a.y + (b.y - a.y) * u, 0, 1),
        zoom: clamp(a.zoom + (b.zoom - a.zoom) * u, 0.5, 4),
      };
    }
  }
  return { x: 0.5, y: 0.5, zoom: 1.0 };
}

export interface UnifiedCameraTransform extends CameraTransform {
  focalX: number;
  focalY: number;
  hasKeyframes: boolean;
}

/**
 * Computes an un-damped unified world camera transform when `camera_keyframes` exist,
 * otherwise falls back cleanly to the legacy `scene.camera` framing enum.
 */
export function computeKeyframedCameraTransform(
  scene: Pick<SceneItem, 'camera' | 'camera_keyframes'>,
  localTime: number,
  duration: number,
  width: number,
  height: number,
): UnifiedCameraTransform {
  if (scene.camera_keyframes && scene.camera_keyframes.length > 0) {
    const kf = interpolateCameraKeyframes(scene.camera_keyframes, localTime);
    const scale = kf.zoom;
    const translateX = (0.5 - kf.x) * width * scale;
    const translateY = (0.5 - kf.y) * height * scale;
    return {
      scale,
      translateX,
      translateY,
      focalX: kf.x,
      focalY: kf.y,
      hasKeyframes: true,
    };
  }
  const progress = clamp(localTime / Math.max(0.5, duration), 0, 1);
  const legacy = computeCameraTransform(scene.camera, progress, width, height);
  return {
    ...legacy,
    focalX: 0.5,
    focalY: 0.5,
    hasKeyframes: false,
  };
}

export interface SceneSfxEvent {
  id: string;
  time: number;
  sfx: Exclude<SfxOneShotType, 'none'>;
  volume: number;
}

/**
 * Builds a deterministic, time-sorted list of subtle micro-SFX cues for a scene
 * shared identically by live playback and the offline WebM/MP4 audio export mixer.
 */
export function collectSceneSfxEvents(scene: SceneItem): SceneSfxEvent[] {
  const events: SceneSfxEvent[] = [];
  const dur = Math.max(0.5, scene.duration_sec || 5.0);

  // 1. Placement entrances & callout pops
  (scene.placements || []).forEach((p, idx) => {
    const enterAt = clamp(p.enter_at ?? 0, 0, dur);
    if (p.sfx && p.sfx !== 'none') {
      events.push({
        id: `${scene.id}:p:${idx}`,
        time: enterAt,
        sfx: p.sfx,
        volume: 0.17,
      });
    } else if (p.label && p.label.trim() && enterAt > 0.05) {
      events.push({
        id: `${scene.id}:p:${idx}:label`,
        time: enterAt,
        sfx: 'pop',
        volume: 0.15,
      });
    }
    if (p.label && p.label.trim() && p.callout_sfx && p.callout_sfx !== 'none') {
      events.push({
        id: `${scene.id}:p:${idx}:callout`,
        time: enterAt + 0.06,
        sfx: p.callout_sfx,
        volume: 0.15,
      });
    }
  });

  // 2. Camera keyframe moves (explicit sfx or automatic whoosh on big zoom/pan deltas)
  if (scene.camera_keyframes && scene.camera_keyframes.length > 0) {
    const sorted = [...scene.camera_keyframes].sort((a, b) => a.t - b.t);
    sorted.forEach((kf, idx) => {
      if (idx === 0 && (!kf.sfx || kf.sfx === 'none')) return;
      const prev = idx > 0 ? sorted[idx - 1] : null;
      const zoomDelta = prev ? Math.abs(kf.zoom - prev.zoom) : 0;
      const panDist = prev ? Math.hypot(kf.x - prev.x, kf.y - prev.y) : 0;
      if (kf.sfx && kf.sfx !== 'none') {
        events.push({
          id: `${scene.id}:kf:${idx}`,
          time: clamp(kf.t, 0, dur),
          sfx: kf.sfx,
          volume: 0.18,
        });
      } else if (zoomDelta >= 0.35 || panDist >= 0.2) {
        events.push({
          id: `${scene.id}:kf:${idx}:auto`,
          time: clamp(kf.t, 0, dur),
          sfx: 'whoosh',
          volume: 0.16,
        });
      }
    });
  }

  // 3. Diagram overlay reveals
  (scene.overlays || []).forEach((ov, idx) => {
    const enterAt = clamp(ov.enter_at ?? 0, 0, dur);
    if (ov.sfx === 'none') return;
    let chosen: Exclude<SfxOneShotType, 'none'> = 'tick';
    let vol = 0.15;
    if (ov.sfx) {
      chosen = ov.sfx;
      vol = chosen === 'chime' || chosen === 'hit' ? 0.21 : 0.17;
    } else {
      switch (ov.kind) {
        case 'status_check':
          chosen = 'chime';
          vol = 0.2;
          break;
        case 'status_error':
          chosen = 'hit';
          vol = 0.22;
          break;
        case 'target_reticle':
          chosen = 'pop';
          vol = 0.16;
          break;
        case 'dashed_beam':
        case 'dimension_bar':
        case 'angle_arc':
        case 'progress_mask':
        default:
          chosen = 'tick';
          vol = 0.14;
          break;
      }
    }
    events.push({
      id: `${scene.id}:ov:${ov.id || idx}`,
      time: enterAt,
      sfx: chosen,
      volume: vol,
    });
  });

  // 4. HUD card entrance
  if (scene.hud_card && scene.hud_card.type !== 'none') {
    const cardTime = clamp(scene.hud_card.at_pct ?? 0.08, 0, 0.7) * dur;
    const cardSfx: Exclude<SfxOneShotType, 'none'> =
      scene.hud_card.type === 'big_number' || scene.hud_card.type === 'stamp' ? 'pop' : 'tick';
    events.push({
      id: `${scene.id}:hud`,
      time: cardTime,
      sfx: cardSfx,
      volume: 0.16,
    });
  }

  return events.sort((a, b) => a.time - b.time);
}

/**
 * Splits a list of already-intact whitespace-delimited words into balanced 2–4 word
 * kinetic subtitle phrases so Sinhala syllables and ligatures are never broken.
 */
export function chunkKineticCaptionPhrases(words: string[], maxWords = 4): string[][] {
  if (words.length === 0) return [];
  const cap = Math.max(2, Math.min(4, Math.round(maxWords)));
  if (words.length <= cap) return [words];

  const chunks: string[][] = [];
  let i = 0;
  while (i < words.length) {
    const remaining = words.length - i;
    if (remaining <= cap) {
      chunks.push(words.slice(i));
      break;
    }
    if (remaining === cap + 1) {
      // Avoid a trailing 1-word orphan chunk by balancing into two clean phrases
      const firstLen = Math.ceil(remaining / 2);
      chunks.push(words.slice(i, i + firstLen));
      chunks.push(words.slice(i + firstLen));
      break;
    }
    const take = Math.min(cap, remaining);
    // Prefer gentle break at sentence punctuation within 2..cap words
    let bestTake = take;
    for (let k = 2; k <= take; k++) {
      if (/[.,!?;:।]$/.test(words[i + k - 1])) {
        bestTake = k;
        break;
      }
    }
    chunks.push(words.slice(i, i + bestTake));
    i += bestTake;
  }
  return chunks;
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
  _styleConfig: StyleConfig,
  topic: string,
  durationSec: number,
  targetLanguage: TargetLanguage = 'en',
) {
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

  const systemPrompt = `You are a high-retention 2D motion-graphics diagram explainer director and flat-vector animator.
Design a FREEFORM, CONTINUOUS VISUAL DIAGRAM STORY — NOT a rigid slide deck or fixed template formula (do NOT use title_hook, step_timeline, split_comparison, or metric_counter slides).
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "title": "Short evocative story title",
  "style_id": "diagram_explainer",
  "target_duration_sec": ${pacing.targetDurationSec},
  "assets": {
    "asset_key_snake_case": "<g stroke='#1E2024' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'><rect .../><circle .../><path .../></g>"
  },
  "scenes": [
    {
      "id": "sc_1",
      "template": "story_beat",
      "beat_role": "Opening Moment | Developing Situation | Turning Point | Mechanism | Climax | Outcome | Takeaway",
      "show_heading_overlay": false,
      "transition": "cut | fade | pan_left | zoom_through",
      "transition_target": [0.5, 0.5],
      "camera": "wide | medium | close_up | pan_left | pan_right | slow_zoom_in",
      "camera_keyframes": [
        { "t": 0, "x": 0.5, "y": 0.5, "zoom": 1.0, "ease": "inOutCubic" },
        { "t": 2.2, "x": 0.42, "y": 0.54, "zoom": 1.65, "ease": "inOutCubic", "sfx": "whoosh" },
        { "t": 4.8, "x": 0.5, "y": 0.5, "zoom": 1.0, "ease": "inOutCubic" }
      ],
      "background_theme": "clean_studio | graph_paper | minimal_white | daylight_outdoor | mountain_sky | ocean_horizon | night_sky | space_orbit | city_skyline | interior_room | tunnel_rock | comparison_backdrop",
      "custom_background_svg": "Optional calm, wide flat-vector SVG backdrop (viewBox 0 0 1920 1080) ONLY when no preset fits the unique setting (e.g., royal court, desert dunes, jungle, ancient port, DNA lab, factory, circuit board).",
      "caption_style": "kinetic_minimal",
      "heading": "",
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
          "layer": "background | midground | foreground",
          "ambient": "none | drift_x | pulse_glow | spin | vibrate",
          "enter_at": 0,
          "exit_at": 4.5,
          "action": "walk | point_inspect | stand_idle | drill_bore | operate_steady | laser_sweep | pulse_ping | orbit_float | static | fade_in | zoom_in",
          "label": "1-3 word callout (or empty string)",
          "anchor_offset": [0, -0.34],
          "pill_offset": [40, -120],
          "callout_color": "#F5A623",
          "sfx": "pop",
          "callout_sfx": "pop",
          "target_asset_id": "Optional prism/target asset_id when action is laser_sweep"
        }
      ],
      "overlays": [
        {
          "id": "ov_1",
          "kind": "dashed_beam | dimension_bar | progress_mask | angle_arc | target_reticle | status_check | status_error",
          "x1": 0.28,
          "y1": 0.5,
          "x2": 0.74,
          "y2": 0.5,
          "radius": 0.06,
          "start_angle_deg": -20,
          "end_angle_deg": 5,
          "label": "1°",
          "color": "#F5A623",
          "enter_at": 0.9,
          "duration": 0.6,
          "sfx": "tick"
        }
      ],
      "hud_card": {
        "type": "none | big_number | date_card | name_card | stamp",
        "title": "57",
        "subtitle": "KM SPAN",
        "from_value": 0,
        "to_value": 57,
        "suffix": " km",
        "at_pct": 0.15
      }
    }
  ]
}

${languageRule}

STRICT MOTION-GRAPHICS & DIAGRAM CRAFT RULES:
1. UNIFIED DARK-STROKE SVG GRAMMAR: Every foreground SVG asset in "assets" MUST use rounded dark outlines: stroke="#1E2024" stroke-width="4" stroke-linejoin="round" stroke-linecap="round", clean muted flat fills, and multi-part silhouettes (hardhats + reflective vest stripes, tripod legs + scope + lens, rock strata lines). Never emit unstroked geometric blobs.
2. PACING RULE (NO DEAD FRAMES > 2.5s): Every beat MUST trigger at least one visual change at least every 2.5 seconds (a camera_keyframes move, an enter_at placement/callout reveal, a DiagramOverlay draw, or a hud_card update).
3. CAMERA RHYTHM RULE: Any scene longer than 3 seconds MUST include "camera_keyframes": establish wide (zoom: 1.0) → smoothly zoom & pan to active subject (zoom: 1.5–2.2) → pull back (zoom: 1.0).
4. STRICT TOPIC-MATCHED BACKGROUND RULE:
   - Explicitly set "background_theme" on EVERY scene (NEVER leave it "auto").
   - Do NOT use "mountain_sky" unless the narration is literally about mountains, peaks, or digging through a mountain!
   - Pick the preset matching each beat's real world: "ocean_horizon" (sea/ships/voyages/climate), "space_orbit" (satellites/planets/GPS/physics), "night_sky" (night/moon/astronomy/mystery), "city_skyline" (urban/economy/transport/society), "interior_room" (labs/offices/classrooms/historical interiors), "daylight_outdoor" (general sunny outdoor scenes/hills/roads/villages), "tunnel_rock" (underground/mining/tunnels/geology), "graph_paper" (numbers/angles/timelines/math/errors/data), "minimal_white" (maps/globes/compasses/schematics), "comparison_backdrop" (A vs B splits), or "clean_studio" (neutral explainer).
   - For unique niche settings not covered by presets (royal court, desert, jungle, ancient port, hospital, factory, circuit board, pirate deck, DNA helix), provide a clean, calm, wide flat-vector SVG in "custom_background_svg" using muted low-contrast colors so foreground dark-outlined assets pop cleanly.
   - Never repeat the exact same "background_theme" for more than 2 consecutive scenes; switch to "graph_paper" or "minimal_white" whenever showing numbers, angles, timelines, maps, or error comparisons.
5. CLEAN CANVAS RULE: Set "show_heading_overlay": false on "story_beat" scenes and leave "heading" empty unless essential. Communicate concepts visually with 1–2 concise label callout pills (1–3 words) positioned via "anchor_offset" and "pill_offset" so they never collide or cover subjects.
6. PROGRESSIVE VISUAL EXPLANATION: Use "overlays" (dashed_beam, dimension_bar, progress_mask, angle_arc, target_reticle, status_check, status_error) with staggered "enter_at" times synced directly to narration beats. Use "transition_target" on "zoom_through" portal cuts.
7. MICRO-SFX DISCIPLINE: Assign subtle contextual "sfx" cues ("pop", "whoosh", "tick", "chime", "hit") to key placements, camera zooms, and overlay reveals.
8. NARRATIVE ARC & CONTINUITY: Build an organic visual story arc tailored to this topic and reuse asset keys across consecutive scenes so characters and tools persist through the explanation.

STRICT DURATION & PACING RULES:
9. Target total runtime is EXACTLY ${pacing.targetDurationSec} seconds.
10. Generate between ${pacing.minScenes} and ${pacing.maxScenes} visual story beats (recommended: ${pacing.recommendedScenes} beats, averaging ~${pacing.avgSceneSec}s each).
11. Total spoken narration across all scenes MUST be approximately ${pacing.totalWords} words so it reads comfortably in ${pacing.targetDurationSec} seconds.
12. The EXACT mathematical sum of scenes[].duration_sec MUST equal ${pacing.targetDurationSec} seconds (within ±1.0s).

CHARACTER-MATCHED PATH MOTION RULES:
13. Explicitly pick "action", "from_x", "from_y", "to_x", and "to_y" matching what the asset physically does:
    - People (engineer, worker, surveyor): "walk", "point_inspect", or "stand_idle" — NEVER spinning or flying.
    - Machines & Tools (TBM, drill, excavator): "drill_bore" (advancing toward target face) or "operate_steady".
    - Optical / Signal Devices (Total Station, Prism, Satellite): "laser_sweep" (include "target_asset_id"), "pulse_ping", or "orbit_float".
    - Static Structures (mountain, building, tunnel wall, portal): anchored with identical from_x/to_x and from_y/to_y using "static", "fade_in", or "zoom_in".
14. Keep placements inside safe margins (x between 0.16 and 0.84, y between 0.30 and 0.68 so kinetic captions at bottom remain completely clear).`;

  const langLabel = targetLanguage === 'si' ? ' in Sinhala (සිංහල)' : ' in English';
  const userPrompt = `Create a ${pacing.targetDurationSec}-second vertical 9:16 motion-graphics diagram explainer${langLabel} about: "${topic}". Use ${pacing.minScenes}–${pacing.maxScenes} varied story_beat scenes (~${pacing.totalWords} total spoken words) whose duration_sec values sum to ${pacing.targetDurationSec} seconds.`;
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

interface RawElevenLabsVoice {
  voice_id?: unknown;
  name?: unknown;
  category?: unknown;
  labels?: Record<string, unknown>;
}

/**
 * Parses and deduplicates the `voices` array returned by ElevenLabs GET /v1/voices.
 */
export function parseElevenLabsVoicesList(rawVoices: unknown): ElevenLabsVoiceOption[] {
  if (!Array.isArray(rawVoices)) return [];
  const seen = new Set<string>();
  const parsed: ElevenLabsVoiceOption[] = [];

  for (const item of rawVoices) {
    if (!item || typeof item !== 'object') continue;
    const v = item as RawElevenLabsVoice;
    const id = typeof v.voice_id === 'string' ? v.voice_id.trim() : '';
    const name = typeof v.name === 'string' ? v.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);

    const category = typeof v.category === 'string' ? v.category.trim() : undefined;
    const details: string[] = [];
    if (v.labels && typeof v.labels === 'object') {
      const accent = typeof v.labels.accent === 'string' ? v.labels.accent.trim() : '';
      const gender = typeof v.labels.gender === 'string' ? v.labels.gender.trim() : '';
      if (accent) details.push(accent);
      if (gender) details.push(gender);
    }
    if (details.length === 0 && category && category !== 'premade') {
      details.push(category);
    }
    const label = details.length > 0 ? `${name} (${details.join(' · ')})` : name;
    parsed.push({ id, name, label, category });
  }

  return parsed.sort((a, b) => a.name.localeCompare(b.name));
}

export interface ElevenLabsTtsPayload {
  text: string;
  model_id: string;
  voice_settings: {
    stability: number;
    similarity_boost: number;
    speed: number;
  };
}

/**
 * Builds the JSON request body for ElevenLabs POST /v1/text-to-speech/:voiceId.
 * Clamps speed to the documented [0.7, 1.2] range so rate slider changes never fail validation.
 */
export function buildElevenLabsTtsPayload(
  text: string,
  modelId: string,
  rate = 1.0,
): ElevenLabsTtsPayload {
  const cleanRate = Number.isFinite(Number(rate)) ? Number(rate) : 1.0;
  return {
    text: String(text || '').trim(),
    model_id: (modelId || '').trim() || 'eleven_multilingual_v2',
    voice_settings: {
      stability: 0.5,
      similarity_boost: 0.75,
      speed: Math.round(clamp(cleanRate, 0.7, 1.2) * 100) / 100,
    },
  };
}
