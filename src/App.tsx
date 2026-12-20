import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileJson,
  Film,
  FolderPlus,
  Layers,
  Loader2,
  MoreHorizontal,
  Music,
  Palette,
  Pause,
  Play,
  Shapes,
  SkipBack,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AISettings,
  AssetSFXOverride,
  AssetVisualMeta,
  DirectorId,
  DirectorReport,
  LayeredAssetDefinition,
  ProjectData,
  SceneItem,
  SkillDefinition,
  StyleConfig,
  StyleId,
  TargetLanguage,
  VideoFormat,
  VoiceoverSettings,
} from './types/studio';
import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_GENERATION_PROMPT,
  DEFAULT_PROJECT,
  DEFAULT_STYLE,
  DEFAULT_VOICEOVER_SETTINGS,
  STORAGE_KEYS,
} from './utils/defaults';
import {
  clamp,
  collectSceneSfxEvents,
  downloadJsonFile,
  fitScenesToTargetDuration,
  formatTime,
  getSceneAtTime,
  getSceneStartTime,
  getTotalDuration,
  loadJsonStorage,
  matchScenesToAudioDuration,
  normalizeProject,
  normalizeStyle,
  rebalanceScenePlacementScales,
  saveJsonStorage,
} from './utils/studioLogic';
import {
  buildAssetMetaFromResponse,
  generateIllustratedAssetWithAI,
  generateIllustratedBackgroundWithAI,
  planProjectVisualsWithAI,
} from './utils/aiIllustrator';
import { BUILTIN_SKILLS, generateSkillOfflineProject } from './utils/skills';
import {
  createIdleDirectorReports,
  decodeAudioBufferToAnalysis,
  runAllDirectorsPipeline,
  runCaptionSyncDirector,
  runMotionAndBackgroundDirector,
  runSoundAndFoleyDirector,
  runSvgAssetDirector,
  runVoiceTimestampSyncDirector,
} from './utils/directors';
import {
  playSfxOneShot,
  scheduleSfxEventsOffline,
  startSfxBed,
  stopSfxBed,
} from './utils/sfxSynth';
import {
  sfxEngine,
  syncMasterTimelineSFX,
  type TimelinePlacementPrevState,
} from './utils/sfxEngine';
import { renderFrameAtTime, syncSvgCache, type SvgCacheEntry } from './utils/canvasRenderer';
import { normalizeStyleId, STYLE_OPTIONS } from './utils/styleRenderers';
import { SceneListPanel } from './components/SceneListPanel';
import { SceneInspectorPanel } from './components/SceneInspectorPanel';
import { SkillsPanel } from './components/SkillsPanel';
import { DirectorsPanel } from './components/DirectorsPanel';
import { VoiceoverPanel } from './components/VoiceoverPanel';
import { AssetsInspectorPanel } from './components/AssetsInspectorPanel';
import {
  AIGeneratorModal,
  ConfirmModal,
  ExportOverlay,
  MobileMenuSheet,
  ProjectJsonModal,
  StyleJsonModal,
} from './components/StudioModals';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type MobileTab = 'preview' | 'scenes' | 'skills' | 'directors' | 'inspect' | 'voice' | 'assets';
type InspectorTab = 'skills' | 'directors' | 'scene' | 'voice' | 'assets';

const SEGMENT_COLORS = [
  'bg-indigo-500/80',
  'bg-amber-500/80',
  'bg-emerald-500/80',
  'bg-sky-500/80',
  'bg-rose-500/80',
];

export default function App() {
  const [styleConfig, setStyleConfig] = useState<StyleConfig>(() =>
    normalizeStyle(loadJsonStorage(STORAGE_KEYS.STYLE, DEFAULT_STYLE)),
  );
  const [projectData, setProjectData] = useState<ProjectData>(() =>
    normalizeProject(loadJsonStorage(STORAGE_KEYS.PROJECT, DEFAULT_PROJECT)),
  );
  const [aiSettings, setAISettings] = useState<AISettings>(() => ({
    ...DEFAULT_AI_SETTINGS,
    ...loadJsonStorage<Partial<AISettings>>(STORAGE_KEYS.AI, {}),
  }));
  const [voiceoverSettings, setVoiceoverSettings] = useState<VoiceoverSettings>(() => ({
    ...DEFAULT_VOICEOVER_SETTINGS,
    ...loadJsonStorage<Partial<VoiceoverSettings>>(STORAGE_KEYS.VOICEOVER, {}),
  }));
  const [customSkills, setCustomSkills] = useState<SkillDefinition[]>(() => {
    const saved = loadJsonStorage<SkillDefinition[]>(STORAGE_KEYS.SKILLS, []);
    return Array.isArray(saved) ? saved : [];
  });
  const [activeSkillId, setActiveSkillId] = useState<string>('puppetcast');
  const [styleId, setStyleId] = useState<StyleId>(() => {
    const saved = loadJsonStorage<string>(STORAGE_KEYS.STYLE_ID, '');
    if (saved) return normalizeStyleId(saved);
    const proj = normalizeProject(loadJsonStorage(STORAGE_KEYS.PROJECT, DEFAULT_PROJECT));
    return normalizeStyleId(proj.style_id || 'clean_vector');
  });
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(() => {
    const proj = normalizeProject(loadJsonStorage(STORAGE_KEYS.PROJECT, DEFAULT_PROJECT));
    return proj.sfx_auto_generate !== false;
  });
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => {
    const proj = normalizeProject(loadJsonStorage(STORAGE_KEYS.PROJECT, DEFAULT_PROJECT));
    return Boolean(proj.sfx_muted);
  });
  const [sfxMasterVolume, setSfxMasterVolume] = useState<number>(() => {
    const proj = normalizeProject(loadJsonStorage(STORAGE_KEYS.PROJECT, DEFAULT_PROJECT));
    return proj.sfx_master_volume ?? 0.72;
  });
  const [aiInitialTopic, setAIInitialTopic] = useState('');

  const allSkills = useMemo(() => [...BUILTIN_SKILLS, ...customSkills], [customSkills]);

  const [selectedSceneIndex, setSelectedSceneIndex] = useState(0);
  const [selectedAssetKey, setSelectedAssetKey] = useState<string | null>(() => {
    const initial = normalizeProject(loadJsonStorage(STORAGE_KEYS.PROJECT, DEFAULT_PROJECT));
    return Object.keys(initial.assets)[0] || null;
  });
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('skills');
  const [mobileTab, setMobileTab] = useState<MobileTab>('preview');
  const [directorReports, setDirectorReports] = useState<Record<DirectorId, DirectorReport>>(() =>
    createIdleDirectorReports(),
  );
  const [isSyncingAudio, setIsSyncingAudio] = useState(false);
  const [isIllustratingProject, setIsIllustratingProject] = useState(false);
  const [illustrateStatusText, setIllustrateStatusText] = useState('');

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0.65);

  const [styleModalOpen, setStyleModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [aiModalOpen, setAIModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const [toastError, setToastError] = useState('');

  const [audioFileName, setAudioFileName] = useState('');
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const audioBufferRef = useRef<ArrayBuffer | null>(null);
  const audioMimeRef = useRef<string>('audio/mpeg');
  const voiceoverRef = useRef<VoiceoverSettings>(voiceoverSettings);
  const lastSpokenSceneIdxRef = useRef<number>(-1);
  const lastSfxSceneIdxRef = useRef<number>(-1);
  const triggeredSfxRef = useRef<Set<string>>(new Set());
  const sfxEnabledRef = useRef<boolean>(sfxEnabled);
  const prevSfxPosRef = useRef<Map<string, TimelinePlacementPrevState>>(new Map());

  const [exportState, setExportState] = useState({
    open: false,
    progressPct: 0,
    statusText: '',
  });
  const cancelExportRef = useRef(false);
  const isExportingRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgCacheRef = useRef<Map<string, SvgCacheEntry>>(new Map());
  const styleRef = useRef(styleConfig);
  const styleIdRef = useRef<StyleId>(styleId);
  const projectRef = useRef(projectData);
  const timeRef = useRef(currentTime);
  const playingRef = useRef(isPlaying);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);

  styleRef.current = styleConfig;
  styleIdRef.current = styleId;
  projectRef.current = projectData;
  timeRef.current = currentTime;
  playingRef.current = isPlaying;
  voiceoverRef.current = voiceoverSettings;
  sfxEnabledRef.current = sfxEnabled;

  const totalDuration = useMemo(() => getTotalDuration(projectData.scenes), [projectData.scenes]);
  const targetDurationSec = useMemo(
    () =>
      Math.max(
        10,
        Math.round(
          Number(projectData.target_duration_sec ?? aiSettings.targetDurationSec ?? totalDuration) ||
            60,
        ),
      ),
    [projectData.target_duration_sec, aiSettings.targetDurationSec, totalDuration],
  );
  const durationDiff = Math.round((totalDuration - targetDurationSec) * 10) / 10;
  const isDurationMatched = Math.abs(durationDiff) <= 0.5;
  const assetKeys = useMemo(() => Object.keys(projectData.assets), [projectData.assets]);
  const activeScene = projectData.scenes[selectedSceneIndex];

  const drawNow = useCallback((t: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderFrameAtTime(
      canvas,
      styleRef.current,
      projectRef.current,
      svgCacheRef.current,
      t,
      styleIdRef.current,
    );
  }, []);

  const handleSelectStyleId = useCallback(
    (nextStyleId: StyleId) => {
      const clean = normalizeStyleId(nextStyleId);
      styleIdRef.current = clean;
      setStyleId(clean);
      saveJsonStorage(STORAGE_KEYS.STYLE_ID, clean);
      setProjectData((prev) => {
        const next = { ...prev, style_id: clean };
        projectRef.current = next;
        return next;
      });
      // Immediately repaint current frame in the newly selected renderer
      drawNow(timeRef.current);
    },
    [drawNow],
  );

  // Persist changes locally
  useEffect(() => {
    saveJsonStorage(STORAGE_KEYS.STYLE, styleConfig);
  }, [styleConfig]);

  useEffect(() => {
    saveJsonStorage(STORAGE_KEYS.STYLE_ID, styleId);
  }, [styleId]);

  useEffect(() => {
    saveJsonStorage(STORAGE_KEYS.PROJECT, projectData);
  }, [projectData]);

  // Keep Procedural SFX Engine synchronized with UI state
  useEffect(() => {
    sfxEngine.setMuted(sfxMuted);
  }, [sfxMuted]);

  useEffect(() => {
    sfxEngine.setMasterVolume(sfxMasterVolume);
  }, [sfxMasterVolume]);

  useEffect(() => {
    sfxEngine.setAutoGenerate(sfxEnabled);
  }, [sfxEnabled]);

  useEffect(() => {
    saveJsonStorage(STORAGE_KEYS.AI, aiSettings);
  }, [aiSettings]);

  useEffect(() => {
    saveJsonStorage(STORAGE_KEYS.VOICEOVER, voiceoverSettings);
  }, [voiceoverSettings]);

  useEffect(() => {
    saveJsonStorage(STORAGE_KEYS.SKILLS, customSkills);
  }, [customSkills]);

  // Sync SVG & PNG layer cache & redraw
  useEffect(() => {
    syncSvgCache(
      svgCacheRef.current,
      projectData.assets,
      () => {
        drawNow(timeRef.current);
      },
      projectData.scenes,
      projectData.asset_layers,
    );
    drawNow(timeRef.current);
  }, [projectData, styleConfig, styleId, drawNow]);

  // Preload bundled canvas style fonts so switching styles never flashes a fallback font
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    let cancelled = false;
    const loads = [
      document.fonts.load('400 40px "Patrick Hand"'),
      document.fonts.load('400 32px "Silkscreen"'),
      document.fonts.load('700 32px "Silkscreen"'),
      document.fonts.load('600 32px "JetBrains Mono"'),
      document.fonts.load('700 32px "Plus Jakarta Sans"'),
    ];
    Promise.allSettled(loads).then(() => {
      if (!cancelled) drawNow(timeRef.current);
    });
    return () => {
      cancelled = true;
    };
  }, [drawNow]);

  // Redraw when switching back to preview tab on mobile
  useEffect(() => {
    if (mobileTab === 'preview') {
      drawNow(timeRef.current);
    }
  }, [mobileTab, drawNow]);

  // Keep selectedSceneIndex within bounds
  useEffect(() => {
    if (selectedSceneIndex >= projectData.scenes.length) {
      setSelectedSceneIndex(Math.max(0, projectData.scenes.length - 1));
    }
  }, [projectData.scenes.length, selectedSceneIndex]);

  // Cleanup audio object URL, speech synthesis, SFX bed, and RAF on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (audioObjectUrlRef.current) URL.revokeObjectURL(audioObjectUrlRef.current);
      stopSfxBed();
      sfxEngine.stopAllLoops();
      prevSfxPosRef.current.clear();
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

  const cancelBrowserSpeech = useCallback(() => {
    lastSpokenSceneIdxRef.current = -1;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
  }, []);

  const speakSceneIfEnabled = useCallback((sceneIdx: number) => {
    if (audioElementRef.current) return; // Loaded audio file takes priority
    const vo = voiceoverRef.current;
    if (vo.provider !== 'browser' || !vo.speakDuringPlay) return;
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (lastSpokenSceneIdxRef.current === sceneIdx) return;

    const scene = projectRef.current.scenes[sceneIdx];
    const text = String(scene?.narration || '').trim();
    lastSpokenSceneIdxRef.current = sceneIdx;
    try {
      window.speechSynthesis.cancel();
      if (!text) return;
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = vo.language === 'si' ? 'si-LK' : 'en-US';
      utt.rate = clamp(vo.rate || 1, 0.5, 2);
      utt.pitch = clamp(vo.pitch || 1, 0.5, 2);
      if (vo.browserVoiceURI) {
        const match = window.speechSynthesis
          .getVoices()
          .find((v) => v.voiceURI === vo.browserVoiceURI);
        if (match) utt.voice = match;
      }
      window.speechSynthesis.speak(utt);
    } catch {
      // Ignore synthesis playback failures during timeline sync
    }
  }, []);

  const triggerSceneSfx = useCallback((sceneIdx: number, localTime: number, duration: number) => {
    const sc = projectRef.current.scenes[sceneIdx];
    if (!sc) return;

    if (lastSfxSceneIdxRef.current !== sceneIdx) {
      triggeredSfxRef.current.clear();
      prevSfxPosRef.current.clear();
      sfxEngine.stopAllLoops();
      lastSfxSceneIdxRef.current = sceneIdx;
      if (sfxEnabledRef.current && !sfxMuted) {
        startSfxBed(sc.sfx_bed || 'none', 0.06);
        if (sc.sfx_hit && sc.sfx_hit !== 'none') {
          playSfxOneShot(sc.sfx_hit, 0.22);
        }
      }
    }

    if (!sfxEnabledRef.current || sfxMuted) return;

    const events = collectSceneSfxEvents(sc);
    for (const ev of events) {
      if (localTime >= ev.time && !triggeredSfxRef.current.has(ev.id)) {
        triggeredSfxRef.current.add(ev.id);
        playSfxOneShot(ev.sfx, ev.volume);
      }
    }

    const canvasW = projectRef.current.format === 'long' ? 1920 : styleRef.current.width;
    const canvasH = projectRef.current.format === 'long' ? 1080 : styleRef.current.height;
    syncMasterTimelineSFX(
      sfxEngine,
      projectRef.current,
      sc,
      localTime,
      duration,
      canvasW,
      canvasH,
      prevSfxPosRef.current,
    );
  }, [sfxMuted]);

  const pausePlayback = useCallback(() => {
    playingRef.current = false;
    setIsPlaying(false);
    lastTsRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioElementRef.current && !audioElementRef.current.paused) {
      audioElementRef.current.pause();
    }
    cancelBrowserSpeech();
    stopSfxBed();
    sfxEngine.stopAllLoops();
    lastSfxSceneIdxRef.current = -1;
    triggeredSfxRef.current.clear();
    prevSfxPosRef.current.clear();
  }, [cancelBrowserSpeech]);

  const seekTo = useCallback(
    (timeSec: number) => {
      const total = getTotalDuration(projectRef.current.scenes);
      const nextTime = clamp(timeSec, 0, total);
      timeRef.current = nextTime;
      setCurrentTime(nextTime);
      lastSfxSceneIdxRef.current = -1;
      triggeredSfxRef.current.clear();
      sfxEngine.stopAllLoops();
      prevSfxPosRef.current.clear();
      if (audioElementRef.current) {
        audioElementRef.current.currentTime = Math.min(
          nextTime,
          Number.isFinite(audioElementRef.current.duration)
            ? audioElementRef.current.duration
            : nextTime,
        );
      }
      drawNow(nextTime);
    },
    [drawNow],
  );

  const tick = useCallback(
    (now: number) => {
      if (!playingRef.current) return;
      if (lastTsRef.current === null) lastTsRef.current = now;
      const dt = (now - lastTsRef.current) / 1000;
      lastTsRef.current = now;

      const total = getTotalDuration(projectRef.current.scenes);
      const audio = audioElementRef.current;
      let nextTime =
        audio && !audio.paused && !audio.ended ? audio.currentTime : timeRef.current + dt;

      if (nextTime >= total) {
        pausePlayback();
        seekTo(0);
        return;
      }

      timeRef.current = nextTime;
      setCurrentTime(nextTime);
      drawNow(nextTime);

      const info = getSceneAtTime(projectRef.current.scenes, nextTime);
      if (info) {
        setSelectedSceneIndex((prev) => (prev === info.index ? prev : info.index));
        speakSceneIfEnabled(info.index);
        triggerSceneSfx(info.index, info.localTime, info.duration);
      }

      rafRef.current = requestAnimationFrame(tick);
    },
    [drawNow, pausePlayback, seekTo, speakSceneIfEnabled, triggerSceneSfx],
  );

  const startPlayback = useCallback(() => {
    if (projectRef.current.scenes.length === 0) return;
    if (timeRef.current >= getTotalDuration(projectRef.current.scenes)) {
      seekTo(0);
    }
    void sfxEngine.unlock();
    playingRef.current = true;
    setIsPlaying(true);
    lastTsRef.current = null;
    lastSpokenSceneIdxRef.current = -1;
    lastSfxSceneIdxRef.current = -1;
    triggeredSfxRef.current.clear();
    prevSfxPosRef.current.clear();
    const info = getSceneAtTime(projectRef.current.scenes, timeRef.current);
    const audio = audioElementRef.current;
    if (audio) {
      audio.currentTime = Math.min(
        timeRef.current,
        Number.isFinite(audio.duration) ? audio.duration : timeRef.current,
      );
      audio.play().catch(() => {});
    } else if (info) {
      speakSceneIfEnabled(info.index);
    }
    if (info) triggerSceneSfx(info.index, info.localTime, info.duration);
    rafRef.current = requestAnimationFrame(tick);
  }, [seekTo, speakSceneIfEnabled, tick, triggerSceneSfx]);

  const togglePlayPause = useCallback(() => {
    if (playingRef.current) pausePlayback();
    else startPlayback();
  }, [pausePlayback, startPlayback]);

  // Spacebar play/pause shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) {
        e.preventDefault();
        togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause]);

  const loadNormalizedProject = useCallback(
    (rawObj: unknown) => {
      pausePlayback();
      const normalized = normalizeProject(rawObj);
      if (normalized.style_id) {
        styleIdRef.current = normalized.style_id;
        setStyleId(normalized.style_id);
        saveJsonStorage(STORAGE_KEYS.STYLE_ID, normalized.style_id);
      } else {
        normalized.style_id = styleIdRef.current;
      }
      projectRef.current = normalized;
      setProjectData(normalized);
      if (normalized.sfx_auto_generate !== undefined) {
        setSfxEnabled(normalized.sfx_auto_generate);
      }
      if (normalized.sfx_muted !== undefined) {
        setSfxMuted(normalized.sfx_muted);
      }
      if (normalized.sfx_master_volume !== undefined) {
        setSfxMasterVolume(normalized.sfx_master_volume);
      }
      setSelectedSceneIndex(0);
      setSelectedAssetKey(Object.keys(normalized.assets)[0] || null);
      const start = normalized.scenes.length > 0 ? Math.min(0.65, normalized.scenes[0].duration_sec) : 0;
      timeRef.current = start;
      setCurrentTime(start);
      syncSvgCache(
        svgCacheRef.current,
        normalized.assets,
        () => drawNow(timeRef.current),
        normalized.scenes,
        normalized.asset_layers,
      );
      drawNow(start);
    },
    [drawNow, pausePlayback],
  );

  const handleSelectScene = useCallback(
    (idx: number) => {
      setSelectedSceneIndex(idx);
      const start = getSceneStartTime(projectRef.current.scenes, idx);
      const previewOffset = playingRef.current ? 0 : 0.65;
      const targetDur = projectRef.current.scenes[idx]?.duration_sec ?? 0.65;
      seekTo(start + Math.min(previewOffset, targetDur * 0.5));
    },
    [seekTo],
  );

  const handleAddScene = useCallback(() => {
    const firstAsset = Object.keys(projectRef.current.assets)[0] || '';
    const newScene: SceneItem = {
      id: `sc_${Date.now()}`,
      template: 'story_beat',
      beat_role: 'Story Beat',
      transition: 'fade',
      camera: 'medium',
      background_theme: 'auto',
      heading: 'Next Visual Beat',
      subtext: '',
      narration: 'Describe what happens next in your story.',
      duration_sec: 5.5,
      placements: firstAsset
        ? [
            {
              asset_id: firstAsset,
              x: 0.5,
              y: 0.56,
              scale: 1.1,
              animation: 'fade_in',
              label: '',
            },
          ]
        : [],
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    };

    const nextScenes = [...projectRef.current.scenes, newScene];
    const nextProject = { ...projectRef.current, scenes: nextScenes };
    projectRef.current = nextProject;
    setProjectData(nextProject);
    const newIdx = nextScenes.length - 1;
    setSelectedSceneIndex(newIdx);
    seekTo(getSceneStartTime(nextScenes, newIdx) + 0.65);
  }, [seekTo]);

  const handleMoveScene = useCallback(
    (idx: number, direction: 'up' | 'down') => {
      const scenes = [...projectRef.current.scenes];
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= scenes.length) return;
      [scenes[target], scenes[idx]] = [scenes[idx], scenes[target]];
      const next = { ...projectRef.current, scenes };
      projectRef.current = next;
      setProjectData(next);
      setSelectedSceneIndex(target);
      seekTo(getSceneStartTime(scenes, target) + 0.65);
    },
    [seekTo],
  );

  const handleDuplicateScene = useCallback(
    (idx: number) => {
      const scenes = [...projectRef.current.scenes];
      const clone: SceneItem = {
        ...structuredClone(scenes[idx]),
        id: `sc_${Date.now()}`,
        heading: `${scenes[idx].heading} (Copy)`,
      };
      scenes.splice(idx + 1, 0, clone);
      const next = { ...projectRef.current, scenes };
      projectRef.current = next;
      setProjectData(next);
      setSelectedSceneIndex(idx + 1);
      seekTo(getSceneStartTime(scenes, idx + 1) + 0.65);
    },
    [seekTo],
  );

  const handleDeleteScene = useCallback(
    (idx: number) => {
      const scenes = projectRef.current.scenes.filter((_, i) => i !== idx);
      const next = { ...projectRef.current, scenes };
      projectRef.current = next;
      setProjectData(next);
      const nextIdx = Math.max(0, Math.min(idx, scenes.length - 1));
      setSelectedSceneIndex(nextIdx);
      if (scenes.length > 0) {
        seekTo(getSceneStartTime(scenes, nextIdx) + 0.65);
      } else {
        seekTo(0);
      }
    },
    [seekTo],
  );

  const handleUpdateScene = useCallback(
    (patch: Partial<SceneItem>) => {
      setProjectData((prev) => {
        const scenes = prev.scenes.map((sc, i) =>
          i === selectedSceneIndex ? { ...sc, ...patch } : sc,
        );
        const next = { ...prev, scenes };
        projectRef.current = next;
        return next;
      });
    },
    [selectedSceneIndex],
  );

  const handleCreateAsset = useCallback((id: string) => {
    setProjectData((prev) => {
      const nextAssets = {
        ...prev.assets,
        [id]:
          prev.assets[id] ||
          '<circle cx="100" cy="100" r="70" fill="#6366f1"/><circle cx="100" cy="100" r="32" fill="#f59e0b"/>',
      };
      const next = { ...prev, assets: nextAssets };
      projectRef.current = next;
      return next;
    });
    setSelectedAssetKey(id);
  }, []);

  const handleUpdateAsset = useCallback((key: string, svg: string) => {
    setProjectData((prev) => {
      const next = { ...prev, assets: { ...prev.assets, [key]: svg } };
      projectRef.current = next;
      return next;
    });
  }, []);

  const handleUpdateAssetWithMeta = useCallback((key: string, svg: string, meta: AssetVisualMeta) => {
    setProjectData((prev) => {
      const nextMeta = { ...(prev.asset_meta || {}), [key]: meta };
      const nextLayers = { ...(prev.asset_layers || {}) };
      if (meta.generatedBy === 'ai_svg' || meta.generatedBy === 'ai_png') {
        delete nextLayers[key];
      }
      const next: ProjectData = {
        ...prev,
        assets: { ...prev.assets, [key]: svg },
        asset_meta: nextMeta,
        asset_layers: Object.keys(nextLayers).length > 0 ? nextLayers : undefined,
      };
      projectRef.current = next;
      return next;
    });
  }, []);

  const handleUpdateAssetMeta = useCallback((key: string, meta: AssetVisualMeta) => {
    setProjectData((prev) => {
      const next: ProjectData = {
        ...prev,
        asset_meta: { ...(prev.asset_meta || {}), [key]: meta },
      };
      projectRef.current = next;
      return next;
    });
  }, []);

  const handleIllustrateProjectWithAI = useCallback(async () => {
    if (isIllustratingProject) return;
    const snapshot = projectRef.current;
    const activeStyleId = styleIdRef.current;
    const activeFormat: VideoFormat = snapshot.format === 'long' ? 'long' : 'short';
    const existingKeys = Object.keys(snapshot.assets);
    if (existingKeys.length === 0 && snapshot.scenes.length === 0) return;

    setToastError('');
    setIsIllustratingProject(true);
    setIllustrateStatusText('Planning cohesive art direction & real-world scales...');
    try {
      const plan = await planProjectVisualsWithAI({
        title: snapshot.title,
        styleId: activeStyleId,
        format: activeFormat,
        existingAssets: existingKeys,
        scenes: snapshot.scenes.map((sc) => ({
          id: sc.id,
          heading: sc.heading,
          narration: sc.narration,
          placements: sc.placements,
        })),
      });

      const nextAssets = { ...snapshot.assets };
      const nextMeta: Record<string, AssetVisualMeta> = { ...(snapshot.asset_meta || {}) };
      const nextLayers = { ...(snapshot.asset_layers || {}) };

      const assetsToGenerate =
        plan.assets.length > 0
          ? plan.assets
          : existingKeys.map((id) => ({
              id,
              role: nextMeta[id]?.role ?? ('prop' as const),
              realHeightMeters: nextMeta[id]?.realHeightMeters ?? 1.0,
              baseScale: nextMeta[id]?.baseScale ?? 0.9,
              viewBox: nextMeta[id]?.viewBox ?? '0 0 200 200',
              visualPrompt: nextMeta[id]?.prompt ?? id.replace(/[_-]+/g, ' '),
            }));

      for (let i = 0; i < assetsToGenerate.length; i++) {
        const spec = assetsToGenerate[i];
        setIllustrateStatusText(
          `Illustrating asset ${i + 1}/${assetsToGenerate.length}: ${spec.id}...`,
        );
        const generated = await generateIllustratedAssetWithAI({
          assetId: spec.id,
          prompt: spec.visualPrompt,
          role: spec.role,
          styleId: activeStyleId,
          paletteNotes: plan.paletteNotes,
          contextText: snapshot.title,
        });
        nextAssets[spec.id] = generated.svg;
        nextMeta[spec.id] = {
          ...buildAssetMetaFromResponse(generated, spec.visualPrompt),
          realHeightMeters: spec.realHeightMeters || generated.realHeightMeters,
        };
        delete nextLayers[spec.id];
      }

      const bgPromptMap = new Map(plan.scenes.map((s) => [s.id, s.backgroundPrompt]));
      const nextScenes: SceneItem[] = [];
      for (let i = 0; i < snapshot.scenes.length; i++) {
        const sc = snapshot.scenes[i];
        setIllustrateStatusText(
          `Illustrating background ${i + 1}/${snapshot.scenes.length}: Scene ${i + 1}...`,
        );
        const bgRes = await generateIllustratedBackgroundWithAI({
          heading: sc.heading,
          narration: sc.narration,
          prompt: bgPromptMap.get(sc.id),
          styleId: activeStyleId,
          format: activeFormat,
          paletteNotes: plan.paletteNotes,
          theme: sc.background_theme,
        });
        const rebalanced = rebalanceScenePlacementScales(
          {
            ...sc,
            custom_background_svg: bgRes.svg,
            background_image_url: undefined,
          },
          nextMeta,
          activeFormat,
        );
        nextScenes.push(rebalanced);
      }

      const nextProject: ProjectData = {
        ...snapshot,
        ai_palette_notes: plan.paletteNotes || snapshot.ai_palette_notes,
        assets: nextAssets,
        asset_meta: nextMeta,
        asset_layers: Object.keys(nextLayers).length > 0 ? nextLayers : undefined,
        scenes: nextScenes,
      };
      projectRef.current = nextProject;
      setProjectData(nextProject);
      syncSvgCache(
        svgCacheRef.current,
        nextProject.assets,
        () => drawNow(timeRef.current),
        nextProject.scenes,
        nextProject.asset_layers,
      );
      drawNow(timeRef.current);
      setIllustrateStatusText('');
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'AI illustration failed.');
      setIllustrateStatusText('');
    } finally {
      setIsIllustratingProject(false);
    }
  }, [drawNow, isIllustratingProject]);

  const handleUpdateAssetLayers = useCallback((key: string, def: LayeredAssetDefinition | null) => {
    setProjectData((prev) => {
      const nextLayers = { ...(prev.asset_layers || {}) };
      if (def && def.parts.length > 0) {
        nextLayers[key] = def;
      } else {
        delete nextLayers[key];
      }
      const next = {
        ...prev,
        asset_layers: Object.keys(nextLayers).length > 0 ? nextLayers : undefined,
      };
      projectRef.current = next;
      return next;
    });
  }, []);

  const handleRequestDeleteAsset = useCallback((key: string) => {
    setConfirmState({
      title: 'Delete SVG Asset',
      message: `Remove "${key}" from the asset library? Any scenes referencing it will show a placeholder.`,
      confirmLabel: 'Delete Asset',
      destructive: true,
      onConfirm: () => {
        setProjectData((prev) => {
          const nextAssets = { ...prev.assets };
          delete nextAssets[key];
          const nextLayers = { ...(prev.asset_layers || {}) };
          delete nextLayers[key];
          const nextMeta = { ...(prev.asset_meta || {}) };
          delete nextMeta[key];
          const next = {
            ...prev,
            assets: nextAssets,
            asset_meta: Object.keys(nextMeta).length > 0 ? nextMeta : undefined,
            asset_layers: Object.keys(nextLayers).length > 0 ? nextLayers : undefined,
          };
          projectRef.current = next;
          setSelectedAssetKey(Object.keys(nextAssets)[0] || null);
          return next;
        });
        setConfirmState(null);
      },
    });
  }, []);

  const handleFitToTargetDuration = useCallback(() => {
    const scenes = projectRef.current.scenes;
    if (scenes.length === 0) return;
    const fitted = fitScenesToTargetDuration(scenes, targetDurationSec);
    const nextProject = {
      ...projectRef.current,
      target_duration_sec: targetDurationSec,
      scenes: fitted,
    };
    projectRef.current = nextProject;
    setProjectData(nextProject);
    const clampedTime = clamp(timeRef.current, 0, getTotalDuration(fitted));
    seekTo(clampedTime);
  }, [seekTo, targetDurationSec]);

  const handleUpdateTargetDuration = useCallback((nextTargetSec: number) => {
    const clean = clamp(Math.round(Number(nextTargetSec) || 60), 10, 600);
    setAISettings((prev) => ({ ...prev, targetDurationSec: clean }));
    setProjectData((prev) => {
      const next = { ...prev, target_duration_sec: clean };
      projectRef.current = next;
      return next;
    });
  }, []);

  const handleNewProjectKeepStyle = useCallback(() => {
    setConfirmState({
      title: 'Start New Story Project',
      message: 'Clear current story beats and assets while keeping your locked Style JSON?',
      confirmLabel: 'Create Blank Story',
      onConfirm: () => {
        const pal = styleRef.current.palette;
        loadNormalizedProject({
          title: 'New Visual Story',
          target_duration_sec: aiSettings.targetDurationSec || 60,
          assets: {
            hero_circle: `<circle cx="100" cy="100" r="76" fill="${pal.primary}" stroke="${pal.text_primary}" stroke-width="5"/><polygon points="100,48 118,86 160,92 128,120 136,162 100,142 64,162 72,120 40,92 82,86" fill="${pal.secondary}"/>`,
          },
          scenes: [
            {
              id: `sc_${Date.now()}`,
              template: 'story_beat',
              beat_role: 'Opening Moment',
              transition: 'fade',
              camera: 'wide',
              background_theme: 'clean_studio',
              heading: 'Opening Beat',
              subtext: '',
              narration: 'Start telling your visual story here and watch captions sync automatically.',
              duration_sec: 6,
              placements: [
                {
                  asset_id: 'hero_circle',
                  x: 0.5,
                  y: 0.56,
                  scale: 1.2,
                  animation: 'zoom_in',
                  label: '',
                },
              ],
            },
          ],
        });
        setConfirmState(null);
      },
    });
  }, [aiSettings.targetDurationSec, loadNormalizedProject]);

  const loadAudioFromBuffer = useCallback(
    async (buffer: ArrayBuffer, fileName: string, mimeType: string) => {
      pausePlayback();
      if (audioObjectUrlRef.current) URL.revokeObjectURL(audioObjectUrlRef.current);

      const cleanMime = mimeType || 'audio/mpeg';
      const blob = new Blob([buffer], { type: cleanMime });
      const url = URL.createObjectURL(blob);

      audioBufferRef.current = buffer;
      audioMimeRef.current = cleanMime;
      audioObjectUrlRef.current = url;

      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setAudioDurationSec(Math.round(audio.duration * 10) / 10);
        }
      });
      audioElementRef.current = audio;
      setAudioFileName(fileName);
      setAudioDurationSec(0);

      // Decode duration immediately via Web Audio API as well for instant readout
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          try {
            const decoded = await ctx.decodeAudioData(buffer.slice(0));
            if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
              setAudioDurationSec(Math.round(decoded.duration * 10) / 10);
            }
          } finally {
            ctx.close().catch(() => {});
          }
        }
      } catch {
        // Metadata event fallback handles formats Web Audio API rejects
      }

      // Automatically invoke Voice–Caption Timestamp Director when audio loads
      try {
        const analysis = await decodeAudioBufferToAnalysis(buffer);
        if (analysis && projectRef.current.scenes.length > 0) {
          const synced = runVoiceTimestampSyncDirector(projectRef.current, analysis);
          projectRef.current = synced.project;
          setProjectData(synced.project);
          setDirectorReports((prev) => ({ ...prev, voice_sync: synced.report }));
          if (synced.project.target_duration_sec) {
            setAISettings((prev) => ({
              ...prev,
              targetDurationSec: synced.project.target_duration_sec!,
            }));
          }
          drawNow(clamp(timeRef.current, 0, getTotalDuration(synced.project.scenes)));
        }
      } catch {
        // Ignore auto-sync failures on unsupported codecs
      }
    },
    [drawNow, pausePlayback],
  );

  const handleUploadAudio = useCallback(
    async (file: File) => {
      const buffer = await file.arrayBuffer();
      await loadAudioFromBuffer(buffer, file.name, file.type || 'audio/mpeg');
    },
    [loadAudioFromBuffer],
  );

  const handleClearAudio = useCallback(() => {
    pausePlayback();
    if (audioObjectUrlRef.current) URL.revokeObjectURL(audioObjectUrlRef.current);
    audioElementRef.current = null;
    audioObjectUrlRef.current = null;
    audioBufferRef.current = null;
    setAudioFileName('');
    setAudioDurationSec(0);
  }, [pausePlayback]);

  const handleDownloadAudio = useCallback(() => {
    if (!audioBufferRef.current || !audioFileName) return;
    const blob = new Blob([audioBufferRef.current], { type: audioMimeRef.current || 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = audioFileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }, [audioFileName]);

  const handleMatchScenesToAudio = useCallback(() => {
    if (audioDurationSec <= 0 || projectRef.current.scenes.length === 0) return;
    const matched = matchScenesToAudioDuration(projectRef.current.scenes, audioDurationSec);
    const roundedTarget = clamp(Math.round(audioDurationSec), 10, 600);
    const nextProject = {
      ...projectRef.current,
      target_duration_sec: roundedTarget,
      scenes: matched,
    };
    projectRef.current = nextProject;
    setProjectData(nextProject);
    setAISettings((prev) => ({ ...prev, targetDurationSec: roundedTarget }));
    seekTo(clamp(timeRef.current, 0, getTotalDuration(matched)));
  }, [audioDurationSec, seekTo]);

  const applyDirectorProjectUpdate = useCallback(
    (nextProject: ProjectData) => {
      projectRef.current = nextProject;
      setProjectData(nextProject);
      syncSvgCache(
        svgCacheRef.current,
        nextProject.assets,
        () => drawNow(timeRef.current),
        nextProject.scenes,
        nextProject.asset_layers,
      );
      const clampedT = clamp(timeRef.current, 0, getTotalDuration(nextProject.scenes));
      timeRef.current = clampedT;
      setCurrentTime(clampedT);
      drawNow(clampedT);
    },
    [drawNow],
  );

  const handleRunDirector = useCallback(
    async (id: DirectorId) => {
      const currentProj = projectRef.current;
      const currentStyle = styleRef.current;

      if (id === 'assets') {
        const res = runSvgAssetDirector(currentProj, currentStyle);
        setDirectorReports((prev) => ({ ...prev, assets: res.report }));
        applyDirectorProjectUpdate(res.project);
        return;
      }
      if (id === 'motion_bg') {
        const res = runMotionAndBackgroundDirector(currentProj, currentStyle);
        setDirectorReports((prev) => ({ ...prev, motion_bg: res.report }));
        applyDirectorProjectUpdate(res.project);
        return;
      }
      if (id === 'sound') {
        const res = runSoundAndFoleyDirector(currentProj);
        setDirectorReports((prev) => ({ ...prev, sound: res.report }));
        applyDirectorProjectUpdate(res.project);
        return;
      }
      if (id === 'caption_sync') {
        const res = runCaptionSyncDirector(currentProj, currentStyle);
        setDirectorReports((prev) => ({ ...prev, caption_sync: res.report }));
        applyDirectorProjectUpdate(res.project);
        return;
      }

      // Voice–Caption Timestamp Director (real PCM waveform analysis when audio loaded)
      setIsSyncingAudio(true);
      try {
        const analysis = audioBufferRef.current
          ? await decodeAudioBufferToAnalysis(audioBufferRef.current)
          : null;
        const res = runVoiceTimestampSyncDirector(
          projectRef.current,
          analysis,
          audioDurationSec > 0 ? audioDurationSec : undefined,
        );
        setDirectorReports((prev) => ({ ...prev, voice_sync: res.report }));
        if (res.project.target_duration_sec) {
          setAISettings((prev) => ({ ...prev, targetDurationSec: res.project.target_duration_sec! }));
        }
        applyDirectorProjectUpdate(res.project);
      } finally {
        setIsSyncingAudio(false);
      }
    },
    [applyDirectorProjectUpdate, audioDurationSec],
  );

  const handleRunAllDirectors = useCallback(async () => {
    setIsSyncingAudio(true);
    try {
      const analysis = audioBufferRef.current
        ? await decodeAudioBufferToAnalysis(audioBufferRef.current)
        : null;
      const res = runAllDirectorsPipeline(
        projectRef.current,
        styleRef.current,
        analysis,
        audioDurationSec > 0 ? audioDurationSec : undefined,
      );
      setDirectorReports(res.reports);
      if (res.project.target_duration_sec) {
        setAISettings((prev) => ({ ...prev, targetDurationSec: res.project.target_duration_sec! }));
      }
      applyDirectorProjectUpdate(res.project);
    } finally {
      setIsSyncingAudio(false);
    }
  }, [applyDirectorProjectUpdate, audioDurationSec]);

  const handleExportWebm = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExportingRef.current || projectRef.current.scenes.length === 0) return;
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setToastError('Your browser does not support local WebM canvas recording.');
      return;
    }

    pausePlayback();
    isExportingRef.current = true;
    cancelExportRef.current = false;
    setExportState({ open: true, progressPct: 0, statusText: 'Preparing canvas stream...' });

    const fps = Number(styleRef.current.fps) || 30;
    const total = getTotalDuration(projectRef.current.scenes);
    const totalFrames = Math.ceil(total * fps);

    let exportAudioCtx: AudioContext | null = null;
    let audioSource: AudioBufferSourceNode | null = null;
    let mediaStream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;

    try {
      const canvasStream = canvas.captureStream(fps);
      const tracks = [...canvasStream.getVideoTracks()];

      const hasSfxToMix =
        sfxEnabledRef.current &&
        projectRef.current.scenes.some(
          (sc) =>
            (sc.sfx_hit && sc.sfx_hit !== 'none') || collectSceneSfxEvents(sc).length > 0,
        );
      let exportAudioDest: MediaStreamAudioDestinationNode | null = null;

      if (audioBufferRef.current || hasSfxToMix) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        exportAudioCtx = new AudioCtx();
        exportAudioDest = exportAudioCtx.createMediaStreamDestination();
        if (audioBufferRef.current) {
          setExportState({ open: true, progressPct: 0, statusText: 'Decoding audio track...' });
          const decodedBuffer = await exportAudioCtx.decodeAudioData(
            audioBufferRef.current.slice(0),
          );
          audioSource = exportAudioCtx.createBufferSource();
          audioSource.buffer = decodedBuffer;
          audioSource.connect(exportAudioDest);
        }
        tracks.push(...exportAudioDest.stream.getAudioTracks());
      }

      mediaStream = new MediaStream(tracks);
      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9',
        'video/webm',
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      recorder = mimeType
        ? new MediaRecorder(mediaStream, { mimeType, videoBitsPerSecond: 6_000_000 })
        : new MediaRecorder(mediaStream);

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingStopped = new Promise<void>((resolve) => {
        if (recorder) recorder.onstop = () => resolve();
        else resolve();
      });

      recorder.start(250);
      if (exportAudioCtx && exportAudioCtx.state === 'suspended') {
        await exportAudioCtx.resume().catch(() => {});
      }
      if (audioSource) audioSource.start(0);
      if (exportAudioCtx && exportAudioDest && hasSfxToMix) {
        scheduleSfxEventsOffline(
          exportAudioCtx,
          exportAudioDest,
          projectRef.current.scenes,
          exportAudioCtx.currentTime + 0.04,
        );
      }

      const frameDurationMs = 1000 / fps;
      const startWallMs = performance.now();

      for (let frame = 0; frame <= totalFrames; frame++) {
        if (cancelExportRef.current) break;
        const simTime = Math.min(frame / fps, total);
        drawNow(simTime);
        const pct = Math.round((frame / totalFrames) * 100);
        setExportState({
          open: true,
          progressPct: pct,
          statusText: `Recording frame ${frame} / ${totalFrames} (${pct}%)`,
        });
        const targetWallMs = startWallMs + (frame + 1) * frameDurationMs;
        const waitMs = targetWallMs - performance.now();
        await new Promise((r) => setTimeout(r, waitMs > 1 ? waitMs : 0));
      }

      if (audioSource) {
        try {
          audioSource.stop();
        } catch {
          // Ignore already-stopped source
        }
      }
      if (recorder.state !== 'inactive') recorder.stop();
      await recordingStopped;

      if (!cancelExportRef.current && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeTitle = (projectRef.current.title || 'explainer-video')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
        a.download = `${safeTitle}-${styleIdRef.current}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
    } catch (err) {
      setToastError(`Video export failed: ${(err as Error).message}`);
    } finally {
      if (mediaStream) mediaStream.getTracks().forEach((t) => t.stop());
      if (exportAudioCtx) exportAudioCtx.close().catch(() => {});
      setExportState({ open: false, progressPct: 0, statusText: '' });
      isExportingRef.current = false;
      drawNow(timeRef.current);
    }
  }, [drawNow, pausePlayback]);

  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col bg-slate-950 text-slate-100 select-none">
      {/* Top Bar */}
      <header className="h-12 lg:h-14 shrink-0 bg-slate-900 border-b border-slate-800 px-3 lg:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-amber-500 flex items-center justify-center font-extrabold text-slate-950 text-xs lg:text-sm shrink-0">
            VF
          </div>
          <h1 className="text-sm lg:text-base font-bold text-white whitespace-nowrap">
            VectorFlow Studio
          </h1>
        </div>

        {/* Desktop Secondary Controls */}
        <div className="hidden lg:flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setStyleModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition whitespace-nowrap shrink-0"
          >
            <Palette className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Style JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setProjectModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition whitespace-nowrap shrink-0"
          >
            <FileJson className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
            <span>Project JSON</span>
          </button>
          <button
            type="button"
            onClick={handleNewProjectKeepStyle}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-emerald-300 transition whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Project</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setInspectorTab('skills');
              setMobileTab('skills');
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition whitespace-nowrap shrink-0 ${
              inspectorTab === 'skills'
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-300'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Skills</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAIInitialTopic('');
              setAIModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>AI Generator</span>
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden lg:flex items-center gap-1.5">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition whitespace-nowrap">
              <Music className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              <span className="max-w-[96px] truncate">{audioFileName || 'Audio'}</span>
              <input
                type="file"
                accept=".mp3,.wav,.ogg,.m4a,audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadAudio(file);
                  e.target.value = '';
                }}
              />
            </label>
            {audioFileName && (
              <button
                type="button"
                onClick={handleClearAudio}
                aria-label="Remove uploaded audio"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 border border-slate-700 text-rose-300 transition"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadJsonFile('explainer-video-skill.json', styleConfig)}
              aria-label="Download Style JSON"
              title="Download Style JSON"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 transition whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Style</span>
            </button>
            <button
              type="button"
              onClick={() => downloadJsonFile('project-scenes.json', projectData)}
              aria-label="Download Project JSON"
              title="Download Project JSON"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 transition whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Project</span>
            </button>
            <div
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-800/90 border border-slate-700 shrink-0"
              title="Master Procedural SFX Controls"
            >
              <button
                type="button"
                data-testid="master-sfx-mute-btn"
                aria-label={sfxMuted ? 'Unmute procedural SFX' : 'Mute procedural SFX'}
                onClick={() => {
                  const nextMuted = !sfxMuted;
                  setSfxMuted(nextMuted);
                  if (nextMuted) sfxEngine.stopAllLoops();
                  else void sfxEngine.unlock();
                  setProjectData((prev) => {
                    const next = { ...prev, sfx_muted: nextMuted };
                    projectRef.current = next;
                    return next;
                  });
                }}
                className={`p-1 rounded transition ${
                  sfxMuted
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'text-emerald-300 hover:bg-slate-700'
                }`}
              >
                {sfxMuted ? (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                data-testid="master-sfx-volume-slider"
                aria-label="Master SFX Volume"
                min={0}
                max={1}
                step={0.05}
                value={sfxMuted ? 0 : sfxMasterVolume}
                onChange={(e) => {
                  const nextVol = Number(e.target.value);
                  setSfxMasterVolume(nextVol);
                  if (nextVol > 0 && sfxMuted) setSfxMuted(false);
                  setProjectData((prev) => {
                    const next = {
                      ...prev,
                      sfx_master_volume: nextVol,
                      sfx_muted: nextVol > 0 ? false : prev.sfx_muted,
                    };
                    projectRef.current = next;
                    return next;
                  });
                }}
                className="w-14 accent-emerald-400 cursor-pointer h-1.5 bg-slate-900 rounded-lg"
              />
              <button
                type="button"
                data-testid="master-sfx-auto-toggle"
                aria-pressed={sfxEnabled}
                onClick={() => {
                  const nextAuto = !sfxEnabled;
                  setSfxEnabled(nextAuto);
                  if (!nextAuto) sfxEngine.stopAllLoops();
                  else void sfxEngine.unlock();
                  setProjectData((prev) => {
                    const next = { ...prev, sfx_auto_generate: nextAuto };
                    projectRef.current = next;
                    return next;
                  });
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition whitespace-nowrap ${
                  sfxEnabled
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-900 text-slate-400 border border-slate-700'
                }`}
              >
                Auto SFX
              </button>
            </div>
            <PWAInstallButton compact />
          </div>

          <button
            type="button"
            onClick={() => void handleExportWebm()}
            disabled={projectData.scenes.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] lg:min-h-0 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition whitespace-nowrap shrink-0"
          >
            <Film className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Export .webm</span>
            <span className="sm:hidden">Export</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('skills')}
            aria-label="Open Skills panel"
            className={`lg:hidden inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg border text-xs font-medium transition shrink-0 ${
              mobileTab === 'skills'
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-slate-800 border-slate-700 text-amber-300'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Skills</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open studio tools menu"
            className="lg:hidden min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition"
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {toastError && (
        <div
          role="alert"
          className="shrink-0 bg-rose-950/90 border-b border-rose-800 px-4 py-2 flex items-center justify-between gap-2 text-xs text-rose-200"
        >
          <span>{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError('')}
            aria-label="Dismiss error message"
            className="p-1 rounded hover:bg-rose-900/60"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden pb-16 lg:pb-0">
        {/* LEFT PANEL: Scene List (Desktop always, Mobile when scenes tab active) */}
        <aside
          className={`${
            mobileTab === 'scenes' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-72 shrink-0 bg-slate-900/70 lg:border-r border-slate-800 flex-col min-h-0`}
        >
          <SceneListPanel
            scenes={projectData.scenes}
            selectedSceneIndex={selectedSceneIndex}
            onSelectScene={(idx) => {
              handleSelectScene(idx);
              if (mobileTab === 'scenes') setMobileTab('preview');
            }}
            onAddScene={handleAddScene}
            onMoveScene={handleMoveScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
          />
        </aside>

        {/* CENTER STAGE: Live Style Switcher, Aspect Ratio & Canvas */}
        <section
          className={`${
            mobileTab === 'preview' ? 'flex' : 'hidden'
          } lg:flex flex-1 min-w-0 min-h-0 bg-slate-950 flex-col`}
        >
          {/* Live Render Style Switcher & Format Bar */}
          <div className="shrink-0 bg-slate-900/80 border-b border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex items-center gap-1 overflow-x-auto studio-scroll max-w-full"
              role="radiogroup"
              aria-label="Video render style"
              data-testid="style-switcher"
            >
              {STYLE_OPTIONS.map((opt) => {
                const active = styleId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`style-btn-${opt.id}`}
                    title={opt.description}
                    onClick={() => handleSelectStyleId(opt.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-indigo-600/25 border-indigo-400 text-white shadow-sm'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm border border-white/25 shrink-0"
                      style={{ background: `linear-gradient(135deg, ${opt.swatchBg} 45%, ${opt.swatchAccent} 100%)` }}
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline">{opt.label}</span>
                    <span className="sm:hidden">{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-950 p-0.5 shrink-0" role="group" aria-label="Canvas aspect ratio">
              {(['short', 'long'] as const).map((fmt) => {
                const active = (projectData.format || 'short') === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={active}
                    data-testid={`format-btn-${fmt}`}
                    onClick={() => {
                      setProjectData((prev) => {
                        const next = { ...prev, format: fmt };
                        projectRef.current = next;
                        return next;
                      });
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold transition ${
                      active ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fmt === 'short' ? '9:16' : '16:9'}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="ai-illustrate-project-btn"
              disabled={isIllustratingProject || projectData.scenes.length === 0}
              onClick={() => void handleIllustrateProjectWithAI()}
              title="Generate cohesive AI-illustrated SVGs for all assets (with matched real-world sizes) and every scene background"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-45 text-[11px] font-semibold text-white transition whitespace-nowrap shrink-0"
            >
              {isIllustratingProject ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>Illustrating...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>AI Illustrate</span>
                </>
              )}
            </button>
          </div>

          {illustrateStatusText && (
            <div
              role="status"
              data-testid="ai-illustrate-status"
              className="shrink-0 bg-emerald-950/70 border-b border-emerald-700/60 px-3 py-1.5 flex items-center gap-2 text-[11px] text-emerald-200"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-emerald-400" aria-hidden="true" />
              <span className="truncate">{illustrateStatusText}</span>
            </div>
          )}

          <div className="flex-1 min-h-0 w-full flex items-center justify-center p-3 lg:p-5 overflow-hidden">
            <canvas
              ref={canvasRef}
              width={projectData.format === 'long' ? 1920 : styleConfig.width}
              height={projectData.format === 'long' ? 1080 : styleConfig.height}
              data-testid="preview-canvas"
              data-playing={isPlaying ? 'true' : 'false'}
              data-scene-index={selectedSceneIndex}
              data-format={projectData.format || 'short'}
              data-style-id={styleId}
              aria-label={`Live ${projectData.format === 'long' ? '16:9' : '9:16'} ${styleId} video preview showing scene ${selectedSceneIndex + 1}`}
              className={`max-h-full max-w-full ${
                projectData.format === 'long' ? 'aspect-[16/9]' : 'aspect-[9/16]'
              } rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl shadow-black/70`}
            />
          </div>

          {/* Transport Bar */}
          <div className="shrink-0 bg-slate-900/90 border-t border-slate-800 px-3 lg:px-4 pt-2 pb-2.5 lg:pb-3 space-y-2">
            {/* Total vs Target Duration & Fit Control */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 font-mono tabular-nums" data-testid="duration-summary">
                <span className={isDurationMatched ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                  Total {formatTime(totalDuration)}
                </span>
                <span className="text-slate-600">/</span>
                <label className="inline-flex items-center gap-1 text-slate-300">
                  <span>Target</span>
                  <input
                    type="number"
                    aria-label="Target total video duration in seconds"
                    min={10}
                    max={600}
                    step={5}
                    value={targetDurationSec}
                    onChange={(e) => handleUpdateTargetDuration(Number(e.target.value))}
                    className="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-white focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-slate-400">s</span>
                </label>
                {!isDurationMatched && (
                  <span className="hidden sm:inline text-amber-300/90">
                    ({durationDiff > 0 ? '+' : ''}
                    {durationDiff.toFixed(1)}s)
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={projectData.scenes.length === 0 || isDurationMatched}
                onClick={handleFitToTargetDuration}
                className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-800 hover:bg-indigo-600 hover:border-indigo-500 disabled:opacity-40 disabled:hover:bg-slate-800 disabled:hover:border-slate-700 text-[11px] font-medium text-slate-200 transition whitespace-nowrap"
              >
                Fit to Target Duration
              </button>
            </div>

            <div className="flex items-center gap-2.5 lg:gap-3">
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
                className="w-11 h-11 lg:w-9 lg:h-9 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shrink-0 transition"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  pausePlayback();
                  seekTo(0);
                }}
                aria-label="Reset playhead to start"
                className="w-11 h-11 lg:w-9 lg:h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center justify-center shrink-0 transition"
              >
                <SkipBack className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <input
                  type="range"
                  aria-label="Timeline scrubber"
                  min={0}
                  max={Math.max(0.1, totalDuration)}
                  step={0.033}
                  value={clamp(currentTime, 0, totalDuration)}
                  onChange={(e) => {
                    pausePlayback();
                    seekTo(Number(e.target.value));
                  }}
                  className="w-full accent-indigo-500 cursor-pointer h-2 bg-slate-800 rounded-lg"
                />
                <div className="w-full h-1.5 flex rounded-full overflow-hidden gap-0.5 bg-slate-800/50">
                  {projectData.scenes.map((sc, idx) => {
                    const pct = (Math.max(0.5, sc.duration_sec) / (totalDuration || 1)) * 100;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        aria-label={`Jump to scene ${idx + 1}: ${sc.heading}`}
                        title={`${idx + 1}. ${sc.heading} (${sc.duration_sec}s)`}
                        style={{ width: `${pct}%` }}
                        onClick={() => handleSelectScene(idx)}
                        className={`${SEGMENT_COLORS[idx % SEGMENT_COLORS.length]} h-full transition ${
                          idx === selectedSceneIndex ? 'opacity-100' : 'opacity-65 hover:opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div
                data-testid="time-readout"
                className="text-[11px] lg:text-xs font-mono text-slate-200 tabular-nums shrink-0 bg-slate-950 border border-slate-800 px-2 lg:px-2.5 py-1.5 rounded-lg"
              >
                <span>{formatTime(currentTime)}</span>
                <span className="text-slate-600 mx-0.5">/</span>
                <span className="text-slate-400">{formatTime(totalDuration)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT INSPECTOR: Skills, Scene Properties, Voiceover & SVG Assets */}
        <aside
          className={`${
            mobileTab === 'skills' ||
            mobileTab === 'directors' ||
            mobileTab === 'inspect' ||
            mobileTab === 'voice' ||
            mobileTab === 'assets'
              ? 'flex w-full'
              : 'hidden'
          } lg:flex lg:w-80 xl:w-96 shrink-0 bg-slate-900/70 lg:border-l border-slate-800 flex-col min-h-0`}
        >
          {/* Desktop Inspector Tabs */}
          <div className="hidden lg:flex border-b border-slate-800 bg-slate-900 shrink-0" role="tablist">
            {(
              [
                { id: 'skills', label: 'Skills' },
                { id: 'directors', label: 'Directors' },
                { id: 'scene', label: 'Scene' },
                { id: 'voice', label: 'Voice' },
                { id: 'assets', label: 'Assets' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={inspectorTab === tab.id}
                onClick={() => setInspectorTab(tab.id)}
                className={`flex-1 py-2.5 text-[11px] font-semibold border-b-2 transition whitespace-nowrap px-1 ${
                  inspectorTab === tab.id
                    ? 'border-indigo-500 text-indigo-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Mobile Section Heading */}
          <div className="lg:hidden px-4 py-3 border-b border-slate-800 bg-slate-900 shrink-0">
            <h2 className="text-sm font-semibold text-white">
              {mobileTab === 'skills'
                ? 'Skill Segments'
                : mobileTab === 'directors'
                  ? 'Expert Directors'
                  : mobileTab === 'assets'
                    ? 'SVG Assets'
                    : mobileTab === 'voice'
                      ? 'Voiceover & Audio Sync'
                      : 'Scene Inspector'}
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll">
            <div
              className={
                mobileTab === 'skills'
                  ? 'block'
                  : mobileTab === 'directors' ||
                      mobileTab === 'inspect' ||
                      mobileTab === 'voice' ||
                      mobileTab === 'assets'
                    ? 'hidden'
                    : inspectorTab === 'skills'
                      ? 'block'
                      : 'hidden'
              }
            >
              <SkillsPanel
                skills={allSkills}
                activeSkillId={activeSkillId}
                projectData={projectData}
                targetLanguage={aiSettings.targetLanguage || 'en'}
                targetDurationSec={targetDurationSec}
                customPrompt={aiSettings.customPrompt ?? DEFAULT_GENERATION_PROMPT}
                sfxEnabled={sfxEnabled}
                onSelectSkill={setActiveSkillId}
                onAddCustomSkill={(sk) => setCustomSkills((prev) => [...prev, sk])}
                onDeleteCustomSkill={(id) => {
                  setCustomSkills((prev) => prev.filter((s) => s.id !== id));
                  if (activeSkillId === id) setActiveSkillId('puppetcast');
                }}
                onTogglePaperGrain={(enabled) =>
                  setProjectData((prev) => {
                    const next = { ...prev, paper_grain: enabled };
                    projectRef.current = next;
                    return next;
                  })
                }
                onToggleFormat={(fmt: VideoFormat) =>
                  setProjectData((prev) => {
                    const next = { ...prev, format: fmt };
                    projectRef.current = next;
                    return next;
                  })
                }
                onToggleSfxEnabled={setSfxEnabled}
                onChangeLanguage={(lang: TargetLanguage) => {
                  setAISettings((prev) => ({ ...prev, targetLanguage: lang }));
                  setVoiceoverSettings((prev) => ({ ...prev, language: lang }));
                }}
                onChangeDuration={handleUpdateTargetDuration}
                onChangeCustomPrompt={(prompt) =>
                  setAISettings((prev) => ({ ...prev, customPrompt: prompt }))
                }
                onGenerateInstant={(topic, fmt, dur, lang, prompt) => {
                  const chosenSkill = allSkills.find((s) => s.id === activeSkillId) || allSkills[0];
                  const generated = generateSkillOfflineProject(
                    chosenSkill,
                    topic,
                    fmt,
                    dur,
                    lang,
                    prompt,
                  );
                  loadNormalizedProject(generated);
                  setAISettings((prev) => ({
                    ...prev,
                    targetDurationSec: dur,
                    targetLanguage: lang,
                    customPrompt: prompt ?? prev.customPrompt,
                  }));
                  setMobileTab('preview');
                  setInspectorTab('scene');
                }}
                onOpenAIGenerator={(topic) => {
                  setAIInitialTopic(topic);
                  setAIModalOpen(true);
                }}
                onJumpToScene={(idx) => {
                  handleSelectScene(idx);
                  setInspectorTab('scene');
                  if (mobileTab === 'skills') setMobileTab('preview');
                }}
              />
            </div>

            <div
              className={
                mobileTab === 'directors'
                  ? 'block'
                  : mobileTab === 'inspect' ||
                      mobileTab === 'voice' ||
                      mobileTab === 'assets' ||
                      mobileTab === 'skills'
                    ? 'hidden'
                    : inspectorTab === 'directors'
                      ? 'block'
                      : 'hidden'
              }
            >
              <DirectorsPanel
                projectData={projectData}
                activeScene={activeScene}
                selectedSceneIndex={selectedSceneIndex}
                reports={directorReports}
                audioFileName={audioFileName}
                audioDurationSec={audioDurationSec}
                isSyncingAudio={isSyncingAudio}
                onRunDirector={(id) => void handleRunDirector(id)}
                onRunAllDirectors={() => void handleRunAllDirectors()}
                onJumpToScene={(idx) => {
                  handleSelectScene(idx);
                  if (mobileTab === 'directors') setMobileTab('preview');
                }}
                onSeekGlobalTime={(t) => {
                  pausePlayback();
                  seekTo(t);
                }}
                onOpenVoiceTab={() => {
                  setInspectorTab('voice');
                  setMobileTab('voice');
                }}
              />
            </div>

            <div
              className={
                mobileTab === 'assets' || mobileTab === 'voice' || mobileTab === 'skills' || mobileTab === 'directors'
                  ? 'hidden'
                  : mobileTab === 'inspect'
                    ? 'block'
                    : inspectorTab === 'scene'
                      ? 'block'
                      : 'hidden'
              }
            >
              <SceneInspectorPanel
                scene={activeScene}
                sceneIndex={selectedSceneIndex}
                assetKeys={assetKeys}
                assetMeta={projectData.asset_meta}
                styleId={styleId}
                format={projectData.format || 'short'}
                paletteNotes={projectData.ai_palette_notes}
                onUpdateScene={handleUpdateScene}
              />
            </div>

            <div
              className={
                mobileTab === 'voice'
                  ? 'block'
                  : mobileTab === 'inspect' || mobileTab === 'assets' || mobileTab === 'skills' || mobileTab === 'directors'
                    ? 'hidden'
                    : inspectorTab === 'voice'
                      ? 'block'
                      : 'hidden'
              }
            >
              <VoiceoverPanel
                scenes={projectData.scenes}
                activeScene={activeScene}
                selectedSceneIndex={selectedSceneIndex}
                voiceoverSettings={voiceoverSettings}
                aiSettings={aiSettings}
                audioFileName={audioFileName}
                audioDurationSec={audioDurationSec}
                onUpdateSettings={(patch) =>
                  setVoiceoverSettings((prev) => ({ ...prev, ...patch }))
                }
                onUploadAudio={(file) => void handleUploadAudio(file)}
                onLoadGeneratedAudio={loadAudioFromBuffer}
                onClearAudio={handleClearAudio}
                onDownloadAudio={handleDownloadAudio}
                onMatchScenesToAudio={handleMatchScenesToAudio}
                onOpenAISettings={() => setAIModalOpen(true)}
              />
            </div>

            <div
              className={
                mobileTab === 'assets'
                  ? 'block'
                  : mobileTab === 'inspect' || mobileTab === 'voice' || mobileTab === 'skills' || mobileTab === 'directors'
                    ? 'hidden'
                    : inspectorTab === 'assets'
                      ? 'block'
                      : 'hidden'
              }
            >
              <AssetsInspectorPanel
                assets={projectData.assets}
                assetMeta={projectData.asset_meta}
                selectedAssetKey={selectedAssetKey}
                sfxAssetOverrides={projectData.sfx_asset_overrides}
                assetLayers={projectData.asset_layers}
                aiSettings={aiSettings}
                styleId={styleId}
                format={projectData.format || 'short'}
                paletteNotes={projectData.ai_palette_notes}
                projectTitle={projectData.title}
                isBatchIllustrating={isIllustratingProject}
                onSelectAsset={setSelectedAssetKey}
                onCreateAsset={handleCreateAsset}
                onUpdateAsset={handleUpdateAsset}
                onUpdateAssetWithMeta={handleUpdateAssetWithMeta}
                onUpdateAssetMeta={handleUpdateAssetMeta}
                onIllustrateAllAssets={() => void handleIllustrateProjectWithAI()}
                onRequestDeleteAsset={handleRequestDeleteAsset}
                onUpdateAssetLayers={handleUpdateAssetLayers}
                onUpdateAssetSFX={(key: string, patch: AssetSFXOverride) => {
                  setProjectData((prev) => {
                    const currentOverrides = prev.sfx_asset_overrides || {};
                    const next = {
                      ...prev,
                      sfx_asset_overrides: {
                        ...currentOverrides,
                        [key]: { ...currentOverrides[key], ...patch },
                      },
                    };
                    projectRef.current = next;
                    return next;
                  });
                }}
              />
            </div>
          </div>
        </aside>
      </main>

      {/* Mobile Bottom Tab Navigation */}
      <nav
        aria-label="Mobile studio workspace navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-slate-900/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-5"
      >
        {(
          [
            { id: 'preview', label: 'Preview', Icon: Play },
            { id: 'scenes', label: 'Scenes', Icon: Layers },
            { id: 'inspect', label: 'Inspect', Icon: SlidersHorizontal },
            { id: 'voice', label: 'Voice', Icon: Volume2 },
            { id: 'assets', label: 'Assets', Icon: Shapes },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = mobileTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setMobileTab(id)}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition ${
                active ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-medium leading-none">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Overlays */}
      <StyleJsonModal
        open={styleModalOpen}
        styleConfig={styleConfig}
        onClose={() => setStyleModalOpen(false)}
        onApply={(next) => setStyleConfig(next)}
      />

      <ProjectJsonModal
        open={projectModalOpen}
        projectData={projectData}
        onClose={() => setProjectModalOpen(false)}
        onApply={loadNormalizedProject}
      />

      <AIGeneratorModal
        open={aiModalOpen}
        styleConfig={styleConfig}
        aiSettings={aiSettings}
        voiceoverSettings={voiceoverSettings}
        skills={allSkills}
        activeSkillId={activeSkillId}
        initialTopic={aiInitialTopic}
        videoFormat={projectData.format || 'short'}
        onSelectSkill={setActiveSkillId}
        onUpdateSettings={(patch) => {
          setAISettings((prev) => ({ ...prev, ...patch }));
          if (patch.targetDurationSec !== undefined) {
            setProjectData((prev) => {
              const next = { ...prev, target_duration_sec: patch.targetDurationSec };
              projectRef.current = next;
              return next;
            });
          }
        }}
        onUpdateVoiceoverSettings={(patch) =>
          setVoiceoverSettings((prev) => ({ ...prev, ...patch }))
        }
        onLoadProject={loadNormalizedProject}
        onClose={() => setAIModalOpen(false)}
      />

      <MobileMenuSheet
        open={mobileMenuOpen}
        audioFileName={audioFileName}
        aiProvider={aiSettings.provider}
        onClose={() => setMobileMenuOpen(false)}
        onOpenStyle={() => setStyleModalOpen(true)}
        onOpenProject={() => setProjectModalOpen(true)}
        onNewProject={handleNewProjectKeepStyle}
        onOpenAI={() => setAIModalOpen(true)}
        onUploadAudio={(file) => void handleUploadAudio(file)}
        onClearAudio={handleClearAudio}
        onDownloadStyle={() => downloadJsonFile('explainer-video-skill.json', styleConfig)}
        onDownloadProject={() => downloadJsonFile('project-scenes.json', projectData)}
      />

      <ConfirmModal
        open={confirmState !== null}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        destructive={confirmState?.destructive}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      <ExportOverlay
        open={exportState.open}
        progressPct={exportState.progressPct}
        statusText={exportState.statusText}
        onCancel={() => {
          cancelExportRef.current = true;
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
