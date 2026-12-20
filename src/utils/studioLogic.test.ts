import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoDirectSceneFromScript,
  buildElevenLabsTtsPayload,
  buildFullScriptText,
  buildStrictAIPrompt,
  chunkKineticCaptionPhrases,
  clamp,
  clampCameraTranslation,
  classifyAssetCategory,
  collectSceneSfxEvents,
  computeCameraTransform,
  computeDurationPacing,
  computeKeyframedCameraTransform,
  computeMatchedAssetScale,
  computePlacementTransform,
  containsSinhala,
  easeOutCubic,
  easeOutExpo,
  extractAudioFromGeminiResponse,
  extractJsonFromAIResponse,
  filterVoicesByLanguage,
  fitScenesToTargetDuration,
  formatTime,
  getEffectiveFontFamily,
  getLayerParallaxFactor,
  getPlacementPathCoords,
  getSceneAtTime,
  getSceneStartTime,
  getTotalDuration,
  inferAssetSemanticRole,
  interpolateCameraKeyframes,
  isAssetGeneratedByAI,
  isSafeImageUrl,
  matchScenesToAudioDuration,
  normalizeBackdropSvgMarkup,
  normalizeProject,
  normalizeSvgMarkup,
  opticalZoomLerp,
  parseElevenLabsVoicesList,
  parseGeminiModelsList,
  pcm16ToWavBytes,
  rebalanceScenePlacementScales,
  resolveActiveBackgroundCue,
  resolveActiveScriptPerformance,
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

test('resolveBackgroundTheme honors explicit override, migrates surveying_grid, and matches EN & SI topics without defaulting to mountains', () => {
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
    'graph_paper',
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
  // Generic outdoor / sky / cloud / horizon words MUST NOT pick mountain_sky
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'Sunny Horizon',
      subtext: '',
      narration: 'Clear sky, soft clouds, and an outdoor landscape path',
    }),
    'daylight_outdoor',
  );
  // Non-mountain topics map to their real environments
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: '1492 Voyage',
      subtext: '',
      narration: 'Columbus sailed ships across the wide ocean',
    }),
    'ocean_horizon',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'GPS Constellation',
      subtext: '',
      narration: 'Satellites orbit Earth in space',
    }),
    'space_orbit',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'Midnight Watch',
      subtext: '',
      narration: 'Under a crescent moon and bright stars',
    }),
    'night_sky',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'Rush Hour',
      subtext: '',
      narration: 'City traffic slows the urban economy',
    }),
    'city_skyline',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'First Experiment',
      subtext: '',
      narration: 'Inside a quiet laboratory room',
    }),
    'interior_room',
  );
  // Sinhala keywords for ocean, space, city, night, mountain
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'සාගර යාත්‍රාව',
      subtext: '',
      narration: 'මුහුද හරහා නැවක් ගමන් කරයි',
    }),
    'ocean_horizon',
  );
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'නගරයේ ප්‍රවාහනය',
      subtext: '',
      narration: 'වීදි සහ ගොඩනැගිලි',
    }),
    'city_skyline',
  );
  // Safe non-mountain fallback defaults
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'auto',
      template: 'story_beat',
      heading: 'Abstract Idea',
      subtext: '',
      narration: 'Here is how the process works',
    }),
    'clean_studio',
  );
  assert.equal(
    resolveBackgroundTheme(
      {
        background_theme: 'auto',
        template: 'story_beat',
        heading: 'Abstract Idea',
        subtext: '',
        narration: 'Here is how the process works',
      },
      'diagram_explainer',
    ),
    'graph_paper',
  );
  // Legacy saved surveying_grid string migrates cleanly to graph_paper
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'surveying_grid' as import('../types/studio').BackgroundTheme,
      template: 'story_beat',
      heading: 'Legacy',
      subtext: '',
      narration: '',
    }),
    'graph_paper',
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
  assert.equal(normalized.scenes[0].template, 'story_beat');
  assert.equal(normalized.scenes[0].transition, 'fade');
  assert.equal(normalized.scenes[0].camera, 'wide');
  assert.equal(normalized.scenes[0].duration_sec, 0.5);
  assert.equal(normalized.scenes[0].placements[0].from_x, 0.1);
  assert.equal(normalized.scenes[0].placements[0].to_x, 0.9);
  assert.equal(normalized.scenes[0].placements[1].x, 1);
  assert.equal(normalized.scenes[0].placements[1].y, 0);
  assert.equal(normalized.scenes[0].placements[1].label, 'Callout');
});

test('timeline helpers calculate durations, offsets, and active scene accurately', () => {
  const total = getTotalDuration(DEFAULT_PROJECT.scenes);
  assert.equal(total, 30);
  assert.equal(getSceneStartTime(DEFAULT_PROJECT.scenes, 0), 0);
  assert.equal(getSceneStartTime(DEFAULT_PROJECT.scenes, 1), 5.5);
  assert.equal(getSceneStartTime(DEFAULT_PROJECT.scenes, 2), 12);

  const info = getSceneAtTime(DEFAULT_PROJECT.scenes, 6.5);
  assert.ok(info);
  assert.equal(info.index, 1);
  assert.equal(info.localTime, 1);
  assert.equal(formatTime(65.4), '01:05.4');
});

test('computeDurationPacing and fitScenesToTargetDuration scale accurately', () => {
  const en60 = computeDurationPacing(60, 'en');
  assert.equal(en60.targetDurationSec, 60);
  assert.ok(en60.recommendedScenes >= 7 && en60.recommendedScenes <= 12);
  assert.ok(en60.totalWords > 100);

  const si60 = computeDurationPacing(60, 'si');
  assert.ok(si60.totalWords < en60.totalWords);

  const fitted = fitScenesToTargetDuration(DEFAULT_PROJECT.scenes, 90);
  assert.equal(getTotalDuration(fitted), 90);
  assert.ok(fitted.every((sc) => sc.duration_sec >= 0.5));

  const fittedShort = fitScenesToTargetDuration(DEFAULT_PROJECT.scenes, 15);
  assert.equal(getTotalDuration(fittedShort), 15);
});

test('computeCameraTransform applies smooth pan and zoom framing', () => {
  const close = computeCameraTransform('close_up', 0, 1080, 1920);
  assert.ok(close.scale > 1.1);
  const panStart = computeCameraTransform('pan_left', 0, 1080, 1920);
  const panEnd = computeCameraTransform('pan_left', 1, 1080, 1920);
  assert.ok(panStart.translateX > panEnd.translateX);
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

test('buildStrictAIPrompt embeds storytelling arc, duration pacing, Sinhala rule, and character actions', () => {
  const { systemPrompt, userPrompt } = buildStrictAIPrompt(DEFAULT_STYLE, 'Tunnel Boring', 90, 'si');
  assert.ok(systemPrompt.includes('story_beat'));
  assert.ok(systemPrompt.includes('Opening Moment'));
  assert.ok(systemPrompt.includes('transition'));
  assert.ok(systemPrompt.includes('camera'));
  assert.ok(systemPrompt.includes('90 seconds'));
  assert.ok(systemPrompt.includes('SINHALA'));
  assert.ok(systemPrompt.includes('from_x'));
  assert.ok(systemPrompt.includes('to_x'));
  assert.ok(systemPrompt.includes('drill_bore'));
  assert.ok(systemPrompt.includes('laser_sweep'));
  assert.ok(systemPrompt.includes('walk'));
  assert.ok(systemPrompt.includes('background_theme'));
  assert.ok(userPrompt.includes('Sinhala'));
  assert.ok(userPrompt.includes('90-second'));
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

test('buildFullScriptText joins non-empty narrations with spaces', () => {
  const script = buildFullScriptText([
    { ...DEFAULT_PROJECT.scenes[0], narration: 'First line.' },
    { ...DEFAULT_PROJECT.scenes[1], narration: '   ' },
    { ...DEFAULT_PROJECT.scenes[2], narration: 'Third line.' },
  ]);
  assert.equal(script, 'First line. Third line.');
});

test('matchScenesToAudioDuration scales by word count and matches exact audio length', () => {
  const scenes = [
    { ...DEFAULT_PROJECT.scenes[0], narration: 'one two' },
    { ...DEFAULT_PROJECT.scenes[1], narration: 'one two three four five six' },
  ];
  const matched = matchScenesToAudioDuration(scenes, 20);
  assert.equal(getTotalDuration(matched), 20);
  assert.ok(matched[1].duration_sec > matched[0].duration_sec);

  // Silent fallback scales proportionally without crashing
  const silent = [
    { ...DEFAULT_PROJECT.scenes[0], narration: '', duration_sec: 4 },
    { ...DEFAULT_PROJECT.scenes[1], narration: '', duration_sec: 6 },
  ];
  const matchedSilent = matchScenesToAudioDuration(silent, 25);
  assert.equal(getTotalDuration(matchedSilent), 25);
});

test('pcm16ToWavBytes writes valid RIFF WAVE header and preserves payload bytes', () => {
  const pcm = new Uint8Array([1, 2, 3, 4]);
  const wav = pcm16ToWavBytes(pcm, 24000, 1);
  assert.equal(wav.byteLength, 48);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  assert.equal(String.fromCharCode(...wav.slice(36, 40)), 'data');
  assert.deepEqual(Array.from(wav.slice(44)), [1, 2, 3, 4]);
});

test('extractAudioFromGeminiResponse reads output_audio, steps[], and wraps PCM', () => {
  const payloadBytes = new Uint8Array([10, 20, 30, 40]);
  const b64 = Buffer.from(payloadBytes).toString('base64');

  const directWav = extractAudioFromGeminiResponse({
    output_audio: { data: b64, mime_type: 'audio/wav' },
  });
  assert.ok(directWav);
  assert.equal(directWav.mimeType, 'audio/wav');
  assert.deepEqual(Array.from(directWav.bytes), [10, 20, 30, 40]);

  const pcmStep = extractAudioFromGeminiResponse({
    steps: [{ content: [{ type: 'audio', data: b64, mime_type: 'audio/l16;rate=24000' }] }],
  });
  assert.ok(pcmStep);
  assert.equal(pcmStep.mimeType, 'audio/wav');
  assert.equal(pcmStep.bytes.byteLength, 48);
  assert.equal(String.fromCharCode(...pcmStep.bytes.slice(0, 4)), 'RIFF');

  assert.equal(extractAudioFromGeminiResponse({}), null);
});

test('filterVoicesByLanguage returns matching voices or falls back cleanly', () => {
  const voices = [
    { voiceURI: 'v1', name: 'English US', lang: 'en-US' },
    { voiceURI: 'v2', name: 'Sinhala LK', lang: 'si-LK' },
  ];
  const si = filterVoicesByLanguage(voices, 'si');
  assert.equal(si.hasExactMatch, true);
  assert.equal(si.matched.length, 1);
  assert.equal(si.matched[0].voiceURI, 'v2');

  const noSi = filterVoicesByLanguage([{ voiceURI: 'v1', name: 'English US', lang: 'en-US' }], 'si');
  assert.equal(noSi.hasExactMatch, false);
  assert.equal(noSi.matched.length, 1);
});

test('normalizeProject stays backward-compatible with legacy scenes and preserves diagram_explainer fields', () => {
  const legacyOnly = normalizeProject({
    title: 'Minimal Legacy',
    assets: { dot: '<circle cx="100" cy="100" r="10"/>' },
    scenes: [
      {
        id: 'old_1',
        heading: 'Old Heading',
        narration: 'Simple legacy narration.',
        duration_sec: 4,
        placements: [{ asset_id: 'dot', x: 0.5, y: 0.5, scale: 1, animation: 'static', label: '' }],
      },
    ],
  });
  assert.equal(legacyOnly.scenes[0].overlays, undefined);
  assert.equal(legacyOnly.scenes[0].camera_keyframes, undefined);

  const modern = normalizeProject({
    title: 'Diagram Test',
    style_id: 'diagram_explainer',
    assets: { rig: '<rect x="50" y="50" width="100" height="100"/>' },
    scenes: [
      {
        id: 'd1',
        template: 'story_beat',
        background_theme: 'minimal_white',
        heading: 'Clean',
        narration: 'Testing modern explainer fields.',
        duration_sec: 6,
        show_heading_overlay: false,
        caption_style: 'kinetic_minimal',
        transition_target: [0.72, 0.41],
        camera_keyframes: [
          { t: 4, x: 0.7, y: 0.4, zoom: 1.8, ease: 'inOutQuint', sfx: 'whoosh' },
          { t: 0, x: 0.5, y: 0.5, zoom: 1.0, ease: 'linear' },
        ],
        placements: [
          {
            asset_id: 'rig',
            x: 0.4,
            y: 0.6,
            scale: 1,
            animation: 'static',
            label: 'Total Station',
            enter_at: 0.5,
            exit_at: 5.0,
            anchor_offset: [10, -20],
            pill_offset: [60, -80],
            callout_color: '#F5A623',
            sfx: 'pop',
            callout_sfx: 'tick',
            layer: 'foreground',
            ambient: 'pulse_glow',
          },
        ],
        overlays: [
          {
            id: 'ov1',
            kind: 'dashed_beam',
            x1: 0.2,
            y1: 0.6,
            x2: 0.8,
            y2: 0.3,
            enter_at: 1.2,
            duration: 0.8,
            label: 'Laser',
            color: '#DC2626',
          },
        ],
      },
    ],
  });

  assert.equal(modern.style_id, 'diagram_explainer');
  const s = modern.scenes[0];
  assert.equal(s.background_theme, 'minimal_white');
  assert.equal(s.show_heading_overlay, false);
  assert.equal(s.caption_style, 'kinetic_minimal');
  assert.deepEqual(s.transition_target, [0.72, 0.41]);
  assert.equal(s.camera_keyframes?.[0].t, 0);
  assert.equal(s.camera_keyframes?.[1].t, 4);
  assert.equal(s.placements[0].layer, 'foreground');
  assert.equal(s.placements[0].ambient, 'pulse_glow');
  assert.equal(s.placements[0].enter_at, 0.5);
  assert.equal(s.placements[0].exit_at, 5.0);
  assert.equal(s.placements[0].callout_sfx, 'tick');
  assert.equal(s.overlays?.length, 1);
  assert.equal(s.overlays?.[0].kind, 'dashed_beam');
});

test('interpolateCameraKeyframes and computeKeyframedCameraTransform sort, clamp, and ease cleanly', () => {
  const kfs = [
    { t: 4, x: 0.8, y: 0.2, zoom: 2.0, ease: 'inOutCubic' as const },
    { t: 0, x: 0.2, y: 0.8, zoom: 1.0, ease: 'linear' as const },
  ];
  assert.deepEqual(interpolateCameraKeyframes(kfs, -1), { x: 0.2, y: 0.8, zoom: 1.0 });
  assert.deepEqual(interpolateCameraKeyframes(kfs, 10), { x: 0.8, y: 0.2, zoom: 2.0 });
  const mid = interpolateCameraKeyframes(kfs, 2);
  assert.ok(Math.abs(mid.x - 0.5) < 0.001);
  assert.ok(Math.abs(mid.y - 0.5) < 0.001);
  assert.ok(Math.abs(mid.zoom - Math.SQRT2) < 0.001);

  const cam = computeKeyframedCameraTransform(
    { camera: 'wide', camera_keyframes: kfs },
    4,
    5,
    1080,
    1920,
  );
  assert.equal(cam.hasKeyframes, true);
  assert.equal(cam.scale, 2.0);
  assert.ok(cam.translateX < 0);
  assert.ok(cam.translateY > 0);
});

test('collectSceneSfxEvents builds sorted, subtle micro-SFX cues for placements, camera, overlays, and hud_card', () => {
  const events = collectSceneSfxEvents({
    ...DEFAULT_PROJECT.scenes[0],
    id: 'sc_sfx',
    template: 'story_beat',
    heading: 'SFX',
    narration: 'Cue test.',
    duration_sec: 6,
    placements: [
      {
        asset_id: 'a',
        x: 0.5,
        y: 0.5,
        scale: 1,
        animation: 'static',
        label: 'Beacon',
        enter_at: 1.0,
        sfx: 'pop',
        callout_sfx: 'tick',
      },
    ],
    camera_keyframes: [
      { t: 0, x: 0.5, y: 0.5, zoom: 1.0 },
      { t: 2.0, x: 0.8, y: 0.4, zoom: 1.6 },
    ],
    overlays: [
      { id: 'ov_ok', kind: 'status_check', x1: 0.5, y1: 0.5, enter_at: 3.5 },
      { id: 'ov_err', kind: 'status_error', x1: 0.3, y1: 0.5, enter_at: 4.5 },
    ],
    hud_card: { type: 'big_number', title: 'Length', from_value: 0, to_value: 57, suffix: ' km', at_pct: 0.1 },
  });

  assert.ok(events.length >= 5);
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i].time >= events[i - 1].time);
  }
  assert.ok(events.every((e) => e.volume >= 0.14 && e.volume <= 0.22));
  assert.ok(events.some((e) => e.sfx === 'whoosh'));
  assert.ok(events.some((e) => e.sfx === 'chime'));
  assert.ok(events.some((e) => e.sfx === 'hit'));
});

test('chunkKineticCaptionPhrases balances 2-4 word phrases and preserves Sinhala combining words intact', () => {
  const siWords = splitCaptionWords('ශ්‍රී ලංකාවේ උමං මාර්ග මිනුම්කරණය සඳහා');
  const phrases = chunkKineticCaptionPhrases(siWords, 4);
  assert.deepEqual(phrases.flat(), siWords);
  assert.ok(phrases.every((ph) => ph.length >= 2 && ph.length <= 4));

  const enFive = chunkKineticCaptionPhrases(['Two', 'teams', 'start', 'digging', 'now'], 4);
  assert.deepEqual(enFive, [
    ['Two', 'teams', 'start'],
    ['digging', 'now'],
  ]);
});

test('resolveBackgroundTheme supports explicit minimal_white override', () => {
  assert.equal(
    resolveBackgroundTheme({
      background_theme: 'minimal_white',
      template: 'story_beat',
      heading: 'Underground Tunnel',
      subtext: '',
      narration: 'Rock boring',
    }),
    'minimal_white',
  );
});

test('normalizeProject migrates legacy surveying_grid and sanitizes custom_background_svg', () => {
  const proj = normalizeProject({
    title: 'Backward Compat',
    assets: {},
    scenes: [
      {
        id: 'legacy_bg',
        template: 'story_beat',
        background_theme: 'surveying_grid',
        custom_background_svg:
          '<svg viewBox="0 0 1600 900"><rect width="1600" height="900" fill="#fef3c7" onclick="evil()"/><script>alert(1)</script></svg>',
        heading: '',
        narration: 'Desert caravan.',
        duration_sec: 5,
      },
    ],
  });
  assert.equal(proj.scenes[0].background_theme, 'graph_paper');
  assert.ok(proj.scenes[0].custom_background_svg);
  assert.ok(!proj.scenes[0].custom_background_svg!.includes('<script'));
  assert.ok(!proj.scenes[0].custom_background_svg!.includes('onclick'));

  const wrapped = normalizeBackdropSvgMarkup(proj.scenes[0].custom_background_svg!);
  assert.ok(wrapped.includes('viewBox="0 0 1600 900"'));
  assert.ok(wrapped.includes('preserveAspectRatio="xMidYMid slice"'));
});

test('buildStrictAIPrompt enforces explicit topic-matched backgrounds and custom_background_svg', () => {
  const { systemPrompt } = buildStrictAIPrompt(DEFAULT_STYLE, 'Columbus Ocean Voyage', 60, 'en');
  assert.ok(systemPrompt.includes('ocean_horizon'));
  assert.ok(systemPrompt.includes('space_orbit'));
  assert.ok(systemPrompt.includes('city_skyline'));
  assert.ok(systemPrompt.includes('interior_room'));
  assert.ok(systemPrompt.includes('night_sky'));
  assert.ok(systemPrompt.includes('graph_paper'));
  assert.ok(systemPrompt.includes('custom_background_svg'));
  assert.ok(systemPrompt.includes('Do NOT use "mountain_sky"'));
});

test('parseElevenLabsVoicesList filters invalid entries, dedupes, formats labels, and sorts', () => {
  const parsed = parseElevenLabsVoicesList([
    { voice_id: 'v2', name: 'Rachel', category: 'premade', labels: { accent: 'american', gender: 'female' } },
    { voice_id: 'v2', name: 'Duplicate Rachel', category: 'premade' },
    { voice_id: 'v1', name: 'Custom Host', category: 'cloned' },
    { voice_id: '', name: 'Missing ID' },
    { voice_id: 'v3', name: '   ' },
    null,
  ]);
  assert.deepEqual(parsed, [
    { id: 'v1', name: 'Custom Host', label: 'Custom Host (cloned)', category: 'cloned' },
    { id: 'v2', name: 'Rachel', label: 'Rachel (american · female)', category: 'premade' },
  ]);
  assert.deepEqual(parseElevenLabsVoicesList(null), []);
});

test('buildElevenLabsTtsPayload sets model fallback and clamps speed to 0.7..1.2', () => {
  const slow = buildElevenLabsTtsPayload('  Hello world  ', '', 0.4);
  assert.deepEqual(slow, {
    text: 'Hello world',
    model_id: 'eleven_multilingual_v2',
    voice_settings: {
      stability: 0.5,
      similarity_boost: 0.75,
      speed: 0.7,
    },
  });

  const fast = buildElevenLabsTtsPayload('Test', 'eleven_flash_v2_5', 1.8);
  assert.equal(fast.model_id, 'eleven_flash_v2_5');
  assert.equal(fast.voice_settings.speed, 1.2);
});

test('resolveCharacterAnimation infers cheer, wave, explain, and spin_gear from EN/SI narration', () => {
  assert.equal(resolveCharacterAnimation(undefined, 'site_engineer', '', 'The crew celebrates victory and cheers!'), 'cheer');
  assert.equal(resolveCharacterAnimation(undefined, 'site_engineer', '', 'ආයුබෝවන් ඔබ සැමට'), 'wave');
  assert.equal(resolveCharacterAnimation(undefined, 'site_engineer', '', 'Let us explain how lasers transfer coordinates.'), 'explain');
  assert.equal(resolveCharacterAnimation('cheer', 'site_engineer', '', 'Neutral text'), 'cheer');
  assert.equal(resolveCharacterAnimation(undefined, 'power_turbine', 'Turbine', 'The turbine spins rapidly.'), 'spin_gear');
});

test('opticalZoomLerp and clampCameraTranslation enforce cinematic edge-safe camera framing', () => {
  const mid = opticalZoomLerp(1.0, 4.0, 0.5);
  assert.ok(Math.abs(mid - 2.0) < 0.001);

  const clamped = clampCameraTranslation(900, -900, 1.4, 1080, 1920);
  assert.ok(Math.abs(clamped.translateX - 216) < 0.01);
  assert.ok(Math.abs(clamped.translateY - -384) < 0.01);

  assert.ok(getLayerParallaxFactor('background') < getLayerParallaxFactor('midground'));
  assert.ok(getLayerParallaxFactor('foreground') > getLayerParallaxFactor('midground'));
});

test('computeKeyframedCameraTransform tracks moving assets smoothly without exposing edges', () => {
  const scene = {
    camera: 'wide' as const,
    track_asset_id: 'site_engineer',
    camera_zoom: 1.5,
    placements: [
      {
        asset_id: 'site_engineer',
        x: 0.25,
        y: 0.6,
        from_x: 0.2,
        from_y: 0.6,
        to_x: 0.8,
        to_y: 0.6,
        scale: 1,
        animation: 'walk' as const,
        label: '',
      },
    ],
  };
  const camStart = computeKeyframedCameraTransform(scene, 0, 5, 1080, 1920);
  const camMid = computeKeyframedCameraTransform(scene, 2.5, 5, 1080, 1920);
  assert.equal(camMid.isTracking, true);
  assert.ok(camStart.scale < camMid.scale);
  assert.ok(camMid.scale > 1.4);
  const maxX = (1080 * (camMid.scale - 1)) / 2;
  assert.ok(Math.abs(camMid.translateX) <= maxX + 0.01);
});

test('resolveActiveScriptPerformance switches independent action_cues, blinks, tracks eyes, and animates mouth', () => {
  const scene = {
    narration: 'First walk over, then cheer loudly for victory!',
    auto_direct: true,
    placements: [
      {
        asset_id: 'site_engineer',
        x: 0.3,
        y: 0.6,
        scale: 1,
        animation: 'walk' as const,
        label: '',
        look_at: 'gnss_satellite',
        action_cues: [
          { start_pct: 0, end_pct: 0.45, action: 'walk' as const, expression: 'focused' as const },
          { start_pct: 0.45, end_pct: 1.0, action: 'cheer' as const, expression: 'excited' as const },
        ],
      },
      {
        asset_id: 'gnss_satellite',
        x: 0.75,
        y: 0.3,
        scale: 1,
        animation: 'orbit_float' as const,
        label: '',
      },
    ],
  };
  const early = resolveActiveScriptPerformance(scene.placements[0], 0, scene, 0.8, 5);
  const late = resolveActiveScriptPerformance(scene.placements[0], 0, scene, 3.8, 5);
  assert.equal(early.action, 'walk');
  assert.equal(early.expression, 'focused');
  assert.equal(late.action, 'cheer');
  assert.equal(late.expression, 'excited');
  assert.ok(late.gazeX > 0.2);
  assert.ok(late.gazeY < -0.2);
  assert.ok(late.mouthState === 'open' || late.mouthState === 'wide');
});

test('resolveActiveBackgroundCue blends mid-scene background changes and autoDirectSceneFromScript configures cues', () => {
  const baseScene = normalizeProject({
    title: 'BG Cue Test',
    assets: {},
    scenes: [
      {
        id: 'bg_cue_1',
        template: 'story_beat',
        background_theme: 'mountain_sky',
        background_image_url: 'javascript:alert(1)',
        background_cues: [
          { at_pct: 0.5, theme: 'graph_paper', transition: 'wipe' },
        ],
        narration: 'Celebrate our breakthrough success meeting together!',
        duration_sec: 6,
        placements: [
          {
            asset_id: 'site_engineer',
            x: 0.3,
            y: 0.6,
            from_x: 0.2,
            to_x: 0.4,
            scale: 1,
            animation: 'walk',
            label: '',
          },
          {
            asset_id: 'tunnel_portal',
            x: 0.65,
            y: 0.55,
            scale: 1,
            animation: 'static',
            label: '',
          },
        ],
      },
    ],
  }).scenes[0];

  assert.equal(baseScene.background_image_url, undefined);
  assert.equal(isSafeImageUrl('https://example.com/bg.jpg'), 'https://example.com/bg.jpg');
  assert.equal(isSafeImageUrl('javascript:alert(1)'), undefined);

  const before = resolveActiveBackgroundCue(baseScene, 1.0, 6, 'clean_vector');
  const transition = resolveActiveBackgroundCue(baseScene, 3.2, 6, 'clean_vector');
  const after = resolveActiveBackgroundCue(baseScene, 4.5, 6, 'clean_vector');
  assert.equal(before.currentTheme, 'mountain_sky');
  assert.equal(transition.currentTheme, 'graph_paper');
  assert.equal(transition.prevTheme, 'mountain_sky');
  assert.equal(transition.transition, 'wipe');
  assert.ok(transition.blend > 0 && transition.blend < 1);
  assert.equal(after.currentTheme, 'graph_paper');
  assert.equal(after.blend, 1);

  const directed = autoDirectSceneFromScript(baseScene);
  assert.equal(directed.track_asset_id, 'site_engineer');
  assert.equal(directed.placements[0].expression, 'excited');
  assert.ok(directed.placements[0].action_cues && directed.placements[0].action_cues.length === 2);
  assert.equal(directed.placements[0].action_cues![1].action, 'cheer');
});

test('resolveActiveScriptPerformance emits 3-state eye blinking and layered mouth states', () => {
  const scene = {
    narration: 'Look closely at how this calibrated gauge works!',
    placements: [
      {
        asset_id: 'surveyor_lead',
        x: 0.4,
        y: 0.6,
        scale: 1,
        animation: 'cheer' as const,
        expression: 'excited' as const,
        label: '',
      },
    ],
  };

  // Sample across 0..4s in fine increments to verify all 3 discrete blink states occur
  const seenEyes = new Set<string>();
  for (let t = 0; t <= 4.0; t += 0.025) {
    const perf = resolveActiveScriptPerformance(scene.placements[0], 0, scene, t, 5);
    seenEyes.add(perf.eyeState);
  }
  assert.ok(seenEyes.has('eyes_open'));
  assert.ok(seenEyes.has('eyes_half'));
  assert.ok(seenEyes.has('eyes_closed'));

  const excitedPerf = resolveActiveScriptPerformance(scene.placements[0], 0, scene, 0.5, 5);
  assert.equal(excitedPerf.mouthLayerState, 'mouth_happy');

  const surprisedPerf = resolveActiveScriptPerformance(
    { ...scene.placements[0], animation: 'explain', expression: 'surprised' },
    0,
    scene,
    0.5,
    5,
  );
  assert.equal(surprisedPerf.mouthLayerState, 'mouth_surprised');
});

test('normalizeProject preserves asset_layers, PNG data URLs, clamped pivots, and custom_prompt', () => {
  const pngUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const normalized = normalizeProject({
    title: 'Layered PNG Test',
    custom_prompt: 'Keep captions bold and expressive',
    assets: {
      custom_png: pngUrl,
    },
    asset_layers: {
      custom_png: {
        mode: 'character',
        parts: [
          { role: 'torso', src: pngUrl, format: 'png', pivotX: 0.5, pivotY: 0.6, zIndex: 10 },
          { role: 'left_arm', src: '<rect x="55" y="96" width="14" height="32"/>', pivotX: 1.4, pivotY: -0.2, zIndex: 15 },
        ],
      },
    },
    scenes: [
      {
        id: 's1',
        heading: 'Layered',
        narration: 'Testing layered PNG and SVG rig.',
        duration_sec: 4,
        placements: [{ asset_id: 'custom_png', x: 0.5, y: 0.5, scale: 1, animation: 'wave', label: '' }],
      },
    ],
  });

  assert.equal(normalized.custom_prompt, 'Keep captions bold and expressive');
  assert.equal(normalized.assets.custom_png, pngUrl);
  assert.ok(normalized.asset_layers?.custom_png);
  assert.equal(normalized.asset_layers?.custom_png.parts.length, 2);
  assert.equal(normalized.asset_layers?.custom_png.parts[0].format, 'png');
  assert.equal(normalized.asset_layers?.custom_png.parts[1].pivotX, 1);
  assert.equal(normalized.asset_layers?.custom_png.parts[1].pivotY, 0);
});

test('normalizeSvgMarkup preserves authored viewBox and natural aspect ratio', () => {
  const tallBuilding = normalizeSvgMarkup(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400"><rect x="10" y="10" width="180" height="380" fill="#334155"/></svg>',
    400,
    400,
  );
  assert.match(tallBuilding, /viewBox="0 0 200 400"/);
  assert.match(tallBuilding, /width="200"/);
  assert.match(tallBuilding, /height="400"/);

  const wideVehicle = normalizeSvgMarkup(
    '<svg viewBox="0 0 400 200"><rect x="0" y="50" width="400" height="100" fill="#2563eb"/></svg>',
    400,
    400,
  );
  assert.match(wideVehicle, /viewBox="0 0 400 200"/);
  assert.match(wideVehicle, /width="400"/);
  assert.match(wideVehicle, /height="200"/);
});

test('semantic role inference and relative scale matching keep buildings taller than people and props compact', () => {
  assert.equal(inferAssetSemanticRole('site_engineer'), 'character');
  assert.equal(inferAssetSemanticRole('office_building'), 'building');
  assert.equal(inferAssetSemanticRole('city_tower'), 'landmark');
  assert.equal(inferAssetSemanticRole('cargo_truck'), 'vehicle');
  assert.equal(inferAssetSemanticRole('tunnel_tbm'), 'machine');
  assert.equal(inferAssetSemanticRole('warning_badge'), 'icon');
  assert.equal(inferAssetSemanticRole('clipboard'), 'prop');

  const charScale = computeMatchedAssetScale('character', 1.7, 'short');
  const vehicleScale = computeMatchedAssetScale('vehicle', 2.4, 'short');
  const buildingScale = computeMatchedAssetScale('building', 9.0, 'short');
  const landmarkScale = computeMatchedAssetScale('landmark', 16.0, 'short');
  const propScale = computeMatchedAssetScale('prop', 0.6, 'short');

  assert.ok(propScale < charScale);
  assert.ok(charScale < vehicleScale);
  assert.ok(vehicleScale < buildingScale);
  assert.ok(buildingScale <= landmarkScale);
});

test('rebalanceScenePlacementScales harmonizes sizes and depth layers while normalizeProject preserves asset_meta', () => {
  const normalized = normalizeProject({
    title: 'City Scale Demo',
    ai_palette_notes: 'Warm daylight editorial slate and terracotta',
    assets: {
      site_engineer: '<svg viewBox="0 0 220 340"><circle cx="110" cy="60" r="28"/></svg>',
      office_building: '<svg viewBox="0 0 320 420"><rect x="20" y="20" width="280" height="390"/></svg>',
      clipboard: '<svg viewBox="0 0 200 200"><rect x="40" y="30" width="120" height="140"/></svg>',
    },
    asset_meta: {
      site_engineer: { role: 'character', realHeightMeters: 1.75, generatedBy: 'ai_svg', aspectRatio: 220 / 340 },
      office_building: { role: 'building', realHeightMeters: 11, generatedBy: 'ai_svg', aspectRatio: 320 / 420 },
      clipboard: { role: 'prop', realHeightMeters: 0.4, generatedBy: 'ai_svg' },
    },
    scenes: [
      {
        id: 'sc1',
        heading: 'Site Overview',
        narration: 'Engineer inspects the building.',
        duration_sec: 5,
        placements: [
          { asset_id: 'site_engineer', x: 0.35, y: 0.65, scale: 1, animation: 'stand_idle', label: '' },
          { asset_id: 'office_building', x: 0.72, y: 0.58, scale: 1, animation: 'static', label: '' },
          { asset_id: 'clipboard', x: 0.2, y: 0.7, scale: 1, animation: 'static', label: '' },
        ],
      },
    ],
  });

  assert.equal(normalized.ai_palette_notes, 'Warm daylight editorial slate and terracotta');
  assert.equal(isAssetGeneratedByAI(normalized.asset_meta, 'site_engineer'), true);
  assert.equal(isAssetGeneratedByAI(normalized.asset_meta, 'missing_asset'), false);

  const rebalanced = rebalanceScenePlacementScales(normalized.scenes[0], normalized.asset_meta, 'short');
  assert.ok(rebalanced.placements[1].scale > rebalanced.placements[0].scale);
  assert.ok(rebalanced.placements[0].scale > rebalanced.placements[2].scale);
  assert.equal(rebalanced.placements[1].layer, 'background');
  assert.equal(rebalanced.placements[0].layer, 'midground');
  assert.equal(rebalanced.placements[2].layer, 'foreground');
});
