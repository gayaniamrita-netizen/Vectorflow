import type {
  AnimationType,
  AssetActionCue,
  AssetCategory,
  AssetSemanticRole,
  AssetVisualMeta,
  BackgroundCue,
  BackgroundTheme,
  CameraEase,
  CameraFraming,
  CameraKeyframe,
  CaptionStyleMode,
  CharacterExpression,
  DiagramOverlay,
  DiagramOverlayKind,
  ElevenLabsVoiceOption,
  EyeBlinkState,
  GeminiModelOption,
  LayeredAssetDefinition,
  LayeredAssetPart,
  LayeredMouthState,
  ModularPartRole,
  MouthState,
  Placement,
  PlacementAmbient,
  PlacementLayer,
  ProjectData,
  ResolvedBackgroundTheme,
  SceneAtTimeResult,
  SceneDirectorNotes,
  SceneItem,
  SceneSfxCue,
  SFXCustomParams,
  SFXWaveform,
  SfxOneShotType,
  StyleConfig,
  StyleId,
  TargetLanguage,
  TemplateType,
  TransitionType,
  VideoFormat,
  WordTiming,
  AssetSFXOverride,
  SFXCategory,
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

export function isRasterOrUrlAsset(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  return /^(data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);|https?:\/\/)/i.test(trimmed);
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
  if (isRasterOrUrlAsset(rawSvg)) {
    return String(rawSvg).trim();
  }
  let content = sanitizeSvgContent(rawSvg);
  let viewBox = '0 0 200 200';
  let outW = width;
  let outH = height;
  if (/^<svg[\s>]/i.test(content)) {
    const openMatch = content.match(/^<svg([^>]*)>/i);
    const vbMatch = openMatch?.[1]?.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch && vbMatch[1]) {
      const candidate = vbMatch[1].trim();
      const parts = candidate.split(/[\s,]+/).map(Number);
      if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
        viewBox = candidate;
        const aspect = parts[2] / parts[3];
        if (aspect >= 1) {
          outW = width;
          outH = Math.max(1, Math.round(height / aspect));
        } else {
          outH = height;
          outW = Math.max(1, Math.round(width * aspect));
        }
      }
    }
    const innerMatch = content.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/i);
    if (innerMatch) {
      content = innerMatch[1];
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${outW}" height="${outH}">${content}</svg>`;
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
    /(tbm|drill|bore|boring|cutter|machine|excavator|rig|crane|engine|pump|truck|robot|gear|hammer|saw|turbine|motor|generator|යන්ත්‍ර|විදුම්)/.test(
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

const VALID_EXPRESSIONS: ReadonlyArray<CharacterExpression> = [
  'neutral',
  'happy',
  'excited',
  'focused',
  'surprised',
  'talking',
  'worried',
];

function isValidExpression(val: unknown): val is CharacterExpression {
  return typeof val === 'string' && (VALID_EXPRESSIONS as readonly string[]).includes(val);
}

export function isSafeImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,|blob:|\/)/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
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
    if (
      actionStr === 'walk' ||
      actionStr === 'point_inspect' ||
      actionStr === 'stand_idle' ||
      actionStr === 'cheer' ||
      actionStr === 'wave' ||
      actionStr === 'explain' ||
      actionStr === 'nod' ||
      actionStr === 'work_type'
    ) {
      return actionStr;
    }
    if (actionStr === 'fade_in') return 'fade_in';
    if (/(cheer|celebrat|victory|hurray|hooray|success|triumph|proud|joy|happy|won|win|ජය|සතුට|ප්‍රීති|සාර්ථක)/.test(narr)) {
      return 'cheer';
    }
    if (/(wave|hello|welcome|greet|goodbye|bye|ආයුබෝවන්)/.test(narr)) return 'wave';
    if (/(explain|show|how|why|because|mean|understand|teach|learn|discover|transfer|පැහැදිලි|පෙන්ව|කොහොමද)/.test(narr)) {
      return 'explain';
    }
    if (/(walk|move|step|cross|approach|enter|ඇවිද|ගමන්)/.test(narr)) return 'walk';
    if (/(point|inspect|check|measure|look|examine|verify|පරීක්ෂා|මනි)/.test(narr))
      return 'point_inspect';
    if (/(type|control|operate|work|repair|build|fix|වැඩ|ක්‍රියා)/.test(narr)) return 'work_type';
    return 'stand_idle';
  }

  if (category === 'structure') {
    if (
      actionStr === 'static' ||
      actionStr === 'fade_in' ||
      actionStr === 'zoom_in' ||
      actionStr === 'build_rise'
    ) {
      return actionStr;
    }
    return 'static';
  }

  if (category === 'machine') {
    if (isValidAnimation(actionStr)) {
      if (
        actionStr === 'drill_bore' ||
        actionStr === 'operate_steady' ||
        actionStr === 'spin_gear' ||
        actionStr === 'fade_in' ||
        actionStr === 'static'
      ) {
        return actionStr;
      }
    }
    if (/(drill|bore|excavat|cut|dig|carve|tunnel|විදුම්|කැණීම්)/.test(narr)) return 'drill_bore';
    if (/(spin|gear|turbine|motor|wheel|rotate|engine|භ්‍රමණ)/.test(narr)) return 'spin_gear';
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
    custom_prompt:
      typeof input.custom_prompt === 'string' && input.custom_prompt.trim()
        ? input.custom_prompt.trim()
        : undefined,
    assets: {},
    scenes: [],
  };

  if (input.assets && typeof input.assets === 'object') {
    for (const [k, val] of Object.entries(input.assets as Record<string, unknown>)) {
      if (typeof val === 'string') {
        proj.assets[k] = isRasterOrUrlAsset(val) ? val.trim() : sanitizeSvgContent(val);
      } else if (
        val &&
        typeof val === 'object' &&
        'svg' in val &&
        typeof (val as { svg: unknown }).svg === 'string'
      ) {
        const rawStr = String((val as { svg: string }).svg);
        proj.assets[k] = isRasterOrUrlAsset(rawStr) ? rawStr.trim() : sanitizeSvgContent(rawStr);
      }
    }
  }

  const validRoles: ReadonlyArray<ModularPartRole> = [
    'torso',
    'head',
    'hair',
    'eyes_open',
    'eyes_half',
    'eyes_closed',
    'mouth_neutral',
    'mouth_happy',
    'mouth_surprised',
    'left_arm',
    'right_arm',
    'prop',
    'badge',
  ];
  if (input.asset_layers && typeof input.asset_layers === 'object') {
    const cleanLayers: Record<string, LayeredAssetDefinition> = {};
    for (const [assetId, rawDef] of Object.entries(input.asset_layers as Record<string, unknown>)) {
      if (!rawDef || typeof rawDef !== 'object') continue;
      const def = rawDef as Record<string, unknown>;
      const rawParts = Array.isArray(def.parts) ? def.parts : [];
      const parts: LayeredAssetPart[] = rawParts
        .filter((pt): pt is Record<string, unknown> => Boolean(pt && typeof pt === 'object'))
        .map((pt, pIdx): LayeredAssetPart | null => {
          const role =
            typeof pt.role === 'string' && (validRoles as readonly string[]).includes(pt.role)
              ? (pt.role as ModularPartRole)
              : null;
          const rawSrc = typeof pt.src === 'string' ? pt.src.trim() : '';
          if (!role || !rawSrc) return null;
          const isRaster = isRasterOrUrlAsset(rawSrc);
          const safeSrc = isRaster ? rawSrc : sanitizeSvgContent(rawSrc);
          if (!safeSrc) return null;
          const format: 'svg' | 'png' =
            pt.format === 'png' || /^data:image\/(png|jpeg|jpg|webp|gif);/i.test(safeSrc)
              ? 'png'
              : 'svg';
          const out: LayeredAssetPart = {
            role,
            src: safeSrc,
            format,
            x: clamp(Number(pt.x ?? 0), -1, 1),
            y: clamp(Number(pt.y ?? 0), -1, 1),
            scale: clamp(Number(pt.scale ?? 1) || 1, 0.05, 4),
            pivotX: clamp(Number(pt.pivotX ?? 0.5), 0, 1),
            pivotY: clamp(Number(pt.pivotY ?? 0.5), 0, 1),
            zIndex: Number.isFinite(Number(pt.zIndex)) ? Number(pt.zIndex) : pIdx * 2,
          };
          if (pt.rotationDeg !== undefined && Number.isFinite(Number(pt.rotationDeg))) {
            out.rotationDeg = clamp(Number(pt.rotationDeg), -180, 180);
          }
          return out;
        })
        .filter((pt): pt is LayeredAssetPart => pt !== null);

      if (parts.length > 0) {
        const entry: LayeredAssetDefinition = {
          mode: def.mode === 'prop' ? 'prop' : 'character',
          parts,
        };
        if (def.baseStrokeWidth !== undefined && Number.isFinite(Number(def.baseStrokeWidth))) {
          entry.baseStrokeWidth = clamp(Number(def.baseStrokeWidth), 1, 12);
        }
        cleanLayers[assetId] = entry;
      }
    }
    if (Object.keys(cleanLayers).length > 0) {
      proj.asset_layers = cleanLayers;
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
      if (isValidExpression(p.expression)) {
        placement.expression = p.expression;
      }
      if (typeof p.look_at === 'string' && p.look_at.trim()) {
        placement.look_at = p.look_at.trim();
      }
      if (p.depth_3d !== undefined && Number.isFinite(Number(p.depth_3d))) {
        placement.depth_3d = clamp(Number(p.depth_3d), 0, 1);
      }
      if (p.realism_mode === 'auto' || p.realism_mode === 'stylized_3d' || p.realism_mode === 'flat') {
        placement.realism_mode = p.realism_mode;
      }
      if (typeof p.sfx_auto === 'boolean') {
        placement.sfx_auto = p.sfx_auto;
      }
      if (typeof p.sfx_prompt === 'string' && p.sfx_prompt.trim()) {
        placement.sfx_prompt = p.sfx_prompt.trim();
      }
      if (p.sfx_custom_params && typeof p.sfx_custom_params === 'object') {
        const sp = p.sfx_custom_params as Record<string, unknown>;
        const wf: SFXWaveform =
          sp.waveform === 'sine' || sp.waveform === 'triangle' || sp.waveform === 'sawtooth' || sp.waveform === 'noise'
            ? sp.waveform
            : 'noise';
        placement.sfx_custom_params = {
          waveform: wf,
          baseFreq: clamp(Number(sp.baseFreq ?? 360), 40, 4000),
          filterFreq: clamp(Number(sp.filterFreq ?? 1200), 80, 12000),
          qFactor: clamp(Number(sp.qFactor ?? 2.2), 0.3, 18),
          attack: clamp(Number(sp.attack ?? 0.04), 0.005, 1.0),
          decay: clamp(Number(sp.decay ?? 0.3), 0.03, 2.5),
          modulateByVelocity: Boolean(sp.modulateByVelocity ?? true),
        };
      }
      if (Array.isArray(p.action_cues)) {
        const parsedCues: AssetActionCue[] = p.action_cues
          .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
          .map((c) => {
            const cue: AssetActionCue = {
              start_pct: clamp(Number(c.start_pct ?? 0), 0, 1),
              action: resolveCharacterAnimation(c.action, asset_id, label, narration),
            };
            if (c.end_pct !== undefined && Number.isFinite(Number(c.end_pct))) {
              cue.end_pct = clamp(Number(c.end_pct), cue.start_pct, 1);
            }
            if (isValidExpression(c.expression)) cue.expression = c.expression;
            if (typeof c.target_asset_id === 'string' && c.target_asset_id.trim()) {
              cue.target_asset_id = c.target_asset_id.trim();
            }
            if (typeof c.label === 'string' && c.label.trim()) {
              cue.label = c.label.trim();
            }
            return cue;
          })
          .sort((a, b) => a.start_pct - b.start_pct);
        if (parsedCues.length > 0) placement.action_cues = parsedCues;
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
      'step', 'cheer', 'drill', 'laser', 'type', 'transition',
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
      'xray_loupe',
      'error_bars',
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
      background_image_url: isSafeImageUrl(s.background_image_url),
      background_cues: Array.isArray(s.background_cues)
        ? s.background_cues
            .filter((bc): bc is Record<string, unknown> => Boolean(bc && typeof bc === 'object'))
            .map((bc): BackgroundCue => {
              const normTheme = normalizeBackgroundThemeAlias(bc.theme) ?? 'clean_studio';
              const tr =
                bc.transition === 'wipe' || bc.transition === 'zoom' || bc.transition === 'crossfade'
                  ? bc.transition
                  : 'crossfade';
              const cue: BackgroundCue = {
                at_pct: clamp(Number(bc.at_pct ?? 0), 0, 1),
                theme: normTheme,
                transition: tr,
              };
              const safeImg = isSafeImageUrl(bc.image_url);
              if (safeImg) cue.image_url = safeImg;
              return cue;
            })
            .sort((a, b) => a.at_pct - b.at_pct)
        : undefined,
      track_asset_id:
        typeof s.track_asset_id === 'string' && s.track_asset_id.trim()
          ? s.track_asset_id.trim()
          : undefined,
      camera_zoom:
        s.camera_zoom !== undefined && Number.isFinite(Number(s.camera_zoom))
          ? clamp(Number(s.camera_zoom), 1.0, 3.0)
          : undefined,
      auto_direct: typeof s.auto_direct === 'boolean' ? s.auto_direct : undefined,
      enable_3d_depth: typeof s.enable_3d_depth === 'boolean' ? s.enable_3d_depth : undefined,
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
      caption_highlight_color:
        typeof s.caption_highlight_color === 'string' &&
        /^#[0-9a-fA-F]{3,8}$/.test(s.caption_highlight_color.trim())
          ? s.caption_highlight_color.trim()
          : undefined,
      word_timings: Array.isArray(s.word_timings)
        ? s.word_timings
            .filter((wt): wt is Record<string, unknown> => Boolean(wt && typeof wt === 'object' && wt.word))
            .map((wt): WordTiming => ({
              word: String(wt.word),
              start: Math.max(0, Number(wt.start) || 0),
              end: Math.max(Math.max(0, Number(wt.start) || 0) + 0.04, Number(wt.end) || 0.1),
            }))
            .sort((a, b) => a.start - b.start)
        : undefined,
      sfx_bed:
        rawBed && validBeds.includes(rawBed)
          ? (rawBed as import('../types/studio').SfxBedType)
          : undefined,
      sfx_hit:
        rawShot && validShots.includes(rawShot)
          ? (rawShot as import('../types/studio').SfxOneShotType)
          : undefined,
      sfx_cues: Array.isArray(s.sfx_cues)
        ? s.sfx_cues
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && typeof c.sfx === 'string' && validShots.includes(c.sfx) && c.sfx !== 'none'))
            .map((c, ci): SceneSfxCue => ({
              id: typeof c.id === 'string' && c.id ? c.id : `cue_${idx}_${ci}`,
              time: Math.max(0, Number(c.time) || 0),
              sfx: c.sfx as SfxOneShotType,
              volume: clamp(Number(c.volume ?? 0.18), 0.02, 0.8),
              reason: typeof c.reason === 'string' ? c.reason : undefined,
              asset_id: typeof c.asset_id === 'string' ? c.asset_id : undefined,
            }))
            .sort((a, b) => a.time - b.time)
        : undefined,
      director_notes:
        s.director_notes && typeof s.director_notes === 'object'
          ? (s.director_notes as SceneDirectorNotes)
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

  if (typeof input.sfx_auto_generate === 'boolean') {
    proj.sfx_auto_generate = input.sfx_auto_generate;
  }
  if (input.sfx_master_volume !== undefined && Number.isFinite(Number(input.sfx_master_volume))) {
    proj.sfx_master_volume = clamp(Number(input.sfx_master_volume), 0, 1);
  }
  if (typeof input.sfx_muted === 'boolean') {
    proj.sfx_muted = input.sfx_muted;
  }
  if (input.sfx_asset_overrides && typeof input.sfx_asset_overrides === 'object') {
    const cleanOverrides: Record<string, AssetSFXOverride> = {};
    for (const [k, rawOv] of Object.entries(input.sfx_asset_overrides as Record<string, unknown>)) {
      if (!rawOv || typeof rawOv !== 'object') continue;
      const ov = rawOv as Record<string, unknown>;
      const validCats: ReadonlyArray<SFXCategory> = ['vehicle', 'diagram', 'ui', 'character', 'tech', 'default'];
      const entry: AssetSFXOverride = {};
      if (typeof ov.autoGenerate === 'boolean') entry.autoGenerate = ov.autoGenerate;
      if (typeof ov.prompt === 'string' && ov.prompt.trim()) entry.prompt = ov.prompt.trim();
      if (typeof ov.category === 'string' && (validCats as readonly string[]).includes(ov.category)) {
        entry.category = ov.category as SFXCategory;
      }
      if (ov.params && typeof ov.params === 'object') {
        const sp = ov.params as Record<string, unknown>;
        const wf: SFXWaveform =
          sp.waveform === 'sine' || sp.waveform === 'triangle' || sp.waveform === 'sawtooth' || sp.waveform === 'noise'
            ? sp.waveform
            : 'noise';
        const params: SFXCustomParams = {
          waveform: wf,
          baseFreq: clamp(Number(sp.baseFreq ?? 360), 40, 4000),
          filterFreq: clamp(Number(sp.filterFreq ?? 1200), 80, 12000),
          qFactor: clamp(Number(sp.qFactor ?? 2.2), 0.3, 18),
          attack: clamp(Number(sp.attack ?? 0.04), 0.005, 1.0),
          decay: clamp(Number(sp.decay ?? 0.3), 0.03, 2.5),
          modulateByVelocity: Boolean(sp.modulateByVelocity ?? true),
        };
        entry.params = params;
      }
      cleanOverrides[k] = entry;
    }
    if (Object.keys(cleanOverrides).length > 0) {
      proj.sfx_asset_overrides = cleanOverrides;
    }
  }

  if (typeof input.ai_palette_notes === 'string' && input.ai_palette_notes.trim()) {
    proj.ai_palette_notes = input.ai_palette_notes.trim().slice(0, 600);
  }

  if (input.asset_meta && typeof input.asset_meta === 'object') {
    const validRoles: ReadonlyArray<AssetSemanticRole> = [
      'character',
      'building',
      'landmark',
      'vehicle',
      'machine',
      'prop',
      'icon',
    ];
    const cleanMeta: Record<string, AssetVisualMeta> = {};
    for (const [k, rawMeta] of Object.entries(input.asset_meta as Record<string, unknown>)) {
      if (!rawMeta || typeof rawMeta !== 'object') continue;
      const m = rawMeta as Record<string, unknown>;
      const role =
        typeof m.role === 'string' && (validRoles as readonly string[]).includes(m.role)
          ? (m.role as AssetSemanticRole)
          : inferAssetSemanticRole(k);
      const entry: AssetVisualMeta = { role };
      if (Number.isFinite(Number(m.realHeightMeters)) && Number(m.realHeightMeters) > 0) {
        entry.realHeightMeters = clamp(Number(m.realHeightMeters), 0.1, 500);
      }
      if (Number.isFinite(Number(m.baseScale)) && Number(m.baseScale) > 0) {
        entry.baseScale = clamp(Number(m.baseScale), 0.2, 3.0);
      }
      if (Number.isFinite(Number(m.aspectRatio)) && Number(m.aspectRatio) > 0) {
        entry.aspectRatio = clamp(Number(m.aspectRatio), 0.2, 5.0);
      }
      if (typeof m.viewBox === 'string' && m.viewBox.trim()) {
        entry.viewBox = m.viewBox.trim();
      }
      if (typeof m.prompt === 'string' && m.prompt.trim()) {
        entry.prompt = m.prompt.trim().slice(0, 800);
      }
      if (
        m.generatedBy === 'ai_svg' ||
        m.generatedBy === 'ai_png' ||
        m.generatedBy === 'custom' ||
        m.generatedBy === 'builtin'
      ) {
        entry.generatedBy = m.generatedBy;
      }
      cleanMeta[k] = entry;
    }
    if (Object.keys(cleanMeta).length > 0) {
      proj.asset_meta = cleanMeta;
    }
  }

  return proj;
}

export const ASSET_ROLE_SPECS: Record<
  AssetSemanticRole,
  { label: string; realHeightMeters: number; baseScale: number; grounded: boolean; viewBox: string }
> = {
  character: {
    label: 'Person / Character',
    realHeightMeters: 1.7,
    baseScale: 0.92,
    grounded: true,
    viewBox: '0 0 220 340',
  },
  building: {
    label: 'Building / Facade',
    realHeightMeters: 8.5,
    baseScale: 1.78,
    grounded: true,
    viewBox: '0 0 320 420',
  },
  landmark: {
    label: 'Landmark / Monument',
    realHeightMeters: 12.0,
    baseScale: 1.95,
    grounded: true,
    viewBox: '0 0 380 420',
  },
  vehicle: {
    label: 'Vehicle / Ship / Aircraft',
    realHeightMeters: 2.3,
    baseScale: 1.28,
    grounded: true,
    viewBox: '0 0 380 200',
  },
  machine: {
    label: 'Machine / Apparatus',
    realHeightMeters: 3.1,
    baseScale: 1.22,
    grounded: true,
    viewBox: '0 0 320 260',
  },
  prop: {
    label: 'Prop / Tool / Object',
    realHeightMeters: 0.85,
    baseScale: 0.56,
    grounded: false,
    viewBox: '0 0 200 200',
  },
  icon: {
    label: 'Icon / Badge / Emblem',
    realHeightMeters: 0.65,
    baseScale: 0.48,
    grounded: false,
    viewBox: '0 0 200 200',
  },
};

export function inferAssetSemanticRole(
  assetId: string,
  label = '',
  prompt = '',
): AssetSemanticRole {
  const hay = `${assetId} ${label} ${prompt}`.toLowerCase();
  if (
    /(engineer|worker|surveyor|person|people|human|man|woman|girl|boy|child|narrator|pilot|captain|scientist|doctor|teacher|farmer|villager|citizen|townsperson|crew|architect|explorer)/.test(
      hay,
    )
  ) {
    return 'character';
  }
  if (
    /(tower|bridge|mountain_peak|monument|stadium|dam|pyramid|cathedral|temple|portal|tunnel_portal|lighthouse|gate|arch|landmark)/.test(
      hay,
    )
  ) {
    return 'landmark';
  }
  if (
    /(building|house|office|factory|school|hospital|station|warehouse|hotel|city|skyscraper|apartment|shop|store|wall|structure|palace|fort|castle|barn|mill|hall)/.test(
      hay,
    )
  ) {
    return 'building';
  }
  if (
    /(car|truck|bus|van|train|locomotive|ship|boat|vessel|airplane|plane|jet|helicopter|rocket|rover|bike|bicycle|submarine|excavator|bulldozer|vehicle|wagon|carriage)/.test(
      hay,
    )
  ) {
    return 'vehicle';
  }
  if (
    /(tbm|drill|machine|engine|generator|turbine|pump|robot|crane|reactor|press|crusher|total_station|theodolite|radar|telescope|satellite|gear|motor|boiler)/.test(
      hay,
    )
  ) {
    return 'machine';
  }
  if (
    /(badge|icon|logo|symbol|emblem|arrow|check|error|warning|star|shield|crown|flag|mark|pin|compass|chart|graph|clock|calendar)/.test(
      hay,
    )
  ) {
    return 'icon';
  }
  return 'prop';
}

export function isAssetGroundedRole(role?: AssetSemanticRole): boolean {
  if (!role) return false;
  return ASSET_ROLE_SPECS[role]?.grounded ?? false;
}

export function isAssetGeneratedByAI(
  assetMeta: Record<string, AssetVisualMeta> | undefined,
  assetId: string,
): boolean {
  const src = assetMeta?.[assetId]?.generatedBy;
  return src === 'ai_svg' || src === 'ai_png';
}

/**
 * Computes a harmonious relative placement scale so buildings visibly tower over people,
 * vehicles sit naturally alongside characters, and props match human hand/table proportions.
 */
export function computeMatchedAssetScale(
  role: AssetSemanticRole,
  realHeightMeters?: number,
  format: VideoFormat = 'short',
): number {
  const spec = ASSET_ROLE_SPECS[role] ?? ASSET_ROLE_SPECS.prop;
  let scale = spec.baseScale;
  if (Number.isFinite(realHeightMeters) && (realHeightMeters as number) > 0) {
    const h = realHeightMeters as number;
    // Compress real-world dynamic range gently (log ratio around 1.7m human)
    // so skyscrapers stay towering while humans remain clearly expressive on screen.
    if (role === 'character') {
      scale = clamp(0.88 * Math.pow(h / 1.7, 0.35), 0.62, 1.15);
    } else if (role === 'building' || role === 'landmark') {
      scale = clamp(1.38 + Math.log10(Math.max(1.5, h)) * 0.62, 1.42, 2.25);
    } else if (role === 'vehicle' || role === 'machine') {
      scale = clamp(0.96 + Math.log10(Math.max(1.0, h)) * 0.58, 0.92, 1.65);
    } else {
      scale = clamp(0.46 + Math.min(h, 2.0) * 0.16, 0.38, 0.78);
    }
  }
  if (format === 'long') {
    scale *= 1.06;
  }
  return Math.round(clamp(scale, 0.32, 2.4) * 100) / 100;
}

/**
 * Rebalances all placements in a scene so people, buildings, vehicles, machines,
 * and props match in harmonious relative sizes and ground-align cleanly.
 */
export function rebalanceScenePlacementScales(
  scene: SceneItem,
  assetMeta?: Record<string, AssetVisualMeta>,
  format: VideoFormat = 'short',
): SceneItem {
  if (!scene.placements || scene.placements.length === 0) return scene;
  const nextPlacements = scene.placements.map((p) => {
    const meta = p.asset_id ? assetMeta?.[p.asset_id] : undefined;
    const role = meta?.role ?? inferAssetSemanticRole(p.asset_id, p.label, meta?.prompt);
    const scale = computeMatchedAssetScale(role, meta?.realHeightMeters, format);
    const layer =
      p.layer ??
      (role === 'building' || role === 'landmark'
        ? 'background'
        : role === 'prop' || role === 'icon'
          ? 'foreground'
          : 'midground');
    return {
      ...p,
      scale,
      layer,
    };
  });
  return {
    ...scene,
    placements: nextPlacements,
  };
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
  const p = easeInOutCubic(clamp(progress, 0, 1));
  switch (camera) {
    case 'medium':
      return { scale: 1.07 + 0.04 * p, translateX: width * (0.012 - 0.024 * p), translateY: -height * 0.014 * p };
    case 'close_up':
      return { scale: 1.15 + 0.05 * p, translateX: 0, translateY: -height * 0.022 * p };
    case 'slow_zoom_in':
      return { scale: 1.02 + 0.14 * p, translateX: 0, translateY: -height * 0.015 * p };
    case 'pan_left':
      return { scale: 1.1, translateX: width * (0.04 - 0.08 * p), translateY: 0 };
    case 'pan_right':
      return { scale: 1.1, translateX: width * (-0.04 + 0.08 * p), translateY: 0 };
    case 'wide':
    default:
      return { scale: 1.02 + 0.03 * p, translateX: width * (-0.01 + 0.02 * p), translateY: 0 };
  }
}

export interface InterpolatedCameraState {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Logarithmically interpolates zoom so zoom-in/zoom-out feels optically constant-speed
 * (matching professional NLE/compositor cameras like After Effects & DaVinci Resolve).
 */
export function opticalZoomLerp(zA: number, zB: number, u: number): number {
  const safeA = Math.max(0.25, zA || 1);
  const safeB = Math.max(0.25, zB || 1);
  return Math.exp(Math.log(safeA) + (Math.log(safeB) - Math.log(safeA)) * clamp(u, 0, 1));
}

/**
 * Clamps camera translation strictly inside the scaled canvas bounds so panning,
 * zooming, or tracking a moving asset NEVER exposes empty bars at viewport edges.
 */
export function clampCameraTranslation(
  translateX: number,
  translateY: number,
  scale: number,
  width: number,
  height: number,
): { translateX: number; translateY: number } {
  const s = Math.max(1.0, scale || 1.0);
  const maxX = Math.max(0, (width * (s - 1)) / 2);
  const maxY = Math.max(0, (height * (s - 1)) / 2);
  return {
    translateX: clamp(translateX, -maxX, maxX),
    translateY: clamp(translateY, -maxY, maxY),
  };
}

/**
 * Returns subtle 3D depth parallax multiplier per layer so camera pans shift
 * foreground, midground, and background planes independently.
 */
export function getLayerParallaxFactor(layer?: PlacementLayer): number {
  if (layer === 'background') return 0.42;
  if (layer === 'foreground') return 1.16;
  return 1.0;
}

/**
 * Sorts keyframes by t, clamps before/after endpoints, and smoothly interpolates
 * normalized focal point (x, y) and optical log-zoom using the target keyframe's ease curve.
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
      const easeCurve = b.ease || a.ease || 'inOutCubic';
      const u = applyCameraEase((localTime - a.t) / span, easeCurve);
      const zoom =
        easeCurve === 'linear'
          ? (a.zoom || 1) + ((b.zoom || 1) - (a.zoom || 1)) * u
          : opticalZoomLerp(a.zoom || 1, b.zoom || 1, u);
      return {
        x: clamp(a.x + (b.x - a.x) * u, 0, 1),
        y: clamp(a.y + (b.y - a.y) * u, 0, 1),
        zoom: clamp(zoom, 0.5, 4),
      };
    }
  }
  return { x: 0.5, y: 0.5, zoom: 1.0 };
}

export interface UnifiedCameraTransform extends CameraTransform {
  focalX: number;
  focalY: number;
  hasKeyframes: boolean;
  isTracking: boolean;
}

/**
 * Evaluates a tracked asset's smoothed studio focal position with velocity look-ahead
 * (lead room) and caption-safe vertical offset so bottom captions never cover feet/hands.
 */
export function getTrackedAssetFocalPoint(
  placement: Placement,
  localTime: number,
  duration: number,
  isPortrait: boolean,
): { x: number; y: number } {
  const dur = Math.max(0.5, duration || 5.0);
  const enterAt = placement.enter_at ?? 0;
  const effNow = Math.max(0, localTime - enterAt);
  const effAhead = Math.max(0, localTime + 0.22 - enterAt);
  const nowPath = getPlacementPathCoords(placement, clamp(effNow / dur, 0, 1));
  const aheadPath = getPlacementPathCoords(placement, clamp(effAhead / dur, 0, 1));
  const vx = aheadPath.x - nowPath.x;
  const vy = aheadPath.y - nowPath.y;
  // Subtle lead room ahead of motion + upward framing bias for caption safety
  const leadX = clamp(vx * 0.45, -0.06, 0.06);
  const leadY = clamp(vy * 0.25, -0.03, 0.03);
  const captionBiasY = isPortrait ? 0.045 : 0.025;
  return {
    x: clamp(nowPath.x + leadX, 0.12, 0.88),
    y: clamp(nowPath.y + leadY + captionBiasY, 0.16, 0.82),
  };
}

/**
 * Computes a studio-grade, edge-clamped world camera transform:
 * 1. If `scene.track_asset_id` matches a placement, smoothly locks onto the moving asset
 *    with optical zoom-in/out envelope, velocity look-ahead, and caption-safe framing.
 * 2. Otherwise evaluates `camera_keyframes` with optical log-zoom & edge clamping.
 * 3. Otherwise falls back cleanly to legacy `scene.camera` framing.
 */
export function computeKeyframedCameraTransform(
  scene: Pick<SceneItem, 'camera' | 'camera_keyframes'> &
    Partial<Pick<SceneItem, 'track_asset_id' | 'camera_zoom' | 'placements'>>,
  localTime: number,
  duration: number,
  width: number,
  height: number,
): UnifiedCameraTransform {
  const dur = Math.max(0.5, duration || 5.0);
  const isPortrait = height >= width;

  // Priority 1: Explicit studio asset tracking
  if (scene.track_asset_id && Array.isArray(scene.placements)) {
    const tracked = scene.placements.find((p) => p.asset_id === scene.track_asset_id);
    if (tracked) {
      const targetZoom = clamp(scene.camera_zoom ?? 1.42, 1.05, 2.8);
      const progress = clamp(localTime / dur, 0, 1);
      // Smooth establish -> track zoomed -> settle wide envelope
      const easeIn = easeInOutCubic(clamp(progress / 0.22, 0, 1));
      const easeOut = easeInOutCubic(clamp((1 - progress) / 0.22, 0, 1));
      const blend = Math.min(easeIn, easeOut);
      const scale = opticalZoomLerp(1.0, targetZoom, blend);
      const focal = getTrackedAssetFocalPoint(tracked, localTime, dur, isPortrait);
      const blendedX = 0.5 + (focal.x - 0.5) * blend;
      const blendedY = 0.5 + (focal.y - 0.5) * blend;
      const rawTx = (0.5 - blendedX) * width * scale;
      const rawTy = (0.5 - blendedY) * height * scale;
      const clamped = clampCameraTranslation(rawTx, rawTy, scale, width, height);
      return {
        scale,
        translateX: clamped.translateX,
        translateY: clamped.translateY,
        focalX: blendedX,
        focalY: blendedY,
        hasKeyframes: true,
        isTracking: true,
      };
    }
  }

  // Priority 2: Keyframed optical camera moves with strict edge clamping
  if (scene.camera_keyframes && scene.camera_keyframes.length > 0) {
    const kf = interpolateCameraKeyframes(scene.camera_keyframes, localTime);
    const scale = Math.max(1.0, kf.zoom);
    const rawTx = (0.5 - kf.x) * width * scale;
    const rawTy = (0.5 - kf.y) * height * scale;
    const clamped = clampCameraTranslation(rawTx, rawTy, scale, width, height);
    return {
      scale,
      translateX: clamped.translateX,
      translateY: clamped.translateY,
      focalX: kf.x,
      focalY: kf.y,
      hasKeyframes: true,
      isTracking: false,
    };
  }

  // Priority 3: Legacy enum camera framing (also clamped safely)
  const progress = clamp(localTime / dur, 0, 1);
  const legacy = computeCameraTransform(scene.camera, progress, width, height);
  const clamped = clampCameraTranslation(legacy.translateX, legacy.translateY, legacy.scale, width, height);
  return {
    scale: legacy.scale,
    translateX: clamped.translateX,
    translateY: clamped.translateY,
    focalX: 0.5,
    focalY: 0.5,
    hasKeyframes: false,
    isTracking: false,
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

  // 5. Explicit Sound & Foley Director cues (take precedence cleanly when present)
  if (scene.sfx_cues && scene.sfx_cues.length > 0) {
    const custom: SceneSfxEvent[] = scene.sfx_cues
      .filter((c) => c.sfx && c.sfx !== 'none')
      .map((c, idx) => ({
        id: c.id || `${scene.id}:dir:${idx}`,
        time: clamp(c.time, 0, dur),
        sfx: c.sfx as Exclude<SfxOneShotType, 'none'>,
        volume: clamp(c.volume ?? 0.18, 0.02, 0.8),
      }));
    return custom.sort((a, b) => a.time - b.time);
  }

  return events.sort((a, b) => a.time - b.time);
}

/**
 * Returns the active word index for caption highlighting & lip-sync.
 * Uses exact voice-synced `word_timings` when present and matching word count,
 * otherwise falls back smoothly to Unicode-safe character-weighted pacing.
 */
export function getActiveWordIndexWithTimings(
  words: string[],
  localTime: number,
  duration: number,
  wordTimings?: WordTiming[],
): number {
  if (words.length === 0) return 0;
  if (wordTimings && wordTimings.length === words.length) {
    for (let i = 0; i < wordTimings.length; i++) {
      if (localTime < wordTimings[i].end) {
        return i;
      }
    }
    return words.length - 1;
  }

  const weights = words.map((w) => {
    const cleaned = w.replace(/[\s.,!?;:"'()[\]{}।]/g, '');
    return Math.max(2, Array.from(cleaned).length + 1);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const activeDuration = Math.max(0.4, duration * 0.94);
  const targetWeight = clamp(localTime / activeDuration, 0, 0.9999) * totalWeight;
  let accum = 0;
  for (let i = 0; i < words.length; i++) {
    accum += weights[i];
    if (targetWeight < accum) return i;
  }
  return words.length - 1;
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
    case 'cheer': {
      alpha = easeOutCubic(localTime / 0.25);
      const bounce = Math.abs(Math.sin(localTime * 8.2));
      offsetY = -bounce * 20;
      animScaleY = 1 + bounce * 0.055;
      animScaleX = 1 - bounce * 0.025;
      rotationRad = Math.sin(localTime * 5.2) * 0.045;
      break;
    }
    case 'wave': {
      alpha = enter;
      offsetY = Math.sin(localTime * 3.0) * 4;
      rotationRad = Math.sin(localTime * 3.2) * 0.025;
      break;
    }
    case 'explain': {
      alpha = enter;
      offsetY = Math.sin(localTime * 3.8) * 4.5;
      rotationRad = Math.sin(localTime * 2.1) * 0.022;
      break;
    }
    case 'nod': {
      alpha = enter;
      offsetY = Math.max(0, Math.sin(localTime * 6.0)) * 5;
      animScaleY = 1 - Math.max(0, Math.sin(localTime * 6.0)) * 0.02;
      break;
    }
    case 'work_type': {
      alpha = enter;
      offsetY = Math.sin(localTime * 11) * 2.2;
      rotationRad = Math.sin(localTime * 4) * 0.015;
      break;
    }
    case 'spin_gear': {
      alpha = enter;
      rotationRad = localTime * 1.9;
      break;
    }
    case 'build_rise': {
      const rise = easeOutCubic(localTime / 0.9);
      alpha = rise;
      offsetY = (1 - rise) * 85;
      animScaleY = 0.2 + 0.8 * rise;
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

export interface ActiveScriptPerformance {
  action: AnimationType;
  expression: CharacterExpression;
  blinkOpen: number; // 0 = closed blink, 1 = wide open
  eyeState: EyeBlinkState;
  gazeX: number; // -1..1 horizontal eye gaze
  gazeY: number; // -1..1 vertical eye gaze
  mouthState: MouthState;
  mouthLayerState: LayeredMouthState;
  lookTargetId?: string;
}

/**
 * Resolves each asset's independent script-driven performance at localTime:
 * active action cue, facial expression, 3-state asynchronous eye blink, gaze tracking toward
 * `look_at` / `target_asset_id` / nearest active peer, and lip-sync mouth states.
 */
export function resolveActiveScriptPerformance(
  p: Placement,
  placementIndex: number,
  scene: Pick<SceneItem, 'narration' | 'placements' | 'auto_direct'>,
  localTime: number,
  duration: number,
): ActiveScriptPerformance {
  const dur = Math.max(0.5, duration || 5.0);
  const progress = clamp(localTime / dur, 0, 1);

  let action: AnimationType = p.animation;
  let expression: CharacterExpression = p.expression || 'neutral';
  let lookTargetId: string | undefined = p.look_at || p.target_asset_id;

  // 1. Explicit per-asset action_cues timeline
  if (p.action_cues && p.action_cues.length > 0) {
    const matched = [...p.action_cues]
      .sort((a, b) => a.start_pct - b.start_pct)
      .find((c) => progress >= c.start_pct && (c.end_pct === undefined || progress <= c.end_pct));
    const fallbackCue = [...p.action_cues]
      .sort((a, b) => a.start_pct - b.start_pct)
      .filter((c) => progress >= c.start_pct)
      .pop();
    const cue = matched || fallbackCue;
    if (cue) {
      action = cue.action;
      if (cue.expression) expression = cue.expression;
      if (cue.target_asset_id) lookTargetId = cue.target_asset_id;
    }
  } else if (scene.auto_direct !== false) {
    // 2. Smart script narration inference when no explicit cue overrides this asset
    const cat = classifyAssetCategory(p.asset_id, p.label);
    if (cat === 'person' && !p.expression) {
      const narr = String(scene.narration || '').toLowerCase();
      if (action === 'cheer' || /(cheer|celebrat|victory|success|seamlessly|breakthrough|ජය|සතුට)/.test(narr)) {
        expression = 'excited';
      } else if (action === 'wave' || /(hello|welcome|greet|ආයුබෝවන්)/.test(narr)) {
        expression = 'happy';
      } else if (action === 'explain' || /(how|why|explain|show|transfer|පැහැදිලි)/.test(narr)) {
        expression = 'talking';
      } else if (action === 'point_inspect' || /(inspect|verify|check|measure|lock|පරීක්ෂා)/.test(narr)) {
        expression = 'focused';
      } else {
        expression = 'neutral';
      }
    }
  }

  // Automatic expression pairing for explicit action overrides
  if (!p.expression && expression === 'neutral') {
    if (action === 'cheer') expression = 'excited';
    else if (action === 'wave') expression = 'happy';
    else if (action === 'explain') expression = 'talking';
    else if (action === 'point_inspect') expression = 'focused';
  }

  // 3. Natural 3-state asynchronous eye blinking (eyes_open -> eyes_half -> eyes_closed -> eyes_half -> eyes_open)
  const blinkPeriod = 3.1 + (placementIndex % 4) * 0.57;
  const blinkPhase = (Math.max(0, localTime) + placementIndex * 1.13) % blinkPeriod;
  const blinkWindow = 0.18;
  let blinkOpen = 1;
  let eyeState: EyeBlinkState = 'eyes_open';
  if (blinkPhase > blinkPeriod - blinkWindow) {
    const bp = (blinkPhase - (blinkPeriod - blinkWindow)) / blinkWindow;
    if (bp < 0.25 || bp >= 0.75) {
      eyeState = 'eyes_half';
      blinkOpen = 0.48;
    } else {
      eyeState = 'eyes_closed';
      blinkOpen = 0.08;
    }
  }

  // 4. Eye gaze tracking toward look_at target or nearest active peer asset
  let gazeX = 0;
  let gazeY = 0;
  const selfPos = getPlacementPathCoords(p, progress);
  const peers = (scene.placements || []).filter(
    (other) => other !== p && other.asset_id && other.asset_id !== p.asset_id,
  );
  const target =
    (lookTargetId ? peers.find((other) => other.asset_id === lookTargetId) : undefined) ||
    (peers.length > 0 ? peers[0] : undefined);
  if (target) {
    const tp = getPlacementPathCoords(target, progress);
    gazeX = clamp((tp.x - selfPos.x) * 2.2, -1, 1);
    gazeY = clamp((tp.y - selfPos.y) * 2.0, -1, 1);
  } else {
    gazeX = Math.sin(localTime * 0.9 + placementIndex * 1.7) * 0.35;
  }

  // 5. Lip-sync / expressive mouth state & modular layer mouth key
  let mouthState: MouthState = p.mouth_state || 'closed';
  if (!p.mouth_state) {
    if (action === 'cheer' || expression === 'excited') {
      mouthState = Math.sin(localTime * 8) > -0.2 ? 'wide' : 'open';
    } else if (action === 'explain' || expression === 'talking' || expression === 'happy') {
      const words = splitCaptionWords(scene.narration || '');
      if (words.length > 0) {
        const wave = Math.abs(Math.sin(localTime * 11.5 + placementIndex * 0.8));
        mouthState = wave > 0.72 ? 'open' : wave > 0.36 ? 'small' : 'closed';
      } else {
        mouthState = 'small';
      }
    }
  }

  let mouthLayerState: LayeredMouthState = 'mouth_neutral';
  if (expression === 'surprised' || (mouthState === 'wide' && action !== 'cheer' && expression !== 'happy')) {
    mouthLayerState = 'mouth_surprised';
  } else if (
    expression === 'happy' ||
    expression === 'excited' ||
    action === 'cheer' ||
    action === 'wave' ||
    mouthState === 'open' ||
    mouthState === 'wide'
  ) {
    mouthLayerState = 'mouth_happy';
  }

  return {
    action,
    expression,
    blinkOpen,
    eyeState,
    gazeX,
    gazeY,
    mouthState,
    mouthLayerState,
    lookTargetId: target?.asset_id,
  };
}

export interface ActiveBackgroundState {
  currentTheme: ResolvedBackgroundTheme;
  currentImageUrl?: string;
  prevTheme?: ResolvedBackgroundTheme;
  prevImageUrl?: string;
  blend: number; // 0..1 transition progress when switching mid-scene
  transition: 'crossfade' | 'wipe' | 'zoom';
}

/**
 * Resolves the active background (and optional mid-scene transition state) driven by
 * `scene.background_cues` or `scene.background_theme` + `scene.background_image_url`.
 */
export function resolveActiveBackgroundCue(
  scene: SceneItem,
  localTime: number,
  duration: number,
  styleId: StyleId = 'clean_vector',
): ActiveBackgroundState {
  const baseTheme = resolveBackgroundTheme(scene, styleId);
  const cues = scene.background_cues;
  if (!cues || cues.length === 0) {
    return {
      currentTheme: baseTheme,
      currentImageUrl: scene.background_image_url,
      blend: 1,
      transition: 'crossfade',
    };
  }

  const dur = Math.max(0.5, duration || 5.0);
  const progress = clamp(localTime / dur, 0, 1);
  const sorted = [...cues].sort((a, b) => a.at_pct - b.at_pct);
  const allCues: Array<{
    at_pct: number;
    theme: ResolvedBackgroundTheme;
    image_url?: string;
    transition: 'crossfade' | 'wipe' | 'zoom';
  }> = [
    ...(sorted[0].at_pct > 0.02
      ? [
          {
            at_pct: 0,
            theme: baseTheme,
            image_url: scene.background_image_url,
            transition: 'crossfade' as const,
          },
        ]
      : []),
    ...sorted.map((c) => ({
      at_pct: clamp(c.at_pct, 0, 1),
      theme: resolveBackgroundTheme({ ...scene, background_theme: c.theme }, styleId),
      image_url: c.image_url || scene.background_image_url,
      transition: c.transition || 'crossfade',
    })),
  ];

  let activeIdx = 0;
  for (let i = 0; i < allCues.length; i++) {
    if (progress >= allCues[i].at_pct) activeIdx = i;
  }
  const active = allCues[activeIdx];
  const prev = activeIdx > 0 ? allCues[activeIdx - 1] : undefined;
  const elapsedSinceCue = (progress - active.at_pct) * dur;
  const blend = prev ? easeInOutCubic(clamp(elapsedSinceCue / 0.65, 0, 1)) : 1;

  return {
    currentTheme: active.theme,
    currentImageUrl: active.image_url,
    prevTheme: blend < 0.999 ? prev?.theme : undefined,
    prevImageUrl: blend < 0.999 ? prev?.image_url : undefined,
    blend,
    transition: active.transition,
  };
}

/**
 * Automatically directs a scene's placements and camera tracking directly from its narration
 * so users get instant independent acting (cheers, waves, explains, eye tracking) & smooth camera follow.
 */
export function autoDirectSceneFromScript(scene: SceneItem): SceneItem {
  const narr = String(scene.narration || '').toLowerCase();
  const placements = (scene.placements || []).map((p, idx) => {
    const cat = classifyAssetCategory(p.asset_id, p.label);
    const peer = (scene.placements || []).find((other, oi) => oi !== idx && other.asset_id);
    if (cat === 'person') {
      const hasMotion =
        (p.from_x !== undefined && p.to_x !== undefined && Math.abs(p.to_x - p.from_x) > 0.02) ||
        (p.from_y !== undefined && p.to_y !== undefined && Math.abs(p.to_y - p.from_y) > 0.02);
      const isCelebrate = /(cheer|celebrat|victory|success|seamlessly|breakthrough|win|ජය|සතුට|ප්‍රීති)/.test(narr);
      const isExplain = /(how|why|explain|show|transfer|align|coordinates|learn|discover|පැහැදිලි|පෙන්ව)/.test(narr);
      const isInspect = /(inspect|verify|check|measure|drift|angle|scan|පරීක්ෂා|මිනුම්)/.test(narr);
      const finalAction: AnimationType = isCelebrate
        ? 'cheer'
        : isExplain
          ? 'explain'
          : isInspect
            ? 'point_inspect'
            : 'wave';
      const finalExpr: CharacterExpression = isCelebrate
        ? 'excited'
        : isExplain
          ? 'talking'
          : isInspect
            ? 'focused'
            : 'happy';
      return {
        ...p,
        animation: (hasMotion ? 'walk' : finalAction) as AnimationType,
        expression: finalExpr,
        look_at: peer?.asset_id,
        depth_3d: p.depth_3d ?? 0.85,
        action_cues: hasMotion
          ? [
              { start_pct: 0, end_pct: 0.42, action: 'walk' as AnimationType, expression: 'focused' as CharacterExpression, target_asset_id: peer?.asset_id },
              { start_pct: 0.42, end_pct: 1.0, action: finalAction, expression: finalExpr, target_asset_id: peer?.asset_id },
            ]
          : [
              { start_pct: 0, end_pct: 1.0, action: finalAction, expression: finalExpr, target_asset_id: peer?.asset_id },
            ],
      };
    }
    return {
      ...p,
      animation: resolveCharacterAnimation(p.animation, p.asset_id, p.label, scene.narration),
      depth_3d: p.depth_3d ?? 0.8,
    };
  });

  const heroPerson = placements.find((p) => classifyAssetCategory(p.asset_id, p.label) === 'person');
  const heroMachine = placements.find((p) => classifyAssetCategory(p.asset_id, p.label) === 'machine');
  const trackId = heroPerson?.asset_id || heroMachine?.asset_id || placements[0]?.asset_id;

  return {
    ...scene,
    placements,
    auto_direct: true,
    enable_3d_depth: true,
    track_asset_id: trackId,
    camera_zoom: trackId ? 1.32 : undefined,
  };
}

export function buildStrictAIPrompt(
  _styleConfig: StyleConfig,
  topic: string,
  durationSec: number,
  targetLanguage: TargetLanguage = 'en',
  customPrompt?: string,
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

  const cleanedCustomPrompt = typeof customPrompt === 'string' ? customPrompt.trim() : '';
  const customPromptBlock = cleanedCustomPrompt
    ? `\n\nUSER VISUAL, MOTION & CAPTION PROMPT DIRECTIVE:\n${cleanedCustomPrompt}`
    : '';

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

STRICT MOTION-GRAPHICS & 2.5D DIAGRAM CRAFT RULES:
1. 2.5D VOLUMETRIC SVG GRAMMAR: Every foreground SVG asset in "assets" SHOULD include <defs> linearGradient/radialGradient shading, subtle white specular highlights, grounded ellipse shadows, and rounded dark outlines: stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round". Never emit flat unstroked geometric blobs.
2. INDEPENDENT SCRIPT-DRIVEN ACTING: Give every asset its own independent behavior synced to the narration using "action_cues" (array of { start_pct, end_pct, action, expression, target_asset_id }), "expression" ("neutral"|"happy"|"excited"|"focused"|"surprised"|"talking"|"worried"), and "look_at" (target asset_id so eyes & head track the subject).
   - People can use: "walk", "cheer" (hands raised + celebrate), "wave", "explain" (animated talking gestures), "point_inspect", "nod", "work_type", or "stand_idle".
3. DYNAMIC BACKGROUNDS & IMAGES: Set "background_theme" on EVERY scene (NEVER leave it "auto"). When narration pivots between concepts mid-scene, add "background_cues": [{ "at_pct": 0.5, "theme": "graph_paper", "transition": "crossfade" }] so the background transforms behind the acting assets! Do NOT use "mountain_sky" unless the narration is literally about mountains, peaks, or digging through a mountain!
   - Presets: "ocean_horizon", "space_orbit", "night_sky", "city_skyline", "interior_room", "daylight_outdoor", "tunnel_rock", "graph_paper", "minimal_white", "comparison_backdrop", "clean_studio".
   - For niche settings not covered by presets, provide a calm flat-vector SVG in "custom_background_svg".
4. STUDIO CAMERA TRACKING: When following a hero moving asset or explaining a detail closely, set "track_asset_id" (asset_id) and "camera_zoom" (1.25–1.75) OR provide optical "camera_keyframes" (wide 1.0 → zoom 1.45 → wide 1.0). Never let focal points clip subjects behind bottom captions.
5. PACING RULE (NO DEAD FRAMES > 2.5s): Every beat MUST trigger at least one visual change at least every 2.5 seconds (a camera move, action_cue change, background_cue switch, placement/callout reveal, overlay draw, or hud_card update).
6. CLEAN CANVAS RULE: Set "show_heading_overlay": false on "story_beat" scenes and leave "heading" empty unless essential. Communicate concepts visually with 1–2 concise label callout pills (1–3 words).
7. PROGRESSIVE VISUAL EXPLANATION: Use "overlays" (dashed_beam, dimension_bar, progress_mask, angle_arc, target_reticle, status_check, status_error) with staggered "enter_at" times synced directly to narration beats.
8. MICRO-SFX DISCIPLINE: Assign subtle contextual "sfx" cues ("pop", "whoosh", "tick", "chime", "hit") to key placements, camera zooms, and overlay reveals.
9. NARRATIVE ARC & CONTINUITY: Reuse asset keys across consecutive scenes so characters and tools persist with consistent 2.5D style.

STRICT DURATION & PACING RULES:
10. Target total runtime is EXACTLY ${pacing.targetDurationSec} seconds.
11. Generate between ${pacing.minScenes} and ${pacing.maxScenes} visual story beats (recommended: ${pacing.recommendedScenes} beats, averaging ~${pacing.avgSceneSec}s each).
12. Total spoken narration across all scenes MUST be approximately ${pacing.totalWords} words so it reads comfortably in ${pacing.targetDurationSec} seconds.
13. The EXACT mathematical sum of scenes[].duration_sec MUST equal ${pacing.targetDurationSec} seconds (within ±1.0s).

CHARACTER-MATCHED PATH MOTION RULES:
14. Explicitly pick "action", "from_x", "from_y", "to_x", and "to_y" matching what the asset physically does:
    - People: "walk", "cheer", "wave", "explain", "point_inspect", "nod", "work_type", or "stand_idle" — NEVER spinning or flying.
    - Machines & Tools: "drill_bore", "spin_gear", or "operate_steady".
    - Optical / Signal Devices: "laser_sweep" (include "target_asset_id"), "pulse_ping", or "orbit_float".
    - Static Structures: "static", "build_rise", "fade_in", or "zoom_in".
15. Keep placements inside safe margins (x between 0.16 and 0.84, y between 0.30 and 0.68 so kinetic captions at bottom remain completely clear).${customPromptBlock}`;

  const langLabel = targetLanguage === 'si' ? ' in Sinhala (සිංහල)' : ' in English';
  const userPrompt = `Create a ${pacing.targetDurationSec}-second 2.5D animated motion-graphics diagram explainer${langLabel} about: "${topic}". Use ${pacing.minScenes}–${pacing.maxScenes} varied story_beat scenes (~${pacing.totalWords} total spoken words) whose duration_sec values sum to ${pacing.targetDurationSec} seconds.${cleanedCustomPrompt ? `\n\nFollow these specific creative, motion, and styling directions:\n${cleanedCustomPrompt}` : ''}`;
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
