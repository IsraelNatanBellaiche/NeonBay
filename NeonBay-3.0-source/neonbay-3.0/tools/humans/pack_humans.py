# NEON BAY 3.0 - human asset packer.
# Turns ara3d (MakeHuman CC0) character exports into game-ready assets:
#  * shared texture atlas pages (S: skin/eyes/brows/beard, C: clothes + CN: clothes normals, H: hair cards)
#  * per template: HIGH (head with face blend shapes / body skin / clothes / hair), MEDIUM (simplified, no blend
#    shapes) and LOW (one simplified vertex-coloured mesh) levels of detail, all skinned to the template's skeleton
#  * the canonical animation library (reference skeleton + clips, retargeted at run time)
# usage: python3 -I tools/humans/pack_humans.py <exports dir> <roster.json> <anims glb> <out dir>
import sys, os, io, json, hashlib, subprocess, struct, re, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glbio import GLB, Builder, qmul, qinv

EXP, ROSTER, ANIMS, OUT = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
roster = json.load(open(ROSTER))

HEADJ = {'Head', 'HeadTop_End', 'Jaw', 'LeftEye', 'RightEye'}
NPC_TARGETS = ['eyeBlinkLeft', 'eyeBlinkRight', 'eyeWideLeft', 'eyeWideRight', 'eyeSquintLeft', 'eyeSquintRight', 'browDownLeft', 'browDownRight',
               'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'jawOpen', 'mouthSmile', 'mouthFrown', 'mouthPucker', 'mouthStretch',
               'noseSneerLeft', 'noseSneerRight', 'viseme_aa', 'viseme_O', 'viseme_E', 'viseme_PP', 'viseme_FF']
FACE_PARTS = {'Eyes', 'Eyebrows', 'Eyelashes', 'Beard'}
DROP = {'Skin details', 'Teeth', 'Tongue'}

# tint groups (runtime recolour): 0 skin, 1 top, 2 bottom, 3 shoes, 4 hair, 5 eyes, 6 brows/lashes, 7 fixed (metal, glass,
# badges), 8 beard
def part_of(name):
    n = name.lower()
    if name == 'Skin': return 0
    if name == 'Eyes': return 5
    if name == 'Beard': return 8
    if name in ('Eyebrows', 'Eyelashes'): return 6
    if name in ('Hair', 'Braids', 'Hair spikes'): return 4
    if re.search(r'sneaker|shoe|oxford|loafer|heel|flip-flop|sandal|slide|boot|sole|horsebit|laces', n): return 3
    if re.search(r'watch|gold|silver|chain|earring|pearl|buckle|badge|nameplate|lens|glass|frame|button|cross|epaulette|camera|earpiece|headphone|pouch|buckle|metal', n): return 7
    if re.search(r'jean|trouser|pants|shorts|skirt|bottom|bikini bottom|crease|topstitch|apron', n): return 2
    return 1

# ---------------------------------------------------------------- pass 1: read every template, collect textures
class Prim: pass
templates = []
tex = {}  # key -> dict(img=PIL, name, uses: set of (page, tiling))
def tex_key(g, imi):
    im = g.j['images'][imi]; raw, _ = g.view(im['bufferView'])
    k = hashlib.md5(raw).hexdigest()[:12]
    if k not in tex: tex[k] = {'raw': raw, 'name': im.get('name', ''), 'img': None, 'uses': set(), 'avg': None}
    return k

COVER = {}
def composite(skin_k, over_k, fac, opacity=0.6):
    # small overlays (lip lines, a thin moustache shadow: under 1% of the texture) are not worth a skin region of their own
    if over_k not in COVER: COVER[over_k] = float((np.asarray(load_img(over_k))[..., 3] > 8).mean())
    if COVER[over_k] < 0.01: return skin_k
    key = 'c' + hashlib.md5((skin_k + over_k + repr(fac)).encode()).hexdigest()[:11]
    if key not in tex:
        a = load_img(skin_k); b = load_img(over_k).resize(a.size, Image.LANCZOS)
        arr = np.asarray(b).astype(np.float32)
        arr[..., :3] *= np.array(lin2srgb(np.array(fac[:3], np.float32)), np.float32)[None, None, :]
        arr[..., 3] *= opacity
        b = Image.fromarray(np.clip(arr + 0.5, 0, 255).astype(np.uint8), 'RGBA')
        tex[key] = {'raw': None, 'name': 'skin_' + key, 'img': Image.alpha_composite(a, b), 'uses': set(), 'avg': None}
    return key
def srgb2lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lin2srgb(c): return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)
def load_img(k):
    t = tex[k]
    if t['img'] is None: t['img'] = Image.open(io.BytesIO(t['raw'])).convert('RGBA')
    return t['img']

for ent in roster:
    tid = ent['id']; path = os.path.join(EXP, tid + '.glb')
    g = GLB(path); j = g.j
    mesh = j['meshes'][0]; prims = []
    tn = mesh.get('extras', {}).get('targetNames', [])
    # shared vertex data
    a0 = mesh['primitives'][0]['attributes']
    P = g.acc(a0['POSITION']).astype(np.float32); N = g.acc(a0['NORMAL']).astype(np.float32)
    UV = g.acc(a0['TEXCOORD_0']).astype(np.float32); J = g.acc(a0['JOINTS_0']).astype(np.uint16); W = g.acc(a0['WEIGHTS_0']).astype(np.float32)
    targets = {}
    for ti, t in enumerate(mesh['primitives'][0].get('targets', [])):
        if ti < len(tn) and tn[ti] in NPC_TARGETS: targets[tn[ti]] = g.acc(t['POSITION']).astype(np.float32)
    skin = j['skins'][0]; joints = skin['joints']; jnames = [g.names[k] for k in joints]
    headset = np.array([1.0 if n in HEADJ else 0.0 for n in jnames], dtype=np.float32)
    headw = (W * headset[J]).sum(1)
    morph_active = np.zeros(len(P), bool)
    for d in targets.values(): morph_active |= np.abs(d).sum(1) > 1e-6
    overlay = None
    for pr in mesh['primitives']:
        assert pr['attributes']['POSITION'] == a0['POSITION'], 'primitives with separate vertex buffers are not handled'
        mt = j['materials'][pr['material']]; name = mt.get('name', '')
        if name == 'Skin details':
            # stubble, buzz cuts, beard shadows: an alpha layer in the skin's own uv layout -> baked into the skin texture
            pbr = mt.get('pbrMetallicRoughness', {})
            if 'baseColorTexture' in pbr:
                overlay = (tex_key(g, j['textures'][pbr['baseColorTexture']['index']]['source']), pbr.get('baseColorFactor', [1, 1, 1, 1]))
            continue
        if name in DROP: continue
        p = Prim(); p.name = name; p.idx = g.acc(pr['indices'])[:, 0].astype(np.int64)
        pbr = mt.get('pbrMetallicRoughness', {})
        p.color = np.array(pbr.get('baseColorFactor', [1, 1, 1, 1]), dtype=np.float32)
        p.rough = float(pbr.get('roughnessFactor', 1.0)); p.metal = float(pbr.get('metallicFactor', 0.0))
        p.alpha = mt.get('alphaMode', 'OPAQUE'); p.double = bool(mt.get('doubleSided'))
        p.tex = tex_key(g, j['textures'][pbr['baseColorTexture']['index']]['source']) if 'baseColorTexture' in pbr else None
        p.ntex = tex_key(g, j['textures'][mt['normalTexture']['index']]['source']) if 'normalTexture' in mt else None
        used = np.unique(p.idx); uv = UV[used]
        p.tiling = bool(uv.min() < -0.02 or uv.max() > 1.02)
        p.part = part_of(name)
        if name == 'Skin': p.page = 'S'
        elif name in FACE_PARTS: p.page = 'S'
        elif name in ('Hair', 'Hair spikes'): p.page = 'H'
        else: p.page = 'C'
        prims.append(p)
    # the hero's part variants keep only their part: hair meshes, or the head (skin, eyes, brows, lashes, beard)
    if 'part' in ent['tags']:
        kind = [t for t in ent['tags'] if ':' in t][0].split(':')[0]
        prims = [p for p in prims if (p.page == 'H' if kind == 'hair' else p.page == 'S')]
    if overlay:
        for p in prims:
            if p.name == 'Skin' and p.tex: p.tex = composite(p.tex, *overlay)
    for p in prims:
        if p.tex: tex[p.tex]['uses'].add((p.page, p.tiling))
        if p.ntex: tex[p.ntex]['uses'].add(('CN', p.tiling))
    # skeleton
    bones = []
    arm = [i for i, n in enumerate(g.nodes) if n.get('name') == 'Armature'][0]
    order = []
    def walk(i):
        order.append(i)
        for c in g.nodes[i].get('children', []): walk(c)
    walk(arm)
    ibm = g.acc(skin['inverseBindMatrices']).astype(np.float32)
    height = float(P[:, 1].max() - P[:, 1].min())
    hips = g.rest(g.names.index('Hips'))[0]
    templates.append(dict(id=tid, tags=ent['tags'], g=g, P=P, N=N, UV=UV, J=J, W=W, targets=targets, prims=prims, headw=headw,
                          morph=morph_active, order=order, joints=joints, ibm=ibm, height=height, hipsY=float(hips[1])))
    print(f'{tid:16} prims {len(prims):2} verts {len(P):6} targets {len(targets)} h {height:.2f}')

# ---------------------------------------------------------------- pass 2: atlas pages
def region_size(k, page):
    nm = tex[k]['name']; tiling = any(tl for (pg, tl) in tex[k]['uses'] if pg == page)
    if page == 'S':
        if nm.startswith('skin_'): return 512
        if nm.startswith('eyes_'): return 128
        return 128
    if page == 'H': return 512
    if tiling: return 128
    w = load_img(k).size[0]
    return 512 if w >= 1024 else max(64, min(512, w))

class Packer:
    """guillotine packer: place squares (largest first) into free rectangles, splitting the remainder"""
    def __init__(self, W, H): self.free = [(0, 0, W, H)]
    def put(self, s):
        best = None
        for i, (x, y, w, h) in enumerate(self.free):
            if w >= s and h >= s:
                key = (y, x)
                if best is None or key < best[0]: best = (key, i)
        if best is None: return None
        x, y, w, h = self.free.pop(best[1])
        # split: right strip and bottom strip
        if w - s > 0: self.free.append((x + s, y, w - s, s))
        if h - s > 0: self.free.append((x, y + s, w, h - s))
        return (x, y)

def paste_region(img, src, x, y, s, tiling):
    gtr = max(2, s // 32) if s > 8 else 2
    inner = s - 2 * gtr
    t = src.resize((inner, inner), Image.LANCZOS)
    tile = Image.new('RGBA', (s, s))
    if tiling:   # wrap-around gutters
        for dx in (-inner, 0, inner):
            for dy in (-inner, 0, inner): tile.paste(t, (gtr + dx, gtr + dy))
    else:        # edge-extended gutters
        tile.paste(t.resize((s, s), Image.LANCZOS), (0, 0)); tile.paste(t, (gtr, gtr))
    img.paste(tile, (x, y))
    return gtr, inner

def build_page(page, keys, solids, W, H):
    items = [(region_size(k, page), k) for k in keys] + [(8, s) for s in solids]
    items.sort(key=lambda t: -t[0])
    for scale in (1.0, 0.75, 0.5, 0.35, 0.25):
        pk = Packer(W, H); rects = {}; ok = True
        for s, k in items:
            ss = max(8, int(s * scale)) if not isinstance(k, tuple) else 8
            pos = pk.put(ss)
            if pos is None: ok = False; break
            rects[k] = (pos[0], pos[1], ss)
        if ok: break
    assert ok, f'page {page} overflow'
    if scale < 1: print('page', page, 'downscaled to fit:', scale)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    out = {}; layout = {}
    for k, (x, y, s) in rects.items():
        if isinstance(k, tuple):  # solid colour
            col = tuple(int(c) for c in k[1]); gtr = 2; inner = s - 4
            img.paste(Image.new('RGBA', (s, s), col), (x, y))
        else:
            tiling = any(tl for (pg, tl) in tex[k]['uses'] if pg == page)
            gtr, inner = paste_region(img, load_img(k), x, y, s, tiling)
        out[k] = ((x + gtr) / W, (y + gtr) / H, inner / W, inner / H)
        layout[k] = (x, y, s)
    return img, out, layout

pages = {}
pages_keys = {pg: sorted({k for k, t in tex.items() if any(u[0] == pg for u in t['uses'])}) for pg in ('S', 'C', 'CN', 'H')}
# solid colours for untextured primitives (keyed by their colour)
solids = {'S': set(), 'C': set(), 'H': set()}
for T in templates:
    for p in T['prims']:
        if p.tex is None: p.solid = ('solid', tuple(int(round(min(1, c) * 255)) for c in p.color)); solids[p.page].add(p.solid)
        else: p.solid = None
print('textures', {pg: len(v) for pg, v in pages_keys.items()}, 'solids', {k: len(v) for k, v in solids.items()})
imgS, rS, _ = build_page('S', pages_keys['S'], solids['S'], 4096, 2048)
CW, CH = 4096, 2048   # clothes page (46 templates incl. the hero's 12 outfits); the normal page is half size
imgC, rC, layC = build_page('C', pages_keys['C'], solids['C'], CW, CH)
# the normal page shares the clothes layout at half resolution; regions without a normal map stay flat
nmap = {}
for T in templates:
    for p in T['prims']:
        if p.page == 'C' and p.tex and p.ntex: nmap[p.tex] = p.ntex
imgCN = Image.new('RGBA', (CW, CH), (128, 128, 255, 255))
for k, (x, y, s) in layC.items():
    if isinstance(k, tuple) or k not in nmap: continue
    tiling = any(tl for (pg, tl) in tex[k]['uses'] if pg == 'C')
    paste_region(imgCN, load_img(nmap[k]), x, y, s, tiling)
imgCN = imgCN.resize((CW // 2, CH // 2), Image.LANCZOS)
imgH, rH, _ = build_page('H', pages_keys['H'], solids['H'], 2048, 1536)
for nm, im, q in (('S', imgS, 88), ('C', imgC, 86), ('CN', imgCN, 82), ('H', imgH, 86)):
    im.save(os.path.join(OUT, f'tex_{nm}.webp'), 'WEBP', quality=q, method=6)
    print('page', nm, im.size, os.path.getsize(os.path.join(OUT, f'tex_{nm}.webp')) // 1024, 'KB')
RECTS = {'S': rS, 'C': rC, 'H': rH}
IMGS = {'S': np.asarray(imgS).astype(np.float32) / 255, 'C': np.asarray(imgC).astype(np.float32) / 255, 'H': np.asarray(imgH).astype(np.float32) / 255}

# ---------------------------------------------------------------- simplification (batched through node + meshoptimizer)
def simplify_batch(jobs):
    """jobs: list of (pos f32[n,3], attr f32[n,k], weights[k], idx u32[m], ratio, maxErr, flags) -> list of idx arrays"""
    if not jobs: return []
    buf = bytearray(struct.pack('<I', len(jobs)))
    for pos, attr, w, idx, ratio, err, flags in jobs:
        k = attr.shape[1] if attr is not None else 0
        buf += struct.pack('<IIIffI', len(pos), len(idx), k, ratio, err, flags)
        buf += np.ascontiguousarray(pos, np.float32).tobytes()
        if k: buf += np.ascontiguousarray(attr, np.float32).tobytes(); buf += np.asarray(w, np.float32).tobytes()
        lock = np.zeros(len(pos), np.uint8).tobytes(); buf += lock + b'\0' * (((len(pos) + 3) & ~3) - len(pos))
        buf += np.ascontiguousarray(idx, np.uint32).tobytes()
    jp, op = os.path.join(OUT, '_jobs.bin'), os.path.join(OUT, '_res.bin')
    open(jp, 'wb').write(bytes(buf))
    subprocess.run(['node', os.path.join(HERE, 'simplify.mjs'), jp, op], check=True, cwd=ROOT)
    b = open(op, 'rb').read(); o = 0; res = []
    for _ in jobs:
        n, e = struct.unpack_from('<If', b, o); o += 8
        res.append(np.frombuffer(b, np.uint32, n, o).astype(np.int64)); o += 4 * n
    os.remove(jp); os.remove(op)
    return res

# ---------------------------------------------------------------- pass 3: per template LOD meshes
def atlas_uv(T, p, vids):
    """UVs + rects for the primitive's vertices. Non-tiling: pre-mapped into the atlas (rect 0). Tiling: raw uv + rect."""
    uv = T['UV'][vids].copy()
    key = p.tex if p.tex else p.solid
    rx, ry, rw, rh = RECTS[p.page][key]
    if p.tex is None:
        uv[:] = (rx + rw * 0.5, ry + rh * 0.5); rect = np.zeros((len(vids), 4), np.float32)
    elif not p.tiling:
        uv = np.clip(uv, 0, 1); uv[:, 0] = rx + uv[:, 0] * rw; uv[:, 1] = ry + uv[:, 1] * rh
        rect = np.zeros((len(vids), 4), np.float32)
    else:
        rect = np.tile(np.array([rx, ry, rw, rh], np.float32), (len(vids), 1))
    return uv.astype(np.float32), rect

def sample_colors(T, p, vids, uv, rect):
    """vertex colours for the LOW level: atlas colour at the vertex (tiling / hair: the region's mean colour)"""
    img = IMGS[p.page]; H, W = img.shape[:2]
    key = p.tex if p.tex else p.solid
    rx, ry, rw, rh = RECTS[p.page][key]
    x0, y0, x1, y1 = int(rx * W), int(ry * H), max(int(rx * W) + 1, int((rx + rw) * W)), max(int(ry * H) + 1, int((ry + rh) * H))
    reg = img[y0:y1, x0:x1]
    a = reg[..., 3:4] + 1e-4
    mean = (reg[..., :3] * a).sum((0, 1)) / a.sum()
    if p.tex is None or p.tiling or p.page == 'H':
        col = np.tile(mean, (len(vids), 1))
    else:
        px = np.clip((uv[:, 0] * W).astype(int), 0, W - 1); py = np.clip((uv[:, 1] * H).astype(int), 0, H - 1)
        col = img[py, px, :3] * 0.7 + mean * 0.3
    return np.clip(col, 0, 1)

def group_mesh(T, plist, lod):
    """concatenate primitives given as (prim, index array); each primitive's vertices are duplicated so atlas mapping never conflicts"""
    out = {k: [] for k in ('P', 'N', 'UV', 'RECT', 'MAT', 'J', 'W', 'COL', 'FAC', 'IDX', 'VID')}
    base = 0
    for p, idx in plist:
        if idx is None or len(idx) == 0: continue
        vids, inv = np.unique(idx, return_inverse=True)
        uv, rect = atlas_uv(T, p, vids)
        mat = np.zeros((len(vids), 4), np.float32)
        mat[:, 0] = min(1, max(0.04, p.rough)); mat[:, 1] = p.metal; mat[:, 2] = p.part / 255.0; mat[:, 3] = 1.0 if p.alpha != 'OPAQUE' else 0.0
        out['P'].append(T['P'][vids]); out['N'].append(T['N'][vids]); out['UV'].append(uv); out['RECT'].append(rect); out['MAT'].append(mat)
        out['J'].append(T['J'][vids]); out['W'].append(T['W'][vids]); out['VID'].append(vids)
        # the material's colour factor (hair colour, skin tint...) multiplies its texture; solids already carry their colour
        fac = np.clip(p.color[:3], 0, 1) if p.tex else np.ones(3, np.float32)
        out['FAC'].append(np.tile(lin2srgb(fac).astype(np.float32), (len(vids), 1)))
        if lod == 'lo': out['COL'].append(lin2srgb(srgb2lin(sample_colors(T, p, vids, uv, rect)) * fac[None, :]))
        out['IDX'].append(inv.astype(np.int64) + base); base += len(vids)
    if base == 0: return None
    return {k: (np.concatenate(v) if v else None) for k, v in out.items()}

def thin_cards(idx, target_tris, seed=7):
    """hair/fur card meshes (beards): keep a random subset of whole cards (connected pieces) instead of collapsing edges"""
    tri = idx.reshape(-1, 3)
    if len(tri) <= target_tris: return idx
    par = {}
    def find(a):
        while par.get(a, a) != a:
            par[a] = par.get(par[a], par[a]); a = par[a]
        return a
    for a, b, c in tri:
        ra, rb, rc = find(a), find(b), find(c)
        if ra != rb: par[rb] = ra
        if ra != rc: par[find(rc)] = ra
    comp = np.array([find(t[0]) for t in tri])
    ids, inv, cnt = np.unique(comp, return_inverse=True, return_counts=True)
    rng = np.random.default_rng(seed); order = rng.permutation(len(ids))
    keep = np.zeros(len(ids), bool); acc = 0
    for k in order:
        if acc >= target_tris: break
        keep[k] = True; acc += cnt[k]
    return tri[keep[inv]].reshape(-1)

def simplify_prims(T, items, ratio_fn, err, sloppy=False):
    """simplify each primitive on its own (UV seams and morphs stay intact); returns [(prim, index array in source vertex ids)]"""
    jobs = []; meta = []
    for p, idx in items:
        tris = len(idx) // 3; r = ratio_fn(p, tris)
        if r >= 0.999 or tris < 40: meta.append((p, idx, None)); continue
        vids, inv = np.unique(idx, return_inverse=True)
        uv = T['UV'][vids].astype(np.float32)
        ext = np.ptp(uv, 0).max() if len(uv) else 1
        if ext > 1.5: uv = uv / ext
        attr = np.concatenate([T['N'][vids], uv * 0.6], 1).astype(np.float32)
        jobs.append((T['P'][vids], attr, [0.4, 0.4, 0.4, 1, 1], inv, r, err, 8 if sloppy else 0)); meta.append((p, idx, vids))
    res = simplify_batch(jobs); out = []; k = 0
    for p, idx, vids in meta:
        if vids is None: out.append((p, idx)); continue
        r = res[k]; k += 1
        out.append((p, vids[r] if len(r) >= 3 else idx))
    return out

def simplify_group(M, ratio, err=0.004, sloppy=False):
    """simplify a concatenated group primitive by primitive would be ideal; here: one pass with attribute weights"""
    if M is None or ratio >= 0.999: return M
    til = M['RECT'][:, 2:3] > 0
    uvn = np.where(til, M['UV'] * np.maximum(M['RECT'][:, 2:4], 1e-4), M['UV'])
    attr = np.concatenate([M['N'], uvn * 0.6], 1).astype(np.float32)
    res = simplify_batch([(M['P'], attr, [0.4, 0.4, 0.4, 1, 1], M['IDX'], ratio, err, 8 if sloppy else 0)])[0]
    return compact(M, res)

def compact(M, idx):
    used, inv = np.unique(idx, return_inverse=True)
    R = {k: (v[used] if v is not None and k not in ('IDX',) else v) for k, v in M.items()}
    R['IDX'] = inv.astype(np.int64)
    return R

def write_template(T, lods):
    B = Builder(); j = B.j
    # skeleton nodes (same order and names as the export)
    g = T['g']; remap = {}
    for i in T['order']: remap[i] = len(j['nodes']); j['nodes'].append({'name': g.nodes[i].get('name')})
    for i in T['order']:
        n = g.nodes[i]; o = j['nodes'][remap[i]]
        for k in ('translation', 'rotation', 'scale'):
            if k in n: o[k] = n[k]
        ch = [remap[c] for c in n.get('children', []) if c in remap]
        if ch: o['children'] = ch
    j['scenes'][0]['nodes'].append(remap[T['order'][0]])
    ibm = B.accessor(T['ibm'].reshape(-1, 16).astype(np.float32), 'MAT4')
    j['skins'].append({'joints': [remap[k] for k in T['joints']], 'inverseBindMatrices': ibm, 'skeleton': remap[T['order'][0]]})
    for nm in ('S', 'C', 'H', 'L'): j['materials'].append({'name': 'mat_' + nm})
    MI = {'S': 0, 'C': 1, 'H': 2, 'L': 3}
    stats = {}
    for name, (M, page, morph) in lods.items():
        if M is None: continue
        attrs = {'POSITION': B.accessor(M['P'].astype(np.float32), 'VEC3', minmax=True, target=34962),
                 'NORMAL': B.accessor(M['N'].astype(np.float32), 'VEC3', target=34962),
                 'JOINTS_0': B.accessor(M['J'].astype(np.uint16), 'VEC4', target=34962),
                 'WEIGHTS_0': B.accessor(M['W'].astype(np.float32), 'VEC4', target=34962)}
        if page != 'L':
            # TEXCOORD_0: atlas uv (or the raw tiling uv), TEXCOORD_1/2: tile rect (xy, wh), COLOR_0: roughness, metalness, tint part, alpha flag
            attrs['TEXCOORD_0'] = B.accessor(M['UV'].astype(np.float32), 'VEC2', target=34962)
            attrs['TEXCOORD_1'] = B.accessor(np.clip(M['RECT'][:, 0:2], 0, 1).astype(np.float32), 'VEC2', target=34962)
            attrs['TEXCOORD_2'] = B.accessor(np.clip(M['RECT'][:, 2:4], 0, 1).astype(np.float32), 'VEC2', target=34962)
            attrs['COLOR_0'] = B.accessor((np.clip(M['MAT'], 0, 1) * 255 + 0.5).astype(np.uint8), 'VEC4', normalized=True, target=34962)
            # COLOR_1: the material colour factor (sRGB), multiplied with the atlas texture in the shader
            fac = np.concatenate([M['FAC'], np.ones((len(M['FAC']), 1), np.float32)], 1)
            attrs['COLOR_1'] = B.accessor((np.clip(fac, 0, 1) * 255 + 0.5).astype(np.uint8), 'VEC4', normalized=True, target=34962)
        else:
            # LOW: COLOR_0 = baked colour + roughness, TEXCOORD_0 = (tint part, metalness)
            col = np.concatenate([M['COL'], M['MAT'][:, 0:1]], 1)
            attrs['COLOR_0'] = B.accessor((np.clip(col, 0, 1) * 255 + 0.5).astype(np.uint8), 'VEC4', normalized=True, target=34962)
            attrs['TEXCOORD_0'] = B.accessor(np.stack([M['MAT'][:, 2], M['MAT'][:, 1]], 1).astype(np.float32), 'VEC2', target=34962)
        idx = M['IDX'].astype(np.uint32 if len(M['P']) > 65535 else np.uint16)
        prim = {'attributes': attrs, 'indices': B.accessor(idx, 'SCALAR', target=34963), 'material': MI[page]}
        mesh = {'name': name, 'primitives': [prim], 'extras': {'lod': name}}
        if morph:
            tg = []; names = []
            for tname in NPC_TARGETS:
                if tname not in T['targets']: continue
                d = T['targets'][tname][M['VID']].astype(np.float32)
                tg.append({'POSITION': B.accessor(d, 'VEC3', minmax=True)}); names.append(tname)
            prim['targets'] = tg; mesh['extras']['targetNames'] = names; mesh['weights'] = [0.0] * len(tg)
        j['meshes'].append(mesh)
        j['nodes'].append({'name': name, 'mesh': len(j['meshes']) - 1, 'skin': 0})
        j['scenes'][0]['nodes'].append(len(j['nodes']) - 1)
        stats[name] = (len(M['P']), len(M['IDX']) // 3)
    path = os.path.join(OUT, T['id'] + '.raw.glb'); B.write(path)
    return stats

meta = []
for T in templates:
    S_head, S_body, CL, HA = [], [], [], []
    for p in T['prims']:
        if p.name == 'Skin':
            tri = p.idx.reshape(-1, 3)
            hw = T['headw'][tri]; ma = T['morph'][tri]
            head = (hw.min(1) > 0.5) | ma.any(1)
            S_head.append((p, tri[head].reshape(-1))); S_body.append((p, tri[~head].reshape(-1)))
        elif p.page == 'S': S_head.append((p, p.idx))
        elif p.page == 'H': HA.append((p, p.idx))
        else: CL.append((p, p.idx))
    # HIGH: trim the heaviest pieces (beards, chains, laces, braids) to sensible budgets (the hero, always close to
    # the camera, gets about 1.6x the NPC budget)
    hero = 'player' in T['tags']; k = 1.6 if hero else 1.0
    S_head = [(p, thin_cards(i, 4000) if p.name == 'Beard' else i) for p, i in S_head]
    hS_head = simplify_prims(T, S_head, lambda p, t: 1, 0.002)
    CL = [(p, i) for p, i in CL if p.name not in ('Cuban chain',)] + [(p, i) for p, i in CL if p.name == 'Cuban chain']
    hCL = simplify_prims(T, CL, lambda p, t: min(1, k * (6500 if p.name == 'Outfit' else 1200 if p.name in ('Cuban chain',) else 600 if 'laces' in p.name.lower() else 2500) / t), 0.002, sloppy=True)
    tot = sum(len(i) // 3 for _, i in hCL)
    if tot > 11000 * k: hCL = simplify_prims(T, hCL, lambda p, t: 11000 * k / tot, 0.004, sloppy=True)
    hHA = simplify_prims(T, HA, lambda p, t: min(1, 5000 * k / t), 0.003)
    hi = {'hi_head': (group_mesh(T, hS_head, 'hi'), 'S', True), 'hi_skin': (group_mesh(T, S_body, 'hi'), 'S', False),
          'hi_cloth': (group_mesh(T, hCL, 'hi'), 'C', False), 'hi_hair': (group_mesh(T, hHA, 'hi'), 'H', False)}
    # MEDIUM: one skin mesh without face shapes (head + body + eyes + brows/beard), simplified clothes and hair
    skin_all = [(p, p.idx) for p, _ in S_body[:1]] + [(p, thin_cards(i, 1500) if p.name == 'Beard' else i) for p, i in hS_head if p.name not in ('Skin', 'Eyelashes')]
    mS = simplify_prims(T, skin_all, lambda p, t: 1 if p.name == 'Eyes' else (0.45 if p.name != 'Beard' else 0.4), 0.004, sloppy=True)
    SMALL = re.compile(r'laces|chain|earpiece|strap|button|topstitch|binding|stitching|drawstring|creases', re.I)
    mCL = simplify_prims(T, [(p, i) for p, i in hCL if not SMALL.search(p.name)], lambda p, t: 0.35, 0.006, sloppy=True)
    mHA = simplify_prims(T, hHA, lambda p, t: 0.4, 0.008, sloppy=True)
    md = {'md_skin': (group_mesh(T, mS, 'md'), 'S', False), 'md_cloth': (group_mesh(T, mCL, 'md'), 'C', False), 'md_hair': (group_mesh(T, mHA, 'md'), 'H', False)}
    # LOW: one vertex-coloured mesh for far away (~1.5k triangles)
    lo_items = [(p, i) for p, i in mS if p.name not in ('Eyebrows', 'Beard')] + mCL + [(p, thin_cards(i, 300)) for p, i in mHA]
    tot = sum(len(i) // 3 for _, i in lo_items)
    lo_items = simplify_prims(T, lo_items, lambda p, t: min(1, 1500 / tot), 0.03, sloppy=True)
    lo = group_mesh(T, lo_items, 'lo')
    lods = {**hi, **md, 'lo': (lo, 'L', False)}
    if 'part' in T['tags']:
        kind = [t for t in T['tags'] if ':' in t][0].split(':')[0]
        lods = {k: v for k, v in lods.items() if k == ('hi_hair' if kind == 'hair' else 'hi_head')}
    st = write_template(T, lods)
    # average colour of each tint group (sRGB, texture x colour factor): the runtime recolours relative to it
    acc = {}
    for p in T['prims']:
        key = p.tex if p.tex else p.solid
        img = IMGS[p.page]; H, W = img.shape[:2]; rx, ry, rw, rh = RECTS[p.page][key]
        reg = img[int(ry * H):max(int(ry * H) + 1, int((ry + rh) * H)), int(rx * W):max(int(rx * W) + 1, int((rx + rw) * W))]
        a = reg[..., 3:4] + 1e-4; mean = srgb2lin((reg[..., :3] * a).sum((0, 1)) / a.sum())
        if p.tex: mean = mean * np.clip(p.color[:3], 0, 1)
        n = len(np.unique(p.idx)); s0 = acc.setdefault(p.part, [np.zeros(3), 0]); s0[0] += mean * n; s0[1] += n
    avg = {str(k): [round(float(c), 3) for c in lin2srgb(v[0] / max(1, v[1]))] for k, v in acc.items()}
    meta.append({'id': T['id'], 'tags': T['tags'], 'height': round(T['height'], 3), 'hipsY': round(T['hipsY'], 4), 'stats': st,
                 'parts': sorted({p.part for p in T['prims']}), 'avg': avg})
    print(T['id'], {k: v for k, v in st.items()})

# ---------------------------------------------------------------- animation library
CLIP_IDS = [c.strip() for c in open(os.path.join(HERE, 'clips.txt')).read().split(',') if c.strip()]
A = GLB(ANIMS); ja = A.j
B = Builder(); j = B.j
arm = [i for i, n in enumerate(A.nodes) if n.get('name') == 'Armature'][0]
order = []
def walk2(i):
    order.append(i)
    for c in A.nodes[i].get('children', []): walk2(c)
walk2(arm)
remap = {}
for i in order: remap[i] = len(j['nodes']); j['nodes'].append({'name': A.nodes[i].get('name')})
for i in order:
    n = A.nodes[i]; o = j['nodes'][remap[i]]
    for k in ('translation', 'rotation', 'scale'):
        if k in n: o[k] = n[k]
    ch = [remap[c] for c in n.get('children', []) if c in remap]
    if ch: o['children'] = ch
j['scenes'][0]['nodes'].append(remap[order[0]])
skel = set(A.names[i] for i in order)
j['animations'] = []
assert len(ja['animations']) == len(CLIP_IDS), (len(ja['animations']), len(CLIP_IDS))
for cid, an in zip(CLIP_IDS, ja['animations']):
    ch2 = []; sm2 = []
    tcache = None
    for ch in an['channels']:
        nn = A.names[ch['target']['node']]; path = ch['target']['path']
        if nn not in skel or ch['target']['node'] not in remap: continue
        if path == 'scale' or (path == 'translation' and nn != 'Hips'): continue
        s = an['samplers'][ch['sampler']]
        t_in = A.acc(s['input'])[:, 0].astype(np.float32); v = A.acc(s['output']).astype(np.float32)
        if tcache is None or len(tcache[0]) != len(t_in) or not np.allclose(tcache[0], t_in): tcache = (t_in, B.accessor(t_in.reshape(-1, 1), 'SCALAR', minmax=True))
        oacc = B.accessor(v, 'VEC4' if path == 'rotation' else 'VEC3')
        sm2.append({'input': tcache[1], 'output': oacc, 'interpolation': s.get('interpolation', 'LINEAR')})
        ch2.append({'sampler': len(sm2) - 1, 'target': {'node': remap[ch['target']['node']], 'path': path}})
    j['animations'].append({'name': cid, 'channels': ch2, 'samplers': sm2})
B.write(os.path.join(OUT, 'anims.raw.glb'))
json.dump({'templates': meta, 'clips': CLIP_IDS, 'targets': NPC_TARGETS, 'refHipsY': float(A.rest(A.names.index('Hips'))[0][1])},
          open(os.path.join(OUT, 'humans_meta.json'), 'w'), indent=1)
print('anims', len(j['animations']), 'clips')
