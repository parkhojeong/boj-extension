// Generate self-contained core and local language overlays for Load unpacked.
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../', import.meta.url));
const packs = {
  clang: ['clang', 'vendor/wasi-shim.js'],
  python: ['vendor/pyodide'],
  java: ['vendor/teavm'],
};

const [arg, ...selected] = process.argv.slice(2);
if (!arg || selected.some((name) => !Object.hasOwn(packs, name))) {
  console.error('Usage: node scripts/package.mjs NEW_OUTPUT_DIR [clang python java]');
  process.exitCode = 1;
} else {
  const output = resolve(arg);
  // A new output avoids overwriting a checkout or leaving assets from earlier builds.
  await mkdir(output);
  const core = join(output, 'core');
  await mkdir(core);
  for (const path of ['manifest.json', 'src']) await copy(path, core);
  await writeFile(join(core, 'src/offscreen/packaged-build.js'), 'export const PACKAGED = true;\n');
  for (const runtime of new Set(selected.length ? selected : Object.keys(packs))) {
    const dir = join(output, runtime);
    for (const path of packs[runtime]) await copy(path, dir);
    await mkdir(join(dir, 'runtime-packs'), { recursive: true });
    await writeFile(join(dir, 'runtime-packs', runtime + '.json'), JSON.stringify({ runtime }) + '\n');
  }
  console.log(`Core and pack folders created in ${output}`);
}

async function copy(path, destination) {
  const target = join(destination, path);
  await mkdir(dirname(target), { recursive: true });
  await cp(join(source, path), target, { recursive: true });
}
