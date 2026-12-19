#!/usr/bin/env node
/**
 * Wave 5 D-pad / behaviour harness (Playwright at 1280x720, offline mock build).
 * Covers every new route (wifi, bluetooth, sound, storage), the settings sections we changed,
 * Quick settings, Apps, Search, Mirror, sheets, focus restore, reduced motion and budgets.
 *
 *   node scripts/wave5-dpad.mjs --dist dist [--only wifi]
 */
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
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
const only = opt('only', null);
if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('No build at ' + dist + ' — build first.');
  process.exit(2);
}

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

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) passed++;
  else {
    failed++;
    failures.push(`✗ ${name}${detail !== '' ? ' — ' + detail : ''}`);
  }
}
function section(title) {
  if (process.env.VERBOSE) console.log('▸ ' + title);
}

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });

async function open(route, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, reducedMotion: opts.motion === 'reduced' ? 'reduce' : 'no-preference' });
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
  await page.addInitScript(
    (p) => {
      localStorage.setItem('hy300-os:v1', JSON.stringify(p));
      window.__mockActions = [];
      window.addEventListener('hy300:mock-action', (e) => {
        const detail = e && e.detail ? e.detail : {};
        window.__mockActions.push(detail.message || '');
      });
    },
    { state: { profile: { onboarded: true }, settings: {} }, version: 1 },
  );
  const q = 'perf=low' + (opts.motion === 'reduced' ? '&motion=reduced' : '');
  await page.goto(BASE + 'index.html?' + q + '#/' + route, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(opts.wait ?? 420);
  return { ctx, page, errors, blocked };
}

async function done(s, label) {
  check(`${label}: no page errors`, s.errors.length === 0, s.errors.join(' | '));
  check(`${label}: no external requests`, s.blocked.length === 0, [...new Set(s.blocked)].join(', '));
  const dom = await s.page.evaluate(() => document.querySelectorAll('*').length);
  check(`${label}: DOM nodes ${dom} <= 1500`, dom <= 1500, String(dom));
  await s.ctx.close();
}

const sleep = (page, ms) => page.waitForTimeout(ms);

async function focusedId(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    return a && a.hasAttribute && a.hasAttribute('data-focusable') ? a.getAttribute('data-focus-id') : null;
  });
}

async function waitFocus(page, id, timeout = 1800) {
  try {
    await page.waitForFunction(
      (want) => {
        const a = document.activeElement;
        return !!a && a.hasAttribute && a.hasAttribute('data-focusable') && a.getAttribute('data-focus-id') === want;
      },
      id,
      { timeout },
    );
  } catch (e) {
    const cur = await focusedId(page).catch(() => null);
    const h = await hash(page).catch(() => '');
    throw new Error(`waitFocus(${id}) timed out; focus=${cur}; hash=${h}`);
  }
}

async function press(page, key, after = 90) {
  await page.keyboard.press(key);
  await page.waitForTimeout(after);
}

async function moveTo(page, key, pred, max = 12) {
  for (let i = 0; i <= max; i++) {
    const id = await focusedId(page);
    if (pred(id)) return id;
    if (i === max) break;
    await press(page, key, 95);
  }
  return focusedId(page);
}

async function hash(page) {
  return page.evaluate(() => location.hash);
}

async function waitHash(page, re, timeout = 2000) {
  await page.waitForFunction(
    (src) => new RegExp(src).test(location.hash),
    re.source,
    { timeout },
  );
}

async function bodyText(page) {
  return norm(await page.evaluate(() => document.body.innerText || ''));
}

async function waitText(page, text, timeout = 2000) {
  await page.waitForFunction(
    (want) => {
      const t = (document.body.innerText || '').replace(/\u2011/g, '-').replace(/\u2019/g, "'").replace(/\s+/g, ' ').trim();
      return t.includes(want);
    },
    norm(text),
    { timeout },
  );
}

async function hasText(page, text) {
  return (await bodyText(page)).includes(norm(text));
}

async function mockActions(page) {
  return page.evaluate(() => (window.__mockActions || []).map((m) => String(m)));
}

async function mockStore(page, key) {
  const v = await page.evaluate((k) => localStorage.getItem('hy300-os:mock:' + k), key);
  if (v == null) return null;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}

async function plateOk(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return false;
    const cs = getComputedStyle(el);
    const bg = (cs.backgroundColor || '').match(/\d+/g);
    const fg = (cs.color || '').match(/\d+/g);
    if (!bg || !fg) return false;
    const [r, g, b] = bg.map(Number);
    return r > 200 && g > 195 && b > 180 && Number(fg[0]) < 90 && Number(fg[1]) < 90;
  });
}

async function dialogCount(page) {
  return page.locator('[role="dialog"]').count();
}

async function activeInsideScope(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    return !!(a && a.closest && a.closest('[data-focus-scope]'));
  });
}

/* ------------------------------------------------------------------ */
/* scenarios                                                           */
/* ------------------------------------------------------------------ */

const scenarios = [];
const scenario = (name, fn) => scenarios.push({ name, fn });

scenario('1 home -> wifi -> back', async () => {
  section('1 home -> wifi');
  const s = await open('home');
  const { page } = s;
  await press(page, 'ArrowLeft', 130);
  const first = await focusedId(page);
  check('home: ArrowLeft moves into the plane controls', !!first && first.startsWith('ctl-'), String(first));
  const wifiCtl = await moveTo(page, 'ArrowDown', (id) => id === 'ctl-wifi', 8);
  check('home: ctl-wifi reachable', wifiCtl === 'ctl-wifi', String(wifiCtl));
  await press(page, 'Enter', 220);
  await waitHash(page, /^#\/wifi/);
  await waitFocus(page, 'wifi-net-0');
  check('home -> wifi: lands on #/wifi', (await hash(page)).startsWith('#/wifi'));
  check('wifi: no dock on a full-stage route', (await page.locator('[data-focus-id="dock-home"]').count()) === 0);
  check('wifi: autoFocus wifi-net-0 uses the lamp plate', await plateOk(page));
  await press(page, 'Escape', 250);
  await waitHash(page, /^#\/home/);
  await waitFocus(page, 'ctl-wifi');
  check('wifi: Escape returns Home with focus on ctl-wifi', (await focusedId(page)) === 'ctl-wifi');
  await done(s, 'home/wifi');
});

scenario('2 wifi route interactions', async () => {
  section('2 wifi interactions');
  const s = await open('wifi');
  const { page } = s;
  await waitFocus(page, 'wifi-net-0');
  check('wifi: initial focus wifi-net-0', (await focusedId(page)) === 'wifi-net-0');
  await press(page, 'ArrowDown', 110);
  check('wifi: ArrowDown moves to next network', (await focusedId(page)) === 'wifi-net-1', String(await focusedId(page)));
  await press(page, 'ArrowDown', 110);
  check('wifi: second ArrowDown moves down the list', (await focusedId(page)) === 'wifi-net-2', String(await focusedId(page)));
  await press(page, 'ArrowLeft', 130);
  check('wifi: ArrowLeft from first row lands on wifi-panel', (await focusedId(page)) === 'wifi-panel', String(await focusedId(page)));
  await press(page, 'Enter', 130);
  let acts = await mockActions(page);
  check('wifi: wifi-panel opens the mock panel action', acts.some((a) => a.includes('Opening Wi') && a.includes('controls')), acts.join(' | '));
  await press(page, 'ArrowDown', 120);
  check('wifi: wifi-scan reachable', (await focusedId(page)) === 'wifi-scan', String(await focusedId(page)));
  await page.keyboard.press('Enter');
  let sawScanning = false;
  try {
    await page.waitForFunction(
      () => {
        const t = document.body.innerText || '';
        const row = document.querySelector('[data-focus-id="wifi-scan"]');
        return t.includes('Looking for networks...') || (row && row.getAttribute('aria-disabled') === 'true');
      },
      null,
      { timeout: 1000, polling: 'raf' },
    );
    sawScanning = true;
  } catch {
    sawScanning = false;
  }
  await sleep(page, 220);
  check('wifi: Scan again shows scanning status / disabled row', sawScanning);
  check('wifi: scan rows remain after completion', (await page.locator('[data-focus-id^="wifi-net-"]').count()) === 5);
  await press(page, 'Escape', 250);
  await waitHash(page, /^#\/home/);
  check('wifi: Escape leaves the route (direct open -> home)', (await hash(page)).startsWith('#/home'));
  await done(s, 'wifi-base');

  const s2 = await open('wifi?sim=noperm');
  await waitFocus(s2.page, 'wifi-allow');
  check('wifi noperm: autoFocus wifi-allow', (await focusedId(s2.page)) === 'wifi-allow');
  await press(s2.page, 'Enter', 200);
  let acts2 = await mockActions(s2.page);
  check('wifi noperm: Allow calls permissions.request(wifi)', acts2.some((a) => a.includes('Allow nearby devices (preview)')), acts2.join(' | '));
  await waitText(s2.page, 'Home-5G', 2500);
  check('wifi noperm: state refreshes after permission grant', await hasText(s2.page, 'Home-5G'));
  await done(s2, 'wifi-noperm');

  const s3 = await open('wifi?sim=off');
  await waitFocus(s3.page, 'wifi-panel');
  check('wifi off: hides the scan row', (await s3.page.locator('[data-focus-id="wifi-scan"]').count()) === 0);
  check('wifi off: shows Wi-Fi is off copy', await hasText(s3.page, 'Wi‑Fi is off'));
  await press(s3.page, 'Enter', 130);
  const acts3 = await mockActions(s3.page);
  check('wifi off: controls row still opens the panel', acts3.some((a) => a.includes('Opening Wi')), acts3.join(' | '));
  await done(s3, 'wifi-off');

  const s4 = await open('wifi?sim=scanning');
  await waitFocus(s4.page, 'wifi-net-0');
  check('wifi scanning sim: status line + cached rows', (await hasText(s4.page, 'Looking for networks...')) && (await s4.page.locator('[data-focus-id^="wifi-net-"]').count()) > 0);
  check('wifi scanning sim: scan row disabled', (await s4.page.locator('[data-focus-id="wifi-scan"]').getAttribute('aria-disabled')) === 'true');
  await done(s4, 'wifi-scanning');
});

scenario('3 home -> bluetooth -> pair -> back', async () => {
  section('3 bluetooth');
  const s = await open('home');
  const { page } = s;
  await press(page, 'ArrowLeft', 130);
  const btCtl = await moveTo(page, 'ArrowDown', (id) => id === 'ctl-bt', 9);
  check('home: ctl-bt reachable', btCtl === 'ctl-bt', String(btCtl));
  await press(page, 'Enter', 220);
  await waitHash(page, /^#\/bluetooth/);
  await waitFocus(page, 'bt-dev-0');
  check('home -> bluetooth: lands on #/bluetooth', (await hash(page)).startsWith('#/bluetooth'));
  check('bluetooth: no dock', (await page.locator('[data-focus-id="dock-home"]').count()) === 0);
  check('bluetooth: autoFocus bt-dev-0 lamp plate', await plateOk(page));

  // device sheet
  await press(page, 'Enter', 180);
  await waitFocus(page, 'bt-sheet-done');
  check('bluetooth: OK on a paired row opens the device sheet', (await page.locator('[role="dialog"]').getAttribute('aria-label')) === 'JBL Flip 6');
  const sheetText = await bodyText(page);
  check('bluetooth sheet: facts present', ['Kind', 'Speaker', 'Type', 'Classic', 'State', 'Paired', 'A4:5E:60:12:34:56'].every((x) => sheetText.includes(norm(x))));
  await press(page, 'ArrowUp', 130);
  check('bluetooth sheet: UP reaches bt-sheet-settings', (await focusedId(page)) === 'bt-sheet-settings', String(await focusedId(page)));
  await press(page, 'Escape', 220);
  check('bluetooth sheet: Escape closes the sheet', (await dialogCount(page)) === 0);
  await waitFocus(page, 'bt-dev-0');
  check('bluetooth sheet: Escape restores focus to the row', (await focusedId(page)) === 'bt-dev-0');
  await press(page, 'Enter', 180);
  await waitFocus(page, 'bt-sheet-done');
  await press(page, 'ArrowUp', 130);
  await press(page, 'Enter', 180);
  let acts = await mockActions(page);
  check('bluetooth sheet: settings row calls openBluetoothSettings', (await dialogCount(page)) === 0 && acts.some((a) => a.includes('Android Bluetooth settings')), acts.join(' | '));
  await waitFocus(page, 'bt-dev-0');

  // scan + pair
  await press(page, 'ArrowLeft', 140);
  check('bluetooth: ArrowLeft from first row lands on bt-scan', (await focusedId(page)) === 'bt-scan', String(await focusedId(page)));
  await press(page, 'Enter', 150);
  await waitText(page, 'Soundcore 3', 1800);
  check('bluetooth: Find devices populates discovered rows', (await page.locator('[data-focus-id^="bt-new-"]').count()) === 3);
  await press(page, 'ArrowRight', 140);
  check('bluetooth: plane primary RIGHT returns to first device row', (await focusedId(page)) === 'bt-dev-0', String(await focusedId(page)));
  const newRow = await moveTo(page, 'ArrowDown', (id) => id === 'bt-new-0', 6);
  check('bluetooth: discovered row bt-new-0 reachable', newRow === 'bt-new-0', String(newRow));
  await press(page, 'Enter', 300);
  await page.waitForFunction(() => document.querySelectorAll('[data-focus-id^="bt-dev-"]').length === 3, null, { timeout: 2500 });
  await sleep(page, 250);
  const bonded3 = await page.locator('[data-focus-id="bt-dev-2"]').innerText().catch(() => '');
  check('bluetooth: pairing moves the device into the paired list', norm(bonded3).includes('Soundcore 3'), bonded3);
  check('bluetooth: focus follows the newly paired device', (await focusedId(page)) === 'bt-dev-2', String(await focusedId(page)));
  await press(page, 'Escape', 260);
  await waitHash(page, /^#\/home/);
  await waitFocus(page, 'ctl-bt');
  check('bluetooth: Escape returns Home with focus on ctl-bt', (await focusedId(page)) === 'ctl-bt');
  await done(s, 'bluetooth');

  // off -> enable -> settings
  const s2 = await open('bluetooth?sim=off');
  await waitFocus(s2.page, 'bt-enable');
  check('bluetooth off: autoFocus bt-enable', (await focusedId(s2.page)) === 'bt-enable');
  await press(s2.page, 'Enter', 150);
  await s2.page.waitForFunction(() => !!document.querySelector('[data-focus-id="bt-scan"]') && !!document.querySelector('[data-focus-id="bt-settings"]'), null, { timeout: 2000 });
  await waitFocus(s2.page, 'bt-scan');
  check('bluetooth off: Turn on enables and shows bt-scan + bt-settings', (await focusedId(s2.page)) === 'bt-scan');
  const settingsRow = await moveTo(s2.page, 'ArrowDown', (id) => id === 'bt-settings', 4);
  check('bluetooth: BT settings row reachable', settingsRow === 'bt-settings', String(settingsRow));
  await press(s2.page, 'Enter', 160);
  const acts2 = await mockActions(s2.page);
  check('bluetooth: Bluetooth settings row calls openBluetoothSettings', acts2.some((a) => a.includes('Android Bluetooth settings')), acts2.join(' | '));
  await done(s2, 'bluetooth-off');
});

scenario('4 bluetooth sim states', async () => {
  section('4 bluetooth sims');
  const s1 = await open('bluetooth?sim=scanning');
  await waitFocus(s1.page, 'bt-dev-0');
  check('bluetooth scanning sim: status + discovered rows', (await hasText(s1.page, 'Looking for devices...')) && (await s1.page.locator('[data-focus-id^="bt-new-"]').count()) === 3);
  check('bluetooth scanning sim: scan row reads Scanning...', await hasText(s1.page, 'Scanning...'));
  await done(s1, 'bt-scanning');

  const s2 = await open('bluetooth?sim=pairing');
  await waitFocus(s2.page, 'bt-dev-0');
  check('bluetooth pairing sim: pairing copy', (await hasText(s2.page, 'Finish pairing in the Android dialog.')) && (await hasText(s2.page, 'Pairing...')));
  await done(s2, 'bt-pairing');

  const s3 = await open('bluetooth?sim=noperm');
  await waitFocus(s3.page, 'bt-allow');
  check('bluetooth noperm sim: autoFocus bt-allow', (await focusedId(s3.page)) === 'bt-allow');
  check('bluetooth noperm sim: copy + allow row', (await hasText(s3.page, 'Permission needed')) && (await hasText(s3.page, 'Allow Bluetooth access')));
  await press(s3.page, 'Enter', 180);
  const acts3 = await mockActions(s3.page);
  check('bluetooth noperm sim: Enter requests bluetooth permission', acts3.some((a) => a.includes('Allow Bluetooth devices (preview)')), acts3.join(' | '));
  await waitText(s3.page, 'JBL Flip 6', 2500);
  check('bluetooth noperm sim: refreshes to paired devices after grant', await hasText(s3.page, 'JBL Flip 6'));
  await done(s3, 'bt-noperm');

  const s4 = await open('bluetooth?sim=noscan');
  await waitFocus(s4.page, 'bt-dev-0');
  check('bluetooth noscan sim: no scan row, allow row present', (await s4.page.locator('[data-focus-id="bt-scan"]').count()) === 0 && (await s4.page.locator('[data-focus-id="bt-allow"]').count()) === 1);
  await done(s4, 'bt-noscan');
});

scenario('5 settings -> network -> routes', async () => {
  section('5 settings network');
  const s = await open('settings?section=network');
  const { page } = s;
  await waitFocus(page, 'settings-nav-network');
  await press(page, 'ArrowRight', 160);
  await waitFocus(page, 'set-net-wifi');
  check('settings network: RIGHT enters pane on set-net-wifi', (await focusedId(page)) === 'set-net-wifi');
  check('settings network: row uses lamp plate (in-OS chevron)', await plateOk(page));
  await press(page, 'Enter', 220);
  await waitHash(page, /^#\/wifi/);
  await waitFocus(page, 'wifi-net-0');
  check('settings network: Wi-Fi row opens #/wifi', (await hash(page)).startsWith('#/wifi'));
  await press(page, 'Escape', 300);
  await waitHash(page, /^#\/settings/);
  await waitFocus(page, 'set-net-wifi', 2500);
  check('settings network: BACK restores focus to set-net-wifi', (await focusedId(page)) === 'set-net-wifi', String(await focusedId(page)));
  await press(page, 'ArrowDown', 120);
  check('settings network: set-net-bt reachable', (await focusedId(page)) === 'set-net-bt', String(await focusedId(page)));
  await press(page, 'Enter', 220);
  await waitHash(page, /^#\/bluetooth/);
  await waitFocus(page, 'bt-dev-0');
  await press(page, 'Escape', 300);
  await waitHash(page, /^#\/settings/);
  await waitFocus(page, 'set-net-bt', 2500);
  check('settings network: BACK restores focus to set-net-bt', (await focusedId(page)) === 'set-net-bt', String(await focusedId(page)));
  await press(page, 'ArrowDown', 120);
  check('settings network: set-net-sound reachable', (await focusedId(page)) === 'set-net-sound', String(await focusedId(page)));
  await press(page, 'Enter', 220);
  await waitHash(page, /^#\/sound/);
  await waitFocus(page, 'sound-volume');
  await press(page, 'Escape', 300);
  await waitHash(page, /^#\/settings/);
  await waitFocus(page, 'set-net-sound', 2500);
  check('settings network: BACK restores focus to set-net-sound', (await focusedId(page)) === 'set-net-sound', String(await focusedId(page)));
  await done(s, 'settings-network');
});

scenario('6 quick settings -> wifi', async () => {
  section('6 quick settings');
  const s = await open('home');
  const { page } = s;
  await press(page, 'q', 240);
  check('quick settings: q opens the sheet', (await page.locator('[role="dialog"][aria-label="Quick settings"]').count()) === 1);
  check('quick settings: focus starts inside the sheet', await activeInsideScope(page));
  const wifiRow = await moveTo(page, 'ArrowDown', (id) => id === 'qs-wifi', 8);
  check('quick settings: qs-wifi reachable', wifiRow === 'qs-wifi', String(wifiRow));
  await press(page, 'Enter', 280);
  await waitHash(page, /^#\/wifi/);
  await waitFocus(page, 'wifi-net-0');
  check('quick settings: Enter on qs-wifi closes sheet and opens #/wifi', (await dialogCount(page)) === 0 && (await hash(page)).startsWith('#/wifi'));
  await press(page, 'Escape', 260);
  await waitHash(page, /^#\/home/);
  check('quick settings: BACK returns to the previous route', (await hash(page)).startsWith('#/home'));
  await done(s, 'quick-settings');
});

scenario('7 sound', async () => {
  section('7 sound');
  const s = await open('sound');
  const { page } = s;
  await waitFocus(page, 'sound-volume');
  check('sound: autoFocus sound-volume', (await focusedId(page)) === 'sound-volume');
  check('sound: volume slider uses the lamp plate', await plateOk(page));
  await press(page, 'ArrowRight', 150);
  const vol = await mockStore(page, 'volume');
  check('sound: ArrowRight changes mock volume', typeof vol === 'number' && vol > 0.6, String(vol));
  check('sound: percentage updates to 67%', await hasText(page, '67%'));
  await press(page, 'ArrowDown', 130);
  check('sound: DOWN moves to sound-mute', (await focusedId(page)) === 'sound-mute', String(await focusedId(page)));
  await press(page, 'Enter', 150);
  check('sound: Enter on Mute toggles mock muted', (await mockStore(page, 'muted')) === true);
  check('sound: Toggle reads Mute On', await hasText(page, 'Mute On'));
  await press(page, 'ArrowDown', 130);
  check('sound: DOWN moves to sound-test', (await focusedId(page)) === 'sound-test', String(await focusedId(page)));
  await press(page, 'Enter', 140);
  const acts = await mockActions(page);
  check('sound: test tone calls mock action', acts.some((a) => a.includes('Playing a test tone')), acts.join(' | '));
  await press(page, 'ArrowDown', 130);
  check('sound: DOWN moves to sound-bt', (await focusedId(page)) === 'sound-bt', String(await focusedId(page)));
  await press(page, 'Enter', 240);
  await waitHash(page, /^#\/bluetooth/);
  await waitFocus(page, 'bt-dev-0');
  await press(page, 'Escape', 300);
  await waitHash(page, /^#\/sound/);
  await waitFocus(page, 'sound-bt', 2500);
  check('sound: BACK from Bluetooth restores focus to sound-bt', (await focusedId(page)) === 'sound-bt', String(await focusedId(page)));
  await done(s, 'sound');

  const s2 = await open('sound?sim=fixed');
  await waitFocus(s2.page, 'sound-volume');
  check('sound fixed sim: fixed-volume note shown', await hasText(s2.page, "This projector reports fixed volume. The remote's volume keys still work."));
  await done(s2, 'sound-fixed');

  const s3 = await open('sound?sim=unavailable');
  await waitFocus(s3.page, 'sound-bt');
  check('sound unavailable sim: autoFocus sound-bt', (await focusedId(s3.page)) === 'sound-bt');
  check('sound unavailable sim: volume/mute hidden', (await s3.page.locator('[data-focus-id="sound-volume"]').count()) === 0);
  await done(s3, 'sound-unavailable');
});

scenario('8 storage', async () => {
  section('8 storage');
  const s = await open('storage');
  const { page } = s;
  const firstApp = 'storage-app-com.google.android.youtube.tv';
  await waitFocus(page, firstApp);
  check('storage: autoFocus first app row', (await focusedId(page)) === firstApp);
  check('storage: app row uses the lamp plate', await plateOk(page));
  await press(page, 'Enter', 200);
  await waitFocus(page, 'appdetails-done');
  check('storage: Enter opens AppDetailsSheet', (await page.locator('[role="dialog"][aria-label="YouTube"]').count()) === 1);
  const detailsText = await bodyText(page);
  check('app details: facts present', ['Package', 'com.google.android.youtube.tv', 'Version', 'Installed', 'Size', '412 MB', 'System app', 'No', 'Uninstall', 'Android confirms first'].every((x) => detailsText.includes(norm(x))));
  check('app details: Done autoFocus inside scope', (await focusedId(page)) === 'appdetails-done' && (await activeInsideScope(page)));
  await press(page, 'ArrowUp', 140);
  check('app details: UP reaches Uninstall', (await focusedId(page)) === 'appdetails-uninstall', String(await focusedId(page)));
  await press(page, 'ArrowDown', 140);
  check('app details: DOWN returns to Done', (await focusedId(page)) === 'appdetails-done', String(await focusedId(page)));
  await press(page, 'Escape', 230);
  check('app details: Escape closes the sheet', (await dialogCount(page)) === 0);
  await waitFocus(page, firstApp, 2200);
  check('app details: Escape restores focus to the app row', (await focusedId(page)) === firstApp, String(await focusedId(page)));

  await press(page, 'Enter', 200);
  await waitFocus(page, 'appdetails-done');
  await press(page, 'ArrowUp', 140);
  await press(page, 'Enter', 220);
  const acts = await mockActions(page);
  check('app details: Uninstall calls ACTION_DELETE mock', acts.some((a) => /delete|uninstall/i.test(a)), acts.join(' | '));
  check('app details: Uninstall closes the sheet', (await dialogCount(page)) === 0);
  await waitFocus(page, firstApp, 2200);

  const usbRow = await moveTo(page, 'ArrowDown', (id) => !!id && id.startsWith('storage-usb-'), 8);
  check('storage: USB row reachable', usbRow === 'storage-usb-usb-1', String(usbRow));
  await press(page, 'Enter', 200);
  const acts2 = await mockActions(page);
  check('storage: USB row opens vendor Files (mock launch)', acts2.some((a) => a.includes('Launching File Manager')), acts2.join(' | '));
  await done(s, 'storage-base');

  const s2 = await open('storage?sim=nousage');
  await waitFocus(s2.page, 'storage-files');
  check('storage nousage: autoFocus storage-files', (await focusedId(s2.page)) === 'storage-files');
  check('storage nousage: no app rows + limited copy', (await s2.page.locator('[data-focus-id^="storage-app-"]').count()) === 0 && (await hasText(s2.page, "App sizes aren't available yet. Run the HY300 installer to turn them on.")) && (await hasText(s2.page, 'Storage details are limited on this build.')));
  await press(s2.page, 'Enter', 160);
  const acts3 = await mockActions(s2.page);
  check('storage nousage: Open Files launches vendor Files', acts3.some((a) => a.includes('Launching File Manager')), acts3.join(' | '));
  await done(s2, 'storage-nousage');

  const s3 = await open('storage?sim=low');
  await waitFocus(s3.page, 'storage-app-com.google.android.youtube.tv');
  check('storage low: warn meter flagged', (await s3.page.locator('[data-low="true"]').count()) === 1);
  check('storage low: almost full copy', await hasText(s3.page, 'Almost full. Remove an app to free space.'));
  await done(s3, 'storage-low');

  const s4 = await open('storage?sim=unavailable');
  check('storage unavailable: copy shown, no actions', (await hasText(s4.page, 'Update HY300 OS to see storage details here.')) && (await s4.page.locator('[data-focus-id="storage-files"]').count()) === 0);
  await done(s4, 'storage-unavailable');
});

scenario('9 settings -> display', async () => {
  section('9 settings display');
  const s = await open('settings?section=display');
  const { page } = s;
  await waitFocus(page, 'settings-nav-display');
  await press(page, 'ArrowRight', 160);
  await waitFocus(page, 'set-brightness');
  check('settings display: RIGHT lands on set-brightness', (await focusedId(page)) === 'set-brightness');
  check('settings display: brightness slider uses lamp plate', await plateOk(page));
  await press(page, 'ArrowRight', 150);
  const b = await mockStore(page, 'brightness');
  check('settings display: ArrowRight calls setBrightness(mock)', typeof b === 'number' && b > 0.8, String(b));
  check('settings display: brightness reads 85%', await hasText(page, '85%'));
  const ids = ['set-overscan', 'set-motion', 'set-perf', 'set-clock24', 'set-temp'];
  for (const id of ids) check(`settings display: ${id} still present`, (await page.locator(`[data-focus-id="${id}"]`).count()) === 1);
  check('settings display: picture facts line', await hasText(page, 'Screen: 1280 × 720, 240 dpi, 60 Hz'));
  await done(s, 'settings-display');
});

scenario('10 settings -> system / advanced / details', async () => {
  section('10 settings system');
  const s = await open('settings?section=system');
  const { page } = s;
  await waitFocus(page, 'settings-nav-system');
  check('settings system: no stock Android rows in main pane', (await page.locator('[data-focus-id="set-sys-android"]').count()) === 0 && (await page.locator('[data-focus-id="set-sys-stock"]').count()) === 0 && (await page.locator('[aria-label="Opens Android"]').count()) === 0);
  check('settings system: Software update group still renders', await hasText(page, 'Software update'));
  const sysText = await bodyText(page);
  check('settings system: About facts present', ['Model', 'Magcubic HY300 Pro', 'Hardware', 'sun50iw15p1', 'Android', '14', 'HY300 OS', '0.6.1', 'Screen', '1280 × 720', 'Build', 'PREVIEW', 'Uptime', '2 h 14 min', 'Storage', '3.1 GB free'].every((x) => sysText.includes(norm(x))));
  await press(page, 'ArrowRight', 160);
  await waitFocus(page, 'set-sys-home');
  const storageRow = await moveTo(page, 'ArrowDown', (id) => id === 'set-sys-storage', 8);
  check('settings system: set-sys-storage reachable', storageRow === 'set-sys-storage', String(storageRow));
  await press(page, 'Enter', 250);
  await waitHash(page, /^#\/storage/);
  await waitFocus(page, 'storage-app-com.google.android.youtube.tv');
  check('settings system: Storage row opens #/storage', (await hash(page)).startsWith('#/storage'));
  await press(page, 'Escape', 320);
  await waitHash(page, /^#\/settings/);
  await waitFocus(page, 'set-sys-storage', 2500);
  check('settings system: BACK restores focus to set-sys-storage', (await focusedId(page)) === 'set-sys-storage', String(await focusedId(page)));
  const advRow = await moveTo(page, 'ArrowDown', (id) => id === 'set-sys-advanced', 10);
  check('settings system: set-sys-advanced reachable', advRow === 'set-sys-advanced', String(advRow));
  await press(page, 'Enter', 200);
  await waitFocus(page, 'adv-stock');
  check('advanced sheet: opens with 4 rows', (await page.locator('[role="dialog"][aria-label="Advanced"] [data-focus-id^="adv-"]').count()) === 4);
  check('advanced sheet: focus trapped inside scope', await activeInsideScope(page));
  for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
    await press(page, k, 80);
    check(`advanced sheet: ${k} keeps focus inside`, await activeInsideScope(page));
  }
  await press(page, 'Escape', 220);
  check('advanced sheet: Escape closes', (await dialogCount(page)) === 0);
  await waitFocus(page, 'set-sys-advanced', 2200);
  check('advanced sheet: Escape restores focus to set-sys-advanced', (await focusedId(page)) === 'set-sys-advanced', String(await focusedId(page)));
  await press(page, 'Enter', 200);
  await waitFocus(page, 'adv-stock');
  await press(page, 'ArrowDown', 130);
  check('advanced sheet: DOWN moves to adv-android', (await focusedId(page)) === 'adv-android', String(await focusedId(page)));
  await press(page, 'Enter', 200);
  const acts = await mockActions(page);
  check('advanced sheet: adv-android opens Android settings main', acts.some((a) => a === 'Android settings: main'), acts.join(' | '));
  check('advanced sheet: row closes the sheet', (await dialogCount(page)) === 0);
  await done(s, 'settings-system');

  const s2 = await open('settings?section=system&advanced=1');
  await s2.page.waitForSelector('[role="dialog"][aria-label="Advanced"]', { timeout: 2000 });
  await waitFocus(s2.page, 'adv-stock');
  check('advanced deep link: opens sheet with focus on adv-stock', (await focusedId(s2.page)) === 'adv-stock' && (await activeInsideScope(s2.page)));
  await press(s2.page, 'Escape', 220);
  check('advanced deep link: Escape closes sheet', (await dialogCount(s2.page)) === 0);
  await done(s2, 'settings-advanced-link');

  const s3 = await open('settings?section=system&details=1');
  await s3.page.waitForSelector('[role="dialog"][aria-label="About this projector"]', { timeout: 2000 });
  await waitFocus(s3.page, 'about-details-done');
  check('details deep link: opens sheet, Done focused in scope', (await focusedId(s3.page)) === 'about-details-done' && (await activeInsideScope(s3.page)));
  const det = await bodyText(s3.page);
  check('details deep link: full facts present', ['Fingerprint', 'magcubic/hy300pro', 'Kernel', '5.15.0-preview', 'ABI', 'armeabi-v7a', 'Bridge version', 'Fingerprint'].every((x) => det.includes(norm(x))));
  await press(s3.page, 'Escape', 220);
  check('details deep link: Escape closes sheet', (await dialogCount(s3.page)) === 0);
  await done(s3, 'settings-details-link');

  // Already home: no Change button, no Set as home button.
  const s5 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p5 = await s5.newPage();
  await s5.route('**/*', async (r) => {
    const url = new URL(r.request().url());
    if (url.origin === ORIGIN && url.pathname.startsWith('/assets/www/')) {
      const rel = decodeURIComponent(url.pathname.slice('/assets/www/'.length)) || 'index.html';
      const file = path.join(dist, rel);
      return r.fulfill({ status: 200, body: await readFile(file), contentType: MIME[path.extname(file)] ?? 'application/octet-stream' });
    }
    if (url.protocol === 'data:' || url.protocol === 'blob:') return r.continue();
    return r.abort('blockedbyclient');
  });
  await p5.addInitScript((p) => {
    localStorage.setItem('hy300-os:v1', JSON.stringify(p));
    localStorage.setItem('hy300-os:mock:isHome', 'true');
  }, { state: { profile: { onboarded: true }, settings: {} }, version: 1 });
  await p5.goto(BASE + 'index.html?perf=low#/settings?section=system', { waitUntil: 'load' });
  await p5.waitForTimeout(450);
  const homeText = await bodyText(p5);
  check('settings system: when already home, no Change/Set as home buttons', homeText.includes('HY300 OS is your home screen') && (await p5.locator('[data-focus-id="set-sys-home-change"]').count()) === 0 && (await p5.locator('[data-focus-id="set-sys-home"]').count()) === 0);
  await s5.close();
});

scenario('11 apps + app details', async () => {
  section('11 apps');
  const s = await open('apps', { wait: 700 });
  const { page } = s;
  const content = norm(await page.locator('[data-focus-zone="apps-content"]').innerText().catch(() => ''));
  check('apps: stock Settings package is filtered out', (await page.locator('[data-focus-id*="com.android.tv.settings"]').count()) === 0);
  check('apps: Android settings is not listed', !content.includes('Android settings') && !content.includes('Settings'), content.slice(0, 120));
  check('apps: YouTube and Netflix present', content.includes('YouTube') && content.includes('Netflix'));
  const initial = await focusedId(page);
  check('apps: initial focus is an app row', !!initial && initial.startsWith('apps-'), String(initial));
  await press(page, 'm', 220);
  check('apps: Menu opens the app menu', (await dialogCount(page)) === 1);
  const menuText = await bodyText(page);
  check('apps: menu has App details, not App info/Android settings', menuText.includes('App details') && !menuText.includes('App info') && !menuText.includes('Android settings'));
  check('apps: appmenu-info is gone', (await page.locator('[data-focus-id="appmenu-info"]').count()) === 0);
  const detailsRow = await moveTo(page, 'ArrowDown', (id) => id === 'appmenu-details', 5);
  check('apps: appmenu-details reachable', detailsRow === 'appmenu-details', String(detailsRow));
  await press(page, 'Enter', 260);
  await waitFocus(page, 'appdetails-done');
  check('apps: App details opens AppDetailsSheet', (await dialogCount(page)) === 1);
  check('apps: app details has Uninstall for a non-system app', (await page.locator('[data-focus-id="appdetails-uninstall"]').count()) === 1);
  await press(page, 'ArrowUp', 140);
  check('apps: UP reaches Uninstall', (await focusedId(page)) === 'appdetails-uninstall', String(await focusedId(page)));
  await press(page, 'Enter', 240);
  const acts = await mockActions(page);
  check('apps: Uninstall triggers ACTION_DELETE mock', acts.some((a) => /delete|uninstall/i.test(a)), acts.join(' | '));
  await sleep(page, 200);
  await waitFocus(page, initial, 2200);
  check('apps: focus returns to the app row after details close', (await focusedId(page)) === initial, String(await focusedId(page)));

  // Escape path restores focus.
  await press(page, 'm', 220);
  const detailsRow2 = await moveTo(page, 'ArrowDown', (id) => id === 'appmenu-details', 5);
  check('apps: appmenu-details reachable second time', detailsRow2 === 'appmenu-details', String(detailsRow2));
  await press(page, 'Enter', 260);
  await waitFocus(page, 'appdetails-done');
  await press(page, 'Escape', 240);
  check('apps: Escape closes AppDetailsSheet', (await dialogCount(page)) === 0);
  await waitFocus(page, initial, 2200);
  check('apps: Escape restores focus to the app row', (await focusedId(page)) === initial, String(await focusedId(page)));
  await done(s, 'apps');
});

scenario('12 search -> in-OS routes', async () => {
  section('12 search');
  const cases = [
    ['wifi', /^#\/wifi/, 'wifi-net-0'],
    ['bluetooth', /^#\/bluetooth/, 'bt-dev-0'],
    ['storage', /^#\/storage/, 'storage-app-com.google.android.youtube.tv'],
    ['sound', /^#\/sound/, 'sound-volume'],
  ];
  for (const [q, re, focus] of cases) {
    const s = await open('search?q=' + q, { wait: 600 });
    const first = await focusedId(s.page);
    check(`search ${q}: first result focused`, !!first && first.startsWith('search-'), String(first));
    await press(s.page, 'Enter', 250);
    await waitHash(s.page, re);
    await waitFocus(s.page, focus, 2500);
    check(`search ${q}: Enter opens ${re.source}`, re.test(await hash(s.page)));
    await done(s, 'search-' + q);
  }
  const sd = await open('search?q=display', { wait: 600 });
  const firstD = await focusedId(sd.page);
  check('search display: feature result focused', firstD === 'search-feature-display', String(firstD));
  await press(sd.page, 'Enter', 250);
  await waitHash(sd.page, /^#\/settings\?section=display/);
  await waitText(sd.page, 'Brightness', 2000);
  check('search display: launchFeature("display") lands Settings → Display', (await hash(sd.page)).includes('section=display') && (await hasText(sd.page, 'Brightness')));
  await done(sd, 'search-display');

  const sa = await open('search?q=android', { wait: 600 });
  check('search android: Android settings / Stock home results are gone', (await sa.page.locator('[data-focus-id="search-feature-settings"]').count()) === 0 && (await sa.page.locator('[data-focus-id="search-feature-stock-launcher"]').count()) === 0);
  const saText = norm(await sa.page.locator('[data-focus-zone="search-results"]').innerText().catch(() => ''));
  check('search android: no Android settings text in results', !saText.includes('Android settings'), saText.slice(0, 160));
  await done(sa, 'search-android');
});

scenario('13 mirror', async () => {
  section('13 mirror');
  const s = await open('mirror?sim=offline');
  await waitFocus(s.page, 'mirror-primary');
  check('mirror offline: autoFocus primary Open Wi-Fi', (await focusedId(s.page)) === 'mirror-primary' && (await hasText(s.page, 'Open Wi‑Fi')) && !(await hasText(s.page, 'Open Wi‑Fi settings')));
  await press(s.page, 'Enter', 250);
  await waitHash(s.page, /^#\/wifi/);
  await waitFocus(s.page, 'wifi-net-0');
  check('mirror offline: primary opens #/wifi', (await hash(s.page)).startsWith('#/wifi'));
  await done(s, 'mirror-offline');

  const s2 = await open('mirror', { wait: 600 });
  await waitFocus(s2.page, 'mirror-primary');
  const secondary = norm(await s2.page.locator('[data-focus-id="mirror-secondary"]').innerText());
  check('mirror ready: secondary is Wi-Fi connection with SSID', secondary.includes(norm('Wi‑Fi connection')) && secondary.includes('Home-5G'), secondary);
  check('mirror ready: no Cast settings copy', !(await hasText(s2.page, 'Cast settings')) && !(await hasText(s2.page, 'Open Cast settings')));
  await press(s2.page, 'ArrowDown', 130);
  check('mirror ready: secondary reachable with DOWN', (await focusedId(s2.page)) === 'mirror-secondary', String(await focusedId(s2.page)));
  await press(s2.page, 'Enter', 250);
  await waitHash(s2.page, /^#\/wifi/);
  await waitFocus(s2.page, 'wifi-net-0');
  check('mirror ready: secondary opens #/wifi', (await hash(s2.page)).startsWith('#/wifi'));
  await done(s2, 'mirror-ready');

  const s3 = await open('mirror?sim=missing', { wait: 500 });
  await waitFocus(s3.page, 'mirror-primary');
  check('mirror missing: primary Get AirScreen, secondary Wi-Fi connection', (await hasText(s3.page, 'Get AirScreen')) && (await hasText(s3.page, 'Wi‑Fi connection')) && !(await hasText(s3.page, 'Cast settings')));
  await done(s3, 'mirror-missing');
});

scenario('14 reduced motion + budgets', async () => {
  section('14 reduced motion + budgets');
  const s = await open('wifi?sim=off', { motion: 'reduced' });
  const motion = await s.page.evaluate(() => {
    const root = document.documentElement;
    const animated = Array.from(document.querySelectorAll('#stage *')).filter((el) => {
      const cs = getComputedStyle(el);
      return cs.animationName !== 'none' && parseFloat(cs.animationDuration) > 0;
    });
    return {
      motion: root.dataset.motion,
      dur2: getComputedStyle(root).getPropertyValue('--dur-2').trim(),
      animated: animated.length,
    };
  });
  check('reduced motion: html data-motion=reduced', motion.motion === 'reduced', JSON.stringify(motion));
  check('reduced motion: --dur-2 is 0ms', motion.dur2 === '0ms' || motion.dur2 === '0s', motion.dur2);
  check('reduced motion: no positive-duration animations on the screen', motion.animated === 0, String(motion.animated));
  await done(s, 'reduced-motion');

  const assetsDir = path.join(dist, 'assets');
  const files = await readdir(assetsDir);
  const gz = async (f) => gzipSync(await readFile(path.join(assetsDir, f))).length;
  const mainJs = files.filter((f) => /^index-.*\.js$/.test(f));
  let mainJsBytes = 0;
  for (const f of mainJs) mainJsBytes += await gz(f);
  check('budget: initial JS gzip <= 120 KB', mainJsBytes / 1024 <= 120, (mainJsBytes / 1024).toFixed(1) + ' KB');
  const cssFiles = files.filter((f) => f.endsWith('.css'));
  let cssBytes = 0;
  for (const f of cssFiles) cssBytes += await gz(f);
  check('budget: CSS total gzip <= 30 KB', cssBytes / 1024 <= 30, (cssBytes / 1024).toFixed(1) + ' KB');
  const screenChunks = files.filter((f) => /^(WifiScreen|BluetoothScreen|SoundScreen|StorageScreen|AppDetailsSheet)-.*\.js$/.test(f));
  let maxChunk = 0;
  for (const f of screenChunks) maxChunk = Math.max(maxChunk, await gz(f));
  check('budget: each new screen lazy chunk <= 60 KB gzip', screenChunks.length >= 5 && maxChunk / 1024 <= 60, (maxChunk / 1024).toFixed(1) + ' KB across ' + screenChunks.length + ' chunks');
  const fonts = files.filter((f) => f.endsWith('.woff2'));
  let fontBytes = 0;
  for (const f of fonts) fontBytes += (await readFile(path.join(assetsDir, f))).length;
  check('budget: fonts unchanged / local only (<= 80 KB)', fonts.length === 2 && fontBytes <= 80 * 1024, fonts.join(', ') + ' ' + fontBytes);
});

const runList = scenarios.filter((s) => !only || s.name.includes(String(only)));
for (const sc of runList) {
  try {
    await sc.fn();
  } catch (e) {
    failed++;
    failures.push(`✗ [${sc.name}] threw: ${String(e && e.message ? e.message : e).slice(0, 300)}`);
  }
}

await browser.close();
console.log(`wave5-dpad: ${runList.length} scenarios, ${passed} checks passed, ${failed} failed`);
if (failed) {
  console.error(failures.join('\n'));
  process.exit(1);
}
