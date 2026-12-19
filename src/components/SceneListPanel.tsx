import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import type { SceneItem } from '../types/studio';
import { getTotalDuration } from '../utils/studioLogic';

interface SceneListPanelProps {
  scenes: SceneItem[];
  selectedSceneIndex: number;
  onSelectScene: (index: number) => void;
  onAddScene: () => void;
  onMoveScene: (index: number, direction: 'up' | 'down') => void;
  onDuplicateScene: (index: number) => void;
  onDeleteScene: (index: number) => void;
}

const TEMPLATE_LABELS: Record<string, string> = {
  story_beat: 'Story Beat',
  title_hook: 'Title Hook',
  diagram_callout: 'Diagram',
  split_comparison: 'Comparison',
  step_timeline: 'Timeline',
  metric_counter: 'Metric',
};

export function SceneListPanel({
  scenes,
  selectedSceneIndex,
  onSelectScene,
  onAddScene,
  onMoveScene,
  onDuplicateScene,
  onDeleteScene,
}: SceneListPanelProps) {
  const total = getTotalDuration(scenes);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-white">Scenes</h2>
          <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            {scenes.length} scene{scenes.length === 1 ? '' : 's'}
            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
            {total.toFixed(1)}s
          </p>
        </div>
        <button
          type="button"
          onClick={onAddScene}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] lg:min-h-0 lg:py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Scene</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-2" data-testid="scene-list">
        {scenes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center space-y-3">
            <p className="text-sm text-slate-400">No scenes yet.</p>
            <button
              type="button"
              onClick={onAddScene}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white transition"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create First Scene</span>
            </button>
          </div>
        ) : (
          scenes.map((sc, idx) => {
            const isActive = idx === selectedSceneIndex;
            const title = sc.heading || 'Untitled Scene';
            return (
              <div
                key={sc.id}
                className={`rounded-xl border transition ${
                  isActive
                    ? 'bg-indigo-950/45 border-indigo-500/80'
                    : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectScene(idx)}
                  aria-current={isActive ? 'true' : undefined}
                  className="w-full text-left p-3 pb-2 rounded-t-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="font-mono tabular-nums font-semibold text-slate-300">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className={isActive ? 'text-indigo-300 font-medium truncate' : 'text-slate-400 truncate'}>
                        {sc.template === 'story_beat'
                          ? sc.beat_role || 'Story Beat'
                          : TEMPLATE_LABELS[sc.template] || sc.template}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums shrink-0">
                      {Number(sc.duration_sec).toFixed(1)}s
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-white truncate">{title}</div>
                  <div className="mt-0.5 text-xs text-slate-400 truncate">
                    {sc.narration || 'No narration text'}
                  </div>
                </button>

                <div className="flex items-center justify-end gap-1 px-2.5 py-2 border-t border-slate-800/70">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveScene(idx, 'up')}
                    aria-label={`Move scene ${idx + 1} up`}
                    className="p-2 lg:p-1.5 min-w-[36px] min-h-[36px] lg:min-w-0 lg:min-h-0 flex items-center justify-center rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition"
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === scenes.length - 1}
                    onClick={() => onMoveScene(idx, 'down')}
                    aria-label={`Move scene ${idx + 1} down`}
                    className="p-2 lg:p-1.5 min-w-[36px] min-h-[36px] lg:min-w-0 lg:min-h-0 flex items-center justify-center rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition"
                  >
                    <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateScene(idx)}
                    aria-label={`Duplicate scene ${idx + 1}`}
                    className="p-2 lg:p-1.5 min-w-[36px] min-h-[36px] lg:min-w-0 lg:min-h-0 flex items-center justify-center rounded-md bg-slate-800/80 hover:bg-slate-700 text-sky-300 transition"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteScene(idx)}
                    aria-label={`Delete scene ${idx + 1}`}
                    className="p-2 lg:p-1.5 min-w-[36px] min-h-[36px] lg:min-w-0 lg:min-h-0 flex items-center justify-center rounded-md bg-slate-800/80 hover:bg-rose-900/70 text-rose-300 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
