/**
 * 下载真实行星贴图（Solar System Scope，CC BY 4.0）到 vendor/planets/。
 * 只在需要重新拉资源时跑一次：node tools/fetch-textures.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'vendor', 'planets');
const BASE = 'https://www.solarsystemscope.com/textures/download/';

const FILES = {
  'saturn.jpg': '2k_saturn.jpg',
  'jupiter.jpg': '2k_jupiter.jpg',
  'mars.jpg': '2k_mars.jpg',
  'mercury.jpg': '2k_mercury.jpg',
  'venus.jpg': '2k_venus_atmosphere.jpg',
  'uranus.jpg': '2k_uranus.jpg',
  'neptune.jpg': '2k_neptune.jpg',
};

await mkdir(OUT, { recursive: true });

for (const [local, remote] of Object.entries(FILES)) {
  const dst = path.join(OUT, local);
  if (existsSync(dst)) {
    console.log('skip', local);
    continue;
  }
  const t0 = Date.now();
  const res = await fetch(BASE + remote);
  if (!res.ok) {
    console.log('FAIL', remote, res.status);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dst, buf);
  console.log('saved', local, (buf.length / 1024).toFixed(0) + ' KB', Date.now() - t0 + 'ms');
}
