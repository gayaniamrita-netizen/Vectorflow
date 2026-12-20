export type StyleId =
  | 'clean_vector'
  | 'diagram_explainer'
  | 'paper_puppet'
  | 'whiteboard_sketch'
  | 'retro_crt'
  | 'pixel_art';

export type MouthState = 'closed' | 'small' | 'open' | 'wide';

export type TemplateType =
  | 'story_beat'
  | 'title_hook'
  | 'diagram_callout'
  | 'split_comparison'
  | 'step_timeline'
  | 'metric_counter';

export type TransitionType = 'cut' | 'fade' | 'pan_left' | 'zoom_through' | 'wipe_left';

export type CameraFraming =
  | 'wide'
  | 'medium'
  | 'close_up'
  | 'pan_left'
  | 'pan_right'
  | 'slow_zoom_in';

export type CameraEase = 'inOutCubic' | 'inOutQuint' | 'outCubic' | 'linear';

export interface CameraKeyframe {
  t: number; // seconds from scene start
  x: number; // normalized 0..1 focal point X
  y: number; // normalized 0..1 focal point Y
  zoom: number; // 1.0 = wide, 1.5–2.5 = close-up
  ease?: CameraEase;
  sfx?: SfxOneShotType;
}

export type BackgroundTheme =
  | 'auto'
  | 'clean_studio'
  | 'graph_paper'
  | 'minimal_white'
  | 'daylight_outdoor'
  | 'mountain_sky'
  | 'ocean_horizon'
  | 'night_sky'
  | 'space_orbit'
  | 'city_skyline'
  | 'interior_room'
  | 'tunnel_rock'
  | 'comparison_backdrop';

export type ResolvedBackgroundTheme = Exclude<BackgroundTheme, 'auto'>;

export type AssetCategory = 'person' | 'machine' | 'optical' | 'structure' | 'general';

export type PlacementLayer = 'background' | 'midground' | 'foreground';

export type PlacementAmbient = 'none' | 'drift_x' | 'pulse_glow' | 'spin' | 'vibrate';

export type DiagramOverlayKind =
  | 'dashed_beam'
  | 'dimension_bar'
  | 'progress_mask'
  | 'angle_arc'
  | 'target_reticle'
  | 'xray_loupe'
  | 'error_bars'
  | 'status_check'
  | 'status_error';

export interface DiagramOverlay {
  id: string;
  kind: DiagramOverlayKind;
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  radius?: number;
  start_angle_deg?: number;
  end_angle_deg?: number;
  label?: string;
  color?: string;
  dash?: number[];
  stroke_width?: number;
  enter_at: number;
  duration?: number;
  exit_at?: number;
  sfx?: SfxOneShotType;
}

export type CaptionStyleMode = 'boxed' | 'kinetic_minimal';

export type CharacterExpression =
  | 'neutral'
  | 'happy'
  | 'excited'
  | 'focused'
  | 'surprised'
  | 'talking'
  | 'worried';

export interface AssetActionCue {
  start_pct: number; // 0..1 fraction of scene duration
  end_pct?: number; // 0..1 optional end fraction
  action: AnimationType;
  expression?: CharacterExpression;
  target_asset_id?: string;
  label?: string;
}

export interface BackgroundCue {
  at_pct: number; // 0..1 fraction of scene duration
  theme: BackgroundTheme;
  image_url?: string;
  transition?: 'crossfade' | 'wipe' | 'zoom';
}

export type AnimationType =
  // People
  | 'walk'
  | 'point_inspect'
  | 'stand_idle'
  | 'cheer'
  | 'wave'
  | 'explain'
  | 'nod'
  | 'work_type'
  // Machines & tools
  | 'drill_bore'
  | 'operate_steady'
  | 'spin_gear'
  // Optical / signal devices
  | 'laser_sweep'
  | 'pulse_ping'
  | 'orbit_float'
  // Static structures
  | 'static'
  | 'fade_in'
  | 'zoom_in'
  | 'build_rise'
  // Legacy / general
  | 'slide_left'
  | 'slide_right'
  | 'float'
  | 'pulse';

export type AIProvider = 'ollama' | 'gemini' | 'openai' | 'manual';

export type TargetLanguage = 'en' | 'si';

export interface StylePalette {
  background: string;
  surface: string;
  primary: string;
  secondary: string;
  accent: string;
  danger: string;
  text_primary: string;
  text_muted: string;
}

export interface StyleFonts {
  heading: string;
  body: string;
  mono: string;
}

export interface CaptionPillStyle {
  background: string;
  border_color: string;
  border_radius: number;
  font_size: number;
  padding_x: number;
  padding_y: number;
}

export interface StyleConfig {
  name: string;
  aspect_ratio: string;
  width: number;
  height: number;
  fps: number;
  palette: StylePalette;
  fonts: StyleFonts;
  stroke_width: number;
  border_radius: number;
  caption_pill: CaptionPillStyle;
}

export interface Placement {
  asset_id: string;
  x: number;
  y: number;
  from_x?: number;
  from_y?: number;
  to_x?: number;
  to_y?: number;
  scale: number;
  animation: AnimationType;
  label: string;
  target_asset_id?: string;
  pose?: string;
  mouth_state?: MouthState;
  enter_at?: number;
  exit_at?: number;
  anchor_offset?: [number, number];
  pill_offset?: [number, number];
  callout_color?: string;
  sfx?: SfxOneShotType;
  callout_sfx?: SfxOneShotType;
  layer?: PlacementLayer;
  ambient?: PlacementAmbient;
  expression?: CharacterExpression;
  look_at?: string;
  action_cues?: AssetActionCue[];
  depth_3d?: number; // 0..1 volumetric shadow/rim lighting intensity
  realism_mode?: 'auto' | 'stylized_3d' | 'flat';
  sfx_auto?: boolean;
  sfx_prompt?: string;
  sfx_custom_params?: SFXCustomParams;
}

export interface TimelineStep {
  title: string;
  detail: string;
}

export type PaletteMood =
  | 'auto'
  | 'morning'
  | 'noon'
  | 'peach'
  | 'gold'
  | 'violet_storm'
  | 'rose_dawn'
  | 'night';

export type WeatherType = 'none' | 'rain' | 'wind' | 'storm';

export type HudCardType = 'none' | 'name_card' | 'big_number' | 'stamp' | 'date_card';

export interface HudCard {
  type: HudCardType;
  title: string;
  subtitle?: string;
  from_value?: number;
  to_value?: number;
  suffix?: string;
  at_pct?: number;
}

export type SfxBedType = 'none' | 'rain' | 'wind' | 'sea' | 'surf' | 'water' | 'room';

export type SfxOneShotType =
  | 'none'
  | 'whoosh'
  | 'thunder'
  | 'hit'
  | 'wood'
  | 'creak'
  | 'splash'
  | 'stamp'
  | 'pop'
  | 'tick'
  | 'chime'
  | 'bell'
  | 'hammer'
  | 'gull'
  | 'rise'
  | 'step'
  | 'cheer'
  | 'drill'
  | 'laser'
  | 'type'
  | 'transition';

export interface WordTiming {
  word: string;
  start: number; // seconds relative to scene start
  end: number; // seconds relative to scene start
}

export interface SceneSfxCue {
  id: string;
  time: number; // seconds relative to scene start
  sfx: SfxOneShotType;
  volume: number; // 0..1
  reason?: string;
  asset_id?: string;
}

export type SFXCategory = 'vehicle' | 'diagram' | 'ui' | 'character' | 'tech' | 'default';

export type SFXWaveform = 'noise' | 'sine' | 'triangle' | 'sawtooth';

export interface SFXCustomParams {
  waveform: SFXWaveform;
  baseFreq: number;
  filterFreq: number;
  qFactor: number;
  attack: number;
  decay: number;
  modulateByVelocity: boolean;
}

export interface AssetSFXOverride {
  autoGenerate?: boolean;
  prompt?: string;
  category?: SFXCategory;
  params?: SFXCustomParams;
}

export interface SceneDirectorNotes {
  asset?: string;
  motion?: string;
  sound?: string;
  caption?: string;
  voice_sync?: string;
}

export type DirectorId = 'assets' | 'motion_bg' | 'sound' | 'caption_sync' | 'voice_sync';

export interface DirectorIssue {
  severity: 'ok' | 'warn' | 'fix';
  sceneIndex?: number;
  message: string;
}

export interface DirectorReport {
  id: DirectorId;
  title: string;
  role: string;
  status: 'idle' | 'pass' | 'fixed' | 'warn';
  score: number;
  summary: string;
  actionsTaken: string[];
  issues: DirectorIssue[];
  updatedAt: string;
}

export type VideoFormat = 'short' | 'long';

export interface SkillSegmentSummary {
  name: string;
  source: string;
  summary: string;
  rules: string[];
}

export interface SkillDefinition {
  id: string;
  name: string;
  badge: string;
  description: string;
  builtIn: boolean;
  defaultFormat: VideoFormat;
  defaultDurationSec: number;
  defaultWpm: number;
  defaultPaperGrain: boolean;
  highlightColor: string;
  segments: SkillSegmentSummary[];
  systemRules: string[];
  sfxBeds: string[];
  sfxShots: string[];
  sourceFiles: string[];
}

export interface SceneItem {
  id: string;
  template: TemplateType;
  beat_role?: string;
  transition?: TransitionType;
  camera?: CameraFraming;
  camera_keyframes?: CameraKeyframe[];
  show_heading_overlay?: boolean;
  background_theme?: BackgroundTheme;
  custom_background_svg?: string;
  background_image_url?: string;
  background_cues?: BackgroundCue[];
  track_asset_id?: string;
  camera_zoom?: number;
  auto_direct?: boolean;
  enable_3d_depth?: boolean;
  palette_mood?: PaletteMood;
  weather?: WeatherType;
  hud_card?: HudCard;
  overlays?: DiagramOverlay[];
  transition_target?: [number, number];
  caption_style?: CaptionStyleMode;
  caption_highlight_color?: string;
  word_timings?: WordTiming[];
  sfx_bed?: SfxBedType;
  sfx_hit?: SfxOneShotType;
  sfx_cues?: SceneSfxCue[];
  director_notes?: SceneDirectorNotes;
  heading: string;
  subtext: string;
  narration: string;
  duration_sec: number;
  placements: Placement[];
  left_title: string;
  left_text: string;
  right_title: string;
  right_text: string;
  steps: TimelineStep[];
  metric_value: number;
  metric_prefix: string;
  metric_suffix: string;
  metric_label: string;
}

export type ModularPartRole =
  | 'torso'
  | 'head'
  | 'hair'
  | 'eyes_open'
  | 'eyes_half'
  | 'eyes_closed'
  | 'mouth_neutral'
  | 'mouth_happy'
  | 'mouth_surprised'
  | 'left_arm'
  | 'right_arm'
  | 'prop'
  | 'badge';

export type EyeBlinkState = 'eyes_open' | 'eyes_half' | 'eyes_closed';

export type LayeredMouthState = 'mouth_neutral' | 'mouth_happy' | 'mouth_surprised';

export interface LayeredAssetPart {
  role: ModularPartRole;
  src: string; // SVG markup/inner SVG or data:image/png;base64,... / data:image/svg+xml...
  format?: 'svg' | 'png';
  x?: number; // normalized center offset relative to stage size (-1..1, default 0)
  y?: number; // normalized center offset relative to stage size (-1..1, default 0)
  scale?: number; // multiplier relative to stage size (default 1.0)
  pivotX?: number; // normalized joint pivot X inside part bounds (0..1, default 0.5)
  pivotY?: number; // normalized joint pivot Y inside part bounds (0..1, default 0.5)
  rotationDeg?: number; // base static offset rotation in degrees
  zIndex?: number; // render order override
}

export interface LayeredAssetDefinition {
  mode?: 'character' | 'prop';
  parts: LayeredAssetPart[];
  baseStrokeWidth?: number;
}

export type AssetSemanticRole =
  | 'character'
  | 'building'
  | 'landmark'
  | 'vehicle'
  | 'machine'
  | 'prop'
  | 'icon';

export interface AssetVisualMeta {
  role: AssetSemanticRole;
  realHeightMeters?: number;
  baseScale?: number;
  aspectRatio?: number;
  viewBox?: string;
  prompt?: string;
  generatedBy?: 'ai_svg' | 'ai_png' | 'custom' | 'builtin';
}

export interface ProjectData {
  title: string;
  target_duration_sec?: number;
  style_id?: StyleId;
  skill_id?: string;
  format?: VideoFormat;
  paper_grain?: boolean;
  wpm?: number;
  custom_prompt?: string;
  ai_palette_notes?: string;
  sfx_auto_generate?: boolean;
  sfx_master_volume?: number;
  sfx_muted?: boolean;
  sfx_asset_overrides?: Record<string, AssetSFXOverride>;
  assets: Record<string, string>;
  asset_meta?: Record<string, AssetVisualMeta>;
  asset_layers?: Record<string, LayeredAssetDefinition>;
  scenes: SceneItem[];
}

export interface AISettings {
  provider: AIProvider;
  targetLanguage: TargetLanguage;
  targetDurationSec: number;
  customPrompt?: string;
  ollamaUrl: string;
  ollamaModel: string;
  geminiKey: string;
  geminiModel: string;
  openaiUrl: string;
  openaiKey: string;
  openaiModel: string;
}

export interface SceneAtTimeResult {
  scene: SceneItem;
  index: number;
  localTime: number;
  startTime: number;
  duration: number;
}

export type VoiceoverProvider = 'browser' | 'gemini_tts' | 'openai_tts' | 'elevenlabs';

export interface VoiceoverSettings {
  provider: VoiceoverProvider;
  language: TargetLanguage;
  browserVoiceURI: string;
  rate: number;
  pitch: number;
  speakDuringPlay: boolean;
  geminiTtsModel: string;
  geminiTtsVoice: string;
  geminiTtsKey: string;
  openaiTtsUrl: string;
  openaiTtsModel: string;
  openaiTtsVoice: string;
  openaiTtsKey: string;
  elevenlabsKey: string;
  elevenlabsModel: string;
  elevenlabsVoiceId: string;
  elevenlabsVoiceName: string;
}

export interface ElevenLabsVoiceOption {
  id: string;
  name: string;
  label: string;
  category?: string;
}

export interface GeminiModelOption {
  id: string;
  label: string;
  description?: string;
}
