// Copies runtime assets that must be served as static files (MediaPipe wasm).
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dest = resolve(root, 'public/mediapipe');
mkdirSync(dest, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  cpSync(resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm', f), resolve(dest, f));
}
console.log('[leviathan] copied mediapipe wasm → public/mediapipe');
