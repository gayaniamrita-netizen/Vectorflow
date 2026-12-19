import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { normalizeSvgMarkup } from '../utils/studioLogic';

interface AssetsInspectorPanelProps {
  assets: Record<string, string>;
  selectedAssetKey: string | null;
  onSelectAsset: (key: string) => void;
  onCreateAsset: (id: string) => void;
  onUpdateAsset: (key: string, svg: string) => void;
  onRequestDeleteAsset: (key: string) => void;
}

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
  onSelectAsset,
  onCreateAsset,
  onUpdateAsset,
  onRequestDeleteAsset,
}: AssetsInspectorPanelProps) {
  const keys = Object.keys(assets);
  const activeKey = selectedAssetKey && selectedAssetKey in assets ? selectedAssetKey : keys[0] || null;
  const [creating, setCreating] = useState(false);
  const [newAssetId, setNewAssetId] = useState('');
  const [createError, setCreateError] = useState('');

  const thumbnails = useMemo(() => {
    const map: Record<string, string> = {};
    for (const k of keys) {
      map[k] = svgToDataUrl(assets[k], 64);
    }
    return map;
  }, [assets, keys]);

  const activePreviewUrl = activeKey ? svgToDataUrl(assets[activeKey], 140) : '';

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
                onClick={() => onSelectAsset(k)}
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
