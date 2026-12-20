import { useEffect, useMemo, useState } from 'react';
import { Layers, Loader2, Play, Plus, Sparkles, Trash2, Upload, Volume2 } from 'lucide-react';
import type {
  AISettings,
  AssetSFXOverride,
  AssetSemanticRole,
  AssetVisualMeta,
  LayeredAssetDefinition,
  LayeredAssetPart,
  ModularPartRole,
  SFXCategory,
  StyleId,
  VideoFormat,
} from '../types/studio';
import { DEFAULT_MODULAR_CHARACTER_LAYERS } from '../utils/defaults';
import {
  ASSET_ROLE_SPECS,
  computeMatchedAssetScale,
  inferAssetSemanticRole,
  isRasterOrUrlAsset,
  normalizeSvgMarkup,
} from '../utils/studioLogic';
import {
  buildAssetMetaFromResponse,
  generateIllustratedAssetWithAI,
} from '../utils/aiIllustrator';
import {
  classifySVGAsset,
  generateSFXParamsWithAI,
  sfxEngine,
} from '../utils/sfxEngine';

interface AssetsInspectorPanelProps {
  assets: Record<string, string>;
  assetMeta?: Record<string, AssetVisualMeta>;
  selectedAssetKey: string | null;
  sfxAssetOverrides?: Record<string, AssetSFXOverride>;
  assetLayers?: Record<string, LayeredAssetDefinition>;
  aiSettings?: AISettings;
  styleId?: StyleId;
  format?: VideoFormat;
  paletteNotes?: string;
  projectTitle?: string;
  isBatchIllustrating?: boolean;
  onSelectAsset: (key: string) => void;
  onCreateAsset: (id: string) => void;
  onUpdateAsset: (key: string, svg: string) => void;
  onUpdateAssetWithMeta?: (key: string, svg: string, meta: AssetVisualMeta) => void;
  onUpdateAssetMeta?: (key: string, meta: AssetVisualMeta) => void;
  onIllustrateAllAssets?: () => void;
  onRequestDeleteAsset: (key: string) => void;
  onUpdateAssetSFX?: (key: string, patch: AssetSFXOverride) => void;
  onUpdateAssetLayers?: (key: string, def: LayeredAssetDefinition | null) => void;
}

const PART_ROLE_OPTIONS: ReadonlyArray<{ value: ModularPartRole; label: string }> = [
  { value: 'torso', label: 'torso' },
  { value: 'head', label: 'head' },
  { value: 'hair', label: 'hair' },
  { value: 'eyes_open', label: 'eyes_open' },
  { value: 'eyes_half', label: 'eyes_half' },
  { value: 'eyes_closed', label: 'eyes_closed' },
  { value: 'mouth_neutral', label: 'mouth_neutral' },
  { value: 'mouth_happy', label: 'mouth_happy' },
  { value: 'mouth_surprised', label: 'mouth_surprised' },
  { value: 'left_arm', label: 'left_arm (shoulder pivot)' },
  { value: 'right_arm', label: 'right_arm (shoulder pivot)' },
  { value: 'prop', label: 'prop' },
  { value: 'badge', label: 'badge' },
];

const SFX_CATEGORY_OPTIONS: Array<{ value: '' | SFXCategory; label: string }> = [
  { value: '', label: 'Auto-Detect (Semantic)' },
  { value: 'vehicle', label: 'Vehicle / Plane / Rocket' },
  { value: 'diagram', label: 'Diagram / Chart / Pen Path' },
  { value: 'ui', label: 'UI / Icon / Badge' },
  { value: 'character', label: 'Character / Organic' },
  { value: 'tech', label: 'Tech / Circuit / Gear' },
  { value: 'default', label: 'Default (Whoosh / Slide)' },
];

function assetToPreviewUrl(rawAsset: string, size: number): string {
  if (!rawAsset) return '';
  if (isRasterOrUrlAsset(rawAsset)) return rawAsset;
  const normalized = normalizeSvgMarkup(rawAsset, size, size);
  try {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalized)}`;
  } catch {
    return '';
  }
}

async function readAssetFileToSource(file: File): Promise<{ src: string; format: 'svg' | 'png' }> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.svg') || file.type === 'image/svg+xml') {
    const text = await file.text();
    return { src: text, format: 'svg' };
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
  return { src: dataUrl, format: 'png' };
}

export function AssetsInspectorPanel({
  assets,
  assetMeta,
  selectedAssetKey,
  sfxAssetOverrides,
  assetLayers,
  aiSettings,
  styleId = 'clean_vector',
  format = 'short',
  paletteNotes,
  projectTitle,
  isBatchIllustrating = false,
  onSelectAsset,
  onCreateAsset,
  onUpdateAsset,
  onUpdateAssetWithMeta,
  onUpdateAssetMeta,
  onIllustrateAllAssets,
  onRequestDeleteAsset,
  onUpdateAssetSFX,
  onUpdateAssetLayers,
}: AssetsInspectorPanelProps) {
  const keys = Object.keys(assets);
  const activeKey = selectedAssetKey && selectedAssetKey in assets ? selectedAssetKey : keys[0] || null;
  const [creating, setCreating] = useState(false);
  const [newAssetId, setNewAssetId] = useState('');
  const [createError, setCreateError] = useState('');
  const [mappingPrompt, setMappingPrompt] = useState(false);
  const [promptSourceNote, setPromptSourceNote] = useState('');
  const [newPartRole, setNewPartRole] = useState<ModularPartRole>('prop');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiRole, setAiRole] = useState<AssetSemanticRole>('prop');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSuccess, setAiSuccess] = useState('');

  useEffect(() => {
    if (!activeKey) return;
    const meta = assetMeta?.[activeKey];
    setAiRole(meta?.role ?? inferAssetSemanticRole(activeKey));
    setAiPrompt(meta?.prompt ?? activeKey.replace(/[_-]+/g, ' '));
    setAiError('');
    setAiSuccess('');
  }, [activeKey, assetMeta]);

  const handleGenerateAssetAI = async () => {
    if (!activeKey) return;
    setAiGenerating(true);
    setAiError('');
    setAiSuccess('');
    try {
      const promptToUse = aiPrompt.trim() || activeKey.replace(/[_-]+/g, ' ');
      const res = await generateIllustratedAssetWithAI({
        assetId: activeKey,
        prompt: promptToUse,
        role: aiRole,
        styleId,
        paletteNotes,
        contextText: projectTitle,
      });
      const nextMeta = buildAssetMetaFromResponse(res, promptToUse);
      if (onUpdateAssetWithMeta) {
        onUpdateAssetWithMeta(activeKey, res.svg, nextMeta);
      } else {
        onUpdateAsset(activeKey, res.svg);
      }
      setAiSuccess(
        `AI SVG ready (${res.viewBox}, ${res.realHeightMeters}m scale reference).`,
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to generate AI SVG asset.');
    } finally {
      setAiGenerating(false);
    }
  };

  const thumbnails = useMemo(() => {
    const map: Record<string, string> = {};
    for (const k of keys) {
      map[k] = assetToPreviewUrl(assets[k], 64);
    }
    return map;
  }, [assets, keys]);

  const activeRawAsset = activeKey ? assets[activeKey] : '';
  const activeIsRaster = activeKey ? isRasterOrUrlAsset(activeRawAsset) : false;
  const activePreviewUrl = activeKey ? assetToPreviewUrl(activeRawAsset, 140) : '';
  const activeLayerDef = activeKey ? assetLayers?.[activeKey] : undefined;
  const activeOverride = activeKey ? sfxAssetOverrides?.[activeKey] : undefined;
  const semanticInfo = useMemo(() => {
    if (!activeKey) return null;
    return classifySVGAsset({
      id: activeKey,
      prompt: activeOverride?.prompt,
      svgMarkup: assets[activeKey] || '',
    });
  }, [activeKey, activeOverride?.prompt, assets]);

  const effectiveCategory: SFXCategory =
    activeOverride?.category ?? semanticInfo?.category ?? 'default';

  const submitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newAssetId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!cleaned) {
      setCreateError('Enter an asset ID using letters, numbers, dashes, or underscores.');
      return;
    }
    if (cleaned in assets) {
      setCreateError(`Asset "${cleaned}" already exists.`);
      return;
    }
    onCreateAsset(cleaned);
    setNewAssetId('');
    setCreateError('');
    setCreating(false);
  };

  const handleMapSoundPrompt = async () => {
    if (!activeKey || !onUpdateAssetSFX) return;
    const text = (activeOverride?.prompt || '').trim();
    if (!text) return;
    setMappingPrompt(true);
    try {
      const { params, source } = await generateSFXParamsWithAI(text, aiSettings);
      onUpdateAssetSFX(activeKey, { ...activeOverride, prompt: text, params });
      setPromptSourceNote(
        source === 'ai' ? 'AI-tuned Web Audio params applied' : 'Acoustic synth params mapped',
      );
      await sfxEngine.unlock();
      sfxEngine.playEntry(effectiveCategory, 0.36, params);
    } finally {
      setMappingPrompt(false);
    }
  };

  const auditionMove = async () => {
    await sfxEngine.unlock();
    const id = `audition_move_${activeKey || 'asset'}`;
    sfxEngine.startMoveSound(id, effectiveCategory, activeOverride?.params);
    sfxEngine.updateMoveSound(id, 9.5, 0.25, activeOverride?.params);
    setTimeout(() => sfxEngine.updateMoveSound(id, 4.0, -0.2, activeOverride?.params), 260);
    setTimeout(() => sfxEngine.stopMoveSound(id), 580);
  };

  const auditionDraw = async () => {
    await sfxEngine.unlock();
    const id = `audition_draw_${activeKey || 'asset'}`;
    sfxEngine.startDrawSound(id, 0.25, 0.9, activeOverride?.params);
    setTimeout(() => sfxEngine.startDrawSound(id, 0.68, 1.1, activeOverride?.params), 220);
    setTimeout(() => sfxEngine.startDrawSound(id, 1.0, 0, activeOverride?.params), 520);
  };

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-300">
          SVG Library <span className="text-slate-500 font-mono tabular-nums">({keys.length})</span>
        </span>
        <button
          type="button"
          onClick={() => {
            setCreating((v) => !v);
            setNewAssetId(`icon_${keys.length + 1}`);
            setCreateError('');
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New Asset</span>
        </button>
      </div>

      {creating && (
        <form
          onSubmit={submitCreate}
          className="rounded-xl border border-indigo-500/50 bg-slate-950 p-3 space-y-2.5"
        >
          <label htmlFor="newAssetIdInput" className="block text-xs font-medium text-slate-300">
            Unique Asset ID
          </label>
          <input
            id="newAssetIdInput"
            type="text"
            autoFocus
            value={newAssetId}
            onChange={(e) => {
              setNewAssetId(e.target.value);
              setCreateError('');
            }}
            placeholder="e.g., star_badge"
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
          />
          {createError && <p className="text-xs text-rose-400">{createError}</p>}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {keys.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-6">
          No assets defined. Create an SVG asset to place it in scenes.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {keys.map((k) => {
            const isActive = k === activeKey;
            const meta = assetMeta?.[k];
            const isAi = meta?.generatedBy === 'ai_svg' || meta?.generatedBy === 'ai_png';
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  onSelectAsset(k);
                  setPromptSourceNote('');
                }}
                aria-current={isActive ? 'true' : undefined}
                aria-label={`Select SVG asset ${k}`}
                title={meta?.role ? `${k} (${meta.role})` : k}
                className={`p-2 rounded-xl border text-center transition flex flex-col items-center gap-1.5 relative ${
                  isActive
                    ? 'bg-indigo-950/50 border-indigo-500'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                {isAi && (
                  <span className="absolute top-1 right-1 px-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-[8.5px] font-bold text-emerald-300 leading-tight">
                    AI
                  </span>
                )}
                <div className="w-12 h-12 flex items-center justify-center overflow-hidden">
                  {thumbnails[k] ? (
                    <img
                      src={thumbnails[k]}
                      alt={k}
                      width={48}
                      height={48}
                      className="w-12 h-12 object-contain"
                    />
                  ) : null}
                </div>
                <span className="text-[11px] font-mono text-slate-300 truncate w-full">{k}</span>
              </button>
            );
          })}
        </div>
      )}

      {activeKey && (
        <div className="pt-4 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white font-mono truncate">{activeKey}</span>
            <button
              type="button"
              onClick={() => onRequestDeleteAsset(activeKey)}
              aria-label={`Delete SVG asset ${activeKey}`}
              className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 px-2 py-1 rounded-md hover:bg-rose-950/50 transition"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>

          <div className="w-full h-36 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-center p-2 relative">
            {activePreviewUrl ? (
              <img
                src={activePreviewUrl}
                alt={`Preview of ${activeKey}`}
                width={120}
                height={120}
                className="w-[120px] h-[120px] object-contain"
              />
            ) : null}
            <label
              className="cursor-pointer absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-[10.5px] font-medium text-indigo-300 transition"
              title="Upload custom .svg or transparent .png asset"
            >
              <Upload className="w-3 h-3" aria-hidden="true" />
              <span>Upload SVG/PNG</span>
              <input
                type="file"
                accept=".svg,.png,.webp,image/svg+xml,image/png,image/webp"
                data-testid="asset-file-upload-input"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !activeKey) return;
                  const res = await readAssetFileToSource(file);
                  onUpdateAsset(activeKey, res.src);
                }}
              />
            </label>
          </div>

          {/* AI Illustrated SVG Generator & Real-World Relative Sizing */}
          <div
            data-testid="asset-ai-generator-panel"
            className="rounded-xl border border-emerald-500/35 bg-slate-950/90 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  AI Illustrated SVG
                </span>
              </div>
              <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                ~{ASSET_ROLE_SPECS[aiRole].realHeightMeters}m · {computeMatchedAssetScale(aiRole, ASSET_ROLE_SPECS[aiRole].realHeightMeters, format).toFixed(2)}×
              </span>
            </div>

            <div>
              <label htmlFor="assetAiRoleSelect" className="block text-[10.5px] text-slate-400 mb-1">
                Object Type &amp; Relative Scale
              </label>
              <select
                id="assetAiRoleSelect"
                data-testid="asset-ai-role-select"
                value={aiRole}
                onChange={(e) => {
                  const nextRole = e.target.value as AssetSemanticRole;
                  setAiRole(nextRole);
                  if (activeKey && onUpdateAssetMeta) {
                    const spec = ASSET_ROLE_SPECS[nextRole];
                    onUpdateAssetMeta(activeKey, {
                      ...(assetMeta?.[activeKey] || { role: nextRole }),
                      role: nextRole,
                      realHeightMeters: spec.realHeightMeters,
                      baseScale: spec.baseScale,
                      viewBox: spec.viewBox,
                    });
                  }
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                {(Object.keys(ASSET_ROLE_SPECS) as AssetSemanticRole[]).map((roleKey) => (
                  <option key={roleKey} value={roleKey}>
                    {ASSET_ROLE_SPECS[roleKey].label} (~{ASSET_ROLE_SPECS[roleKey].realHeightMeters}m)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="assetAiPromptInput" className="block text-[10.5px] text-slate-400 mb-1">
                Illustration Description
              </label>
              <textarea
                id="assetAiPromptInput"
                data-testid="asset-ai-prompt-input"
                rows={2}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g., Civil engineer wearing navy vest and white helmet holding blueprints"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white leading-snug focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="generate-asset-ai-btn"
                disabled={aiGenerating || isBatchIllustrating}
                onClick={() => void handleGenerateAssetAI()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-semibold text-white transition"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Illustrating...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Illustrate with AI</span>
                  </>
                )}
              </button>
              {onIllustrateAllAssets && (
                <button
                  type="button"
                  data-testid="illustrate-all-assets-btn"
                  disabled={aiGenerating || isBatchIllustrating || keys.length === 0}
                  onClick={onIllustrateAllAssets}
                  title="Generate cohesive AI illustrations for all assets and backgrounds"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 border border-slate-700 text-[11px] font-medium text-emerald-200 whitespace-nowrap transition"
                >
                  All
                </button>
              )}
            </div>

            {aiError && <p className="text-[11px] text-rose-400 leading-snug">{aiError}</p>}
            {aiSuccess && <p className="text-[11px] text-emerald-300 leading-snug">{aiSuccess}</p>}
          </div>

          {/* Per-Asset Procedural SFX & AI Sound Prompt Panel */}
          {onUpdateAssetSFX && semanticInfo && (
            <div
              data-testid="asset-sfx-panel"
              className="rounded-xl border border-sky-500/30 bg-slate-950/90 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    Procedural SFX Profile
                  </span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="asset-sfx-auto-toggle"
                    checked={activeOverride?.autoGenerate !== false}
                    onChange={(e) =>
                      onUpdateAssetSFX(activeKey, {
                        ...activeOverride,
                        autoGenerate: e.target.checked,
                      })
                    }
                    className="accent-sky-500"
                  />
                  <span>Auto SFX</span>
                </label>
              </div>

              <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span>
                  Detected:{' '}
                  <strong className="text-emerald-300 font-mono">{semanticInfo.category}</strong>
                </span>
                <span className="text-[10px] text-slate-500 truncate">
                  {semanticInfo.description}
                </span>
              </div>

              <div>
                <label htmlFor="assetSfxCatSelect" className="block text-[10.5px] text-slate-400 mb-1">
                  Sound Category Override
                </label>
                <select
                  id="assetSfxCatSelect"
                  data-testid="asset-sfx-category-select"
                  value={activeOverride?.category || ''}
                  onChange={(e) =>
                    onUpdateAssetSFX(activeKey, {
                      ...activeOverride,
                      category: (e.target.value || undefined) as SFXCategory | undefined,
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
                >
                  {SFX_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="assetSfxPromptInput" className="block text-[10.5px] text-slate-400">
                  AI Custom Sound Prompt
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="assetSfxPromptInput"
                    data-testid="asset-sfx-prompt-input"
                    type="text"
                    value={activeOverride?.prompt || ''}
                    onChange={(e) =>
                      onUpdateAssetSFX(activeKey, {
                        ...activeOverride,
                        prompt: e.target.value,
                      })
                    }
                    placeholder="e.g., heavy paper airplane whoosh"
                    className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    data-testid="asset-sfx-map-btn"
                    disabled={mappingPrompt || !(activeOverride?.prompt || '').trim()}
                    onClick={() => void handleMapSoundPrompt()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-[11px] font-semibold text-white whitespace-nowrap transition"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>{mappingPrompt ? 'Mapping...' : 'Map'}</span>
                  </button>
                </div>
                {promptSourceNote && (
                  <p className="text-[10.5px] text-emerald-300">{promptSourceNote}</p>
                )}
              </div>

              {activeOverride?.params && (
                <div
                  data-testid="asset-sfx-params-json"
                  className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-1.5 text-[10px] font-mono text-sky-200 flex flex-wrap gap-x-2.5 gap-y-0.5"
                >
                  <span>wf:{activeOverride.params.waveform}</span>
                  <span>base:{activeOverride.params.baseFreq}Hz</span>
                  <span>cut:{activeOverride.params.filterFreq}Hz</span>
                  <span>Q:{activeOverride.params.qFactor}</span>
                  <span>dec:{activeOverride.params.decay}s</span>
                  <span>vel:{activeOverride.params.modulateByVelocity ? 'on' : 'off'}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await sfxEngine.unlock();
                    sfxEngine.playEntry(effectiveCategory, 0.35, activeOverride?.params);
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-medium text-slate-200 transition"
                >
                  <Play className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Entry</span>
                </button>
                <button
                  type="button"
                  onClick={() => void auditionMove()}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-medium text-slate-200 transition"
                >
                  <Play className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => void auditionDraw()}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-medium text-slate-200 transition"
                >
                  <Play className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Draw</span>
                </button>
              </div>
            </div>
          )}

          {/* Modular Layered Body Parts & Joint Pivots Editor */}
          {onUpdateAssetLayers && (
            <div
              data-testid="asset-layers-editor"
              className="rounded-xl border border-amber-500/30 bg-slate-950/90 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Layered Parts &amp; Pivots
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="load-rig-preset-btn"
                    onClick={() =>
                      onUpdateAssetLayers(activeKey, structuredClone(DEFAULT_MODULAR_CHARACTER_LAYERS))
                    }
                    className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[10px] font-semibold text-amber-200 transition"
                  >
                    {activeLayerDef ? 'Reset Rig' : 'Load Rig Preset'}
                  </button>
                  {activeLayerDef && (
                    <button
                      type="button"
                      onClick={() => onUpdateAssetLayers(activeKey, null)}
                      className="px-1.5 py-1 rounded-md text-[10px] text-slate-400 hover:text-rose-300 hover:bg-rose-950/50 transition"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[10.5px] text-slate-400 leading-snug">
                Render independent SVG or transparent PNG body parts (<code className="text-slate-300">eyes_open</code>, <code className="text-slate-300">eyes_half</code>, <code className="text-slate-300">eyes_closed</code>, <code className="text-slate-300">left_arm</code>, etc.) rotating cleanly around joint pivots.
              </p>

              {/* Add or Upload Part */}
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Modular part role"
                  data-testid="layer-part-role-select"
                  value={newPartRole}
                  onChange={(e) => setNewPartRole(e.target.value as ModularPartRole)}
                  className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] font-mono text-white focus:outline-none focus:border-amber-500"
                >
                  {PART_ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-slate-100 whitespace-nowrap transition">
                  <Upload className="w-3 h-3 text-amber-300" aria-hidden="true" />
                  <span>Add SVG/PNG</span>
                  <input
                    type="file"
                    accept=".svg,.png,.webp,image/svg+xml,image/png,image/webp"
                    data-testid="layer-part-upload-input"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const res = await readAssetFileToSource(file);
                      const isArm = newPartRole === 'left_arm' || newPartRole === 'right_arm';
                      const defaultPivotX = newPartRole === 'left_arm' ? 0.34 : newPartRole === 'right_arm' ? 0.66 : 0.5;
                      const defaultPivotY = isArm ? 0.51 : 0.5;
                      const nextPart: LayeredAssetPart = {
                        role: newPartRole,
                        src: res.src,
                        format: res.format,
                        x: 0,
                        y: 0,
                        scale: 1,
                        pivotX: defaultPivotX,
                        pivotY: defaultPivotY,
                        zIndex: newPartRole === 'prop' || newPartRole === 'badge' ? 28 : 15,
                      };
                      const baseDef: LayeredAssetDefinition = activeLayerDef
                        ? { ...activeLayerDef, parts: [...activeLayerDef.parts, nextPart] }
                        : { mode: 'character', parts: [nextPart] };
                      onUpdateAssetLayers(activeKey, baseDef);
                    }}
                  />
                </label>
              </div>

              {activeLayerDef && activeLayerDef.parts.length > 0 && (
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5 studio-scroll">
                  {activeLayerDef.parts.map((part, idx) => {
                    const partThumb = assetToPreviewUrl(part.src, 48);
                    const updatePart = (patch: Partial<LayeredAssetPart>) => {
                      const nextParts = activeLayerDef.parts.map((p, i) =>
                        i === idx ? { ...p, ...patch } : p,
                      );
                      onUpdateAssetLayers(activeKey, { ...activeLayerDef, parts: nextParts });
                    };
                    return (
                      <div
                        key={`${part.role}_${idx}`}
                        className="rounded-lg border border-slate-800 bg-slate-900/90 p-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {partThumb && (
                              <img
                                src={partThumb}
                                alt={part.role}
                                className="w-6 h-6 object-contain rounded bg-slate-950 border border-slate-800 shrink-0"
                              />
                            )}
                            <span className="text-[11px] font-mono font-semibold text-white truncate">
                              {part.role}
                            </span>
                            <span className="text-[9.5px] font-mono uppercase text-slate-400">
                              {part.format || (isRasterOrUrlAsset(part.src) ? 'png' : 'svg')}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const nextParts = activeLayerDef.parts.filter((_, i) => i !== idx);
                              onUpdateAssetLayers(
                                activeKey,
                                nextParts.length > 0 ? { ...activeLayerDef, parts: nextParts } : null,
                              );
                            }}
                            aria-label={`Remove ${part.role} layer`}
                            className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-950/50 transition"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                          <label className="space-y-0.5 text-slate-400">
                            <span>Pivot X</span>
                            <input
                              type="number"
                              min={0}
                              max={1}
                              step={0.02}
                              value={part.pivotX ?? 0.5}
                              onChange={(e) => updatePart({ pivotX: Number(e.target.value) })}
                              className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-white"
                            />
                          </label>
                          <label className="space-y-0.5 text-slate-400">
                            <span>Pivot Y</span>
                            <input
                              type="number"
                              min={0}
                              max={1}
                              step={0.02}
                              value={part.pivotY ?? 0.5}
                              onChange={(e) => updatePart({ pivotY: Number(e.target.value) })}
                              className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-white"
                            />
                          </label>
                          <label className="space-y-0.5 text-slate-400">
                            <span>Scale</span>
                            <input
                              type="number"
                              min={0.2}
                              max={2.5}
                              step={0.05}
                              value={part.scale ?? 1}
                              onChange={(e) => updatePart({ scale: Number(e.target.value) })}
                              className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-white"
                            />
                          </label>
                          <label className="space-y-0.5 text-slate-400">
                            <span>Z-Order</span>
                            <input
                              type="number"
                              min={0}
                              max={50}
                              step={1}
                              value={part.zIndex ?? 10}
                              onChange={(e) => updatePart({ zIndex: Number(e.target.value) })}
                              className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-white"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="assetSvgTextarea" className="block text-xs text-slate-400 mb-1">
              {activeIsRaster
                ? 'Uploaded PNG / Raster Asset'
                : <>SVG Primitives <span className="font-mono text-slate-500">(viewBox 0 0 200 200)</span></>}
            </label>
            {activeIsRaster ? (
              <div className="rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-300 space-y-2">
                <p className="text-emerald-300 font-medium">
                  Transparent PNG / raster artwork loaded.
                </p>
                <p className="text-[11px] text-slate-400">
                  Use <strong className="text-slate-200">Upload SVG/PNG</strong> above to replace this image or add articulated sub-parts in <strong className="text-slate-200">Layered Parts &amp; Pivots</strong>.
                </p>
              </div>
            ) : (
              <textarea
                id="assetSvgTextarea"
                rows={8}
                spellCheck={false}
                value={activeRawAsset}
                onChange={(e) => onUpdateAsset(activeKey, e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 font-mono text-xs text-emerald-300 leading-relaxed focus:outline-none focus:border-indigo-500"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
