#!/usr/bin/env node
/**
 * Render the built app headlessly and save PNGs — exactly like the Android shell loads it:
 * files are served from <dist> at https://appassets.androidplatform.net/assets/www/ and EVERY other request is
 * blocked and reported (offline rule).
 *
 *   node scripts/screenshot.mjs [--dist dist] [--out <dir>] [--name shot] [--route home,apps]
 *        [--size 720|1080|both] [--theme aurora|ember|tide|mono] [--keys ArrowRight,ArrowDown,Enter]
 *        [--wait 900] [--motion reduced] [--perf low|high] [--state '{"settings":{"clock24h":true}}'] [--fresh]
 *
 * Output: <out>/<name>-<route>[-<theme>]-<720p|1080p>.png. Exits 1 on page errors or blocked network requests.
 */
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  if (i < 0) return d;
  const v = args[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};

const { chromium } = await import('playwright-core');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.resolve(root, opt('dist', 'dist'));
const out = path.resolve(root, opt('out', '.out/shots'));
const name = opt('name', 'shot');
const routes = String(opt('route', 'home')).split(',');
const sizeOpt = String(opt('size', 'both'));
const sizes = (sizeOpt === 'both' ? ['720', '1080'] : [sizeOpt]).map((s) => (s === '1080' ? { w: 1920, h: 1080, tag: '1080p' } : { w: 1280, h: 720, tag: '720p' }));
const theme = opt('theme');
const keys = opt('keys') ? String(opt('keys')).split(',') : [];
const wait = Number(opt('wait', 900));
const motion = opt('motion');
const perf = opt('perf', 'low');
const extraState = opt('state') ? JSON.parse(String(opt('state'))) : {};
const fresh = !!opt('fresh', false);

if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('No build at ' + dist + ' — run "npm run build" (or verify) first.');
  process.exit(2);
}
await mkdir(out, { recursive: true });

const ORIGIN = 'https://appassets.androidplatform.net';
const BASE = ORIGIN + '/assets/www/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
let failures = 0;

for (const size of sizes) {
  for (const route of routes) {
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, reducedMotion: motion === 'reduced' ? 'reduce' : 'no-preference' });
    const page = await ctx.newPage();
    const blocked = [];
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
    await ctx.route('**/*', async (r) => {
      const url = new URL(r.request().url());
      if (url.origin === ORIGIN && url.pathname.startsWith('/assets/www/')) {
        const rel = decodeURIComponent(url.pathname.slice('/assets/www/'.length)) || 'index.html';
        const file = path.join(dist, rel);
        if (!file.startsWith(dist) || !existsSync(file)) return r.fulfill({ status: 404, body: 'not found' });
        return r.fulfill({ status: 200, body: await readFile(file), contentType: MIME[path.extname(file)] ?? 'application/octet-stream' });
      }
      if (url.protocol === 'data:' || url.protocol === 'blob:') return r.continue();
      blocked.push(url.href);
      return r.abort('blockedbyclient');
    });
    const persisted = {
      state: {
        profile: { onboarded: !fresh },
        ...extraState,
        settings: { ...(extraState.settings ?? {}), ...(theme ? { theme } : {}) },
      },
      version: 1,
    };
    await page.addInitScript((p) => {
      if (!sessionStorage.getItem('__seeded')) {
        localStorage.setItem('hy300-os:v1', JSON.stringify(p));
        sessionStorage.setItem('__seeded', '1');
      }
    }, persisted);
    const q = new URLSearchParams({ perf: String(perf), ...(motion ? { motion: String(motion) } : {}) });
    await page.goto(BASE + 'index.html?' + q + '#/' + route, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    for (const k of keys) {
      await page.keyboard.press(k);
      await page.waitForTimeout(260);
    }
    await page.waitForTimeout(wait);
    const file = path.join(out, [name, route, theme].filter(Boolean).join('-') + '-' + size.tag + '.png');
    await page.screenshot({ path: file });
    console.log('wrote ' + path.relative(process.cwd(), file));
    if (blocked.length) {
      failures++;
      console.error('  ✗ blocked network requests (offline rule):\n    ' + [...new Set(blocked)].join('\n    '));
    }
    if (errors.length) {
      failures++;
      console.error('  ✗ page errors:\n    ' + errors.join('\n    '));
    }
    await ctx.close();
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
