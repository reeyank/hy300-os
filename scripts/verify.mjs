#!/usr/bin/env node
/**
 * Per-seam verification that is safe to run while other seams work in the same repo:
 *  1. typecheck the whole app, but only FAIL on errors in files the seam owns (others are listed as warnings)
 *  2. vite build into a private dir (.out/seams/<seam>, or --build-dir) — never the shared dist/
 *  3. screenshot the seam's routes at 1280x720 and 1920x1080 into --out (default: .out/verify/<seam>)
 *
 *   node scripts/verify.mjs --seam home --out .out/verify/home
 *        [--route home,apps] [--theme ember] [--keys ArrowDown] [--no-shots] [--build-dir DIR]
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  if (i < 0) return d;
  const v = args[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const seams = JSON.parse(readFileSync(path.join(root, 'seams.json'), 'utf8'));
const seamId = opt('seam');
const seam = seams.seams[seamId];
if (!seam) {
  console.error('Usage: --seam <' + Object.keys(seams.seams).join('|') + '>');
  process.exit(2);
}
const owns = (f) => seam.owns.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p));

console.log('▸ typecheck');
const tsc = spawnSync(path.join(root, 'node_modules/.bin/tsc'), ['--noEmit', '-p', 'tsconfig.json'], { cwd: root, encoding: 'utf8' });
const lines = (tsc.stdout + tsc.stderr).split('\n').filter((l) => /\.tsx?\(\d+,\d+\)/.test(l));
const mine = lines.filter((l) => owns(l.split('(')[0]));
const theirs = lines.filter((l) => !owns(l.split('(')[0]));
if (theirs.length) console.warn('  ⚠ ' + theirs.length + ' type errors in files you do not own (not your problem; do not edit them):\n    ' + theirs.slice(0, 8).join('\n    '));
if (mine.length) {
  console.error('  ✗ type errors in your files:\n    ' + mine.join('\n    '));
  process.exit(1);
}
console.log('  ✓ no type errors in ' + seamId + ' files');

const outDir = path.resolve(opt('build-dir', path.join(root, '.out/seams', seamId)));
console.log('▸ build → ' + outDir);
execFileSync(path.join(root, 'node_modules/.bin/vite'), ['build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
console.log('  ✓ built');

if (opt('no-shots')) process.exit(0);
const shotArgs = ['scripts/screenshot.mjs', '--dist', outDir, '--name', seamId, '--route', String(opt('route', seam.routes.join(',')))];
for (const k of ['out', 'theme', 'keys', 'size', 'wait', 'motion', 'perf', 'state']) if (opt(k)) shotArgs.push('--' + k, String(opt(k)));
if (!opt('out')) shotArgs.push('--out', path.join(root, '.out/verify', seamId));
console.log('▸ screenshots');
const r = spawnSync(process.execPath, shotArgs, { cwd: root, stdio: 'inherit' });
process.exit(r.status ?? 1);
