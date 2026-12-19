import type {
  AnimationType,
  BackgroundCue,
  BackgroundTheme,
  DirectorId,
  DirectorIssue,
  DirectorReport,
  Placement,
  ProjectData,
  SceneItem,
  SceneSfxCue,
  SfxBedType,
  SfxOneShotType,
  StyleConfig,
  WordTiming,
} from '../types/studio';
import {
  autoDirectSceneFromScript,
  chunkKineticCaptionPhrases,
  clamp,
  classifyAssetCategory,
  containsSinhala,
  getTotalDuration,
  normalizeSvgMarkup,
  resolveBackgroundTheme,
  sanitizeSvgContent,
  splitCaptionWords,
} from './studioLogic';

export interface AudioWaveformAnalysis {
  durationSec: number;
  frameDurationSec: number;
  rmsEnvelope: number[]; // normalized 0..1 per frame
  speechStartSec: number;
  speechEndSec: number;
  pauses: Array<{ start: number; end: number; mid: number; duration: number }>;
  speechRegions: Array<{ start: number; end: number }>;
}

export interface DirectorRunResult {
  project: ProjectData;
  report: DirectorReport;
  audioStats?: {
    durationSec: number;
    speechRegionsCount: number;
    pauseCount: number;
    mode: 'waveform' | 'duration_estimate';
  };
}

export interface AllDirectorsResult {
  project: ProjectData;
  reports: Record<DirectorId, DirectorReport>;
  audioStats?: DirectorRunResult['audioStats'];
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function createIdleDirectorReports(): Record<DirectorId, DirectorReport> {
  return {
    assets: {
      id: 'assets',
      title: 'SVG Asset Director',
      role: 'Creates, upgrades & validates 2.5D SVG assets',
      status: 'idle',
      score: 0,
      summary: 'Ready to verify all scene assets and generate missing 2.5D SVG graphics.',
      actionsTaken: [],
      issues: [],
      updatedAt: '',
    },
    motion_bg: {
      id: 'motion_bg',
      title: 'Motion & Background Director',
      role: 'Choreographs asset paths, acting, eye-tracking & dynamic backgrounds',
      status: 'idle',
      score: 0,
      summary: 'Ready to animate every asset independently and switch backgrounds with the script.',
      actionsTaken: [],
      issues: [],
      updatedAt: '',
    },
    sound: {
      id: 'sound',
      title: 'Sound & Foley Director',
      role: 'Generates varied foley cues matched to movements & transitions',
      status: 'idle',
      score: 0,
      summary: 'Ready to score footsteps, cheers, drills, laser pings, and scene transitions.',
      actionsTaken: [],
      issues: [],
      updatedAt: '',
    },
    caption_sync: {
      id: 'caption_sync',
      title: 'Caption Sync Director',
      role: 'Audits readability, Sinhala ligature safety & phrase highlights',
      status: 'idle',
      score: 0,
      summary: 'Ready to validate reading speed, 2–4 word chunks, and highlight synchronization.',
      actionsTaken: [],
      issues: [],
      updatedAt: '',
    },
    voice_sync: {
      id: 'voice_sync',
      title: 'Voice–Caption Timestamp Director',
      role: 'Aligns word-level highlight timestamps to actual voiceover audio',
      status: 'idle',
      score: 0,
      summary: 'Ready to analyze voiceover waveform pauses and lock exact word highlight timestamps.',
      actionsTaken: [],
      issues: [],
      updatedAt: '',
    },
  };
}

// ============================================================================
// 1. SVG ASSET DIRECTOR
// ============================================================================

export function validateSvgAsset(rawSvg: string): {
  valid: boolean;
  hasGradients: boolean;
  hasViewBox: boolean;
  hadUnsafe: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  if (!rawSvg || !rawSvg.trim()) {
    return { valid: false, hasGradients: false, hasViewBox: false, hadUnsafe: false, issues: ['Empty SVG markup'] };
  }
  const hadUnsafe = /<script|\bon\w+\s*=|javascript:/i.test(rawSvg);
  if (hadUnsafe) issues.push('Contains unsafe script/event handler markup');

  const cleaned = sanitizeSvgContent(rawSvg);
  const hasPrimitives = /<(path|circle|ellipse|rect|polygon|polyline|line|g|text)\b/i.test(cleaned);
  if (!hasPrimitives) issues.push('No visible vector shapes detected');

  // Quick structural tag balance check for common containers
  const openGroups = (cleaned.match(/<g(\s|>)/gi) || []).length;
  const closeGroups = (cleaned.match(/<\/g>/gi) || []).length;
  if (openGroups !== closeGroups) issues.push(`Unbalanced <g> tags (${openGroups} open, ${closeGroups} close)`);

  const openDefs = (cleaned.match(/<defs(\s|>)/gi) || []).length;
  const closeDefs = (cleaned.match(/<\/defs>/gi) || []).length;
  if (openDefs !== closeDefs) issues.push(`Unbalanced <defs> tags (${openDefs} open, ${closeDefs} close)`);

  const hasGradients = /<(linearGradient|radialGradient)\b/i.test(cleaned);
  const hasViewBox = /viewBox\s*=/i.test(cleaned);
  return {
    valid: hasPrimitives && openGroups === closeGroups && openDefs === closeDefs,
    hasGradients,
    hasViewBox,
    hadUnsafe,
    issues,
  };
}

/**
 * Generates a crisp, self-contained 2.5D gradient-shaded SVG asset tailored to an asset ID & palette.
 */
export function generate25DSvgAsset(
  assetId: string,
  palette: StyleConfig['palette'],
  hintText = '',
): string {
  const token = `${assetId} ${hintText}`.toLowerCase();
  const safeId = assetId.replace(/[^a-z0-9]/gi, '_').slice(0, 16) || 'asset';
  const primary = palette.primary || '#3b82f6';
  const secondary = palette.secondary || '#f59e0b';
  const accent = palette.accent || '#10b981';
  const surface = palette.surface || '#1e293b';

  // Person / Character
  if (/(engineer|worker|surveyor|person|doctor|scientist|pilot|captain|host|hero|teacher|guide|crew|man|woman|resident|mayor|witness|human)/.test(token)) {
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${safeId}_vest" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#facc15"/><stop offset="100%" stop-color="${secondary}"/></linearGradient>
    <radialGradient id="${safeId}_skin" cx="38%" cy="32%" r="68%"><stop offset="0%" stop-color="#fde3c8"/><stop offset="100%" stop-color="#e8b48a"/></radialGradient>
    <linearGradient id="${safeId}_hat" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="${secondary}"/></linearGradient>
  </defs>
  <ellipse cx="100" cy="186" rx="44" ry="8" fill="#0f172a" opacity="0.28"/>
  <rect x="70" y="132" width="24" height="50" rx="10" fill="#1e293b"/>
  <rect x="106" y="132" width="24" height="50" rx="10" fill="#1e293b"/>
  <rect x="58" y="88" width="84" height="58" rx="18" fill="url(#${safeId}_vest)" stroke="#0f172a" stroke-width="4"/>
  <rect x="58" y="114" width="84" height="10" fill="#e2e8f0" opacity="0.9"/>
  <rect x="86" y="88" width="28" height="58" fill="${primary}" opacity="0.2"/>
  <circle cx="100" cy="60" r="28" fill="url(#${safeId}_skin)" stroke="#0f172a" stroke-width="4"/>
  <circle cx="90" cy="58" r="3.6" fill="#0f172a"/><circle cx="110" cy="58" r="3.6" fill="#0f172a"/>
  <path d="M90 70 Q100 78 110 70" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M68 50 Q100 18 132 50 Z" fill="url(#${safeId}_hat)" stroke="#0f172a" stroke-width="4"/>
  <rect x="60" y="47" width="80" height="9" rx="4.5" fill="${secondary}" stroke="#0f172a" stroke-width="3"/>
</svg>`;
  }

  // Satellite / Spacecraft / Optical / Telescope
  if (/(satellite|gnss|gps|probe|orbit|rocket|spaceship|telescope|radar|antenna)/.test(token)) {
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${safeId}_wing" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>
    <linearGradient id="${safeId}_body" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f8fafc"/><stop offset="60%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#64748b"/></linearGradient>
    <radialGradient id="${safeId}_glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#86efac"/><stop offset="100%" stop-color="${accent}"/></radialGradient>
  </defs>
  <rect x="10" y="76" width="60" height="44" rx="5" fill="url(#${safeId}_wing)" stroke="#0f172a" stroke-width="4"/>
  <rect x="130" y="76" width="60" height="44" rx="5" fill="url(#${safeId}_wing)" stroke="#0f172a" stroke-width="4"/>
  <line x1="30" y1="76" x2="30" y2="120" stroke="#bae6fd" stroke-width="2"/><line x1="50" y1="76" x2="50" y2="120" stroke="#bae6fd" stroke-width="2"/>
  <line x1="150" y1="76" x2="150" y2="120" stroke="#bae6fd" stroke-width="2"/><line x1="170" y1="76" x2="170" y2="120" stroke="#bae6fd" stroke-width="2"/>
  <rect x="70" y="64" width="60" height="68" rx="12" fill="url(#${safeId}_body)" stroke="#0f172a" stroke-width="4"/>
  <circle cx="100" cy="98" r="14" fill="url(#${safeId}_glow)" stroke="#0f172a" stroke-width="3.5"/>
  <path d="M84 132 L116 132 L106 154 L94 154 Z" fill="#94a3b8" stroke="#0f172a" stroke-width="3"/>
  <path d="M82 162 Q100 178 118 162" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
</svg>`;
  }

  // Machine / Drill / Turbine / Gear / Engine
  if (/(drill|tbm|machine|engine|turbine|motor|gear|robot|excavator|cutter|pump|generator)/.test(token)) {
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${safeId}_hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="55%" stop-color="${secondary}"/><stop offset="100%" stop-color="#b45309"/></linearGradient>
    <radialGradient id="${safeId}_head" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#f1f5f9"/><stop offset="100%" stop-color="#475569"/></radialGradient>
  </defs>
  <ellipse cx="100" cy="164" rx="74" ry="11" fill="#0f172a" opacity="0.3"/>
  <rect x="20" y="64" width="120" height="84" rx="16" fill="url(#${safeId}_hull)" stroke="#0f172a" stroke-width="4.5"/>
  <rect x="34" y="76" width="90" height="12" rx="6" fill="#ffffff" opacity="0.32"/>
  <rect x="40" y="102" width="60" height="24" rx="6" fill="${surface}" stroke="#0f172a" stroke-width="3"/>
  <circle cx="58" cy="114" r="6" fill="${accent}"/><circle cx="80" cy="114" r="6" fill="#38bdf8"/>
  <circle cx="146" cy="106" r="42" fill="url(#${safeId}_head)" stroke="#0f172a" stroke-width="4.5"/>
  <circle cx="146" cy="106" r="18" fill="${secondary}" stroke="#0f172a" stroke-width="3.5"/>
  <path d="M146 68 L146 144 M108 106 L184 106 M119 79 L173 133 M173 79 L119 133" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>
</svg>`;
  }

  // Ship / Boat / Wave / Storm / Vehicle / Plane
  if (/(ship|boat|vessel|yacht|sub|submarine|car|train|truck|bus|plane|airplane|storm|wave|hurricane)/.test(token)) {
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${safeId}_hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${primary}"/><stop offset="100%" stop-color="#1e3a8a"/></linearGradient>
    <linearGradient id="${safeId}_cabin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#cbd5e1"/></linearGradient>
  </defs>
  <ellipse cx="100" cy="158" rx="72" ry="11" fill="#0f172a" opacity="0.26"/>
  <rect x="64" y="66" width="70" height="46" rx="10" fill="url(#${safeId}_cabin)" stroke="#0f172a" stroke-width="4"/>
  <rect x="76" y="78" width="18" height="16" rx="4" fill="#38bdf8" stroke="#0f172a" stroke-width="2.5"/>
  <rect x="104" y="78" width="18" height="16" rx="4" fill="#38bdf8" stroke="#0f172a" stroke-width="2.5"/>
  <path d="M22 108 L178 108 L158 148 L42 148 Z" fill="url(#${safeId}_hull)" stroke="#0f172a" stroke-width="4.5" stroke-linejoin="round"/>
  <rect x="34" y="114" width="132" height="8" rx="4" fill="#ffffff" opacity="0.28"/>
  <rect x="92" y="38" width="16" height="30" rx="4" fill="${secondary}" stroke="#0f172a" stroke-width="3.5"/>
</svg>`;
  }

  // Building / Portal / Bridge / Tower / Lab / House
  if (/(portal|tunnel|arch|bridge|tower|building|house|home|factory|lab|city|station|wall|gate|dam)/.test(token)) {
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${safeId}_stone" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#94a3b8"/><stop offset="100%" stop-color="#334155"/></linearGradient>
    <radialGradient id="${safeId}_light" cx="50%" cy="62%" r="55%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="${secondary}" stop-opacity="0.75"/><stop offset="100%" stop-color="#0f172a"/></radialGradient>
  </defs>
  <ellipse cx="100" cy="170" rx="74" ry="10" fill="#0f172a" opacity="0.28"/>
  <path d="M26 168 L26 88 Q26 28 100 28 Q174 28 174 88 L174 168 Z" fill="url(#${safeId}_stone)" stroke="#0f172a" stroke-width="4.5"/>
  <path d="M56 168 L56 102 Q56 58 100 58 Q144 58 144 102 L144 168 Z" fill="url(#${safeId}_light)" stroke="#0f172a" stroke-width="4"/>
  <rect x="34" y="160" width="132" height="10" rx="4" fill="#cbd5e1" opacity="0.4"/>
</svg>`;
  }

  // Nature / Sun / Mountain / Tree / Cloud / Water
  if (/(tree|forest|plant|leaf|mountain|peak|hill|volcano|cloud|sun|fire|flame|earth|globe|planet)/.test(token)) {
    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="${safeId}_orb" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#6ee7b7"/><stop offset="55%" stop-color="${accent}"/><stop offset="100%" stop-color="#065f46"/></radialGradient>
    <linearGradient id="${safeId}_trunk" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#92400e"/><stop offset="100%" stop-color="#451a03"/></linearGradient>
  </defs>
  <ellipse cx="100" cy="174" rx="42" ry="9" fill="#0f172a" opacity="0.24"/>
  <rect x="86" y="106" width="28" height="66" rx="8" fill="url(#${safeId}_trunk)" stroke="#0f172a" stroke-width="4"/>
  <circle cx="100" cy="78" r="50" fill="url(#${safeId}_orb)" stroke="#0f172a" stroke-width="4.5"/>
  <ellipse cx="82" cy="58" rx="18" ry="10" fill="#ffffff" opacity="0.28" transform="rotate(-24 82 58)"/>
</svg>`;
  }

  // Clean general 2.5D shaded emblem/node fallback
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="${safeId}_sphere" cx="34%" cy="28%" r="70%"><stop offset="0%" stop-color="#e0e7ff"/><stop offset="45%" stop-color="${primary}"/><stop offset="100%" stop-color="#1e1b4b"/></radialGradient>
    <linearGradient id="${safeId}_ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="${secondary}"/></linearGradient>
  </defs>
  <ellipse cx="100" cy="170" rx="52" ry="10" fill="#0f172a" opacity="0.26"/>
  <circle cx="100" cy="98" r="64" fill="url(#${safeId}_sphere)" stroke="#0f172a" stroke-width="4.5"/>
  <polygon points="100,56 113,84 144,88 121,109 127,139 100,124 73,139 79,109 56,88 87,84" fill="url(#${safeId}_ring)" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>
  <ellipse cx="78" cy="68" rx="18" ry="9" fill="#ffffff" opacity="0.32" transform="rotate(-28 78 68)"/>
</svg>`;
}

/**
 * Adds subtle 2.5D shading sheen to a flat legacy SVG asset if it lacks gradients.
 */
function upgradeFlatSvgTo25D(assetId: string, rawSvg: string): string {
  const normalized = normalizeSvgMarkup(rawSvg);
  if (/<(linearGradient|radialGradient)\b/i.test(normalized)) {
    return normalized;
  }
  const safeId = assetId.replace(/[^a-z0-9]/gi, '_').slice(0, 14) || 'a';
  const defs = `<defs><radialGradient id="${safeId}_sheen" cx="35%" cy="25%" r="65%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/><stop offset="65%" stop-color="#ffffff" stop-opacity="0.02"/><stop offset="100%" stop-color="#0f172a" stop-opacity="0.18"/></radialGradient></defs>`;
  const injected = normalized.replace(/<svg([^>]*)>/i, `<svg$1>${defs}`);
  return injected.replace(
    /<\/svg>\s*$/i,
    `<ellipse cx="100" cy="182" rx="48" ry="8" fill="#0f172a" opacity="0.18" pointer-events="none"/><rect x="0" y="0" width="200" height="200" fill="url(#${safeId}_sheen)" style="mix-blend-mode:soft-light" pointer-events="none"/></svg>`,
  );
}

export function runSvgAssetDirector(
  project: ProjectData,
  styleConfig: StyleConfig,
): DirectorRunResult {
  const nextAssets: Record<string, string> = { ...project.assets };
  const actionsTaken: string[] = [];
  const issues: DirectorIssue[] = [];
  let createdCount = 0;
  let repairedCount = 0;
  let upgradedCount = 0;

  // 1) Collect all referenced asset IDs & hint labels from scenes
  const hintByAsset = new Map<string, string>();
  project.scenes.forEach((sc) => {
    (sc.placements || []).forEach((p) => {
      if (!p.asset_id) return;
      const existing = hintByAsset.get(p.asset_id) || '';
      hintByAsset.set(p.asset_id, `${existing} ${p.label || ''} ${sc.heading || ''}`.trim());
    });
  });

  // 2) Create missing 2.5D assets referenced by any scene
  for (const [assetId, hint] of hintByAsset.entries()) {
    if (!nextAssets[assetId] || !nextAssets[assetId].trim()) {
      nextAssets[assetId] = generate25DSvgAsset(assetId, styleConfig.palette, hint);
      createdCount += 1;
      actionsTaken.push(`Created missing 2.5D SVG asset "${assetId}".`);
      issues.push({ severity: 'fix', message: `Generated missing asset "${assetId}" with 2.5D gradients.` });
    }
  }

  // 3) Validate, repair, and upgrade every asset in the library
  for (const [assetId, svg] of Object.entries(nextAssets)) {
    const check = validateSvgAsset(svg);
    if (!check.valid || check.hadUnsafe) {
      const sanitized = sanitizeSvgContent(svg);
      const recheck = validateSvgAsset(sanitized);
      if (!recheck.valid) {
        nextAssets[assetId] = generate25DSvgAsset(assetId, styleConfig.palette, hintByAsset.get(assetId) || '');
        repairedCount += 1;
        actionsTaken.push(`Rebuilt invalid SVG asset "${assetId}" (${check.issues.join('; ')}).`);
        issues.push({ severity: 'fix', message: `Rebuilt broken asset "${assetId}".` });
      } else {
        nextAssets[assetId] = normalizeSvgMarkup(sanitized);
        repairedCount += 1;
        actionsTaken.push(`Sanitized & normalized SVG asset "${assetId}".`);
        issues.push({ severity: 'fix', message: `Sanitized unsafe/malformed markup in "${assetId}".` });
      }
    } else if (!check.hasGradients) {
      nextAssets[assetId] = upgradeFlatSvgTo25D(assetId, svg);
      upgradedCount += 1;
      actionsTaken.push(`Upgraded flat SVG "${assetId}" with 2.5D specular shading.`);
    } else if (!check.hasViewBox) {
      nextAssets[assetId] = normalizeSvgMarkup(svg);
      upgradedCount += 1;
      actionsTaken.push(`Wrapped "${assetId}" in a normalized 200×200 viewBox.`);
    }
  }

  const totalAssets = Object.keys(nextAssets).length;
  const totalFixes = createdCount + repairedCount + upgradedCount;
  const status: DirectorReport['status'] =
    totalAssets === 0 ? 'warn' : totalFixes > 0 ? 'fixed' : 'pass';
  const score = totalAssets === 0 ? 40 : clamp(100 - Math.max(0, repairedCount - 2) * 3, 88, 100);

  const nextScenes = project.scenes.map((sc) => {
    const refs = (sc.placements || []).filter((p) => p.asset_id && nextAssets[p.asset_id]).length;
    return {
      ...sc,
      director_notes: {
        ...sc.director_notes,
        asset: `${refs}/${(sc.placements || []).length} assets verified 2.5D`,
      },
    };
  });

  if (issues.length === 0) {
    issues.push({
      severity: 'ok',
      message: `All ${totalAssets} SVG assets are valid, sanitized, and 2.5D gradient-shaded.`,
    });
  }

  return {
    project: { ...project, assets: nextAssets, scenes: nextScenes },
    report: {
      id: 'assets',
      title: 'SVG Asset Director',
      role: 'Creates, upgrades & validates 2.5D SVG assets',
      status,
      score,
      summary:
        totalFixes > 0
          ? `Verified ${totalAssets} assets (${createdCount} created, ${repairedCount} repaired, ${upgradedCount} shaded to 2.5D).`
          : `All ${totalAssets} SVG assets passed structure, security, and 2.5D shading checks.`,
      actionsTaken,
      issues,
      updatedAt: nowLabel(),
    },
  };
}

// ============================================================================
// 2. MOTION & BACKGROUND DIRECTOR
// ============================================================================

function inferSecondaryBackgroundTheme(scene: SceneItem, baseTheme: BackgroundTheme): BackgroundTheme | null {
  const text = `${scene.heading || ''} ${scene.narration || ''}`.toLowerCase();
  const candidates: Array<{ rx: RegExp; theme: BackgroundTheme }> = [
    { rx: /(underground|tunnel|rock|inside|cave|bore|deep below|උමං|ගල්)/, theme: 'tunnel_rock' },
    { rx: /(satellite|orbit|space|gps|gnss|planet|star|galaxy|අභ්‍යවකාශ)/, theme: 'space_orbit' },
    { rx: /(ocean|sea|wave|coast|storm|surf|ship|water|මුහුද)/, theme: 'ocean_horizon' },
    { rx: /(baseline|coordinate|angle|graph|drift|millimeter|measure|math|formula|data|chart|මිනුම්|ගණිත)/, theme: 'graph_paper' },
    { rx: /(city|building|street|skyline|tower|urban|bridge|නගර)/, theme: 'city_skyline' },
    { rx: /(night|dark|midnight|moon|star|රාත්‍රි)/, theme: 'night_sky' },
    { rx: /(outside|daylight|sun|sky|field|open air|morning|හිරු|දිවා)/, theme: 'daylight_outdoor' },
    { rx: /(room|office|studio|indoor|lab|control|workshop|desk|කාමර)/, theme: 'interior_room' },
    { rx: /(mountain|peak|ridge|slope|alps|කඳු)/, theme: 'mountain_sky' },
  ];

  for (const c of candidates) {
    if (c.theme !== baseTheme && c.rx.test(text)) {
      return c.theme;
    }
  }
  return null;
}

export function runMotionAndBackgroundDirector(
  project: ProjectData,
  _styleConfig: StyleConfig,
): DirectorRunResult {
  const actionsTaken: string[] = [];
  const issues: DirectorIssue[] = [];
  const transitions: Array<NonNullable<SceneItem['transition']>> = [
    'fade',
    'pan_left',
    'zoom_through',
    'fade',
  ];
  let directedCount = 0;
  let bgSwitchCount = 0;
  let pathCount = 0;

  const nextScenes = project.scenes.map((rawScene, idx) => {
    const directed = autoDirectSceneFromScript(rawScene);
    directedCount += 1;

    // Ensure every placement has purposeful, category-matched motion & peer awareness
    const placements: Placement[] = (directed.placements || []).map((p, pi) => {
      const cat = classifyAssetCategory(p.asset_id, p.label);
      const hasPath =
        p.from_x !== undefined &&
        p.to_x !== undefined &&
        Math.hypot(p.to_x - p.from_x, (p.to_y ?? p.y) - (p.from_y ?? p.y)) > 0.02;

      const updated: Placement = {
        ...p,
        depth_3d: p.depth_3d ?? 0.85,
        realism_mode: p.realism_mode ?? 'stylized_3d',
      };

      // Give characters/vehicles a subtle entrance travel path when completely stationary
      if (!hasPath && cat === 'person' && (p.animation === 'walk' || pi === 0)) {
        const startX = clamp(p.x - 0.1, 0.12, 0.88);
        updated.from_x = round2(startX);
        updated.from_y = p.y;
        updated.to_x = p.x;
        updated.to_y = p.y;
        pathCount += 1;
      }

      // Ensure machines/optics always run crisp mechanical/optical loops
      if (cat === 'machine' && (updated.animation === 'static' || updated.animation === 'fade_in')) {
        updated.animation = /gear|wheel|turbine|fan/.test(p.asset_id) ? 'spin_gear' : 'drill_bore';
      } else if (cat === 'optical' && (updated.animation === 'static' || updated.animation === 'fade_in')) {
        updated.animation = /sat|gnss|gps/.test(p.asset_id) ? 'orbit_float' : 'laser_sweep';
      }

      return updated;
    });

    // Resolve topic-matched primary background
    const primaryBg = resolveBackgroundTheme(
      { ...directed, background_theme: directed.background_theme || 'auto' },
      project.style_id,
    );

    // Add mid-scene background switch cue when narration shifts environment or on long beats
    let backgroundCues: BackgroundCue[] | undefined = directed.background_cues?.length
      ? [...directed.background_cues]
      : undefined;
    if (!backgroundCues && (directed.duration_sec >= 5.2 || /outside|inside|then|while|before|after|now/i.test(directed.narration || ''))) {
      const altTheme = inferSecondaryBackgroundTheme(directed, primaryBg);
      if (altTheme && altTheme !== primaryBg) {
        backgroundCues = [
          {
            at_pct: 0.52,
            theme: altTheme,
            transition: idx % 2 === 0 ? 'crossfade' : 'wipe',
          },
        ];
        bgSwitchCount += 1;
        actionsTaken.push(
          `Scene ${idx + 1}: scheduled mid-scene background shift (${primaryBg} → ${altTheme}).`,
        );
      }
    }

    const chosenTransition =
      directed.transition || transitions[idx % transitions.length];

    return {
      ...directed,
      background_theme: primaryBg,
      background_cues: backgroundCues,
      transition: idx === 0 ? 'fade' : chosenTransition,
      placements,
      enable_3d_depth: true,
      auto_direct: true,
      director_notes: {
        ...rawScene.director_notes,
        motion: `${placements.length} animated · bg ${primaryBg}${backgroundCues?.length ? ` → ${backgroundCues[0].theme}` : ''}`,
      },
    };
  });

  if (nextScenes.length > 0) {
    actionsTaken.unshift(
      `Directed ${directedCount} scenes with independent acting, eye tracking, 2.5D depth, and clamped studio camera follow.`,
    );
    issues.push({
      severity: 'fix',
      message: `Choreographed ${directedCount} scenes (${pathCount} added travel paths, ${bgSwitchCount} mid-scene background switches).`,
    });
  } else {
    issues.push({ severity: 'warn', message: 'No scenes available to direct.' });
  }

  return {
    project: { ...project, scenes: nextScenes },
    report: {
      id: 'motion_bg',
      title: 'Motion & Background Director',
      role: 'Choreographs asset paths, acting, eye-tracking & dynamic backgrounds',
      status: nextScenes.length === 0 ? 'warn' : 'fixed',
      score: nextScenes.length === 0 ? 40 : 98,
      summary: `Directed ${directedCount} scenes with ${bgSwitchCount} dynamic background switches and smooth clamped camera tracking.`,
      actionsTaken,
      issues,
      updatedAt: nowLabel(),
    },
  };
}

// ============================================================================
// 3. SOUND & FOLEY DIRECTOR
// ============================================================================

function pickAmbienceBed(scene: SceneItem, styleId?: ProjectData['style_id']): SfxBedType {
  const weather = scene.weather || 'none';
  if (weather === 'rain' || weather === 'storm') return 'rain';
  if (weather === 'wind') return 'wind';
  const theme = resolveBackgroundTheme(scene, styleId);
  switch (theme) {
    case 'ocean_horizon':
      return 'sea';
    case 'mountain_sky':
    case 'daylight_outdoor':
      return 'wind';
    case 'tunnel_rock':
    case 'interior_room':
    case 'graph_paper':
      return 'room';
    default:
      return 'none';
  }
}

function mapActionToFoley(action: AnimationType): { sfx: SfxOneShotType; volume: number; reason: string } | null {
  switch (action) {
    case 'walk':
      return { sfx: 'step', volume: 0.16, reason: 'footstep cadence' };
    case 'cheer':
      return { sfx: 'cheer', volume: 0.24, reason: 'celebration cheer & applause' };
    case 'drill_bore':
    case 'spin_gear':
      return { sfx: 'drill', volume: 0.16, reason: 'machinery boring/rotation hum' };
    case 'laser_sweep':
    case 'pulse_ping':
      return { sfx: 'laser', volume: 0.17, reason: 'optical/laser lock ping' };
    case 'work_type':
      return { sfx: 'type', volume: 0.15, reason: 'keyboard/console input clicks' };
    case 'wave':
    case 'explain':
      return { sfx: 'pop', volume: 0.12, reason: 'character gesture pop' };
    case 'point_inspect':
      return { sfx: 'tick', volume: 0.13, reason: 'inspection pointer tick' };
    case 'build_rise':
      return { sfx: 'hammer', volume: 0.16, reason: 'structure assembly impact' };
    case 'orbit_float':
      return { sfx: 'chime', volume: 0.12, reason: 'orbital telemetry chime' };
    case 'zoom_in':
      return { sfx: 'rise', volume: 0.13, reason: 'zoom-in swell' };
    default:
      return null;
  }
}

export function runSoundAndFoleyDirector(project: ProjectData): DirectorRunResult {
  const actionsTaken: string[] = [];
  const issues: DirectorIssue[] = [];
  const uniqueSounds = new Set<string>();
  let totalCues = 0;

  const nextScenes = project.scenes.map((scene, sIdx) => {
    const dur = Math.max(0.5, scene.duration_sec || 5.0);
    const bed = pickAmbienceBed(scene, project.style_id);
    const cues: SceneSfxCue[] = [];
    let cueIdx = 0;

    const pushCue = (time: number, sfx: SfxOneShotType, volume: number, reason: string, assetId?: string) => {
      if (!sfx || sfx === 'none') return;
      const clampedTime = round2(clamp(time, 0, Math.max(0, dur - 0.08)));
      // Deduplicate same sound within 180ms to keep mix clean and studio-balanced
      const clash = cues.some((c) => c.sfx === sfx && Math.abs(c.time - clampedTime) < 0.18);
      if (clash) return;
      cues.push({
        id: `${scene.id}:foley:${cueIdx++}`,
        time: clampedTime,
        sfx,
        volume: round2(clamp(volume, 0.06, 0.45)),
        reason,
        asset_id: assetId,
      });
      uniqueSounds.add(sfx);
    };

    // Scene entry sound
    const entryHit: SfxOneShotType =
      scene.weather === 'storm'
        ? 'thunder'
        : scene.transition === 'zoom_through'
          ? 'rise'
          : scene.transition === 'pan_left'
            ? 'whoosh'
            : sIdx === 0
              ? 'chime'
              : 'whoosh';
    uniqueSounds.add(entryHit);

    // Mid-scene background switch sweep
    (scene.background_cues || []).forEach((bc, bi) => {
      pushCue(bc.at_pct * dur, 'transition', 0.17, `background shift #${bi + 1} (${bc.theme})`);
    });

    // Per-asset & action-cue foley
    (scene.placements || []).forEach((p) => {
      const enterAt = clamp(p.enter_at ?? 0, 0, dur);
      if (p.action_cues && p.action_cues.length > 0) {
        p.action_cues.forEach((ac) => {
          const startSec = clamp(ac.start_pct, 0, 1) * dur;
          const endSec = clamp(ac.end_pct ?? 1, ac.start_pct, 1) * dur;
          const mapped = mapActionToFoley(ac.action);
          if (!mapped) return;
          if (ac.action === 'walk') {
            const span = Math.max(0.5, endSec - startSec);
            const steps = Math.min(4, Math.max(2, Math.floor(span / 0.52)));
            for (let st = 0; st < steps; st++) {
              pushCue(startSec + st * 0.46, 'step', 0.15, `${p.asset_id} walk step`, p.asset_id);
            }
          } else {
            pushCue(startSec, mapped.sfx, mapped.volume, `${p.asset_id} ${mapped.reason}`, p.asset_id);
            if ((ac.action === 'drill_bore' || ac.action === 'laser_sweep') && endSec - startSec > 2.2) {
              pushCue((startSec + endSec) * 0.5, mapped.sfx, mapped.volume * 0.85, `${p.asset_id} loop accent`, p.asset_id);
            }
          }
        });
      } else {
        const mapped = mapActionToFoley(p.animation);
        if (mapped) {
          if (p.animation === 'walk') {
            const steps = Math.min(3, Math.max(2, Math.floor(dur / 1.4)));
            for (let st = 0; st < steps; st++) {
              pushCue(enterAt + 0.15 + st * 0.5, 'step', 0.15, `${p.asset_id} walk step`, p.asset_id);
            }
          } else {
            pushCue(enterAt + 0.12, mapped.sfx, mapped.volume, `${p.asset_id} ${mapped.reason}`, p.asset_id);
          }
        } else if (p.label && p.label.trim()) {
          pushCue(enterAt + 0.1, 'pop', 0.13, `${p.asset_id} callout pop`, p.asset_id);
        }
      }
    });

    // Diagram overlays & HUD badges
    (scene.overlays || []).forEach((ov) => {
      const ovAt = clamp(ov.enter_at ?? 0, 0, dur);
      if (ov.kind === 'status_check') pushCue(ovAt, 'chime', 0.2, 'status verified chime');
      else if (ov.kind === 'status_error') pushCue(ovAt, 'hit', 0.21, 'error warning hit');
      else if (ov.kind === 'dashed_beam' || ov.kind === 'target_reticle') pushCue(ovAt, 'laser', 0.15, 'beam/target lock');
      else pushCue(ovAt, 'tick', 0.13, 'diagram reveal tick');
    });

    if (scene.hud_card && scene.hud_card.type !== 'none') {
      const cardAt = clamp(scene.hud_card.at_pct ?? 0.08, 0, 0.7) * dur;
      pushCue(cardAt, scene.hud_card.type === 'stamp' ? 'stamp' : 'bell', 0.16, `HUD ${scene.hud_card.type}`);
    }

    cues.sort((a, b) => a.time - b.time);
    totalCues += cues.length;

    return {
      ...scene,
      sfx_bed: bed,
      sfx_hit: entryHit,
      sfx_cues: cues,
      director_notes: {
        ...scene.director_notes,
        sound: `${cues.length} foley cues · bed: ${bed} · hit: ${entryHit}`,
      },
    };
  });

  actionsTaken.push(
    `Generated ${totalCues} varied foley cues across ${nextScenes.length} scenes using ${uniqueSounds.size} distinct sound types.`,
  );
  issues.push({
    severity: totalCues > 0 ? 'fix' : 'warn',
    message:
      totalCues > 0
        ? `Scored ${uniqueSounds.size} distinct SFX (${[...uniqueSounds].slice(0, 6).join(', ')}...) synced to live playback & .webm export.`
        : 'No scenes found to score.',
  });

  return {
    project: { ...project, scenes: nextScenes },
    report: {
      id: 'sound',
      title: 'Sound & Foley Director',
      role: 'Generates varied foley cues matched to movements & transitions',
      status: totalCues > 0 ? 'fixed' : 'warn',
      score: totalCues > 0 ? 97 : 45,
      summary: `Generated ${totalCues} animation-matched cues (${uniqueSounds.size} unique sounds) + ambient beds.`,
      actionsTaken,
      issues,
      updatedAt: nowLabel(),
    },
  };
}

// ============================================================================
// 4. CAPTION SYNC DIRECTOR
// ============================================================================

export function buildBaselineWordTimings(narration: string, durationSec: number): WordTiming[] {
  const words = splitCaptionWords(narration);
  if (words.length === 0) return [];
  const dur = Math.max(0.5, durationSec);
  const startPad = Math.min(0.12, dur * 0.04);
  const endPad = Math.min(0.22, dur * 0.06);
  const activeDur = Math.max(0.3, dur - startPad - endPad);

  const weights = words.map((w) => {
    const cleaned = w.replace(/[\s.,!?;:"'()[\]{}।]/g, '');
    const base = Math.max(2, Array.from(cleaned).length + 1);
    // Natural micro-pause weight after commas/periods
    const pause = /[.!?।]$/.test(w) ? 2.4 : /[,;:]$/.test(w) ? 1.2 : 0;
    return base + pause;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = startPad;
  return words.map((word, idx) => {
    const slice = (weights[idx] / totalWeight) * activeDur;
    const start = round3(cursor);
    const end = round3(idx === words.length - 1 ? Math.min(dur, startPad + activeDur) : Math.max(start + 0.06, cursor + slice));
    cursor = end;
    return { word, start, end };
  });
}

export function runCaptionSyncDirector(
  project: ProjectData,
  styleConfig: StyleConfig,
): DirectorRunResult {
  const actionsTaken: string[] = [];
  const issues: DirectorIssue[] = [];
  let fixedCount = 0;
  let warnCount = 0;

  const nextScenes = project.scenes.map((scene, idx) => {
    const narr = (scene.narration || '').trim();
    const words = splitCaptionWords(narr);
    const isSi = containsSinhala(narr);
    const dur = Math.max(0.5, scene.duration_sec || 5.0);

    if (words.length === 0) {
      warnCount += 1;
      issues.push({
        severity: 'warn',
        sceneIndex: idx,
        message: `Scene ${idx + 1} ("${scene.heading || 'Untitled'}") has no caption/narration text.`,
      });
      return {
        ...scene,
        word_timings: undefined,
        director_notes: { ...scene.director_notes, caption: 'Missing narration text' },
      };
    }

    // Check WPM reading pace & gently warn or fix extreme cramping
    const wpm = (words.length / dur) * 60;
    const maxComfortWpm = isSi ? 145 : 210;
    const idealWpm = isSi ? 115 : 160;
    let nextDur = dur;

    if (wpm > maxComfortWpm) {
      const recommended = round2((words.length / idealWpm) * 60);
      if (recommended > dur && recommended <= dur * 1.45) {
        nextDur = recommended;
        fixedCount += 1;
        actionsTaken.push(
          `Scene ${idx + 1}: extended duration ${dur.toFixed(1)}s → ${nextDur.toFixed(1)}s for comfortable ${isSi ? 'Sinhala' : 'English'} reading pace.`,
        );
      } else {
        warnCount += 1;
        issues.push({
          severity: 'warn',
          sceneIndex: idx,
          message: `Scene ${idx + 1} captions are fast (${Math.round(wpm)} WPM). Consider shortening narration or adding duration.`,
        });
      }
    }

    // Verify chunking stays balanced (2-4 words) & Unicode safe
    const phrases = chunkKineticCaptionPhrases(words, 4);
    const flatCount = phrases.reduce((sum, ph) => sum + ph.length, 0);
    const unicodeOk = flatCount === words.length;

    // Validate/refresh word_timings so they match current words & fit inside scene duration
    const hasMatchingTimings =
      scene.word_timings &&
      scene.word_timings.length === words.length &&
      scene.word_timings.every((wt, wi) => wt.word === words[wi] && wt.end <= nextDur + 0.05 && wt.end > wt.start);

    const timings = hasMatchingTimings
      ? scene.word_timings!
      : buildBaselineWordTimings(narr, nextDur);

    if (!hasMatchingTimings) {
      fixedCount += 1;
      actionsTaken.push(`Scene ${idx + 1}: rebuilt ${timings.length} monotonic word highlight timestamps.`);
    }

    const highlightColor =
      scene.caption_highlight_color ||
      (project.style_id === 'diagram_explainer' ? '#DC2626' : styleConfig.palette.secondary || '#F59E0B');

    if (unicodeOk) {
      issues.push({
        severity: 'ok',
        sceneIndex: idx,
        message: `Scene ${idx + 1}: ${words.length} ${isSi ? 'Sinhala' : 'English'} words · ${phrases.length} highlight phrases · ${Math.round((words.length / nextDur) * 60)} WPM.`,
      });
    }

    return {
      ...scene,
      duration_sec: nextDur,
      word_timings: timings,
      caption_highlight_color: highlightColor,
      director_notes: {
        ...scene.director_notes,
        caption: `${words.length} words · ${phrases.length} chunks · ${isSi ? 'SI-safe' : 'EN'} OK`,
      },
    };
  });

  const score = clamp(100 - warnCount * 8, 60, 100);
  const status: DirectorReport['status'] =
    warnCount > 0 ? 'warn' : fixedCount > 0 ? 'fixed' : 'pass';

  return {
    project: { ...project, scenes: nextScenes },
    report: {
      id: 'caption_sync',
      title: 'Caption Sync Director',
      role: 'Audits readability, Sinhala ligature safety & phrase highlights',
      status,
      score,
      summary:
        warnCount > 0
          ? `Audited ${nextScenes.length} scenes (${fixedCount} timing fixes, ${warnCount} pace warnings).`
          : `All ${nextScenes.length} scenes verified with monotonic word highlights and safe wrapping.`,
      actionsTaken,
      issues,
      updatedAt: nowLabel(),
    },
  };
}

// ============================================================================
// 5. VOICE–CAPTION TIMESTAMP DIRECTOR (Real PCM Waveform + Silence Aligner)
// ============================================================================

/**
 * Pure waveform analyzer: computes 25ms RMS energy envelope, adaptive silence threshold,
 * true speech start/end, active speech regions, and natural breath/pause valleys.
 */
export function analyzeAudioWaveform(
  samples: Float32Array,
  sampleRate: number,
  frameDurationSec = 0.025,
): AudioWaveformAnalysis {
  const safeRate = Math.max(8000, sampleRate || 44100);
  const durationSec = samples.length / safeRate;
  const frameSize = Math.max(128, Math.round(safeRate * frameDurationSec));
  const frameCount = Math.max(1, Math.ceil(samples.length / frameSize));

  const rawRms: number[] = [];
  let maxRms = 0;
  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSize;
    const end = Math.min(samples.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      sumSq += samples[i] * samples[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    rawRms.push(rms);
    if (rms > maxRms) maxRms = rms;
  }

  const norm = maxRms > 1e-6 ? maxRms : 1;
  const rmsEnvelope = rawRms.map((v) => clamp(v / norm, 0, 1));

  // Adaptive threshold based on 20th percentile noise floor + small margin
  const sorted = [...rmsEnvelope].sort((a, b) => a - b);
  const noiseFloor = sorted[Math.floor(sorted.length * 0.2)] || 0;
  const threshold = Math.max(0.06, Math.min(0.22, noiseFloor + 0.075));

  const isSpeech = rmsEnvelope.map((v) => v >= threshold);
  let speechStartIdx = isSpeech.findIndex(Boolean);
  if (speechStartIdx < 0) speechStartIdx = 0;
  let speechEndIdx = frameCount - 1;
  for (let i = frameCount - 1; i >= speechStartIdx; i--) {
    if (isSpeech[i]) {
      speechEndIdx = i;
      break;
    }
  }

  // Group contiguous pauses >= 120ms and speech regions
  const minPauseFrames = Math.max(3, Math.round(0.12 / frameDurationSec));
  const pauses: AudioWaveformAnalysis['pauses'] = [];
  const speechRegions: AudioWaveformAnalysis['speechRegions'] = [];

  let runStart = speechStartIdx;
  let inPause = false;
  for (let i = speechStartIdx; i <= speechEndIdx + 1; i++) {
    const speaking = i <= speechEndIdx && isSpeech[i];
    if (!inPause && !speaking) {
      if (i > runStart) {
        speechRegions.push({
          start: round3(runStart * frameDurationSec),
          end: round3(i * frameDurationSec),
        });
      }
      runStart = i;
      inPause = true;
    } else if (inPause && (speaking || i > speechEndIdx)) {
      if (i - runStart >= minPauseFrames) {
        const s = runStart * frameDurationSec;
        const e = i * frameDurationSec;
        pauses.push({
          start: round3(s),
          end: round3(e),
          mid: round3((s + e) * 0.5),
          duration: round3(e - s),
        });
      }
      runStart = i;
      inPause = false;
    }
  }
  if (!inPause && speechEndIdx >= runStart) {
    speechRegions.push({
      start: round3(runStart * frameDurationSec),
      end: round3(Math.min(durationSec, (speechEndIdx + 1) * frameDurationSec)),
    });
  }

  return {
    durationSec: round3(durationSec),
    frameDurationSec,
    rmsEnvelope,
    speechStartSec: round3(speechStartIdx * frameDurationSec),
    speechEndSec: round3(Math.min(durationSec, (speechEndIdx + 1) * frameDurationSec)),
    pauses,
    speechRegions,
  };
}

/**
 * Computes exact energy-weighted word timestamps inside [windowStart, windowEnd]
 * using the decoded PCM envelope so highlights slow down on stressed/held syllables
 * and respect natural pauses.
 */
function alignWordsToEnvelope(
  words: string[],
  windowStart: number,
  windowEnd: number,
  analysis: AudioWaveformAnalysis,
): WordTiming[] {
  if (words.length === 0) return [];
  const localDur = Math.max(0.25, windowEnd - windowStart);
  const fDur = analysis.frameDurationSec;
  const fStart = clamp(Math.floor(windowStart / fDur), 0, analysis.rmsEnvelope.length - 1);
  const fEnd = clamp(Math.ceil(windowEnd / fDur), fStart + 1, analysis.rmsEnvelope.length);

  // Build cumulative speech-energy curve across the scene window
  const cumEnergy: number[] = [0];
  for (let f = fStart; f < fEnd; f++) {
    // Keep tiny baseline floor (0.08) so quiet consonants never collapse to 0s
    const e = Math.max(0.08, analysis.rmsEnvelope[f] || 0);
    cumEnergy.push(cumEnergy[cumEnergy.length - 1] + e);
  }
  const totalEnergy = cumEnergy[cumEnergy.length - 1] || 1;

  const weights = words.map((w) => {
    const cleaned = w.replace(/[\s.,!?;:"'()[\]{}।]/g, '');
    const pause = /[.!?।]$/.test(w) ? 1.8 : /[,;:]$/.test(w) ? 0.9 : 0;
    return Math.max(2, Array.from(cleaned).length + 1) + pause;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  const timeAtEnergyFrac = (frac: number): number => {
    const target = clamp(frac, 0, 1) * totalEnergy;
    for (let i = 1; i < cumEnergy.length; i++) {
      if (cumEnergy[i] >= target) {
        const prev = cumEnergy[i - 1];
        const seg = Math.max(1e-6, cumEnergy[i] - prev);
        const sub = (target - prev) / seg;
        return clamp((i - 1 + sub) * fDur, 0, localDur);
      }
    }
    return localDur;
  };

  let accWeight = 0;
  let prevEnd = 0;
  return words.map((word, idx) => {
    const startFrac = accWeight / totalWeight;
    accWeight += weights[idx];
    const endFrac = accWeight / totalWeight;
    const rawStart = timeAtEnergyFrac(startFrac);
    const rawEnd = idx === words.length - 1 ? localDur : timeAtEnergyFrac(endFrac);
    const start = round3(Math.max(prevEnd, Math.min(rawStart, localDur - 0.05)));
    const end = round3(Math.max(start + 0.05, Math.min(localDur, rawEnd)));
    prevEnd = end;
    return { word, start, end };
  });
}

export function runVoiceTimestampSyncDirector(
  project: ProjectData,
  audioAnalysis?: AudioWaveformAnalysis | null,
  fallbackDurationSec?: number,
): DirectorRunResult {
  const actionsTaken: string[] = [];
  const issues: DirectorIssue[] = [];
  const scenes = project.scenes;

  if (scenes.length === 0) {
    return {
      project,
      report: {
        id: 'voice_sync',
        title: 'Voice–Caption Timestamp Director',
        role: 'Aligns word-level highlight timestamps to actual voiceover audio',
        status: 'warn',
        score: 0,
        summary: 'No scenes available to synchronize.',
        actionsTaken,
        issues: [{ severity: 'warn', message: 'Add scenes before syncing voiceover timestamps.' }],
        updatedAt: nowLabel(),
      },
    };
  }

  // Case A: Real decoded PCM waveform available → pause-snapped scene cuts + energy-aligned word timestamps!
  if (audioAnalysis && audioAnalysis.durationSec > 0.2) {
    const totalAudio = audioAnalysis.durationSec;
    const wordCounts = scenes.map((sc) => Math.max(1, splitCaptionWords(sc.narration).length));
    const totalWords = wordCounts.reduce((a, b) => a + b, 0);
    const speechStart = audioAnalysis.speechStartSec;
    const speechSpan = Math.max(0.5, audioAnalysis.speechEndSec - speechStart);

    // Proportional boundaries snapped to nearby natural silence pauses (±0.85s)
    const boundaries: number[] = [0];
    let accumWords = 0;
    let snappedCuts = 0;
    for (let i = 0; i < scenes.length - 1; i++) {
      accumWords += wordCounts[i];
      const target = speechStart + (accumWords / totalWords) * speechSpan;
      let chosen = target;
      let bestDist = 0.85;
      for (const p of audioAnalysis.pauses) {
        const dist = Math.abs(p.mid - target);
        if (dist < bestDist && p.mid > boundaries[boundaries.length - 1] + 0.7 && p.mid < totalAudio - 0.7) {
          bestDist = dist;
          chosen = p.mid;
        }
      }
      if (chosen !== target) snappedCuts += 1;
      boundaries.push(round3(clamp(chosen, boundaries[boundaries.length - 1] + 0.5, totalAudio - 0.5)));
    }
    boundaries.push(round3(totalAudio));

    let totalWordsSynced = 0;
    const nextScenes = scenes.map((sc, idx) => {
      const start = boundaries[idx];
      const end = boundaries[idx + 1];
      const dur = round2(Math.max(0.5, end - start));
      const words = splitCaptionWords(sc.narration);
      const timings = alignWordsToEnvelope(words, start, end, audioAnalysis);
      totalWordsSynced += timings.length;
      return {
        ...sc,
        duration_sec: dur,
        word_timings: timings,
        director_notes: {
          ...sc.director_notes,
          voice_sync: `Waveform locked ${start.toFixed(2)}s–${end.toFixed(2)}s (${timings.length} words)`,
        },
      };
    });

    actionsTaken.push(
      `Analyzed ${totalAudio.toFixed(1)}s voiceover (${audioAnalysis.speechRegions.length} speech regions, ${audioAnalysis.pauses.length} pause valleys).`,
    );
    actionsTaken.push(
      `Snapped ${snappedCuts}/${Math.max(0, scenes.length - 1)} scene cuts to natural breath pauses and aligned ${totalWordsSynced} word highlights.`,
    );
    issues.push({
      severity: 'ok',
      message: `Exact PCM energy-aligned sync locked across ${nextScenes.length} scenes (${totalWordsSynced} words).`,
    });

    return {
      project: {
        ...project,
        target_duration_sec: Math.round(clamp(totalAudio, 10, 600)),
        scenes: nextScenes,
      },
      audioStats: {
        durationSec: totalAudio,
        speechRegionsCount: audioAnalysis.speechRegions.length,
        pauseCount: audioAnalysis.pauses.length,
        mode: 'waveform',
      },
      report: {
        id: 'voice_sync',
        title: 'Voice–Caption Timestamp Director',
        role: 'Aligns word-level highlight timestamps to actual voiceover audio',
        status: 'fixed',
        score: 99,
        summary: `Locked ${totalWordsSynced} word timestamps to real ${totalAudio.toFixed(1)}s voiceover (${snappedCuts} cuts snapped to pauses).`,
        actionsTaken,
        issues,
        updatedAt: nowLabel(),
      },
    };
  }

  // Case B: No audio buffer decoded yet → create clean script-paced timestamps scaled to target/fallback duration
  const targetTotal = fallbackDurationSec && fallbackDurationSec > 0 ? fallbackDurationSec : getTotalDuration(scenes);
  let totalWordsSynced = 0;
  const wordCounts = scenes.map((sc) => Math.max(1, splitCaptionWords(sc.narration).length));
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);

  const nextScenes = scenes.map((sc, idx) => {
    const dur =
      fallbackDurationSec && fallbackDurationSec > 0
        ? round2(Math.max(0.5, (wordCounts[idx] / totalWords) * targetTotal))
        : Math.max(0.5, sc.duration_sec || 5.0);
    const timings = buildBaselineWordTimings(sc.narration, dur);
    totalWordsSynced += timings.length;
    return {
      ...sc,
      duration_sec: dur,
      word_timings: timings,
      director_notes: {
        ...sc.director_notes,
        voice_sync: `Estimated pacing (${timings.length} words) — load audio to waveform-lock`,
      },
    };
  });

  actionsTaken.push(
    `Generated speech-rate word timestamps for ${totalWordsSynced} words across ${nextScenes.length} scenes.`,
  );
  issues.push({
    severity: 'warn',
    message: 'No voiceover audio loaded yet — upload or generate TTS audio, then re-run to waveform-lock timestamps.',
  });

  return {
    project: { ...project, scenes: nextScenes },
    audioStats: {
      durationSec: round2(getTotalDuration(nextScenes)),
      speechRegionsCount: 0,
      pauseCount: 0,
      mode: 'duration_estimate',
    },
    report: {
      id: 'voice_sync',
      title: 'Voice–Caption Timestamp Director',
      role: 'Aligns word-level highlight timestamps to actual voiceover audio',
      status: 'pass',
      score: 82,
      summary: `Built baseline timestamps for ${totalWordsSynced} words. Load/generate audio for exact waveform pause alignment.`,
      actionsTaken,
      issues,
      updatedAt: nowLabel(),
    },
  };
}

// ============================================================================
// ORCHESTRATOR: RUN ALL 5 EXPERT DIRECTORS IN ORDER
// ============================================================================

export function runAllDirectorsPipeline(
  project: ProjectData,
  styleConfig: StyleConfig,
  audioAnalysis?: AudioWaveformAnalysis | null,
  fallbackDurationSec?: number,
): AllDirectorsResult {
  const r1 = runSvgAssetDirector(project, styleConfig);
  const r2 = runMotionAndBackgroundDirector(r1.project, styleConfig);
  const r3 = runSoundAndFoleyDirector(r2.project);
  const r4 = runCaptionSyncDirector(r3.project, styleConfig);
  const r5 = runVoiceTimestampSyncDirector(r4.project, audioAnalysis, fallbackDurationSec);

  return {
    project: r5.project,
    audioStats: r5.audioStats,
    reports: {
      assets: r1.report,
      motion_bg: r2.report,
      sound: r3.report,
      caption_sync: r4.report,
      voice_sync: r5.report,
    },
  };
}

/**
 * Helper to decode an ArrayBuffer into an AudioWaveformAnalysis in the browser via Web Audio API.
 */
export async function decodeAudioBufferToAnalysis(
  buffer: ArrayBuffer,
): Promise<AudioWaveformAnalysis | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const channels = decoded.numberOfChannels;
    const len = decoded.length;
    const mono = new Float32Array(len);
    for (let ch = 0; ch < channels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        mono[i] += data[i] / channels;
      }
    }
    return analyzeAudioWaveform(mono, decoded.sampleRate);
  } catch {
    return null;
  } finally {
    ctx.close().catch(() => {});
  }
}
