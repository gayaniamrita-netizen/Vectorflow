import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_SKILLS,
  analyzeUploadedSkillFiles,
  buildSkillAIPrompt,
  buildSrtCaptions,
  generatePuppetcastOfflineProject,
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

test('buildSkillAIPrompt injects puppetcast rules, format, HUD cards, and SFX schema', () => {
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
