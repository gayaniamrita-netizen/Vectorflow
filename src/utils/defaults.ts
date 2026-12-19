import type {
  AISettings,
  AnimationType,
  BackgroundTheme,
  CameraFraming,
  GeminiModelOption,
  ProjectData,
  StyleConfig,
  TargetLanguage,
  TemplateType,
  TransitionType,
} from '../types/studio';

export const STORAGE_KEYS = {
  STYLE: 'efv_style_json_v1',
  STYLE_ID: 'efv_style_id_v1',
  PROJECT: 'efv_project_json_v1',
  AI: 'efv_ai_settings_v1',
  GEMINI_MODELS: 'efv_gemini_models_v1',
  VOICEOVER: 'efv_voiceover_settings_v1',
  SKILLS: 'efv_custom_skills_v1',
} as const;

export const DURATION_PRESETS: ReadonlyArray<{ seconds: number; label: string }> = [
  { seconds: 30, label: '30s' },
  { seconds: 60, label: '60s' },
  { seconds: 90, label: '90s' },
  { seconds: 120, label: '2m' },
  { seconds: 180, label: '3m' },
  { seconds: 300, label: '5m' },
];

export const DEFAULT_GEMINI_MODELS: ReadonlyArray<GeminiModelOption> = [
  { id: 'gemini-helium', label: 'gemini-helium (Fast & Balanced — Default)' },
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen (Fast Reasoning)' },
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (Ultra-Fast & Light)' },
  { id: 'gemini-4-neon', label: 'gemini-4-neon (Pro — Complex Coding & SVGs)' },
  { id: 'gemini-4-argon', label: 'gemini-4-argon (Advanced Reasoning)' },
  { id: 'gemini-4-carbon', label: 'gemini-4-carbon (Deep Reasoning)' },
];

export const DEFAULT_STYLE: StyleConfig = {
  name: 'Slate Indigo Flat Vector',
  aspect_ratio: '9:16',
  width: 1080,
  height: 1920,
  fps: 30,
  palette: {
    background: '#0b1120',
    surface: '#162036',
    primary: '#6366f1',
    secondary: '#f59e0b',
    accent: '#10b981',
    danger: '#f43f5e',
    text_primary: '#f8fafc',
    text_muted: '#94a3b8',
  },
  fonts: {
    heading: '"Plus Jakarta Sans", "Noto Sans Sinhala", system-ui, -apple-system, sans-serif',
    body: '"Plus Jakarta Sans", "Noto Sans Sinhala", system-ui, -apple-system, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
  stroke_width: 4,
  border_radius: 28,
  caption_pill: {
    background: 'rgba(15, 23, 42, 0.92)',
    border_color: 'rgba(148, 163, 184, 0.25)',
    border_radius: 26,
    font_size: 44,
    padding_x: 34,
    padding_y: 20,
  },
};

export const DEFAULT_PROJECT: ProjectData = {
  title: 'How Two Tunnel Crews Meet Millimeters Apart',
  target_duration_sec: 30,
  assets: {
    gnss_satellite:
      '<g stroke="#0f172a" stroke-width="4" stroke-linejoin="round"><rect x="26" y="76" width="48" height="36" rx="5" fill="#6366f1"/><rect x="126" y="76" width="48" height="36" rx="5" fill="#6366f1"/><rect x="78" y="68" width="44" height="54" rx="10" fill="#f8fafc"/><circle cx="100" cy="95" r="10" fill="#10b981"/><path d="M100 122 L100 144" stroke="#f59e0b" stroke-width="5"/><circle cx="100" cy="148" r="8" fill="#f59e0b"/></g>',
    site_engineer:
      '<g stroke="#0f172a" stroke-width="4" stroke-linejoin="round"><path d="M68 176 L76 130 L124 130 L132 176 Z" fill="#162036"/><rect x="66" y="92" width="68" height="52" rx="16" fill="#f59e0b"/><path d="M84 92 L84 144 M116 92 L116 144" stroke="#f8fafc" stroke-width="4"/><circle cx="100" cy="64" r="24" fill="#fde68a"/><path d="M72 58 C74 36 126 36 128 58 Z" fill="#f59e0b"/><rect x="68" y="56" width="64" height="8" rx="4" fill="#f59e0b"/><rect x="126" y="108" width="28" height="18" rx="4" fill="#6366f1"/></g>',
    total_station:
      '<g stroke="#0f172a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><line x1="100" y1="118" x2="62" y2="180" stroke="#94a3b8" stroke-width="7"/><line x1="100" y1="118" x2="100" y2="182" stroke="#94a3b8" stroke-width="7"/><line x1="100" y1="118" x2="138" y2="180" stroke="#94a3b8" stroke-width="7"/><rect x="76" y="108" width="48" height="14" rx="5" fill="#f59e0b"/><path d="M74 108 L74 62 Q100 44 126 62 L126 108 Z" fill="#f59e0b"/><rect x="86" y="72" width="28" height="22" rx="4" fill="#162036"/><circle cx="128" cy="76" r="11" fill="#f43f5e"/></g>',
    prism_target:
      '<g stroke="#0f172a" stroke-width="4" stroke-linejoin="round"><rect x="93" y="102" width="14" height="78" rx="4" fill="#94a3b8"/><rect x="68" y="42" width="64" height="64" rx="14" fill="#f59e0b"/><polygon points="100,52 124,74 100,96 76,74" fill="#10b981"/><circle cx="100" cy="74" r="9" fill="#f8fafc"/></g>',
    tbm_machine:
      '<g stroke="#0f172a" stroke-width="4" stroke-linejoin="round"><rect x="24" y="64" width="118" height="82" rx="14" fill="#6366f1"/><rect x="38" y="80" width="44" height="24" rx="6" fill="#162036"/><rect x="92" y="80" width="34" height="50" rx="6" fill="#10b981"/><rect x="142" y="54" width="26" height="102" rx="8" fill="#f59e0b"/><circle cx="155" cy="74" r="6" fill="#f8fafc"/><circle cx="155" cy="105" r="7" fill="#f8fafc"/><circle cx="155" cy="136" r="6" fill="#f8fafc"/><rect x="28" y="146" width="110" height="16" rx="8" fill="#94a3b8"/></g>',
    tunnel_portal:
      '<g stroke="#0f172a" stroke-width="4" stroke-linejoin="round"><path d="M26 168 L26 88 A74 74 0 0 1 174 88 L174 168 Z" fill="#162036" stroke="#6366f1" stroke-width="6"/><path d="M54 168 L54 96 A46 46 0 0 1 146 96 L146 168 Z" fill="#0b1120"/><rect x="86" y="42" width="28" height="8" rx="4" fill="#f59e0b"/><line x1="20" y1="168" x2="180" y2="168" stroke="#10b981" stroke-width="6"/></g>',
  },
  scenes: [
    {
      id: 'sc_1',
      template: 'story_beat',
      beat_role: 'Opening Mystery',
      transition: 'fade',
      camera: 'wide',
      background_theme: 'mountain_sky',
      heading: 'Blind Beneath the Peak',
      subtext: '',
      narration: 'How do two crews dig from opposite sides of a mountain and meet within millimeters?',
      duration_sec: 5.5,
      placements: [
        {
          asset_id: 'gnss_satellite',
          x: 0.5,
          y: 0.34,
          scale: 0.9,
          animation: 'orbit_float',
          label: '',
        },
        {
          asset_id: 'site_engineer',
          x: 0.32,
          y: 0.64,
          from_x: 0.2,
          from_y: 0.64,
          to_x: 0.42,
          to_y: 0.64,
          scale: 0.95,
          animation: 'walk',
          label: '',
        },
      ],
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: 'sc_2',
      template: 'story_beat',
      beat_role: 'Developing Process',
      transition: 'pan_left',
      camera: 'pan_right',
      background_theme: 'surveying_grid',
      heading: 'Locking the True Line',
      subtext: '',
      narration: 'Outside the portal, satellites lock a control baseline that transfers exact coordinates indoors.',
      duration_sec: 6.5,
      placements: [
        {
          asset_id: 'total_station',
          x: 0.28,
          y: 0.58,
          scale: 1.05,
          animation: 'laser_sweep',
          target_asset_id: 'prism_target',
          label: 'Total Station',
        },
        {
          asset_id: 'prism_target',
          x: 0.74,
          y: 0.54,
          scale: 0.92,
          animation: 'pulse_ping',
          label: 'Control Prism',
        },
      ],
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: 'sc_3',
      template: 'story_beat',
      beat_role: 'Turning Point',
      transition: 'zoom_through',
      camera: 'slow_zoom_in',
      background_theme: 'tunnel_rock',
      heading: 'Deep Inside Solid Rock',
      subtext: '',
      narration: 'No GPS reaches underground, so the boring machine advances strictly along the guided laser line.',
      duration_sec: 6.5,
      placements: [
        {
          asset_id: 'tbm_machine',
          x: 0.42,
          y: 0.58,
          from_x: 0.26,
          from_y: 0.58,
          to_x: 0.58,
          to_y: 0.58,
          scale: 1.25,
          animation: 'drill_bore',
          label: '',
        },
        {
          asset_id: 'prism_target',
          x: 0.78,
          y: 0.48,
          scale: 0.72,
          animation: 'pulse_ping',
          label: '',
        },
      ],
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: 'sc_4',
      template: 'story_beat',
      beat_role: 'Climax',
      transition: 'cut',
      camera: 'close_up',
      background_theme: 'tunnel_rock',
      heading: 'Every Meter Verified',
      subtext: '',
      narration: 'After every ring, the engineer inspects drift angles before the cutter head moves forward again.',
      duration_sec: 6.0,
      placements: [
        {
          asset_id: 'site_engineer',
          x: 0.34,
          y: 0.6,
          scale: 1.0,
          animation: 'point_inspect',
          label: '',
        },
        {
          asset_id: 'total_station',
          x: 0.64,
          y: 0.58,
          scale: 0.95,
          animation: 'laser_sweep',
          target_asset_id: 'tunnel_portal',
          label: '',
        },
      ],
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: 'sc_5',
      template: 'story_beat',
      beat_role: 'Takeaway',
      transition: 'fade',
      camera: 'wide',
      background_theme: 'mountain_sky',
      heading: 'Breakthrough on Target',
      subtext: '',
      narration: 'Light pours through the rock face as both tunnel halves align almost seamlessly.',
      duration_sec: 5.5,
      placements: [
        {
          asset_id: 'tunnel_portal',
          x: 0.5,
          y: 0.56,
          scale: 1.35,
          animation: 'static',
          label: '',
        },
        {
          asset_id: 'site_engineer',
          x: 0.24,
          y: 0.65,
          from_x: 0.2,
          from_y: 0.65,
          to_x: 0.34,
          to_y: 0.65,
          scale: 0.85,
          animation: 'walk',
          label: '',
        },
      ],
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
  ],
};

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'manual',
  targetLanguage: 'en',
  targetDurationSec: 60,
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  geminiKey: '',
  geminiModel: 'gemini-helium',
  openaiUrl: 'https://api.openai.com/v1',
  openaiKey: '',
  openaiModel: 'gpt-4o-mini',
};

export const TARGET_LANGUAGES: ReadonlyArray<{ value: TargetLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'si', label: 'Sinhala (සිංහල)' },
];

export const BACKGROUND_THEMES: ReadonlyArray<{ value: BackgroundTheme; label: string }> = [
  { value: 'auto', label: 'Auto (Match Scene)' },
  { value: 'clean_studio', label: 'Clean Studio' },
  { value: 'mountain_sky', label: 'Mountain & Sky' },
  { value: 'tunnel_rock', label: 'Tunnel Rock Cross-Section' },
  { value: 'surveying_grid', label: 'Surveying Grid' },
  { value: 'comparison_backdrop', label: 'Comparison Backdrop' },
];

export const TRANSITIONS: ReadonlyArray<{ value: TransitionType; label: string }> = [
  { value: 'fade', label: 'Fade' },
  { value: 'cut', label: 'Hard Cut' },
  { value: 'pan_left', label: 'Pan Left' },
  { value: 'zoom_through', label: 'Zoom Through' },
];

export const CAMERA_FRAMINGS: ReadonlyArray<{ value: CameraFraming; label: string }> = [
  { value: 'wide', label: 'Wide Shot' },
  { value: 'medium', label: 'Medium Shot' },
  { value: 'close_up', label: 'Close-Up' },
  { value: 'slow_zoom_in', label: 'Slow Zoom In' },
  { value: 'pan_left', label: 'Pan Left' },
  { value: 'pan_right', label: 'Pan Right' },
];

export const TEMPLATES: ReadonlyArray<{ value: TemplateType; label: string }> = [
  { value: 'story_beat', label: 'Story Beat (Freeform)' },
  { value: 'title_hook', label: 'Legacy: Title Hook' },
  { value: 'diagram_callout', label: 'Legacy: Diagram Callout' },
  { value: 'split_comparison', label: 'Legacy: Split Comparison' },
  { value: 'step_timeline', label: 'Legacy: Step Timeline' },
  { value: 'metric_counter', label: 'Legacy: Metric Counter' },
];

export const ANIMATIONS: ReadonlyArray<{
  value: AnimationType;
  label: string;
  group: 'People' | 'Machines & Tools' | 'Optical & Signal' | 'Static Structures' | 'General';
}> = [
  { value: 'walk', label: 'Walk (stride bob)', group: 'People' },
  { value: 'point_inspect', label: 'Point / Inspect', group: 'People' },
  { value: 'stand_idle', label: 'Stand Idle (breathing)', group: 'People' },
  { value: 'drill_bore', label: 'Drill / Bore (particles)', group: 'Machines & Tools' },
  { value: 'operate_steady', label: 'Operate Steady', group: 'Machines & Tools' },
  { value: 'laser_sweep', label: 'Laser Sweep (beam)', group: 'Optical & Signal' },
  { value: 'pulse_ping', label: 'Pulse Ping (rings)', group: 'Optical & Signal' },
  { value: 'orbit_float', label: 'Orbit Float (satellite)', group: 'Optical & Signal' },
  { value: 'static', label: 'Static (anchored)', group: 'Static Structures' },
  { value: 'fade_in', label: 'Fade In', group: 'Static Structures' },
  { value: 'zoom_in', label: 'Zoom In', group: 'Static Structures' },
  { value: 'slide_left', label: 'Slide Left', group: 'General' },
  { value: 'slide_right', label: 'Slide Right', group: 'General' },
  { value: 'float', label: 'Float', group: 'General' },
  { value: 'pulse', label: 'Pulse', group: 'General' },
];

export const DEFAULT_VOICEOVER_SETTINGS: import('../types/studio').VoiceoverSettings = {
  provider: 'browser',
  language: 'en',
  browserVoiceURI: '',
  rate: 1.0,
  pitch: 1.0,
  speakDuringPlay: true,
  geminiTtsModel: 'gemini-3.8-flash-lite-tts',
  geminiTtsVoice: 'Kore',
  geminiTtsKey: '',
  openaiTtsUrl: 'https://api.openai.com/v1',
  openaiTtsModel: 'tts-1',
  openaiTtsVoice: 'alloy',
  openaiTtsKey: '',
};

export const GEMINI_TTS_MODELS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'gemini-3.8-flash-lite-tts', label: 'gemini-3.8-flash-lite-tts (Fast — Default)' },
  { id: 'gemini-3.8-flash-tts', label: 'gemini-3.8-flash-tts (Expressive / Studio)' },
];

export const GEMINI_TTS_VOICES: ReadonlyArray<string> = [
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Zephyr',
];

export const OPENAI_TTS_VOICES: ReadonlyArray<string> = [
  'alloy',
  'echo',
  'fable',
  'onyx',
  'nova',
  'shimmer',
];
