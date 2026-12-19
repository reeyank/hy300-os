#!/usr/bin/env node
/**
 * Renders the 180x180 iPhone Home Screen icon for HY300 Remote:
 * a flat Signal square with a lamp "H" in Throw Display (same mark language as the launcher icon).
 * Writes src/features/remote/web/apple-touch-icon.png, which build-web.mjs inlines as a data URI.
 *
 *   node toolkit/remote/make-icon.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = await import('playwright-core');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const font = readFileSync(path.join(root, 'src/design/fonts/throw-display-latin-wght.woff2')).toString('base64');
const out = path.join(root, 'src/features/remote/web/apple-touch-icon.png');

const html = `<!doctype html>
<html><head><meta charset="utf-8" /><style>
@font-face { font-family: 'Throw Display'; font-weight: 300 700; src: url(data:font/woff2;base64,${font}) format('woff2'); }
html, body { margin: 0; padding: 0; background: #1d2ebd; }
.icon { width: 180px; height: 180px; display: grid; place-items: center; background: #1d2ebd; }
.h { font-family: 'Throw Display'; font-weight: 600; font-size: 136px; line-height: 1; letter-spacing: -0.02em; color: #f0e9dd; transform: translateY(-3px); }
</style></head><body><div class="icon"><span class="h">H</span></div></body></html>`;

const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
try {
  const page = await browser.newPage({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out, omitBackground: false });
} finally {
  await browser.close();
}
console.log(`HY300 Remote icon → ${path.relative(root, out)} (${readFileSync(out).length} bytes)`);
