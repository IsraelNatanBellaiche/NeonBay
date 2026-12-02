// Build the human viewer and take QA screenshots: node tools/human_view.mjs [outdir]
import * as esbuild from 'esbuild';
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/hv';
fs.mkdirSync(out, { recursive: true });
const r = await esbuild.build({ entryPoints: ['tools/human_entry.js'], bundle: true, format: 'iife', write: false });
fs.writeFileSync(out + '/index.html', `<!doctype html><html><body><script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script></body></html>`);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const shots = (process.argv[3] || 'line,face:0,face:1,face3:2,face:4,hand:0,body:1,back:1,line@walk').split(',');
for (const s of shots) {
  const [v0, pose] = s.split('@'); const [view, i] = v0.split(':');
  const page = await browser.newPage({ viewport: { width: view === 'line' ? 1400 : 800, height: view === 'line' ? 700 : 600 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`file://${out}/index.html?view=${view}&i=${i || 0}${pose ? '&pose=' + pose : ''}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  const info = await page.evaluate(() => window.__info);
  await page.screenshot({ path: `${out}/${s.replace(/[:@]/g, '_')}.png` });
  console.log(s, JSON.stringify(info), errs.length ? errs.slice(0, 3) : '');
  await page.close();
}
await browser.close();
