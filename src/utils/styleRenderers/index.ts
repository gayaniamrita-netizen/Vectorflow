import type { StyleId } from '../../types/studio';
import { paperPuppetRenderer } from './paperPuppet';
import { pixelArtRenderer } from './pixelArt';
import { retroCrtRenderer } from './retroCrt';
import { STYLE_OPTIONS, type RenderStylePlugin, type StyleOptionMeta } from './types';
import { whiteboardSketchRenderer } from './whiteboardSketch';

export type { AspectSafeMetrics, RenderStylePlugin, SceneRenderContext, StyleOptionMeta } from './types';
export { STYLE_OPTIONS };

const VALID_STYLE_IDS: ReadonlyArray<StyleId> = [
  'clean_vector',
  'diagram_explainer',
  'paper_puppet',
  'whiteboard_sketch',
  'retro_crt',
  'pixel_art',
];

export function normalizeStyleId(raw: unknown): StyleId {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return (VALID_STYLE_IDS as readonly string[]).includes(s) ? (s as StyleId) : 'clean_vector';
}

export function createStyleRenderersRegistry(
  cleanVectorPlugin: RenderStylePlugin,
  diagramExplainerPlugin: RenderStylePlugin,
): Record<StyleId, RenderStylePlugin> {
  return {
    clean_vector: cleanVectorPlugin,
    diagram_explainer: diagramExplainerPlugin,
    paper_puppet: paperPuppetRenderer,
    whiteboard_sketch: whiteboardSketchRenderer,
    retro_crt: retroCrtRenderer,
    pixel_art: pixelArtRenderer,
  };
}

export function getStyleMeta(styleId: StyleId): StyleOptionMeta {
  return STYLE_OPTIONS.find((s) => s.id === styleId) || STYLE_OPTIONS[0];
}
