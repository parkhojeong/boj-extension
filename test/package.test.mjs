import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/package.mjs', import.meta.url));
const assets = {
  clang: ['clang/llvm.core.wasm', 'clang/llvm-resources.tar', 'vendor/wasi-shim.js'],
  python: ['vendor/pyodide/pyodide.asm.wasm', 'vendor/pyodide/python_stdlib.zip'],
  java: ['vendor/teavm/compiler.wasm', 'vendor/teavm/compile-classlib-teavm.bin'],
};

test('builds separable local packs and checks only the requested runtime', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'bojx-packs-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const output = join(temp, 'build');
  execFileSync(process.execPath, [script, output]);

  const core = join(output, 'core');
  assert.deepEqual((await readdir(core)).sort(), ['manifest.json', 'src']);
  assert.deepEqual((await readdir(output)).sort(), ['clang', 'core', 'java', 'python']);
  for (const [runtime, files] of Object.entries(assets)) {
    for (const file of files) {
      assert.ok((await stat(join(output, runtime, file))).size > 0);
      await assert.rejects(stat(join(core, file)), { code: 'ENOENT' });
    }
  }
  await cp(join(output, 'python'), core, { recursive: true });
  assert.ok((await stat(join(core, assets.python[0]))).size > 0);

  // Model the extension's local URL resolution, not browser or Wasm execution.
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    return { ok: true, json: async () => JSON.parse(await readFile(new URL(url), 'utf8')) };
  });
  const originalChrome = globalThis.chrome;
  globalThis.chrome = { runtime: { getURL: (path) => pathToFileURL(join(core, path)).href } };
  t.after(() => {
    if (originalChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = originalChrome;
  });

  const { requireRuntimePack } = await import(pathToFileURL(join(core, 'src/offscreen/runtime-packs.js')));
  assert.equal(requests.length, 0);
  await requireRuntimePack('python');
  await requireRuntimePack('python');
  await assert.rejects(requireRuntimePack('clang'), /C \/ C\+\+ 런타임 팩이 없습니다/);
  assert.deepEqual(requests.map((url) => new URL(url).pathname.split('/').pop()),
    ['python.json', 'clang.json']);
});

test('supports targeted builds and refuses to overwrite', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'bojx-packs-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const output = join(temp, 'build');
  execFileSync(process.execPath, [script, output, 'java']);
  assert.deepEqual((await readdir(output)).sort(), ['core', 'java']);
  assert.equal(spawnSync(process.execPath, [script, output, 'clang']).status, 1);
  assert.equal(spawnSync(process.execPath, [script, join(temp, 'unknown'), 'ruby']).status, 1);
});
