#!/usr/bin/env node
/**
 * Browser-test the launcher side of HY300 Remote: window.__hy300Remote, the announcement and photo overlays,
 * D-pad focus preservation, auto-dismiss, BACK dismissal, and every command against the browser bridge mock.
 * Loads a built dist (default: dist; build with npm run build, or pass --dist <dir>).
 * Set REMOTE_SAMPLE_PHOTO=/path/to/photo.jpg (default: toolkit/out/remote-sample.jpg).
 *
 *   node toolkit/remote/launcher-check.mjs [--dist <dir>] [--out <dir>]
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = await import('playwright-core');

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d;
};
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dist = path.resolve(opt('dist', path.join(root, 'dist')));
const outDir = path.resolve(opt('out', path.join(root, 'toolkit/out/launcher-check')));
const samplePhoto = process.env.REMOTE_SAMPLE_PHOTO || path.join(root, 'toolkit/out/remote-sample.jpg');
mkdirSync(outDir, { recursive: true });

if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('No build at ' + dist + ' — run npm run build first, or pass --dist <dir>.');
  process.exit(2);
}
if (!existsSync(samplePhoto)) {
  console.error('Missing sample photo at ' + samplePhoto);
  process.exit(2);
}

const ORIGIN = 'https://appassets.androidplatform.net';
const BASE = ORIGIN + '/assets/www/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };

const failures = [];
const expect = (cond, msg) => {
  if (cond) console.log('  ✓ ' + msg);
  else {
    failures.push(msg);
    console.error('  ✗ ' + msg);
  }
};

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const pageErrors = [];
const external = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && pageErrors.push('console: ' + m.text()));
await ctx.route('**/*', async (r) => {
  const url = new URL(r.request().url());
  if (url.origin === ORIGIN && url.pathname.startsWith('/assets/www/')) {
    const rel = decodeURIComponent(url.pathname.slice('/assets/www/'.length)) || 'index.html';
    const file = path.join(dist, rel);
    if (!file.startsWith(dist) || !existsSync(file)) return r.fulfill({ status: 404, body: 'not found' });
    return r.fulfill({ status: 200, body: readFileSync(file), contentType: MIME[path.extname(file)] ?? 'application/octet-stream' });
  }
  // The projector's own wall server on loopback, emulated for the photo overlay. The launcher WebView runs on
  // the asset origin, so the photo overlay must use the absolute loopback URL, not a relative /api/wall path.
  if ((url.origin === ORIGIN || url.hostname === '127.0.0.1') && url.pathname === '/api/wall/sample') {
    return r.fulfill({ status: 200, body: readFileSync(samplePhoto), contentType: 'image/jpeg' });
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:') return r.continue();
  external.push(url.href);
  return r.abort('blockedbyclient');
});

async function shot(name) {
  const t = await page.evaluate(() => {
    const el = document.querySelector('[data-remote-overlay]');
    return !!el;
  });
  if (t) await page.waitForTimeout(360);
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });
  console.log('  wrote ' + path.relative(process.cwd(), file));
}

const mockState = () => page.evaluate(() => {
  try {
    return JSON.parse(localStorage.getItem('hy300-os:mock:remoteState') || 'null');
  } catch {
    return null;
  }
});
const parseMock = (key) => page.evaluate((k) => {
  try {
    return JSON.parse(localStorage.getItem('hy300-os:mock:' + k));
  } catch {
    return undefined;
  }
}, key);
const focusId = () => page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-focus-id'));
const command = (cmd) => page.evaluate((c) => window.__hy300Remote(c), cmd);
const wait = (ms) => page.waitForTimeout(ms);

try {
  console.log('▸ launcher remote handling');
  await page.addInitScript(() => {
    localStorage.setItem('hy300-os:v1', JSON.stringify({ state: { profile: { onboarded: true } }, version: 1 }));
  });
  await page.goto(BASE + 'index.html?perf=low&motion=full#/home', { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await wait(700);

  expect(await page.evaluate(() => typeof window.__hy300Remote === 'function'), 'window.__hy300Remote is registered');
  let st = await mockState();
  expect(!!st && st.theme === 'aurora' && st.route === 'home', 'launcher publishes theme + route for /api/state');
  expect(!!st && st.deviceName === "HY300 Projector", 'published state carries the device name');
  expect(!!st && Array.isArray(st.favorites) && st.favorites.length > 0, 'published state carries favorites');

  // Focus something so we can prove the overlay does not break the D-pad model.
  await page.keyboard.press('ArrowRight');
  await wait(200);
  let fid = await focusId();
  if (!fid) {
    await page.keyboard.press('ArrowDown');
    await wait(200);
    fid = await focusId();
  }
  expect(!!fid, 'a focusable is focused before the overlay (got ' + fid + ')');

  // Announcement (short) + any key dismisses and focus is untouched.
  await command({ type: 'announce', text: 'Pizza is here.' });
  await page.waitForSelector('[data-remote-overlay="announce"]', { timeout: 2000 });
  expect((await page.textContent('[data-remote-overlay="announce"] p')) === 'Pizza is here.', 'announcement text is on the wall');
  const style = await page.evaluate(() => {
    const el = document.querySelector('[data-remote-overlay="announce"]');
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, color: cs.color };
  });
  expect(style.bg === 'rgb(29, 46, 189)', 'announcement sits on the Signal plane (' + style.bg + ')');
  await shot('launcher-announce-short-720p.png');
  const hashBeforeKey = await page.evaluate(() => location.hash);
  // Any key dismisses the overlay; it must not also move focus or activate anything behind it.
  await page.keyboard.press('ArrowRight');
  await wait(200);
  expect((await page.locator('[data-remote-overlay]').count()) === 0, 'any key dismisses the announcement');
  expect((await focusId()) === fid, 'focus returns to where you were');
  expect((await page.evaluate(() => location.hash)) === hashBeforeKey, 'the dismissing key does not navigate');
  // The D-pad works normally again right after.
  await page.keyboard.press('ArrowLeft');
  await wait(150);
  const moved = await focusId();
  expect(moved !== fid, 'D-pad focus moves again after the overlay closes (' + moved + ')');
  await page.keyboard.press('ArrowRight');
  await wait(150);
  expect((await focusId()) === fid, 'D-pad returns to the previous item');

  // Announcement (longer) + native BACK dismisses.
  await command({ type: 'announce', text: 'The projector is warming up. Give it a minute, then pick something from the list.' });
  await page.waitForSelector('[data-remote-overlay="announce"]', { timeout: 2000 });
  await shot('launcher-announce-long-720p.png');
  const hashBeforeBack = await page.evaluate(() => location.hash);
  await page.evaluate(() => window.__hy300NativeEvent('back'));
  await wait(200);
  expect((await page.locator('[data-remote-overlay]').count()) === 0, 'remote BACK dismisses the announcement');
  const hashAfterBack = await page.evaluate(() => location.hash);
  expect(hashAfterBack === hashBeforeBack, 'BACK on the overlay does not navigate away (' + hashBeforeBack + ' → ' + hashAfterBack + ')');
  expect((await focusId()) === fid, 'focus returns after BACK dismisses');

  // Auto dismiss (handler supports a custom duration; the server always sends the 20 s default).
  await page.evaluate(() => window.__hy300Remote({ type: 'announce', text: 'Back in five.', seconds: 4 }));
  await page.waitForSelector('[data-remote-overlay="announce"]', { timeout: 2000 });
  await wait(4300);
  expect((await page.locator('[data-remote-overlay]').count()) === 0, 'announcement clears itself after its duration');

  // Photo wall.
  await command({ type: 'showPhoto', url: '/api/wall/sample' });
  await page.waitForSelector('[data-remote-overlay="photo"] img', { timeout: 2000 });
  await page.waitForFunction(() => {
    const img = document.querySelector('[data-remote-overlay="photo"] img');
    return img && img.complete && img.naturalWidth > 0;
  }, null, { timeout: 4000 });
  const imgSrc = await page.evaluate(() => document.querySelector('[data-remote-overlay="photo"] img').src);
  expect(imgSrc === 'http://127.0.0.1:8787/api/wall/sample?t=preview-token-0000000000000000', 'relative /api/wall URL resolves to the projector loopback server (got ' + imgSrc + ')');
  const anim = await page.evaluate(() => getComputedStyle(document.querySelector('[data-remote-overlay="photo"] img')).animationName);
  expect(anim.includes('photoDrift'), 'photo drifts with a transform-only animation (' + anim + ')');
  await shot('launcher-photo-720p.png');
  await page.keyboard.press('ArrowRight');
  await wait(200);
  expect((await page.locator('[data-remote-overlay]').count()) === 0, 'any key dismisses the photo');
  expect((await focusId()) === fid, 'focus returns after the photo closes');

  // A non-local photo URL is refused.
  await command({ type: 'showPhoto', url: 'https://example.com/evil.jpg' });
  await wait(250);
  expect((await page.locator('[data-remote-overlay]').count()) === 0, 'photo URLs outside /api/wall/ are ignored');

  // Commands against the mock bridge.
  await page.evaluate(() => {
    window.__acts = [];
    window.addEventListener('hy300:mock-action', (e) => window.__acts.push(e.detail.message));
  });
  await command({ type: 'launchApp', pkg: 'com.google.android.youtube.tv' });
  await wait(250);
  let acts = await page.evaluate(() => window.__acts);
  expect(acts.includes('Launching YouTube'), 'launchApp uses the existing bridge launch flow');
  await command({ type: 'openUrl', url: 'https://youtube.com/watch?v=abc' });
  await wait(200);
  acts = await page.evaluate(() => window.__acts);
  expect(acts.includes('Open https://youtube.com/watch?v=abc'), 'openUrl uses the existing bridge');
  await command({ type: 'setTheme', id: 'ember' });
  await wait(350);
  expect((await page.evaluate(() => document.documentElement.dataset.theme)) === 'ember', 'setTheme changes the launcher theme live');
  st = await mockState();
  expect(!!st && st.theme === 'ember' && st.themeName === 'Tungsten', 'new theme is republished to /api/state');
  await command({ type: 'navigate', route: 'mirror' });
  await wait(300);
  expect((await page.evaluate(() => location.hash)).includes('mirror'), 'navigate opens a HY300 OS route');
  await command({ type: 'openAmbient' });
  await wait(300);
  expect((await page.evaluate(() => location.hash)).includes('ambient'), 'openAmbient opens the screensaver');
  await command({ type: 'navigate', route: 'settings' });
  await wait(300);
  await command({ type: 'back' });
  await wait(350);
  const backHash = await page.evaluate(() => location.hash);
  expect(backHash.includes('ambient'), 'back goes back through the launcher stack (' + backHash + ')');
  await command({ type: 'home' });
  await wait(300);
  expect((await page.evaluate(() => location.hash)).includes('home'), 'home returns to the home screen');
  await command({ type: 'setBrightness', v: 0.4 });
  await command({ type: 'setVolume', v: 0.3 });
  await wait(200);
  expect((await parseMock('brightness')) === 0.4, 'setBrightness reaches the bridge');
  expect((await parseMock('volume')) === 0.3, 'setVolume reaches the bridge');
  await command({ type: 'setTheme', id: 'nope' });
  await command({ type: 'getState' });
  await wait(200);
  st = await mockState();
  expect((await page.evaluate(() => document.documentElement.dataset.theme)) === 'ember' && !!st, 'unknown commands are ignored; getState works');
  expect((await page.evaluate(() => window.__hy300Remote({ type: 'bogus' }), 0), true), 'unknown command does not throw');

  if (external.length) failures.push('external requests: ' + external.join(', '));
  if (pageErrors.length) failures.push('page errors: ' + pageErrors.join(' | '));
} finally {
  await browser.close();
}

if (external.length) console.error('  ✗ external requests: ' + external.join(', '));
if (pageErrors.length) console.error('  ✗ page errors: ' + pageErrors.join(' | '));
if (failures.length) {
  console.error('\n' + failures.length + ' check(s) failed');
  process.exit(1);
}
console.log('\nAll launcher remote checks passed.');
process.exit(0);
