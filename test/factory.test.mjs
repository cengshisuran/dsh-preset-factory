// dsh-preset-factory self test (no external dependencies)
// Run: node test/factory.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply, createPreset } from '../index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = join(HERE, '..');
const tmp = mkdtempSync(join(tmpdir(), 'preset-factory-test-'));
let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log('PASS', name); }
  catch (e) { console.error('FAIL', name); console.error(e); process.exitCode = 1; }
}

try {
  // template hygiene: retired workflow plugins / isolation must not be present
  const tplYml = readFileSync(join(root, 'template', 'cordis.patch.yml'), 'utf8');
  ok('template has no retired workflow references', () => {
    assert.ok(!/workflow-ptc|dsh-tool-workflow|workflowEngine/.test(tplYml));
  });
  ok('template keeps placeholder tokens', () => {
    for (const t of ['__PACKAGE_NAME__', '__PRESET_ID__', '__PRESET_NAME__', '__DESCRIPTION__', '__PRESET_ORDER__']) {
      assert.ok(tplYml.includes(t), t);
    }
  });

  // validation
  ok('missing id is rejected with a question hint', () => {
    assert.throws(() => createPreset({ name: '写作助手' }), /id/);
  });
  ok('missing name is rejected with a question hint', () => {
    assert.throws(() => createPreset({ id: 'writer-test' }), /name|显示名/);
  });
  ok('invalid id is rejected', () => {
    assert.throws(() => createPreset({ name: 'x', id: 'Writer' }), /不合法/);
    assert.throws(() => createPreset({ name: 'x', id: '写作' }), /不合法/);
    assert.throws(() => createPreset({ name: 'x', id: '-writer' }), /不合法/);
  });
  ok('reserved id is rejected', () => {
    assert.throws(() => createPreset({ name: 'x', id: 'claude' }), /占用/);
    assert.throws(() => createPreset({ name: 'x', id: 'standard' }), /占用/);
  });

  // generation
  let r;
  ok('creates a new preset bundle from template', () => {
    r = createPreset({ name: '写作助手', id: 'writer-test', order: 42, outDir: tmp });
    assert.equal(r.packageName, '@local/dsh-writer-test-preset');
    assert.ok(existsSync(join(r.dir, 'package.json')));
    assert.ok(existsSync(join(r.dir, 'cordis.patch.yml')));
    assert.ok(existsSync(join(r.dir, 'index.js')));
    assert.ok(existsSync(join(r.dir, 'compaction.js')));
    assert.ok(existsSync(join(r.dir, 'locale', 'zh.json')));
  });
  ok('package.json is rewritten', () => {
    const pkg = JSON.parse(readFileSync(join(r.dir, 'package.json'), 'utf8'));
    assert.equal(pkg.name, '@local/dsh-writer-test-preset');
    assert.equal(pkg.description, '写作助手：基于 Claude 预设模板创建的自定义预设。');
    assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
    assert.ok(!JSON.stringify(pkg).includes('__PACKAGE_NAME__'));
    assert.ok(!JSON.stringify(pkg).includes('__DESCRIPTION__'));
  });
  ok('plugin list title and icon identify the new preset', () => {
    for (const language of ['zh', 'en']) {
      const locale = JSON.parse(readFileSync(join(r.dir, 'locale', `${language}.json`), 'utf8'));
      assert.equal(locale.meta.title, '写作助手');
      assert.ok(locale.meta.description.startsWith('写作助手：基于 Claude 预设模板创建的自定义预设。'));
    }
    const icon = readFileSync(join(r.dir, 'icon.svg'), 'utf8');
    assert.ok(icon.includes('viewBox="0 0 36 36"'));
    assert.ok(!icon.includes('Claude Code preset'));
  });
  ok('cordis.patch.yml is rewritten and self-contained', () => {
    const y = readFileSync(join(r.dir, 'cordis.patch.yml'), 'utf8');
    assert.ok(y.includes('    - id: preset-writer-test\n'));
    assert.ok(y.includes('        id: writer-test\n'));
    assert.ok(y.includes('        name: "写作助手"\n'));
    assert.ok(y.includes('        description: "写作助手：基于 Claude 预设模板创建的自定义预设。"\n'));
    assert.ok(y.includes('        order: 42\n'));
    assert.ok(y.includes("          - id: claude-code-prompt\n            name: '@local/dsh-writer-test-preset'\n"));
    assert.ok(y.includes("                name: '@local/dsh-writer-test-preset/compaction'\n"));
    assert.ok(!y.includes('__PACKAGE_NAME__'));
    assert.ok(!y.includes('__PRESET_'));
    assert.ok(!y.includes('__DESCRIPTION__'));
    assert.ok(!/workflow-ptc|dsh-tool-workflow|workflowEngine/.test(y));
    // the custom prompt/compaction code is bundled with the new package, not borrowed from the old npm package
    assert.ok(!/name: 'dsh-claude-preset'/.test(y));
    assert.ok(!y.includes('@local/dsh-claude-preset/compaction'));
  });
  ok('duplicate id/target is rejected', () => {
    assert.throws(() => createPreset({ name: '写作助手', id: 'writer-test', outDir: tmp }), /已存在/);
  });

  // the registered tool
  const registered = [];
  apply({ tools: { register(t) { registered.push(t); } } }, { outDir: tmp });
  ok('apply registers preset_create', () => {
    assert.equal(registered.length, 1);
    assert.equal(registered[0].name, 'preset_create');
    assert.ok(/预设工坊/.test(registered[0].description));
    assert.ok(registered[0].description.includes('先问用户'));
  });
  const good = await registered[0].execute({ name: '英文名', id: 'en-test' });
  ok('preset_create creates a preset and returns next step', () => {
    assert.equal(good.ok, true);
    assert.ok(good.dir.endsWith('en-test-preset'));
    assert.ok(/install_bundle/.test(good.message));
    assert.equal(JSON.parse(readFileSync(join(good.dir, 'locale', 'zh.json'), 'utf8')).meta.title, '英文名');
    assert.notEqual(readFileSync(join(good.dir, 'icon.svg'), 'utf8'), readFileSync(join(r.dir, 'icon.svg'), 'utf8'));
  });
  const bad = await registered[0].execute({ name: 'no-id' });
  ok('preset_create rejects a missing id', () => {
    assert.equal(bad.ok, false);
    assert.ok(bad.message.includes('id'));
  });
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  // leave evidence of nothing; just clean temp
  try { rmSync(tmp, { recursive: true, force: true }); } catch {}
}
console.log(passed > 0 ? `Done: ${passed} checks passed` : 'Done: no checks ran');
