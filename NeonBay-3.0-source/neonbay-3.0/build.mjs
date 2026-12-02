// Build: bundle src/main.js with esbuild, inline JS + CSS + fonts into a single HTML file.
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const root = path.dirname(new URL(import.meta.url).pathname);
const dev = process.argv.includes('--dev');

const result = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: !dev,
  write: false,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
});
let js = result.outputFiles[0].text;
js = js.replace(/<\/script/gi, '<\\/script');

const fontDir = path.join(root, 'node_modules/@fontsource/rubik/files');
const fontFaces = [];
for (const w of [400, 700, 900]) {
  for (const sub of ['hebrew', 'latin']) {
    const f = path.join(fontDir, `rubik-${sub}-${w}-normal.woff2`);
    const b64 = fs.readFileSync(f).toString('base64');
    const range = sub === 'hebrew'
      ? 'U+0307-0308, U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F'
      : 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
    fontFaces.push(`@font-face{font-family:'Rubik';font-style:normal;font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${range};}`);
  }
}
const css = fontFaces.join('\n') + '\n' + fs.readFileSync(path.join(root, 'src/style.css'), 'utf8');
const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
let html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
// author photo (inline data URI)
const authorPath = path.join(root, 'assets/author.jpg');
if (fs.existsSync(authorPath)) {
  const uri = 'data:image/jpeg;base64,' + fs.readFileSync(authorPath).toString('base64');
  html = html.split('__AUTHOR_IMG__').join(uri);
}
// v3 human assets (MakeHuman CC0 bodies, CMU motion capture): one binary bundle, embedded as base64 text that the
// game decodes at boot (works from file:// and inside sandboxed frames, no extra requests)
const humansPath = path.join(root, 'src/assets/humans.bin');
if (fs.existsSync(humansPath) && !process.argv.includes('--no-humans')) {
  // deflate first: meshopt geometry squeezes to ~70% (the page shrinks by ~6 MB); the browser inflates it with
  // DecompressionStream (no stream support -> the classic procedural people are used)
  const zlib = await import('zlib');
  const b64 = zlib.deflateSync(fs.readFileSync(humansPath), { level: 9 }).toString('base64');
  html = html.replace('</body>', () => `<script type="application/octet-stream" id="nb-humans" data-enc="deflate">${b64}</script>\n</body>`);
}
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist/neon-bay.html');
fs.writeFileSync(out, html);
console.log(`built ${out} (${(html.length / 1024).toFixed(0)} KB)`);
