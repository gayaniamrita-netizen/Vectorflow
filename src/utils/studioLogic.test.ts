import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStrictAIPrompt,
  clamp,
  computePlacementTransform,
  easeOutCubic,
  easeOutExpo,
  extractJsonFromAIResponse,
  formatTime,
  getSceneAtTime,
  getSceneStartTime,
  getTotalDuration,
  normalizeProject,
  normalizeSvgMarkup,
  parseGeminiModelsList,
  sanitizeSvgContent,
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

test('normalizeSvgMarkup unwraps outer svg tag and preserves inner markup', () => {
  const input = '<svg width="999" height="999"><rect x="0" y="0" width="20" height="20"/></svg>';
  const out = normalizeSvgMarkup(input, 48, 48);
  assert.equal((out.match(/<svg/g) || []).length, 1);
  assert.ok(out.includes('<rect x="0" y="0" width="20" height="20"/>'));
});

test('normalizeProject handles legacy asset_id, callouts, and invalid fields', () => {
  const legacy = {
    title: 'Legacy Test',
    assets: {
      star: { svg: '<circle cx="10" cy="10" r="5"/>' },
    },
    scenes: [
      {
        template: 'unknown_template',
        heading: 'Hi',
        duration_sec: 0.1,
        asset_id: 'star',
        animation: 'invalid_anim',
        callouts: [{ asset_id: 'star', x: 1.8, y: -0.2, text: 'Callout' }],
      },
    ],
  };

  const normalized = normalizeProject(legacy);
  assert.equal(normalized.title, 'Legacy Test');
  assert.equal(normalized.assets.star, '<circle cx="10" cy="10" r="5"/>');
  assert.equal(normalized.scenes.length, 1);
  assert.equal(normalized.scenes[0].template, 'title_hook');
  assert.equal(normalized.scenes[0].duration_sec, 0.5);
  assert.equal(normalized.scenes[0].placements.length, 2);
  assert.equal(normalized.scenes[0].placements[0].animation, 'zoom_in');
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

test('computePlacementTransform animates zoom_in and slide_left smoothly', () => {
  const zoomStart = computePlacementTransform(
    { asset_id: 'a', x: 0.5, y: 0.5, scale: 1, animation: 'zoom_in', label: '' },
    0,
  );
  const zoomEnd = computePlacementTransform(
    { asset_id: 'a', x: 0.5, y: 0.5, scale: 1, animation: 'zoom_in', label: '' },
    1,
  );
  assert.equal(zoomStart.alpha, 0);
  assert.equal(zoomStart.animScale, 0.6);
  assert.equal(zoomEnd.alpha, 1);
  assert.equal(zoomEnd.animScale, 1);

  const slideStart = computePlacementTransform(
    { asset_id: 'a', x: 0.5, y: 0.5, scale: 1, animation: 'slide_left', label: '' },
    0,
  );
  assert.equal(slideStart.offsetX, 180);
});

test('extractJsonFromAIResponse handles markdown fences and surrounding prose', () => {
  const raw = 'Sure! Here is your JSON:\n```json\n{"title":"Demo","assets":{},"scenes":[]}\n```\nEnjoy!';
  const parsed = extractJsonFromAIResponse(raw) as { title: string };
  assert.equal(parsed.title, 'Demo');
});

test('buildStrictAIPrompt embeds topic, duration, and style palette colors', () => {
  const { systemPrompt, userPrompt } = buildStrictAIPrompt(DEFAULT_STYLE, 'Solar Power', 30);
  assert.ok(systemPrompt.includes(DEFAULT_STYLE.palette.primary));
  assert.ok(systemPrompt.includes('30 seconds'));
  assert.ok(userPrompt.includes('Solar Power'));
});

test('parseGeminiModelsList filters generateContent models, strips prefix, dedupes, and sorts', () => {
  const result = parseGeminiModelsList([
    {
      name: 'models/embedding-only',
      displayName: 'Embedding',
      supportedGenerationMethods: ['embedContent'],
    },
    {
      name: 'models/gemini-4-neon',
      displayName: 'Gemini 4 Neon',
      supportedGenerationMethods: ['generateContent'],
    },
    {
      name: 'models/gemini-helium',
      displayName: 'Gemini Helium',
      supportedGenerationMethods: ['generateContent'],
    },
    {
      name: 'models/gemini-helium',
      displayName: 'Duplicate Helium',
      supportedGenerationMethods: ['generateContent'],
    },
    {
      name: 'models/gemini-3.5-flash-lite',
      displayName: 'Gemini 3.5 Flash-Lite',
      supportedGenerationMethods: ['generateContent'],
    },
    {
      name: 'models/gemma-3-27b-it',
      displayName: 'Gemma 3 27B',
      supportedGenerationMethods: ['generateContent'],
    },
  ]);

  assert.deepEqual(
    result.map((m) => m.id),
    ['gemini-helium', 'gemini-4-neon', 'gemini-3.5-flash-lite', 'gemma-3-27b-it'],
  );
  assert.equal(result[0].label, 'gemini-helium — Gemini Helium');
});
