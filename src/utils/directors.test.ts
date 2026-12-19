import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAudioWaveform,
  generate25DSvgAsset,
  runAllDirectorsPipeline,
  runCaptionSyncDirector,
  runMotionAndBackgroundDirector,
  runSoundAndFoleyDirector,
  runSvgAssetDirector,
  runVoiceTimestampSyncDirector,
  validateSvgAsset,
} from './directors';
import { DEFAULT_PROJECT, DEFAULT_STYLE } from './defaults';
import { collectSceneSfxEvents, getActiveWordIndexWithTimings, normalizeProject } from './studioLogic';
import type { ProjectData } from '../types/studio';

function makeMinimalProject(): ProjectData {
  return {
    title: 'Director Test Project',
    assets: {
      flat_box: '<rect x="40" y="40" width="120" height="120" fill="#3b82f6"/>',
      unsafe_icon: '<svg viewBox="0 0 200 200"><script>alert(1)</script><circle cx="100" cy="100" r="60" fill="#f59e0b"/></svg>',
    },
    scenes: [
      {
        id: 'sc1',
        template: 'story_beat',
        heading: 'Outside Launch',
        subtext: '',
        narration: 'Engineers walk outside the daylight portal and explain how satellites guide the tunnel underground.',
        duration_sec: 6.0,
        placements: [
          { asset_id: 'missing_engineer', x: 0.45, y: 0.6, scale: 1, animation: 'static', label: 'Engineer' },
          { asset_id: 'missing_satellite', x: 0.68, y: 0.25, scale: 0.9, animation: 'static', label: 'GNSS' },
        ],
        left_title: '',
        left_text: '',
        right_title: '',
        right_text: '',
        steps: [],
        metric_value: 0,
        metric_prefix: '',
        metric_suffix: '',
        metric_label: '',
      },
      {
        id: 'sc2',
        template: 'story_beat',
        heading: 'Breakthrough Victory',
        subtext: '',
        narration: 'The drill bores straight ahead and crews celebrate a huge victory breakthrough!',
        duration_sec: 5.5,
        placements: [
          { asset_id: 'missing_drill', x: 0.35, y: 0.58, scale: 1, animation: 'static', label: 'TBM' },
          { asset_id: 'missing_engineer', x: 0.68, y: 0.6, scale: 1, animation: 'static', label: 'Crew' },
        ],
        left_title: '',
        left_text: '',
        right_title: '',
        right_text: '',
        steps: [],
        metric_value: 0,
        metric_prefix: '',
        metric_suffix: '',
        metric_label: '',
      },
    ],
  };
}

test('SVG Asset Director creates missing 2.5D assets, sanitizes unsafe SVG, and upgrades flat assets', () => {
  const res = runSvgAssetDirector(makeMinimalProject(), DEFAULT_STYLE);
  assert.ok(res.project.assets.missing_engineer, 'should generate missing engineer SVG');
  assert.ok(res.project.assets.missing_satellite, 'should generate missing satellite SVG');
  assert.ok(res.project.assets.missing_drill, 'should generate missing drill SVG');
  assert.equal(res.project.assets.unsafe_icon.includes('<script'), false, 'should strip <script>');
  assert.match(res.project.assets.flat_box, /linearGradient|radialGradient/, 'should upgrade flat asset to 2.5D gradient');
  assert.equal(validateSvgAsset(generate25DSvgAsset('rocket_ship', DEFAULT_STYLE.palette)).valid, true);
  assert.equal(res.report.status, 'fixed');
  assert.ok(res.report.score >= 88);
});

test('Motion & Background Director animates assets independently and schedules mid-scene background switch', () => {
  const assetRes = runSvgAssetDirector(makeMinimalProject(), DEFAULT_STYLE);
  const res = runMotionAndBackgroundDirector(assetRes.project, DEFAULT_STYLE);
  const sc1 = res.project.scenes[0];
  assert.equal(sc1.enable_3d_depth, true);
  assert.ok(sc1.track_asset_id, 'should set studio camera track_asset_id');
  assert.ok(sc1.background_cues && sc1.background_cues.length >= 1, 'should schedule mid-scene background switch');
  assert.ok(sc1.placements[0].action_cues && sc1.placements[0].action_cues.length >= 1);
  assert.ok(sc1.placements[0].look_at, 'engineer eyes should look at peer asset');
  assert.equal(res.project.scenes[1].placements[0].animation, 'drill_bore');
});

test('Sound & Foley Director produces varied animation-matched cues exposed to collectSceneSfxEvents', () => {
  const assetRes = runSvgAssetDirector(makeMinimalProject(), DEFAULT_STYLE);
  const motionRes = runMotionAndBackgroundDirector(assetRes.project, DEFAULT_STYLE);
  const res = runSoundAndFoleyDirector(motionRes.project);
  const sc2Events = collectSceneSfxEvents(res.project.scenes[1]);
  assert.ok(sc2Events.length >= 2, 'should generate multiple foley cues');
  const sfxNames = new Set(res.project.scenes.flatMap((s) => (s.sfx_cues || []).map((c) => c.sfx)));
  assert.ok(sfxNames.has('transition') || sfxNames.has('step') || sfxNames.has('drill') || sfxNames.has('cheer'));
  assert.equal(res.report.status, 'fixed');
});

test('Caption Sync Director validates Sinhala words intact and creates monotonic word_timings', () => {
  const siProj: ProjectData = {
    ...makeMinimalProject(),
    scenes: [
      {
        ...makeMinimalProject().scenes[0],
        narration: 'ශ්‍රී ලංකාවේ උමං මාර්ග මිනුම්කරණය සඳහා සැටලයිට් භාවිතා කරයි',
        duration_sec: 4.5,
      },
    ],
  };
  const res = runCaptionSyncDirector(siProj, DEFAULT_STYLE);
  const sc = res.project.scenes[0];
  assert.ok(sc.word_timings && sc.word_timings.length === 9, 'should preserve all 9 Sinhala words intact');
  for (let i = 1; i < sc.word_timings.length; i++) {
    assert.ok(sc.word_timings[i].start >= sc.word_timings[i - 1].start, 'timings must be monotonic');
  }
  assert.equal(getActiveWordIndexWithTimings(sc.word_timings.map((w) => w.word), sc.word_timings[3].start + 0.01, sc.duration_sec, sc.word_timings), 3);
});

test('Voice–Caption Timestamp Director detects PCM pauses and aligns word timestamps to waveform energy', () => {
  // Synthesize 8 seconds of mono PCM audio @ 8000 Hz:
  // [0.0..0.3 silence] [0.3..3.5 speech burst] [3.5..4.1 pause valley] [4.1..7.6 speech burst] [7.6..8.0 silence]
  const sampleRate = 8000;
  const totalSamples = sampleRate * 8;
  const pcm = new Float32Array(totalSamples);
  const fillBurst = (startS: number, endS: number) => {
    const s = Math.floor(startS * sampleRate);
    const e = Math.floor(endS * sampleRate);
    for (let i = s; i < e; i++) {
      pcm[i] = Math.sin((i / sampleRate) * 2 * Math.PI * 220) * 0.6;
    }
  };
  fillBurst(0.3, 3.5);
  fillBurst(4.1, 7.6);

  const analysis = analyzeAudioWaveform(pcm, sampleRate);
  assert.ok(analysis.pauses.length >= 1, 'should detect central pause valley');
  assert.ok(analysis.speechStartSec >= 0.2 && analysis.speechStartSec <= 0.45);
  assert.ok(analysis.speechEndSec >= 7.45 && analysis.speechEndSec <= 7.8);

  const proj = makeMinimalProject();
  const res = runVoiceTimestampSyncDirector(proj, analysis);
  assert.equal(res.audioStats?.mode, 'waveform');
  // Scene 1 boundary should snap cleanly into the 3.5..4.1s pause valley!
  const sc1Dur = res.project.scenes[0].duration_sec;
  assert.ok(sc1Dur >= 3.3 && sc1Dur <= 4.3, `expected pause-snapped cut near 3.8s, got ${sc1Dur}s`);
  assert.ok(res.project.scenes[0].word_timings && res.project.scenes[0].word_timings.length > 0);
  assert.equal(res.report.score, 99);
});

test('runAllDirectorsPipeline orchestrates all 5 directors and normalizeProject preserves director fields', () => {
  const result = runAllDirectorsPipeline(DEFAULT_PROJECT, DEFAULT_STYLE);
  assert.equal(Object.keys(result.reports).length, 5);
  assert.ok(result.reports.assets.score >= 88);
  assert.ok(result.reports.motion_bg.score >= 90);
  assert.ok(result.reports.sound.score >= 90);
  assert.ok(result.reports.caption_sync.score >= 80);
  assert.ok(result.reports.voice_sync.score >= 80);

  const renormalized = normalizeProject(result.project);
  assert.ok(renormalized.scenes[0].word_timings?.length);
  assert.ok(renormalized.scenes[0].sfx_cues?.length);
  assert.ok(renormalized.scenes[0].director_notes?.asset);
});
