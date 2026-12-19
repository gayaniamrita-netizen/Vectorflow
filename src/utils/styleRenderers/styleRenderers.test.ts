import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWobblyPolyline,
  getAspectSafeMetrics,
  getSceneCharacterMouthState,
  isCharacterPlacement,
  mapPlacementToStage,
  RETRO_PALETTE,
  snapToRetroPalette,
} from './drawingPrimitives';
import { normalizeStyleId, STYLE_OPTIONS } from './index';
import { normalizeProject } from '../studioLogic';

test('STYLE_OPTIONS registers all six visually distinct styles', () => {
  const ids = STYLE_OPTIONS.map((o) => o.id);
  assert.deepEqual(ids, [
    'clean_vector',
    'diagram_explainer',
    'paper_puppet',
    'whiteboard_sketch',
    'retro_crt',
    'pixel_art',
  ]);
  const uniqueSwatches = new Set(STYLE_OPTIONS.map((o) => `${o.swatchBg}:${o.swatchAccent}`));
  assert.equal(uniqueSwatches.size, 6);
});

test('normalizeStyleId validates known style IDs and defaults cleanly to clean_vector', () => {
  assert.equal(normalizeStyleId('diagram_explainer'), 'diagram_explainer');
  assert.equal(normalizeStyleId('paper_puppet'), 'paper_puppet');
  assert.equal(normalizeStyleId('WHITEBOARD_SKETCH'), 'whiteboard_sketch');
  assert.equal(normalizeStyleId('retro_crt'), 'retro_crt');
  assert.equal(normalizeStyleId('pixel_art'), 'pixel_art');
  assert.equal(normalizeStyleId('unknown_style'), 'clean_vector');
  assert.equal(normalizeStyleId(undefined), 'clean_vector');
});

test('getAspectSafeMetrics and mapPlacementToStage keep actors safely framed in 9:16 and 16:9', () => {
  const portrait = getAspectSafeMetrics(1080, 1920);
  const landscape = getAspectSafeMetrics(1920, 1080);

  assert.equal(portrait.isLandscape, false);
  assert.equal(landscape.isLandscape, true);
  assert.ok(portrait.stageBottom < 1920 - portrait.captionBottomMargin);
  assert.ok(landscape.stageBottom < 1080 - landscape.captionBottomMargin);

  // Even extreme authored coordinates stay inside visible stage band
  const pTop = mapPlacementToStage(0.5, 0.05, portrait);
  const pBot = mapPlacementToStage(0.5, 0.99, landscape);
  assert.ok(pTop.y >= portrait.stageTop * 0.95 && pTop.y <= portrait.stageBottom);
  assert.ok(pBot.y >= landscape.stageTop && pBot.y <= landscape.stageBottom);
  assert.ok(pBot.x >= 0 && pBot.x <= 1920);
});

test('getSceneCharacterMouthState returns deterministic lip-sync states and closed when silent', () => {
  assert.equal(getSceneCharacterMouthState('', 1.0, 5.0), 'closed');
  assert.equal(getSceneCharacterMouthState('Hello world', 0.0, 5.0), 'closed');
  assert.equal(getSceneCharacterMouthState('Hello world', 4.95, 5.0), 'closed');
  assert.equal(getSceneCharacterMouthState('Hello world', 1.2, 5.0, 'wide'), 'wide');

  const sampleA = getSceneCharacterMouthState('How do two crews dig under a mountain?', 1.4, 5.0);
  const sampleB = getSceneCharacterMouthState('How do two crews dig under a mountain?', 1.4, 5.0);
  assert.equal(sampleA, sampleB);
  assert.ok(['closed', 'small', 'open', 'wide'].includes(sampleA));
});

test('buildWobblyPolyline is deterministic per seed and genuinely jitters strokes', () => {
  const base = [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
  ];
  const run1 = buildWobblyPolyline(base, 42, 4, 20, false);
  const run2 = buildWobblyPolyline(base, 42, 4, 20, false);
  const run3 = buildWobblyPolyline(base, 99, 4, 20, false);

  assert.deepEqual(run1, run2);
  assert.ok(run1.length > 4);
  assert.ok(run1.some((pt) => Math.abs(pt.y) > 0.2));
  assert.notDeepEqual(run1, run3);
});

test('snapToRetroPalette maps arbitrary colors strictly into RETRO_PALETTE', () => {
  const mappedGold = snapToRetroPalette('#ffd700');
  const mappedRed = snapToRetroPalette('#e11d48');
  const mappedDark = snapToRetroPalette('#010204');
  assert.ok(RETRO_PALETTE.includes(mappedGold));
  assert.ok(RETRO_PALETTE.includes(mappedRed));
  assert.ok(RETRO_PALETTE.includes(mappedDark));
});

test('isCharacterPlacement detects humans vs machines/optical/structures', () => {
  assert.equal(isCharacterPlacement('site_engineer', ''), true);
  assert.equal(isCharacterPlacement('narrator_lead', ''), true);
  assert.equal(isCharacterPlacement('tbm_machine', ''), false);
  assert.equal(isCharacterPlacement('total_station', ''), false);
  assert.equal(isCharacterPlacement('tunnel_portal', ''), false);
});

test('normalizeProject preserves style_id, pose, and mouth_state on shared Scene JSON', () => {
  const proj = normalizeProject({
    title: 'Shared Scene Test',
    style_id: 'retro_crt',
    assets: { site_engineer: '<circle cx="100" cy="100" r="20"/>' },
    scenes: [
      {
        id: 's1',
        template: 'story_beat',
        heading: 'Test',
        narration: 'Testing shared scene model.',
        duration_sec: 4,
        placements: [
          {
            asset_id: 'site_engineer',
            x: 0.4,
            y: 0.6,
            scale: 1,
            animation: 'walk',
            label: '',
            pose: 'pointing',
            mouth_state: 'open',
          },
        ],
      },
    ],
  });
  assert.equal(proj.style_id, 'retro_crt');
  assert.equal(proj.scenes[0].placements[0].pose, 'pointing');
  assert.equal(proj.scenes[0].placements[0].mouth_state, 'open');
});
