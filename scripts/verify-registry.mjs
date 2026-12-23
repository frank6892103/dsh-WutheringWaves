import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { GITHUB_REPOSITORY, collectionTag } from './release-meta.mjs';

const repoRoot = resolve(import.meta.dirname, '..');
const rootPackage = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8'));
assert.match(rootPackage.repository.url, new RegExp(GITHUB_REPOSITORY.replaceAll('/', '\\/')));
assert.match(rootPackage.version, /^\d+\.\d+\.\d+$/);
assert.equal(collectionTag(rootPackage.version), `v${rootPackage.version}`);
const registry = JSON.parse(await readFile(join(repoRoot, 'theme-registry.json'), 'utf8'));
const hubRuntime = await readFile(join(repoRoot, 'shared', 'theme-hub-runtime.js'), 'utf8');

assert.equal(registry.schemaVersion, 3);
assert.equal(registry.selector.officialThemeId, 'official');
assert.equal(registry.selector.activation, 'exclusive');
assert.equal(registry.selector.persistence, 'local-storage-with-cookie-fallback');
assert.equal(registry.selector.defaultPerformance, 'economy');
assert.deepEqual(registry.selector.performanceModes, ['economy', 'full']);
assert.equal(registry.selector.previewLoading, 'on-selector-open');
assert.match(hubRuntime, new RegExp(registry.selector.storageKey.replaceAll('.', '\\.')));
assert.match(hubRuntime, new RegExp(registry.selector.performanceStorageKey.replaceAll('.', '\\.')));
assert.match(hubRuntime, new RegExp(registry.selector.positionStorageKey.replaceAll('.', '\\.')));
assert.ok(hubRuntime.includes(registry.selector.globalApi));
assert.ok(hubRuntime.includes('previousTheme.mount()'), 'switch failures must remount the previous theme');
assert.ok(hubRuntime.includes('activeCleanup();'), 'switches must dispose the active theme');

const ids = new Set();
const packages = new Set();
const bodyAttrs = new Set();
for (const theme of registry.themes) {
  assert.match(theme.id, /^[a-z0-9-]+$/);
  assert.ok(!ids.has(theme.id), `duplicate theme id: ${theme.id}`);
  assert.ok(!packages.has(theme.package), `duplicate theme package: ${theme.package}`);
  assert.ok(!bodyAttrs.has(theme.bodyAttr), `duplicate body attr: ${theme.bodyAttr}`);
  ids.add(theme.id);
  packages.add(theme.package);
  bodyAttrs.add(theme.bodyAttr);

  const [packageJson, skin, css, client] = await Promise.all([
    readFile(join(repoRoot, theme.path, 'package.json'), 'utf8').then(JSON.parse),
    readFile(join(repoRoot, theme.path, 'skin.json'), 'utf8').then(JSON.parse),
    readFile(join(repoRoot, theme.path, 'src/client/theme.css'), 'utf8'),
    readFile(join(repoRoot, theme.path, 'lib/client.js'), 'utf8'),
  ]);
  // Every package can be the first plugin loaded and supply the shared hub.
  const normalize = text => text.replaceAll('\r\n', '\n');
  const embeddedCss = client.match(/const \w+_THEME_CSS = (".*");/)?.[1];
  assert.ok(embeddedCss && normalize(client).includes(normalize(hubRuntime))
    && normalize(JSON.parse(embeddedCss)) === normalize(css), `${theme.id}: stale client bundle`);
  const status = css.match(/[^{}]+\{[^{}]*display: var\(--dsh-theme-status-display, (?:flex|grid)\);[^{}]*\}/g) ?? [];
  assert.equal(status.length, 1, `${theme.id}: expected a responsive status card`);
  assert.match(status[0], /top: var\(--dsh-theme-safe-top, 96px\);/);
  assert.match(status[0], /right: 24px;/);
  const selector = status[0].split('{')[0].trim();
  for (const [, selectors, rules] of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    if (selectors.trim().endsWith(selector) && !rules.includes('--dsh-theme-status-display')) {
      assert.doesNotMatch(rules, /(?:^|;)\s*(top|right|inset|display):/, `${theme.id}: status position override`);
    }
    if (selectors.trim().endsWith('.dsh-theme-hub__panel')) {
      assert.doesNotMatch(rules, /(?:^|;)\s*(position|top|bottom|inset|max-height):/, `${theme.id}: panel layout override`);
    }
    if (selectors.trim().endsWith('.dsh-theme-hub__trigger')) {
      for (const [, height] of rules.matchAll(/(?:^|;)\s*height:\s*(\d+)px/g)) {
        assert.ok(Number(height) <= 58, `${theme.id}: adjust the panel's clearance for this trigger`);
      }
    }
  }
  assert.equal(packageJson.name, theme.package);
  assert.equal(skin.id, theme.id);
  assert.equal(skin.name, theme.name);
  assert.equal(skin.bodyAttr, theme.bodyAttr);
  assert.equal(skin.package, theme.package);
  assert.equal(skin.order, theme.order);
}

assert.ok(registry.themes.length >= 2, 'multi-theme verification requires at least two themes');
console.log(`Verified registry: ${registry.themes.length} themes, exclusive selector ${registry.selector.globalApi}`);
