import type {
  ProjectData,
  ResolvedBackgroundTheme,
  SceneItem,
  StyleConfig,
  StyleId,
} from '../../types/studio';

export interface SvgCacheEntry {
  svgMarkup: string;
  img: HTMLImageElement;
  loaded: boolean;
}

export interface StyleOptionMeta {
  id: StyleId;
  label: string;
  shortLabel: string;
  description: string;
  swatchBg: string;
  swatchAccent: string;
  swatchInk: string;
}

export const STYLE_OPTIONS: ReadonlyArray<StyleOptionMeta> = [
  {
    id: 'clean_vector',
    label: 'Clean Vector',
    shortLabel: 'Vector',
    description: 'Crisp flat 2D vector baseline with clean geometry and smooth motion.',
    swatchBg: '#0b1120',
    swatchAccent: '#6366f1',
    swatchInk: '#f8fafc',
  },
  {
    id: 'diagram_explainer',
    label: 'Diagram Explainer',
    shortLabel: 'Diagram',
    description: 'Dark-outlined flat vector rigs, daylight/graph-paper/cutaway sets, leader-line callouts, overlays, and kinetic subtitles.',
    swatchBg: '#FFFFFF',
    swatchAccent: '#F5A623',
    swatchInk: '#111827',
  },
  {
    id: 'paper_puppet',
    label: 'Paper Puppet',
    shortLabel: 'Puppet',
    description: 'Layered painted storybook sets, paper grain, contact shadows, and jointed puppet rigs.',
    swatchBg: '#2b2233',
    swatchAccent: '#f59e0b',
    swatchInk: '#fef3c7',
  },
  {
    id: 'whiteboard_sketch',
    label: 'Whiteboard Sketch',
    shortLabel: 'Whiteboard',
    description: 'Wobbly hand-drawn ink on #FEFEFC paper with progressive draw-on and moving marker tip.',
    swatchBg: '#FEFEFC',
    swatchAccent: '#2563eb',
    swatchInk: '#1e293b',
  },
  {
    id: 'retro_crt',
    label: 'Retro CRT',
    shortLabel: 'Retro CRT',
    description: 'Phosphor neon wireframes, scanlines, RGB chromatic shift, screen curve vignette, and terminal captions.',
    swatchBg: '#030812',
    swatchAccent: '#22d3ee',
    swatchInk: '#67e8f9',
  },
  {
    id: 'pixel_art',
    label: 'Pixel Art',
    shortLabel: 'Pixel',
    description: 'Low-res 16-color offscreen buffer upscaled crisp with nearest-neighbor pixels and blocky captions.',
    swatchBg: '#1d2b53',
    swatchAccent: '#ffec27',
    swatchInk: '#fff1e8',
  },
];

export interface AspectSafeMetrics {
  W: number;
  H: number;
  isLandscape: boolean;
  unit: number;
  padX: number;
  headingTop: number;
  headingMaxWidth: number;
  stageTop: number;
  stageBottom: number;
  assetBaseSize: number;
  captionBottomMargin: number;
  captionMaxWidth: number;
  captionFontSize: number;
}

export interface SceneRenderContext {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  metrics: AspectSafeMetrics;
  style: StyleConfig;
  project: ProjectData;
  scene: SceneItem;
  sceneIndex: number;
  bgTheme: ResolvedBackgroundTheme;
  localTime: number;
  globalTime: number;
  duration: number;
  progress: number;
  svgCache: Map<string, SvgCacheEntry>;
  isTransitionPass?: boolean;
}

export interface RenderStylePlugin {
  id: StyleId;
  meta: StyleOptionMeta;
  /** Draws the full scene (background, world actors/props, heading overlay, weather). */
  renderScene: (rc: SceneRenderContext) => void;
  /** Optional post-processing pass applied after transitions (grain, scanlines, RGB split, vignette). */
  postProcess?: (rc: SceneRenderContext) => void;
  /** Renders HUD story card (date_card, name_card, big_number, stamp) matched to this style. */
  renderHudCard?: (rc: SceneRenderContext) => void;
  /** Renders narration captions matched to this style's typography and framing. */
  renderCaptions: (rc: SceneRenderContext) => void;
  /** Background fallback color used during scene transitions. */
  getTransitionBackdrop: (style: StyleConfig) => string;
}
