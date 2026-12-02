// Usage: node tools/shot.mjs "<query>" out.png [waitMs] [width] [height]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import path from 'path';
const [, , query = '', out = 'shot.png', wait = '4000', w = '1280', h = '720'] = process.argv;
const file = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../dist/neon-bay.html');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
const t0 = Date.now();
await page.goto('file://' + file + (query ? '?' + query : ''));
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
console.log(logs.join('\n'));
console.log('elapsed', Date.now() - t0, 'ms');
await browser.close();
