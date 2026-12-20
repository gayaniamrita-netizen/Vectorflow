import type { AssetSemanticRole, AssetVisualMeta, SceneItem, StyleId, VideoFormat } from '../types/studio';

export interface PlannedAssetVisual {
  id: string;
  role: AssetSemanticRole;
  realHeightMeters: number;
  baseScale: number;
  viewBox: string;
  visualPrompt: string;
}

export interface PlannedSceneBackground {
  id: string;
  backgroundPrompt: string;
  themeHint?: string;
}

export interface VisualPlanResponse {
  paletteNotes: string;
  assets: PlannedAssetVisual[];
  scenes: PlannedSceneBackground[];
}

export interface GeneratedAssetResponse {
  assetId: string;
  svg: string;
  viewBox: string;
  aspectRatio: number;
  role: AssetSemanticRole;
  realHeightMeters: number;
  baseScale: number;
}

export interface GeneratedBackgroundResponse {
  svg: string;
  viewBox: string;
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response body
  }
  if (!res.ok) {
    if (res.status === 405) {
      throw new Error(
        'HTTP 405: The /api/ai backend is not active on this host. Redeploy to Cloudflare with the included Worker (wrangler.jsonc) or Pages Functions (functions/api/ai/[[route]].ts) and set your GEMINI_API_KEY secret.',
      );
    }
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function planProjectVisualsWithAI(params: {
  title: string;
  styleId: StyleId;
  format: VideoFormat;
  existingAssets: string[];
  scenes: Array<Pick<SceneItem, 'id' | 'heading' | 'narration' | 'placements'>>;
}): Promise<VisualPlanResponse> {
  return postJson<VisualPlanResponse>('/api/ai/plan-visuals', params);
}

export async function generateIllustratedAssetWithAI(params: {
  assetId: string;
  prompt: string;
  role: AssetSemanticRole;
  styleId: StyleId;
  paletteNotes?: string;
  contextText?: string;
}): Promise<GeneratedAssetResponse> {
  return postJson<GeneratedAssetResponse>('/api/ai/generate-asset', params);
}

export async function generateIllustratedBackgroundWithAI(params: {
  heading?: string;
  narration?: string;
  prompt?: string;
  styleId: StyleId;
  format: VideoFormat;
  paletteNotes?: string;
  theme?: string;
}): Promise<GeneratedBackgroundResponse> {
  return postJson<GeneratedBackgroundResponse>('/api/ai/generate-background', params);
}

export function buildAssetMetaFromResponse(
  res: GeneratedAssetResponse,
  prompt: string,
): AssetVisualMeta {
  return {
    role: res.role,
    realHeightMeters: res.realHeightMeters,
    baseScale: res.baseScale,
    aspectRatio: res.aspectRatio,
    viewBox: res.viewBox,
    prompt,
    generatedBy: 'ai_svg',
  };
}
