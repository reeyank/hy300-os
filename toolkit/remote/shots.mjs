#!/usr/bin/env node
/**
 * Browser-test and screenshot the HY300 Remote page against the local preview harness (mock projector):
 *   node toolkit/remote/shots.mjs [--out <dir>] [--only <scenario>]
 * Exercises every tab and command path, uploads a real JPEG, checks offline / invalid-link states, and saves PNGs
 * at 390x844 (phone, 2x) and 1280x720 (laptop).
 */
import { mkdirSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from './preview.mjs';

const { chromium } = await import('playwright-core');

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d;
};
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.resolve(opt('out', path.join(root, 'toolkit/out/remote-shots')));
const only = opt('only', '');
const samplePhoto = process.env.REMOTE_SAMPLE_PHOTO || path.join(root, 'toolkit/out/remote-sample.jpg');
mkdirSync(outDir, { recursive: true });

if (!existsSync(samplePhoto)) {
  console.error('Missing sample photo at ' + samplePhoto + ' — set REMOTE_SAMPLE_PHOTO.');
  process.exit(2);
}

const preview = await startPreview({ port: 0 });
const base = `http://127.0.0.1:${preview.port}`;
const mock = (body) => fetch(base + '/__mock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const mockState = () => fetch(base + '/__mock').then((r) => r.json());

const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.error('  ✗ ' + msg);
};
const expect = (cond, msg) => {
  if (!cond) fail(msg);
  else console.log('  ✓ ' + msg);
};

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
let pageErrors = [];
let externalReqs = [];

async function newPage(opts) {
  const ctx = await browser.newContext({ viewport: opts.viewport, deviceScaleFactor: opts.dsf || 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  pageErrors = [];
  externalReqs = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && pageErrors.push('console: ' + m.text()));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol === 'data:' || u.protocol === 'blob:') return;
    if (u.origin !== base) externalReqs.push(r.url());
  });
  return { ctx, page };
}

async function shot(page, name) {
  // Let transient toasts clear so the screenshot shows the resting screen.
  await page.evaluate(() => {
    const t = document.getElementById('toast');
    if (t) t.dataset.show = 'false';
  });
  await page.waitForTimeout(140);
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });
  console.log('  wrote ' + path.relative(process.cwd(), file));
}

async function waitLoaded(page) {
  await page.waitForSelector('.plane-route', { timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}

function checkClean(label) {
  if (pageErrors.length) fail(label + ': page errors: ' + pageErrors.join(' | '));
  if (externalReqs.length) fail(label + ': external requests: ' + externalReqs.join(' | '));
}

const scenarios = {
  async phoneMain() {
    console.log('▸ phone main flow');
    await mock({ online: true, rejectAuth: false, resetCommands: true, resetUploads: true, theme: 'aurora', launcher: { route: 'home', overlay: null } });
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 }, dsf: 2, mobile: true });
    await page.goto(preview.url, { waitUntil: 'load' });
    await waitLoaded(page);

    const device = await page.textContent('#plane-device');
    const net = await page.textContent('#plane-net');
    const route = await page.textContent('#plane-route');
    expect(device === "HY300 Projector", 'plane shows the device name');
    expect(net === 'Online', 'plane shows Online');
    expect(route === 'Home', 'plane shows what is on the wall');
    expect((await page.textContent('#plane-addr')).includes('100.64.0.12 over Tailscale'), 'prefers the tailnet address');
    const iosMeta = await page.evaluate(() => {
      const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.getAttribute('content');
      const icon = document.querySelector('link[rel="apple-touch-icon"]');
      return {
        capable: meta('apple-mobile-web-app-capable'),
        mobile: meta('mobile-web-app-capable'),
        status: meta('apple-mobile-web-app-status-bar-style'),
        title: meta('apple-mobile-web-app-title'),
        icon: icon?.getAttribute('href') || '',
        sizes: icon?.getAttribute('sizes'),
      };
    });
    expect(iosMeta.capable === 'yes' && iosMeta.mobile === 'yes', 'iOS home-screen meta tags are present');
    expect(iosMeta.status === 'black-translucent' && iosMeta.title === 'HY300 Remote', 'iOS status bar and title metas are set');
    const iconPng = iosMeta.icon.startsWith('data:image/png;base64,') ? Buffer.from(iosMeta.icon.split(',')[1], 'base64') : Buffer.alloc(0);
    expect(iosMeta.sizes === '180x180' && iconPng.length > 500, 'apple-touch-icon is an inline 180x180 PNG');
    expect(iconPng.length >= 24 && iconPng.readUInt32BE(16) === 180 && iconPng.readUInt32BE(20) === 180, 'apple-touch-icon PNG is 180x180 pixels');
    await shot(page, 'remote-phone-home-390.png');

    // Home: launch a favorite app.
    await page.click('[data-cmd="openApp"][data-pkg="com.google.android.youtube.tv"]');
    await page.waitForSelector('#toast[data-show="true"]', { timeout: 4000 });
    let st = await mockState();
    expect(st.commands.some((c) => c.type === 'launchApp' && c.pkg === 'com.google.android.youtube.tv'), 'tapping an app sends launchApp');
    expect((await page.textContent('#toast')).startsWith('Opening YouTube'), 'toast names the app');
    await page.waitForTimeout(400);

    // Apps.
    await page.click('[data-tab="apps"]');
    await page.waitForSelector('#apps-list .row', { timeout: 4000 });
    await page.waitForTimeout(250);
    const appCount = await page.locator('#apps-list .row').count();
    expect(appCount === 14, 'apps tab lists all 14 apps (got ' + appCount + ')');
    await shot(page, 'remote-phone-apps-390.png');
    await page.fill('#apps-q', 'you');
    await page.waitForTimeout(200);
    expect((await page.locator('#apps-list .row').count()) === 1, 'search narrows to YouTube');
    await shot(page, 'remote-phone-apps-search-390.png');
    await page.fill('#apps-q', 'zzzz');
    await page.waitForTimeout(150);
    expect((await page.locator('#apps-list .empty').textContent()) === 'No apps match', 'empty search says No apps match');
    await page.click('[data-action="clear-search"]');
    await page.waitForTimeout(150);
    expect((await page.locator('#apps-list .row').count()) === 14, 'Clear search restores the list');

    // Push.
    await page.click('[data-tab="push"]');
    await page.waitForSelector('#announce-text', { timeout: 4000 });
    await page.waitForTimeout(250);
    expect(await page.isDisabled('#announce-btn'), 'Show on the wall is disabled with empty text');
    await shot(page, 'remote-phone-push-390.png');
    await page.fill('#announce-text', 'Pizza is here.');
    await page.setInputFiles('#photo-input', samplePhoto);
    await page.waitForSelector('.photo-preview', { timeout: 5000 });
    await page.waitForTimeout(250);
    await page.locator('#photo-box').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await shot(page, 'remote-phone-push-filled-390.png');
    await page.click('[data-action="show-announce"]');
    await page.waitForSelector('#toast[data-show="true"]', { timeout: 4000 });
    st = await mockState();
    expect(st.commands.some((c) => c.type === 'announce' && c.text === 'Pizza is here.'), 'text push sends announce');
    await page.waitForTimeout(300);
    await page.click('[data-action="upload-photo"]');
    await page.waitForFunction(() => document.querySelector('#photo-note') && document.querySelector('#photo-note').textContent.includes('Showing on the wall'), null, { timeout: 8000 });
    st = await mockState();
    expect(st.uploads.length === 1, 'photo upload stored one image');
    expect(st.commands.some((c) => c.type === 'showPhoto' && String(c.url).includes('/api/wall/')), 'upload triggers showPhoto');
    await page.waitForTimeout(300);
    await page.locator('#photo-box').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await shot(page, 'remote-phone-push-uploaded-390.png');
    await page.fill('#link-url', 'youtube.com/watch?v=dQw4w9WgXcQ');
    await page.click('[data-action="submit-link"]');
    await page.waitForFunction(() => document.querySelector('#toast') && document.querySelector('#toast').textContent.includes('Opened on the projector'), null, { timeout: 4000 });
    st = await mockState();
    expect(st.commands.some((c) => c.type === 'openUrl' && c.url === 'https://youtube.com/watch?v=dQw4w9WgXcQ'), 'link push sends openUrl with https');
    await page.waitForTimeout(300);

    // Look.
    await page.click('[data-tab="look"]');
    await page.waitForSelector('.themes .theme', { timeout: 4000 });
    await page.waitForTimeout(250);
    expect((await page.locator('.theme[aria-pressed="true"]').getAttribute('data-theme')) === 'aurora', 'Signal is marked in use');
    await shot(page, 'remote-phone-look-390.png');
    await page.click('.theme[data-theme="ember"]');
    await page.waitForFunction(() => {
      const el = document.querySelector('.theme[aria-pressed="true"]');
      return el && el.getAttribute('data-theme') === 'ember';
    }, null, { timeout: 6000 });
    st = await mockState();
    expect(st.commands.some((c) => c.type === 'setTheme' && c.id === 'ember'), 'tapping Tungsten sends setTheme');
    await page.waitForTimeout(250);
    await shot(page, 'remote-phone-look-tungsten-390.png');
    await page.click('[data-cmd="toggleAmbient"]');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-cmd="toggleAmbient"]');
      return el && el.getAttribute('aria-checked') === 'true';
    }, null, { timeout: 6000 });
    st = await mockState();
    expect(st.commands.some((c) => c.type === 'openAmbient'), 'ambient toggle on sends openAmbient');
    await page.click('[data-cmd="toggleAmbient"]');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-cmd="toggleAmbient"]');
      return el && el.getAttribute('aria-checked') === 'false';
    }, null, { timeout: 6000 });
    st = await mockState();
    expect(st.commands.some((c) => c.type === 'home'), 'ambient toggle off sends home');

    // Remote keys on the plane.
    const before = (await mockState()).commands.length;
    await page.click('.plate-btn[data-cmd="home"]');
    await page.waitForTimeout(300);
    await page.click('.plate-btn[data-cmd="back"]');
    await page.waitForTimeout(400);
    st = await mockState();
    const sent = st.commands.slice(before).map((c) => c.type);
    expect(sent.includes('home') && sent.includes('back'), 'Home and Back plate keys send commands');
    checkClean('phone main');
    await ctx.close();
  },

  async offline() {
    console.log('▸ offline states');
    await mock({ online: true, rejectAuth: false, resetCommands: true, launcher: { route: 'home', overlay: null } });
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 }, dsf: 2, mobile: true });
    await page.goto(preview.url, { waitUntil: 'load' });
    await waitLoaded(page);
    await mock({ online: false });
    await page.waitForSelector('.banner', { timeout: 9000 });
    expect((await page.textContent('#plane-net')) === 'Offline', 'plane turns Offline while polling fails');
    await page.waitForTimeout(200);
    await shot(page, 'remote-phone-offline-banner-390.png');
    await page.click('.plate-btn[data-cmd="home"]');
    await page.waitForSelector('#toast[data-show="true"]', { timeout: 4000 });
    expect((await page.textContent('#toast')).includes("Couldn't reach the projector"), 'command while offline shows the plain error');
    await page.waitForTimeout(2200);
    await mock({ online: true });
    await page.waitForFunction(() => !document.querySelector('.banner'), null, { timeout: 9000 });
    expect((await page.textContent('#plane-net')) === 'Online', 'recovers to Online when the projector returns');
    await ctx.close();

    // Fresh load while offline.
    await mock({ online: false });
    const p2 = await newPage({ viewport: { width: 390, height: 844 }, dsf: 2, mobile: true });
    await p2.page.goto(preview.url, { waitUntil: 'load' });
    await p2.page.waitForSelector('.state-title', { timeout: 8000 });
    expect((await p2.page.textContent('.state-title')) === 'Projector offline', 'fresh offline load shows Projector offline');
    await shot(p2.page, 'remote-phone-offline-390.png');
    await mock({ online: true });
    await p2.page.click('[data-action="retry"]');
    await p2.page.waitForSelector('.plane-route', { timeout: 8000 });
    expect((await p2.page.textContent('#plane-route')) === 'Home', 'Try again connects');
    await p2.ctx.close();

    // Token no longer accepted.
    await mock({ rejectAuth: true });
    const p3 = await newPage({ viewport: { width: 390, height: 844 }, dsf: 2, mobile: true });
    await p3.page.goto(preview.url, { waitUntil: 'load' });
    await p3.page.waitForSelector('.state-title', { timeout: 8000 });
    expect((await p3.page.textContent('.state-title')) === 'This link is no longer valid', 'rejected token shows the invalid-link state');
    await shot(p3.page, 'remote-phone-invalid-390.png');
    await mock({ rejectAuth: false });
    await p3.ctx.close();
  },

  async laptop() {
    console.log('▸ laptop 1280x720');
    await mock({ online: true, rejectAuth: false, resetCommands: true, theme: 'aurora', launcher: { route: 'home', overlay: null } });
    const { ctx, page } = await newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(preview.url, { waitUntil: 'load' });
    await waitLoaded(page);
    await shot(page, 'remote-laptop-home-1280.png');
    await page.click('[data-tab="apps"]');
    await page.waitForSelector('#apps-list .row', { timeout: 4000 });
    await page.waitForTimeout(250);
    await shot(page, 'remote-laptop-apps-1280.png');
    await page.click('[data-tab="push"]');
    await page.waitForSelector('#announce-text', { timeout: 4000 });
    await page.fill('#announce-text', 'Pizza is here.');
    await page.setInputFiles('#photo-input', samplePhoto);
    await page.waitForSelector('.photo-preview', { timeout: 5000 });
    await page.waitForTimeout(300);
    await shot(page, 'remote-laptop-push-1280.png');
    await page.click('[data-tab="look"]');
    await page.waitForSelector('.themes .theme', { timeout: 4000 });
    await page.waitForTimeout(250);
    await shot(page, 'remote-laptop-look-1280.png');
    checkClean('laptop');
    await ctx.close();
  },

  async reduced() {
    console.log('▸ reduced motion phone home');
    await mock({ online: true, rejectAuth: false, theme: 'aurora', launcher: { route: 'home', overlay: null } });
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 }, dsf: 2, mobile: true, reduced: true });
    await page.goto(preview.url, { waitUntil: 'load' });
    await waitLoaded(page);
    await shot(page, 'remote-phone-home-reduced-390.png');
    checkClean('reduced');
    await ctx.close();
  },
};

try {
  for (const [name, fn] of Object.entries(scenarios)) {
    if (only && only !== name) continue;
    await fn();
  }
} finally {
  await browser.close();
  await preview.close();
}

if (failures.length) {
  console.error('\n' + failures.length + ' check(s) failed');
  process.exit(1);
}
console.log('\nAll remote page checks passed.');
process.exit(0);
