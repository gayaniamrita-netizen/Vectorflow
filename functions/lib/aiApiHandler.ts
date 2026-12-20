export interface AiInteractionPayload {
  model: string;
  store?: boolean;
  system_instruction?: string;
  input: string;
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
}

export type AiInteractionRunner = (payload: AiInteractionPayload) => Promise<unknown>;

const MODEL_TEXT = 'gemini-helium';
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const ALLOWED_ROLES = new Set([
  'character',
  'building',
  'landmark',
  'vehicle',
  'machine',
  'prop',
  'icon',
]);

const ROLE_DEFAULTS: Record<string, { viewBox: string; realHeightMeters: number; baseScale: number }> = {
  character: { viewBox: '0 0 220 340', realHeightMeters: 1.7, baseScale: 0.92 },
  building: { viewBox: '0 0 320 420', realHeightMeters: 8.5, baseScale: 1.78 },
  landmark: { viewBox: '0 0 380 420', realHeightMeters: 12.0, baseScale: 1.95 },
  vehicle: { viewBox: '0 0 380 200', realHeightMeters: 2.3, baseScale: 1.28 },
  machine: { viewBox: '0 0 320 260', realHeightMeters: 3.1, baseScale: 1.22 },
  prop: { viewBox: '0 0 200 200', realHeightMeters: 0.85, baseScale: 0.56 },
  icon: { viewBox: '0 0 200 200', realHeightMeters: 0.65, baseScale: 0.48 },
};

const STYLE_ART_DIRECTION: Record<string, string> = {
  clean_vector:
    'Modern editorial flat-vector illustration (Vox / Kurzgesagt studio polish): crisp rounded dark ink outlines (#1E293B, 2-3.5px), smooth multi-stop linear/radial gradients for 2.5D volume, subtle rim highlights, soft grounded shadows, harmonious contemporary palette.',
  diagram_explainer:
    'Technical editorial explainer diagram illustration: clean bright studio daylight colors, sharp dark ink outlines (#1E293B, 2.5-4px), subtle cel-shading gradients, cutaway precision, architectural clarity, crisp geometric symmetry with realistic proportions.',
  paper_puppet:
    'Layered cut-paper storybook editorial illustration: tactile muted warm tones, soft layered paper shadows, rounded organic shapes with fine crafted details and crisp cut-edge contrast.',
  whiteboard_sketch:
    'Polished studio marker illustration on bright paper: confident hand-inked dark contours, selective vibrant marker accent fills, clean cross-hatching shading, readable proportions.',
  retro_crt:
    'Crisp retro-futuristic vector illustration: deep slate tones with warm amber, cyan, and coral accents, sharp geometric bevels and glowing subtle highlights.',
  pixel_art:
    'Refined crisp vector-block illustration: clean stepped geometric shading, bold contrast contours, balanced architectural and human proportions.',
};

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function sanitizeServerSvg(raw: string): string {
  let content = String(raw || '').trim();
  const fenceMatch = content.match(/```(?:svg|xml|html)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    content = fenceMatch[1].trim();
  }
  const svgBlock = content.match(/<svg[\s\S]*?<\/svg>/i);
  if (svgBlock) {
    content = svgBlock[0].trim();
  }
  content = content.replace(/<script[\s\S]*?<\/script>/gi, '');
  content = content.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '');
  content = content.replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
  content = content.replace(/<object[\s\S]*?<\/object>/gi, '');
  content = content.replace(/<embed[^>]*\/?>/gi, '');
  content = content.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  content = content.replace(
    /\s(xlink:href|href)\s*=\s*(?:"\s*(?:javascript:|data:text\/html)[^"]*"|'\s*(?:javascript:|data:text\/html)[^']*')/gi,
    '',
  );
  return content.trim();
}

function parseViewBoxAspect(viewBox: string): number {
  const parts = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
    return parts[2] / parts[3];
  }
  return 1;
}

function ensureSvgViewBox(
  svg: string,
  fallbackViewBox: string,
): { svg: string; viewBox: string; aspectRatio: number } {
  let out = sanitizeServerSvg(svg);
  if (!/^<svg[\s>]/i.test(out)) {
    throw new Error('AI returned invalid SVG markup (missing <svg> root element).');
  }
  const openTagMatch = out.match(/^<svg([^>]*)>/i);
  const openAttrs = openTagMatch ? openTagMatch[1] : '';
  const vbMatch = openAttrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  const viewBox = vbMatch ? vbMatch[1].trim() : fallbackViewBox;
  if (!vbMatch && openTagMatch) {
    out = out.replace(/^<svg([^>]*)>/i, `<svg viewBox="${viewBox}"$1>`);
  }
  if (!/\bxmlns\s*=/i.test(openTagMatch ? openTagMatch[1] : '')) {
    out = out.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return { svg: out, viewBox, aspectRatio: parseViewBoxAspect(viewBox) };
}

function extractInteractionText(interaction: unknown): string {
  const obj = interaction as {
    outputs?: Array<{ type?: string; text?: string }>;
    output?: Array<{ type?: string; text?: string }>;
    text?: string;
  };
  if (typeof obj?.text === 'string' && obj.text.trim()) {
    return obj.text;
  }
  const list = Array.isArray(obj?.outputs)
    ? obj.outputs
    : Array.isArray(obj?.output)
      ? obj.output
      : [];
  const parts: string[] = [];
  for (const item of list) {
    if (item && typeof item.text === 'string') {
      parts.push(item.text);
    }
  }
  return parts.join('\n').trim();
}

export function formatAiApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/GEMINI_API_KEY is not configured/i.test(raw)) {
    return { status: 400, message: raw };
  }
  if (/429|quota|rate limit/i.test(raw)) {
    return { status: 429, message: 'Gemini rate limit reached. Please wait a moment and try again.' };
  }
  if (/401|403|api key/i.test(raw)) {
    return {
      status: 401,
      message: 'Gemini API authentication failed. Check GEMINI_API_KEY in your host secrets.',
    };
  }
  return { status: 502, message: raw.slice(0, 400) || 'AI illustration request failed.' };
}

function sanitizeRole(raw: unknown): string {
  const r = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return ALLOWED_ROLES.has(r) ? r : 'prop';
}

function sanitizeStyleId(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return s in STYLE_ART_DIRECTION ? s : 'clean_vector';
}

function createRestInteractionRunner(apiKey: string): AiInteractionRunner {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey || trimmedKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your Cloudflare Worker/Pages secrets (or Settings > Secrets in AI Studio).',
    );
  }
  return async (payload: AiInteractionPayload): Promise<unknown> => {
    const res = await fetch(GEMINI_INTERACTIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // Leave data null for raw text error reporting.
    }
    if (!res.ok) {
      const msg =
        data &&
        typeof data === 'object' &&
        'error' in data &&
        data.error &&
        typeof data.error === 'object' &&
        'message' in data.error &&
        typeof (data.error as { message?: unknown }).message === 'string'
          ? (data.error as { message: string }).message
          : text.slice(0, 300) || `Upstream Gemini HTTP ${res.status}`;
      throw new Error(`Gemini API HTTP ${res.status}: ${msg}`);
    }
    return data;
  };
}

export async function runPlanVisuals(
  body: Record<string, unknown>,
  runInteraction: AiInteractionRunner,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const title = String(body.title || '').trim().slice(0, 180);
  const styleId = sanitizeStyleId(body.styleId);
  const format = body.format === 'long' ? 'long' : 'short';
  const rawAssets = Array.isArray(body.existingAssets) ? body.existingAssets.slice(0, 24) : [];
  const rawScenes = Array.isArray(body.scenes) ? body.scenes.slice(0, 24) : [];

  if (rawScenes.length === 0 && rawAssets.length === 0) {
    return { status: 400, data: { error: 'Provide at least one scene or asset to plan visuals.' } };
  }

  const promptText = [
    'You are the Senior Art Director for a high-retention 2D vector explainer video studio.',
    `Video Title: "${title || 'Explainer Video'}"`,
    `Format: ${format === 'long' ? '16:9 widescreen (1920x1080)' : '9:16 vertical short (1080x1920)'}`,
    `Style Direction: ${STYLE_ART_DIRECTION[styleId]}`,
    `Existing Asset IDs: ${JSON.stringify(rawAssets.map((a) => String(a).slice(0, 64)))}`,
    'Scenes:',
    ...rawScenes.map((sc, idx) => {
      const s = sc && typeof sc === 'object' ? (sc as Record<string, unknown>) : {};
      return `  ${idx + 1}. id="${String(s.id || `sc_${idx + 1}`).slice(0, 48)}" | heading="${String(s.heading || '').slice(0, 120)}" | narration="${String(s.narration || '').slice(0, 320)}" | placements=${JSON.stringify(Array.isArray(s.placements) ? s.placements.slice(0, 8) : [])}`;
    }),
    '',
    'Return cohesive art direction JSON:',
    '- paletteNotes: concise color harmony description shared across ALL assets and backgrounds so every piece looks drawn by the same studio illustrator.',
    "- assets: for each existing asset ID (plus keep names exact), specify role ('character' | 'building' | 'landmark' | 'vehicle' | 'machine' | 'prop' | 'icon'), realHeightMeters (realistic height: people ~1.7m, cars ~1.6-2.4m, machines ~2.8-4m, buildings ~7-12m, landmarks ~12-18m, props ~0.5-1.0m), visualPrompt (rich detailed illustration description—clothing, expression, architecture, material details, NO toy look, matching style).",
    `- scenes: for each scene id, provide a rich script-matched backgroundPrompt describing the exact environment (time of day, weather, midground architecture/landscape, foreground ground plane around y=${format === 'long' ? '72%' : '68%'} where characters/buildings stand, open bottom area for captions).`,
  ].join('\n');

  const schema: Record<string, unknown> = {
    type: 'object',
    properties: {
      paletteNotes: { type: 'string' },
      assets: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            role: {
              type: 'string',
              enum: ['character', 'building', 'landmark', 'vehicle', 'machine', 'prop', 'icon'],
            },
            realHeightMeters: { type: 'number' },
            visualPrompt: { type: 'string' },
          },
          required: ['id', 'role', 'realHeightMeters', 'visualPrompt'],
        },
      },
      scenes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            backgroundPrompt: { type: 'string' },
            themeHint: { type: 'string' },
          },
          required: ['id', 'backgroundPrompt'],
        },
      },
    },
    required: ['paletteNotes', 'assets', 'scenes'],
  };

  const interaction = await runInteraction({
    model: MODEL_TEXT,
    store: false,
    input: promptText,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const rawText = extractInteractionText(interaction);
  const parsed = JSON.parse(rawText) as {
    paletteNotes?: string;
    assets?: Array<{ id: string; role: string; realHeightMeters: number; visualPrompt: string }>;
    scenes?: Array<{ id: string; backgroundPrompt: string; themeHint?: string }>;
  };

  return {
    status: 200,
    data: {
      paletteNotes: String(parsed.paletteNotes || '').slice(0, 500),
      assets: Array.isArray(parsed.assets)
        ? parsed.assets.map((a) => {
            const role = sanitizeRole(a.role);
            const defaults = ROLE_DEFAULTS[role];
            const h = Number(a.realHeightMeters);
            return {
              id: String(a.id || '').slice(0, 80),
              role,
              realHeightMeters:
                Number.isFinite(h) && h > 0.1 && h < 500 ? h : defaults.realHeightMeters,
              baseScale: defaults.baseScale,
              viewBox: defaults.viewBox,
              visualPrompt: String(a.visualPrompt || '').slice(0, 600),
            };
          })
        : [],
      scenes: Array.isArray(parsed.scenes)
        ? parsed.scenes.map((s) => ({
            id: String(s.id || '').slice(0, 80),
            backgroundPrompt: String(s.backgroundPrompt || '').slice(0, 700),
            themeHint: typeof s.themeHint === 'string' ? s.themeHint.slice(0, 60) : undefined,
          }))
        : [],
    },
  };
}

export async function runGenerateAsset(
  body: Record<string, unknown>,
  runInteraction: AiInteractionRunner,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const assetId = String(body.assetId || 'asset').trim().slice(0, 80);
  const prompt = String(body.prompt || '').trim().slice(0, 800);
  const role = sanitizeRole(body.role);
  const styleId = sanitizeStyleId(body.styleId);
  const paletteNotes = String(body.paletteNotes || '').trim().slice(0, 400);
  const contextText = String(body.contextText || '').trim().slice(0, 600);
  const defaults = ROLE_DEFAULTS[role];

  if (!prompt && !assetId) {
    return { status: 400, data: { error: 'Provide a description or asset ID to generate.' } };
  }

  const roleInstructions: Record<string, string> = {
    character:
      'Draw a full-body standing human figure with realistic editorial illustration proportions (head ~1/6.5 of height, defined shoulders, tapered torso with clothing folds/jacket/collar/belt, proportionate arms with hands, trousers/skirt, grounded shoes on the bottom baseline y=332). Include natural hair, eyebrows, expressive eyes with catchlights, nose bridge, subtle ear, and warm skin shading gradient. NO chibi/bobblehead/stick-figure/toy proportions.',
    building:
      'Draw a detailed architectural facade or building illustration standing squarely on the bottom baseline y=412. Include proper scale indicators (multi-story window rows with sky reflections and frames, architectural door/entrance with awning/steps, roof cornices/parapet/tiles, subtle brickwork or panel seams, balconies or pipes, cast shadows under overhangs). Make it feel substantial and grand compared to a human.',
    landmark:
      'Draw an iconic large-scale landmark or engineering structure grounded cleanly on the bottom baseline y=412. Rich structural trusses, arches, stone/concrete strata, perspective bevels, subtle weathering lines, warm key-light highlight on top-left and cool shadow side on bottom-right.',
    vehicle:
      'Draw a clean side-3/4 profile vehicle grounded cleanly on the bottom baseline y=194. Realistic wheel proportions with hubcaps/tread shadows, sculpted body panels with gradient highlights, tinted windshield/side windows with diagonal reflection streaks, headlights, mirrors, bumpers, door seams.',
    machine:
      'Draw an authentic industrial/scientific machine or apparatus resting firmly on the bottom baseline y=252. Include bevelled chassis panels, bolted flanges, gauges/dials, recessed vents, copper/steel highlights, cables/hoses, and directional shading.',
    prop:
      'Draw a polished editorial prop illustration centered cleanly with crisp material texture, highlights, cast shadow bevel, and realistic surface details (buttons, glass reflection, stitching, engraved ticks, or metal sheen).',
    icon:
      'Draw a refined multi-layered editorial vector emblem/icon with clean geometry, subtle depth gradient, crisp dark outline, and balanced internal highlight accents.',
  };

  const systemInstruction = [
    'You are a master editorial SVG illustrator. Output ONLY a single valid, self-contained <svg>...</svg> element — zero markdown, zero prose, zero explanations.',
    'Quality rules:',
    '- Use <defs> with 3 to 7 smooth <linearGradient> or <radialGradient> definitions for real volume, sky/glass reflections, fabric/metal shading, and rim light.',
    '- Group logical parts cleanly inside <g id="..."> layers (back shadow/details, main silhouette, shaded planes, highlights, fine linework).',
    '- Use crisp dark ink outlines (#1E293B or deep matching tone, stroke-linejoin="round" stroke-linecap="round").',
    '- Keep the canvas background 100% TRANSPARENT (no full-bleed background <rect>).',
    '- Include at least 18 to 45 carefully composed vector primitives (<path>, <rect>, <polygon>, <circle>, <ellipse>, <line>) so it reads as a rich published illustration, NOT a toy icon or simple clipart.',
    '- NEVER include <script>, <foreignObject>, external hrefs, or event handlers.',
    '- Avoid <text> tags unless essential small gauge labels.',
  ].join('\n');

  const userPrompt = [
    `Asset ID: "${assetId}"`,
    `Semantic Role: ${role} (typical real height: ${defaults.realHeightMeters}m)`,
    `Required viewBox: "${defaults.viewBox}"`,
    `Art Direction: ${STYLE_ART_DIRECTION[styleId]}`,
    paletteNotes ? `Shared Video Palette: ${paletteNotes}` : '',
    contextText ? `Story Context: ${contextText}` : '',
    `Subject Description: ${prompt || assetId.replace(/[_-]+/g, ' ')}`,
    '',
    roleInstructions[role],
    `Return ONLY <svg xmlns="http://www.w3.org/2000/svg" viewBox="${defaults.viewBox}">...</svg>.`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await runInteraction({
    model: MODEL_TEXT,
    store: false,
    system_instruction: systemInstruction,
    input: userPrompt,
  });

  const rawText = extractInteractionText(interaction);
  const { svg, viewBox, aspectRatio } = ensureSvgViewBox(rawText, defaults.viewBox);

  return {
    status: 200,
    data: {
      assetId,
      svg,
      viewBox,
      aspectRatio,
      role,
      realHeightMeters: defaults.realHeightMeters,
      baseScale: defaults.baseScale,
    },
  };
}

export async function runGenerateBackground(
  body: Record<string, unknown>,
  runInteraction: AiInteractionRunner,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const heading = String(body.heading || '').trim().slice(0, 160);
  const narration = String(body.narration || '').trim().slice(0, 800);
  const customPrompt = String(body.prompt || '').trim().slice(0, 800);
  const styleId = sanitizeStyleId(body.styleId);
  const format = body.format === 'long' ? 'long' : 'short';
  const paletteNotes = String(body.paletteNotes || '').trim().slice(0, 400);
  const theme = String(body.theme || '').trim().slice(0, 60);

  if (!customPrompt && !narration && !heading) {
    return {
      status: 400,
      data: { error: 'Provide scene narration or a background prompt to illustrate.' },
    };
  }

  const viewBox = format === 'long' ? '0 0 1920 1080' : '0 0 1080 1920';
  const groundY = format === 'long' ? 760 : 1290;

  const systemInstruction = [
    'You are a master background illustrator for high-retention 2D vector explainer videos. Output ONLY a single valid, self-contained <svg>...</svg> element — zero markdown, zero prose.',
    'Composition & quality rules:',
    `- Fill the entire viewBox="${viewBox}" edge-to-edge with a cohesive, richly illustrated environment.`,
    '- Use <defs> with multi-stop sky/atmosphere gradients, radial sun/lamp glow, distant atmospheric haze, subtle surface textures (lines/strata/bricks/windows/grid/stars).',
    `- Layer depth clearly: (1) sky or interior back wall, (2) far background silhouettes at lower contrast, (3) mid-ground architectural/landscape/interior details directly illustrating the script topic, (4) clean grounded horizontal floor/road/terrain plane starting around y=${groundY} so foreground characters and buildings stand naturally on it.`,
    '- Keep the center-lower staging area calm enough that foreground SVG characters/buildings remain clearly readable.',
    '- Leave the bottom 16% uncluttered and balanced in contrast so overlaid captions stay super legible.',
    '- NEVER draw generic mountains unless the script explicitly mentions mountains, peaks, or alpine tunnels.',
    '- NEVER draw foreground hero characters or large text banners inside the background.',
    '- NEVER include <script>, <foreignObject>, external hrefs, or event handlers.',
  ].join('\n');

  const userPrompt = [
    `Canvas: ${format === 'long' ? '16:9 Widescreen (1920x1080)' : '9:16 Vertical Short (1080x1920)'}`,
    `viewBox: "${viewBox}"`,
    `Ground / Horizon line target: approximately y=${groundY}`,
    `Art Direction: ${STYLE_ART_DIRECTION[styleId]}`,
    paletteNotes ? `Shared Video Palette: ${paletteNotes}` : '',
    theme && theme !== 'auto' ? `Preferred Mood/Environment Theme: ${theme}` : '',
    heading ? `Scene Heading: "${heading}"` : '',
    narration ? `Scene Script / Narration: "${narration}"` : '',
    customPrompt ? `Director Background Prompt: ${customPrompt}` : '',
    `Create a rich, cohesive, script-matched illustrated SVG background now. Return ONLY <svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice">...</svg>.`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await runInteraction({
    model: MODEL_TEXT,
    store: false,
    system_instruction: systemInstruction,
    input: userPrompt,
  });

  const rawText = extractInteractionText(interaction);
  const { svg } = ensureSvgViewBox(rawText, viewBox);

  return {
    status: 200,
    data: {
      svg,
      viewBox,
    },
  };
}

/**
 * Web-standard request handler for `/api/ai/*` routes.
 * Works natively on Cloudflare Workers, Cloudflare Pages Functions, and other edge runtimes.
 */
export async function handleAiApiRequest(
  request: Request,
  geminiApiKey?: string,
  customRunner?: AiInteractionRunner,
): Promise<Response | null> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '');

  if (!pathname.startsWith('/api/ai/')) {
    return null;
  }

  const route = pathname.slice('/api/ai/'.length);
  if (route !== 'plan-visuals' && route !== 'generate-asset' && route !== 'generate-background') {
    return jsonResponse({ error: `Unknown AI API route: ${pathname}` }, 404);
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: 'POST, OPTIONS',
      },
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse(
      { error: `Method ${request.method} not allowed. Use POST for ${pathname}.` },
      405,
      { Allow: 'POST, OPTIONS' },
    );
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Request payload is too large (max 5 MB).' }, 413);
  }

  let body: Record<string, unknown> = {};
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'Request payload is too large (max 5 MB).' }, 413);
    }
    const parsed: unknown = rawBody ? JSON.parse(rawBody) : {};
    body = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  try {
    const runner = customRunner ?? createRestInteractionRunner(geminiApiKey || '');
    if (route === 'plan-visuals') {
      const result = await runPlanVisuals(body, runner);
      return jsonResponse(result.data, result.status);
    }
    if (route === 'generate-asset') {
      const result = await runGenerateAsset(body, runner);
      return jsonResponse(result.data, result.status);
    }
    const result = await runGenerateBackground(body, runner);
    return jsonResponse(result.data, result.status);
  } catch (err) {
    const info = formatAiApiError(err);
    return jsonResponse({ error: info.message }, info.status);
  }
}
