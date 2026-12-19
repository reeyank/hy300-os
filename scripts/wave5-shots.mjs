#!/usr/bin/env node
/**
 * Wave 5 browser-mock screenshot + state matrix.
 *
 * Serves the built app offline exactly like the Android shell (only /assets/www/ from <dist>, every other request
 * blocked), renders each Wave 5 screen state at 1280x720 and 1920x1080, saves PNGs, and asserts:
 *  - zero page errors, zero external network requests
 *  - zero canvas on these screens, DOM node count <= 1500
 *  - expected copy present, forbidden copy absent, key elements present/absent
 *  - no clipped text inside hidden-overflow elements (unless it uses an ellipsis)
 *
 *   node scripts/wave5-shots.mjs --dist dist --out .out/wave5-shots [--size 720|1080|both] [--only wifi]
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
const out = path.resolve(opt('out', path.join(root, '.out/wave5-shots')));
const sizeOpt = String(opt('size', 'both'));
const sizes = (sizeOpt === 'both' ? ['720', '1080'] : [sizeOpt]).map((s) => (s === '1080' ? { w: 1920, h: 1080, tag: '1080p' } : { w: 1280, h: 720, tag: '720p' }));
const only = opt('only', null);
const wait = Number(opt('wait', 700));

if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('No build at ' + dist + ' — build first.');
  process.exit(2);
}
await mkdir(out, { recursive: true });

const ORIGIN = 'https://appassets.androidplatform.net';
const BASE = ORIGIN + '/assets/www/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

const SHOTS = [
  // Wi-Fi
  { id: 'wifi', route: 'wifi', expect: ['Wi‑Fi', 'Home-5G', 'Connected', 'Networks nearby', 'Wi‑Fi controls', 'Scan again', 'WPA2, Good'] },
  { id: 'wifi-noperm', route: 'wifi?sim=noperm', expect: ["can't see network names yet", 'Allow Wi‑Fi access', 'Nearby devices and location'], present: ['[data-focus-id="wifi-allow"]'] },
  { id: 'wifi-off', route: 'wifi?sim=off', expect: ['Wi‑Fi is off', 'Turn it on in the Wi‑Fi controls panel', 'Wi‑Fi controls'], absent: ['[data-focus-id="wifi-scan"]'], forbid: ['Scan again'] },
  { id: 'wifi-scanning', route: 'wifi?sim=scanning', expect: ['Looking for networks...', 'Home-2.4G'], present: ['[data-focus-id^="wifi-net-"]'] },
  { id: 'wifi-empty', route: 'wifi?sim=empty', expect: ['No networks found. Move closer to the router'], absent: ['[data-focus-id^="wifi-net-"]'] },
  { id: 'wifi-error', route: 'wifi?sim=error', expect: ["Couldn't refresh networks."], present: ['[data-focus-id="wifi-net-0"]'] },
  { id: 'wifi-disconnected', route: 'wifi?sim=disconnected', expect: ['Not connected', 'Networks nearby', 'WPA2, Good'], present: ['[data-focus-id="wifi-net-0"]'] },
  { id: 'wifi-throttled', route: 'wifi?sim=throttled', expect: ['Networks refresh every couple of minutes.'], present: ['[data-focus-id="wifi-net-0"]'] },
  // Bluetooth
  { id: 'bluetooth', route: 'bluetooth', expect: ['Bluetooth', 'On', '2 devices paired', 'JBL Flip 6', 'Fire TV Remote', 'Find devices', 'Bluetooth settings', 'Turn off, unpair', 'Android only lets apps turn Bluetooth off or unpair'] },
  { id: 'bluetooth-scanning', route: 'bluetooth?sim=scanning', expect: ['Looking for devices...', 'Soundcore 3', 'Pixel 9', 'Xbox Wireless Controller', 'Speaker, nearby'], present: ['[data-focus-id="bt-dev-0"]', '[data-focus-id="bt-new-0"]'] },
  { id: 'bluetooth-pairing', route: 'bluetooth?sim=pairing', expect: ['Finish pairing in the Android dialog.', 'Pairing...'] },
  { id: 'bluetooth-off', route: 'bluetooth?sim=off', expect: ['Off', 'Turn on Bluetooth', 'Android asks to confirm', 'Bluetooth is off. Turn it on to see paired devices.'], present: ['[data-focus-id="bt-enable"]'] },
  { id: 'bluetooth-noperm', route: 'bluetooth?sim=noperm', expect: ['Permission needed', 'Allow Bluetooth access', 'Bluetooth access is off.'], present: ['[data-focus-id="bt-allow"]'] },
  { id: 'bluetooth-noscan', route: 'bluetooth?sim=noscan', expect: ['On', 'JBL Flip 6', 'Allow Bluetooth access'], absent: ['[data-focus-id="bt-scan"]'], forbid: ['Find devices'] },
  { id: 'bluetooth-empty', route: 'bluetooth?sim=empty', expect: ['No devices paired yet', 'Choose Find devices, then pick your speaker.'], absent: ['[data-focus-id^="bt-dev-"]'] },
  { id: 'bluetooth-unsupported', route: 'bluetooth?sim=unsupported', expect: ['Not available', "Bluetooth isn't available on this projector."], absent: ['[data-focus-id="bt-settings"]'] },
  // Sound
  { id: 'sound', route: 'sound', expect: ['Sound', 'Volume', '60%', 'Mute Off', 'Play a test tone', 'Checks where sound comes out', 'Bluetooth speakers', 'Outputs', 'Built-in speaker', 'In use', 'HDMI audio', '60%'] },
  { id: 'sound-muted', route: 'sound?sim=muted', expect: ['Mute On'], present: ['[data-focus-id="sound-mute"]'] },
  { id: 'sound-fixed', route: 'sound?sim=fixed', expect: ["This projector reports fixed volume. The remote's volume keys still work."] },
  { id: 'sound-hdmi', route: 'sound?sim=hdmi', expect: ['HDMI or ARC audio from the HDMI port.'], activeOutput: 'hdmi' },
  { id: 'sound-usb', route: 'sound?sim=usb', expect: ['USB audio'], activeOutput: 'usb' },
  { id: 'sound-nooutputs', route: 'sound?sim=nooutputs', expect: ["This projector doesn't report its outputs."] },
  { id: 'sound-unavailable', route: 'sound?sim=unavailable', expect: ["Sound details aren't available on this build.", 'Update HY300 OS to control volume and sound here. Remote volume keys still work.'], absent: ['[data-focus-id="sound-volume"]'] },
  // Storage
  { id: 'storage', route: 'storage', expect: ['Storage', '3.1 GB free', 'of 8 GB on this projector.', 'Used 4.9 GB', 'Open Files', 'Play videos and photos from a USB drive', 'All apps', 'Apps using space', 'YouTube', '412 MB', 'Netflix', '388 MB', 'USB drives', '18.2 GB free of 32 GB'] },
  { id: 'storage-low', route: 'storage?sim=low', expect: ['Used 7.4 GB', 'Almost full. Remove an app to free space.'], lowMeter: true },
  { id: 'storage-nousage', route: 'storage?sim=nousage', expect: ["App sizes aren't available yet. Run the HY300 installer to turn them on.", 'Storage details are limited on this build.'], absent: ['[data-focus-id^="storage-app-"]'], forbid: ['Apps using space'] },
  { id: 'storage-nousb', route: 'storage?sim=nousb', expect: ['Apps using space', 'YouTube'], forbid: ['USB drives'] },
  { id: 'storage-unavailable', route: 'storage?sim=unavailable', expect: ['Update HY300 OS to see storage details here.', "Storage details aren't available on this build."] },
  // Settings sections
  { id: 'settings-network', route: 'settings?section=network', expect: ['Network', 'Wi‑Fi networks', 'Home-5G', 'Bluetooth devices', 'On', 'Sound', 'Volume, test tone and audio output', 'Projector name'], noExternal: true },
  { id: 'settings-projector', route: 'settings?section=projector', expect: ['Projector', 'Calibrate picture', 'Sound', 'Volume, test tone and audio output', 'Files', 'Play videos and photos from a USB drive'], noExternal: true },
  { id: 'settings-display', route: 'settings?section=display', expect: ['Display', 'Brightness', '80%', 'Screen: 1280 × 720, 240 dpi, 60 Hz'], present: ['[data-focus-id="set-brightness"]', '[data-focus-id="set-overscan"]', '[data-focus-id="set-motion"]', '[data-focus-id="set-clock24"]'] },
  { id: 'settings-system', route: 'settings?section=system', expect: ["Your home screen, this projector's details and storage.", 'Model', 'Magcubic HY300 Pro', 'Hardware', 'sun50iw15p1', 'Android', '14', 'HY300 OS', '0.6.1', 'Screen', '1280 × 720', 'Build', 'PREVIEW', 'Uptime', '2 h 14 min', 'Storage', '3.1 GB free', 'All details', 'Software update', 'Installed apps', 'Advanced'], absent: ['[data-focus-id="set-sys-android"]', '[data-focus-id="set-sys-stock"]', '[aria-label="Opens Android"]'] },
  { id: 'settings-system-advanced', route: 'settings?section=system&advanced=1', expect: ['Advanced', 'Troubleshooting only. These leave HY300 OS.', 'Open the original launcher', 'Android settings', 'Android home settings', 'Android app list'], dialog: 'Advanced' },
  { id: 'settings-system-details', route: 'settings?section=system&details=1', expect: ['About this projector', 'Fingerprint', 'magcubic/hy300pro', 'Kernel', '5.15.0-preview', 'Bridge version', 'Security patch'], dialog: 'About this projector' },
  // Existing surfaces
  { id: 'home', route: 'home', expect: ['ScreenCast', 'Wi-Fi', 'Bluetooth', 'Friend'] },
  { id: 'quick-settings', route: 'home', keys: ['q'], expect: ['Quick settings', 'Wi‑Fi', 'Theme', 'All settings'], dialog: 'Quick settings' },
  { id: 'mirror', route: 'mirror', expect: ['Wi‑Fi connection', 'Open ScreenCast', 'Help for each device', 'Home-5G'], forbid: ['Cast settings'] },
  { id: 'mirror-missing', route: 'mirror?sim=missing', expect: ['Get AirScreen', 'Wi‑Fi connection'], forbid: ['Cast settings'] },
  { id: 'mirror-offline', route: 'mirror?sim=offline', expect: ['Open Wi‑Fi', 'Not on Wi‑Fi'], forbid: ['Open Wi‑Fi settings'] },
  { id: 'search-wifi', route: 'search?q=wifi', expect: ['Wi‑Fi', 'Networks'], focusPrefix: 'search-' },
  { id: 'search-android', route: 'search?q=android', expect: [], absent: ['[data-focus-id="search-feature-settings"]', '[data-focus-id="search-feature-stock-launcher"]'], forbid: ['Android settings'] },
  { id: 'apps', route: 'apps', expect: ['Apps', 'YouTube', 'Netflix'], absent: ['[data-focus-id*="com.android.tv.settings"]', '[data-focus-id="apps-get-android-settings"]'], forbid: [] },
];

function norm(t) {
  return t
    .replace(/\u2011/g, '-')
    .replace(/\u2019/g, "'")
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const selected = SHOTS.filter((s) => !only || s.id.includes(String(only)) || s.route.includes(String(only)));
if (!selected.length) {
  console.error('No shots match --only ' + only);
  process.exit(2);
}

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
let passed = 0;
let failed = 0;
const failures = [];

async function assertShot(shot, size, page, errors, blocked) {
  const fail = (msg) => {
    failed++;
    failures.push(`[${shot.id} ${size.tag}] ${msg}`);
  };
  const ok = () => passed++;

  if (errors.length) fail('page errors: ' + errors.join(' | '));
  else ok();
  if (blocked.length) fail('external requests blocked: ' + [...new Set(blocked)].join(', '));
  else ok();

  const info = await page.evaluate(() => {
    const normEl = (el) => (el ? el.innerText || el.textContent || '' : '');
    const text = (document.body.innerText || '').replace(/\u2011/g, '-').replace(/\u2019/g, "'").replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    const domCount = document.querySelectorAll('*').length;
    const canvases = document.querySelectorAll('canvas').length;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusedId = active ? active.getAttribute('data-focus-id') : null;
    const focusedInScope = !!(active && active.closest('[data-focus-scope]'));
    const dialog = document.querySelector('[role="dialog"]');
    const dialogLabel = dialog ? dialog.getAttribute('aria-label') : null;
    const output = {};
    document.querySelectorAll('[data-output-type]').forEach((el) => {
      output[el.getAttribute('data-output-type')] = { active: el.getAttribute('data-active'), text: (el.innerText || '').replace(/\s+/g, ' ').trim() };
    });
    const low = document.querySelector('[data-low="true"]') !== null;
    const ext = document.querySelectorAll('[aria-label="Opens Android"]').length;
    // Clipped text: hidden-overflow boxes whose content is wider than the box (ellipsis is intentional).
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
    return { text, domCount, canvases, focusedId, focusedInScope, dialogLabel, output, low, ext, clipped, stageText: normEl(stage) };
  });

  // DOM / canvas checks
  if (info.domCount <= 1500) ok();
  else fail(`DOM node count ${info.domCount} > 1500`);
  if (info.canvases === 0) ok();
  else fail(`canvas present (${info.canvases})`);
  if (!info.clipped.length) ok();
  else fail('clipped text: ' + info.clipped.join(' | '));

  const body = norm(info.text);
  for (const want of shot.expect || []) {
    if (body.includes(norm(want))) ok();
    else fail(`missing copy: ${JSON.stringify(want)}`);
  }
  for (const no of shot.forbid || []) {
    if (!body.includes(norm(no))) ok();
    else fail(`forbidden copy present: ${JSON.stringify(no)}`);
  }
  for (const sel of shot.present || []) {
    const n = await page.locator(sel).count();
    if (n > 0) ok();
    else fail(`missing selector ${sel}`);
  }
  for (const sel of shot.absent || []) {
    const n = await page.locator(sel).count();
    if (n === 0) ok();
    else fail(`unexpected selector ${sel} (${n})`);
  }
  if (shot.dialog) {
    if (norm(info.dialogLabel || '') === norm(shot.dialog) && info.focusedInScope) ok();
    else fail(`dialog ${JSON.stringify(shot.dialog)} not open/trapped (label=${JSON.stringify(info.dialogLabel)}, inScope=${info.focusedInScope})`);
  }
  if (shot.activeOutput) {
    const o = info.output[shot.activeOutput];
    const others = Object.entries(info.output).filter(([k]) => k !== shot.activeOutput);
    if (o && o.active === 'true' && o.text.includes('In use') && others.every(([, v]) => !v.text.includes('In use'))) ok();
    else fail(`output ${shot.activeOutput} not the only active one: ${JSON.stringify(info.output)}`);
  }
  if (shot.lowMeter) {
    if (info.low) ok();
    else fail('low meter flag not set');
  }
  if (shot.noExternal) {
    if (info.ext === 0) ok();
    else fail(`${info.ext} Opens Android markers remain`);
  }
  if (shot.focusPrefix) {
    if ((info.focusedId || '').startsWith(shot.focusPrefix)) ok();
    else fail(`focus ${info.focusedId} does not start with ${shot.focusPrefix}`);
  }
}

for (const size of sizes) {
  for (const shot of selected) {
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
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
    const persisted = { state: { profile: { onboarded: true }, settings: {} }, version: 1 };
    await page.addInitScript((p) => {
      localStorage.setItem('hy300-os:v1', JSON.stringify(p));
    }, persisted);
    await page.goto(BASE + 'index.html?perf=low#/' + shot.route, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    for (const k of shot.keys || []) {
      await page.keyboard.press(k);
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(wait);
    const file = path.join(out, `${shot.id}-${size.tag}.png`);
    await page.screenshot({ path: file });
    await assertShot(shot, size, page, errors, blocked);
    await ctx.close();
  }
}

await browser.close();
console.log(`wave5-shots: ${selected.length * sizes.length} screenshots, ${passed} assertions passed, ${failed} failed`);
if (failed) {
  console.error(failures.join('\n'));
  process.exit(1);
}
