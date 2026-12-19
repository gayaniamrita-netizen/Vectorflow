import type {
  AnimationType,
  GeminiModelOption,
  Placement,
  ProjectData,
  SceneAtTimeResult,
  SceneItem,
  StyleConfig,
  TemplateType,
} from '../types/studio';
import { ANIMATIONS, DEFAULT_STYLE, TEMPLATES } from './defaults';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

export function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function sanitizeSvgContent(rawSvg: string): string {
  let content = String(rawSvg || '').trim();
  content = content.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  content = content.replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '');
  content = content.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  content = content.replace(/\s(xlink:href|href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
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

function isValidAnimation(val: unknown): val is AnimationType {
  return ANIMATIONS.some((a) => a.value === val);
}

export function normalizeProject(raw: unknown): ProjectData {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const proj: ProjectData = {
    title: typeof input.title === 'string' && input.title.trim() ? input.title : 'Untitled Explainer',
    assets: {},
    scenes: [],
  };

  if (input.assets && typeof input.assets === 'object') {
    for (const [k, val] of Object.entries(input.assets as Record<string, unknown>)) {
      if (typeof val === 'string') {
        proj.assets[k] = sanitizeSvgContent(val);
      } else if (val && typeof val === 'object' && 'svg' in val && typeof (val as { svg: unknown }).svg === 'string') {
        proj.assets[k] = sanitizeSvgContent(String((val as { svg: string }).svg));
      }
    }
  }

  const rawScenes = Array.isArray(input.scenes) ? input.scenes : [];
  proj.scenes = rawScenes.map((item, idx): SceneItem => {
    const s = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const placements: Placement[] = [];

    if (Array.isArray(s.placements) && s.placements.length > 0) {
      for (const rawP of s.placements) {
        if (!rawP || typeof rawP !== 'object') continue;
        const p = rawP as Record<string, unknown>;
        placements.push({
          asset_id: String(p.asset_id ?? ''),
          x: clamp(Number(p.x ?? 0.5), 0, 1),
          y: clamp(Number(p.y ?? 0.52), 0, 1),
          scale: clamp(Number(p.scale ?? 1.0), 0.1, 4),
          animation: isValidAnimation(p.animation) ? p.animation : 'zoom_in',
          label: String(p.label ?? ''),
        });
      }
    } else if (typeof s.asset_id === 'string' && s.asset_id) {
      placements.push({
        asset_id: s.asset_id,
        x: clamp(Number(s.x ?? 0.5), 0, 1),
        y: clamp(Number(s.y ?? 0.55), 0, 1),
        scale: clamp(Number(s.scale ?? 1.2), 0.1, 4),
        animation: isValidAnimation(s.animation) ? s.animation : 'zoom_in',
        label: String(s.label ?? ''),
      });
    }

    if (Array.isArray(s.callouts)) {
      for (const rawC of s.callouts) {
        if (!rawC || typeof rawC !== 'object') continue;
        const c = rawC as Record<string, unknown>;
        placements.push({
          asset_id: String(c.asset_id ?? ''),
          x: clamp(Number(c.x ?? 0.5), 0, 1),
          y: clamp(Number(c.y ?? 0.5), 0, 1),
          scale: clamp(Number(c.scale ?? 0.8), 0.1, 4),
          animation: isValidAnimation(c.animation) ? c.animation : 'fade_in',
          label: String(c.label ?? c.text ?? ''),
        });
      }
    }

    const steps = Array.isArray(s.steps)
      ? s.steps.map((rawStep) => {
          const st = rawStep && typeof rawStep === 'object' ? (rawStep as Record<string, unknown>) : {};
          return {
            title: String(st.title ?? 'Step'),
            detail: String(st.detail ?? ''),
          };
        })
      : [
          { title: 'Step 1', detail: 'Start with a clear hook' },
          { title: 'Step 2', detail: 'Explain the core insight' },
          { title: 'Step 3', detail: 'Deliver the payoff' },
        ];

    const numericMetric = Number(s.metric_value);

    return {
      id: typeof s.id === 'string' && s.id ? s.id : `sc_${Date.now()}_${idx}`,
      template: isValidTemplate(s.template) ? s.template : 'title_hook',
      heading: String(s.heading ?? 'Scene Heading'),
      subtext: String(s.subtext ?? ''),
      narration: String(s.narration ?? ''),
      duration_sec: Math.max(0.5, Number(s.duration_sec) || 4.5),
      placements,
      left_title: String(s.left_title ?? 'Before'),
      left_text: String(s.left_text ?? 'Traditional approach'),
      right_title: String(s.right_title ?? 'After'),
      right_text: String(s.right_text ?? 'Optimized workflow'),
      steps,
      metric_value: Number.isFinite(numericMetric) && s.metric_value !== '' && s.metric_value !== undefined ? numericMetric : 95,
      metric_prefix: String(s.metric_prefix ?? ''),
      metric_suffix: String(s.metric_suffix ?? '%'),
      metric_label: String(s.metric_label ?? 'Performance Gain'),
    };
  });

  return proj;
}

export function getTotalDuration(scenes: SceneItem[]): number {
  return scenes.reduce((acc, s) => acc + Math.max(0.5, s.duration_sec || 0), 0);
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

export function computePlacementTransform(p: Placement, localTime: number) {
  const enter = easeOutCubic(localTime / 0.55);
  let offsetX = 0;
  let offsetY = 0;
  let animScale = 1;
  const alpha = enter;

  switch (p.animation) {
    case 'zoom_in':
      animScale = 0.6 + 0.4 * enter;
      break;
    case 'slide_left':
      offsetX = (1 - enter) * 180;
      break;
    case 'slide_right':
      offsetX = (enter - 1) * 180;
      break;
    case 'float':
      offsetY = Math.sin(localTime * 2.8) * 16;
      break;
    case 'pulse':
      animScale = (0.85 + 0.15 * enter) * (1 + Math.sin(localTime * 4) * 0.045);
      break;
    case 'fade_in':
    default:
      break;
  }

  return { offsetX, offsetY, animScale, alpha };
}

export function buildStrictAIPrompt(styleConfig: StyleConfig, topic: string, durationSec: number) {
  const pal = styleConfig.palette;
  const systemPrompt = `You are a 2D flat-vector explainer video director and SVG illustrator.
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "title": "Short video title",
  "assets": {
    "asset_key_snake_case": "<circle .../><rect .../><path .../>"
  },
  "scenes": [
    {
      "id": "sc_1",
      "template": "title_hook | diagram_callout | split_comparison | step_timeline | metric_counter",
      "heading": "Punchy 3-7 word heading",
      "subtext": "Optional short subtitle",
      "narration": "Natural spoken voiceover sentence(s) timed cleanly for this scene.",
      "duration_sec": 5.0,
      "placements": [
        { "asset_id": "asset_key_snake_case", "x": 0.5, "y": 0.55, "scale": 1.2, "animation": "zoom_in | slide_left | slide_right | float | pulse | fade_in", "label": "Optional short callout" }
      ],
      "left_title": "Used only if split_comparison",
      "left_text": "Used only if split_comparison",
      "right_title": "Used only if split_comparison",
      "right_text": "Used only if split_comparison",
      "steps": [{ "title": "Step 1", "detail": "Short detail" }],
      "metric_value": 85,
      "metric_prefix": "",
      "metric_suffix": "%",
      "metric_label": "Used only if metric_counter"
    }
  ]
}

CRITICAL RULES:
1. Every SVG in "assets" MUST contain clean flat-vector primitives (<circle>, <rect>, <path>, <polygon>, <ellipse>, <line>) designed inside a 0 0 200 200 coordinate space. Use these palette colors: primary=${pal.primary}, secondary=${pal.secondary}, accent=${pal.accent}, danger=${pal.danger}, surface=${pal.surface}, text=${pal.text_primary}.
2. Keep placements centered nicely in 9:16 vertical space (x between 0.2 and 0.8, y between 0.36 and 0.68 so headings at top and captions at bottom stay clear).
3. Use a variety of templates across scenes (start with title_hook, include diagram_callout, split_comparison, step_timeline, or metric_counter where appropriate).
4. Sum of all scene "duration_sec" values MUST approximately equal ${durationSec} seconds.`;

  const userPrompt = `Create a ${durationSec}-second vertical 9:16 flat-vector explainer video about: "${topic}".`;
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
    const label = displayName && displayName.toLowerCase() !== id.toLowerCase()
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
