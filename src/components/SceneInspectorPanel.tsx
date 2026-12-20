import { useEffect, useState } from 'react';
import { ImagePlus, Loader2, Plus, Sparkles, Trash2, Volume2, X } from 'lucide-react';
import type {
  AnimationType,
  AssetVisualMeta,
  BackgroundCue,
  BackgroundTheme,
  CameraFraming,
  CharacterExpression,
  HudCardType,
  PaletteMood,
  Placement,
  SceneItem,
  SfxBedType,
  SfxOneShotType,
  StyleId,
  TemplateType,
  TransitionType,
  VideoFormat,
  WeatherType,
} from '../types/studio';
import {
  ANIMATIONS,
  BACKGROUND_THEMES,
  CAMERA_FRAMINGS,
  TEMPLATES,
  TRANSITIONS,
} from '../utils/defaults';
import { PUPPETCAST_BEDS, PUPPETCAST_SHOTS } from '../utils/skills';
import { playSfxOneShot } from '../utils/sfxSynth';
import { classifySVGAsset, generateSFXParamsFromPrompt, sfxEngine } from '../utils/sfxEngine';
import { generateIllustratedBackgroundWithAI } from '../utils/aiIllustrator';
import {
  autoDirectSceneFromScript,
  rebalanceScenePlacementScales,
  resolveBackgroundTheme,
} from '../utils/studioLogic';

const EXPRESSION_OPTIONS: ReadonlyArray<{ value: CharacterExpression; label: string }> = [
  { value: 'neutral', label: 'Neutral' },
  { value: 'happy', label: 'Happy / Smile' },
  { value: 'excited', label: 'Excited / Cheer' },
  { value: 'talking', label: 'Talking / Explain' },
  { value: 'focused', label: 'Focused / Inspect' },
  { value: 'surprised', label: 'Surprised' },
  { value: 'worried', label: 'Worried' },
];

const ANIMATION_GROUPS = [
  'People',
  'Machines & Tools',
  'Optical & Signal',
  'Static Structures',
  'General',
] as const;

interface SceneInspectorPanelProps {
  scene: SceneItem | undefined;
  sceneIndex: number;
  assetKeys: string[];
  assetMeta?: Record<string, AssetVisualMeta>;
  styleId?: StyleId;
  format?: VideoFormat;
  paletteNotes?: string;
  onUpdateScene: (patch: Partial<SceneItem>, rebuildSidebar?: boolean) => void;
}

export function SceneInspectorPanel({
  scene,
  sceneIndex,
  assetKeys,
  assetMeta,
  styleId = 'clean_vector',
  format = 'short',
  paletteNotes,
  onUpdateScene,
}: SceneInspectorPanelProps) {
  const [bgPrompt, setBgPrompt] = useState('');
  const [bgGenerating, setBgGenerating] = useState(false);
  const [bgError, setBgError] = useState('');
  const [bgSuccess, setBgSuccess] = useState('');

  useEffect(() => {
    setBgPrompt('');
    setBgError('');
    setBgSuccess('');
  }, [scene?.id]);

  if (!scene) {
    return (
      <div className="p-6 text-center text-sm text-slate-400">
        No scene selected. Add a scene to edit its properties.
      </div>
    );
  }

  const handleGenerateBgAI = async () => {
    setBgGenerating(true);
    setBgError('');
    setBgSuccess('');
    try {
      const res = await generateIllustratedBackgroundWithAI({
        heading: scene.heading,
        narration: scene.narration,
        prompt: bgPrompt.trim() || undefined,
        styleId,
        format,
        paletteNotes,
        theme: resolveBackgroundTheme(scene, styleId),
      });
      onUpdateScene({
        custom_background_svg: res.svg,
        background_image_url: undefined,
      });
      setBgSuccess(`Illustrated SVG background applied (${res.viewBox}).`);
    } catch (err) {
      setBgError(err instanceof Error ? err.message : 'Failed to generate AI background.');
    } finally {
      setBgGenerating(false);
    }
  };

  const updatePlacement = (idx: number, patch: Partial<Placement>) => {
    const next = scene.placements.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onUpdateScene({ placements: next });
  };

  const removePlacement = (idx: number) => {
    onUpdateScene({ placements: scene.placements.filter((_, i) => i !== idx) });
  };

  const addPlacement = () => {
    onUpdateScene({
      placements: [
        ...scene.placements,
        {
          asset_id: assetKeys[0] || '',
          x: 0.5,
          y: 0.55,
          scale: 1.0,
          animation: 'zoom_in',
          label: '',
        },
      ],
    });
  };

  const updateStep = (idx: number, field: 'title' | 'detail', value: string) => {
    const next = scene.steps.map((st, i) => (i === idx ? { ...st, [field]: value } : st));
    onUpdateScene({ steps: next });
  };

  const addStep = () => {
    onUpdateScene({
      steps: [
        ...scene.steps,
        { title: `Step ${scene.steps.length + 1}`, detail: 'Describe this step' },
      ],
    });
  };

  const removeStep = (idx: number) => {
    onUpdateScene({ steps: scene.steps.filter((_, i) => i !== idx) });
  };

  const handleBackgroundImageUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateScene({ background_image_url: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const addMidSceneBgCue = () => {
    const existing = scene.background_cues || [];
    const nextPct = existing.length === 0 ? 0.5 : Math.min(0.85, 0.5 + existing.length * 0.15);
    const nextTheme: BackgroundTheme =
      resolveBackgroundTheme(scene) === 'graph_paper' ? 'daylight_outdoor' : 'graph_paper';
    const next: BackgroundCue[] = [
      ...existing,
      { at_pct: nextPct, theme: nextTheme, transition: 'crossfade' },
    ];
    onUpdateScene({ background_cues: next });
  };

  const updateBgCue = (idx: number, patch: Partial<BackgroundCue>) => {
    const next = (scene.background_cues || []).map((c, i) => (i === idx ? { ...c, ...patch } : c));
    onUpdateScene({ background_cues: next });
  };

  const removeBgCue = (idx: number) => {
    const next = (scene.background_cues || []).filter((_, i) => i !== idx);
    onUpdateScene({ background_cues: next.length > 0 ? next : undefined });
  };

  return (
    <div className="p-4 space-y-5 text-sm">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-400 border-b border-slate-800/80 pb-2.5">
        <span>Scene {sceneIndex + 1} Properties</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="auto-direct-scene-btn"
            onClick={() => onUpdateScene(autoDirectSceneFromScript(scene))}
            title="Auto-direct actions, expressions, eye tracking, and camera follow from narration"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600/90 hover:bg-indigo-500 text-[11px] font-semibold text-white transition"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>Direct from Script</span>
          </button>
          <span className="font-mono tabular-nums">{Number(scene.duration_sec).toFixed(1)}s</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <div className="col-span-2">
          <label htmlFor="inspTemplate" className="block text-xs font-medium text-slate-400 mb-1">
            Scene Mode
          </label>
          <select
            id="inspTemplate"
            value={scene.template}
            onChange={(e) => onUpdateScene({ template: e.target.value as TemplateType }, true)}
            className="w-full min-h-[40px] lg:min-h-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          >
            {TEMPLATES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="inspDuration" className="block text-xs font-medium text-slate-400 mb-1">
            Duration (s)
          </label>
          <input
            id="inspDuration"
            type="number"
            min={0.5}
            max={120}
            step={0.5}
            value={scene.duration_sec}
            onChange={(e) =>
              onUpdateScene({ duration_sec: Math.max(0.5, Number(e.target.value) || 4) }, true)
            }
            className="w-full min-h-[40px] lg:min-h-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {scene.template === 'story_beat' && (
        <div className="space-y-2.5 rounded-xl bg-slate-950/60 border border-slate-800/90 p-3">
          <div>
            <label htmlFor="inspBeatRole" className="block text-[11px] font-medium text-slate-400 mb-1">
              Story Beat Cue (optional)
            </label>
            <input
              id="inspBeatRole"
              type="text"
              value={scene.beat_role || ''}
              onChange={(e) => onUpdateScene({ beat_role: e.target.value || undefined })}
              placeholder="e.g., Opening Mystery, Turning Point, Climax"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="inspCamera" className="block text-[11px] text-slate-400 mb-1">
                Camera Framing
              </label>
              <select
                id="inspCamera"
                value={scene.camera || 'wide'}
                onChange={(e) => onUpdateScene({ camera: e.target.value as CameraFraming })}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {CAMERA_FRAMINGS.map((cam) => (
                  <option key={cam.value} value={cam.value}>
                    {cam.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="inspTransition" className="block text-[11px] text-slate-400 mb-1">
                Transition In
              </label>
              <select
                id="inspTransition"
                value={scene.transition || 'fade'}
                onChange={(e) => onUpdateScene({ transition: e.target.value as TransitionType })}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {TRANSITIONS.map((tr) => (
                  <option key={tr.value} value={tr.value}>
                    {tr.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label htmlFor="inspBgTheme" className="block text-xs font-medium text-slate-400">
              Background Theme
            </label>
            {(!scene.background_theme || scene.background_theme === 'auto') && (
              <span className="text-[11px] text-indigo-300">
                Auto:{' '}
                {BACKGROUND_THEMES.find((b) => b.value === resolveBackgroundTheme(scene))?.label ||
                  'Clean Studio'}
              </span>
            )}
          </div>
          <select
            id="inspBgTheme"
            value={scene.background_theme || 'auto'}
            onChange={(e) =>
              onUpdateScene({ background_theme: e.target.value as BackgroundTheme })
            }
            className="w-full min-h-[40px] lg:min-h-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          >
            {BACKGROUND_THEMES.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </div>

        {/* Studio Camera Tracking & 2.5D Depth */}
        <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300/90">
              Studio Camera Track &amp; 2.5D Depth
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                data-testid="toggle-3d-depth"
                checked={scene.enable_3d_depth !== false}
                onChange={(e) => onUpdateScene({ enable_3d_depth: e.target.checked })}
                className="accent-indigo-500"
              />
              <span>2.5D Shading</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="inspTrackAsset" className="block text-[11px] text-slate-400 mb-1">
                Follow / Track Asset
              </label>
              <select
                id="inspTrackAsset"
                data-testid="track-asset-select"
                value={scene.track_asset_id || ''}
                onChange={(e) =>
                  onUpdateScene({ track_asset_id: e.target.value || undefined })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="">Keyframes / Auto</option>
                {scene.placements
                  .filter((pl) => pl.asset_id)
                  .map((pl, idx) => (
                    <option key={`${pl.asset_id}-${idx}`} value={pl.asset_id}>
                      {pl.asset_id}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="inspCamZoom" className="block text-[11px] text-slate-400 font-mono tabular-nums mb-1">
                Track Zoom {(scene.camera_zoom ?? 1.42).toFixed(2)}×
              </label>
              <input
                id="inspCamZoom"
                type="range"
                min={1.05}
                max={2.4}
                step={0.05}
                disabled={!scene.track_asset_id}
                value={scene.camera_zoom ?? 1.42}
                onChange={(e) => onUpdateScene({ camera_zoom: Number(e.target.value) })}
                className="w-full accent-sky-500 disabled:opacity-40"
              />
            </div>
          </div>
        </div>

        {/* Background Image & Dynamic Mid-Scene Background Cues */}
        <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90 whitespace-nowrap">
              Background Image
            </span>
            <button
              type="button"
              onClick={addMidSceneBgCue}
              data-testid="add-bg-cue-btn"
              className="text-[10px] font-medium text-emerald-300 hover:text-emerald-200 transition whitespace-nowrap shrink-0"
            >
              + Switch Mid-Scene
            </button>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 cursor-pointer shrink-0 transition">
              <ImagePlus className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Upload Image</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleBackgroundImageUpload(e.target.files?.[0])}
              />
            </label>
            <input
              type="text"
              aria-label="Background image URL"
              placeholder="Or paste image URL (https://...)"
              value={
                scene.background_image_url?.startsWith('data:')
                  ? '[Uploaded image]'
                  : scene.background_image_url || ''
              }
              onChange={(e) => {
                const v = e.target.value.trim();
                if (v === '[Uploaded image]') return;
                onUpdateScene({ background_image_url: v || undefined });
              }}
              className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-emerald-500"
            />
            {scene.background_image_url && (
              <button
                type="button"
                aria-label="Clear background image"
                onClick={() => onUpdateScene({ background_image_url: undefined })}
                className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-950/60 transition"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="pt-2 border-t border-slate-800/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold text-emerald-300">
                AI Illustrated Scene Background
              </span>
              {scene.custom_background_svg && (
                <button
                  type="button"
                  onClick={() => onUpdateScene({ custom_background_svg: undefined })}
                  className="text-[10px] text-rose-400 hover:text-rose-300 transition"
                >
                  Clear AI BG
                </button>
              )}
            </div>
            <input
              type="text"
              data-testid="scene-bg-ai-prompt"
              aria-label="AI background prompt"
              value={bgPrompt}
              onChange={(e) => setBgPrompt(e.target.value)}
              placeholder="Optional override (defaults to scene narration)"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              data-testid="generate-scene-bg-ai-btn"
              disabled={bgGenerating}
              onClick={() => void handleGenerateBgAI()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-45 text-[11px] font-semibold text-white transition"
            >
              {bgGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Illustrating Scene...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {scene.custom_background_svg ? 'Regenerate AI Background' : 'Illustrate Background with AI'}
                  </span>
                </>
              )}
            </button>
            {bgError && <p className="text-[10.5px] text-rose-400 leading-snug">{bgError}</p>}
            {bgSuccess && <p className="text-[10.5px] text-emerald-300 leading-snug">{bgSuccess}</p>}
          </div>
          {scene.background_cues && scene.background_cues.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
              {scene.background_cues.map((bc, bi) => (
                <div key={bi} className="grid grid-cols-[62px_1fr_80px_24px] gap-1.5 items-center">
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    aria-label={`Background cue ${bi + 1} position`}
                    value={bc.at_pct}
                    onChange={(e) =>
                      updateBgCue(bi, { at_pct: Math.max(0, Math.min(1, Number(e.target.value) || 0)) })
                    }
                    className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[10px] font-mono text-white"
                  />
                  <select
                    aria-label={`Background cue ${bi + 1} theme`}
                    value={bc.theme}
                    onChange={(e) =>
                      updateBgCue(bi, { theme: e.target.value as BackgroundTheme })
                    }
                    className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[10px] text-white"
                  >
                    {BACKGROUND_THEMES.filter((b) => b.value !== 'auto').map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Background cue ${bi + 1} transition`}
                    value={bc.transition || 'crossfade'}
                    onChange={(e) =>
                      updateBgCue(bi, {
                        transition: e.target.value as 'crossfade' | 'wipe' | 'zoom',
                      })
                    }
                    className="bg-slate-900 border border-slate-700 rounded px-1 py-1 text-[10px] text-white"
                  >
                    <option value="crossfade">Fade</option>
                    <option value="wipe">Wipe</option>
                    <option value="zoom">Zoom</option>
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove background cue ${bi + 1}`}
                    onClick={() => removeBgCue(bi)}
                    className="p-1 text-rose-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Puppetcast Mood, Weather, HUD Card & Synthesized SFX */}
      <div className="space-y-2.5 rounded-xl bg-slate-950/60 border border-slate-800/90 p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
          Mood, Weather, Card &amp; SFX
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="inspMood" className="block text-[11px] text-slate-400 mb-1">
              Palette Mood
            </label>
            <select
              id="inspMood"
              value={scene.palette_mood || 'auto'}
              onChange={(e) => onUpdateScene({ palette_mood: e.target.value as PaletteMood })}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="auto">Auto</option>
              <option value="morning">Morning</option>
              <option value="noon">Noon</option>
              <option value="peach">Peach Dusk</option>
              <option value="gold">Gold Finish</option>
              <option value="violet_storm">Violet Storm</option>
              <option value="rose_dawn">Rose Dawn</option>
              <option value="night">Night</option>
            </select>
          </div>
          <div>
            <label htmlFor="inspWeather" className="block text-[11px] text-slate-400 mb-1">
              Weather
            </label>
            <select
              id="inspWeather"
              value={scene.weather || 'none'}
              onChange={(e) => onUpdateScene({ weather: e.target.value as WeatherType })}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="none">Clear</option>
              <option value="wind">Wind</option>
              <option value="rain">Rain</option>
              <option value="storm">Storm</option>
            </select>
          </div>
        </div>

        <div className="space-y-2 pt-1 border-t border-slate-800/70">
          <label htmlFor="inspHudType" className="block text-[11px] text-slate-400">
            HUD Story Card
          </label>
          <select
            id="inspHudType"
            value={scene.hud_card?.type || 'none'}
            onChange={(e) => {
              const type = e.target.value as HudCardType;
              onUpdateScene({
                hud_card:
                  type === 'none'
                    ? undefined
                    : {
                        type,
                        title:
                          scene.hud_card?.title ||
                          (type === 'date_card'
                            ? 'SEPT 1900'
                            : type === 'name_card'
                              ? 'CHIEF ENGINEER'
                              : type === 'stamp'
                                ? 'WARNING'
                                : ''),
                        subtitle: scene.hud_card?.subtitle || '',
                        from_value: scene.hud_card?.from_value ?? 0,
                        to_value: scene.hud_card?.to_value ?? 100,
                        suffix: scene.hud_card?.suffix || '',
                      },
              });
            }}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="none">None</option>
            <option value="date_card">Date Card</option>
            <option value="name_card">Name Card</option>
            <option value="big_number">Big Number (Count-Up)</option>
            <option value="stamp">Impact Stamp</option>
          </select>

          {scene.hud_card && scene.hud_card.type !== 'none' && (
            <div className="space-y-1.5">
              {scene.hud_card.type === 'big_number' ? (
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label="HUD number start value"
                    placeholder="From"
                    value={scene.hud_card.from_value ?? 0}
                    onChange={(e) =>
                      onUpdateScene({
                        hud_card: { ...scene.hud_card!, from_value: Number(e.target.value) || 0 },
                      })
                    }
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white"
                  />
                  <input
                    type="number"
                    aria-label="HUD number end value"
                    placeholder="To"
                    value={scene.hud_card.to_value ?? 100}
                    onChange={(e) =>
                      onUpdateScene({
                        hud_card: { ...scene.hud_card!, to_value: Number(e.target.value) || 0 },
                      })
                    }
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white"
                  />
                  <input
                    type="text"
                    aria-label="HUD number suffix"
                    placeholder="Suffix %"
                    value={scene.hud_card.suffix || ''}
                    onChange={(e) =>
                      onUpdateScene({
                        hud_card: { ...scene.hud_card!, suffix: e.target.value },
                      })
                    }
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                  />
                </div>
              ) : (
                <input
                  type="text"
                  aria-label="HUD card title"
                  placeholder="Card Title"
                  value={scene.hud_card.title}
                  onChange={(e) =>
                    onUpdateScene({ hud_card: { ...scene.hud_card!, title: e.target.value } })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
              )}
              {scene.hud_card.type !== 'stamp' && (
                <input
                  type="text"
                  aria-label="HUD card subtitle"
                  placeholder="Subtitle (optional)"
                  value={scene.hud_card.subtitle || ''}
                  onChange={(e) =>
                    onUpdateScene({ hud_card: { ...scene.hud_card!, subtitle: e.target.value } })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/70">
          <div>
            <label htmlFor="inspSfxBed" className="block text-[11px] text-slate-400 mb-1">
              Ambience Bed
            </label>
            <select
              id="inspSfxBed"
              value={scene.sfx_bed || 'none'}
              onChange={(e) => onUpdateScene({ sfx_bed: e.target.value as SfxBedType })}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            >
              {PUPPETCAST_BEDS.map((b) => (
                <option key={b} value={b}>
                  {b === 'none' ? 'None' : b}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inspSfxHit" className="block text-[11px] text-slate-400 mb-1">
              Entry SFX
            </label>
            <div className="flex items-center gap-1">
              <select
                id="inspSfxHit"
                value={scene.sfx_hit || 'none'}
                onChange={(e) => onUpdateScene({ sfx_hit: e.target.value as SfxOneShotType })}
                className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {PUPPETCAST_SHOTS.map((sh) => (
                  <option key={sh} value={sh}>
                    {sh === 'none' ? 'None' : sh}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Preview entry sound effect"
                disabled={!scene.sfx_hit || scene.sfx_hit === 'none'}
                onClick={() => playSfxOneShot(scene.sfx_hit || 'none')}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 border border-slate-700 text-amber-300 transition shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="inspHeading" className="block text-xs font-medium text-slate-400 mb-1">
          {scene.template === 'story_beat' ? 'Beat Heading (optional minimal text)' : 'Heading'}
        </label>
        <input
          id="inspHeading"
          type="text"
          value={scene.heading}
          onChange={(e) => onUpdateScene({ heading: e.target.value }, true)}
          placeholder={scene.template === 'story_beat' ? 'Leave empty for pure visual beat' : ''}
          className="w-full min-h-[40px] lg:min-h-0 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
        />
      </div>

      {scene.template !== 'story_beat' && (
        <div>
          <label htmlFor="inspSubtext" className="block text-xs font-medium text-slate-400 mb-1">
            Subtext (optional)
          </label>
          <input
            id="inspSubtext"
            type="text"
            value={scene.subtext}
            onChange={(e) => onUpdateScene({ subtext: e.target.value })}
            className="w-full min-h-[40px] lg:min-h-0 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          />
        </div>
      )}

      <div>
        <label htmlFor="inspNarration" className="block text-xs font-medium text-slate-400 mb-1">
          Narration &amp; Captions
        </label>
        <textarea
          id="inspNarration"
          rows={3}
          value={scene.narration}
          onChange={(e) => onUpdateScene({ narration: e.target.value }, true)}
          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white leading-relaxed focus:outline-none focus:border-indigo-500"
        />
      </div>

      {scene.template === 'split_comparison' && (
        <section className="pt-4 border-t border-slate-800 space-y-3">
          <h3 className="text-xs font-semibold text-amber-300">Split Comparison Cards</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="inspLeftTitle" className="block text-[11px] text-slate-400 mb-1">
                Left Title
              </label>
              <input
                id="inspLeftTitle"
                type="text"
                value={scene.left_title}
                onChange={(e) => onUpdateScene({ left_title: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="inspRightTitle" className="block text-[11px] text-slate-400 mb-1">
                Right Title
              </label>
              <input
                id="inspRightTitle"
                type="text"
                value={scene.right_title}
                onChange={(e) => onUpdateScene({ right_title: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="inspLeftText" className="block text-[11px] text-slate-400 mb-1">
                Left Text
              </label>
              <input
                id="inspLeftText"
                type="text"
                value={scene.left_text}
                onChange={(e) => onUpdateScene({ left_text: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="inspRightText" className="block text-[11px] text-slate-400 mb-1">
                Right Text
              </label>
              <input
                id="inspRightText"
                type="text"
                value={scene.right_text}
                onChange={(e) => onUpdateScene({ right_text: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </section>
      )}

      {scene.template === 'metric_counter' && (
        <section className="pt-4 border-t border-slate-800 space-y-3">
          <h3 className="text-xs font-semibold text-amber-300">Metric Counter</h3>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="inspMetricPrefix" className="block text-[11px] text-slate-400 mb-1">
                Prefix
              </label>
              <input
                id="inspMetricPrefix"
                type="text"
                value={scene.metric_prefix}
                onChange={(e) => onUpdateScene({ metric_prefix: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="inspMetricValue" className="block text-[11px] text-slate-400 mb-1">
                Target
              </label>
              <input
                id="inspMetricValue"
                type="number"
                step="any"
                value={scene.metric_value}
                onChange={(e) => onUpdateScene({ metric_value: Number(e.target.value) || 0 })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="inspMetricSuffix" className="block text-[11px] text-slate-400 mb-1">
                Suffix
              </label>
              <input
                id="inspMetricSuffix"
                type="text"
                value={scene.metric_suffix}
                onChange={(e) => onUpdateScene({ metric_suffix: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
          <div>
            <label htmlFor="inspMetricLabel" className="block text-[11px] text-slate-400 mb-1">
              Metric Label
            </label>
            <input
              id="inspMetricLabel"
              type="text"
              value={scene.metric_label}
              onChange={(e) => onUpdateScene({ metric_label: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
        </section>
      )}

      {scene.template === 'step_timeline' && (
        <section className="pt-4 border-t border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-amber-300">Timeline Steps</h3>
            <button
              type="button"
              onClick={addStep}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-[11px] font-semibold text-white transition"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Step</span>
            </button>
          </div>
          <div className="space-y-2">
            {scene.steps.map((st, si) => (
              <div key={si} className="flex items-start gap-2 pb-2 border-b border-slate-800/70 last:border-b-0">
                <div className="flex-1 space-y-1.5">
                  <input
                    type="text"
                    aria-label={`Step ${si + 1} title`}
                    value={st.title}
                    onChange={(e) => updateStep(si, 'title', e.target.value)}
                    placeholder="Step title"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                  <input
                    type="text"
                    aria-label={`Step ${si + 1} detail`}
                    value={st.detail}
                    onChange={(e) => updateStep(si, 'detail', e.target.value)}
                    placeholder="Step detail"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeStep(si)}
                  aria-label={`Remove step ${si + 1}`}
                  className="p-2 rounded-lg text-rose-400 hover:bg-rose-950/60 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="pt-4 border-t border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200">Asset Placements</h3>
          <div className="flex items-center gap-1.5">
            {scene.placements.length > 0 && (
              <button
                type="button"
                data-testid="match-scene-scales-btn"
                onClick={() => {
                  const rebalanced = rebalanceScenePlacementScales(scene, assetMeta, format);
                  onUpdateScene({ placements: rebalanced.placements });
                }}
                title="Automatically size people, buildings, vehicles, and props relative to each other"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-emerald-300 transition whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>Match Sizes</span>
              </button>
            )}
            <button
              type="button"
              onClick={addPlacement}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Asset</span>
            </button>
          </div>
        </div>

        {scene.placements.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">No assets placed in this scene.</p>
        ) : (
          <div className="space-y-3">
            {scene.placements.map((p, pi) => (
              <div
                key={pi}
                className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-300">Asset {pi + 1}</span>
                  <button
                    type="button"
                    onClick={() => removePlacement(pi)}
                    aria-label={`Remove asset placement ${pi + 1}`}
                    className="text-xs text-rose-400 hover:text-rose-300 px-1.5 py-0.5 rounded transition"
                  >
                    Remove
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor={`pl-asset-${pi}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Asset ID
                    </label>
                    <select
                      id={`pl-asset-${pi}`}
                      value={p.asset_id}
                      onChange={(e) => updatePlacement(pi, { asset_id: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">None</option>
                      {assetKeys.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor={`pl-anim-${pi}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Animation
                    </label>
                    <select
                      id={`pl-anim-${pi}`}
                      value={p.animation}
                      onChange={(e) =>
                        updatePlacement(pi, { animation: e.target.value as AnimationType })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      {ANIMATION_GROUPS.map((group) => (
                        <optgroup key={group} label={group}>
                          {ANIMATIONS.filter((a) => a.group === group).map((a) => (
                            <option key={a.value} value={a.value}>
                              {a.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor={`pl-expr-${pi}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Expression (eyes &amp; mouth)
                    </label>
                    <select
                      id={`pl-expr-${pi}`}
                      value={p.expression || 'neutral'}
                      onChange={(e) =>
                        updatePlacement(pi, {
                          expression: e.target.value as CharacterExpression,
                        })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      {EXPRESSION_OPTIONS.map((ex) => (
                        <option key={ex.value} value={ex.value}>
                          {ex.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor={`pl-look-${pi}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Eyes Look At
                    </label>
                    <select
                      id={`pl-look-${pi}`}
                      value={p.look_at || ''}
                      onChange={(e) =>
                        updatePlacement(pi, { look_at: e.target.value || undefined })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">Auto (nearest peer)</option>
                      {scene.placements
                        .map((other, oi) => ({ other, oi }))
                        .filter(({ other, oi }) => oi !== pi && other.asset_id)
                        .map(({ other, oi }) => (
                          <option key={`look-${other.asset_id}-${oi}`} value={other.asset_id}>
                            {other.asset_id}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {p.animation === 'laser_sweep' && (
                  <div>
                    <label
                      htmlFor={`pl-target-${pi}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Laser Target Asset (optional)
                    </label>
                    <select
                      id={`pl-target-${pi}`}
                      value={p.target_asset_id || ''}
                      onChange={(e) =>
                        updatePlacement(pi, { target_asset_id: e.target.value || undefined })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">Auto (nearest prism/asset)</option>
                      {scene.placements
                        .map((other, oi) => ({ other, oi }))
                        .filter(({ other, oi }) => oi !== pi && other.asset_id)
                        .map(({ other, oi }) => (
                          <option key={`${other.asset_id}-${oi}`} value={other.asset_id}>
                            {other.asset_id}
                            {other.label ? ` (${other.label})` : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor={`pl-x-${pi}`}
                      className="block text-[11px] text-slate-400 font-mono tabular-nums mb-1"
                    >
                      X {p.x.toFixed(2)}
                    </label>
                    <input
                      id={`pl-x-${pi}`}
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={p.x}
                      onChange={(e) => updatePlacement(pi, { x: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`pl-y-${pi}`}
                      className="block text-[11px] text-slate-400 font-mono tabular-nums mb-1"
                    >
                      Y {p.y.toFixed(2)}
                    </label>
                    <input
                      id={`pl-y-${pi}`}
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={p.y}
                      onChange={(e) => updatePlacement(pi, { y: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`pl-scale-${pi}`}
                      className="block text-[11px] text-slate-400 font-mono tabular-nums mb-1"
                    >
                      Scale {p.scale.toFixed(2)}
                    </label>
                    <input
                      id={`pl-scale-${pi}`}
                      type="range"
                      min={0.2}
                      max={2.5}
                      step={0.05}
                      value={p.scale}
                      onChange={(e) => updatePlacement(pi, { scale: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </div>
                </div>

                {(() => {
                  const hasPath =
                    p.from_x !== undefined ||
                    p.to_x !== undefined ||
                    p.from_y !== undefined ||
                    p.to_y !== undefined;
                  const fx = p.from_x ?? p.x;
                  const fy = p.from_y ?? p.y;
                  const tx = p.to_x ?? p.x;
                  const ty = p.to_y ?? p.y;

                  return (
                    <div className="pt-2 border-t border-slate-800/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-300">
                          Path Motion (From → To)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (hasPath) {
                              updatePlacement(pi, {
                                from_x: undefined,
                                from_y: undefined,
                                to_x: undefined,
                                to_y: undefined,
                              });
                            } else {
                              updatePlacement(pi, {
                                from_x: Math.max(0.15, p.x - 0.18),
                                from_y: p.y,
                                to_x: Math.min(0.85, p.x + 0.18),
                                to_y: p.y,
                              });
                            }
                          }}
                          className="text-[11px] text-indigo-300 hover:text-indigo-200 transition"
                        >
                          {hasPath ? 'Use Static' : 'Enable Path'}
                        </button>
                      </div>

                      {hasPath && (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                          <div>
                            <label
                              htmlFor={`pl-fx-${pi}`}
                              className="block text-[10px] text-slate-400 font-mono tabular-nums mb-0.5"
                            >
                              From X {fx.toFixed(2)}
                            </label>
                            <input
                              id={`pl-fx-${pi}`}
                              type="range"
                              min={0}
                              max={1}
                              step={0.01}
                              value={fx}
                              onChange={(e) =>
                                updatePlacement(pi, { from_x: Number(e.target.value) })
                              }
                              className="w-full accent-emerald-500"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`pl-tx-${pi}`}
                              className="block text-[10px] text-slate-400 font-mono tabular-nums mb-0.5"
                            >
                              To X {tx.toFixed(2)}
                            </label>
                            <input
                              id={`pl-tx-${pi}`}
                              type="range"
                              min={0}
                              max={1}
                              step={0.01}
                              value={tx}
                              onChange={(e) =>
                                updatePlacement(pi, { to_x: Number(e.target.value) })
                              }
                              className="w-full accent-amber-500"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`pl-fy-${pi}`}
                              className="block text-[10px] text-slate-400 font-mono tabular-nums mb-0.5"
                            >
                              From Y {fy.toFixed(2)}
                            </label>
                            <input
                              id={`pl-fy-${pi}`}
                              type="range"
                              min={0}
                              max={1}
                              step={0.01}
                              value={fy}
                              onChange={(e) =>
                                updatePlacement(pi, { from_y: Number(e.target.value) })
                              }
                              className="w-full accent-emerald-500"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`pl-ty-${pi}`}
                              className="block text-[10px] text-slate-400 font-mono tabular-nums mb-0.5"
                            >
                              To Y {ty.toFixed(2)}
                            </label>
                            <input
                              id={`pl-ty-${pi}`}
                              type="range"
                              min={0}
                              max={1}
                              step={0.01}
                              value={ty}
                              onChange={(e) =>
                                updatePlacement(pi, { to_y: Number(e.target.value) })
                              }
                              className="w-full accent-amber-500"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div>
                  <label
                    htmlFor={`pl-label-${pi}`}
                    className="block text-[11px] text-slate-400 mb-1"
                  >
                    Callout Label (optional)
                  </label>
                  <input
                    id={`pl-label-${pi}`}
                    type="text"
                    value={p.label}
                    onChange={(e) => updatePlacement(pi, { label: e.target.value })}
                    placeholder="e.g., Core Engine"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {(() => {
                  const tag = classifySVGAsset({
                    id: p.asset_id,
                    label: p.label,
                    prompt: p.sfx_prompt,
                  });
                  return (
                    <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] text-sky-300">
                          SFX Tag: <strong className="font-mono text-emerald-300">{tag.category}</strong>
                        </span>
                        <label className="inline-flex items-center gap-1 text-[10.5px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.sfx_auto !== false}
                            onChange={(e) => updatePlacement(pi, { sfx_auto: e.target.checked })}
                            className="accent-sky-500"
                          />
                          <span>Auto SFX</span>
                        </label>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          aria-label={`Asset ${pi + 1} custom SFX prompt`}
                          value={p.sfx_prompt || ''}
                          onChange={(e) => updatePlacement(pi, { sfx_prompt: e.target.value })}
                          placeholder="Custom SFX prompt (e.g., fast marker squeak)"
                          className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-sky-500"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const params = (p.sfx_prompt || '').trim()
                              ? generateSFXParamsFromPrompt(p.sfx_prompt || '')
                              : undefined;
                            updatePlacement(pi, { sfx_custom_params: params });
                            await sfxEngine.unlock();
                            sfxEngine.playEntry(tag.category, 0.34, params);
                          }}
                          className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-[10.5px] font-semibold text-white whitespace-nowrap transition"
                        >
                          Map &amp; Test
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
