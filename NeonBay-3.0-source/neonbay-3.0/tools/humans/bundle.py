# bundle the packed human assets into one binary: "NBH3" | u32 header length | header JSON | blobs (4-byte aligned)
import sys, os, json, struct
PACK, PACKC, OUT = sys.argv[1:4]
meta = json.load(open(os.path.join(PACK, 'humans_meta.json')))
files = []
for t in meta['templates']: files.append((t['id'], os.path.join(PACKC, t['id'] + '.glb'), 'model/gltf-binary'))
files.append(('anims', os.path.join(PACKC, 'anims.glb'), 'model/gltf-binary'))
for nm in ('S', 'C', 'CN', 'H'): files.append(('tex_' + nm, os.path.join(PACK, f'tex_{nm}.webp'), 'image/webp'))
blob = bytearray(); index = {}
for name, path, mime in files:
    while len(blob) % 4: blob.append(0)
    data = open(path, 'rb').read(); index[name] = [len(blob), len(data), mime]; blob += data
head = json.dumps({'version': 3, 'meta': meta, 'files': index}, separators=(',', ':')).encode()
while len(head) % 4: head += b' '
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'wb') as f:
    f.write(b'NBH3'); f.write(struct.pack('<I', len(head))); f.write(head); f.write(bytes(blob))
tot = os.path.getsize(OUT)
print('bundle', OUT, tot // 1024, 'KB;', ', '.join(f'{n} {v[1]//1024}KB' for n, v in sorted(index.items(), key=lambda kv: -kv[1][1])[:8]))
