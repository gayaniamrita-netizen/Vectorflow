import { useMemo, useState } from 'react';
import { Play, Plus, Sparkles, Trash2, Volume2 } from 'lucide-react';
import type { AISettings, AssetSFXOverride, SFXCategory } from '../types/studio';
import { normalizeSvgMarkup } from '../utils/studioLogic';
import {
  classifySVGAsset,
  generateSFXParamsWithAI,
  sfxEngine,
} from '../utils/sfxEngine';

interface AssetsInspectorPanelProps {
  assets: Record<string, string>;
  selectedAssetKey: string | null;
  sfxAssetOverrides?: Record<string, AssetSFXOverride>;
  aiSettings?: AISettings;
  onSelectAsset: (key: string) => void;
  onCreateAsset: (id: string) => void;
  onUpdateAsset: (key: string, svg: string) => void;
  onRequestDeleteAsset: (key: string) => void;
  onUpdateAssetSFX?: (key: string, patch: AssetSFXOverride) => void;
}

const SFX_CATEGORY_OPTIONS: Array<{ value: '' | SFXCategory; label: string }> = [
  { value: '', label: 'Auto-Detect (Semantic)' },
  { value: 'vehicle', label: 'Vehicle / Plane / Rocket' },
  { value: 'diagram', label: 'Diagram / Chart / Pen Path' },
  { value: 'ui', label: 'UI / Icon / Badge' },
  { value: 'character', label: 'Character / Organic' },
  { value: 'tech', label: 'Tech / Circuit / Gear' },
  { value: 'default', label: 'Default (Whoosh / Slide)' },
];

function svgToDataUrl(rawSvg: string, size: number): string {
  const normalized = normalizeSvgMarkup(rawSvg, size, size);
  try {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalized)}`;
  } catch {
    return '';
  }
}

export function AssetsInspectorPanel({
  assets,
  selectedAssetKey,
  sfxAssetOverrides,
  aiSettings,
  onSelectAsset,
  onCreateAsset,
  onUpdateAsset,
  onRequestDeleteAsset,
  onUpdateAssetSFX,
}: AssetsInspectorPanelProps) {
  const keys = Object.keys(assets);
  const activeKey = selectedAssetKey && selectedAssetKey in assets ? selectedAssetKey : keys[0] || null;
  const [creating, setCreating] = useState(false);
  const [newAssetId, setNewAssetId] = useState('');
  const [createError, setCreateError] = useState('');
  const [mappingPrompt, setMappingPrompt] = useState(false);
  const [promptSourceNote, setPromptSourceNote] = useState('');

  const thumbnails = useMemo(() => {
    const map: Record<string, string> = {};
    for (const k of keys) {
      map[k] = svgToDataUrl(assets[k], 64);
    }
    return map;
  }, [assets, keys]);

  const activePreviewUrl = activeKey ? svgToDataUrl(assets[activeKey], 140) : '';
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
                title={k}
                className={`p-2 rounded-xl border text-center transition flex flex-col items-center gap-1.5 ${
                  isActive
                    ? 'bg-indigo-950/50 border-indigo-500'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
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

          <div className="w-full h-36 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-center p-2">
            {activePreviewUrl ? (
              <img
                src={activePreviewUrl}
                alt={`Preview of ${activeKey}`}
                width={120}
                height={120}
                className="w-[120px] h-[120px] object-contain"
              />
            ) : null}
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

          <div>
            <label htmlFor="assetSvgTextarea" className="block text-xs text-slate-400 mb-1">
              SVG Primitives <span className="font-mono text-slate-500">(viewBox 0 0 200 200)</span>
            </label>
            <textarea
              id="assetSvgTextarea"
              rows={8}
              spellCheck={false}
              value={assets[activeKey]}
              onChange={(e) => onUpdateAsset(activeKey, e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 font-mono text-xs text-emerald-300 leading-relaxed focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      )}
    </div>
  );
}
