#!/usr/bin/env node
/**
 * Builds the HY300 Remote phone page into one self-contained HTML file bundled in the APK:
 *   src/features/remote/web/{index.html,remote.css,remote.js} + the two Throw fonts
 *   → android/app/src/main/assets/remote/index.html
 * Fonts are inlined as base64 woff2 so the page makes no requests other than its own API.
 *
 *   node toolkit/remote/build-web.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const webDir = path.join(root, 'src/features/remote/web');
const fontsDir = path.join(root, 'src/design/fonts');
const outFile = path.join(root, 'android/app/src/main/assets/remote/index.html');

const dataUri = (file) => 'data:font/woff2;base64,' + readFileSync(path.join(fontsDir, file)).toString('base64');

const iconFile = path.join(webDir, 'apple-touch-icon.png');
const iconUri = 'data:image/png;base64,' + readFileSync(iconFile).toString('base64');

const css = readFileSync(path.join(webDir, 'remote.css'), 'utf8')
  .replace('/*__FONT_DISPLAY__*/', () => dataUri('throw-display-latin-wght.woff2'))
  .replace('/*__FONT_UI__*/', () => dataUri('atkinson-hyperlegible-next-latin-wght.woff2'));
const js = readFileSync(path.join(webDir, 'remote.js'), 'utf8');
const html = readFileSync(path.join(webDir, 'index.html'), 'utf8')
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js)
  .replace('__APPLE_TOUCH_ICON__', () => iconUri);

if (html.includes('__FONT_') || html.includes('__CSS__') || html.includes('__JS__') || html.includes('__APPLE_TOUCH_ICON__')) {
  throw new Error('build-web: placeholder was not replaced');
}
mkdirSync(path.dirname(outFile), { recursive: true });
writeFileSync(outFile, html);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
console.log(`HY300 Remote page → ${path.relative(root, outFile)} (${kb(Buffer.byteLength(html))})`);
console.log(`  css ${kb(css.length)} · js ${kb(js.length)} · fonts and icon inlined`);
