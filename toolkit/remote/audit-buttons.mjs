#!/usr/bin/env node
/**
 * Tap-every-button audit for the HY300 Remote phone page, in iPhone emulation (390x844, touch, iOS Safari UA).
 * Every interactive control is tapped with locator.tap() (real touch -> click synthesis) and checked three ways:
 *   1. the /api/command or /api/upload request the page sends (payload + HTTP status),
 *   2. the projector-side result (state API / mock command log / upload store), and
 *   3. visible phone feedback (toast / ARIA state / content change; never a silent dead tap).
 *
 * Default: starts the local preview harness (toolkit/remote/preview.mjs) with a mock projector and runs the full
 *          matrix, including missing-favorite rows, search, photo picker + upload, theme/ambient toggles, Home/Back,
 *          and the offline / invalid-link / retry states.
 * Live:    node toolkit/remote/audit-buttons.mjs --url 'http://<projector>:8787/?t=<token>' [--apps 3] [--out dir]
 *          runs the same taps against the real projector (use --apps N to limit how many app rows are launched on a
 *          1 GB device; the default launches every listed app).
 *
 *   node toolkit/remote/audit-buttons.mjs [--out <dir>] [--photo <jpeg>] [--apps all|N] [--url <remote-url>]
 *   (photo defaults to REMOTE_SAMPLE_PHOTO or toolkit/out/remote-sample.jpg)
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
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
const outDir = opt('out', '');
const photoPath = process.env.REMOTE_SAMPLE_PHOTO || opt('photo', path.join(root, 'toolkit/out/remote-sample.jpg'));
const appsOpt = opt('apps', 'all');
const liveUrl = opt('url', '');
const isLive = !!liveUrl;
// Live power is opt-in: without --allow-power a live run only opens/cancels the Shut off confirm, so the projector
// is never left asleep. Preview runs the whole Shut off → asleep → Power on round trip.
const allowPower = args.includes('--allow-power') || process.env.REMOTE_ALLOW_POWER === '1';

if (!existsSync(photoPath)) {
  console.error('Missing sample photo at ' + photoPath + ' — pass --photo <jpeg>.');
  process.exit(2);
}

let preview = null;
let url = liveUrl;
if (!isLive) {
  preview = await startPreview({ port: 0 });
  url = preview.url;
}
const origin = new URL(url).origin;
const token = new URL(url).searchParams.get('t') || '';
const mock = async (body) => {
  if (!preview) return;
  await fetch(origin + '/__mock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
};
const mockState = async () => {
  if (!preview) return null;
  return fetch(origin + '/__mock').then((r) => r.json());
};
const apiState = async () => {
  const r = await fetch(origin + '/api/state', { headers: { Authorization: 'Bearer ' + token } });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const waitState = async (pred, timeout = 6000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const s = await apiState();
    if (s.data && pred(s.data)) return s.data;
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
};

const results = [];
const failures = [];
function check(cond, name, detail) {
  results.push({ name, pass: !!cond, detail: detail || '' });
  if (cond) console.log('  ✓ ' + name);
  else {
    failures.push(name + (detail ? ': ' + detail : ''));
    console.log('  ✗ ' + name + (detail ? ' — ' + detail : ''));
  }
}

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  locale: 'en-US',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
});
const page = await ctx.newPage();
const pageErrors = [];
const failedRequests = [];
const apiLog = [];
const reqLog = [];
const pending = new Map();
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && pageErrors.push('console: ' + m.text()));
page.on('requestfailed', (r) => {
  const u = new URL(r.url());
  if (u.protocol === 'data:' || u.protocol === 'blob:') return;
  failedRequests.push(r.method() + ' ' + r.url() + ' (' + (r.failure()?.errorText || 'failed') + ')');
});
page.on('request', (r) => {
  const u = new URL(r.url());
  if (u.origin !== origin) return;
  if (u.pathname.startsWith('/api/')) reqLog.push({ method: r.method(), path: u.pathname, at: Date.now() });
  if (!(u.pathname === '/api/command' || u.pathname === '/api/upload')) return;
  let body = null;
  try {
    const raw = r.postData();
    if (raw && u.pathname === '/api/command') body = JSON.parse(raw);
    else if (raw) body = { bytes: raw.length, contentType: r.headers()['content-type'] || '' };
  } catch {
    body = r.postData();
  }
  const rec = { path: u.pathname, method: r.method(), body, status: null, at: Date.now() };
  apiLog.push(rec);
  pending.set(r, rec);
});
page.on('response', (res) => {
  const rec = pending.get(res.request());
  if (rec) {
    rec.status = res.status();
    pending.delete(res.request());
  }
});

const sleep = (ms) => page.waitForTimeout(ms);
const toastText = () => page.evaluate(() => {
  const el = document.getElementById('toast');
  return el ? { text: el.textContent || '', show: el.dataset.show === 'true', tone: el.dataset.tone || '' } : { text: '', show: false, tone: '' };
});
async function waitApi(beforeLen, timeout = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const news = apiLog.slice(beforeLen);
    if (news.length && news.every((r) => r.status !== null)) return news;
    await sleep(40);
  }
  return apiLog.slice(beforeLen);
}
async function tap(sel, timeout = 5000) {
  const loc = page.locator(sel).first();
  await loc.scrollIntoViewIfNeeded({ timeout }).catch(() => {});
  await loc.tap({ timeout });
}
async function gotoFresh() {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.plane-route', { timeout: 10000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await sleep(350);
}
async function expectCommand(sel, name, expected, opts = {}) {
  const before = apiLog.length;
  await tap(sel);
  await sleep(opts.wait ?? 220);
  const news = await waitApi(before, opts.timeout ?? 4000);
  const matches = news.filter((r) => r.path === '/api/command' && r.status === 200);
  const body = matches.find((r) => Object.entries(expected).every(([k, v]) => r.body && r.body[k] === v));
  check(!!body, name + ' → ' + JSON.stringify(expected), 'got ' + JSON.stringify(matches.map((r) => r.body)));
  return { news, body };
}

try {
  await gotoFresh();
  console.log('▸ shell');
  check((await page.textContent('#plane-net')) === 'Online', 'plane shows Online');
  const initial = await apiState();
  const startTheme = initial.data?.launcher?.theme || 'aurora';
  check((await page.textContent('#plane-route')) === 'Home', 'plane shows the wall route');

  // ---------------------------------------------------------------- tabs
  console.log('▸ tabs');
  for (const [tab, marker] of [
    ['apps', '#apps-list'],
    ['push', '#announce-text'],
    ['look', '.themes'],
    ['home', '#content .row'],
  ]) {
    await tap(`.tab[data-tab="${tab}"]`);
    await sleep(120);
    const selected = await page.locator(`.tab[data-tab="${tab}"]`).getAttribute('aria-selected');
    const visible = await page.locator(marker).first().isVisible();
    check(selected === 'true' && visible, `tab ${tab} switches and marks selected`);
  }

  // ---------------------------------------------------------------- plane keys at home root
  console.log('▸ plane Home / Back');
  {
    const before = apiLog.length;
    await tap('.plate-btn[data-cmd="back"]');
    await sleep(200);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((r) => r.body?.type === 'back' && r.status === 200), 'Back sends {type:back}');
    check(t.show && t.text === 'Already at Home', 'Back at Home gives plain feedback', JSON.stringify(t));
  }
  {
    const before = apiLog.length;
    await tap('.plate-btn[data-cmd="home"]');
    await sleep(200);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((r) => r.body?.type === 'home' && r.status === 200), 'Home sends {type:home}');
    check(t.show && t.text === 'Already at Home', 'Home at Home gives plain feedback', JSON.stringify(t));
  }

  // ---------------------------------------------------------------- home: favorites + scenes
  console.log('▸ home favorites');
  const homeRows = () => page.$$eval('#content .row', (els) => els.map((e, i) => ({
    i,
    label: (e.querySelector('.row-label') || {}).textContent || '',
    meta: (e.querySelector('.row-meta') || {}).textContent || '',
    cmd: e.dataset.cmd || '',
    action: e.dataset.action || '',
    pkg: e.dataset.pkg || '',
    scene: e.dataset.scene || '',
    missing: e.dataset.missing || '',
  })));
  let rows = await homeRows();
  const favCount = rows.filter((r) => r.cmd === 'openApp' || r.action === 'missing-app').length;
  const favRows = rows.slice(0, favCount);
  if (preview && !isLive) {
    const labels = favRows.map((r) => r.label);
    check(
      labels.join(',') === 'YouTube,Netflix,Prime Video,Disney+,Spotify,Plex',
      'favorites show catalog labels, not package tails (' + labels.join(', ') + ')'
    );
  }
  for (let i = 0; i < favCount; i++) {
    rows = await homeRows();
    const row = rows[i];
    if (!row) break;
    if (row.action === 'missing-app') {
      const before = apiLog.length;
      await tap(`#content .row >> nth=${i}`);
      await sleep(250);
      const news = apiLog.slice(before);
      const t = await toastText();
      check(news.length === 0, `missing favorite "${row.label}" sends no launch command`);
      check(t.show && t.text === `${row.label} isn't installed on the projector.`, `missing favorite "${row.label}" is labeled Not installed and explains on tap`, JSON.stringify(t));
      check(row.meta === 'Not installed', `missing favorite "${row.label}" carries the Not installed reason`);
      continue;
    }
    const before = apiLog.length;
    await tap(`#content .row >> nth=${i}`);
    await sleep(220);
    const news = await waitApi(before);
    const rec = news.find((r) => r.path === '/api/command' && r.body?.type === 'launchApp');
    const t = await toastText();
    check(!!rec && rec.status === 200 && rec.body.pkg === row.pkg, `favorite "${row.label}" launches ${row.pkg}`, JSON.stringify(news.map((r) => r.body)));
    check(t.show && t.text === `Opening ${row.label} on the projector`, `favorite "${row.label}" confirms Opening ${row.label}`, JSON.stringify(t));
  }

  console.log('▸ home scenes');
  rows = await homeRows();
  const findScene = (key) => rows.find((r) => r.scene === key);
  {
    const r = findScene('mirror');
    const before = apiLog.length;
    await tap(`#content .row >> nth=${r.i}`);
    await sleep(200);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((x) => x.body?.type === 'navigate' && x.body?.route === 'mirror' && x.status === 200), 'scene Mirror sends navigate mirror');
    check(t.show && t.text === 'Mirror is on the wall', 'scene Mirror confirms on the phone', JSON.stringify(t));
  }
  {
    rows = await homeRows();
    const r = findScene('ambient');
    const before = apiLog.length;
    await tap(`#content .row >> nth=${r.i}`);
    await sleep(250);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((x) => x.body?.type === 'openAmbient' && x.status === 200), 'scene Ambient sends openAmbient');
    check(t.show && t.text === 'Ambient mode on', 'scene Ambient confirms on the phone', JSON.stringify(t));
  }
  {
    rows = await homeRows();
    const r = findScene('settings');
    const before = apiLog.length;
    await tap(`#content .row >> nth=${r.i}`);
    await sleep(250);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((x) => x.body?.type === 'navigate' && x.body?.route === 'settings' && x.status === 200), 'scene Settings sends navigate settings');
    check(t.show && t.text === 'Settings is on the wall', 'scene Settings confirms on the phone', JSON.stringify(t));
  }
  {
    rows = await homeRows();
    const r = findScene('apps');
    await tap(`#content .row >> nth=${r.i}`);
    await sleep(200);
    const selected = await page.locator('.tab[data-tab="apps"]').getAttribute('aria-selected');
    check(selected === 'true', 'scene All apps switches to the Apps tab');
  }

  // ---------------------------------------------------------------- apps tab
  console.log('▸ apps tab');
  await tap('.tab[data-tab="apps"]');
  await sleep(150);
  const appRows = await page.$$eval('#apps-list .row', (els) => els.map((e, i) => ({
    i,
    label: (e.querySelector('.row-label') || {}).textContent || '',
    meta: (e.querySelector('.row-meta') || {}).textContent || '',
    pkg: e.dataset.pkg || '',
  })));
  const stateNow = await apiState();
  check(appRows.length === (stateNow.data?.apps?.length || 0), `apps list renders every installed app (${appRows.length})`);
  {
    await page.locator('#apps-q').tap();
    await page.locator('#apps-q').fill('zzzz');
    await sleep(150);
    const empty = await page.locator('#apps-list .empty').textContent().catch(() => '');
    check(empty === 'No apps match', 'apps search shows No apps match');
    const before = apiLog.length;
    await tap('[data-action="clear-search"]');
    await sleep(150);
    const count = await page.locator('#apps-list .row').count();
    check(count === appRows.length && apiLog.length === before, 'Clear search restores the list without a request');
    check((await page.locator('#apps-q').inputValue()) === '', 'Clear search empties the search field');
  }
  {
    await page.locator('#apps-q').fill('you');
    await sleep(150);
    const filtered = await page.$$eval('#apps-list .row .row-label', (els) => els.map((e) => e.textContent));
    check(filtered.length === 1 && filtered[0] === 'YouTube', 'apps search narrows to YouTube');
    await page.locator('#apps-q').fill('');
    await sleep(150);
  }
  const appLimit = appsOpt === 'all' ? appRows.length : Math.max(0, Number(appsOpt));
  for (let i = 0; i < Math.min(appRows.length, appLimit); i++) {
    const row = appRows[i];
    const before = apiLog.length;
    await tap(`#apps-list .row >> nth=${i}`);
    await sleep(isLive ? 900 : 180);
    const news = await waitApi(before, isLive ? 8000 : 4000);
    const rec = news.find((r) => r.path === '/api/command' && r.body?.type === 'launchApp');
    const t = await toastText();
    check(!!rec && rec.status === 200 && rec.body.pkg === row.pkg, `app "${row.label}" launches ${row.pkg}`, JSON.stringify(news.map((r) => r.body)));
    check(t.show && t.text === `Opening ${row.label} on the projector`, `app "${row.label}" confirms Opening`, JSON.stringify(t));
    if (isLive) await tap('.tab[data-tab="apps"]');
  }

  // ---------------------------------------------------------------- push tab
  console.log('▸ push tab');
  await tap('.tab[data-tab="push"]');
  await sleep(180);
  check(await page.locator('#announce-btn').isDisabled(), 'announce button is disabled while empty');
  {
    await page.locator('#announce-text').tap();
    await page.locator('#announce-text').fill('Remote audit check');
    await sleep(100);
    check(!(await page.locator('#announce-btn').isDisabled()), 'announce button enables when text is typed');
    const before = apiLog.length;
    await tap('#announce-btn');
    await sleep(200);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((r) => r.body?.type === 'announce' && r.body?.text === 'Remote audit check' && r.status === 200), 'announce sends {type:announce,text}');
    check(t.show && t.text === 'Shown on the wall', 'announce confirms on the phone', JSON.stringify(t));
    check((await page.locator('#announce-text').inputValue()) === '', 'announce clears the field');
    const st = await waitState((d) => d.launcher && d.launcher.remoteOverlay === 'announce', 4000);
    check(!!st, 'launcher reports remoteOverlay=announce while the wall shows the message');
    const b2 = apiLog.length;
    await tap('.plate-btn[data-cmd="back"]');
    await sleep(200);
    const n2 = await waitApi(b2);
    check(n2.some((r) => r.body?.type === 'back' && r.status === 200), 'plane Back dismisses the announcement');
    const st2 = await waitState((d) => d.launcher && d.launcher.remoteOverlay === null, 4000);
    check(!!st2, 'remoteOverlay clears after Back');
  }
  {
    await page.locator('#link-url').tap();
    await page.locator('#link-url').fill('youtube.com/watch?v=audit123');
    await sleep(100);
    const before = apiLog.length;
    await tap('#link-btn');
    await sleep(200);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((r) => r.body?.type === 'openUrl' && r.body?.url === 'https://youtube.com/watch?v=audit123' && r.status === 200), 'link sends openUrl with https');
    check(t.show && t.text === 'Opened on the projector', 'link confirms on the phone', JSON.stringify(t));
    check((await page.locator('#link-url').inputValue()) === '', 'link clears the field');
  }
  {
    const inputStyle = await page.evaluate(() => {
      const el = document.getElementById('photo-input');
      const cs = getComputedStyle(el);
      return { display: cs.display, accept: el.getAttribute('accept'), hidden: el.hasAttribute('hidden') };
    });
    check(inputStyle.display !== 'none' && !inputStyle.hidden, 'photo input stays in the layout for iOS file-picker activation', JSON.stringify(inputStyle));
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 4000 }), tap('.photo-slot[data-action="pick-photo"]')]);
    await chooser.setFiles(photoPath);
    await page.waitForSelector('.photo-preview', { timeout: 5000 });
    const isBtn = await page.evaluate(() => document.querySelector('.photo-slot[data-action="choose-another"]').tagName);
    check(isBtn === 'BUTTON', 'filled photo slot is a real button (iOS click synthesis)', isBtn);
    const [chooser2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 4000 }), tap('.photo-slot[data-action="choose-another"]')]);
    await chooser2.setFiles(photoPath);
    await sleep(250);
    const before = apiLog.length;
    await tap('#photo-btn');
    await page.waitForFunction(() => {
      const n = document.getElementById('photo-note');
      return n && (n.textContent.includes('Showing on the wall') || n.textContent.includes("Saved on the projector") || n.dataset.tone === 'bad');
    }, null, { timeout: 10000 });
    await sleep(200);
    const news = await waitApi(before, 8000);
    const up = news.find((r) => r.path === '/api/upload' && r.status === 200);
    const t = await toastText();
    const note = await page.locator('#photo-note').textContent();
    const tone = await page.locator('#photo-note').getAttribute('data-tone');
    check(!!up, 'photo upload sends POST /api/upload (JPEG)', 'got ' + JSON.stringify(news.map((r) => r.path + ':' + r.status)));
    check(tone !== 'bad' && note.includes('Showing on the wall'), 'upload reports the photo is showing', note);
    check(t.show && (t.text === 'On the wall now' || t.text === 'Saved on the projector'), 'photo upload confirms on the phone', JSON.stringify(t));
    const st = await waitState((d) => d.launcher && d.launcher.remoteOverlay === 'photo', 4000);
    check(!!st, 'launcher reports remoteOverlay=photo when the photo lands');
    if (preview) {
      const ms = await mockState();
      check(ms.uploads.length === 1, 'mock projector stored the uploaded JPEG');
      const show = ms.commands.filter((c) => c.type === 'showPhoto').pop();
      check(!!show && /^http:\/\/127\.0\.0\.1:\d+\/api\/wall\/[a-z0-9-]+\.jpg\?t=/.test(show.url || ''), 'upload dispatches the absolute loopback showPhoto URL', JSON.stringify(show));
    }
    const b2 = apiLog.length;
    await tap('.plate-btn[data-cmd="back"]');
    await sleep(200);
    await waitApi(b2);
    const st2 = await waitState((d) => d.launcher && d.launcher.remoteOverlay === null, 4000);
    check(!!st2, 'plane Back dismisses the photo');
  }

  // ---------------------------------------------------------------- look tab
  console.log('▸ look tab');
  await tap('.tab[data-tab="look"]');
  await sleep(180);
  {
    const themes = await page.$$eval('.theme', (els) => els.map((e) => ({ id: e.dataset.theme, name: e.querySelector('.theme-name')?.textContent || '', pressed: e.getAttribute('aria-pressed') })));
    check(themes.length === 3, 'three theme cards render');
    const current = themes.find((t) => t.pressed === 'true');
    check(!!current, 'one theme card is marked In use');
    for (const th of themes) {
      if (current && th.id === current.id) continue;
      const before = apiLog.length;
      await tap(`.theme[data-theme="${th.id}"]`);
      await sleep(220);
      const news = await waitApi(before);
      check(news.some((r) => r.body?.type === 'setTheme' && r.body?.id === th.id && r.status === 200), `theme ${th.name} sends setTheme ${th.id}`);
      let pressed = 'false';
      for (let k = 0; k < 20; k++) {
        pressed = await page.locator(`.theme[data-theme="${th.id}"]`).getAttribute('aria-pressed');
        if (pressed === 'true') break;
        await sleep(80);
      }
      check(pressed === 'true', `theme ${th.name} becomes In use`);
      const st = await waitState((d) => d.launcher && d.launcher.theme === th.id, 4000);
      check(!!st, `launcher reports theme ${th.id}`);
    }
    const before = apiLog.length;
    await tap(`.theme[data-theme="${startTheme}"]`);
    await sleep(200);
    await waitApi(before);
    const st = await waitState((d) => d.launcher && d.launcher.theme === startTheme, 4000);
    check(!!st, `restores original theme ${startTheme}`);
  }
  {
    const checked = () => page.locator('.switch-row').getAttribute('aria-checked');
    if ((await checked()) === 'true') {
      const before = apiLog.length;
      await tap('.switch-row');
      await sleep(200);
      await waitApi(before);
      await waitState((d) => d.launcher && d.launcher.route === 'home', 4000);
    }
    const before = apiLog.length;
    await tap('.switch-row');
    await sleep(220);
    const news = await waitApi(before);
    const t = await toastText();
    check(news.some((r) => r.body?.type === 'openAmbient' && r.status === 200), 'ambient toggle on sends openAmbient');
    check((await checked()) === 'true', 'ambient toggle shows On immediately');
    check(t.show && t.text === 'Ambient mode on', 'ambient on confirms on the phone', JSON.stringify(t));
    const stOn = await waitState((d) => d.launcher && d.launcher.route === 'ambient', 4000);
    check(!!stOn, 'launcher reports ambient route');
    const b2 = apiLog.length;
    await tap('.switch-row');
    await sleep(220);
    const n2 = await waitApi(b2);
    const t2 = await toastText();
    check(n2.some((r) => r.body?.type === 'home' && r.status === 200), 'ambient toggle off sends home');
    check((await checked()) === 'false', 'ambient toggle shows Off immediately');
    check(t2.show && t2.text === 'Ambient mode off', 'ambient off confirms on the phone', JSON.stringify(t2));
    const stOff = await waitState((d) => d.launcher && d.launcher.route === 'home', 4000);
    check(!!stOff, 'launcher reports home route');
  }

  // ---------------------------------------------------------------- power controls
  console.log('▸ power');
  await tap('.tab[data-tab="home"]');
  await sleep(180);
  {
    const st0 = await apiState();
    const p0 = st0.data?.power || null;
    check(!!p0 && typeof p0.state === 'string', 'state API reports live power state', JSON.stringify(p0));
    if (p0 && p0.state === 'asleep') {
      const before = apiLog.length;
      await tap('#plane-keys [data-action="power-on"]');
      await sleep(isLive ? 900 : 250);
      await waitApi(before);
      await waitState((d) => d.power && d.power.state === 'awake', 15000);
    }
    const rows = await page.$$eval('#power-sec [data-action]', (els) =>
      els.map((e) => ({ action: e.dataset.action, label: (e.querySelector('.row-label') || {}).textContent || '', meta: (e.querySelector('.row-meta') || {}).textContent || '' }))
    );
    check(rows.some((r) => r.action === 'power-shutoff' && r.label === 'Shut off' && r.meta === 'Standby'), 'Power section shows Shut off (Standby)', JSON.stringify(rows));
    check(rows.some((r) => r.action === 'power-on' && r.label === 'Power on' && r.meta === 'Already on'), 'Power section shows Power on (Already on) while awake', JSON.stringify(rows));
    {
      const before = apiLog.length;
      await tap('#power-sec [data-action="power-on"]');
      await sleep(220);
      const t = await toastText();
      check(apiLog.length === before, 'Power on while awake sends no command');
      check(t.show && t.text === 'The projector is already on.', 'Power on while awake explains it is already on', JSON.stringify(t));
    }
    {
      const before = apiLog.length;
      await tap('#power-sec [data-action="power-shutoff"]');
      await sleep(220);
      check(await page.locator('.power-confirm').isVisible(), 'Shut off opens a confirm step before any command');
      check(apiLog.length === before, 'Shut off does not send a command before confirming');
      const btns = await page.$$eval('.power-confirm button', (els) => els.map((e) => ({ action: e.dataset.action, label: e.textContent.trim() })));
      check(btns.some((b) => b.action === 'power-cancel' && b.label === 'Cancel'), 'confirm offers Cancel', JSON.stringify(btns));
      await tap('.power-confirm [data-action="power-cancel"]');
      await sleep(200);
      check(apiLog.length === before, 'Cancel sends no power command');
      check((await page.locator('#power-sec [data-action="power-shutoff"]').count()) === 1, 'Cancel returns to the Power rows');
    }
    if (!isLive || allowPower) {
      const before = apiLog.length;
      await tap('#power-sec [data-action="power-shutoff"]');
      await sleep(180);
      await tap('.power-confirm [data-action="power-confirm-off"]');
      await sleep(220);
      const news = await waitApi(before, 6000);
      const off = news.find((r) => r.path === '/api/command' && r.body?.type === 'powerOff' && r.status === 200);
      check(!!off, 'confirming Shut off sends {type:powerOff}', JSON.stringify(news.map((r) => r.body)));
      const asleepState = await waitState((d) => d.power && d.power.state === 'asleep', isLive ? 12000 : 5000);
      check(!!asleepState, 'projector reports asleep after Shut off');
      await sleep(400);
      const plane = {
        net: await page.textContent('#plane-net'),
        route: await page.textContent('#plane-route'),
        wakeVisible: await page.locator('#plane-keys [data-action="power-on"]').isVisible().catch(() => false),
      };
      check(plane.net === 'Asleep' && plane.route === 'Asleep', 'phone plane shows Asleep', JSON.stringify(plane));
      check(plane.wakeVisible, 'phone plane shows a Wake key while asleep');
      const asleepRows = await page.$$eval('#power-sec [data-action]', (els) =>
        els.map((e) => ({ action: e.dataset.action, meta: (e.querySelector('.row-meta') || {}).textContent || '' }))
      );
      check(asleepRows.some((r) => r.action === 'power-on' && r.meta === 'Wake'), 'Power section shows Power on (Wake) while asleep', JSON.stringify(asleepRows));
      const b2 = apiLog.length;
      await tap('#plane-keys [data-action="power-on"]');
      await sleep(250);
      const n2 = await waitApi(b2, 6000);
      const on = n2.find((r) => r.path === '/api/command' && r.body?.type === 'powerOn' && r.status === 200);
      check(!!on, 'plane Wake sends {type:powerOn}', JSON.stringify(n2.map((r) => r.body)));
      const awakeState = await waitState((d) => d.power && d.power.state === 'awake', isLive ? 15000 : 5000);
      check(!!awakeState, 'projector reports awake after Power on');
      await sleep(600);
      check((await page.textContent('#plane-net')) === 'Online', 'phone plane returns to Online after wake');
      if (preview) {
        const ms = await mockState();
        const offCmd = ms.commands.filter((c) => c.type === 'powerOff').pop();
        const onCmd = ms.commands.filter((c) => c.type === 'powerOn').pop();
        check(!!offCmd && !!onCmd, 'mock projector received powerOff then powerOn');
      }
    } else {
      check(true, 'live power round trip skipped (pass --allow-power to run it)');
    }
  }

  // Bring the projector back to Home for the end state.
  {
    const before = apiLog.length;
    await tap('.tab[data-tab="home"]').catch(() => {});
    await tap('#plane-keys [data-cmd="home"]');
    await sleep(220);
    await waitApi(before);
  }

  console.log('▸ feedback sanity (main flow)');
  check(pageErrors.length === 0, 'main flow: no page errors or console errors', pageErrors.join(' | '));
  check(failedRequests.length === 0, 'main flow: no failed network requests', failedRequests.join(' | '));

  // ---------------------------------------------------------------- preview-only: missing favorites + retry states
  if (preview) {
    console.log('▸ missing favorites scenario');
    const st0 = await mockState();
    const originalFavApps = st0.launcher.favoriteApps;
    const missing = originalFavApps.map((f) =>
      f.label === 'Prime Video' || f.label === 'Disney+' || f.label === 'Spotify' || f.label === 'Plex' ? { ...f, installed: false } : f
    );
    await mock({ launcher: { favoriteApps: missing, route: 'home', remoteOverlay: null } });
    await gotoFresh();
    const rows2 = await homeRows();
    const favs2 = rows2.filter((r) => r.cmd === 'openApp' || r.action === 'missing-app');
    const summary2 = favs2.map((r) => `${r.label}:${r.meta === 'Not installed' ? 'Not installed' : 'installed'}`);
    check(
      summary2.join('|') ===
        'YouTube:installed|Netflix:installed|Prime Video:Not installed|Disney+:Not installed|Spotify:Not installed|Plex:Not installed',
      'missing catalog favorites render real labels and Not installed (' + summary2.join(', ') + ')'
    );
    let missingTested = 0;
    for (let i = 0; i < rows2.length; i++) {
      const r = rows2[i];
      if (r.action !== 'missing-app') continue;
      missingTested++;
      const before = apiLog.length;
      await tap(`#content .row >> nth=${i}`);
      await sleep(200);
      const t = await toastText();
      check(apiLog.length === before, `missing "${r.label}" sends no request`);
      check(t.show && t.text === `${r.label} isn't installed on the projector.`, `missing "${r.label}" explains on tap`, JSON.stringify(t));
    }
    check(missingTested === 4, 'all four uninstalled favorites were tested (' + missingTested + ')');
    await mock({ launcher: { favoriteApps: originalFavApps, route: 'home', remoteOverlay: null } });

    console.log('▸ offline / retry / invalid-link states');
    await mock({ online: false });
    await gotoFresh().catch(() => {});
    await page.waitForSelector('.state-title', { timeout: 12000 });
    check((await page.textContent('.state-title')) === 'Projector offline', 'fresh load while offline shows Projector offline');
    await mock({ online: true });
    await tap('[data-action="retry"]');
    await page.waitForSelector('.plane-route', { timeout: 10000 });
    check((await page.textContent('#plane-route')) === 'Home', 'Try again connects when the projector returns');

    // Banner Retry while the last known state is still on screen.
    const p2 = await ctx.newPage();
    await p2.goto(url, { waitUntil: 'domcontentloaded' });
    await p2.waitForSelector('.plane-route', { timeout: 10000 });
    await mock({ online: false });
    await p2.waitForSelector('.banner', { timeout: 12000 });
    let p2Req = 0;
    p2.on('request', (r) => {
      try {
        const u = new URL(r.url());
        if (u.origin === origin && u.pathname === '/api/state') p2Req++;
      } catch {}
    });
    const before2Api = apiLog.length;
    const p2Before = p2Req;
    await p2.locator('.banner [data-action="retry"]').tap();
    await sleep(400);
    check(apiLog.length === before2Api, 'banner Retry sends no command');
    check(p2Req > p2Before, 'banner Retry is tappable and re-fetches /api/state');
    await mock({ online: true });
    await p2.locator('.banner [data-action="retry"]').tap().catch(() => {});
    await p2.waitForFunction(() => !document.querySelector('.banner'), null, { timeout: 9000 }).catch(() => {});
    check(!(await p2.locator('.banner').count()), 'banner Retry recovers Online');
    await p2.close();

    await mock({ rejectAuth: true });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.state-title', { timeout: 10000 });
    check((await page.textContent('.state-title')) === 'This link is no longer valid', 'rejected token shows This link is no longer valid');
    await mock({ rejectAuth: false });
    await tap('[data-action="retry"]');
    await page.waitForSelector('.plane-route', { timeout: 10000 });
    check((await page.textContent('#plane-route')) === 'Home', 'Try again recovers after the token is accepted again');
  }

  // ---------------------------------------------------------------- final sanity
  console.log('▸ final sanity');
  const badStatuses = apiLog.filter((r) => r.status !== null && r.status >= 400);
  check(badStatuses.length === 0, 'no 4xx/5xx API responses', JSON.stringify(badStatuses.slice(0, 5)));
  if (isLive) {
    const finalState = await waitState((d) => d.launcher && d.launcher.route === 'home', 5000);
    check(!!finalState, 'projector ends on Home');
    const themeState = await waitState((d) => d.launcher && d.launcher.theme === startTheme, 4000);
    check(!!themeState, 'projector ends on the original theme (' + startTheme + ')');
  }
  const summary = {
    target: isLive ? origin : 'preview',
    at: new Date().toISOString(),
    total: results.length,
    passed: results.filter((r) => r.pass).length,
    failed: failures.length,
    commandsSent: apiLog.filter((r) => r.path === '/api/command').length,
    uploadsSent: apiLog.filter((r) => r.path === '/api/upload').length,
    results,
  };
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, isLive ? 'remote-button-audit-live.json' : 'remote-button-audit-preview.json');
    writeFileSync(file, JSON.stringify(summary, null, 2));
    console.log('\nWrote ' + file);
  }
  console.log(`\n${summary.passed}/${summary.total} checks passed — ${summary.commandsSent} commands, ${summary.uploadsSent} uploads.`);
  if (failures.length) {
    console.error('\nFailed:\n - ' + failures.join('\n - '));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  if (preview) await preview.close();
}
