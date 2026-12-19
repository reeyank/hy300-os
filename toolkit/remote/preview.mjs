#!/usr/bin/env node
/**
 * Local preview server for the HY300 Remote page — mirrors the projector's HTTP server (same routes, same token
 * check, same CSP) with a mock projector behind it, so the page can be exercised in a desktop browser or by the
 * screenshot script. The real server is android/.../RemoteServer.kt; this is only a dev harness.
 *
 *   node toolkit/remote/preview.mjs [--port 8791] [--token previewtoken0000000000000000000000]
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ASSET = path.join(root, 'android/app/src/main/assets/remote/index.html');
const SAMPLE_PHOTO = process.env.REMOTE_SAMPLE_PHOTO || path.join(root, 'src/features/remote/web/apple-touch-icon.png');
const FALLBACK_PHOTO = path.join(root, 'src/features/remote/web/apple-touch-icon.png');
const imageType = (file) => (/\.jpe?g$/i.test(file) ? 'image/jpeg' : /\.webp$/i.test(file) ? 'image/webp' : 'image/png');

const PREVIEW_TOKEN = 'previewtoken0000000000000000000000';
const CSP =
  "default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; font-src 'self' data:";

const MOCK_APPS = [
  { pkg: 'com.google.android.youtube.tv', label: 'YouTube', isSystem: false, isTv: true },
  { pkg: 'com.netflix.ninja', label: 'Netflix', isSystem: false, isTv: true },
  { pkg: 'com.amazon.amazonvideo.livingroom', label: 'Prime Video', isSystem: false, isTv: true },
  { pkg: 'com.disney.disneyplus', label: 'Disney+', isSystem: false, isTv: true },
  { pkg: 'com.spotify.tv.android', label: 'Spotify', isSystem: false, isTv: true },
  { pkg: 'com.plexapp.android', label: 'Plex', isSystem: false, isTv: true },
  { pkg: 'org.xbmc.kodi', label: 'Kodi', isSystem: false, isTv: true },
  { pkg: 'com.htc.samescreen', label: 'ScreenCast', isSystem: true, isTv: true },
  { pkg: 'com.android.chrome', label: 'Chrome', isSystem: false, isTv: false },
  { pkg: 'com.android.tv.settings', label: 'Settings', isSystem: true, isTv: true },
  { pkg: 'com.softwinner.TvdFileManager', label: 'File Manager', isSystem: true, isTv: true },
  { pkg: 'com.android.vending', label: 'Google Play Store', isSystem: true, isTv: true },
  { pkg: 'com.android.documentsui', label: 'Files', isSystem: true, isTv: false },
  { pkg: 'com.android.deskclock', label: 'Clock', isSystem: true, isTv: false },
];

export function defaultMock() {
  const now = Date.now();
  return {
    online: true,
    port: 8787,
    addresses: [
      { ip: '100.64.0.12', kind: 'tailscale', iface: 'tun0' },
      { ip: '192.168.1.48', kind: 'wifi', iface: 'wlan0' },
    ],
    device: {
      model: 'HY300 Pro',
      manufacturer: 'Magcubic',
      sdk: 34,
      release: '14',
      appVersion: '0.6.1',
      displayWidth: 1280,
      displayHeight: 720,
    },
    apps: MOCK_APPS,
    launcher: {
      theme: 'aurora',
      themeName: 'Signal',
      themeTagline: 'Projector blue on black',
      route: 'home',
      routeParams: {},
      overlay: null,
      deviceName: "HY300 Projector",
      name: 'Friend',
      favorites: [
        'com.google.android.youtube.tv',
        'com.netflix.ninja',
        'com.amazon.amazonvideo.livingroom',
        'com.disney.disneyplus',
        'com.spotify.tv.android',
        'com.plexapp.android',
      ],
      favoriteApps: [
        { id: 'com.google.android.youtube.tv', pkg: 'com.google.android.youtube.tv', label: 'YouTube', installed: true },
        { id: 'com.netflix.ninja', pkg: 'com.netflix.ninja', label: 'Netflix', installed: true },
        { id: 'com.amazon.amazonvideo.livingroom', pkg: 'com.amazon.amazonvideo.livingroom', label: 'Prime Video', installed: true },
        { id: 'com.disney.disneyplus', pkg: 'com.disney.disneyplus', label: 'Disney+', installed: true },
        { id: 'com.spotify.tv.android', pkg: 'com.spotify.tv.android', label: 'Spotify', installed: true },
        { id: 'com.plexapp.android', pkg: 'com.plexapp.android', label: 'Plex', installed: true },
      ],
      remoteOverlay: null,
      recents: [
        { id: 'com.google.android.youtube.tv', at: now - 12 * 60 * 1000 },
        { id: 'com.netflix.ninja', at: now - 26 * 60 * 60 * 1000 },
      ],
      ambientStyle: 'clock',
      screensaverMinutes: 10,
      clock24h: false,
      reducedMotion: false,
      pageActive: true,
      status: { brightness: 0.8, volume: 9, volumeMax: 15, muted: false, connected: true, networkType: 'wifi', ssid: 'Home-5G', ip: '192.168.1.48' },
      updatedAt: now,
    },
    power: { state: 'awake', awake: true, canShutOff: true, canWake: true, method: 'standby', canWrite: true, writeRequestable: false },
    commands: [],
    uploads: new Map(),
    rejectAuth: false,
  };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > limit) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function startPreview({ port = 0, token = PREVIEW_TOKEN, mock } = {}) {
  const state = mock ?? defaultMock();
  if (!state.uploads) state.uploads = new Map();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    const send = (status, type, body, headers = {}) => {
      res.writeHead(status, {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        ...headers,
      });
      res.end(body);
    };
    const json = (status, payload, headers = {}) => send(status, 'application/json; charset=utf-8', JSON.stringify(payload), { 'Cache-Control': 'no-store', ...headers });

    // Dev harness control plane (not present on the projector).
    if (p === '/__mock') {
      if (req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req, 65536)).toString('utf8'));
          if (body.online !== undefined) state.online = body.online;
          if (body.launcher) Object.assign(state.launcher, body.launcher);
          if (body.apps) state.apps = body.apps;
          if (body.resetCommands) state.commands.length = 0;
          if (body.resetUploads) state.uploads.clear();
          if (body.rejectAuth !== undefined) state.rejectAuth = body.rejectAuth;
          if (body.theme) {
            const names = { aurora: ['Signal', 'Projector blue on black'], ember: ['Tungsten', 'Warm light for late nights'], mono: ['Daylight', 'No color, only light'] };
            state.launcher.theme = body.theme;
            state.launcher.themeName = names[body.theme][0];
            state.launcher.themeTagline = names[body.theme][1];
          }
          if (body.addresses) state.addresses = body.addresses;
          if (body.power) {
            Object.assign(state.power, body.power);
            state.power.awake = state.power.state !== 'asleep';
          }
          return json(200, { ok: true });
        } catch (e) {
          return json(400, { ok: false, error: 'bad mock body' });
        }
      }
      return json(200, {
        ok: true,
        online: state.online,
        commands: state.commands,
        uploads: [...state.uploads.keys()],
        launcher: state.launcher,
        power: state.power,
      });
    }
    if (p === '/__sample.png') {
      const file = existsSync(SAMPLE_PHOTO) ? SAMPLE_PHOTO : FALLBACK_PHOTO;
      return send(200, imageType(file), readFileSync(file));
    }

    if (p.startsWith('/api/') && state.rejectAuth) {
      return json(401, { ok: false, error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
    }

    // Auth (same rule as RemoteServer).
    const auth = req.headers.authorization || '';
    const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : null;
    const provided = bearer || url.searchParams.get('t');
    if (provided !== token) {
      return json(401, { ok: false, error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
    }

    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      if (!existsSync(ASSET)) return json(500, { ok: false, error: 'remote asset missing — run node toolkit/remote/build-web.mjs' });
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': CSP,
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.end(readFileSync(ASSET));
    }

    if (req.method === 'GET' && p === '/api/state') {
      if (!state.online) return res.destroy();
      return json(200, {
        ok: true,
        port: state.port,
        running: true,
        foreground: state.power.state !== 'asleep',
        power: state.power,
        time: Date.now(),
        device: state.device,
        addresses: state.addresses,
        urls: state.addresses.map((a) => `http://${a.ip}:${state.port}/?t=${token}`),
        apps: state.apps,
        launcher: state.launcher,
      });
    }

    if (req.method === 'POST' && p === '/api/command') {
      if (!state.online) return res.destroy();
      let body;
      try {
        body = JSON.parse((await readBody(req, 65536)).toString('utf8'));
      } catch {
        return json(400, { ok: false, error: 'body must be JSON' });
      }
      const allowed = ['launchApp', 'openUrl', 'setTheme', 'navigate', 'openAmbient', 'home', 'back', 'announce', 'showPhoto', 'setBrightness', 'setVolume', 'getState', 'dismiss', 'powerOff', 'powerOn'];
      if (!body || !allowed.includes(body.type)) return json(400, { ok: false, error: 'unknown command' });
      state.commands.push(body);
      if (body.type === 'powerOff') {
        if (state.power.canShutOff === false) return json(200, { ok: false, reason: 'no-write', error: "Power control isn't set up yet." });
        state.power.state = 'asleep';
        state.power.awake = false;
        return json(200, { ok: true, type: 'powerOff' });
      }
      if (body.type === 'powerOn') {
        state.power.state = 'awake';
        state.power.awake = true;
        return json(200, { ok: true, type: 'powerOn' });
      }
      if (body.type === 'setTheme') {
        const names = { aurora: ['Signal', 'Projector blue on black'], ember: ['Tungsten', 'Warm light for late nights'], mono: ['Daylight', 'No color, only light'] };
        state.launcher.theme = body.id;
        state.launcher.themeName = names[body.id][0];
        state.launcher.themeTagline = names[body.id][1];
      }
      if (body.type === 'navigate') state.launcher.route = body.route;
      if (body.type === 'home') state.launcher.route = 'home';
      if (body.type === 'openAmbient') state.launcher.route = 'ambient';
      if (body.type === 'launchApp') state.launcher.recents.unshift({ id: body.pkg, at: Date.now() });
      if (body.type === 'showPhoto') {
        state.launcher.overlay = 'photo';
        state.launcher.remoteOverlay = 'photo';
      }
      if (body.type === 'announce') {
        state.launcher.overlay = 'announce';
        state.launcher.remoteOverlay = 'announce';
      }
      if (body.type === 'dismiss') {
        state.launcher.overlay = null;
        state.launcher.remoteOverlay = null;
      }
      if (['home', 'navigate', 'openAmbient', 'launchApp', 'back'].includes(body.type)) {
        state.launcher.overlay = null;
        state.launcher.remoteOverlay = null;
      }
      return json(200, { ok: true, type: body.type });
    }

    if (req.method === 'POST' && p === '/api/upload') {
      if (!state.online) return res.destroy();
      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(ctype)) return json(415, { ok: false, error: 'send a JPEG, PNG or WebP image' });
      let body;
      try {
        body = await readBody(req, 12 * 1024 * 1024);
      } catch {
        return json(413, { ok: false, error: 'photo is larger than 12 MB' });
      }
      const isJpeg = body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
      const isPng = body.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const isWebp = body.slice(0, 4).toString('ascii') === 'RIFF' && body.slice(8, 12).toString('ascii') === 'WEBP';
      if (!isJpeg && !isPng && !isWebp) return json(415, { ok: false, error: 'that file is not a JPEG, PNG or WebP image' });
      const id = 'mock-' + Date.now().toString(36);
      const ext = isJpeg ? 'jpg' : isPng ? 'png' : 'webp';
      state.uploads.set(id + '.' + ext, { bytes: body, type: ctype });
      const loop = `http://127.0.0.1:${server.address().port}`;
      state.commands.push({ type: 'showPhoto', id, url: `${loop}/api/wall/${id}.${ext}?t=${token}` });
      state.launcher.overlay = 'photo';
      state.launcher.remoteOverlay = 'photo';
      return json(200, { ok: true, url: `/api/wall/${id}`, id, ext, size: body.length, absoluteUrl: `${loop}/api/wall/${id}.${ext}?t=${token}`, shown: true });
    }

    if (req.method === 'GET' && p.startsWith('/api/wall/')) {
      if (!state.online) return res.destroy();
      const id = p.slice('/api/wall/'.length);
      if (id === 'sample' || id === 'sample.png') {
        const file = existsSync(SAMPLE_PHOTO) ? SAMPLE_PHOTO : FALLBACK_PHOTO;
        return send(200, imageType(file), readFileSync(file), { 'Cache-Control': 'private, max-age=31536000, immutable', ETag: '"sample"' });
      }
      const entry = state.uploads.get(id) || state.uploads.get([...state.uploads.keys()].find((k) => k.startsWith(id + '.')));
      if (!entry) return json(404, { ok: false, error: 'photo not found' });
      return send(200, entry.type, entry.bytes, { 'Cache-Control': 'private, max-age=31536000, immutable', ETag: `"${id}"` });
    }

    return json(404, { ok: false, error: 'not found' });
  });

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const actualPort = server.address().port;
  return {
    server,
    port: actualPort,
    token,
    mock: state,
    url: `http://127.0.0.1:${actualPort}/?t=${token}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (k, d) => {
    const i = args.indexOf('--' + k);
    return i >= 0 ? args[i + 1] : d;
  };
  if (!existsSync(ASSET)) {
    console.error('No built page at ' + ASSET + ' — run node toolkit/remote/build-web.mjs first.');
    process.exit(1);
  }
  const port = Number(opt('port', 8791));
  const token = opt('token', PREVIEW_TOKEN);
  const p = await startPreview({ port, token });
  console.log(`HY300 Remote preview: ${p.url}`);
  console.log('  mock control: POST /__mock {"online":false} | {"launcher":{"route":"ambient"}} …');
}
