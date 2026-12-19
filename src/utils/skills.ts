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
): { systemPrompt: string; userPrompt: string } {
  const base = buildStrictAIPrompt(style, topic, targetDurationSec, language);
  const aspectLabel = format === 'long' ? '16:9 widescreen (1920x1080)' : '9:16 vertical Short (1080x1920)';
  const rulesText = skill.systemRules.map((r, i) => `${i + 1}. ${r}`).join('\n');

  const extraFields =
    skill.id === 'puppetcast' || skill.sfxShots.length > 0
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
    userPrompt: `${base.userPrompt}\nFormat: ${aspectLabel}. Follow the "${skill.name}" skill style, palette progression, HUD cards, and sound cues.`,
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
): ProjectData {
  const topic = rawTopic.trim() || 'The Night the Harbor Vanished';
  const duration = clamp(Math.round(Number(targetDurationSec) || 45), 15, 600);
  const shortTitle = topic.length > 42 ? `${topic.slice(0, 39).trim()}...` : topic;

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
    assets: buildPuppetcastAssets(),
    scenes: fittedScenes,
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
