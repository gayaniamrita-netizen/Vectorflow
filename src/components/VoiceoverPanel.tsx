import { useEffect, useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  Download,
  Play,
  Settings2,
  Sparkles,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { AISettings, SceneItem, TargetLanguage, VoiceoverSettings } from '../types/studio';
import { TARGET_LANGUAGES } from '../utils/defaults';
import {
  buildElevenLabsTtsPayload,
  buildFullScriptText,
  extractAudioFromGeminiResponse,
  filterVoicesByLanguage,
  formatTime,
} from '../utils/studioLogic';

interface VoiceoverPanelProps {
  scenes: SceneItem[];
  activeScene: SceneItem | undefined;
  selectedSceneIndex: number;
  voiceoverSettings: VoiceoverSettings;
  aiSettings: AISettings;
  audioFileName: string;
  audioDurationSec: number;
  onUpdateSettings: (patch: Partial<VoiceoverSettings>) => void;
  onUploadAudio: (file: File) => void;
  onLoadGeneratedAudio: (buffer: ArrayBuffer, fileName: string, mimeType: string) => Promise<void>;
  onClearAudio: () => void;
  onDownloadAudio: () => void;
  onMatchScenesToAudio: () => void;
  onOpenAISettings: () => void;
}

export function VoiceoverPanel({
  scenes,
  activeScene,
  selectedSceneIndex,
  voiceoverSettings,
  aiSettings,
  audioFileName,
  audioDurationSec,
  onUpdateSettings,
  onUploadAudio,
  onLoadGeneratedAudio,
  onClearAudio,
  onDownloadAudio,
  onMatchScenesToAudio,
  onOpenAISettings,
}: VoiceoverPanelProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechNote, setSpeechNote] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState<{ text: string; tone: 'neutral' | 'ok' | 'err' }>({
    text: '',
    tone: 'neutral',
  });

  const speechSupported =
    typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';

  useEffect(() => {
    if (!speechSupported) return;
    const loadVoices = () => {
      try {
        setVoices(window.speechSynthesis.getVoices());
      } catch {
        setVoices([]);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [speechSupported]);

  useEffect(() => {
    return () => {
      if (speechSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore browser teardown errors
        }
      }
    };
  }, [speechSupported]);

  const { matched: filteredVoices, hasExactMatch } = useMemo(
    () => filterVoicesByLanguage(voices, voiceoverSettings.language),
    [voices, voiceoverSettings.language],
  );

  const selectedVoice = useMemo(() => {
    if (voiceoverSettings.browserVoiceURI) {
      const exact = voices.find((v) => v.voiceURI === voiceoverSettings.browserVoiceURI);
      if (exact) return exact;
    }
    return filteredVoices[0] || null;
  }, [filteredVoices, voiceoverSettings.browserVoiceURI, voices]);

  const stopSpeech = () => {
    if (!speechSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
    setIsSpeaking(false);
    setSpeechNote('');
  };

  const speakText = (text: string, label: string) => {
    const clean = text.trim();
    if (!speechSupported) {
      setSpeechNote('Browser speech synthesis is unavailable in this browser.');
      return;
    }
    if (!clean) {
      setSpeechNote('No narration text found to speak.');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = voiceoverSettings.language === 'si' ? 'si-LK' : 'en-US';
      utterance.rate = Math.max(0.5, Math.min(2.0, voiceoverSettings.rate));
      utterance.pitch = Math.max(0.5, Math.min(2.0, voiceoverSettings.pitch));
      if (selectedVoice) utterance.voice = selectedVoice;
      utterance.onstart = () => {
        setIsSpeaking(true);
        setSpeechNote(`Speaking ${label}...`);
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        setSpeechNote('');
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setSpeechNote('Speech playback stopped or failed on this device.');
      };
      setIsSpeaking(true);
      setSpeechNote(`Speaking ${label}...`);
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      setIsSpeaking(false);
      setSpeechNote(`Speech error: ${(err as Error).message}`);
    }
  };

  const handleGenerateTTS = async (scope: 'scene' | 'full') => {
    const text =
      scope === 'scene'
        ? String(activeScene?.narration || '').trim()
        : buildFullScriptText(scenes);

    if (!text) {
      setGenStatus({ text: 'Add narration text before generating voiceover audio.', tone: 'err' });
      return;
    }

    const provider = voiceoverSettings.provider;
    if (provider === 'browser') {
      setGenStatus({
        text: 'Select Gemini TTS, ElevenLabs TTS, or OpenAI-Compatible Speech in AI Settings first.',
        tone: 'err',
      });
      return;
    }

    setIsGenerating(true);
    setGenStatus({
      text: `Generating ${scope === 'scene' ? `scene ${selectedSceneIndex + 1}` : 'full script'} voiceover...`,
      tone: 'neutral',
    });

    try {
      if (provider === 'gemini_tts') {
        const key = (voiceoverSettings.geminiTtsKey || aiSettings.geminiKey || '').trim();
        if (!key) {
          throw new Error(
            'Enter a Gemini API key in AI Settings (Voiceover API or Gemini section).',
          );
        }
        const model = voiceoverSettings.geminiTtsModel || 'gemini-3.8-flash-lite-tts';
        const voice = voiceoverSettings.geminiTtsVoice || 'Kore';
        const language = voiceoverSettings.language === 'si' ? 'si-LK' : 'en-US';

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model,
              input: [
                {
                  type: 'text',
                  text,
                  annotations: [
                    {
                      type: 'speech_metadata',
                      style: 'Clear, natural, steady explainer narrator',
                    },
                  ],
                },
              ],
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [{ language, voice }],
              },
              store: false,
            }),
          },
        );
        if (!res.ok) {
          throw new Error(`Gemini TTS HTTP ${res.status}: ${await res.text()}`);
        }
        const data = await res.json();
        const extracted = extractAudioFromGeminiResponse(data);
        if (!extracted) {
          throw new Error('Gemini TTS response did not include audio output data.');
        }
        const bufferCopy = new Uint8Array(extracted.bytes.byteLength);
        bufferCopy.set(extracted.bytes);
        const ext = extracted.mimeType.includes('mpeg') || extracted.mimeType.includes('mp3')
          ? 'mp3'
          : 'wav';
        const fileName =
          scope === 'scene'
            ? `voiceover-scene-${selectedSceneIndex + 1}.${ext}`
            : `voiceover-full-script.${ext}`;
        await onLoadGeneratedAudio(bufferCopy.buffer, fileName, extracted.mimeType);
        setGenStatus({
          text: `Loaded ${fileName} into the timeline for playback & export.`,
          tone: 'ok',
        });
      } else if (provider === 'elevenlabs') {
        const key = (voiceoverSettings.elevenlabsKey || '').trim();
        if (!key) {
          throw new Error('Enter your ElevenLabs API key in AI Settings (Voiceover API section).');
        }
        const voiceId = (voiceoverSettings.elevenlabsVoiceId || '').trim();
        if (!voiceId) {
          throw new Error('Select a voice or enter an ElevenLabs Voice ID in AI Settings.');
        }

        const res = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'xi-api-key': key,
              Accept: 'audio/mpeg',
            },
            body: JSON.stringify(
              buildElevenLabsTtsPayload(text, voiceoverSettings.elevenlabsModel, voiceoverSettings.rate),
            ),
          },
        );
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            throw new Error('ElevenLabs rejected the API key or permission (HTTP ' + res.status + '). Check your key in AI Settings.');
          }
          if (res.status === 404) {
            throw new Error('ElevenLabs Voice ID not found (HTTP 404). Verify the Voice ID or click Fetch Voices.');
          }
          if (res.status === 429) {
            throw new Error('ElevenLabs rate limit or character quota reached (HTTP 429).');
          }
          throw new Error(`ElevenLabs TTS request failed (HTTP ${res.status}).`);
        }
        const buffer = await res.arrayBuffer();
        if (buffer.byteLength === 0) {
          throw new Error('ElevenLabs returned empty audio data.');
        }
        const mimeType = res.headers.get('content-type') || 'audio/mpeg';
        const fileName =
          scope === 'scene'
            ? `voiceover-scene-${selectedSceneIndex + 1}.mp3`
            : 'voiceover-full-script.mp3';
        await onLoadGeneratedAudio(buffer, fileName, mimeType);
        setGenStatus({
          text: `Loaded ${fileName} into the timeline for playback & export.`,
          tone: 'ok',
        });
      } else {
        const baseUrl = (voiceoverSettings.openaiTtsUrl || aiSettings.openaiUrl || 'https://api.openai.com/v1')
          .trim()
          .replace(/\/+$/, '');
        const key = (voiceoverSettings.openaiTtsKey || aiSettings.openaiKey || '').trim();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (key) headers.Authorization = `Bearer ${key}`;

        const res = await fetch(`${baseUrl}/audio/speech`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: voiceoverSettings.openaiTtsModel || 'tts-1',
            input: text,
            voice: voiceoverSettings.openaiTtsVoice || 'alloy',
            response_format: 'mp3',
          }),
        });
        if (!res.ok) {
          throw new Error(`Speech API HTTP ${res.status}: ${await res.text()}`);
        }
        const buffer = await res.arrayBuffer();
        if (buffer.byteLength === 0) {
          throw new Error('Speech endpoint returned empty audio data.');
        }
        const mimeType = res.headers.get('content-type') || 'audio/mpeg';
        const ext = mimeType.includes('wav') ? 'wav' : mimeType.includes('ogg') ? 'ogg' : 'mp3';
        const fileName =
          scope === 'scene'
            ? `voiceover-scene-${selectedSceneIndex + 1}.${ext}`
            : `voiceover-full-script.${ext}`;
        await onLoadGeneratedAudio(buffer, fileName, mimeType);
        setGenStatus({
          text: `Loaded ${fileName} into the timeline for playback & export.`,
          tone: 'ok',
        });
      }
    } catch (err) {
      setGenStatus({ text: (err as Error).message, tone: 'err' });
    } finally {
      setIsGenerating(false);
    }
  };

  const providerLabel =
    voiceoverSettings.provider === 'gemini_tts'
      ? `Gemini TTS (${voiceoverSettings.geminiTtsVoice || 'Kore'})`
      : voiceoverSettings.provider === 'elevenlabs'
        ? `ElevenLabs (${voiceoverSettings.elevenlabsVoiceName || voiceoverSettings.elevenlabsVoiceId || 'George'})`
        : voiceoverSettings.provider === 'openai_tts'
          ? `OpenAI-Compatible (${voiceoverSettings.openaiTtsVoice || 'alloy'})`
          : 'Browser Speech Only (Zero-API)';

  const sceneNarrationReady = Boolean(activeScene?.narration?.trim());
  const fullScriptReady = Boolean(buildFullScriptText(scenes));

  return (
    <div className="p-3.5 lg:p-4 space-y-5">
      {/* 1. Audio Track & Timeline Sync */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Audio Track &amp; Sync
          </h3>
          {audioDurationSec > 0 && (
            <span
              data-testid="voiceover-audio-duration"
              className="text-[11px] font-mono tabular-nums text-emerald-300"
            >
              {formatTime(audioDurationSec)}
            </span>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
          <label className="w-full min-h-[40px] cursor-pointer flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 hover:border-indigo-500 bg-slate-900/90 hover:bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition">
            <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {audioFileName ? 'Replace Audio (.mp3, .wav, .ogg, .m4a)' : 'Upload Audio (.mp3, .wav, .ogg, .m4a)'}
            </span>
            <input
              type="file"
              data-testid="voiceover-file-input"
              accept=".mp3,.wav,.ogg,.m4a,audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadAudio(file);
                e.target.value = '';
              }}
            />
          </label>

          {audioFileName ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span
                    data-testid="voiceover-audio-filename"
                    className="text-xs text-slate-100 truncate"
                    title={audioFileName}
                  >
                    {audioFileName}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onDownloadAudio}
                    aria-label="Download loaded voiceover audio"
                    title="Download audio"
                    className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onClearAudio}
                    aria-label="Remove loaded voiceover audio"
                    title="Remove audio"
                    className="p-1.5 rounded-md bg-slate-800 hover:bg-rose-900/60 text-rose-300 transition"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={audioDurationSec <= 0 || scenes.length === 0}
                onClick={onMatchScenesToAudio}
                data-testid="match-audio-duration-btn"
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition"
              >
                <AlignCenterHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Match Scenes to Audio Length
                  {audioDurationSec > 0 ? ` (${formatTime(audioDurationSec)})` : ''}
                </span>
              </button>
              <p className="text-[11px] text-slate-400">
                Scales scene durations by spoken word count so transitions and highlighted captions align with the loaded audio.
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400">
              No audio track loaded yet. Upload a local recording or generate narration below to sync playback, captions, and .webm exports.
            </p>
          )}
        </div>
      </section>

      {/* 2. Built-In Browser Speech Synthesis (Zero-API) */}
      <section className="space-y-2.5 pt-3 border-t border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Browser Speech (Zero-API)
          </h3>
          <span className="text-[11px] text-slate-500">Offline Local</span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-3">
          <div className="grid grid-cols-1 gap-2.5">
            <div>
              <label htmlFor="voLangSelect" className="block text-[11px] text-slate-400 mb-1">
                Language
              </label>
              <select
                id="voLangSelect"
                value={voiceoverSettings.language}
                onChange={(e) =>
                  onUpdateSettings({
                    language: e.target.value as TargetLanguage,
                    browserVoiceURI: '',
                  })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="voVoiceSelect" className="block text-[11px] text-slate-400 mb-1">
                Voice
              </label>
              <select
                id="voVoiceSelect"
                disabled={!speechSupported || filteredVoices.length === 0}
                value={selectedVoice?.voiceURI || ''}
                onChange={(e) => onUpdateSettings({ browserVoiceURI: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white disabled:opacity-50 focus:outline-none focus:border-indigo-500"
              >
                {filteredVoices.length === 0 ? (
                  <option value="">Default system voice</option>
                ) : (
                  filteredVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))
                )}
              </select>
              {!hasExactMatch && voices.length > 0 && voiceoverSettings.language === 'si' && (
                <p className="text-[11px] text-amber-300 mt-1">
                  No Sinhala OS voice installed; showing all available voices. Upload audio or use an API TTS provider for native Sinhala narration.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <label htmlFor="voRateSlider">Rate</label>
                <span className="font-mono tabular-nums text-slate-200">
                  {voiceoverSettings.rate.toFixed(2)}x
                </span>
              </div>
              <input
                id="voRateSlider"
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={voiceoverSettings.rate}
                onChange={(e) => onUpdateSettings({ rate: Number(e.target.value) })}
                className="w-full accent-indigo-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <label htmlFor="voPitchSlider">Pitch</label>
                <span className="font-mono tabular-nums text-slate-200">
                  {voiceoverSettings.pitch.toFixed(2)}
                </span>
              </div>
              <input
                id="voPitchSlider"
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={voiceoverSettings.pitch}
                onChange={(e) => onUpdateSettings({ pitch: Number(e.target.value) })}
                className="w-full accent-indigo-500 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={!speechSupported || !sceneNarrationReady}
              onClick={() =>
                speakText(
                  activeScene?.narration || '',
                  `scene ${selectedSceneIndex + 1}`,
                )
              }
              className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-medium text-slate-100 transition whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Preview Scene</span>
            </button>
            <button
              type="button"
              disabled={!speechSupported || !fullScriptReady}
              onClick={() => speakText(buildFullScriptText(scenes), 'full script')}
              className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-medium text-slate-100 transition whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Preview Full</span>
            </button>
            <button
              type="button"
              disabled={!isSpeaking}
              onClick={stopSpeech}
              aria-label="Stop speech preview"
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 disabled:opacity-40 border border-slate-700 text-rose-300 transition inline-flex items-center gap-1 text-xs"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={voiceoverSettings.speakDuringPlay}
              onChange={(e) => onUpdateSettings({ speakDuringPlay: e.target.checked })}
              className="rounded border-slate-600 bg-slate-900 accent-indigo-500 w-3.5 h-3.5"
            />
            <span>Speak narration during Play (when no audio file is loaded)</span>
          </label>

          {speechNote && <p className="text-[11px] text-indigo-300">{speechNote}</p>}
        </div>
      </section>

      {/* 3. Optional API Key Voiceover Provider */}
      <section className="space-y-2.5 pt-3 border-t border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Voiceover API (Optional)
          </h3>
          <button
            type="button"
            onClick={onOpenAISettings}
            className="inline-flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200 transition"
          >
            <Settings2 className="w-3 h-3" aria-hidden="true" />
            <span>Configure API</span>
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
          <div className="text-xs text-slate-300">
            Provider: <span className="font-medium text-white">{providerLabel}</span>
          </div>

          {voiceoverSettings.provider === 'browser' ? (
            <p className="text-[11px] text-slate-400">
              Using zero-API local mode. To generate downloadable narration directly with Gemini TTS, ElevenLabs, or an OpenAI-compatible speech endpoint, configure it in AI Settings.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isGenerating || !sceneNarrationReady}
                onClick={() => void handleGenerateTTS('scene')}
                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white transition whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{isGenerating ? 'Generating...' : 'Generate Scene'}</span>
              </button>
              <button
                type="button"
                disabled={isGenerating || !fullScriptReady}
                onClick={() => void handleGenerateTTS('full')}
                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{isGenerating ? 'Generating...' : 'Generate Full Script'}</span>
              </button>
            </div>
          )}

          {genStatus.text && (
            <p
              className={`text-[11px] ${
                genStatus.tone === 'ok'
                  ? 'text-emerald-400'
                  : genStatus.tone === 'err'
                    ? 'text-rose-400'
                    : 'text-indigo-300'
              }`}
            >
              {genStatus.text}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
