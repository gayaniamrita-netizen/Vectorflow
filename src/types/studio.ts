export type TemplateType =
  | 'story_beat'
  | 'title_hook'
  | 'diagram_callout'
  | 'split_comparison'
  | 'step_timeline'
  | 'metric_counter';

export type TransitionType = 'cut' | 'fade' | 'pan_left' | 'zoom_through';

export type CameraFraming =
  | 'wide'
  | 'medium'
  | 'close_up'
  | 'pan_left'
  | 'pan_right'
  | 'slow_zoom_in';

export type BackgroundTheme =
  | 'auto'
  | 'clean_studio'
  | 'mountain_sky'
  | 'tunnel_rock'
  | 'surveying_grid'
  | 'comparison_backdrop';

export type ResolvedBackgroundTheme = Exclude<BackgroundTheme, 'auto'>;

export type AssetCategory = 'person' | 'machine' | 'optical' | 'structure' | 'general';

export type AnimationType =
  // People
  | 'walk'
  | 'point_inspect'
  | 'stand_idle'
  // Machines & tools
  | 'drill_bore'
  | 'operate_steady'
  // Optical / signal devices
  | 'laser_sweep'
  | 'pulse_ping'
  | 'orbit_float'
  // Static structures
  | 'static'
  | 'fade_in'
  | 'zoom_in'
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
}

export interface TimelineStep {
  title: string;
  detail: string;
}

export interface SceneItem {
  id: string;
  template: TemplateType;
  beat_role?: string;
  transition?: TransitionType;
  camera?: CameraFraming;
  background_theme?: BackgroundTheme;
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

export interface ProjectData {
  title: string;
  target_duration_sec?: number;
  assets: Record<string, string>;
  scenes: SceneItem[];
}

export interface AISettings {
  provider: AIProvider;
  targetLanguage: TargetLanguage;
  targetDurationSec: number;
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

export type VoiceoverProvider = 'browser' | 'gemini_tts' | 'openai_tts';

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
}

export interface GeminiModelOption {
  id: string;
  label: string;
  description?: string;
}
