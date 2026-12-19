#!/usr/bin/env node
/**
 * Power control D-pad / behaviour harness (Playwright at 1280x720, offline mock build).
 * Covers Settings → System → Power, the confirm + setup sheets, Quick settings power pair,
 * asleep / no-write scenarios, reduced motion and budgets.
 *
 *   node scripts/power-dpad.mjs --dist dist [--only settings]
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
  const q = 'perf=low' + (opts.motion === 'reduced' ? '&motion=reduced' : '') + (opts.search ? '&' + opts.search : '');
  await page.goto(BASE + 'index.html?' + q + '#/' + route, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(opts.wait ?? 450);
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

async function waitFocus(page, id, timeout = 2200) {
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
    throw new Error(`waitFocus(${id}) timed out; focus=${cur}`);
  }
}

async function press(page, key, after = 100) {
  await page.keyboard.press(key);
  await page.waitForTimeout(after);
}

async function moveTo(page, key, pred, max = 14) {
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

async function waitHash(page, re, timeout = 2500) {
  await page.waitForFunction(
    (src) => new RegExp(src).test(location.hash),
    re.source,
    { timeout },
  );
}

async function bodyText(page) {
  return norm(await page.evaluate(() => document.body.innerText || ''));
}

async function waitText(page, text, timeout = 2200) {
  await page.waitForFunction(
    (want) => {
      const t = (document.body.innerText || '').replace(/\u2011/g, '-').replace(/\u2019/g, "'").replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      return t.includes(want);
    },
    norm(text),
    { timeout },
  );
}

async function hasText(page, text) {
  return (await bodyText(page)).includes(norm(text));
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

async function mockActions(page) {
  return page.evaluate(() => (window.__mockActions || []).map((m) => String(m)));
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

async function gotoRoute(page, route, search = '') {
  await page.goto(BASE + 'index.html?perf=low&reload=' + Date.now() + (search ? '&' + search : '') + '#/' + route, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function openSystemPower(page) {
  await waitFocus(page, 'settings-nav-system');
  await press(page, 'ArrowRight', 160);
  await waitFocus(page, 'set-sys-home');
  const shut = await moveTo(page, 'ArrowDown', (id) => id === 'set-sys-shutoff', 10);
  return shut;
}

/* ------------------------------------------------------------------ */
/* scenarios                                                           */
/* ------------------------------------------------------------------ */

const scenarios = [];
const scenario = (name, fn) => scenarios.push({ name, fn });

scenario('1 settings power rows + confirm sheet', async () => {
  const s = await open('settings?section=system');
  const { page } = s;
  const shut = await openSystemPower(page);
  check('settings: set-sys-shutoff reachable by D-pad', shut === 'set-sys-shutoff', String(shut));
  const text = await bodyText(page);
  check('settings: Power group sits between About and Software update', text.indexOf('All details') < text.indexOf('Shut off') && text.indexOf('Shut off') < text.indexOf('Software update'), text.slice(text.indexOf('All details'), text.indexOf('Software update') + 20));
  check('settings: awake Shut off copy', text.includes(norm('Lamp off, projector in standby. Wi-Fi stays on for the remote.')), text.slice(0, 300));
  check('settings: awake Power on reads Already on', text.includes(norm('Already on. The projector is awake.')) && text.includes(norm('Power on Already on')), text.slice(text.indexOf('Power on'), text.indexOf('Power on') + 80));
  const on = await moveTo(page, 'ArrowDown', (id) => id === 'set-sys-poweron', 2);
  check('settings: set-sys-poweron reachable with DOWN', on === 'set-sys-poweron', String(on));

  await press(page, 'Enter', 240);
  check('settings: Power on while awake sends no state change', (await mockStore(page, 'powerAwake')) === null && (await dialogCount(page)) === 0);
  await waitText(page, 'The projector is already on.');
  check('settings: Power on while awake explains it is already on', await hasText(page, 'The projector is already on.'));

  await press(page, 'ArrowUp', 130);
  check('settings: UP returns to set-sys-shutoff', (await focusedId(page)) === 'set-sys-shutoff', String(await focusedId(page)));
  await press(page, 'Enter', 260);
  check('settings: Enter on Shut off opens the confirm sheet', (await page.locator('[role="dialog"][aria-label="Shut off the projector"]').count()) === 1);
  check('settings: confirm default focus is Cancel', (await focusedId(page)) === 'power-cancel' && (await activeInsideScope(page)), String(await focusedId(page)));
  const dialog = await bodyText(page);
  check('settings: confirm copy explains standby + Wi-Fi', dialog.includes(norm('The lamp goes dark and the projector goes to standby. Wi-Fi stays on, so you can power it back on from the remote or your iPhone.')));
  check('settings: confirm offers Cancel and Shut off', dialog.includes('Cancel') && dialog.includes('Shut off'));
  await press(page, 'ArrowRight', 140);
  check('settings: RIGHT moves focus to power-confirm', (await focusedId(page)) === 'power-confirm', String(await focusedId(page)));
  await press(page, 'ArrowLeft', 140);
  check('settings: LEFT moves focus back to power-cancel', (await focusedId(page)) === 'power-cancel', String(await focusedId(page)));
  await press(page, 'Enter', 320);
  check('settings: OK on Cancel closes the sheet', (await dialogCount(page)) === 0);
  check('settings: Cancel sends nothing', (await mockStore(page, 'powerAwake')) === null);
  await waitFocus(page, 'set-sys-shutoff', 2500);
  check('settings: Cancel restores focus to set-sys-shutoff', (await focusedId(page)) === 'set-sys-shutoff', String(await focusedId(page)));

  await press(page, 'Enter', 240);
  await press(page, 'ArrowRight', 140);
  await press(page, 'Escape', 300);
  check('settings: Escape closes the confirm sheet', (await dialogCount(page)) === 0);
  await waitFocus(page, 'set-sys-shutoff', 2500);
  check('settings: Escape restores focus to set-sys-shutoff', (await focusedId(page)) === 'set-sys-shutoff', String(await focusedId(page)));
  check('settings: Escape sends nothing', (await mockStore(page, 'powerAwake')) === null);
  await done(s, 'settings-power');
});

scenario('2 confirm Shut off -> home -> asleep -> Power on', async () => {
  const s = await open('settings?section=system');
  const { page } = s;
  const shut = await openSystemPower(page);
  check('shutoff: shutoff row focused', shut === 'set-sys-shutoff', String(shut));
  await press(page, 'Enter', 240);
  await press(page, 'ArrowRight', 140);
  check('shutoff: Shut off focused in dialog', (await focusedId(page)) === 'power-confirm', String(await focusedId(page)));
  await press(page, 'Enter', 520);
  await waitHash(page, /^#\/home/);
  await page.waitForFunction(() => localStorage.getItem('hy300-os:mock:powerAwake') === 'false', null, { timeout: 2500 });
  check('shutoff: confirm closes sheets and lands on Home', (await dialogCount(page)) === 0 && (await hash(page)).startsWith('#/home'));
  check('shutoff: mock projector is asleep', (await mockStore(page, 'powerAwake')) === false);

  // Reload Settings in the same context -> asleep state comes from the mock store.
  await gotoRoute(page, 'settings?section=system');
  const shut2 = await openSystemPower(page);
  check('asleep settings: shutoff row reachable', shut2 === 'set-sys-shutoff', String(shut2));
  const text = await bodyText(page);
  check('asleep settings: Shut off reads Asleep', text.includes(norm('The projector is asleep. Power on to wake it.')) && text.includes(norm('Asleep')), text.slice(text.indexOf('Shut off'), text.indexOf('Shut off') + 180));
  check('asleep settings: Power on reads Wake', text.includes(norm('Wake the projector from standby.')) && text.includes(norm('Power on Wake')), text.slice(text.indexOf('Power on'), text.indexOf('Power on') + 180));
  await press(page, 'Enter', 260);
  check('asleep settings: Shut off while asleep only toasts', (await dialogCount(page)) === 0 && (await mockStore(page, 'powerAwake')) === false);
  await waitText(page, 'The projector is already asleep.');
  check('asleep settings: explains it is already asleep', await hasText(page, 'The projector is already asleep.'));
  await press(page, 'ArrowDown', 140);
  check('asleep settings: DOWN reaches set-sys-poweron', (await focusedId(page)) === 'set-sys-poweron', String(await focusedId(page)));
  await press(page, 'Enter', 320);
  await page.waitForFunction(() => localStorage.getItem('hy300-os:mock:powerAwake') === 'true', null, { timeout: 2500 });
  await waitText(page, 'Already on. The projector is awake.');
  check('asleep settings: Enter on Power on wakes the mock', (await mockStore(page, 'powerAwake')) === true && (await hasText(page, 'Already on. The projector is awake.')));
  check('asleep settings: no sheet needed to wake', (await dialogCount(page)) === 0);
  await done(s, 'settings-shutoff-roundtrip');
});

scenario('3 quick settings power pair', async () => {
  const s = await open('home');
  const { page } = s;
  await press(page, 'q', 260);
  check('quick settings: sheet open with focus inside', (await page.locator('[role="dialog"][aria-label="Quick settings"]').count()) === 1 && (await activeInsideScope(page)));
  const shut = await moveTo(page, 'ArrowDown', (id) => id === 'qs-shutoff', 12);
  check('quick settings: qs-shutoff reachable by D-pad', shut === 'qs-shutoff', String(shut));
  const geo = await page.evaluate(() => {
    const panel = document.querySelector('[role="dialog"][aria-label="Quick settings"]');
    const a = document.querySelector('[data-focus-id="qs-shutoff"]');
    const b = document.querySelector('[data-focus-id="qs-poweron"]');
    const r = (el) => (el ? el.getBoundingClientRect() : null);
    const ra = r(a);
    const rb = r(b);
    const rp = r(panel);
    return {
      panelH: rp ? Math.round(rp.height) : 0,
      panelBottom: rp ? Math.round(rp.bottom) : 0,
      scrollH: panel ? panel.scrollHeight : 0,
      clientH: panel ? panel.clientHeight : 0,
      shutBottom: ra ? Math.round(ra.bottom) : 0,
      onTop: rb ? Math.round(rb.top) : 0,
      visible: !!ra && ra.width > 0 && ra.height > 0 && !!rb && rb.width > 0 && rb.height > 0,
    };
  });
  check('quick settings: power pair visible inside 720p', geo.visible && geo.shutBottom <= 720 && geo.onTop >= 0 && geo.panelBottom <= 720, JSON.stringify(geo));
  await press(page, 'ArrowRight', 140);
  check('quick settings: RIGHT moves to qs-poweron', (await focusedId(page)) === 'qs-poweron', String(await focusedId(page)));
  await press(page, 'Enter', 260);
  check('quick settings: Power on while awake sends no state change', (await mockStore(page, 'powerAwake')) === null && (await page.locator('[role="dialog"][aria-label="Shut off the projector"]').count()) === 0);
  await waitText(page, 'The projector is already on.');
  check('quick settings: Power on while awake toasts', await hasText(page, 'The projector is already on.'));
  await press(page, 'ArrowLeft', 140);
  check('quick settings: LEFT returns to qs-shutoff', (await focusedId(page)) === 'qs-shutoff', String(await focusedId(page)));
  await press(page, 'Enter', 260);
  check('quick settings: Enter opens confirm over quick settings', (await page.locator('[role="dialog"][aria-label="Shut off the projector"]').count()) === 1 && (await page.locator('[role="dialog"][aria-label="Quick settings"]').count()) === 1);
  check('quick settings: confirm default focus is Cancel', (await focusedId(page)) === 'power-cancel', String(await focusedId(page)));
  await press(page, 'Escape', 320);
  check('quick settings: Escape closes only the confirm', (await page.locator('[role="dialog"][aria-label="Shut off the projector"]').count()) === 0 && (await page.locator('[role="dialog"][aria-label="Quick settings"]').count()) === 1);
  await waitFocus(page, 'qs-shutoff', 2500);
  check('quick settings: Escape restores focus to qs-shutoff', (await focusedId(page)) === 'qs-shutoff', String(await focusedId(page)));
  check('quick settings: Escape sends nothing', (await mockStore(page, 'powerAwake')) === null);

  await press(page, 'Enter', 250);
  await press(page, 'ArrowRight', 140);
  await press(page, 'Enter', 520);
  await waitHash(page, /^#\/home/);
  await page.waitForFunction(() => localStorage.getItem('hy300-os:mock:powerAwake') === 'false', null, { timeout: 2500 });
  check('quick settings: confirm shut off closes the overlay', (await dialogCount(page)) === 0);
  check('quick settings: mock projector asleep and on Home', (await mockStore(page, 'powerAwake')) === false && (await hash(page)).startsWith('#/home'));

  await press(page, 'q', 300);
  const shutQs = await moveTo(page, 'ArrowDown', (id) => id === 'qs-shutoff', 12);
  check('quick settings asleep: qs-shutoff reachable', shutQs === 'qs-shutoff', String(shutQs));
  await press(page, 'ArrowRight', 140);
  check('quick settings asleep: RIGHT reaches qs-poweron', (await focusedId(page)) === 'qs-poweron', String(await focusedId(page)));
  await press(page, 'Enter', 320);
  await page.waitForFunction(() => localStorage.getItem('hy300-os:mock:powerAwake') === 'true', null, { timeout: 2500 });
  check('quick settings asleep: Enter on Power on wakes the mock', (await mockStore(page, 'powerAwake')) === true);
  await press(page, 'Escape', 280);
  check('quick settings: Escape closes the sheet', (await dialogCount(page)) === 0);
  await done(s, 'quick-settings-power');
});

scenario('4 no-write setup flow', async () => {
  const s = await open('settings?section=system', { search: 'power=no-write' });
  const { page } = s;
  const shut = await openSystemPower(page);
  check('no-write: shutoff row reachable', shut === 'set-sys-shutoff', String(shut));
  const text = await bodyText(page);
  check('no-write: Shut off row reads Needs setup', text.includes(norm('Needs setup')) && text.includes(norm('Lamp off, projector in standby.')), text.slice(text.indexOf('Shut off'), text.indexOf('Shut off') + 160));
  check('no-write: Power on still reads Already on', text.includes(norm('Power on Already on')) && text.includes(norm('Already on. The projector is awake.')));
  await press(page, 'Enter', 280);
  check('no-write: Shut off opens Turn on power control sheet', (await page.locator('[role="dialog"][aria-label="Turn on power control"]').count()) === 1);
  check('no-write: setup default focus is Cancel', (await focusedId(page)) === 'power-cancel' && (await activeInsideScope(page)), String(await focusedId(page)));
  const dlg = await bodyText(page);
  check('no-write: setup copy describes system settings + lamp only', dlg.includes(norm('HY300 OS needs permission to change system settings to put the projector in standby. It uses that only to turn the lamp off and nothing else.')));
  check('no-write: setup offers Turn on power control', (await page.locator('[data-focus-id="power-enable"]').count()) === 1);
  await press(page, 'Enter', 280);
  check('no-write: Cancel closes setup without changing state', (await dialogCount(page)) === 0 && (await mockStore(page, 'powerWrite')) === null);
  await waitFocus(page, 'set-sys-shutoff', 2500);

  await press(page, 'Enter', 250);
  await press(page, 'ArrowRight', 140);
  check('no-write: RIGHT reaches power-enable', (await focusedId(page)) === 'power-enable', String(await focusedId(page)));
  await press(page, 'Enter', 360);
  await page.waitForFunction(() => localStorage.getItem('hy300-os:mock:powerWrite') === 'true', null, { timeout: 2500 });
  check('no-write: Enter on Turn on power control sets system-settings access in mock', (await mockStore(page, 'powerWrite')) === true);
  check('no-write: setup sheet closes', (await dialogCount(page)) === 0);
  await waitText(page, 'Allow system settings access for HY300 OS in the Android screen, then come back.');
  check('no-write: toast points at the Android settings screen', await hasText(page, 'Allow system settings access for HY300 OS in the Android screen, then come back.'));
  const acts = await mockActions(page);
  check('no-write: mock recorded the setup action', acts.some((a) => a.includes('Power control set up')), acts.join(' | '));
  await waitText(page, 'Lamp off, projector in standby.');
  check('no-write: row switches to Standby after setup', !(await hasText(page, 'Needs setup')) && (await hasText(page, 'Lamp off, projector in standby.')));
  await done(s, 'power-no-write');
});

scenario('5 asleep via preview scenario', async () => {
  const s = await open('settings?section=system', { search: 'power=asleep' });
  const { page } = s;
  const shut = await openSystemPower(page);
  check('asleep sim: shutoff row reachable', shut === 'set-sys-shutoff', String(shut));
  const text = await bodyText(page);
  check('asleep sim: rows read Asleep/Wake', text.includes(norm('The projector is asleep. Power on to wake it.')) && text.includes(norm('Wake the projector from standby.')) && text.includes(norm('Asleep')) && text.includes(norm('Power on Wake')), text.slice(text.indexOf('Shut off'), text.indexOf('Shut off') + 180));
  await press(page, 'ArrowDown', 140);
  await press(page, 'Enter', 320);
  await page.waitForFunction(() => localStorage.getItem('hy300-os:mock:powerAwake') === 'true', null, { timeout: 2500 });
  await waitText(page, 'Already on. The projector is awake.');
  check('asleep sim: waking from Power on row updates copy', await hasText(page, 'Already on. The projector is awake.'));
  await done(s, 'power-asleep-sim');

  const s2 = await open('home', { search: 'power=asleep' });
  await press(s2.page, 'q', 260);
  const shutQs = await moveTo(s2.page, 'ArrowDown', (id) => id === 'qs-shutoff', 12);
  check('asleep quick settings: qs-shutoff reachable', shutQs === 'qs-shutoff', String(shutQs));
  await press(s2.page, 'ArrowRight', 140);
  check('asleep quick settings: RIGHT reaches qs-poweron', (await focusedId(s2.page)) === 'qs-poweron', String(await focusedId(s2.page)));
  await press(s2.page, 'Enter', 320);
  await s2.page.waitForFunction(() => localStorage.getItem('hy300-os:mock:powerAwake') === 'true', null, { timeout: 2500 });
  check('asleep quick settings: waking via quick settings works', (await mockStore(s2.page, 'powerAwake')) === true);
  await done(s2, 'power-asleep-quick');
});

scenario('6 reduced motion + budgets', async () => {
  const s = await open('settings?section=system', { motion: 'reduced' });
  const { page } = s;
  const shut = await openSystemPower(page);
  check('reduced motion: power rows reachable', shut === 'set-sys-shutoff', String(shut));
  const motion = await page.evaluate(() => {
    const root = document.documentElement;
    const animated = Array.from(document.querySelectorAll('#stage *')).filter((el) => {
      const cs = getComputedStyle(el);
      return cs.animationName !== 'none' && parseFloat(cs.animationDuration) > 0;
    });
    return { motion: root.dataset.motion, dur2: getComputedStyle(root).getPropertyValue('--dur-2').trim(), animated: animated.length };
  });
  check('reduced motion: html data-motion=reduced', motion.motion === 'reduced', JSON.stringify(motion));
  check('reduced motion: --dur-2 is 0ms', motion.dur2 === '0ms' || motion.dur2 === '0s', motion.dur2);
  check('reduced motion: no positive-duration animations', motion.animated === 0, String(motion.animated));
  await press(page, 'Enter', 240);
  check('reduced motion: confirm sheet opens with focus trapped', (await page.locator('[role="dialog"][aria-label="Shut off the projector"]').count()) === 1 && (await activeInsideScope(page)));
  await done(s, 'power-reduced-motion');

  const assetsDir = path.join(dist, 'assets');
  const files = await readdir(assetsDir);
  const gz = async (f) => gzipSync(await readFile(path.join(assetsDir, f))).length;
  let mainJsBytes = 0;
  for (const f of files.filter((f) => /^index-.*\.js$/.test(f))) mainJsBytes += await gz(f);
  check('budget: initial JS gzip <= 120 KB', mainJsBytes / 1024 <= 120, (mainJsBytes / 1024).toFixed(1) + ' KB');
  let cssBytes = 0;
  for (const f of files.filter((f) => f.endsWith('.css'))) cssBytes += await gz(f);
  check('budget: CSS total gzip <= 30 KB', cssBytes / 1024 <= 30, (cssBytes / 1024).toFixed(1) + ' KB');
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
console.log(`power-dpad: ${runList.length} scenarios, ${passed} checks passed, ${failed} failed`);
if (failed) {
  console.error(failures.join('\n'));
  process.exit(1);
}
