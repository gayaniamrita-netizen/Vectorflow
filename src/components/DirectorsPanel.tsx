import { useState } from 'react';
import {
  AudioLines,
  Captions,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Play,
  Shapes,
  Sparkles,
  Volume2,
  AlertTriangle,
} from 'lucide-react';
import type {
  DirectorId,
  DirectorReport,
  ProjectData,
  SceneItem,
  SfxOneShotType,
} from '../types/studio';
import { playSfxOneShot } from '../utils/sfxSynth';
import { formatTime, getSceneStartTime } from '../utils/studioLogic';

interface DirectorsPanelProps {
  projectData: ProjectData;
  activeScene: SceneItem | undefined;
  selectedSceneIndex: number;
  reports: Record<DirectorId, DirectorReport>;
  audioFileName: string;
  audioDurationSec: number;
  isSyncingAudio: boolean;
  onRunDirector: (id: DirectorId) => void;
  onRunAllDirectors: () => void;
  onJumpToScene: (idx: number) => void;
  onSeekGlobalTime: (timeSec: number) => void;
  onOpenVoiceTab: () => void;
}

const DIRECTOR_ORDER: DirectorId[] = ['assets', 'motion_bg', 'sound', 'caption_sync', 'voice_sync'];

const FOLEY_PREVIEW_BUTTONS: Array<{ id: SfxOneShotType; label: string }> = [
  { id: 'step', label: 'step' },
  { id: 'cheer', label: 'cheer' },
  { id: 'drill', label: 'drill' },
  { id: 'laser', label: 'laser' },
  { id: 'type', label: 'type' },
  { id: 'transition', label: 'transition' },
];

function getDirectorIcon(id: DirectorId) {
  switch (id) {
    case 'assets':
      return Shapes;
    case 'motion_bg':
      return Clapperboard;
    case 'sound':
      return Volume2;
    case 'caption_sync':
      return Captions;
    case 'voice_sync':
      return AudioLines;
  }
}

function getStatusBadge(status: DirectorReport['status']) {
  switch (status) {
    case 'pass':
      return { text: 'Verified', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    case 'fixed':
      return { text: 'Directed', cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40' };
    case 'warn':
      return { text: 'Review', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    default:
      return { text: 'Ready', cls: 'bg-slate-800 text-slate-400 border-slate-700' };
  }
}

export function DirectorsPanel({
  projectData,
  activeScene,
  selectedSceneIndex,
  reports,
  audioFileName,
  audioDurationSec,
  isSyncingAudio,
  onRunDirector,
  onRunAllDirectors,
  onJumpToScene,
  onSeekGlobalTime,
  onOpenVoiceTab,
}: DirectorsPanelProps) {
  const [expandedId, setExpandedId] = useState<DirectorId | null>('assets');

  const completedCount = DIRECTOR_ORDER.filter((id) => reports[id].status !== 'idle').length;
  const avgScore =
    completedCount > 0
      ? Math.round(
          DIRECTOR_ORDER.filter((id) => reports[id].status !== 'idle').reduce(
            (sum, id) => sum + reports[id].score,
            0,
          ) / completedCount,
        )
      : 0;

  const sceneStart = getSceneStartTime(projectData.scenes, selectedSceneIndex);

  return (
    <div className="p-3.5 lg:p-4 space-y-4">
      {/* Pipeline Hero Header */}
      <section className="rounded-xl border border-indigo-500/35 bg-gradient-to-br from-indigo-950/60 via-slate-950 to-slate-950 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-200">
              Expert Directors Suite
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              Run all 5 specialists in order — SVG assets, motion &amp; backgrounds, foley SFX, caption highlights, and voice waveform timestamps.
            </p>
          </div>
          {completedCount > 0 && (
            <div className="shrink-0 text-right font-mono tabular-nums">
              <div className="text-sm font-bold text-emerald-300">{avgScore}</div>
              <div className="text-[10px] text-slate-400">{completedCount}/5 done</div>
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="run-all-directors-btn"
          disabled={isSyncingAudio || projectData.scenes.length === 0}
          onClick={onRunAllDirectors}
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white transition"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{isSyncingAudio ? 'Analyzing Audio & Directing...' : 'Run All 5 Directors'}</span>
        </button>

        {/* Compact step progress dots */}
        <div className="grid grid-cols-5 gap-1">
          {DIRECTOR_ORDER.map((id, i) => {
            const st = reports[id].status;
            const barCls =
              st === 'pass'
                ? 'bg-emerald-400'
                : st === 'fixed'
                  ? 'bg-indigo-400'
                  : st === 'warn'
                    ? 'bg-amber-400'
                    : 'bg-slate-800';
            return (
              <button
                key={id}
                type="button"
                title={`Step ${i + 1}: ${reports[id].title}`}
                onClick={() => setExpandedId(id)}
                className="space-y-1 text-left group"
              >
                <div className={`h-1.5 rounded-full transition ${barCls}`} />
                <span className="block text-[10px] font-mono text-slate-400 group-hover:text-white">
                  0{i + 1}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5 Specialist Director Cards */}
      <section className="space-y-2">
        {DIRECTOR_ORDER.map((id, idx) => {
          const rep = reports[id];
          const Icon = getDirectorIcon(id);
          const badge = getStatusBadge(rep.status);
          const isOpen = expandedId === id;

          return (
            <div
              key={id}
              data-testid={`director-card-${id}`}
              className={`rounded-xl border transition overflow-hidden ${
                isOpen
                  ? 'border-indigo-500/45 bg-slate-900/90'
                  : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2 p-2.5">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : id)}
                  className="flex-1 min-w-0 flex items-start gap-2.5 text-left"
                >
                  <div className="w-7 h-7 rounded-lg bg-slate-800/90 border border-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono text-slate-500">0{idx + 1}</span>
                      <span className="text-xs font-semibold text-white truncate">
                        {rep.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {rep.summary}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    )}
                  </div>
                </button>
              </div>

              {isOpen && (
                <div className="px-3 pb-3 pt-1 border-t border-slate-800/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">{rep.role}</span>
                    {rep.updatedAt && (
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {rep.updatedAt}
                      </span>
                    )}
                  </div>

                  {/* Run Single Director Button */}
                  <button
                    type="button"
                    data-testid={`run-director-${id}`}
                    disabled={isSyncingAudio || (id !== 'assets' && projectData.scenes.length === 0)}
                    onClick={() => onRunDirector(id)}
                    className="w-full min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 disabled:opacity-40 border border-slate-700 hover:border-indigo-500 text-[11px] font-semibold text-white transition"
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                    <span>
                      {id === 'voice_sync' && audioFileName
                        ? `Sync Voice → Captions (${formatTime(audioDurationSec)})`
                        : `Run ${rep.title}`}
                    </span>
                  </button>

                  {/* Sound & Foley Audition Strip */}
                  {id === 'sound' && (
                    <div className="space-y-1.5 pt-1">
                      <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                        Preview Animation Foley
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {FOLEY_PREVIEW_BUTTONS.map((btn) => (
                          <button
                            key={btn.id}
                            type="button"
                            onClick={() => playSfxOneShot(btn.id, 0.28)}
                            className="px-2 py-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-sky-300 transition"
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Voice Timestamp Status & Jump Shortcut */}
                  {id === 'voice_sync' && (
                    <div className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0 truncate">
                        {audioFileName ? (
                          <span className="text-emerald-300 font-medium truncate">
                            Audio: {audioFileName} ({formatTime(audioDurationSec)})
                          </span>
                        ) : (
                          <span className="text-amber-300">
                            No voiceover file loaded yet
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={onOpenVoiceTab}
                        className="text-[10px] font-semibold text-indigo-300 hover:text-indigo-200 whitespace-nowrap shrink-0"
                      >
                        Open Voiceover →
                      </button>
                    </div>
                  )}

                  {/* Interactive Word Timestamps Preview for Selected Scene */}
                  {id === 'voice_sync' && activeScene?.word_timings && activeScene.word_timings.length > 0 && (
                    <div className="space-y-1">
                      <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                        Scene {selectedSceneIndex + 1} Word Timestamps (click to scrub)
                      </span>
                      <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto studio-scroll pr-1">
                        {activeScene.word_timings.map((wt, wi) => (
                          <button
                            key={`${wi}-${wt.start}`}
                            type="button"
                            onClick={() => onSeekGlobalTime(sceneStart + wt.start + 0.01)}
                            title={`${wt.start.toFixed(2)}s – ${wt.end.toFixed(2)}s`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950 hover:bg-indigo-600/40 border border-slate-800 hover:border-indigo-400/50 text-[10px] text-slate-200 transition"
                          >
                            <span>{wt.word}</span>
                            <span className="font-mono text-[9px] text-sky-300/90">
                              {wt.start.toFixed(1)}s
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Actions Taken Log */}
                  {rep.actionsTaken.length > 0 && (
                    <ul className="space-y-1 pt-1 border-t border-slate-800/70">
                      {rep.actionsTaken.slice(0, 6).map((act, ai) => (
                        <li
                          key={ai}
                          className="flex items-start gap-1.5 text-[11px] text-slate-300 leading-snug"
                        >
                          <CheckCircle2
                            className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Findings / Issues */}
                  {rep.issues.length > 0 && (
                    <div className="space-y-1">
                      {rep.issues.slice(0, 6).map((iss, ii) => (
                        <div
                          key={ii}
                          className={`flex items-start justify-between gap-2 text-[10.5px] rounded-md px-2 py-1 border ${
                            iss.severity === 'warn'
                              ? 'bg-amber-950/35 border-amber-800/50 text-amber-200'
                              : iss.severity === 'fix'
                                ? 'bg-indigo-950/35 border-indigo-800/50 text-indigo-200'
                                : 'bg-emerald-950/25 border-emerald-900/50 text-emerald-200'
                          }`}
                        >
                          <span className="flex items-start gap-1.5 min-w-0">
                            {iss.severity === 'warn' ? (
                              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
                            )}
                            <span>{iss.message}</span>
                          </span>
                          {iss.sceneIndex !== undefined && (
                            <button
                              type="button"
                              onClick={() => onJumpToScene(iss.sceneIndex!)}
                              className="text-[10px] underline shrink-0 opacity-90 hover:opacity-100"
                            >
                              Go
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
