import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import './verify-registry.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const home = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'));
const profile = join(home, 'profiles', 'wuthering-web');
const manifest = join(profile, 'package.json');
const name = 'dsh-profile-wuthering-web';
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const { themes } = await readJson(join(root, 'theme-registry.json'));

// Leave the user's regular web profile and any unrelated named profile alone.
try {
  const existing = await readJson(manifest);
  if (existing.name !== name || existing.generatedBy !== 'dsh-WutheringWaves') {
    throw new Error('Refusing to replace an unrelated profile: ' + profile);
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const contents = await readdir(profile).catch(err => {
    if (err.code !== 'ENOENT') throw err;
    return [];
  });
  if (contents.length) throw new Error('Profile directory is already in use: ' + profile);
}

const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'];
const dependencies = {};
for (const theme of themes) {
  if (!/^themes\/[a-z0-9-]+$/.test(theme.path)) throw new Error('Invalid theme path');
  const source = join(root, theme.path);
  const pkg = await readJson(join(source, 'package.json'));
  if (pkg.name !== '@dsh-external/dsh-client-ui-skin-' + theme.id) throw new Error('Invalid theme package');
  const target = join(profile, 'node_modules', pkg.name);
  // Only ship runtime files. Refresh even when a local edit keeps the version.
  for (const file of ['package.json', ...pkg.files.filter(f => f !== 'preview')]) {
    if (!/^(?:(?:assets|lib)\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(file)) {
      throw new Error('Invalid runtime file: ' + file);
    }
    const destination = join(target, file);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(source, file), destination);
  }
  bundles.push(pkg.name);
  dependencies[pkg.name] = 'file:' + source.replaceAll('\\', '/');
  console.log(theme.name + ' ' + pkg.version);
}

const data = { name, private: true, generatedBy: 'dsh-WutheringWaves', dsh: { profile: { bundles } }, dependencies };
await writeFile(manifest, JSON.stringify(data, null, 2) + '\n');
