import { PACKAGED } from './packaged-build.js';

// The source checkout already includes every runtime. A split build checks only
// the requested pack, using a small local marker rather than fetching its Wasm.
const PACK_LABELS = { clang: 'C / C++', python: 'Python', java: 'Java' };
const installed = new Map();

export async function requireRuntimePack(runtime) {
  if (!PACKAGED || !Object.hasOwn(PACK_LABELS, runtime)) return;
  if (!installed.has(runtime)) {
    const url = chrome.runtime.getURL(`runtime-packs/${runtime}.json`);
    installed.set(runtime, Promise.resolve().then(async () => {
      const response = await fetch(url);
      if (!response.ok || (await response.json()).runtime !== runtime) return false;
      return true;
    }).catch(() => false));
  }
  if (!await installed.get(runtime)) {
    throw new Error(`${PACK_LABELS[runtime]} 런타임 팩이 없습니다. README의 언어 팩 설치 안내에 따라 core 폴더에 복사한 뒤 확장을 새로고침하세요.`);
  }
}
