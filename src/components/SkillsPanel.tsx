import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import type {
  ProjectData,
  SkillDefinition,
  TargetLanguage,
  VideoFormat,
} from '../types/studio';
import { DEFAULT_GENERATION_PROMPT, DURATION_PRESETS, TARGET_LANGUAGES } from '../utils/defaults';
import {
  analyzeUploadedSkillFiles,
  buildSrtCaptions,
  getSkillPacingNote,
  runPuppetcastQA,
} from '../utils/skills';
import { playSfxOneShot } from '../utils/sfxSynth';
import { formatTime } from '../utils/studioLogic';

interface SkillsPanelProps {
  skills: SkillDefinition[];
  activeSkillId: string;
  projectData: ProjectData;
  targetLanguage: TargetLanguage;
  targetDurationSec: number;
  customPrompt: string;
  sfxEnabled: boolean;
  onSelectSkill: (id: string) => void;
  onAddCustomSkill: (skill: SkillDefinition) => void;
  onDeleteCustomSkill: (id: string) => void;
  onTogglePaperGrain: (enabled: boolean) => void;
  onToggleFormat: (format: VideoFormat) => void;
  onToggleSfxEnabled: (enabled: boolean) => void;
  onChangeLanguage: (lang: TargetLanguage) => void;
  onChangeDuration: (sec: number) => void;
  onChangeCustomPrompt: (prompt: string) => void;
  onGenerateInstant: (
    topic: string,
    format: VideoFormat,
    durationSec: number,
    language: TargetLanguage,
    customPrompt?: string,
  ) => void;
  onOpenAIGenerator: (topic: string) => void;
  onJumpToScene: (index: number) => void;
}

export function SkillsPanel({
  skills,
  activeSkillId,
  projectData,
  targetLanguage,
  targetDurationSec,
  customPrompt,
  sfxEnabled,
  onSelectSkill,
  onAddCustomSkill,
  onDeleteCustomSkill,
  onTogglePaperGrain,
  onToggleFormat,
  onToggleSfxEnabled,
  onChangeLanguage,
  onChangeDuration,
  onChangeCustomPrompt,
  onGenerateInstant,
  onOpenAIGenerator,
  onJumpToScene,
}: SkillsPanelProps) {
  const activeSkill = useMemo(
    () => skills.find((s) => s.id === activeSkillId) || skills[0],
    [activeSkillId, skills],
  );

  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState<VideoFormat>(
    projectData.format || activeSkill?.defaultFormat || 'short',
  );
  const [expandedSegment, setExpandedSegment] = useState<number | null>(0);
  const [importStatus, setImportStatus] = useState<{ text: string; tone: 'ok' | 'err' | 'neutral' }>({
    text: '',
    tone: 'neutral',
  });
  const [showQA, setShowQA] = useState(false);

  const qa = useMemo(() => runPuppetcastQA(projectData), [projectData]);
  const pacingNote = activeSkill
    ? getSkillPacingNote(activeSkill, targetDurationSec, targetLanguage)
    : '';

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const readFiles: Array<{ name: string; content: string }> = [];
      for (const file of Array.from(fileList)) {
        if (file.size > 512_000) continue; // Guard against huge binaries
        const content = await file.text();
        readFiles.push({ name: file.name, content });
      }
      if (readFiles.length === 0) {
        setImportStatus({ text: 'No readable .md, .py, .json, or .txt files selected.', tone: 'err' });
        return;
      }
      const analyzed = analyzeUploadedSkillFiles(readFiles);
      onAddCustomSkill(analyzed);
      onSelectSkill(analyzed.id);
      setImportStatus({
        text: `Analyzed "${analyzed.name}" (${analyzed.segments.length} segments from ${readFiles.length} files).`,
        tone: 'ok',
      });
    } catch (err) {
      setImportStatus({ text: `Could not analyze files: ${(err as Error).message}`, tone: 'err' });
    }
  };

  const handleExportSrt = () => {
    const srt = buildSrtCaptions(projectData.scenes);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle = (projectData.title || 'captions').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `${safeTitle}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleInstantClick = () => {
    const clean = topic.trim() || 'The Night the Harbor Vanished';
    onGenerateInstant(clean, format, targetDurationSec, targetLanguage, customPrompt);
  };

  return (
    <div className="p-3.5 lg:p-4 space-y-5 text-sm">
      {/* 1. Skill Selector */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Active Skill
          </h3>
          <label className="cursor-pointer inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200 transition">
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span>Analyze Files</span>
            <input
              type="file"
              multiple
              accept=".md,.py,.json,.txt"
              className="hidden"
              onChange={(e) => {
                void handleImportFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="space-y-2" data-testid="skill-list">
          {skills.map((sk) => {
            const selected = sk.id === activeSkill?.id;
            return (
              <div
                key={sk.id}
                className={`rounded-xl border transition ${
                  selected
                    ? 'bg-indigo-950/55 border-indigo-500/80'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2 p-2.5">
                  <button
                    type="button"
                    data-testid={`skill-option-${sk.id}`}
                    aria-pressed={selected}
                    onClick={() => {
                      onSelectSkill(sk.id);
                      setFormat(sk.defaultFormat);
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-white">{sk.name}</span>
                      <span className="text-[10px] font-mono text-amber-300/90">
                        {sk.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                      {sk.description}
                    </p>
                  </button>
                  {!sk.builtIn && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomSkill(sk.id)}
                      aria-label={`Delete custom skill ${sk.name}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-950/60 transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {importStatus.text && (
          <p
            className={`text-[11px] ${
              importStatus.tone === 'ok'
                ? 'text-emerald-400'
                : importStatus.tone === 'err'
                  ? 'text-rose-400'
                  : 'text-slate-400'
            }`}
          >
            {importStatus.text}
          </p>
        )}
      </section>

      {/* 2. Generate Video From Topic With Selected Skill */}
      <section className="space-y-2.5 pt-3 border-t border-slate-800">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Generate Video From Topic
        </h3>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-3">
          <div>
            <label htmlFor="skillTopicInput" className="block text-[11px] text-slate-400 mb-1">
              Story Topic
            </label>
            <input
              id="skillTopicInput"
              data-testid="skill-topic-input"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={
                targetLanguage === 'si'
                  ? 'උදා: ගාලු කොටුවේ රහස් කතාව'
                  : activeSkill?.id === 'danuma_diagram'
                    ? 'e.g., How Submarines Navigate Without GPS'
                    : 'e.g., The 1900 Galveston Storm'
              }
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="block text-[11px] text-slate-400 mb-1">Format</span>
              <div className="grid grid-cols-2 gap-1">
                {(['short', 'long'] as const).map((fmt) => {
                  const active = format === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setFormat(fmt);
                        onToggleFormat(fmt);
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-mono font-semibold border transition ${
                        active
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {fmt === 'short' ? '9:16' : '16:9'}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label htmlFor="skillLangSelect" className="block text-[11px] text-slate-400 mb-1">
                Language
              </label>
              <select
                id="skillLangSelect"
                value={targetLanguage}
                onChange={(e) => onChangeLanguage(e.target.value as TargetLanguage)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {TARGET_LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Target Duration</span>
              <span className="font-mono tabular-nums text-indigo-300">
                {formatTime(targetDurationSec)}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {DURATION_PRESETS.map((p) => (
                <button
                  key={p.seconds}
                  type="button"
                  aria-pressed={targetDurationSec === p.seconds}
                  onClick={() => onChangeDuration(p.seconds)}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono border transition ${
                    targetDurationSec === p.seconds
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">{pacingNote}</p>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="skillCustomPromptInput" className="text-[11px] text-slate-400">
                Visual, Motion &amp; Caption Prompt
              </label>
              <button
                type="button"
                onClick={() => onChangeCustomPrompt(DEFAULT_GENERATION_PROMPT)}
                className="text-[10.5px] text-indigo-300 hover:text-indigo-200 transition"
              >
                Reset Default
              </button>
            </div>
            <textarea
              id="skillCustomPromptInput"
              data-testid="skill-custom-prompt-input"
              rows={3}
              value={customPrompt}
              onChange={(e) => onChangeCustomPrompt(e.target.value)}
              placeholder={DEFAULT_GENERATION_PROMPT}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-[11px] text-slate-200 leading-relaxed focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1.5 pt-1">
            <button
              type="button"
              data-testid="skill-generate-instant-btn"
              onClick={handleInstantClick}
              className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition"
            >
              <Wand2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Generate Video Now (Instant Local)</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAIGenerator(topic.trim())}
              className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Generate With AI Provider</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Visual Polish, Audio SFX & QA Tools */}
      <section className="space-y-2.5 pt-3 border-t border-slate-800">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Skill Polish &amp; QA Tools
        </h3>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-2.5">
          <div className="flex flex-wrap gap-3 text-xs text-slate-200">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(projectData.paper_grain)}
                onChange={(e) => onTogglePaperGrain(e.target.checked)}
                className="accent-indigo-500 w-3.5 h-3.5"
              />
              <span>Paper Grain</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={sfxEnabled}
                onChange={(e) => onToggleSfxEnabled(e.target.checked)}
                className="accent-indigo-500 w-3.5 h-3.5"
              />
              <span>Auto SFX on Play</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['whoosh', 'stamp', 'thunder', 'chime', 'pop'] as const).map((sfx) => (
              <button
                key={sfx}
                type="button"
                onClick={() => playSfxOneShot(sfx)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 transition"
              >
                <Volume2 className="w-3 h-3 text-amber-400" aria-hidden="true" />
                <span>{sfx}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              data-testid="skill-qa-btn"
              onClick={() => setShowQA((v) => !v)}
              className="min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-slate-200 transition"
            >
              {qa.issues.length === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              )}
              <span>Cue Check ({qa.issues.length})</span>
            </button>
            <button
              type="button"
              data-testid="skill-export-srt-btn"
              onClick={handleExportSrt}
              disabled={projectData.scenes.length === 0}
              className="min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-[11px] font-medium text-slate-200 transition"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>Export .srt</span>
            </button>
          </div>

          {showQA && (
            <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5 space-y-1.5 text-[11px]">
              <div className="font-mono text-slate-300">
                {qa.totalWords} words · est. {qa.estimatedSecAtWpm.toFixed(1)}s @ {projectData.wpm || 155} WPM
              </div>
              {qa.issues.length === 0 ? (
                <p className="text-emerald-400">All cues, shot lengths, and assets look clean.</p>
              ) : (
                <ul className="space-y-1">
                  {qa.issues.slice(0, 6).map((issue, idx) => (
                    <li key={`${issue.code}_${idx}`} className="flex items-start justify-between gap-2">
                      <span className={issue.severity === 'error' ? 'text-rose-300' : 'text-amber-300'}>
                        {issue.message}
                      </span>
                      {issue.sceneIndex !== undefined && (
                        <button
                          type="button"
                          onClick={() => onJumpToScene(issue.sceneIndex!)}
                          className="text-indigo-300 hover:underline shrink-0"
                        >
                          Jump
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 4. Analyzed Skill Segments Breakdown */}
      {activeSkill && (
        <section className="space-y-2 pt-3 border-t border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Analyzed Skill Segments
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {activeSkill.segments.length} segments
            </span>
          </div>

          <div className="space-y-1.5">
            {activeSkill.segments.map((seg, idx) => {
              const open = expandedSegment === idx;
              return (
                <div
                  key={`${seg.name}_${idx}`}
                  className="rounded-lg border border-slate-800 bg-slate-950/60 overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setExpandedSegment(open ? null : idx)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-slate-900/80 transition"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileCode2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-slate-200 truncate">
                        {seg.name}
                      </span>
                    </div>
                    {open ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  {open && (
                    <div className="px-3 pb-2.5 pt-1 border-t border-slate-800/70 space-y-1.5">
                      <p className="text-[11px] text-amber-300/80 font-mono">{seg.source}</p>
                      <p className="text-[11px] text-slate-300">{seg.summary}</p>
                      {seg.rules.length > 0 && (
                        <ul className="space-y-1 pl-3 list-disc text-[11px] text-slate-400">
                          {seg.rules.map((r, ri) => (
                            <li key={ri}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
