// Batch mesh simplifier for the human asset pipeline (meshoptimizer, MIT).
// usage: node simplify.mjs jobs.bin out.bin
// jobs.bin: u32 count, then per job: u32 nV, u32 nI, u32 aStride, f32 ratio, f32 maxError, u32 flags,
//   f32 pos[nV*3], f32 attr[nV*aStride], f32 weights[aStride], u8 lock[nV] (padded to 4), u32 idx[nI]
// out.bin: per job: u32 nOut, f32 error, u32 idx[nOut]
import fs from 'fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready;
const [inp, out] = process.argv.slice(2);
const b = fs.readFileSync(inp); const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
let o = 0; const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v; }, f32 = () => { const v = dv.getFloat32(o, true); o += 4; return v; };
const arrF = (n) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f32(); return a; };
const n = u32(); const res = [];
for (let k = 0; k < n; k++) {
  const nV = u32(), nI = u32(), aS = u32(), ratio = f32(), maxErr = f32(), flags = u32();
  const pos = arrF(nV * 3), attr = arrF(nV * aS), w = arrF(aS);
  const lock = new Uint8Array(nV); for (let i = 0; i < nV; i++) lock[i] = b[o + i]; o += (nV + 3) & ~3;
  const idx = new Uint32Array(nI); for (let i = 0; i < nI; i++) idx[i] = u32();
  const fl = []; if (flags & 1) fl.push('LockBorder'); if (flags & 2) fl.push('Prune'); if (flags & 4) fl.push('Permissive');
  const target = Math.max(3, Math.floor((nI * ratio) / 3) * 3);
  let r, e;
  if (aS) [r, e] = S.simplifyWithAttributes(idx, pos, 3, attr, aS, Array.from(w), lock, target, maxErr, fl);
  else [r, e] = S.simplify(idx, pos, 3, target, maxErr, fl);
  // when the attribute-aware pass stalls far above the target (many UV seams), fall back to sloppy on that part
  if (r.length > target * 1.5 && (flags & 8)) { const [r2, e2] = S.simplifySloppy(idx, pos, 3, lock, target, Math.max(maxErr * 4, 0.02)); if (r2.length >= 3 && r2.length < r.length) { r = r2; e = e2; } }
  res.push([r, e]);
}
let size = 0; for (const [r] of res) size += 8 + r.length * 4;
const ob = Buffer.alloc(size); let p = 0;
for (const [r, e] of res) { ob.writeUInt32LE(r.length, p); p += 4; ob.writeFloatLE(e, p); p += 4; for (let i = 0; i < r.length; i++) { ob.writeUInt32LE(r[i], p); p += 4; } }
fs.writeFileSync(out, ob);
