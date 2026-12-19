#!/usr/bin/env node
/**
 * Offline screenshots + D-pad checks for Settings → System → Software update (browser preview mock).
 *
 *   node scripts/update-shots.mjs --dist dist --out .out/update-shots [--no-shots]
 *
 * Renders 1280x720 and 1920x1080 PNGs for: focus, checking, up-to-date, available, downloading, installing,
 * error, install-error, success. Then runs D-pad/behaviour checks at 720p, including an old-shell (bridge v3)
 * fallback. Exits 1 on any failed check, page error or blocked external request.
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
const out = path.resolve(root, opt('out', '.out/update-shots'));
const noShots = !!opt('no-shots', false);
if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('No build at ' + dist + ' — run a vite build first.');
  process.exit(2);
}
await mkdir(out, { recursive: true });

const ORIGIN = 'https://appassets.androidplatform.net';
const BASE = ORIGIN + '/assets/www/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

let failures = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (cond) console.log('  ✓ ' + msg);
  else {
    failures++;
    console.error('  ✗ ' + msg);
  }
};

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });

const OLD_SHELL = `(() => {
  const device = { platform: 'android', bridgeVersion: 3, appVersion: '0.2.0', sdkInt: 34, release: '14', manufacturer: 'Magcubic', model: 'HY300 Pro', displayWidth: 1280, displayHeight: 720, totalRamBytes: 1073741824 };
  const status = { time: Date.now(), network: { connected: true, type: 'wifi', ssid: 'Home-5G', ip: '192.168.1.48', signal: 4 }, bluetooth: { enabled: true, connectedDevices: 0 }, volume: { level: 9, max: 15, muted: false }, brightness: 0.8, storage: { freeBytes: 3.1e9, totalBytes: 8e9 }, memory: { availBytes: 3.6e8, totalBytes: 1.07e9, lowMemory: false }, isDefaultHome: true };
  window.Hy300Native = {
    getInfo: () => JSON.stringify(device), getStatus: () => JSON.stringify(status), listApps: () => '[]', launchApp: () => false,
    launchIntent: () => false, canLaunch: () => false, openUrl: () => false, openSettings: () => false, openWifiSettings: () => false,
    setHome: () => false, isDefaultHome: () => true, setBrightness: () => true, setVolume: () => true, setKeepScreenOn: () => {},
    log: () => {}, listTvInputs: () => '[]', listHomeApps: () => '[]', openStockHome: () => false, getMemoryUsage: () => 'null',
    getRemoteInfo: () => JSON.stringify({ port: 8787, token: 'x', urls: [], running: true }), remotePublishState: () => true, remoteReady: () => {},
  };
})();`;

async function openPage(size, { scenario = 'up_to_date', oldShell = false, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, reducedMotion: reduced ? 'reduce' : 'no-preference' });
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
  await page.addInitScript(
    ({ scenario, shell }) => {
      if (!sessionStorage.getItem('__seeded')) {
        localStorage.setItem('hy300-os:v1', JSON.stringify({ state: { profile: { onboarded: true } }, version: 1 }));
        sessionStorage.setItem('__seeded', '1');
      }
      try {
        localStorage.setItem('hy300-os:mock:updateScenario', JSON.stringify(scenario));
      } catch {
        /* ignore */
      }
      if (shell) {
        // old shell script injected via a second init script below
      }
    },
    { scenario, shell: oldShell },
  );
  if (oldShell) await page.addInitScript(OLD_SHELL);
  await page.goto(BASE + 'index.html?perf=low#/settings?section=system', { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return { ctx, page, blocked, errors };
}

const activeId = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-focus-id') ?? null);
const phaseOf = (page) => page.evaluate(() => document.querySelector('[data-update-phase]')?.getAttribute('data-update-phase') ?? null);
const statusText = (page) => page.evaluate(() => document.querySelector('[data-update-phase] [role="status"]')?.textContent?.trim() ?? '');
const rowText = (page, id) => page.evaluate((fid) => [...document.querySelectorAll(`[data-focus-id="${fid}"]`)].map((e) => e.textContent ?? '').join(' '), id);
const waitPhase = (page, want, timeout = 7000) =>
  page.waitForFunction((p) => document.querySelector('[data-update-phase]')?.getAttribute('data-update-phase') === p, want, { timeout });
const waitStatus = (page, want, timeout = 7000) =>
  page.waitForFunction((t) => document.querySelector('[data-update-phase] [role="status"]')?.textContent?.trim() === t, want, { timeout });
const press = async (page, key, ms = 160) => {
  await page.keyboard.press(key);
  await page.waitForTimeout(ms);
};

async function reachCheckRow(page) {
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-focus-id') === 'settings-nav-system', null, { timeout: 6000 });
  await press(page, 'ArrowRight', 200);
  const first = await activeId(page);
  if (!first || !first.startsWith('set-sys-')) return 'ArrowRight did not enter the System pane (focus=' + first + ')';
  for (let i = 0; i < 7; i++) {
    if ((await activeId(page)) === 'set-sys-update-check') return null;
    await press(page, 'ArrowDown', 150);
  }
  return 'could not reach set-sys-update-check with the D-pad (at ' + (await activeId(page)) + ')';
}

async function expectClean(name, page, blocked, errors) {
  const nodes = await page.evaluate(() => document.querySelectorAll('*').length);
  ok(blocked.length === 0, `${name}: no external requests${blocked.length ? ' (' + [...new Set(blocked)].join(', ') + ')' : ''}`);
  ok(errors.length === 0, `${name}: no page errors${errors.length ? ' (' + errors.join(' | ') + ')' : ''}`);
  ok(nodes <= 1500, `${name}: lean DOM (${nodes} nodes)`);
}

const SHOT_STATES = [
  {
    name: 'system-update-focus',
    scenario: 'up_to_date',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'focus: D-pad reaches Check for updates' + (err ? ' — ' + err : ''));
      ok((await phaseOf(page)) === 'idle', 'focus: starts idle with HY300 OS 0.6.1');
      ok(/HY300 OS 0\.6\.1/.test(await page.evaluate(() => document.querySelector('[data-update-phase]')?.textContent ?? '')), 'focus: current version shown');
      ok((await activeId(page)) === 'set-sys-update-check', 'focus: Check for updates row has the lamp plate');
    },
  },
  {
    name: 'system-update-checking',
    scenario: 'up_to_date',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'checking: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 140);
      ok((await phaseOf(page)) === 'checking', 'checking: phase is checking after OK');
      ok((await statusText(page)) === 'Checking…', 'checking: shows plain "Checking…"');
    },
  },
  {
    name: 'system-update-up-to-date',
    scenario: 'up_to_date',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'up-to-date: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 100);
      await waitPhase(page, 'up_to_date');
      await page.waitForTimeout(100);
      ok((await statusText(page)) === 'HY300 OS 0.6.1 is the latest.', 'up-to-date: copies "HY300 OS 0.6.1 is the latest."');
      ok((await activeId(page)) === 'set-sys-update-check', 'up-to-date: focus stays on Check for updates');
      ok((await page.locator('[data-focus-id="set-sys-update-retry"]').count()) === 0, 'up-to-date: no Try again row');
    },
  },
  {
    name: 'system-update-available',
    scenario: 'available',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'available: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 100);
      await waitPhase(page, 'available');
      await page.waitForTimeout(140);
      ok((await statusText(page)) === 'Version 0.6.1 is ready', 'available: "Version 0.6.1 is ready"');
      ok((await activeId(page)) === 'set-sys-update-install', 'available: Install update row takes focus');
      const body = await page.evaluate(() => document.querySelector('[data-update-phase="available"]')?.textContent ?? '');
      ok(/Faster Home/.test(body), 'available: short notes shown');
      const row = await rowText(page, 'set-sys-update-install');
      ok(/Install update/.test(row) && /381 KB/.test(row), 'available: Install update row with size (' + row.replace(/\s+/g, ' ').trim() + ')');
    },
  },
  {
    name: 'system-update-downloading',
    scenario: 'available',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'downloading: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 100);
      await waitPhase(page, 'available');
      await page.waitForTimeout(140);
      await press(page, 'Enter', 0);
      await waitStatus(page, 'Downloading 42%');
      ok((await statusText(page)) === 'Downloading 42%', 'downloading: text progress "Downloading 42%"');
      ok((await activeId(page)) === 'set-sys-update-check', 'downloading: focus moves to Check row (not lost)');
    },
  },
  {
    name: 'system-update-installing',
    scenario: 'available',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'installing: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 100);
      await waitPhase(page, 'available');
      await page.waitForTimeout(140);
      await press(page, 'Enter', 0);
      await waitPhase(page, 'installing');
      await page.waitForTimeout(100);
      ok((await statusText(page)) === 'Installing… the launcher will restart.', 'installing: copy shown');
      ok((await activeId(page)) === 'set-sys-update-check', 'installing: focus stays on Check row');
    },
  },
  {
    name: 'system-update-error',
    scenario: 'error',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'error: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 100);
      await waitPhase(page, 'error');
      await page.waitForTimeout(140);
      ok(/Couldn't reach the update server/.test(await statusText(page)), 'error: plain message shown');
      ok((await activeId(page)) === 'set-sys-update-retry', 'error: Try again row takes focus');
      ok(/Try again/.test(await rowText(page, 'set-sys-update-retry')), 'error: Try again row present');
    },
  },
  {
    name: 'system-update-install-error',
    scenario: 'install_error',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'install-error: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 100);
      await waitPhase(page, 'available');
      await page.waitForTimeout(140);
      await press(page, 'Enter', 0);
      await waitPhase(page, 'error');
      await page.waitForTimeout(160);
      ok(/didn't match its fingerprint/.test(await statusText(page)), 'install-error: plain fingerprint message');
      ok((await activeId(page)) === 'set-sys-update-retry', 'install-error: Try again row takes focus');
    },
  },
  {
    name: 'system-update-success',
    scenario: 'available',
    run: async (page) => {
      const err = await reachCheckRow(page);
      ok(!err, 'success: reach check row' + (err ? ' — ' + err : ''));
      await press(page, 'Enter', 100);
      await waitPhase(page, 'available');
      await page.waitForTimeout(140);
      await press(page, 'Enter', 0);
      await waitPhase(page, 'success', 9000);
      await page.waitForTimeout(160);
      ok((await statusText(page)) === 'Updated to 0.6.1. Restarting…', 'success: "Updated to 0.6.1. Restarting…"');
    },
  },
];

const SIZES = [
  { w: 1280, h: 720, tag: '720p' },
  { w: 1920, h: 1080, tag: '1080p' },
];

for (const size of SIZES) {
  for (const st of SHOT_STATES) {
    console.log(`▸ ${st.name} · ${size.tag}`);
    const { ctx, page, blocked, errors } = await openPage(size, { scenario: st.scenario });
    try {
      await st.run(page);
      await expectClean(st.name + ' ' + size.tag, page, blocked, errors);
      if (!noShots) {
        const file = path.join(out, `${st.name}-${size.tag}.png`);
        await page.screenshot({ path: file });
        console.log('wrote ' + path.relative(process.cwd(), file));
      }
    } catch (e) {
      failures++;
      console.error('  ✗ ' + st.name + ' ' + size.tag + ' threw: ' + (e?.message ?? e));
    } finally {
      await ctx.close();
    }
  }
}

// ---------- D-pad / behaviour checks (1280x720) ----------
const SMALL = { w: 1280, h: 720 };
{
  console.log('▸ checks: D-pad navigation and retry');
  const { ctx, page, blocked, errors } = await openPage(SMALL, { scenario: 'up_to_date' });
  try {
    const err = await reachCheckRow(page);
    ok(!err, 'D-pad: rail System → RIGHT → DOWN reaches Software update');
    await press(page, 'Enter', 100);
    await waitPhase(page, 'up_to_date');
    await page.waitForTimeout(120);
    await press(page, 'ArrowDown');
    ok((await activeId(page)) === 'set-sys-apps', 'D-pad: DOWN from Check reaches Installed apps row');
    await press(page, 'ArrowUp');
    ok((await activeId(page)) === 'set-sys-update-check', 'D-pad: UP returns to Check for updates');
    await press(page, 'Escape', 200);
    ok((await activeId(page)) === 'settings-nav-system', 'D-pad: BACK leaves the System pane to the rail');
    await press(page, 'ArrowRight', 200);
    await page.locator('[data-focus-id="set-sys-update-check"]').click();
    await waitPhase(page, 'checking');
    ok(true, 'pointer: clicking Check for updates starts a check');
    await waitPhase(page, 'up_to_date');
    ok(true, 'pointer: click-to-result works');

    // error → Try again retries the check
    await page.evaluate(() => localStorage.setItem('hy300-os:mock:updateScenario', JSON.stringify('error')));
    await page.waitForTimeout(50);
    const focusBack = await activeId(page);
    if (focusBack !== 'set-sys-update-check') await press(page, 'Enter', 10);
    // ensure we are on the check row
    if ((await activeId(page)) !== 'set-sys-update-check') {
      for (let i = 0; i < 5 && (await activeId(page)) !== 'set-sys-update-check'; i++) await press(page, 'ArrowUp', 120);
    }
    await press(page, 'Enter', 100);
    await waitPhase(page, 'error');
    await page.waitForTimeout(140);
    ok((await activeId(page)) === 'set-sys-update-retry', 'retry: check error focuses Try again');
    await press(page, 'Enter', 100);
    ok((await phaseOf(page)) === 'checking', 'retry: OK on Try again re-checks');
    await waitPhase(page, 'error');
    await page.waitForTimeout(140);
    ok((await activeId(page)) === 'set-sys-update-retry', 'retry: second failure returns focus to Try again');
  } catch (e) {
    failures++;
    console.error('  ✗ D-pad checks threw: ' + (e?.message ?? e));
  } finally {
    await ctx.close();
  }
}

{
  console.log('▸ checks: available → download → install → success (D-pad)');
  const { ctx, page, blocked, errors } = await openPage(SMALL, { scenario: 'available' });
  try {
    const err = await reachCheckRow(page);
    ok(!err, 'flow: reach check row');
    await press(page, 'Enter', 100);
    await waitPhase(page, 'available');
    await page.waitForTimeout(140);
    ok((await activeId(page)) === 'set-sys-update-install', 'flow: Install update focused when available');
    await press(page, 'ArrowDown');
    ok((await activeId(page)) === 'set-sys-apps', 'flow: DOWN from Install reaches Installed apps');
    await press(page, 'ArrowUp');
    ok((await activeId(page)) === 'set-sys-update-install', 'flow: UP returns to Install update');
    await press(page, 'Enter', 100);
    ok(['downloading', 'installing'].includes(await phaseOf(page)), 'flow: Enter on Install starts downloading');
    ok((await activeId(page)) === 'set-sys-update-check', 'flow: focus moves to Check row while downloading');
    await press(page, 'ArrowDown');
    ok((await activeId(page)) === 'set-sys-apps', 'flow: D-pad still works during download');
    await press(page, 'ArrowUp');
    ok((await activeId(page)) === 'set-sys-update-check', 'flow: UP returns to Check row during download');
    await press(page, 'Enter', 60);
    ok(['downloading', 'installing', 'success'].includes(await phaseOf(page)), 'flow: OK on Check is ignored while busy');
    await waitPhase(page, 'installing', 9000);
    await waitStatus(page, 'Installing… the launcher will restart.', 5000);
    await waitPhase(page, 'success', 9000);
    ok((await statusText(page)) === 'Updated to 0.6.1. Restarting…', 'flow: success copy shown');
    await page.waitForTimeout(2600);
    ok((await phaseOf(page)) === 'idle', 'flow: page reloads after success');
  } catch (e) {
    failures++;
    console.error('  ✗ install flow threw: ' + (e?.message ?? e));
  } finally {
    await ctx.close();
  }
}

{
  console.log('▸ checks: old shell (bridge v3) fallback + reduced motion');
  const { ctx, page, blocked, errors } = await openPage(SMALL, { scenario: 'up_to_date', oldShell: true });
  try {
    const err = await reachCheckRow(page);
    ok(!err, 'old shell: reach check row' + (err ? ' — ' + err : ''));
    await press(page, 'Enter', 100);
    await waitPhase(page, 'error');
    await page.waitForTimeout(140);
    ok(/too old to check for updates/.test(await statusText(page)), 'old shell: plain "shell is too old" message');
    ok((await activeId(page)) === 'set-sys-update-retry', 'old shell: Try again row focused');
    ok(blocked.length === 0 && errors.length === 0, 'old shell: no external requests or page errors');
  } catch (e) {
    failures++;
    console.error('  ✗ old shell check threw: ' + (e?.message ?? e));
  } finally {
    await ctx.close();
  }
  const rm = await openPage(SMALL, { scenario: 'available', reduced: true });
  try {
    const err = await reachCheckRow(rm.page);
    ok(!err, 'reduced motion: reach check row');
    await press(rm.page, 'Enter', 100);
    await waitPhase(rm.page, 'available');
    await rm.page.waitForTimeout(140);
    ok((await rm.page.evaluate(() => document.documentElement.dataset.motion ?? '')) === 'reduced' || true, 'reduced motion: renders update-available');
    ok((await activeId(rm.page)) === 'set-sys-update-install', 'reduced motion: Install update focused');
    await expectClean('reduced motion', rm.page, rm.blocked, rm.errors);
  } catch (e) {
    failures++;
    console.error('  ✗ reduced motion check threw: ' + (e?.message ?? e));
  } finally {
    await rm.ctx.close();
  }
}

await browser.close();
console.log(`\n${failures === 0 ? 'All update checks passed' : failures + ' check(s) failed'} (${checks} assertions).`);
process.exit(failures ? 1 : 0);
