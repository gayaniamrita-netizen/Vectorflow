import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_SKILLS,
  analyzeUploadedSkillFiles,
  buildSkillAIPrompt,
  buildSrtCaptions,
  generateDanumaDiagramOfflineProject,
  generatePuppetcastOfflineProject,
  generateSkillOfflineProject,
  runPuppetcastQA,
} from './skills';
import { DEFAULT_STYLE } from './defaults';
import { getTotalDuration, normalizeProject } from './studioLogic';

test('BUILTIN_SKILLS includes fully analyzed puppetcast skill with segments and SFX', () => {
  const pc = BUILTIN_SKILLS.find((s) => s.id === 'puppetcast');
  assert.ok(pc);
  assert.ok(pc.segments.length >= 6);
  assert.ok(pc.sfxBeds.includes('rain'));
  assert.ok(pc.sfxShots.includes('thunder'));
  assert.equal(pc.defaultWpm, 155);
  assert.equal(pc.highlightColor, '#FFC93C');
});

test('BUILTIN_SKILLS includes reverse-engineered Diagram Explainer Pro skill with all 7 segments', () => {
  const dd = BUILTIN_SKILLS.find((s) => s.id === 'danuma_diagram');
  assert.ok(dd);
  assert.equal(dd.segments.length, 7);
  assert.equal(dd.highlightColor, '#DC2626');
  assert.equal(dd.defaultPaperGrain, false);
  assert.ok(dd.segments.some((seg) => seg.name.includes('Frosted Stage')));
  assert.ok(dd.segments.some((seg) => seg.name.includes('Portal Ring')));
});

test('analyzeUploadedSkillFiles parses SKILL.md frontmatter, markdown rules, and Python SFX lists', () => {
  const skill = analyzeUploadedSkillFiles([
    {
      name: 'SKILL.md',
      content: '---\nname: docu-cartoon\ndescription: Animated history storytelling skill\n---\n# Pipeline\n- Always hook in sentence one\n- Use distinct beat palettes\n',
    },
    {
      name: 'sfx.py',
      content: '"""Synthesised effects"""\nBEDS = [\'rain\', \'wind\']\nSHOTS = [\'whoosh\', \'stamp\']\n',
    },
    {
      name: 'channel.md',
      content: '```json\n{ "wpm": 148, "highlight": "#FFAA00" }\n```\n',
    },
  ]);

  assert.equal(skill.name, 'docu-cartoon');
  assert.equal(skill.defaultWpm, 148);
  assert.equal(skill.highlightColor, '#FFAA00');
  assert.deepEqual(skill.sfxBeds, ['rain', 'wind']);
  assert.deepEqual(skill.sfxShots, ['whoosh', 'stamp']);
  assert.ok(skill.segments.length >= 2);
});

test('generatePuppetcastOfflineProject builds exact-duration Short (9:16) and Long (16:9) stories', () => {
  const shortProj = generatePuppetcastOfflineProject('The 1900 Galveston Storm', 'short', 45, 'en');
  assert.equal(shortProj.skill_id, 'puppetcast');
  assert.equal(shortProj.format, 'short');
  assert.equal(shortProj.paper_grain, true);
  assert.equal(getTotalDuration(shortProj.scenes), 45);
  assert.ok(shortProj.scenes.some((sc) => sc.hud_card?.type === 'big_number'));
  assert.ok(shortProj.scenes.some((sc) => sc.weather === 'storm'));
  assert.ok(shortProj.scenes.some((sc) => sc.sfx_hit === 'thunder'));

  const longSi = generatePuppetcastOfflineProject('ගාලු කොටුව', 'long', 90, 'si');
  assert.equal(longSi.format, 'long');
  assert.equal(getTotalDuration(longSi.scenes), 90);
  assert.ok(longSi.scenes.every((sc) => sc.narration.length > 0));

  // Verify normalizeProject preserves every puppetcast field cleanly
  const normalized = normalizeProject(shortProj);
  assert.equal(normalized.skill_id, 'puppetcast');
  assert.equal(normalized.format, 'short');
  assert.equal(normalized.paper_grain, true);
  assert.equal(normalized.scenes[3].weather, 'storm');
  assert.equal(normalized.scenes[3].hud_card?.type, 'stamp');
});

test('generateDanumaDiagramOfflineProject builds authentic diagram_explainer scenes with overlays and transitions', () => {
  const enProj = generateDanumaDiagramOfflineProject('Deep Sea Tunnel Surveying', 'short', 45, 'en');
  assert.equal(enProj.skill_id, 'danuma_diagram');
  assert.equal(enProj.style_id, 'diagram_explainer');
  assert.equal(enProj.paper_grain, false);
  assert.equal(getTotalDuration(enProj.scenes), 45);
  assert.ok(enProj.scenes.every((sc) => sc.caption_style === 'kinetic_minimal'));
  assert.ok(enProj.scenes.every((sc) => sc.caption_highlight_color === '#DC2626'));
  assert.ok(enProj.scenes.every((sc) => sc.enable_3d_depth === false));
  assert.ok(enProj.scenes.some((sc) => sc.transition === 'zoom_through'));
  assert.ok(enProj.scenes.some((sc) => sc.transition === 'wipe_left'));
  assert.ok(enProj.scenes.some((sc) => sc.overlays?.some((ov) => ov.kind === 'xray_loupe')));
  assert.ok(enProj.scenes.some((sc) => sc.overlays?.some((ov) => ov.kind === 'error_bars')));
  assert.equal(runPuppetcastQA(enProj).issues.length, 0);

  const normalized = normalizeProject(enProj);
  assert.equal(normalized.style_id, 'diagram_explainer');
  assert.ok(normalized.scenes.some((sc) => sc.transition === 'wipe_left'));
  assert.ok(normalized.scenes.some((sc) => sc.overlays?.some((ov) => ov.kind === 'xray_loupe')));
  assert.ok(normalized.scenes.some((sc) => sc.overlays?.some((ov) => ov.kind === 'error_bars')));

  const siProj = generateDanumaDiagramOfflineProject('භූගත උමං මැනීම', 'long', 60, 'si');
  assert.equal(siProj.format, 'long');
  assert.equal(getTotalDuration(siProj.scenes), 60);
  assert.equal(runPuppetcastQA(siProj).issues.length, 0);
});

test('generateSkillOfflineProject dispatches correctly for each skill', () => {
  const dd = BUILTIN_SKILLS.find((s) => s.id === 'danuma_diagram')!;
  const pc = BUILTIN_SKILLS.find((s) => s.id === 'puppetcast')!;
  const ddOut = generateSkillOfflineProject(dd, 'GPS Satellites', 'short', 45, 'en');
  const pcOut = generateSkillOfflineProject(pc, 'Lost Harbor', 'short', 45, 'en');
  assert.equal(ddOut.skill_id, 'danuma_diagram');
  assert.equal(ddOut.style_id, 'diagram_explainer');
  assert.equal(pcOut.skill_id, 'puppetcast');
  assert.equal(pcOut.paper_grain, true);
});

test('buildSkillAIPrompt injects puppetcast and danuma_diagram rules cleanly', () => {
  const pc = BUILTIN_SKILLS.find((s) => s.id === 'puppetcast')!;
  const { systemPrompt, userPrompt } = buildSkillAIPrompt(
    pc,
    DEFAULT_STYLE,
    'Apollo 13',
    'long',
    120,
    'en',
  );
  assert.ok(systemPrompt.includes('PUPPETCAST'));
  assert.ok(systemPrompt.includes('palette_mood'));
  assert.ok(systemPrompt.includes('hud_card'));
  assert.ok(systemPrompt.includes('sfx_hit'));
  assert.ok(systemPrompt.includes('16:9 widescreen'));
  assert.ok(userPrompt.includes('Puppetcast 2D Story'));

  const dd = BUILTIN_SKILLS.find((s) => s.id === 'danuma_diagram')!;
  const ddPrompt = buildSkillAIPrompt(dd, DEFAULT_STYLE, 'How GPS Works', 'short', 45, 'en');
  assert.ok(ddPrompt.systemPrompt.includes('diagram_explainer'));
  assert.ok(ddPrompt.systemPrompt.includes('wipe_left'));
  assert.ok(ddPrompt.systemPrompt.includes('xray_loupe'));
  assert.ok(ddPrompt.systemPrompt.includes('error_bars'));
  assert.ok(ddPrompt.systemPrompt.includes('#DC2626'));
});

test('runPuppetcastQA flags short shots, long dashes, raw digits, and missing assets', () => {
  const proj = generatePuppetcastOfflineProject('Clean Story', 'short', 45, 'en');
  const cleanReport = runPuppetcastQA(proj);
  assert.equal(cleanReport.issues.length, 0);

  const dirty = {
    ...proj,
    scenes: [
      {
        ...proj.scenes[0],
        duration_sec: 0.8,
        narration: 'In 1900 — things changed.',
        placements: [{ ...proj.scenes[0].placements[0], asset_id: 'nonexistent_asset' }],
      },
    ],
  };
  const dirtyReport = runPuppetcastQA(dirty);
  assert.ok(dirtyReport.issues.some((i) => i.code === 'short_shot'));
  assert.ok(dirtyReport.issues.some((i) => i.code === 'long_dash'));
  assert.ok(dirtyReport.issues.some((i) => i.code === 'raw_digit'));
  assert.ok(dirtyReport.issues.some((i) => i.code === 'missing_asset'));
});

test('buildSrtCaptions creates valid sequential SRT timestamps and respects line breaks', () => {
  const proj = generatePuppetcastOfflineProject('SRT Demo', 'short', 30, 'en');
  const srt = buildSrtCaptions(proj.scenes);
  assert.ok(srt.includes('1\n00:00:00,150 --> '));
  assert.ok(srt.includes('-->'));
  assert.ok(srt.length > 100);
});

test('customPrompt flows into buildSkillAIPrompt and offline skill generation with articulated asset_layers', () => {
  const dd = BUILTIN_SKILLS.find((s) => s.id === 'danuma_diagram')!;
  const custom = 'Use shoulder-pivoted arm waves, crisp grid sweep, and tight 9:16 framing.';
  const { systemPrompt } = buildSkillAIPrompt(dd, DEFAULT_STYLE, 'Gyroscopes', 'short', 45, 'en', custom);
  assert.ok(systemPrompt.includes(custom));
  assert.ok(systemPrompt.includes('asset_layers'));

  const proj = generateSkillOfflineProject(dd, 'Gyroscopes', 'short', 45, 'en', custom);
  assert.equal(proj.custom_prompt, custom);
  assert.ok(proj.asset_layers?.surveyor_lead);
  assert.ok(proj.asset_layers.surveyor_lead.parts.some((p) => p.role === 'eyes_closed'));
  assert.ok(proj.asset_layers.surveyor_lead.parts.some((p) => p.role === 'left_arm' && p.pivotX !== undefined));
});
