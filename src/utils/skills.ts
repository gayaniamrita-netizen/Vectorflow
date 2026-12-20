import type {
  HudCard,
  PaletteMood,
  ProjectData,
  SceneItem,
  SfxBedType,
  SfxOneShotType,
  SkillDefinition,
  SkillSegmentSummary,
  StyleConfig,
  TargetLanguage,
  VideoFormat,
  WeatherType,
} from '../types/studio';
import {
  DEFAULT_GENERATION_PROMPT,
  DEFAULT_MODULAR_CHARACTER_LAYERS,
} from './defaults';
import {
  buildStrictAIPrompt,
  clamp,
  computeDurationPacing,
  fitScenesToTargetDuration,
  getTotalDuration,
  splitCaptionWords,
} from './studioLogic';

export const PUPPETCAST_BEDS: ReadonlyArray<SfxBedType> = [
  'none',
  'rain',
  'wind',
  'sea',
  'surf',
  'water',
  'room',
];

export const PUPPETCAST_SHOTS: ReadonlyArray<SfxOneShotType> = [
  'none',
  'whoosh',
  'thunder',
  'hit',
  'wood',
  'creak',
  'splash',
  'stamp',
  'pop',
  'tick',
  'chime',
  'bell',
  'hammer',
  'gull',
  'rise',
];

export const BUILTIN_SKILLS: SkillDefinition[] = [
  {
    id: 'puppetcast',
    name: 'Puppetcast 2D Story',
    badge: 'Analyzed · 24 files',
    description:
      'True-story animated 2D documentary pipeline: expressive cartoon characters, distinct beat palettes, painted paper grain, weather, HUD cards, word-timed cuts (2–4s), and synthesized Web Audio SFX.',
    builtIn: true,
    defaultFormat: 'short',
    defaultDurationSec: 45,
    defaultWpm: 155,
    defaultPaperGrain: true,
    highlightColor: '#FFC93C',
    sfxBeds: ['rain', 'wind', 'sea', 'surf', 'water', 'room'],
    sfxShots: [
      'whoosh',
      'thunder',
      'hit',
      'wood',
      'creak',
      'splash',
      'stamp',
      'pop',
      'tick',
      'chime',
      'bell',
      'hammer',
      'gull',
      'rise',
    ],
    sourceFiles: [
      'SKILL.md',
      'README.md',
      'research.md',
      'script.md',
      'shots.md',
      'kit.md',
      'lessons.md',
      'sound.md',
      'channel.md',
      'sfx.py',
      'mix.py',
      'grain.py',
      'est-timeline.py',
      'checkcues.py',
      'srt.py',
      'script2tts.py',
      'flicker.py',
      'voice.py',
      'voiceband.py',
      'tts.py',
      'stills.py',
      'ytsearch.py',
    ],
    segments: [
      {
        name: '7-Gate Pipeline',
        source: 'SKILL.md',
        summary: 'Structured production flow from topic research to final captions and upload copy.',
        rules: [
          'Flow: Topic → Script → Voice → Look → Film → Sound → Render.',
          'Supports both 9:16 Short (1080×1920) and 16:9 Long (1920×1080) from one scene box.',
          'Respectful historical cartoon figures; show the living, never gore or bodies.',
        ],
      },
      {
        name: 'Topic & Hook Rules',
        source: 'research.md · ytsearch.py',
        summary: 'Finds one strange true detail with concrete stakes and zero intro fluff.',
        rules: [
          'One clear person, one wrong choice or belief, a ticking clock, and an unbelievable number.',
          '3 title options under 60 characters carrying a concrete detail or number.',
          'First spoken sentence carries the hook alone — no greeting.',
        ],
      },
      {
        name: 'Spoken Script Grammar',
        source: 'script.md · script2tts.py',
        summary: 'Short punchy spoken beats written for text-to-speech clarity.',
        rules: [
          'Short (45–60s): 110–150 words across 8–10 parts (words = seconds × wpm / 60).',
          'Arc: strange claim → person → stakes → turn → worst moment → human cost → aftermath → closing echo.',
          'No long dashes (— / –); write numbers the way they are spoken; check every fact.',
        ],
      },
      {
        name: 'Layered Sets & Rig',
        source: 'shots.md · kit.md',
        summary: 'Depth-layered painted scenes with active character expressions and gestures.',
        rules: [
          'Camera pushes, pulls, or pans in every shot; cut every 2–4 seconds on the spoken word.',
          'Layers: sky/mood → far horizon → mid set → actors → subtle foreground prop.',
          'Vary framing shot-to-shot: wide, medium, close-up, insert, map, cross-section.',
        ],
      },
      {
        name: 'Colour, Grain & Framing',
        source: 'lessons.md · grain.py',
        summary: 'Story-arc color palettes and subtle fixed-seed painted paper grain.',
        rules: [
          'Shift palette mood per story beat (morning, peach, violet storm, rose dawn, gold finish) — never flat grey.',
          'Keep paper grain subtle (≤ 0.35 opacity) so characters stay crisp.',
          '9:16 safe zones: faces 25–65% height, captions ~72%, Big Numbers at top; ramp lightning smoothly (no 1-frame white flash).',
        ],
      },
      {
        name: 'HUD Cards & Word Timing',
        source: 'est-timeline.py · checkcues.py · srt.py',
        summary: 'On-screen story cards plus proportional word-level timing and SRT export.',
        rules: [
          'Card types: NameCard, BigNumber (animated count-up), Stamp, DateCard.',
          'Warn on shots shorter than 1.2s (reads as a glitch), long dashes, or unspelled digits.',
          'Export captions.srt in ~42-character lines broken cleanly at sentence ends.',
        ],
      },
      {
        name: 'Synthesized Sound Design',
        source: 'sound.md · sfx.py · mix.py',
        summary: '100% procedural Web Audio ambience beds and one-shot cues with zero downloads.',
        rules: [
          'Ambience beds: rain, wind, sea, surf, water, room.',
          'One-shots: whoosh (cuts), hit/pop (numbers & cards), stamp, thunder, creak, wood, splash, chime, bell, hammer, gull, rise.',
          'Master quiet moments with less audio; sidechain/duck background music under narration.',
        ],
      },
      {
        name: 'Channel Profile',
        source: 'channel.md',
        summary: 'Reusable channel pacing and highlight defaults.',
        rules: [
          'Default highlight color: #FFC93C.',
          'Default narration speed: 155 WPM.',
        ],
      },
    ],
    systemRules: [
      'Apply the PUPPETCAST 2D animated story documentary skill.',
      'Use 8–10 continuous story_beat scenes (~2–6s each) following: strange claim → person → stakes → turn → worst moment → human cost → aftermath → closing echo.',
      'Write the opening spoken sentence as an immediate concrete hook with NO greeting.',
      'Write short spoken sentences with NO long dashes (— or –).',
      'Assign a distinct palette_mood per beat so mood changes visually (morning, noon, peach, violet_storm, night, rose_dawn, gold) — never plain grey.',
      'Include optional weather ("none" | "rain" | "wind" | "storm") when the narration calls for atmosphere.',
      'Add expressive HUD cards via hud_card ({ type: "date_card" | "name_card" | "big_number" | "stamp", title, subtitle?, from_value?, to_value?, suffix? }) on key moments.',
      'Assign synthesized SFX cues: sfx_bed ("none"|"rain"|"wind"|"sea"|"surf"|"water"|"room") and sfx_hit ("none"|"whoosh"|"thunder"|"hit"|"wood"|"creak"|"splash"|"stamp"|"pop"|"tick"|"chime"|"bell"|"hammer"|"gull"|"rise").',
      'Keep faces and hero action inside 25%–65% frame height so captions at ~72% stay readable.',
      'Draw crisp period/story cartoon SVG assets on a 200x200 viewBox with bold dark outlines, flat fills, one shadow side, and one light edge.',
    ],
  },
  {
    id: 'vectorflow_default',
    name: 'VectorFlow Story Beat',
    badge: 'Built-in',
    description:
      'Clean flat-vector explainer storytelling using scene-matched backgrounds, smooth path motion, character-matched actions, and custom target durations.',
    builtIn: true,
    defaultFormat: 'short',
    defaultDurationSec: 60,
    defaultWpm: 145,
    defaultPaperGrain: false,
    highlightColor: '#f59e0b',
    sfxBeds: [],
    sfxShots: [],
    sourceFiles: ['built-in'],
    segments: [
      {
        name: 'Visual Story Beats',
        source: 'VectorFlow Core',
        summary: 'Continuous visual scenes instead of rigid slide templates.',
        rules: [
          'Full-bleed topic-matched backgrounds (clean_studio, graph_paper, minimal_white, daylight_outdoor, ocean_horizon, night_sky, space_orbit, city_skyline, interior_room, mountain_sky, tunnel_rock, comparison_backdrop).',
          'Minimal on-screen callout text; smooth cut, fade, pan_left, and zoom_through transitions.',
        ],
      },
      {
        name: 'Character-Matched Motion',
        source: 'VectorFlow Motion',
        summary: 'Physical animations matched strictly to asset type and narration.',
        rules: [
          'People walk, point_inspect, or stand_idle; machines drill_bore or operate_steady; optical devices laser_sweep or pulse_ping.',
          'Static structures stay firmly anchored.',
        ],
      },
    ],
    systemRules: [
      'Use clean flat-vector explainer scenes with smooth path motion and character-matched actions.',
    ],
  },
  {
    id: 'danuma_diagram',
    name: 'Diagram Explainer Pro',
    badge: 'Reverse-Engineered · 365s Video',
    description:
      'High-retention flat-ink motion diagram explainer: frosted caption stage, alternating outdoor/graph-paper/cutaway worlds, optical camera pushes, portal rings & curtain wipes, progressive X-ray/math overlays, and crimson kinetic captions.',
    builtIn: true,
    defaultFormat: 'short',
    defaultDurationSec: 45,
    defaultWpm: 150,
    defaultPaperGrain: false,
    highlightColor: '#DC2626',
    sfxBeds: ['room', 'wind'],
    sfxShots: ['pop', 'whoosh', 'tick', 'chime', 'hit', 'rise', 'transition'],
    sourceFiles: ['frame_strip_365s.mp4', 'audio_rms_envelope.wav', 'diagram_grammar.json'],
    segments: [
      {
        name: '3-Zone Frosted Stage',
        source: '00:00–06:05 Spatial Grid',
        summary: 'Top HUD stat & calendar badges (14%–26%), middle diagram canvas (22%–72%), and frosted white caption scrim (77%–100%).',
        rules: [
          'Keep upper corners open for dark-slate golden BigNumber pills and red-topped DateCard flip badges.',
          'Always apply a soft frosted white gradient scrim under bottom captions so dark ink + crimson active words read cleanly over dark cutaway scenes.',
        ],
      },
      {
        name: 'Flat-Ink SVG Assets',
        source: 'Unified #1E2024 3.6px Grammar',
        summary: 'Crisp flat-vector geometric silhouettes with bold dark ink outlines and clean muted fills (enable_3d_depth: false).',
        rules: [
          'Stroke every silhouette in rounded dark ink (#1E2024, 3.6px) with high-contrast focal accents (#F5A623 gold, #DC2626 crimson, #10B981 emerald).',
          'Attach white rounded pill labels with golden leader lines (anchor_offset + pill_offset) popping on spring curves.',
        ],
      },
      {
        name: 'Optical Keyframed Camera',
        source: 'CameraKeyframe Ease & Hold',
        summary: 'Stepped wide-to-closeup pushes and linear pans that lock steady during diagram callouts.',
        rules: [
          'Start wide (1.0x), push smoothly (1.45x–1.9x) onto the active crew/tool using inOutCubic, then pull back cleanly before the cut.',
          'Pair noticeable zoom jumps with subtle whoosh SFX.',
        ],
      },
      {
        name: 'Portal Ring & Curtain Wipes',
        source: '00:27 & 02:03 Transitions',
        summary: 'Alternates hard breath-pause cuts with golden portal iris zooms (zoom_through) and sliding wall wipes (wipe_left).',
        rules: [
          'Use zoom_through with transition_target when jumping from an outdoor macro view onto white graph paper math.',
          'Use wipe_left when sliding past a barrier into an interior cross-section or cutaway wall.',
        ],
      },
      {
        name: 'Progressive Diagram Overlays',
        source: '00:14 X-Ray & 03:25 Error Bars',
        summary: 'Reveal explanations step-by-step using animated primitives synced to spoken words.',
        rules: [
          'Use xray_loupe to open a dark circular cutaway inside solid objects; dashed_beam & dimension_bar for alignment; angle_arc + error_bars to visualize compounding drift.',
          'Conclude validations with spring-popped status_check (emerald) or status_error (crimson).',
        ],
      },
      {
        name: 'Micro-SFX & Breath Pacing',
        source: 'Audio Envelope · 150 WPM',
        summary: 'Ultra-clean dry narration with 0.3–0.6s pauses and tight per-event procedural Web Audio micro-SFX.',
        rules: [
          'Trigger pop on pill/pin entries, whoosh on zooms/wipes, tick on angle arcs/dimension bars, hit on red errors, and chime on breakthroughs.',
          'No heavy music drone drowning narration.',
        ],
      },
      {
        name: 'Crimson Kinetic Captions',
        source: 'Bottom Scrim Subtitles',
        summary: 'Centered 2–4 word phrase chunks in heavy ink outline with crimson (#DC2626) active-word highlighting and Sinhala ligature safety.',
        rules: [
          'Set caption_style: "kinetic_minimal" and caption_highlight_color: "#DC2626".',
          'Never break Sinhala combining marks mid-syllable; spell numbers cleanly in narration.',
        ],
      },
    ],
    systemRules: [
      'Apply the DIAGRAM EXPLAINER PRO skill reverse-engineered from high-retention motion explainers.',
      'Always set root "style_id": "diagram_explainer" and "paper_grain": false.',
      'Set "enable_3d_depth": false, "caption_style": "kinetic_minimal", "caption_highlight_color": "#DC2626", and "show_heading_overlay": false on every scene.',
      'Alternate canvas backgrounds to match each explanation phase: outdoor/establishing (daylight_outdoor, mountain_sky, ocean_horizon, city_skyline), math/charts/maps (graph_paper), hidden cross-sections (tunnel_rock, interior_room), and isolated comparisons (minimal_white).',
      'Use "wipe_left" transitions when entering cross-sections/interiors and "zoom_through" with "transition_target" when jumping into "graph_paper" breakdowns.',
      'Include stepped "camera_keyframes" (e.g., 1.0 → 1.65 → 1.0) and staggered "overlays" ("xray_loupe", "dashed_beam", "dimension_bar", "progress_mask", "angle_arc", "error_bars", "target_reticle", "status_check", "status_error").',
      'Draw crisp flat-ink SVG assets (viewBox 0 0 200 200) with uniform stroke="#1E2024" stroke-width="3.6" and clean solid fills.',
      'Write concise spoken narration (~150 WPM) with zero long dashes (—/–) and attach micro-SFX ("pop", "whoosh", "tick", "chime", "hit") to key events.',
    ],
  },
];

function extractPythonList(source: string, varName: string): string[] {
  const re = new RegExp(`^\\s*${varName}\\s*=\\s*\\[([^\\]]+)\\]`, 'm');
  const match = source.match(re);
  if (!match) return [];
  return Array.from(match[1].matchAll(/['"]([^'"]+)['"]/g)).map((m) => m[1].trim()).filter(Boolean);
}

/**
 * Analyzes uploaded skill documentation and script files (.md, .py, .json, .txt)
 * directly in the browser to construct a reusable SkillDefinition with segments.
 */
export function analyzeUploadedSkillFiles(
  files: Array<{ name: string; content: string }>,
): SkillDefinition {
  const skillMd = files.find((f) => /skill\.md$/i.test(f.name))?.content || '';
  const readmeMd = files.find((f) => /readme\.md$/i.test(f.name))?.content || '';

  // Frontmatter extraction from SKILL.md
  const fmMatch = skillMd.match(/^---\s*\n([\s\S]*?)\n---/);
  const fm = fmMatch ? fmMatch[1] : '';
  const fmName = fm.match(/^name:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  const fmDesc = fm.match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '');

  const fallbackName =
    readmeMd.match(/^#\s+(.+)$/m)?.[1]?.trim() ||
    files[0]?.name.replace(/\.[^.]+$/, '') ||
    'Custom Skill';

  const name = fmName || fallbackName;
  const description =
    fmDesc ||
    readmeMd
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.length > 24 && !l.startsWith('#') && !l.startsWith('```')) ||
    `Analyzed locally from ${files.length} uploaded file${files.length === 1 ? '' : 's'}.`;

  // Extract WPM, highlight color, SFX beds & shots from code/config files
  let defaultWpm = 150;
  let highlightColor = '#FFC93C';
  let defaultFormat: VideoFormat = 'short';
  const sfxBeds = new Set<string>();
  const sfxShots = new Set<string>();
  const segments: SkillSegmentSummary[] = [];
  const systemRules: string[] = [];

  for (const file of files) {
    const content = file.content || '';
    const wpmMatch =
      content.match(/['"]wpm['"]\s*:\s*(\d{2,3})/) ||
      content.match(/get\(\s*['"]wpm['"]\s*,\s*(\d{2,3})\s*\)/);
    if (wpmMatch) {
      const parsed = Number(wpmMatch[1]);
      if (parsed >= 80 && parsed <= 240) defaultWpm = parsed;
    }

    const hlMatch = content.match(/['"]highlight['"]\s*:\s*['"](#[0-9a-fA-F]{3,8})['"]/);
    if (hlMatch) highlightColor = hlMatch[1];

    if (/16:9/.test(content) && !/9:16/.test(content)) defaultFormat = 'long';

    if (file.name.endsWith('.py')) {
      extractPythonList(content, 'BEDS').forEach((b) => sfxBeds.add(b));
      extractPythonList(content, 'SHOTS').forEach((s) => sfxShots.add(s));
      const docMatch = content.match(/^"""([\s\S]*?)"""/);
      if (docMatch) {
        const firstLine = docMatch[1].trim().split('\n')[0].trim();
        if (firstLine) {
          segments.push({
            name: file.name.replace(/_[a-f0-9]+\.py$/i, '.py'),
            source: file.name,
            summary: firstLine,
            rules: docMatch[1]
              .trim()
              .split('\n')
              .slice(1, 4)
              .map((l) => l.trim())
              .filter(Boolean),
          });
        }
      }
    } else if (file.name.endsWith('.md') || file.name.endsWith('.txt')) {
      const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim() || file.name;
      const bullets = content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /^[-*]\s+/.test(l))
        .map((l) => l.replace(/^[-*]\s+/, '').replace(/\*\*/g, '').trim())
        .filter((l) => l.length > 10 && l.length < 220)
        .slice(0, 5);

      if (bullets.length > 0 || heading) {
        segments.push({
          name: heading.slice(0, 48),
          source: file.name,
          summary: bullets[0] || `Guidance rules extracted from ${file.name}.`,
          rules: bullets,
        });
        bullets.slice(0, 3).forEach((b) => systemRules.push(b));
      }
    }
  }

  return {
    id: `custom_${Date.now()}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
    name,
    badge: `Custom · ${files.length} file${files.length === 1 ? '' : 's'}`,
    description: description.slice(0, 260),
    builtIn: false,
    defaultFormat,
    defaultDurationSec: defaultFormat === 'long' ? 120 : 45,
    defaultWpm,
    defaultPaperGrain: files.some((f) => /grain/i.test(f.name) || /grain/i.test(f.content)),
    highlightColor,
    segments: segments.slice(0, 12),
    systemRules: systemRules.slice(0, 16),
    sfxBeds: Array.from(sfxBeds),
    sfxShots: Array.from(sfxShots),
    sourceFiles: files.map((f) => f.name),
  };
}

/**
 * Builds an AI generation prompt enriched with the selected skill's analyzed segments and rules.
 */
export function buildSkillAIPrompt(
  skill: SkillDefinition,
  style: StyleConfig,
  topic: string,
  format: VideoFormat,
  targetDurationSec: number,
  language: TargetLanguage,
  customPrompt?: string,
): { systemPrompt: string; userPrompt: string } {
  const base = buildStrictAIPrompt(style, topic, targetDurationSec, language, customPrompt);
  const aspectLabel = format === 'long' ? '16:9 widescreen (1920x1080)' : '9:16 vertical Short (1080x1920)';
  const rulesText = skill.systemRules.map((r, i) => `${i + 1}. ${r}`).join('\n');

  const extraFields =
    skill.id === 'danuma_diagram'
      ? `
ADDITIONAL DIAGRAM EXPLAINER PRO JSON FIELDS (required for authentic reverse-engineered polish):
- Root fields: "style_id": "diagram_explainer", "skill_id": "danuma_diagram", "format": "${format}", "paper_grain": false, "wpm": ${skill.defaultWpm}
- Layered parts (optional root "asset_layers"): define modular part rigs ("torso", "head", "hair", "eyes_open", "eyes_half", "eyes_closed", "mouth_neutral", "mouth_happy", "mouth_surprised", "left_arm", "right_arm", "prop", "badge") with shoulder/joint pivots ("pivotX", "pivotY")
- Per-scene defaults: "enable_3d_depth": false, "show_heading_overlay": false, "caption_style": "kinetic_minimal", "caption_highlight_color": "#DC2626"
- Transitions: use "wipe_left" (curtain wall reveal), "zoom_through" (with "transition_target": [x, y] golden iris portal), "pan_left", "fade", or "cut"
- Overlay kinds: "dashed_beam" | "dimension_bar" | "progress_mask" | "angle_arc" | "target_reticle" | "xray_loupe" | "error_bars" | "status_check" | "status_error"
- HUD cards: { "type": "big_number" | "date_card" | "stamp" | "none", "title": "...", "subtitle": "...", "from_value": 0, "to_value": 100, "suffix": "" }
- Micro-SFX cues: "pop" (callout/pin), "whoosh" (zoom/wipe), "tick" (metrics/arcs), "hit" (error), "chime" (success)`
      : skill.id === 'puppetcast' || skill.sfxShots.length > 0
        ? `
ADDITIONAL SKILL JSON FIELDS (optional per scene, use generously for cinematic story polish):
- "palette_mood": "morning" | "noon" | "peach" | "gold" | "violet_storm" | "rose_dawn" | "night"
- "weather": "none" | "rain" | "wind" | "storm"
- "hud_card": { "type": "name_card" | "big_number" | "stamp" | "date_card", "title": "...", "subtitle": "...", "from_value": 0, "to_value": 100, "suffix": "" }
- "sfx_bed": "none" | "rain" | "wind" | "sea" | "surf" | "water" | "room"
- "sfx_hit": "none" | "whoosh" | "thunder" | "hit" | "wood" | "creak" | "splash" | "stamp" | "pop" | "tick" | "chime" | "bell" | "hammer" | "gull" | "rise"
Include at project root: "skill_id": "${skill.id}", "format": "${format}", "paper_grain": ${skill.defaultPaperGrain ? 'true' : 'false'}, "wpm": ${skill.defaultWpm}.`
        : '';

  return {
    systemPrompt: `${base.systemPrompt}\n\nACTIVE SKILL: ${skill.name} (${aspectLabel})\nSKILL RULES:\n${rulesText}${extraFields}`,
    userPrompt: `${base.userPrompt}\nFormat: ${aspectLabel}. Follow the "${skill.name}" skill style, visual transitions, overlays, layered animation cues, and sound cues.`,
  };
}

function buildPuppetcastAssets(): Record<string, string> {
  return {
    narrator_lead:
      '<g stroke="#0f172a" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M72 178 L80 128 L120 128 L128 178 Z" fill="#1e293b"/><rect x="64" y="88" width="72" height="54" rx="18" fill="#d97706"/><path d="M88 88 L100 112 L112 88" fill="#f8fafc"/><path d="M96 108 L104 108 L106 132 L100 138 L94 132 Z" fill="#0f172a"/><circle cx="100" cy="60" r="26" fill="#fde68a"/><circle cx="91" cy="58" r="3" fill="#0f172a"/><circle cx="109" cy="58" r="3" fill="#0f172a"/><path d="M92 70 Q100 76 108 70" fill="none" stroke="#0f172a" stroke-width="3.5"/><path d="M72 52 Q100 28 128 52 Z" fill="#334155"/><rect x="64" y="50" width="72" height="8" rx="4" fill="#334155"/><rect x="130" y="96" width="22" height="30" rx="4" fill="#fef3c7"/></g>',
    townsperson:
      '<g stroke="#0f172a" stroke-width="5" stroke-linejoin="round"><path d="M68 178 L78 120 L122 120 L132 178 Z" fill="#4f46e5"/><rect x="68" y="86" width="64" height="44" rx="16" fill="#e11d48"/><circle cx="100" cy="58" r="24" fill="#fed7aa"/><circle cx="92" cy="56" r="3" fill="#0f172a"/><circle cx="108" cy="56" r="3" fill="#0f172a"/><path d="M93 68 Q100 73 107 68" fill="none" stroke="#0f172a" stroke-width="3"/><path d="M76 52 C74 30 126 30 124 52" fill="#451a03"/></g>',
    landmark_hall:
      '<g stroke="#0f172a" stroke-width="5" stroke-linejoin="round"><rect x="34" y="76" width="132" height="98" rx="6" fill="#f1f5f9"/><polygon points="24,78 100,28 176,78" fill="#b45309"/><rect x="52" y="96" width="24" height="30" rx="4" fill="#fef08a"/><rect x="124" y="96" width="24" height="30" rx="4" fill="#fef08a"/><rect x="86" y="122" width="28" height="52" rx="4" fill="#334155"/><line x1="20" y1="174" x2="180" y2="174" stroke="#0f172a" stroke-width="6"/></g>',
    evidence_chart:
      '<g stroke="#0f172a" stroke-width="5" stroke-linejoin="round"><rect x="40" y="34" width="120" height="136" rx="10" fill="#fef3c7"/><line x1="58" y1="62" x2="142" y2="62" stroke="#b45309" stroke-width="6"/><path d="M58 134 L82 108 L108 118 L138 78" fill="none" stroke="#e11d48" stroke-width="6" stroke-linecap="round"/><circle cx="138" cy="78" r="7" fill="#e11d48"/><line x1="58" y1="146" x2="128" y2="146" stroke="#475569" stroke-width="4"/></g>',
    signal_beacon:
      '<g stroke="#0f172a" stroke-width="5" stroke-linejoin="round"><polygon points="84,174 92,66 108,66 116,174" fill="#f8fafc"/><rect x="86" y="102" width="28" height="22" fill="#e11d48"/><rect x="82" y="54" width="36" height="18" rx="4" fill="#334155"/><circle cx="100" cy="48" r="14" fill="#fbbf24"/><polygon points="100,48 184,22 184,74" fill="rgba(251,191,36,0.38)" stroke="none"/></g>',
    archive_stamp_book:
      '<g stroke="#0f172a" stroke-width="5" stroke-linejoin="round"><rect x="36" y="42" width="128" height="118" rx="10" fill="#1e293b"/><rect x="48" y="52" width="104" height="98" rx="6" fill="#fef9c3"/><line x1="64" y1="80" x2="136" y2="80" stroke="#334155" stroke-width="5"/><line x1="64" y1="100" x2="130" y2="100" stroke="#64748b" stroke-width="4"/><line x1="64" y1="120" x2="112" y2="120" stroke="#64748b" stroke-width="4"/><circle cx="128" cy="126" r="18" fill="#e11d48"/><path d="M120 126 L126 132 L137 120" fill="none" stroke="#f8fafc" stroke-width="4"/></g>',
  };
}

/**
 * Generates an instant, playable, zero-API Puppetcast 2D story project for any topic.
 * Follows references/script.md (8-beat arc), references/lessons.md (distinct beat palettes),
 * references/kit.md (HUD cards), and references/sound.md (synthesized beds & one-shots).
 */
export function generatePuppetcastOfflineProject(
  rawTopic: string,
  format: VideoFormat = 'short',
  targetDurationSec = 45,
  language: TargetLanguage = 'en',
  customPrompt?: string,
): ProjectData {
  const topic = rawTopic.trim() || 'The Night the Harbor Vanished';
  const duration = clamp(Math.round(Number(targetDurationSec) || 45), 15, 600);
  const shortTitle = topic.length > 42 ? `${topic.slice(0, 39).trim()}...` : topic;
  const resolvedPrompt = customPrompt?.trim() || DEFAULT_GENERATION_PROMPT;

  const isSi = language === 'si';
  const beats: Array<{
    role: string;
    heading: string;
    narration: string;
    theme: SceneItem['background_theme'];
    mood: PaletteMood;
    weather: WeatherType;
    camera: SceneItem['camera'];
    transition: SceneItem['transition'];
    sfx_bed: SfxBedType;
    sfx_hit: SfxOneShotType;
    hud_card: HudCard;
    weight: number;
    placements: SceneItem['placements'];
  }> = [
    {
      role: isSi ? 'ආරම්භක අභිරහස' : 'The Hook',
      heading: isSi ? 'කිසිවෙකු නොසිතූ මොහොත' : shortTitle,
      narration: isSi
        ? `${topic} ගැන සෑම දෙනාම විශ්වාස කළ දේ එක් රැයකින් වෙනස් විය.`
        : `Everyone swore ${topic.toLowerCase()} could never happen until one quiet morning proved them wrong.`,
      theme: 'auto',
      mood: 'morning',
      weather: 'none',
      camera: 'wide',
      transition: 'fade',
      sfx_bed: 'wind',
      sfx_hit: 'whoosh',
      hud_card: { type: 'date_card', title: isSi ? 'මූලික වාර්තාව' : 'THE RECORD', subtitle: isSi ? 'සත්‍ය සිදුවීමක්' : 'A True Story' },
      weight: 1.0,
      placements: [
        { asset_id: 'landmark_hall', x: 0.66, y: 0.56, scale: 1.08, animation: 'static', label: '' },
        { asset_id: 'narrator_lead', x: 0.34, y: 0.59, from_x: 0.22, from_y: 0.59, to_x: 0.38, to_y: 0.59, scale: 1.0, animation: 'walk', label: '' },
      ],
    },
    {
      role: isSi ? 'ප්‍රධාන චරිතය' : 'The Person',
      heading: isSi ? 'සාක්ෂි සෙවූ නිලධාරියා' : 'One Careful Observer',
      narration: isSi
        ? 'එකම එක් සැලසුම්කරුවෙක් පමණක් පැරණි වාර්තා දෙස යළි බලා අවදානම දුටුවේය.'
        : 'Only one observer checked the numbers twice and noticed a quiet warning no one else wanted to hear.',
      theme: 'graph_paper',
      mood: 'noon',
      weather: 'none',
      camera: 'medium',
      transition: 'pan_left',
      sfx_bed: 'room',
      sfx_hit: 'pop',
      hud_card: { type: 'name_card', title: isSi ? 'ප්‍රධාන නිරීක්ෂකයා' : 'THE OBSERVER', subtitle: isSi ? 'වාර්තා පරීක්ෂාව' : 'First to spot the sign' },
      weight: 1.0,
      placements: [
        { asset_id: 'narrator_lead', x: 0.36, y: 0.57, scale: 1.12, animation: 'point_inspect', label: '' },
        { asset_id: 'evidence_chart', x: 0.68, y: 0.5, scale: 0.92, animation: 'zoom_in', label: '' },
      ],
    },
    {
      role: isSi ? 'අවදානම' : 'What Was at Stake',
      heading: isSi ? 'නොසලකා හළ අනතුරු ඇඟවීම' : 'Rising Odds',
      narration: isSi
        ? 'නගරයේ පිරිස වෙනසක් නොදැක සිටියදී, ඉලක්කම් භයානක ලෙස ඉහළ යන්නට පටන් ගත්තේය.'
        : 'While crowds kept moving as usual, every fresh reading climbed past the margin meant to keep them safe.',
      theme: 'city_skyline',
      mood: 'peach',
      weather: 'wind',
      camera: 'slow_zoom_in',
      transition: 'fade',
      sfx_bed: 'wind',
      sfx_hit: 'hit',
      hud_card: { type: 'big_number', title: '', subtitle: isSi ? 'අවදානම් අගය' : 'CRITICAL READINGS', from_value: 12, to_value: 94, suffix: '%' },
      weight: 1.05,
      placements: [
        { asset_id: 'evidence_chart', x: 0.5, y: 0.53, scale: 1.08, animation: 'pulse_ping', label: '' },
        { asset_id: 'townsperson', x: 0.28, y: 0.6, from_x: 0.18, from_y: 0.6, to_x: 0.36, to_y: 0.6, scale: 0.95, animation: 'walk', label: '' },
      ],
    },
    {
      role: isSi ? 'හැරවුම් ලක්ෂ්‍යය' : 'The Turn',
      heading: isSi ? 'අහස වෙනස් වූ මොහොත' : 'The Signal Flips',
      narration: isSi
        ? 'හදිසියේම කාලගුණය සහ සංඥා දැඩි වෙමින් සැබෑ පරීක්ෂාව ආරම්භ විය.'
        : 'Then the sky darkened, the wind turned sharp, and the warning beacon cut through the dusk.',
      theme: 'night_sky',
      mood: 'violet_storm',
      weather: 'storm',
      camera: 'close_up',
      transition: 'zoom_through',
      sfx_bed: 'rain',
      sfx_hit: 'thunder',
      hud_card: { type: 'stamp', title: isSi ? 'හදිසි අවස්ථාව' : 'WARNING ISSUED', subtitle: '' },
      weight: 1.15,
      placements: [
        { asset_id: 'signal_beacon', x: 0.58, y: 0.54, scale: 1.15, animation: 'pulse_ping', label: '' },
        { asset_id: 'narrator_lead', x: 0.3, y: 0.6, scale: 0.98, animation: 'stand_idle', label: '' },
      ],
    },
    {
      role: isSi ? 'තීරණාත්මක අවස්ථාව' : 'Worst Moment',
      heading: isSi ? 'අවසන් තත්පර කිහිපය' : 'Holding the Line',
      narration: isSi
        ? 'සියල්ල අවිනිශ්චිත වූ මොහොතේ, සැබෑ ධෛර්යය පෙනුණේ මිනිසුන් එකට නැගී සිටි විටය.'
        : 'When every backup plan failed at once, quick choices inside that narrow window made the difference.',
      theme: 'interior_room',
      mood: 'night',
      weather: 'rain',
      camera: 'pan_left',
      transition: 'cut',
      sfx_bed: 'surf',
      sfx_hit: 'rise',
      hud_card: { type: 'none', title: '' },
      weight: 1.1,
      placements: [
        { asset_id: 'landmark_hall', x: 0.5, y: 0.56, scale: 1.18, animation: 'static', label: '' },
        { asset_id: 'townsperson', x: 0.34, y: 0.6, from_x: 0.24, from_y: 0.6, to_x: 0.44, to_y: 0.6, scale: 0.95, animation: 'walk', label: '' },
        { asset_id: 'narrator_lead', x: 0.68, y: 0.6, scale: 0.95, animation: 'point_inspect', label: '' },
      ],
    },
    {
      role: isSi ? 'පසු විපාකය' : 'The Aftermath',
      heading: isSi ? 'අලුත් උදෑසනක ආරම්භය' : 'Morning Changed the Rules',
      narration: isSi
        ? 'පසුදා උදෑසන සිදුවීමෙන් ඉගෙනගත් පාඩම් නව නීති සහ ආරක්ෂක ක්‍රම බවට පත් විය.'
        : 'By dawn, the quiet lesson left behind rewrote the rulebook for everyone who followed.',
      theme: 'daylight_outdoor',
      mood: 'rose_dawn',
      weather: 'none',
      camera: 'wide',
      transition: 'fade',
      sfx_bed: 'sea',
      sfx_hit: 'bell',
      hud_card: { type: 'stamp', title: isSi ? 'නීති වෙනස් විය' : 'REWRITTEN', subtitle: '' },
      weight: 0.95,
      placements: [
        { asset_id: 'archive_stamp_book', x: 0.52, y: 0.54, scale: 1.08, animation: 'zoom_in', label: '' },
      ],
    },
    {
      role: isSi ? 'අවසන් පණිවිඩය' : 'Closing Echo',
      heading: isSi ? 'සැමදා මතකයේ රැඳෙන පාඩම' : 'Remember What Started It',
      narration: isSi
        ? `${topic} අපට පෙන්වා දුන්නේ කුඩා අනතුරු ඇඟවීම් කිසිදා නොසලකා නොහැරිය යුතු බවයි.`
        : `Years later, people still tell the story of ${topic.toLowerCase()} because the smallest warning spoke loudest first.`,
      theme: 'minimal_white',
      mood: 'gold',
      weather: 'none',
      camera: 'slow_zoom_in',
      transition: 'fade',
      sfx_bed: 'none',
      sfx_hit: 'chime',
      hud_card: { type: 'none', title: '' },
      weight: 1.0,
      placements: [
        { asset_id: 'narrator_lead', x: 0.42, y: 0.58, scale: 1.08, animation: 'stand_idle', label: '' },
        { asset_id: 'signal_beacon', x: 0.68, y: 0.54, scale: 0.9, animation: 'static', label: '' },
      ],
    },
  ];

  // Add extra beats seamlessly for longer target durations (e.g., 90s–300s)
  const baseScenes: SceneItem[] = beats.map((b, i) => ({
    id: `pc_${Date.now()}_${i + 1}`,
    template: 'story_beat',
    beat_role: b.role,
    transition: b.transition,
    camera: b.camera,
    background_theme: b.theme === 'auto' ? 'auto' : b.theme,
    palette_mood: b.mood,
    weather: b.weather,
    hud_card: b.hud_card,
    sfx_bed: b.sfx_bed,
    sfx_hit: b.sfx_hit,
    heading: b.heading,
    subtext: '',
    narration: b.narration,
    duration_sec: Math.round(b.weight * 6 * 10) / 10,
    placements: b.placements,
    left_title: '',
    left_text: '',
    right_title: '',
    right_text: '',
    steps: [],
    metric_value: 0,
    metric_prefix: '',
    metric_suffix: '',
    metric_label: '',
  }));

  const fittedScenes = fitScenesToTargetDuration(baseScenes, duration);

  return {
    title: topic,
    target_duration_sec: duration,
    skill_id: 'puppetcast',
    format,
    paper_grain: true,
    wpm: 155,
    custom_prompt: resolvedPrompt,
    assets: buildPuppetcastAssets(),
    scenes: fittedScenes,
  };
}

function buildDanumaDiagramAssets(): Record<string, string> {
  return {
    surveyor_lead:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><rect x="74" y="134" width="20" height="44" rx="7" fill="#334155"/><rect x="106" y="134" width="20" height="44" rx="7" fill="#334155"/><rect x="68" y="170" width="30" height="10" rx="5" fill="#1E2024"/><rect x="102" y="170" width="30" height="10" rx="5" fill="#1E2024"/><rect x="66" y="92" width="68" height="48" rx="14" fill="#F5A623"/><rect x="80" y="94" width="10" height="44" fill="#FEF3C7" stroke-width="2"/><rect x="110" y="94" width="10" height="44" fill="#FEF3C7" stroke-width="2"/><circle cx="100" cy="64" r="23" fill="#FDE68A"/><circle cx="92" cy="63" r="3" fill="#1E2024" stroke="none"/><circle cx="108" cy="63" r="3" fill="#1E2024" stroke="none"/><path d="M92 73 Q100 79 108 73" fill="none" stroke-width="3"/><path d="M74 55 C76 31 124 31 126 55 Z" fill="#F5A623"/><rect x="67" y="52" width="66" height="8" rx="4" fill="#D97706"/></g>',
    sensor_rig:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><line x1="100" y1="116" x2="60" y2="180" stroke-width="6"/><line x1="100" y1="116" x2="100" y2="182" stroke-width="6"/><line x1="100" y1="116" x2="140" y2="180" stroke-width="6"/><rect x="74" y="106" width="52" height="12" rx="4" fill="#64748B"/><path d="M72 106 L72 60 Q100 40 128 60 L128 106 Z" fill="#F5A623"/><rect x="84" y="70" width="26" height="22" rx="4" fill="#1E293B"/><rect x="118" y="68" width="22" height="18" rx="4" fill="#475569"/><circle cx="140" cy="77" r="9" fill="#EF4444"/></g>',
    target_prism:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><rect x="93" y="106" width="14" height="74" rx="4" fill="#E2E8F0"/><line x1="93" y1="130" x2="107" y2="130" stroke-width="2.5"/><line x1="93" y1="154" x2="107" y2="154" stroke-width="2.5"/><rect x="66" y="42" width="68" height="64" rx="14" fill="#F5A623"/><polygon points="100,53 123,74 100,95 77,74" fill="#10B981"/><circle cx="96" cy="70" r="4" fill="#FFFFFF" stroke="none"/></g>',
    concept_globe:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><circle cx="100" cy="100" r="68" fill="#60A5FA"/><path d="M62 66 Q88 52 106 74 Q118 92 92 108 Q68 102 62 66 Z" fill="#4ADE80"/><path d="M114 104 Q142 96 150 122 Q132 146 112 132 Q104 118 114 104 Z" fill="#4ADE80"/><ellipse cx="100" cy="100" rx="34" ry="68" fill="none" stroke-width="2.4"/><line x1="34" y1="100" x2="166" y2="100" stroke-width="2.4"/></g>',
    blueprint_monitor:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><rect x="30" y="38" width="140" height="96" rx="10" fill="#1F2429"/><rect x="40" y="48" width="120" height="76" rx="5" fill="#F8FAFC"/><path d="M52 104 L82 78 L112 92 L144 64" fill="none" stroke="#F5A623" stroke-width="5"/><circle cx="144" cy="64" r="7" fill="#DC2626"/><rect x="88" y="134" width="24" height="22" fill="#94A3B8"/><rect x="66" y="156" width="68" height="10" rx="5" fill="#475569"/></g>',
    cutter_machine:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><rect x="22" y="64" width="120" height="80" rx="12" fill="#94A3B8"/><rect x="36" y="80" width="44" height="26" rx="5" fill="#38BDF8"/><rect x="96" y="80" width="32" height="44" rx="6" fill="#E2E8F0"/><rect x="142" y="52" width="32" height="104" rx="9" fill="#F5A623"/><circle cx="158" cy="74" r="7" fill="#334155"/><circle cx="158" cy="104" r="8" fill="#334155"/><circle cx="158" cy="134" r="7" fill="#334155"/><rect x="26" y="144" width="112" height="16" rx="8" fill="#1F2429"/></g>',
    signal_satellite:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><rect x="20" y="76" width="50" height="34" rx="5" fill="#3B82F6"/><rect x="130" y="76" width="50" height="34" rx="5" fill="#3B82F6"/><rect x="78" y="66" width="44" height="54" rx="10" fill="#E2E8F0"/><circle cx="100" cy="104" r="9" fill="#10B981"/><line x1="100" y1="120" x2="100" y2="138"/><path d="M82 144 Q100 132 118 144 Z" fill="#F5A623"/></g>',
    portal_arch:
      '<g stroke="#1E2024" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><path d="M24 172 L24 88 A76 76 0 0 1 176 88 L176 172 Z" fill="#CBD5E1"/><path d="M54 172 L54 98 A46 46 0 0 1 146 98 L146 172 Z" fill="#334155"/><rect x="82" y="40" width="36" height="12" rx="4" fill="#F5A623"/><line x1="16" y1="172" x2="184" y2="172" stroke-width="5"/></g>',
  };
}

/**
 * Generates an instant, zero-API project built strictly on the reverse-engineered
 * Diagram Explainer Pro (@DanumaPodak) motion-graphics architecture.
 */
export function generateDanumaDiagramOfflineProject(
  rawTopic: string,
  format: VideoFormat = 'short',
  targetDurationSec = 45,
  language: TargetLanguage = 'en',
  customPrompt?: string,
): ProjectData {
  const topic = rawTopic.trim() || 'How Engineers Align Two Tunnels Underground';
  const duration = clamp(Math.round(Number(targetDurationSec) || 45), 15, 600);
  const resolvedPrompt = customPrompt?.trim() || DEFAULT_GENERATION_PROMPT;
  const isSi = language === 'si';
  const lower = topic.toLowerCase();
  const topicSubject = topic.replace(/^(how|why|what|when|where)\s+/i, '').trim() || topic;
  const isMountainTopic = /(tunnel|mountain|peak|bore|underground|alps|gotthard|උමග|කන්ද)/.test(lower);
  const openingTheme: SceneItem['background_theme'] = isMountainTopic
    ? 'mountain_sky'
    : /(ocean|sea|ship|water|river|සාගර|මුහුද)/.test(lower)
      ? 'ocean_horizon'
      : /(space|orbit|satellite|moon|planet|mars|අභ්‍යවකාශ|චන්ද්‍රිකා)/.test(lower)
        ? 'space_orbit'
        : 'daylight_outdoor';

  const scenes: SceneItem[] = [
    {
      id: `dd_${Date.now()}_1`,
      template: 'story_beat',
      beat_role: isSi ? 'ගැටලුව හඳුන්වාදීම' : 'Opening Mystery',
      show_heading_overlay: false,
      enable_3d_depth: false,
      transition: 'fade',
      camera: 'wide',
      camera_keyframes: [
        { t: 0, x: 0.5, y: 0.5, zoom: 1.0, ease: 'inOutCubic' },
        { t: 2.0, x: 0.48, y: 0.54, zoom: 1.48, ease: 'inOutCubic', sfx: 'whoosh' },
        { t: 5.2, x: 0.5, y: 0.5, zoom: 1.0, ease: 'inOutCubic' },
      ],
      background_theme: openingTheme,
      caption_style: 'kinetic_minimal',
      caption_highlight_color: '#DC2626',
      sfx_bed: 'wind',
      sfx_hit: 'whoosh',
      heading: '',
      subtext: '',
      narration: isSi
        ? `${topic} පිටුපස ඇති සැඟවුණු ඉංජිනේරු රහස කෙතරම් නිරවද්‍යදැයි සිතා බලන්න.`
        : `How does ${topicSubject.toLowerCase()} stay aligned down to a few tiny centimeters without a single mistake?`,
      duration_sec: 6.2,
      placements: [
        {
          asset_id: 'surveyor_lead',
          x: 0.28,
          y: 0.62,
          from_x: 0.18,
          from_y: 0.62,
          to_x: 0.32,
          to_y: 0.62,
          scale: 0.96,
          animation: 'explain',
          expression: 'talking',
          look_at: 'sensor_rig',
          label: isSi ? 'මූලික පරීක්ෂාව' : 'Field Crew',
          enter_at: 0.15,
          anchor_offset: [0, -0.34],
          pill_offset: [24, -110],
          callout_color: '#F5A623',
          sfx: 'pop',
        },
        {
          asset_id: 'sensor_rig',
          x: 0.7,
          y: 0.6,
          scale: 0.95,
          animation: 'operate_steady',
          label: isSi ? 'සංවේදකය' : 'Sensor Lock',
          enter_at: 0.45,
          anchor_offset: [0, -0.3],
          pill_offset: [-20, -110],
          callout_color: '#F5A623',
          sfx: 'pop',
        },
      ],
      overlays: [
        {
          id: 'dd_xray_1',
          kind: 'xray_loupe',
          x1: 0.52,
          y1: 0.46,
          radius: 0.135,
          label: '?',
          color: '#F5A623',
          enter_at: 1.5,
          duration: 0.65,
          sfx: 'pop',
        },
      ],
      hud_card: {
        type: 'big_number',
        title: '57',
        subtitle: isSi ? 'නිරවද්‍යතාව' : 'PRECISION SCALE',
        from_value: 0,
        to_value: 99,
        suffix: '%',
        at_pct: 0.12,
      },
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: `dd_${Date.now()}_2`,
      template: 'story_beat',
      beat_role: isSi ? 'ගණිතමය සැලැස්ම' : 'Graph Paper Math',
      show_heading_overlay: false,
      enable_3d_depth: false,
      transition: 'zoom_through',
      transition_target: [0.52, 0.46],
      camera: 'medium',
      camera_keyframes: [
        { t: 0, x: 0.5, y: 0.52, zoom: 1.0, ease: 'inOutCubic' },
        { t: 2.5, x: 0.52, y: 0.52, zoom: 1.24, ease: 'inOutCubic', sfx: 'whoosh' },
      ],
      background_theme: 'graph_paper',
      caption_style: 'kinetic_minimal',
      caption_highlight_color: '#DC2626',
      sfx_bed: 'room',
      sfx_hit: 'transition',
      heading: '',
      subtext: '',
      narration: isSi
        ? 'මතුපිට චන්ද්‍රිකා සංඥා මගින් පළමුව නිවැරදි රේඛාවක් සිතියම් ගත කරයි.'
        : 'First, reference points outside build a locked baseline so every angle stays true.',
      duration_sec: 6.4,
      placements: [
        {
          asset_id: 'sensor_rig',
          x: 0.28,
          y: 0.58,
          scale: 0.96,
          animation: 'laser_sweep',
          target_asset_id: 'target_prism',
          label: isSi ? 'මිනුම් උපකරණය' : 'Station A',
          enter_at: 0.2,
          anchor_offset: [0, -0.32],
          pill_offset: [36, -120],
          callout_color: '#F5A623',
          sfx: 'pop',
        },
        {
          asset_id: 'target_prism',
          x: 0.74,
          y: 0.56,
          scale: 0.92,
          animation: 'pulse_ping',
          label: isSi ? 'ඉලක්කය' : 'Target Prism',
          enter_at: 0.6,
          anchor_offset: [0, -0.32],
          pill_offset: [-28, -118],
          callout_color: '#10B981',
          sfx: 'pop',
        },
      ],
      overlays: [
        {
          id: 'dd_beam_2',
          kind: 'dashed_beam',
          x1: 0.34,
          y1: 0.53,
          x2: 0.72,
          y2: 0.52,
          color: '#F5A623',
          stroke_width: 4,
          enter_at: 0.85,
          duration: 0.6,
          sfx: 'tick',
        },
        {
          id: 'dd_dim_2',
          kind: 'dimension_bar',
          x1: 0.28,
          y1: 0.42,
          x2: 0.74,
          y2: 0.42,
          label: isSi ? 'මීටර් සියය' : 'Baseline Lock',
          color: '#1E2024',
          enter_at: 1.7,
          duration: 0.65,
          sfx: 'pop',
        },
      ],
      hud_card: { type: 'none', title: '' },
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: `dd_${Date.now()}_3`,
      template: 'story_beat',
      beat_role: isSi ? 'පාලන මැදිරිය' : 'Control Setup',
      show_heading_overlay: false,
      enable_3d_depth: false,
      transition: 'pan_left',
      camera: 'slow_zoom_in',
      camera_keyframes: [
        { t: 0, x: 0.5, y: 0.5, zoom: 1.0, ease: 'inOutCubic' },
        { t: 3.0, x: 0.62, y: 0.5, zoom: 1.35, ease: 'inOutCubic', sfx: 'whoosh' },
      ],
      background_theme: 'interior_room',
      caption_style: 'kinetic_minimal',
      caption_highlight_color: '#DC2626',
      sfx_bed: 'room',
      sfx_hit: 'pop',
      heading: '',
      subtext: '',
      narration: isSi
        ? 'පරිගණක තිරය මත සෑම පියවරක්ම කල්තියා ගණනය කර තහවුරු කර ගනී.'
        : 'Inside the control room, engineers plot each checkpoint before any real work begins.',
      duration_sec: 6.2,
      placements: [
        {
          asset_id: 'surveyor_lead',
          x: 0.34,
          y: 0.6,
          scale: 0.96,
          animation: 'work_type',
          look_at: 'blueprint_monitor',
          label: isSi ? 'ඉංජිනේරු' : 'Planner',
          enter_at: 0.15,
          anchor_offset: [0, -0.34],
          pill_offset: [-10, -110],
          callout_color: '#F5A623',
          sfx: 'pop',
        },
        {
          asset_id: 'blueprint_monitor',
          x: 0.66,
          y: 0.53,
          scale: 1.06,
          animation: 'static',
          label: isSi ? 'සැලසුම් තිරය' : 'Live Model',
          enter_at: 0.4,
          anchor_offset: [0, -0.3],
          pill_offset: [10, -115],
          callout_color: '#F5A623',
          sfx: 'pop',
        },
      ],
      overlays: [
        {
          id: 'dd_ret_3',
          kind: 'target_reticle',
          x1: 0.68,
          y1: 0.49,
          radius: 0.055,
          color: '#DC2626',
          enter_at: 1.8,
          duration: 0.55,
          sfx: 'tick',
        },
      ],
      hud_card: {
        type: 'date_card',
        title: isSi ? 'STAGE 01' : 'STEP 01',
        subtitle: isSi ? 'සැලසුම් අදියර' : 'Blueprint Ready',
        at_pct: 0.12,
      },
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: `dd_${Date.now()}_4`,
      template: 'story_beat',
      beat_role: isSi ? 'අභ්‍යන්තර ක්‍රියාවලිය' : 'Inside the Cutaway',
      show_heading_overlay: false,
      enable_3d_depth: false,
      transition: 'wipe_left',
      camera: 'wide',
      camera_keyframes: [
        { t: 0, x: 0.5, y: 0.52, zoom: 1.0, ease: 'inOutCubic' },
        { t: 2.6, x: 0.55, y: 0.55, zoom: 1.28, ease: 'inOutCubic', sfx: 'whoosh' },
      ],
      background_theme: 'tunnel_rock',
      caption_style: 'kinetic_minimal',
      caption_highlight_color: '#DC2626',
      sfx_bed: 'wind',
      sfx_hit: 'whoosh',
      heading: '',
      subtext: '',
      narration: isSi
        ? 'බාහිර සංඥා නැති අඳුරු කලාපය තුළ යන්ත්‍රය ඉදිරියට යන්නේ මග පෙන්වීම මත පමණි.'
        : 'Once inside the dark zone, heavy machines move forward guided only by internal bearings.',
      duration_sec: 6.6,
      placements: [
        {
          asset_id: 'cutter_machine',
          x: 0.44,
          y: 0.56,
          from_x: 0.25,
          from_y: 0.56,
          to_x: 0.54,
          to_y: 0.56,
          scale: 1.18,
          animation: 'drill_bore',
          ambient: 'vibrate',
          label: isSi ? 'ප්‍රධාන යන්ත්‍රය' : 'Core Unit',
          enter_at: 0.1,
          anchor_offset: [0.16, -0.3],
          pill_offset: [-10, -120],
          callout_color: '#F5A623',
          sfx: 'pop',
        },
        {
          asset_id: 'target_prism',
          x: 0.8,
          y: 0.51,
          scale: 0.78,
          animation: 'pulse_ping',
          label: '',
          enter_at: 0.35,
        },
      ],
      overlays: [
        {
          id: 'dd_prog_4',
          kind: 'progress_mask',
          x1: 0.22,
          y1: 0.67,
          x2: 0.78,
          y2: 0.67,
          color: '#F5A623',
          stroke_width: 16,
          label: isSi ? 'ඉදිරි ගමන' : 'ADVANCE TRACK',
          enter_at: 0.45,
          duration: 3.4,
          sfx: 'tick',
        },
        {
          id: 'dd_beam_4',
          kind: 'dashed_beam',
          x1: 0.48,
          y1: 0.51,
          x2: 0.79,
          y2: 0.51,
          color: '#F5A623',
          stroke_width: 4,
          enter_at: 0.9,
          duration: 0.55,
        },
      ],
      hud_card: { type: 'none', title: '' },
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: `dd_${Date.now()}_5`,
      template: 'story_beat',
      beat_role: isSi ? 'වැරැද්දේ බලපෑම' : 'Error Compounding',
      show_heading_overlay: false,
      enable_3d_depth: false,
      transition: 'pan_left',
      camera: 'wide',
      camera_keyframes: [
        { t: 0, x: 0.5, y: 0.5, zoom: 1.0, ease: 'inOutCubic' },
        { t: 2.8, x: 0.58, y: 0.54, zoom: 1.24, ease: 'inOutCubic', sfx: 'hit' },
      ],
      background_theme: 'graph_paper',
      caption_style: 'kinetic_minimal',
      caption_highlight_color: '#DC2626',
      sfx_bed: 'room',
      sfx_hit: 'hit',
      heading: '',
      subtext: '',
      narration: isSi
        ? 'කෝණය අංශක එකකින් වෙනස් වුවහොත් දුර යන විට විශාල දෝෂයක් ගොඩ නැගේ.'
        : 'Even a tiny one degree tilt grows into a massive gap over long distances.',
      duration_sec: 6.6,
      placements: [
        {
          asset_id: 'sensor_rig',
          x: 0.22,
          y: 0.62,
          scale: 0.85,
          animation: 'static',
          label: isSi ? 'කෝණ දෝෂය' : 'Small Drift',
          enter_at: 0.15,
          anchor_offset: [0, -0.3],
          pill_offset: [42, -110],
          callout_color: '#DC2626',
          sfx: 'pop',
        },
      ],
      overlays: [
        {
          id: 'dd_arc_5',
          kind: 'angle_arc',
          x1: 0.26,
          y1: 0.56,
          radius: 0.1,
          start_angle_deg: -24,
          end_angle_deg: 4,
          label: '1°',
          color: '#DC2626',
          enter_at: 0.6,
          duration: 0.65,
          sfx: 'tick',
        },
        {
          id: 'dd_bars_5',
          kind: 'error_bars',
          x1: 0.36,
          y1: 0.62,
          x2: 0.78,
          y2: 0.62,
          radius: 0.15,
          label: isSi ? 'වැඩිවන දෝෂය' : 'GROWING DRIFT',
          color: '#EF4444',
          enter_at: 1.4,
          duration: 1.4,
          sfx: 'hit',
        },
        {
          id: 'dd_err_5',
          kind: 'status_error',
          x1: 0.82,
          y1: 0.36,
          radius: 0.048,
          color: '#DC2626',
          enter_at: 2.9,
          duration: 0.4,
          sfx: 'hit',
        },
      ],
      hud_card: { type: 'none', title: '' },
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: `dd_${Date.now()}_6`,
      template: 'story_beat',
      beat_role: isSi ? 'නිවැරදි විසඳුම' : 'Smart Alignment',
      show_heading_overlay: false,
      enable_3d_depth: false,
      transition: 'fade',
      camera: 'wide',
      background_theme: 'minimal_white',
      caption_style: 'kinetic_minimal',
      caption_highlight_color: '#DC2626',
      sfx_bed: 'none',
      sfx_hit: 'chime',
      heading: '',
      subtext: '',
      narration: isSi
        ? 'ගෝලීය දත්ත සහ ස්වයංක්‍රීය මිනුම් එකට එකතු වී ගමන් මග නිවැරදිව සකසයි.'
        : 'Combined sensors and reference loops constantly correct the path back onto dead center.',
      duration_sec: 6.2,
      placements: [
        {
          asset_id: 'concept_globe',
          x: 0.5,
          y: 0.44,
          scale: 0.96,
          animation: 'static',
          ambient: 'spin',
          label: isSi ? 'සමතුලිත රේඛාව' : 'True Axis',
          enter_at: 0.2,
          anchor_offset: [0, -0.34],
          pill_offset: [110, -70],
          callout_color: '#10B981',
          sfx: 'pop',
        },
        {
          asset_id: 'signal_satellite',
          x: 0.24,
          y: 0.34,
          scale: 0.72,
          animation: 'orbit_float',
          label: '',
          enter_at: 0.45,
        },
        {
          asset_id: 'target_prism',
          x: 0.76,
          y: 0.62,
          scale: 0.86,
          animation: 'pulse_ping',
          label: isSi ? 'නිවැරදියි' : 'Locked',
          enter_at: 0.75,
          anchor_offset: [0, -0.3],
          pill_offset: [-40, -100],
          callout_color: '#10B981',
          sfx: 'pop',
        },
      ],
      overlays: [
        {
          id: 'dd_chk_6',
          kind: 'status_check',
          x1: 0.5,
          y1: 0.64,
          radius: 0.052,
          color: '#10B981',
          enter_at: 2.0,
          duration: 0.45,
          sfx: 'chime',
        },
      ],
      hud_card: { type: 'none', title: '' },
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
    {
      id: `dd_${Date.now()}_7`,
      template: 'story_beat',
      beat_role: isSi ? 'අවසන් ප්‍රතිඵලය' : 'Final Breakthrough',
      show_heading_overlay: false,
      enable_3d_depth: false,
      transition: 'fade',
      camera: 'wide',
      background_theme: openingTheme,
      caption_style: 'kinetic_minimal',
      caption_highlight_color: '#DC2626',
      sfx_bed: 'none',
      sfx_hit: 'chime',
      heading: '',
      subtext: '',
      narration: isSi
        ? `මේ නිසාම ${topic} ලෝකයේ විශිෂ්ටතම නිරවද්‍ය ජයග්‍රහණයක් ලෙස සාර්ථක විය.`
        : `That precision is why ${topicSubject.toLowerCase()} works seamlessly when everything connects right on target.`,
      duration_sec: 6.4,
      placements: [
        {
          asset_id: 'portal_arch',
          x: 0.54,
          y: 0.56,
          scale: 1.24,
          animation: 'static',
          label: isSi ? 'සම්පූර්ණ සාර්ථකත්වය' : 'Zero Offset',
          enter_at: 0.25,
          anchor_offset: [0, -0.34],
          pill_offset: [110, -105],
          callout_color: '#10B981',
          sfx: 'pop',
        },
        {
          asset_id: 'surveyor_lead',
          x: 0.24,
          y: 0.64,
          from_x: 0.16,
          from_y: 0.64,
          to_x: 0.28,
          to_y: 0.64,
          scale: 0.92,
          animation: 'cheer',
          expression: 'excited',
          look_at: 'portal_arch',
          action_cues: [
            { start_pct: 0, end_pct: 0.35, action: 'walk', expression: 'happy', target_asset_id: 'portal_arch' },
            { start_pct: 0.35, end_pct: 1.0, action: 'cheer', expression: 'excited', target_asset_id: 'portal_arch' },
          ],
          label: '',
        },
      ],
      overlays: [
        {
          id: 'dd_chk_7',
          kind: 'status_check',
          x1: 0.54,
          y1: 0.36,
          radius: 0.055,
          color: '#10B981',
          enter_at: 1.2,
          duration: 0.45,
          sfx: 'chime',
        },
      ],
      hud_card: {
        type: 'big_number',
        title: '8',
        subtitle: isSi ? 'අවම දෝෂය' : 'FINAL ACCURACY',
        from_value: 0,
        to_value: 100,
        suffix: '%',
        at_pct: 0.14,
      },
      left_title: '',
      left_text: '',
      right_title: '',
      right_text: '',
      steps: [],
      metric_value: 0,
      metric_prefix: '',
      metric_suffix: '',
      metric_label: '',
    },
  ];

  const fittedScenes = fitScenesToTargetDuration(scenes, duration);

  return {
    title: topic,
    target_duration_sec: duration,
    style_id: 'diagram_explainer',
    skill_id: 'danuma_diagram',
    format,
    paper_grain: false,
    wpm: 150,
    custom_prompt: resolvedPrompt,
    assets: buildDanumaDiagramAssets(),
    asset_layers: {
      surveyor_lead: structuredClone(DEFAULT_MODULAR_CHARACTER_LAYERS),
    },
    scenes: fittedScenes,
  };
}

/**
 * Unified skill-aware local project generator so selecting any skill generates
 * scenes tailored specifically to that skill's visual grammar and pacing.
 */
export function generateSkillOfflineProject(
  skill: SkillDefinition | undefined,
  rawTopic: string,
  format: VideoFormat = 'short',
  targetDurationSec = 45,
  language: TargetLanguage = 'en',
  customPrompt?: string,
): ProjectData {
  if (!skill || skill.id === 'danuma_diagram') {
    return generateDanumaDiagramOfflineProject(rawTopic, format, targetDurationSec, language, customPrompt);
  }
  if (skill.id === 'puppetcast') {
    return generatePuppetcastOfflineProject(rawTopic, format, targetDurationSec, language, customPrompt);
  }
  const base =
    skill.id === 'vectorflow_default'
      ? generateDanumaDiagramOfflineProject(rawTopic, format, targetDurationSec, language, customPrompt)
      : generatePuppetcastOfflineProject(rawTopic, format, targetDurationSec, language, customPrompt);

  return {
    ...base,
    skill_id: skill.id,
    style_id: skill.id === 'vectorflow_default' ? 'clean_vector' : base.style_id,
    paper_grain: skill.defaultPaperGrain,
    wpm: skill.defaultWpm,
  };
}

export interface QAIssue {
  severity: 'error' | 'warning';
  sceneIndex?: number;
  code: string;
  message: string;
}

export interface QAReport {
  issues: QAIssue[];
  totalWords: number;
  estimatedSecAtWpm: number;
  actualDurationSec: number;
  shortShots: number;
}

/**
 * Port of puppetcast checkcues.py + script2tts.py + lessons.md.
 * Validates pacing, shot lengths, long dashes, digits in narration, and missing assets.
 */
export function runPuppetcastQA(project: ProjectData): QAReport {
  const issues: QAIssue[] = [];
  const wpm = clamp(Number(project.wpm) || 155, 80, 240);
  const actualDurationSec = getTotalDuration(project.scenes);
  let totalWords = 0;
  let shortShots = 0;

  if (project.scenes.length === 0) {
    issues.push({
      severity: 'error',
      code: 'no_scenes',
      message: 'Project has no scenes yet.',
    });
  }

  project.scenes.forEach((sc, idx) => {
    const label = `Scene ${idx + 1}`;
    const dur = Number(sc.duration_sec) || 0;
    if (dur < 1.2) {
      shortShots += 1;
      issues.push({
        severity: 'warning',
        sceneIndex: idx,
        code: 'short_shot',
        message: `${label} lasts ${dur.toFixed(1)}s (< 1.2s may read as a glitch).`,
      });
    }

    const narr = String(sc.narration || '').trim();
    const words = splitCaptionWords(narr);
    totalWords += words.length;

    if (!narr) {
      issues.push({
        severity: 'warning',
        sceneIndex: idx,
        code: 'empty_narration',
        message: `${label} has no narration text for captions or voiceover.`,
      });
    }
    if (/[—–]/.test(narr)) {
      issues.push({
        severity: 'warning',
        sceneIndex: idx,
        code: 'long_dash',
        message: `${label} contains a long dash (—/–); rewrite as two short sentences for cleaner TTS.`,
      });
    }
    if (/\d/.test(narr)) {
      issues.push({
        severity: 'warning',
        sceneIndex: idx,
        code: 'raw_digit',
        message: `${label} contains digits in narration; spell numbers as spoken for reliable TTS.`,
      });
    }

    for (const p of sc.placements) {
      if (p.asset_id && !project.assets[p.asset_id]) {
        issues.push({
          severity: 'error',
          sceneIndex: idx,
          code: 'missing_asset',
          message: `${label} references missing SVG asset "${p.asset_id}".`,
        });
      }
    }
  });

  const estimatedSecAtWpm =
    totalWords > 0 ? Math.round(((totalWords / wpm) * 60 + 1.4) * 10) / 10 : 0;

  return {
    issues,
    totalWords,
    estimatedSecAtWpm,
    actualDurationSec,
    shortShots,
  };
}

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.min(999, Math.round((safe - Math.floor(safe)) * 1000));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Port of puppetcast est-timeline.py + srt.py.
 * Distributes word timings proportionally across each scene with natural punctuation pauses
 * and chunks output into <= 42 character lines broken cleanly at sentence endings.
 */
export function buildSrtCaptions(scenes: SceneItem[], introSec = 0.15): string {
  const timedWords: Array<{ t: string; s: number; e: number }> = [];
  let cursor = introSec;

  for (const sc of scenes) {
    const words = splitCaptionWords(sc.narration);
    const dur = Math.max(0.5, Number(sc.duration_sec) || 4);
    if (words.length === 0) {
      cursor += dur;
      continue;
    }

    const weights = words.map((w) => {
      const base = Math.max(0.18, w.length * 0.055);
      const last = w[w.length - 1] || '';
      const pause = /[.!?]/.test(last) ? 0.35 : /[,;:]/.test(last) ? 0.12 : 0;
      return base + pause;
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
    const scale = dur / totalWeight;

    let offset = 0;
    words.forEach((w, idx) => {
      const step = weights[idx] * scale;
      timedWords.push({
        t: w,
        s: cursor + offset,
        e: cursor + offset + step * 0.88,
      });
      offset += step;
    });
    cursor += dur;
  }

  const cues: Array<{ a: number; b: number; text: string }> = [];
  let line: Array<{ t: string; s: number; e: number }> = [];

  timedWords.forEach((w, i) => {
    line.push(w);
    const curLen = line.map((x) => x.t).join(' ').length;
    const nextLen = i + 1 < timedWords.length ? timedWords[i + 1].t.length : 0;
    const endsSentence = /[.?!]/.test(w.t[w.t.length - 1] || '');
    if (endsSentence || i === timedWords.length - 1 || curLen + nextLen + 1 > 42) {
      cues.push({
        a: line[0].s,
        b: line[line.length - 1].e + 0.12,
        text: line.map((x) => x.t).join(' '),
      });
      line = [];
    }
  });

  return cues
    .map((cue, idx) => {
      const end = idx < cues.length - 1 ? Math.min(cue.b, cues[idx + 1].a - 0.02) : cue.b;
      return `${idx + 1}\n${formatSrtTimestamp(cue.a)} --> ${formatSrtTimestamp(Math.max(cue.a + 0.1, end))}\n${cue.text}\n`;
    })
    .join('\n');
}

export function getSkillPacingNote(skill: SkillDefinition, durationSec: number, language: TargetLanguage): string {
  const pacing = computeDurationPacing(durationSec, language);
  const wpmWords = Math.round(((durationSec - 1.4) * skill.defaultWpm) / 60);
  return `${pacing.minScenes}–${pacing.maxScenes} shots · ~${language === 'si' ? pacing.totalWords : Math.max(20, wpmWords)} words (${skill.defaultWpm} WPM)`;
}
