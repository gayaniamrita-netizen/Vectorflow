export type TemplateType =
  | 'title_hook'
  | 'diagram_callout'
  | 'split_comparison'
  | 'step_timeline'
  | 'metric_counter';

export type AnimationType =
  | 'zoom_in'
  | 'slide_left'
  | 'slide_right'
  | 'float'
  | 'pulse'
  | 'fade_in';

export type AIProvider = 'ollama' | 'gemini' | 'openai' | 'manual';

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
  scale: number;
  animation: AnimationType;
  label: string;
}

export interface TimelineStep {
  title: string;
  detail: string;
}

export interface SceneItem {
  id: string;
  template: TemplateType;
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
  assets: Record<string, string>;
  scenes: SceneItem[];
}

export interface AISettings {
  provider: AIProvider;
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

export interface GeminiModelOption {
  id: string;
  label: string;
  description?: string;
}

