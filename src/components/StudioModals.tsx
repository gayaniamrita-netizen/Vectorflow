import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  FolderPlus,
  Music,
  Palette,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  AIProvider,
  AISettings,
  ElevenLabsVoiceOption,
  GeminiModelOption,
  ProjectData,
  SkillDefinition,
  StyleConfig,
  VideoFormat,
  VoiceoverProvider,
  VoiceoverSettings,
} from '../types/studio';
import {
  DEFAULT_GEMINI_MODELS,
  DEFAULT_GENERATION_PROMPT,
  DEFAULT_PROJECT,
  DEFAULT_STYLE,
  DURATION_PRESETS,
  ELEVENLABS_PRESET_VOICES,
  ELEVENLABS_TTS_MODELS,
  GEMINI_TTS_MODELS,
  GEMINI_TTS_VOICES,
  OPENAI_TTS_VOICES,
  STORAGE_KEYS,
  TARGET_LANGUAGES,
} from '../utils/defaults';
import {
  computeDurationPacing,
  copyTextToClipboard,
  extractJsonFromAIResponse,
  formatTime,
  loadJsonStorage,
  normalizeStyle,
  parseElevenLabsVoicesList,
  parseGeminiModelsList,
  saveJsonStorage,
} from '../utils/studioLogic';
import { buildSkillAIPrompt } from '../utils/skills';
import { PWAInstallButton } from './PWAInstallButton';

interface StyleModalProps {
  open: boolean;
  styleConfig: StyleConfig;
  onClose: () => void;
  onApply: (next: StyleConfig) => void;
}

export function StyleJsonModal({ open, styleConfig, onClose, onApply }: StyleModalProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setText(JSON.stringify(styleConfig, null, 2));
      setError('');
    }
  }, [open, styleConfig]);

  if (!open) return null;

  let previewStyle = styleConfig;
  try {
    previewStyle = normalizeStyle(JSON.parse(text));
  } catch {
    // Keep last valid style for swatches while editing
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setText(await file.text());
    setError('');
    e.target.value = '';
  };

  const handleApply = () => {
    try {
      const parsed = JSON.parse(text);
      onApply(normalizeStyle(parsed));
      onClose();
    } catch (err) {
      setError(`Invalid JSON: ${(err as Error).message}`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Locked Style JSON"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Locked Style JSON</h2>
            <p className="text-xs text-slate-400">
              Palette, aspect ratio, FPS, typography, stroke width, and caption pill.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Style JSON dialog"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto studio-scroll space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" aria-label="Color palette preview">
              {Object.entries(previewStyle.palette).map(([key, hex]) => (
                <div
                  key={key}
                  title={`${key}: ${hex}`}
                  className="w-5 h-5 rounded-md border border-white/20"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload JSON</span>
                <input type="file" accept=".json,application/json" onChange={handleFile} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => {
                  setText(JSON.stringify(DEFAULT_STYLE, null, 2));
                  setError('');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-amber-300 transition"
              >
                Reset Default
              </button>
            </div>
          </div>

          <textarea
            aria-label="Style JSON editor"
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full h-72 sm:h-80 bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-xs text-emerald-300 focus:outline-none focus:border-indigo-500"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <div className="p-4 border-t border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
          >
            Save &amp; Lock Style
          </button>
        </div>
      </div>
    </div>
  );
}

interface ProjectModalProps {
  open: boolean;
  projectData: ProjectData;
  onClose: () => void;
  onApply: (rawObj: unknown) => void;
}

export function ProjectJsonModal({ open, projectData, onClose, onApply }: ProjectModalProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setText(JSON.stringify(projectData, null, 2));
      setError('');
    }
  }, [open, projectData]);

  if (!open) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setText(await file.text());
    setError('');
    e.target.value = '';
  };

  const handleApply = () => {
    try {
      const parsed = JSON.parse(text);
      onApply(parsed);
      onClose();
    } catch (err) {
      setError(`Invalid JSON: ${(err as Error).message}`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Project Scenes and Assets JSON"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Project Scenes &amp; Assets JSON</h2>
            <p className="text-xs text-slate-400">
              Paste or upload your assets dictionary and timed scenes array.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Project JSON dialog"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto studio-scroll space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload JSON</span>
              <input type="file" accept=".json,application/json" onChange={handleFile} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => {
                setText(JSON.stringify(DEFAULT_PROJECT, null, 2));
                setError('');
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-indigo-300 transition"
            >
              Load Demo Project
            </button>
          </div>

          <textarea
            aria-label="Project JSON editor"
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full h-72 sm:h-80 bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-xs text-sky-300 focus:outline-none focus:border-indigo-500"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <div className="p-4 border-t border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
          >
            Load Project
          </button>
        </div>
      </div>
    </div>
  );
}

interface AIGeneratorModalProps {
  open: boolean;
  styleConfig: StyleConfig;
  aiSettings: AISettings;
  voiceoverSettings: VoiceoverSettings;
  skills: SkillDefinition[];
  activeSkillId: string;
  initialTopic?: string;
  videoFormat: VideoFormat;
  onSelectSkill: (id: string) => void;
  onUpdateSettings: (patch: Partial<AISettings>) => void;
  onUpdateVoiceoverSettings: (patch: Partial<VoiceoverSettings>) => void;
  onLoadProject: (rawObj: unknown) => void;
  onClose: () => void;
}

const PROVIDERS: ReadonlyArray<{ id: AIProvider; title: string; subtitle: string }> = [
  { id: 'ollama', title: 'Local Ollama', subtitle: 'Free · Private' },
  { id: 'gemini', title: 'Google Gemini', subtitle: 'Direct REST API' },
  { id: 'openai', title: 'OpenAI-Compatible', subtitle: 'Groq · OpenRouter · LM Studio' },
  { id: 'manual', title: 'Manual / Zero-API', subtitle: 'Copy prompt & paste JSON' },
];

export function AIGeneratorModal({
  open,
  styleConfig,
  aiSettings,
  voiceoverSettings,
  skills,
  activeSkillId,
  initialTopic = '',
  videoFormat,
  onSelectSkill,
  onUpdateSettings,
  onUpdateVoiceoverSettings,
  onLoadProject,
  onClose,
}: AIGeneratorModalProps) {
  const [topic, setTopic] = useState(initialTopic);
  const [manualJson, setManualJson] = useState('');
  const activeSkill = skills.find((s) => s.id === activeSkillId) || skills[0];

  useEffect(() => {
    if (open && initialTopic) {
      setTopic(initialTopic);
    }
  }, [open, initialTopic]);
  const duration = Math.max(10, Math.min(600, Math.round(Number(aiSettings.targetDurationSec) || 60)));
  const setDuration = (sec: number) => {
    const clean = Math.max(10, Math.min(600, Math.round(Number(sec) || 60)));
    onUpdateSettings({ targetDurationSec: clean });
  };
  const pacing = computeDurationPacing(duration, aiSettings.targetLanguage || 'en');
  const [status, setStatus] = useState<{ text: string; tone: 'neutral' | 'ok' | 'err' | 'busy' }>({
    text: '',
    tone: 'neutral',
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [geminiModels, setGeminiModels] = useState<GeminiModelOption[]>(() => {
    const cached = loadJsonStorage<GeminiModelOption[]>(STORAGE_KEYS.GEMINI_MODELS, []);
    return Array.isArray(cached) && cached.length > 0 ? cached : [...DEFAULT_GEMINI_MODELS];
  });
  const [geminiModelsSource, setGeminiModelsSource] = useState<'default' | 'live'>(() => {
    const cached = loadJsonStorage<GeminiModelOption[]>(STORAGE_KEYS.GEMINI_MODELS, []);
    return Array.isArray(cached) && cached.length > 0 ? 'live' : 'default';
  });
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelsStatus, setModelsStatus] = useState<{ text: string; tone: 'neutral' | 'ok' | 'err' }>({
    text: '',
    tone: 'neutral',
  });
  const [customGeminiModel, setCustomGeminiModel] = useState(false);
  const [elevenlabsVoices, setElevenlabsVoices] = useState<ElevenLabsVoiceOption[]>(() => {
    const cached = loadJsonStorage<ElevenLabsVoiceOption[]>(STORAGE_KEYS.ELEVENLABS_VOICES, []);
    return Array.isArray(cached) && cached.length > 0 ? cached : [...ELEVENLABS_PRESET_VOICES];
  });
  const [elevenlabsVoicesSource, setElevenlabsVoicesSource] = useState<'preset' | 'live'>(() => {
    const cached = loadJsonStorage<ElevenLabsVoiceOption[]>(STORAGE_KEYS.ELEVENLABS_VOICES, []);
    return Array.isArray(cached) && cached.length > 0 ? 'live' : 'preset';
  });
  const [isLoadingElVoices, setIsLoadingElVoices] = useState(false);
  const [elVoicesStatus, setElVoicesStatus] = useState<{
    text: string;
    tone: 'neutral' | 'ok' | 'err';
  }>({ text: '', tone: 'neutral' });

  if (!open) return null;

  const handleFetchElevenLabsVoices = async () => {
    const key = (voiceoverSettings.elevenlabsKey || '').trim();
    if (!key) {
      setElVoicesStatus({
        text: 'Enter your ElevenLabs API key first to load your account voices.',
        tone: 'err',
      });
      return;
    }

    setIsLoadingElVoices(true);
    setElVoicesStatus({ text: 'Loading voices from your ElevenLabs account...', tone: 'neutral' });

    try {
      const res = await fetch('https://api.elevenlabs.io/v1/voices', {
        method: 'GET',
        headers: { 'xi-api-key': key },
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          throw new Error('Invalid API key or missing voices_read permission.');
        }
        throw new Error(`HTTP ${res.status} while fetching voices.`);
      }
      const data = (await res.json()) as { voices?: unknown };
      const parsed = parseElevenLabsVoicesList(data.voices);
      if (parsed.length === 0) {
        throw new Error('No voices were returned for this API key.');
      }

      setElevenlabsVoices(parsed);
      setElevenlabsVoicesSource('live');
      saveJsonStorage(STORAGE_KEYS.ELEVENLABS_VOICES, parsed);

      const currentMatch = parsed.find((v) => v.id === voiceoverSettings.elevenlabsVoiceId);
      if (currentMatch) {
        onUpdateVoiceoverSettings({ elevenlabsVoiceName: currentMatch.label });
      } else {
        onUpdateVoiceoverSettings({
          elevenlabsVoiceId: parsed[0].id,
          elevenlabsVoiceName: parsed[0].label,
        });
      }

      setElVoicesStatus({
        text: `Loaded ${parsed.length} voices from your ElevenLabs account (cached offline).`,
        tone: 'ok',
      });
    } catch (err) {
      setElVoicesStatus({
        text: `Could not load voices: ${(err as Error).message}`,
        tone: 'err',
      });
    } finally {
      setIsLoadingElVoices(false);
    }
  };

  const handleFetchGeminiModels = async () => {
    const key = aiSettings.geminiKey.trim();
    if (!key) {
      setModelsStatus({
        text: 'Enter your Gemini API key first to load all available models.',
        tone: 'err',
      });
      return;
    }

    setIsLoadingModels(true);
    setModelsStatus({ text: 'Loading models from your Gemini API key...', tone: 'neutral' });

    try {
      const collected: unknown[] = [];
      let pageToken = '';
      let safety = 0;

      do {
        const params = new URLSearchParams({ key, pageSize: '200' });
        if (pageToken) params.set('pageToken', pageToken);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?${params.toString()}`,
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${await res.text()}`);
        }
        const data = (await res.json()) as {
          models?: unknown[];
          nextPageToken?: string;
        };
        if (Array.isArray(data.models)) {
          collected.push(...data.models);
        }
        pageToken = data.nextPageToken || '';
        safety += 1;
      } while (pageToken && safety < 5);

      const parsed = parseGeminiModelsList(collected);
      if (parsed.length === 0) {
        throw new Error('No generateContent-compatible models were returned for this API key.');
      }

      setGeminiModels(parsed);
      setGeminiModelsSource('live');
      setCustomGeminiModel(false);
      saveJsonStorage(STORAGE_KEYS.GEMINI_MODELS, parsed);

      if (!parsed.some((m) => m.id === aiSettings.geminiModel)) {
        onUpdateSettings({ geminiModel: parsed[0].id });
      }

      setModelsStatus({
        text: `Loaded ${parsed.length} models from your API key (cached offline).`,
        tone: 'ok',
      });
    } catch (err) {
      setModelsStatus({
        text: `Could not load models: ${(err as Error).message}`,
        tone: 'err',
      });
    } finally {
      setIsLoadingModels(false);
    }
  };

  const handleCopyPrompt = async () => {
    const cleanTopic = topic.trim() || 'How Solar Panels Work';
    const dur = Math.max(10, Number(duration) || 45);
    const { systemPrompt, userPrompt } = buildSkillAIPrompt(
      activeSkill,
      styleConfig,
      cleanTopic,
      videoFormat,
      dur,
      aiSettings.targetLanguage || 'en',
      aiSettings.customPrompt ?? DEFAULT_GENERATION_PROMPT,
    );
    const copied = await copyTextToClipboard(`${systemPrompt}\n\nUSER REQUEST:\n${userPrompt}`);
    setStatus(
      copied
        ? { text: `Prompt copied (${activeSkill.name}). Paste it into any AI chat, then paste the JSON below.`, tone: 'ok' }
        : { text: 'Clipboard blocked. Please copy manually or allow clipboard permissions.', tone: 'err' },
    );
  };

  const handleGenerate = async () => {
    const cleanTopic = topic.trim();
    const dur = Math.max(10, Number(duration) || 45);
    if (!cleanTopic) {
      setStatus({ text: 'Please enter a video topic first.', tone: 'err' });
      return;
    }

    if (aiSettings.provider === 'manual') {
      await handleCopyPrompt();
      return;
    }

    const { systemPrompt, userPrompt } = buildSkillAIPrompt(
      activeSkill,
      styleConfig,
      cleanTopic,
      videoFormat,
      dur,
      aiSettings.targetLanguage || 'en',
      aiSettings.customPrompt ?? DEFAULT_GENERATION_PROMPT,
    );
    setIsGenerating(true);
    setStatus({ text: `Calling ${aiSettings.provider}...`, tone: 'busy' });

    try {
      let rawText = '';
      if (aiSettings.provider === 'ollama') {
        const base = aiSettings.ollamaUrl.replace(/\/+$/, '');
        const res = await fetch(`${base}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: aiSettings.ollamaModel || 'llama3.2',
            stream: false,
            format: 'json',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!res.ok) throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
        const data = (await res.json()) as { message?: { content?: string }; response?: string };
        rawText = data.message?.content || data.response || '';
      } else if (aiSettings.provider === 'gemini') {
        if (!aiSettings.geminiKey) throw new Error('Please enter your Gemini API key.');
        const model = aiSettings.geminiModel || 'gemini-helium';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(aiSettings.geminiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        });
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      } else {
        const base = aiSettings.openaiUrl.replace(/\/+$/, '');
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (aiSettings.openaiKey) headers.Authorization = `Bearer ${aiSettings.openaiKey}`;

        const payload: Record<string, unknown> = {
          model: aiSettings.openaiModel || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
        };

        let res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        if (!res.ok && res.status === 400) {
          delete payload.response_format;
          res = await fetch(`${base}/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
          });
        }
        if (!res.ok) throw new Error(`API HTTP ${res.status}: ${await res.text()}`);
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        rawText = data.choices?.[0]?.message?.content || '';
      }

      const parsedJson = extractJsonFromAIResponse(rawText);
      setManualJson(JSON.stringify(parsedJson, null, 2));
      onLoadProject(parsedJson);
      setStatus({ text: 'Generated and loaded into editor.', tone: 'ok' });
      onClose();
    } catch (err) {
      setStatus({ text: `Error: ${(err as Error).message}`, tone: 'err' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleImportManual = () => {
    try {
      const parsed = extractJsonFromAIResponse(manualJson);
      onLoadProject(parsed);
      onClose();
    } catch (err) {
      setStatus({ text: `Invalid pasted JSON: ${(err as Error).message}`, tone: 'err' });
    }
  };

  const toneClass =
    status.tone === 'ok'
      ? 'text-emerald-400'
      : status.tone === 'err'
        ? 'text-rose-400'
        : status.tone === 'busy'
          ? 'text-indigo-300'
          : 'text-slate-400';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Scene and SVG Generator"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">AI Scene &amp; Vector Generator</h2>
            <p className="text-xs text-slate-400">
              All API keys and settings stay strictly in your browser local storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Generator dialog"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto studio-scroll space-y-5">
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2">1. Select Provider</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PROVIDERS.map((p) => {
                const selected = aiSettings.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onUpdateSettings({ provider: p.id })}
                    className={`px-3 py-2.5 rounded-xl border text-left transition ${
                      selected
                        ? 'bg-indigo-950/70 border-indigo-500 ring-1 ring-indigo-500'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{p.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{p.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5">
            {aiSettings.provider === 'ollama' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ollamaUrl" className="block text-[11px] text-slate-400 mb-1">
                    Ollama Base URL
                  </label>
                  <input
                    id="ollamaUrl"
                    type="text"
                    value={aiSettings.ollamaUrl}
                    onChange={(e) => onUpdateSettings({ ollamaUrl: e.target.value.trim() })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label htmlFor="ollamaModel" className="block text-[11px] text-slate-400 mb-1">
                    Model Name
                  </label>
                  <input
                    id="ollamaModel"
                    type="text"
                    value={aiSettings.ollamaModel}
                    onChange={(e) => onUpdateSettings({ ollamaModel: e.target.value.trim() })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <p className="sm:col-span-2 text-[11px] text-slate-400">
                  Tip: When hosted on Netlify HTTPS, start Ollama with{' '}
                  <code className="font-mono text-amber-300">OLLAMA_ORIGINS=*</code>.
                </p>
              </div>
            )}

            {aiSettings.provider === 'gemini' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="geminiKey" className="block text-[11px] text-slate-400 mb-1">
                      Gemini API Key (saved locally)
                    </label>
                    <input
                      id="geminiKey"
                      type="password"
                      placeholder="AIza..."
                      value={aiSettings.geminiKey}
                      onChange={(e) => onUpdateSettings({ geminiKey: e.target.value.trim() })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor="geminiModel" className="block text-[11px] text-slate-400">
                        Model{' '}
                        <span className="text-slate-500">
                          ({geminiModels.length} {geminiModelsSource === 'live' ? 'from key' : 'built-in'})
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setCustomGeminiModel((v) => !v)}
                        className="text-[11px] text-indigo-300 hover:text-indigo-200 transition"
                      >
                        {customGeminiModel ? 'Use list' : 'Custom ID'}
                      </button>
                    </div>
                    {customGeminiModel ? (
                      <input
                        id="geminiModel"
                        type="text"
                        placeholder="e.g., gemini-helium"
                        value={aiSettings.geminiModel}
                        onChange={(e) => onUpdateSettings({ geminiModel: e.target.value.trim() })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                      />
                    ) : (
                      <select
                        id="geminiModel"
                        value={aiSettings.geminiModel}
                        onChange={(e) => onUpdateSettings({ geminiModel: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                      >
                        {!geminiModels.some((m) => m.id === aiSettings.geminiModel) &&
                          aiSettings.geminiModel && (
                            <option value={aiSettings.geminiModel}>
                              {aiSettings.geminiModel} (Current selection)
                            </option>
                          )}
                        {geminiModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isLoadingModels}
                      onClick={() => void handleFetchGeminiModels()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-xs font-medium text-slate-100 transition whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isLoadingModels ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{isLoadingModels ? 'Loading...' : 'Load All Models From Key'}</span>
                    </button>
                    {geminiModelsSource === 'live' && (
                      <button
                        type="button"
                        onClick={() => {
                          setGeminiModels([...DEFAULT_GEMINI_MODELS]);
                          setGeminiModelsSource('default');
                          saveJsonStorage(STORAGE_KEYS.GEMINI_MODELS, []);
                          setModelsStatus({
                            text: 'Reset to built-in Gemini model list.',
                            tone: 'neutral',
                          });
                        }}
                        className="text-[11px] text-slate-400 hover:text-slate-200 transition"
                      >
                        Reset list
                      </button>
                    )}
                  </div>
                  {modelsStatus.text && (
                    <p
                      className={`text-[11px] ${
                        modelsStatus.tone === 'ok'
                          ? 'text-emerald-400'
                          : modelsStatus.tone === 'err'
                            ? 'text-rose-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {modelsStatus.text}
                    </p>
                  )}
                </div>
              </div>
            )}

            {aiSettings.provider === 'openai' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="openaiUrl" className="block text-[11px] text-slate-400 mb-1">
                    Base URL
                  </label>
                  <input
                    id="openaiUrl"
                    type="text"
                    value={aiSettings.openaiUrl}
                    onChange={(e) => onUpdateSettings({ openaiUrl: e.target.value.trim() })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label htmlFor="openaiKey" className="block text-[11px] text-slate-400 mb-1">
                    API Key
                  </label>
                  <input
                    id="openaiKey"
                    type="password"
                    placeholder="sk-..."
                    value={aiSettings.openaiKey}
                    onChange={(e) => onUpdateSettings({ openaiKey: e.target.value.trim() })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label htmlFor="openaiModel" className="block text-[11px] text-slate-400 mb-1">
                    Model Name
                  </label>
                  <input
                    id="openaiModel"
                    type="text"
                    value={aiSettings.openaiModel}
                    onChange={(e) => onUpdateSettings({ openaiModel: e.target.value.trim() })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            {aiSettings.provider === 'manual' && (
              <div className="text-xs text-slate-300 space-y-1">
                <p className="font-semibold text-emerald-300">Zero-API Clipboard Mode Active</p>
                <p className="text-slate-400">
                  Enter your topic and duration, click Copy Prompt, paste it into any AI chat, and paste the JSON result below.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-300">2. Generate Story From Topic</div>
              <div className="flex items-center gap-1.5">
                <label htmlFor="aiSkillSelect" className="text-[11px] text-slate-400">
                  Skill:
                </label>
                <select
                  id="aiSkillSelect"
                  value={activeSkillId}
                  onChange={(e) => onSelectSkill(e.target.value)}
                  className="bg-slate-950 border border-indigo-500/60 rounded-lg px-2 py-1 text-[11px] font-medium text-indigo-200 focus:outline-none focus:border-indigo-400"
                >
                  {skills.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
              <div className="sm:col-span-4">
                <label htmlFor="aiTopicInput" className="block text-[11px] text-slate-400 mb-1">
                  Story Topic or Concept
                </label>
                <input
                  id="aiTopicInput"
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={
                    aiSettings.targetLanguage === 'si'
                      ? 'උදා: උමං මාර්ග ඉංජිනේරු මිනුම්කරණය'
                      : 'e.g., How Two Tunnel Crews Meet Millimeters Apart'
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="aiLanguageSelect" className="block text-[11px] text-slate-400 mb-1">
                  Target Language
                </label>
                <select
                  id="aiLanguageSelect"
                  value={aiSettings.targetLanguage || 'en'}
                  onChange={(e) =>
                    onUpdateSettings({ targetLanguage: e.target.value as 'en' | 'si' })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="aiDurationInput" className="text-[11px] font-medium text-slate-300">
                  Target Video Duration
                </label>
                <span className="text-[11px] font-mono tabular-nums text-indigo-300">
                  {formatTime(duration)} ({duration}s)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {DURATION_PRESETS.map((preset) => {
                  const active = duration === preset.seconds;
                  return (
                    <button
                      key={preset.seconds}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDuration(preset.seconds)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition ${
                        active
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <div className="flex items-center gap-1.5 ml-auto">
                  <span className="text-[11px] text-slate-400">Custom</span>
                  <input
                    id="aiDurationInput"
                    type="number"
                    min={10}
                    max={600}
                    step={5}
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value) || 60)}
                    className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-[11px] text-slate-400">sec</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-400">
                Story pacing: <span className="text-slate-200 font-medium">{pacing.minScenes}–{pacing.maxScenes} visual beats</span>
                {' · '}
                <span className="text-slate-200 font-medium">~{pacing.totalWords} spoken words</span>
                {' · '}
                <span className="text-slate-200 font-medium">~{pacing.avgSceneSec}s avg / beat</span>
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="aiCustomPromptInput" className="text-[11px] text-slate-400">
                  Visual, Motion &amp; Caption Prompt
                </label>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ customPrompt: DEFAULT_GENERATION_PROMPT })}
                  className="text-[11px] text-indigo-300 hover:text-indigo-200 transition"
                >
                  Reset Default
                </button>
              </div>
              <textarea
                id="aiCustomPromptInput"
                data-testid="ai-custom-prompt-input"
                rows={3}
                value={aiSettings.customPrompt ?? DEFAULT_GENERATION_PROMPT}
                onChange={(e) => onUpdateSettings({ customPrompt: e.target.value })}
                placeholder={DEFAULT_GENERATION_PROMPT}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 leading-relaxed focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isGenerating}
                onClick={handleGenerate}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white transition"
              >
                {isGenerating ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {aiSettings.provider === 'manual'
                    ? 'Copy Prompt to Clipboard'
                    : 'Generate Scenes & SVGs'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy Prompt Only</span>
              </button>
            </div>
            {status.text && <p className={`text-xs ${toneClass}`}>{status.text}</p>}
          </div>

          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-300">
                3. Optional Voiceover API (TTS)
              </div>
              <span className="text-[11px] text-slate-500">
                Saved in browser local storage
              </span>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-3">
              <div>
                <label htmlFor="voProviderSelect" className="block text-[11px] text-slate-400 mb-1">
                  Voiceover Provider
                </label>
                <select
                  id="voProviderSelect"
                  value={voiceoverSettings.provider}
                  onChange={(e) =>
                    onUpdateVoiceoverSettings({ provider: e.target.value as VoiceoverProvider })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="browser">Browser Speech Only (Zero-API / Offline)</option>
                  <option value="gemini_tts">Gemini TTS (v1beta/interactions)</option>
                  <option value="elevenlabs">ElevenLabs TTS (API Key)</option>
                  <option value="openai_tts">OpenAI-Compatible Speech (/audio/speech)</option>
                </select>
              </div>

              {voiceoverSettings.provider === 'gemini_tts' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="geminiTtsModel" className="block text-[11px] text-slate-400 mb-1">
                      TTS Model
                    </label>
                    <select
                      id="geminiTtsModel"
                      value={voiceoverSettings.geminiTtsModel}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ geminiTtsModel: e.target.value })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      {GEMINI_TTS_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="geminiTtsVoice" className="block text-[11px] text-slate-400 mb-1">
                      Voice
                    </label>
                    <select
                      id="geminiTtsVoice"
                      value={voiceoverSettings.geminiTtsVoice}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ geminiTtsVoice: e.target.value })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      {GEMINI_TTS_VOICES.map((voice) => (
                        <option key={voice} value={voice}>
                          {voice}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="geminiTtsKey" className="block text-[11px] text-slate-400 mb-1">
                      TTS API Key (optional)
                    </label>
                    <input
                      id="geminiTtsKey"
                      type="password"
                      placeholder="Reuses Gemini API key above if left blank"
                      value={voiceoverSettings.geminiTtsKey}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ geminiTtsKey: e.target.value.trim() })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              )}

              {voiceoverSettings.provider === 'openai_tts' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="openaiTtsUrl" className="block text-[11px] text-slate-400 mb-1">
                      Speech Base URL
                    </label>
                    <input
                      id="openaiTtsUrl"
                      type="text"
                      value={voiceoverSettings.openaiTtsUrl}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ openaiTtsUrl: e.target.value.trim() })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="openaiTtsKey" className="block text-[11px] text-slate-400 mb-1">
                      TTS API Key (optional)
                    </label>
                    <input
                      id="openaiTtsKey"
                      type="password"
                      placeholder="Reuses OpenAI key if blank"
                      value={voiceoverSettings.openaiTtsKey}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ openaiTtsKey: e.target.value.trim() })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="openaiTtsModel" className="block text-[11px] text-slate-400 mb-1">
                      Model
                    </label>
                    <input
                      id="openaiTtsModel"
                      type="text"
                      value={voiceoverSettings.openaiTtsModel}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ openaiTtsModel: e.target.value.trim() })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="openaiTtsVoice" className="block text-[11px] text-slate-400 mb-1">
                      Voice
                    </label>
                    <select
                      id="openaiTtsVoice"
                      value={voiceoverSettings.openaiTtsVoice}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ openaiTtsVoice: e.target.value })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      {OPENAI_TTS_VOICES.map((voice) => (
                        <option key={voice} value={voice}>
                          {voice}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {voiceoverSettings.provider === 'elevenlabs' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="elevenlabsKey" className="block text-[11px] text-slate-400 mb-1">
                      ElevenLabs API Key (xi-api-key)
                    </label>
                    <input
                      id="elevenlabsKey"
                      data-testid="elevenlabs-api-key-input"
                      type="password"
                      placeholder="sk_... (saved locally in browser)"
                      value={voiceoverSettings.elevenlabsKey}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ elevenlabsKey: e.target.value.trim() })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="elevenlabsModel" className="block text-[11px] text-slate-400 mb-1">
                      Model
                    </label>
                    <select
                      id="elevenlabsModel"
                      data-testid="elevenlabs-model-select"
                      value={voiceoverSettings.elevenlabsModel}
                      onChange={(e) =>
                        onUpdateVoiceoverSettings({ elevenlabsModel: e.target.value })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      {ELEVENLABS_TTS_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor="elevenlabsVoice" className="text-[11px] text-slate-400">
                        Voice ({elevenlabsVoicesSource === 'live' ? 'Account' : 'Presets'})
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleFetchElevenLabsVoices()}
                        disabled={isLoadingElVoices}
                        data-testid="elevenlabs-fetch-voices-btn"
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-indigo-300 hover:text-indigo-200 disabled:opacity-50 transition"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isLoadingElVoices ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{isLoadingElVoices ? 'Loading...' : 'Fetch Voices'}</span>
                      </button>
                    </div>
                    <select
                      id="elevenlabsVoice"
                      data-testid="elevenlabs-voice-select"
                      value={
                        elevenlabsVoices.some((v) => v.id === voiceoverSettings.elevenlabsVoiceId)
                          ? voiceoverSettings.elevenlabsVoiceId
                          : '__custom__'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') return;
                        const match = elevenlabsVoices.find((v) => v.id === val);
                        onUpdateVoiceoverSettings({
                          elevenlabsVoiceId: val,
                          elevenlabsVoiceName: match ? match.label : val,
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      {elevenlabsVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                      {!elevenlabsVoices.some((v) => v.id === voiceoverSettings.elevenlabsVoiceId) && (
                        <option value="__custom__">
                          Custom ID ({voiceoverSettings.elevenlabsVoiceId || 'unset'})
                        </option>
                      )}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="elevenlabsVoiceId" className="block text-[11px] text-slate-400 mb-1">
                      Voice ID (select above or paste any custom/cloned ID)
                    </label>
                    <input
                      id="elevenlabsVoiceId"
                      data-testid="elevenlabs-voice-id-input"
                      type="text"
                      placeholder="e.g. JBFqnCBsd6RMkjVDRZzb"
                      value={voiceoverSettings.elevenlabsVoiceId}
                      onChange={(e) => {
                        const id = e.target.value.trim();
                        const match = elevenlabsVoices.find((v) => v.id === id);
                        onUpdateVoiceoverSettings({
                          elevenlabsVoiceId: id,
                          elevenlabsVoiceName: match ? match.label : id || 'Custom Voice',
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  {elVoicesStatus.text && (
                    <p
                      className={`sm:col-span-2 text-[11px] ${
                        elVoicesStatus.tone === 'ok'
                          ? 'text-emerald-400'
                          : elVoicesStatus.tone === 'err'
                            ? 'text-rose-400'
                            : 'text-indigo-300'
                      }`}
                    >
                      {elVoicesStatus.text}
                    </p>
                  )}
                  <p className="sm:col-span-2 text-[11px] text-slate-400">
                    Calls ElevenLabs directly from your browser using MP3 output and applies the Voiceover panel speed slider (clamped 0.7×–1.2×).
                  </p>
                </div>
              )}

              {voiceoverSettings.provider === 'browser' && (
                <p className="text-[11px] text-slate-400">
                  Local browser speech synthesis and manual audio uploads (.mp3, .wav, .ogg, .m4a) stay 100% usable with zero API keys.
                </p>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="manualJsonArea" className="text-xs font-semibold text-slate-300">
                4. Paste AI JSON Response
              </label>
              <button
                type="button"
                onClick={handleImportManual}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Load JSON</span>
              </button>
            </div>
            <textarea
              id="manualJsonArea"
              value={manualJson}
              onChange={(e) => setManualJson(e.target.value)}
              placeholder='Paste JSON here: { "assets": {...}, "scenes": [...] }'
              className="w-full h-32 bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-xs text-sky-300 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4">
        <div>
          <h2 className="text-base font-bold text-white">{title}</h2>
          <p className="text-sm text-slate-300 mt-1.5">{message}</p>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-white transition ${
              destructive ? 'bg-rose-600 hover:bg-rose-500' : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface MobileMenuSheetProps {
  open: boolean;
  audioFileName: string;
  aiProvider: AIProvider;
  onClose: () => void;
  onOpenStyle: () => void;
  onOpenProject: () => void;
  onNewProject: () => void;
  onOpenAI: () => void;
  onUploadAudio: (file: File) => void;
  onClearAudio: () => void;
  onDownloadStyle: () => void;
  onDownloadProject: () => void;
}

export function MobileMenuSheet({
  open,
  audioFileName,
  aiProvider,
  onClose,
  onOpenStyle,
  onOpenProject,
  onNewProject,
  onOpenAI,
  onUploadAudio,
  onClearAudio,
  onDownloadStyle,
  onDownloadProject,
}: MobileMenuSheetProps) {
  if (!open) return null;

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio tools and export menu"
      className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full rounded-t-3xl border-t border-slate-700 bg-slate-900 p-4 pb-safe max-h-[82vh] overflow-y-auto studio-scroll space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-slate-700 mx-auto mb-1" aria-hidden="true" />
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white">Studio Tools</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio tools menu"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => run(onOpenStyle)}
            className="min-h-[48px] flex items-center gap-2 px-3 rounded-xl border border-slate-700 bg-slate-800/80 text-xs font-medium text-slate-100"
          >
            <Palette className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>Style JSON</span>
          </button>
          <button
            type="button"
            onClick={() => run(onOpenProject)}
            className="min-h-[48px] flex items-center gap-2 px-3 rounded-xl border border-slate-700 bg-slate-800/80 text-xs font-medium text-slate-100"
          >
            <FileJson className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
            <span>Project JSON</span>
          </button>
          <button
            type="button"
            onClick={() => run(onNewProject)}
            className="min-h-[48px] flex items-center gap-2 px-3 rounded-xl border border-slate-700 bg-slate-800/80 text-xs font-medium text-emerald-300"
          >
            <FolderPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>New Project</span>
          </button>
          <button
            type="button"
            onClick={() => run(onOpenAI)}
            className="min-h-[48px] flex items-center gap-2 px-3 rounded-xl bg-indigo-600 text-xs font-semibold text-white"
          >
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">AI ({aiProvider})</span>
          </button>
        </div>

        <div className="pt-2 border-t border-slate-800 space-y-2">
          <div className="flex items-center gap-2">
            <label className="flex-1 min-h-[44px] cursor-pointer flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200">
              <Music className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{audioFileName || 'Upload Audio Track'}</span>
              <input
                type="file"
                accept=".mp3,.wav,.ogg,.m4a,audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadAudio(file);
                    onClose();
                  }
                  e.target.value = '';
                }}
              />
            </label>
            {audioFileName && (
              <button
                type="button"
                onClick={() => {
                  onClearAudio();
                  onClose();
                }}
                aria-label="Remove uploaded audio"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-rose-400"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => run(onDownloadStyle)}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 text-xs text-slate-200"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Style</span>
            </button>
            <button
              type="button"
              onClick={() => run(onDownloadProject)}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 text-xs text-slate-200"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Project</span>
            </button>
          </div>

          <PWAInstallButton fullWidth />
        </div>
      </div>
    </div>
  );
}

interface ExportOverlayProps {
  open: boolean;
  progressPct: number;
  statusText: string;
  onCancel: () => void;
}

export function ExportOverlay({ open, progressPct, statusText, onCancel }: ExportOverlayProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Exporting video"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-md text-center space-y-4 shadow-2xl">
        <div className="w-11 h-11 rounded-full border-4 border-emerald-500/20 border-t-emerald-400 animate-spin mx-auto" />
        <div>
          <h2 className="text-base font-bold text-white">Rendering &amp; Exporting .webm</h2>
          <p className="text-xs text-slate-400 mt-1">{statusText}</p>
        </div>
        <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all duration-100"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-800 hover:bg-rose-900/70 border border-slate-700 text-xs font-medium text-rose-300 transition"
        >
          Cancel Export
        </button>
      </div>
    </div>
  );
}
