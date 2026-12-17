import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalog, keys, model, pins, layout } from '../src/bench/config.ts';
import { NodeIO } from '@gltf-transform/core';
import { meshopt } from '@gltf-transform/functions';
import {
  EXTMeshoptCompression,
  KHRMeshQuantization
} from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
const dir = mkdtempSync(join(tmpdir(), 'volt-'));
const list = keys
  .filter((k) => !process.argv[2] || process.argv.includes(k))
  .map((k) => ({
    ...catalog[k],
    k,
    m: model(k),
    pos: pins(k),
    lay: layout(k)
  }));
writeFileSync(join(dir, 'list.json'), JSON.stringify(list));
execFileSync(
  process.env.BLENDER ||
    {
      darwin: '/Applications/Blender.app/Contents/MacOS/Blender',
      win32: 'blender.exe'
    }[process.platform] ||
    'blender',
  [
    '-b',
    '--factory-startup',
    '--python-exit-code',
    '1',
    '-P',
    'scripts/parts.py',
    '--',
    dir
  ],
  { stdio: 'inherit' }
);
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (let { k } of list) {
  let doc = await io.read(join(dir, k + '.glb'));
  await doc.transform(
    meshopt({
      encoder: MeshoptEncoder,
      simplifier: MeshoptSimplifier,
      level: 'medium'
    })
  );
  await io.write('public/models/' + k + '.glb', doc);
}
rmSync(dir, { recursive: true });
