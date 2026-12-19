import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStrictAIPrompt,
  clamp,
  classifyAssetCategory,
  computePlacementTransform,
  containsSinhala,
  easeOutCubic,
  easeOutExpo,
  extractJsonFromAIResponse,
  formatTime,
  getEffectiveFontFamily,
  getPlacementPathCoords,
  getSceneAtTime,
  getSceneStartTime,
  getTotalDuration,
  normalizeProject,
  normalizeSvgMarkup,
  parseGeminiModelsList,
  resolveBackgroundTheme,
  resolveCharacterAnimation,
  sanitizeSvgContent,
  splitCaptionWords,
} from './studioLogic';
import { DEFAULT_PROJECT, DEFAULT_STYLE } from './defaults';

test('clamp constrains values to bounds', () => {
  assert.equal(clamp(-2, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(5, 0, 10), 5);
});

test('easing functions start at 0 and finish at 1', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);
  assert.equal(easeOutExpo(0), 0);
  assert.equal(easeOutExpo(1), 1);
});

test('containsSinhala and getEffectiveFontFamily prepend Noto Sans Sinhala', () => {
  assert.equal(containsSinhala('Hello world'), false);
  assert.equal(containsSinhala('උමග හාරන යන්ත්‍රය'), true);
  assert.ok(getEffectiveFontFamily('Arial, sans-serif', 'සිංහල').includes('Noto Sans Sinhala'));
  assert.equal(getEffectiveFontFamily('Arial, sans-serif', 'English only'), 'Arial, sans-serif');
});

test('splitCaptionWords preserves full Sinhala words with combining marks', () => {
  const sample = 'ශ්‍රී ලංකාවේ  උමං   මාර්ග මිනුම්කරණය';
  const words = splitCaptionWords(sample);
  assert.deepEqual(words, ['ශ්‍රී', 'ලංකාවේ', 'උමං', 'මාර්ග', 'මිනුම්කරණය']);
});

test('resolveBackgroundTheme honors explicit override and infers themes in EN & SI', () => {
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'mountain_sky',
      template: 'title_hook',
      heading: 'Tunnel boring',
      subtext: '',
      narration: '',
    }),
    'mountain_sky',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'title_hook',
      heading: 'Inside the TBM Tunnel',
      subtext: '',
      narration: 'Hard rock strata boring',
    }),
    'tunnel_rock',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'diagram_callout',
      heading: 'උමං මාර්ග පාෂාණ ස්ථර',
      subtext: '',
      narration: '',
    }),
    'tunnel_rock',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'diagram_callout',
      heading: 'Total Station & Prism',
      subtext: '',
      narration: 'Laser alignment coordinate survey',
    }),
    'surveying_grid',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'title_hook',
      heading: 'Mountain Ridge Crossing',
      subtext: '',
      narration: 'Outdoor terrain',
    }),
    'mountain_sky',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'split_comparison',
      heading: 'A vs B',
      subtext: '',
      narration: '',
    }),
    'comparison_backdrop',
  );
});

test('classifyAssetCategory and resolveCharacterAnimation enforce physical actions', () => {
  assert.equal(classifyAssetCategory('site_engineer'), 'person');
  assert.equal(classifyAssetCategory('tbm_machine'), 'machine');
  assert.equal(classifyAssetCategory('total_station'), 'optical');
  assert.equal(classifyAssetCategory('mountain_wall'), 'structure');

  // Person never gets float/pulse/spin — maps to walk/point_inspect/stand_idle
  assert.equal(resolveCharacterAnimation('float', 'site_engineer', '', 'Engineer walks to portal'), 'walk');
  assert.equal(resolveCharacterAnimation('pulse', 'site_worker', '', 'Worker inspects crack'), 'point_inspect');
  // Static structure never bounces/slides
  assert.equal(resolveCharacterAnimation('slide_left', 'mountain_ridge', '', 'Standing tall'), 'static');
  // Machines pick drill_bore for boring tasks
  assert.equal(resolveCharacterAnimation('pulse', 'tbm_cutter', '', 'Drills through rock'), 'drill_bore');
  // Optical picks laser_sweep / orbit_float
  assert.equal(resolveCharacterAnimation('float', 'total_station', '', 'Aims laser at prism'), 'laser_sweep');
  assert.equal(resolveCharacterAnimation('', 'gnss_satellite', '', 'Orbiting overhead'), 'orbit_float');
});

test('getPlacementPathCoords interpolates from_x/from_y to to_x/to_y and falls back to x/y', () => {
  const path = getPlacementPathCoords(
    {
      asset_id: 'engineer',
      x: 0.5,
      y: 0.5,
      from_x: 0.2,
      from_y: 0.6,
      to_x: 0.8,
      to_y: 0.4,
      scale: 1,
      animation: 'walk',
      label: '',
    },
    0.5,
  );
  assert.ok(Math.abs(path.x - 0.5) < 0.001);
  assert.ok(Math.abs(path.y - 0.5) < 0.001);
  assert.equal(path.isMoving, true);
  assert.equal(path.dirX, 1);

  const fallback = getPlacementPathCoords(
    { asset_id: 'mountain', x: 0.3, y: 0.7, scale: 1, animation: 'static', label: '' },
    0.8,
  );
  assert.equal(fallback.x, 0.3);
  assert.equal(fallback.y, 0.7);
  assert.equal(fallback.isMoving, false);
});

test('sanitizeSvgContent removes scripts, foreignObject, and inline event handlers', () => {
  const dirty =
    '<circle cx="100" cy="100" r="40" onclick="alert(1)"/><script>evil()</script><foreignObject><div>x</div></foreignObject>';
  const clean = sanitizeSvgContent(dirty);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('foreignObject'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(clean.includes('<circle'));
});

test('normalizeSvgMarkup wraps primitives cleanly into 200x200 viewBox', () => {
  const wrapped = normalizeSvgMarkup('<circle cx="50" cy="50" r="20"/>', 120, 120);
  assert.ok(wrapped.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="120" height="120">'));
  assert.ok(wrapped.includes('<circle cx="50" cy="50" r="20"/>'));
  assert.ok(wrapped.endsWith('</svg>'));
});

test('normalizeProject handles path motion, action, background_theme, and legacy fields', () => {
  const legacy = {
    title: 'Legacy Test',
    assets: {
      star: { svg: '<circle cx="10" cy="10" r="5"/>' },
    },
    scenes: [
      {
        template: 'unknown_template',
        background_theme: 'tunnel_rock',
        heading: 'Hi',
        duration_sec: 0.1,
        asset_id: 'star',
        from_x: 0.1,
        to_x: 0.9,
        action: 'zoom_in',
        callouts: [{ asset_id: 'star', x: 1.8, y: -0.2, text: 'Callout' }],
      },
    ],
  };

  const normalized = normalizeProject(legacy);
  assert.equal(normalized.title, 'Legacy Test');
  assert.equal(normalized.scenes[0].background_theme, 'tunnel_rock');
  assert.equal(normalized.scenes[0].template, 'title_hook');
  assert.equal(normalized.scenes[0].duration_sec, 0.5);
  assert.equal(normalized.scenes[0].placements[0].from_x, 0.1);
  assert.equal(normalized.scenes[0].placements[0].to_x, 0.9);
  assert.equal(normalized.scenes[0].placements[1].x, 1);
  assert.equal(normalized.scenes[0].placements[1].y, 0);
  assert.equal(normalized.scenes[0].placements[1].label, 'Callout');
});

test('timeline helpers calculate durations, offsets, and active scene accurately', () => {
  const total = getTotalDuration(DEFAULT_PROJECT.scenes);
  assert.equal(total, 25.5);
  assert.equal(getSceneStartTime(DEFAULT_PROJECT.scenes, 0), 0);
  assert.equal(getSceneStartTime(DEFAULT_PROJECT.scenes, 1), 4.5);
  assert.equal(getSceneStartTime(DEFAULT_PROJECT.scenes, 2), 10);

  const info = getSceneAtTime(DEFAULT_PROJECT.scenes, 5.5);
  assert.ok(info);
  assert.equal(info.index, 1);
  assert.equal(info.localTime, 1);
  assert.equal(formatTime(65.4), '01:05.4');
});

test('computePlacementTransform animates zoom_in, walk, and static accurately', () => {
  const zoomStart = computePlacementTransform(
    { asset_id: 'a', x: 0.5, y: 0.5, scale: 1, animation: 'zoom_in', label: '' },
    0,
    5,
  );
  assert.equal(zoomStart.alpha, 0);
  assert.equal(zoomStart.animScale, 0.72);

  const staticTf = computePlacementTransform(
    { asset_id: 'mountain', x: 0.5, y: 0.5, scale: 1, animation: 'static', label: '' },
    2.5,
    5,
  );
  assert.equal(staticTf.offsetX, 0);
  assert.equal(staticTf.offsetY, 0);
  assert.equal(staticTf.rotationRad, 0);
  assert.equal(staticTf.alpha, 1);
});

test('extractJsonFromAIResponse handles markdown fences and surrounding prose', () => {
  const raw = 'Sure! Here is your JSON:\n```json\n{"title":"Demo","assets":{},"scenes":[]}\n```\nEnjoy!';
  const parsed = extractJsonFromAIResponse(raw) as { title: string };
  assert.equal(parsed.title, 'Demo');
});

test('buildStrictAIPrompt embeds Sinhala rule, path coordinates, and character-matched actions', () => {
  const { systemPrompt, userPrompt } = buildStrictAIPrompt(DEFAULT_STYLE, 'Tunnel Boring', 30, 'si');
  assert.ok(systemPrompt.includes('SINHALA'));
  assert.ok(systemPrompt.includes('from_x'));
  assert.ok(systemPrompt.includes('to_x'));
  assert.ok(systemPrompt.includes('drill_bore'));
  assert.ok(systemPrompt.includes('laser_sweep'));
  assert.ok(systemPrompt.includes('walk'));
  assert.ok(systemPrompt.includes('background_theme'));
  assert.ok(userPrompt.includes('Sinhala'));
});

test('parseGeminiModelsList filters generateContent models, strips prefix, dedupes, and sorts', () => {
  const result = parseGeminiModelsList([
    { name: 'models/embedding-only', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-4-neon', displayName: 'Gemini 4 Neon', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-helium', displayName: 'Gemini Helium', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-helium', displayName: 'Duplicate Helium', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemma-3-27b-it', displayName: 'Gemma 3 27B', supportedGenerationMethods: ['generateContent'] },
  ]);

  assert.deepEqual(
    result.map((m) => m.id),
    ['gemini-helium', 'gemini-4-neon', 'gemini-3.5-flash-lite', 'gemma-3-27b-it'],
  );
  assert.equal(result[0].label, 'gemini-helium — Gemini Helium');
});
