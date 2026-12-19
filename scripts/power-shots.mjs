#!/usr/bin/env node
/**
 * Power control browser-mock screenshot + state matrix at 1280x720 and 1920x1080.
 * Serves the built app offline (only /assets/www/ from <dist>, everything else blocked) and asserts
 * zero page errors, zero external requests, DOM <= 1500, no clipped text and the expected power copy.
 *
 *   node scripts/power-shots.mjs --dist dist --out .out/power-shots [--size 720|1080|both]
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
const dist = path.resolve(opt('dist', 'dist'));
const out = path.resolve(opt('out', path.join(root, '.out/power-shots')));
const sizeOpt = String(opt('size', 'both'));
const sizes = (sizeOpt === 'both' ? ['720', '1080'] : [sizeOpt]).map((s) => (s === '1080' ? { w: 1920, h: 1080, tag: '1080p' } : { w: 1280, h: 720, tag: '720p' }));
const only = opt('only', null);

if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('No build at ' + dist + ' — build first.');
  process.exit(2);
}
await mkdir(out, { recursive: true });

const ORIGIN = 'https://appassets.androidplatform.net';
const BASE = ORIGIN + '/assets/www/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

function norm(t) {
  return String(t ?? '')
    .replace(/\u2011/g, '-')
    .replace(/\u2019/g, "'")
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SHOTS = [
  {
    id: 'settings-system-power',
    route: 'settings?section=system',
    focus: 'set-sys-shutoff',
    expect: ['Power', 'Shut off', 'Lamp off, projector in standby. Wi-Fi stays on for the remote.', 'Power on', 'Already on', 'Already on. The projector is awake.'],
    sizes: ['720', '1080'],
  },
  {
    id: 'power-confirm',
    route: 'settings?section=system',
    focus: 'set-sys-shutoff',
    enter: true,
    expect: ['Shut off the projector?', 'The lamp goes dark and the projector goes to standby. Wi-Fi stays on, so you can power it back on from the remote or your iPhone.', 'Cancel', 'Shut off'],
    focusAfter: 'power-cancel',
    dialog: 'Shut off the projector',
    sizes: ['720', '1080'],
  },
  {
    id: 'power-confirm-right',
    route: 'settings?section=system',
    focus: 'set-sys-shutoff',
    enter: true,
    keys: ['ArrowRight'],
    expect: ['Shut off the projector?', 'Cancel', 'Shut off'],
    focusAfter: 'power-confirm',
    dialog: 'Shut off the projector',
    sizes: ['720', '1080'],
  },
  {
    id: 'power-no-write',
    route: 'settings?section=system',
    query: 'power=no-write',
    focus: 'set-sys-shutoff',
    enter: true,
    expect: ['Turn on power control', 'HY300 OS needs permission to change system settings to put the projector in standby. It uses that only to turn the lamp off and nothing else.', 'Cancel', 'Turn on power control'],
    focusAfter: 'power-cancel',
    dialog: 'Turn on power control',
    sizes: ['720', '1080'],
  },
  {
    id: 'quick-settings',
    route: 'home',
    keys: ['q'],
    expect: ['Quick settings', 'Shut off', 'Power on', 'Theme', 'All settings'],
    dialog: 'Quick settings',
    quickFits: true,
    sizes: ['720', '1080'],
  },
  {
    id: 'quick-settings-asleep',
    route: 'home',
    query: 'power=asleep',
    keys: ['q'],
    expect: ['Quick settings', 'Shut off', 'Power on', 'Theme', 'All settings'],
    dialog: 'Quick settings',
    quickFits: true,
    sizes: ['720', '1080'],
  },
  {
    id: 'settings-system-asleep',
    route: 'settings?section=system',
    query: 'power=asleep',
    focus: 'set-sys-poweron',
    expect: ['The projector is asleep. Power on to wake it.', 'Asleep', 'Power on', 'Wake', 'Wake the projector from standby.'],
    sizes: ['720', '1080'],
  },
  {
    id: 'settings-system-power-quick-confirm',
    route: 'settings?section=system',
    focus: 'set-sys-shutoff',
    click: true,
    expect: ['Shut off the projector?', 'Cancel', 'Shut off'],
    focusAfter: 'power-cancel',
    dialog: 'Shut off the projector',
    sizes: ['720'],
  },
];

const selected = SHOTS.filter((s) => !only || s.id.includes(String(only)));
const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
let passed = 0;
let failed = 0;
const failures = [];
const ok = () => passed++;
const fail = (msg) => {
  failed++;
  failures.push(msg);
};

for (const size of sizes) {
  for (const shot of selected) {
    if (shot.sizes && !shot.sizes.includes(size.tag === '1080p' ? '1080' : '720')) continue;
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    const page = await ctx.newPage();
    const errors = [];
    const blocked = [];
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
    await page.addInitScript((p) => {
      localStorage.setItem('hy300-os:v1', JSON.stringify(p));
    }, { state: { profile: { onboarded: true }, settings: {} }, version: 1 });
    const q = 'perf=low' + (shot.query ? '&' + shot.query : '');
    await page.goto(BASE + 'index.html?' + q + '#/' + shot.route, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    if (shot.focus) {
      await page.locator(`[data-focus-id="${shot.focus}"]`).scrollIntoViewIfNeeded();
      await page.locator(`[data-focus-id="${shot.focus}"]`).focus();
      await page.waitForTimeout(120);
    }
    if (shot.enter) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
    }
    if (shot.click) {
      await page.locator(`[data-focus-id="${shot.focus}"]`).click();
      await page.waitForTimeout(300);
    }
    for (const k of shot.keys || []) {
      await page.keyboard.press(k);
      await page.waitForTimeout(220);
    }
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(out, `${shot.id}-${size.tag}.png`) });

    const label = `[${shot.id} ${size.tag}]`;
    if (errors.length) fail(`${label} page errors: ${errors.join(' | ')}`);
    else ok();
    if (blocked.length) fail(`${label} external requests: ${[...new Set(blocked)].join(', ')}`);
    else ok();
    const info = await page.evaluate(() => {
      const text = (document.body.innerText || '').replace(/\u2011/g, '-').replace(/\u2019/g, "'").replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const activeInScope = !!(active && active.closest('[data-focus-scope]'));
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).map((d) => ({ label: d.getAttribute('aria-label'), rect: (({ top, bottom, height }) => ({ top: Math.round(top), bottom: Math.round(bottom), height: Math.round(height) }))(d.getBoundingClientRect()) }));
      const clipped = [];
      const stage = document.getElementById('stage') || document.body;
      for (const el of stage.querySelectorAll('*')) {
        if (el.closest('svg')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (!(cs.overflowX === 'hidden' || cs.overflow === 'hidden')) continue;
        if (cs.textOverflow === 'ellipsis') continue;
        const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
        if (!own) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) clipped.push((el.textContent || '').trim().slice(0, 60));
      }
      const powerPair = (() => {
        const a = document.querySelector('[data-focus-id="qs-shutoff"]');
        const b = document.querySelector('[data-focus-id="qs-poweron"]');
        if (!a || !b) return null;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return { aTop: Math.round(ra.top), aBottom: Math.round(ra.bottom), bTop: Math.round(rb.top), bBottom: Math.round(rb.bottom), aW: Math.round(ra.width), bW: Math.round(rb.width), visible: ra.width > 0 && rb.width > 0 };
      })();
      return {
        text,
        domCount: document.querySelectorAll('*').length,
        canvases: document.querySelectorAll('canvas').length,
        focusedId: active ? active.getAttribute('data-focus-id') : null,
        activeInScope,
        dialogs,
        clipped,
        powerPair,
        vh: window.innerHeight,
      };
    });
    const body = norm(info.text);
    if (info.domCount <= 1500) ok();
    else fail(`${label} DOM ${info.domCount} > 1500`);
    if (info.canvases === 0) ok();
    else fail(`${label} canvas present (${info.canvases})`);
    if (!info.clipped.length) ok();
    else fail(`${label} clipped text: ${info.clipped.join(' | ')}`);
    for (const want of shot.expect || []) {
      if (body.includes(norm(want))) ok();
      else fail(`${label} missing copy: ${JSON.stringify(want)}`);
    }
    if (shot.dialog) {
      const d = info.dialogs.find((x) => x.label === shot.dialog);
      if (d && info.activeInScope) ok();
      else fail(`${label} dialog ${JSON.stringify(shot.dialog)} not open/trapped: ${JSON.stringify(info.dialogs)} activeInScope=${info.activeInScope}`);
    }
    if (shot.focusAfter) {
      if (info.focusedId === shot.focusAfter) ok();
      else fail(`${label} focus ${info.focusedId} != ${shot.focusAfter}`);
    }
    if (shot.quickFits) {
      const d = info.dialogs.find((x) => x.label === 'Quick settings');
      const pair = info.powerPair;
      if (d && pair && pair.visible && d.rect.bottom <= info.vh + 1 && d.rect.top >= -1 && pair.aTop >= 0 && pair.aBottom <= info.vh) ok();
      else fail(`${label} quick settings/power pair does not fit: ${JSON.stringify({ d, pair, vh: info.vh })}`);
    }
    await ctx.close();
  }
}

await browser.close();
console.log(`power-shots: ${passed} assertions passed, ${failed} failed`);
if (failed) {
  console.error(failures.join('\n'));
  process.exit(1);
}
