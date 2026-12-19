import type {
  AISettings,
  AnimationType,
  BackgroundTheme,
  GeminiModelOption,
  ProjectData,
  StyleConfig,
  TargetLanguage,
  TemplateType,
} from '../types/studio';

export const STORAGE_KEYS = {
  STYLE: 'efv_style_json_v1',
  PROJECT: 'efv_project_json_v1',
  AI: 'efv_ai_settings_v1',
  GEMINI_MODELS: 'efv_gemini_models_v1',
} as const;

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
  title: 'Why 2D Vector Explainers Win',
  assets: {
    rocket:
      '<circle cx="100" cy="100" r="82" fill="#1e293b" stroke="#6366f1" stroke-width="4"/><path d="M100 32 C125 60 132 95 126 130 L74 130 C68 95 75 60 100 32 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="4"/><path d="M74 106 L52 134 L76 128 Z" fill="#f59e0b"/><path d="M126 106 L148 134 L124 128 Z" fill="#f59e0b"/><circle cx="100" cy="82" r="14" fill="#6366f1" stroke="#0f172a" stroke-width="4"/><path d="M84 132 L100 164 L116 132 Z" fill="#f43f5e"/>',
    brain_chip:
      '<rect x="44" y="44" width="112" height="112" rx="22" fill="#1e293b" stroke="#6366f1" stroke-width="6"/><rect x="66" y="66" width="68" height="68" rx="12" fill="#6366f1"/><circle cx="100" cy="100" r="16" fill="#f59e0b"/><path d="M70 44 V24 M100 44 V24 M130 44 V24 M70 156 V176 M100 156 V176 M130 156 V176 M44 70 H24 M44 100 H24 M44 130 H24 M156 70 H176 M156 100 H176 M156 130 H176" stroke="#10b981" stroke-width="6" stroke-linecap="round"/>',
    document_code:
      '<rect x="46" y="28" width="108" height="144" rx="16" fill="#f8fafc" stroke="#0f172a" stroke-width="5"/><rect x="64" y="54" width="72" height="12" rx="6" fill="#6366f1"/><rect x="64" y="80" width="54" height="10" rx="5" fill="#94a3b8"/><rect x="64" y="104" width="68" height="10" rx="5" fill="#94a3b8"/><rect x="64" y="128" width="46" height="14" rx="7" fill="#10b981"/>',
    clock_fast:
      '<circle cx="100" cy="108" r="64" fill="#1e293b" stroke="#f43f5e" stroke-width="6"/><rect x="86" y="26" width="28" height="14" rx="5" fill="#f59e0b"/><path d="M100 108 L100 68 M100 108 L130 122" stroke="#f8fafc" stroke-width="7" stroke-linecap="round"/><circle cx="100" cy="108" r="8" fill="#f59e0b"/>',
    person_creator:
      '<circle cx="100" cy="66" r="30" fill="#f59e0b" stroke="#0f172a" stroke-width="5"/><path d="M46 168 C46 124 72 106 100 106 C128 106 154 124 154 168 Z" fill="#6366f1" stroke="#0f172a" stroke-width="5"/><rect x="70" y="132" width="60" height="36" rx="8" fill="#10b981" stroke="#0f172a" stroke-width="4"/>',
    chart_growth:
      '<rect x="28" y="28" width="144" height="144" rx="22" fill="#1e293b" stroke="#10b981" stroke-width="5"/><rect x="48" y="114" width="24" height="38" rx="6" fill="#6366f1"/><rect x="88" y="88" width="24" height="64" rx="6" fill="#f59e0b"/><rect x="128" y="56" width="24" height="96" rx="6" fill="#10b981"/><polygon points="48,96 96,64 138,44 132,32 154,36 144,58 140,48" fill="#f8fafc"/>',
  },
  scenes: [
    {
      id: 'sc_1',
      template: 'title_hook',
      heading: 'Why Flat-Vector Videos Hook Viewers',
      subtext: 'Crisp shapes, clear stories, zero clutter',
      narration: 'Clean flat vector motion grabs attention in the very first second.',
      duration_sec: 4.5,
      placements: [
        { asset_id: 'rocket', x: 0.5, y: 0.58, scale: 1.5, animation: 'zoom_in', label: '' },
      ],
      left_title: 'Before',
      left_text: 'Traditional approach',
      right_title: 'After',
      right_text: 'Optimized workflow',
      steps: [],
      metric_value: 95,
      metric_prefix: '',
      metric_suffix: '%',
      metric_label: 'Performance Gain',
    },
    {
      id: 'sc_2',
      template: 'diagram_callout',
      heading: 'One JSON Script, Reusable Assets',
      subtext: '',
      narration: 'Define reusable vector characters once and animate them across every scene.',
      duration_sec: 5.5,
      placements: [
        { asset_id: 'brain_chip', x: 0.5, y: 0.44, scale: 1.1, animation: 'pulse', label: 'Scene Engine' },
        { asset_id: 'document_code', x: 0.25, y: 0.66, scale: 0.85, animation: 'slide_right', label: 'JSON Script' },
        { asset_id: 'person_creator', x: 0.75, y: 0.66, scale: 0.85, animation: 'slide_left', label: 'Your Brand' },
      ],
      left_title: 'Before',
      left_text: 'Traditional approach',
      right_title: 'After',
      right_text: 'Optimized workflow',
      steps: [],
      metric_value: 95,
      metric_prefix: '',
      metric_suffix: '%',
      metric_label: 'Performance Gain',
    },
    {
      id: 'sc_3',
      template: 'split_comparison',
      heading: 'Manual Keyframes vs. VectorFlow',
      subtext: '',
      left_title: 'Slow Timeline',
      left_text: 'Hours tweaking curves & re-exporting',
      right_title: 'Instant Studio',
      right_text: 'Locked style + instant 30 FPS export',
      narration: 'Skip hours of manual keyframing and ship consistent explainers in minutes.',
      duration_sec: 5.5,
      placements: [
        { asset_id: 'clock_fast', x: 0.28, y: 0.52, scale: 0.9, animation: 'slide_right', label: 'Hours' },
        { asset_id: 'rocket', x: 0.72, y: 0.52, scale: 0.9, animation: 'slide_left', label: 'Minutes' },
      ],
      steps: [],
      metric_value: 95,
      metric_prefix: '',
      metric_suffix: '%',
      metric_label: 'Performance Gain',
    },
    {
      id: 'sc_4',
      template: 'step_timeline',
      heading: 'Three Steps to Export',
      subtext: '',
      steps: [
        { title: '1. Lock Your Brand Style', detail: 'Palette, fonts, and caption pill saved offline' },
        { title: '2. Generate or Edit Scenes', detail: 'Build with AI or tweak placements live' },
        { title: '3. Export .webm Locally', detail: 'Zero server fees, instant HD download' },
      ],
      narration: 'Lock your style, generate scenes with AI, and export straight from your browser.',
      duration_sec: 5.5,
      placements: [
        { asset_id: 'document_code', x: 0.82, y: 0.34, scale: 0.55, animation: 'float', label: '' },
      ],
      left_title: 'Before',
      left_text: 'Traditional approach',
      right_title: 'After',
      right_text: 'Optimized workflow',
      metric_value: 95,
      metric_prefix: '',
      metric_suffix: '%',
      metric_label: 'Performance Gain',
    },
    {
      id: 'sc_5',
      template: 'metric_counter',
      heading: 'Production Speed Boost',
      subtext: '',
      metric_value: 10,
      metric_prefix: '',
      metric_suffix: 'x',
      metric_label: 'Faster Video Turnaround',
      narration: 'Create explainer shorts up to ten times faster with zero recurring costs.',
      duration_sec: 4.5,
      placements: [
        { asset_id: 'chart_growth', x: 0.5, y: 0.39, scale: 1.05, animation: 'zoom_in', label: '' },
      ],
      left_title: 'Before',
      left_text: 'Traditional approach',
      right_title: 'After',
      right_text: 'Optimized workflow',
      steps: [],
    },
  ],
};

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'manual',
  targetLanguage: 'en',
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

export const TEMPLATES: ReadonlyArray<{ value: TemplateType; label: string }> = [
  { value: 'title_hook', label: 'Title Hook' },
  { value: 'diagram_callout', label: 'Diagram Callout' },
  { value: 'split_comparison', label: 'Split Comparison' },
  { value: 'step_timeline', label: 'Step Timeline' },
  { value: 'metric_counter', label: 'Metric Counter' },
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
