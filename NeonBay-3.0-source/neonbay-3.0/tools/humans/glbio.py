# minimal glTF/GLB reader (numpy) used by the human asset pipeline and checks
import json, struct
import numpy as np
CT = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8, 5122: np.int16, 5120: np.int8}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
class GLB:
    def __init__(self, path):
        b = open(path, 'rb').read(); off = 12; self.j = None; self.bin = b''
        while off < len(b):
            clen, ctype = struct.unpack('<II', b[off:off+8]); data = b[off+8:off+8+clen]
            if ctype == 0x4E4F534A: self.j = json.loads(data)
            elif ctype == 0x004E4942: self.bin = data
            off += 8 + clen
        self.nodes = self.j['nodes']
        self.names = [n.get('name') for n in self.nodes]
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get('children', []): self.parent[c] = i
    def view(self, bvi):
        bv = self.j['bufferViews'][bvi]; o = bv.get('byteOffset', 0)
        return self.bin[o:o + bv['byteLength']], bv.get('byteStride')
    def acc(self, ai):
        a = self.j['accessors'][ai]; dt = CT[a['componentType']]; n = NC[a['type']]; cnt = a['count']
        if 'bufferView' in a:
            raw, stride = self.view(a['bufferView']); off = a.get('byteOffset', 0); isz = np.dtype(dt).itemsize
            if stride and stride != isz * n:
                arr = np.zeros((cnt, n), dtype=dt)
                for k in range(n):
                    arr[:, k] = np.ndarray((cnt,), dtype=dt, buffer=raw, offset=off + k * isz, strides=(stride,))
            else:
                arr = np.frombuffer(raw, dtype=dt, count=cnt * n, offset=off).reshape(cnt, n).copy()
        else:
            arr = np.zeros((cnt, n), dtype=dt)
        sp = a.get('sparse')
        if sp:
            ii = sp['indices']; vv = sp['values']; sc = sp['count']
            raw_i, _ = self.view(ii['bufferView']); idx = np.frombuffer(raw_i, dtype=CT[ii['componentType']], count=sc, offset=ii.get('byteOffset', 0))
            raw_v, _ = self.view(vv['bufferView']); val = np.frombuffer(raw_v, dtype=dt, count=sc * n, offset=vv.get('byteOffset', 0)).reshape(sc, n)
            arr = arr.copy(); arr[idx.astype(np.int64)] = val
        if a.get('normalized'):
            if dt == np.uint8: arr = arr.astype(np.float32) / 255.0
            elif dt == np.uint16: arr = arr.astype(np.float32) / 65535.0
            elif dt == np.int8: arr = np.maximum(arr.astype(np.float32) / 127.0, -1)
            elif dt == np.int16: arr = np.maximum(arr.astype(np.float32) / 32767.0, -1)
        return arr
    def rest(self, i):
        n = self.nodes[i]
        return (np.array(n.get('translation', [0, 0, 0]), dtype=np.float64), np.array(n.get('rotation', [0, 0, 0, 1]), dtype=np.float64), np.array(n.get('scale', [1, 1, 1]), dtype=np.float64))
    def clips(self):
        out = {}
        for an in self.j.get('animations', []):
            tracks = {}
            for ch in an['channels']:
                s = an['samplers'][ch['sampler']]
                tracks[(self.names[ch['target']['node']], ch['target']['path'])] = (self.acc(s['input'])[:, 0], self.acc(s['output']), s.get('interpolation', 'LINEAR'))
            out[an['name']] = tracks
        return out
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx, aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz], -1)
def qinv(q): return q * np.array([-1, -1, -1, 1])
def global_rest(g):
    G = {}
    def gr(i):
        if i in G: return G[i]
        t, r, s = g.rest(i); p = g.parent.get(i)
        G[i] = r if p is None else qmul(gr(p), r)
        return G[i]
    for i in range(len(g.nodes)): gr(i)
    return G


# ---------------------------------------------------------------- writer
class Builder:
    """Accumulates glTF JSON + one binary buffer and writes a GLB."""
    def __init__(self):
        self.bin = bytearray()
        self.j = {'asset': {'version': '2.0', 'generator': 'neonbay-humans'}, 'buffers': [], 'bufferViews': [], 'accessors': [],
                  'meshes': [], 'nodes': [], 'skins': [], 'materials': [], 'scenes': [{'nodes': []}], 'scene': 0}
    def view(self, data, target=None):
        while len(self.bin) % 4: self.bin.append(0)
        off = len(self.bin); self.bin += data
        bv = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target: bv['target'] = target
        self.j['bufferViews'].append(bv); return len(self.j['bufferViews']) - 1
    def accessor(self, arr, atype, ctype=None, normalized=False, minmax=False, target=None):
        arr = np.ascontiguousarray(arr)
        if ctype is None:
            ctype = {np.dtype(np.float32): 5126, np.dtype(np.uint16): 5123, np.dtype(np.uint32): 5125, np.dtype(np.uint8): 5121, np.dtype(np.int16): 5122, np.dtype(np.int8): 5120}[arr.dtype]
        n = NC[atype]; cnt = arr.shape[0] if arr.ndim > 1 or n == 1 else arr.shape[0] // n
        a = {'bufferView': self.view(arr.tobytes(), target), 'componentType': ctype, 'count': int(arr.shape[0]), 'type': atype}
        if normalized: a['normalized'] = True
        if minmax:
            m2 = arr.reshape(arr.shape[0], -1)
            a['min'] = [float(x) for x in m2.min(0)]; a['max'] = [float(x) for x in m2.max(0)]
        self.j['accessors'].append(a); return len(self.j['accessors']) - 1
    def write(self, path):
        j = dict(self.j)
        for k in ('meshes', 'nodes', 'skins', 'materials', 'animations', 'accessors', 'bufferViews'):
            if k in j and not j[k]: del j[k]
        while len(self.bin) % 4: self.bin.append(0)
        j['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942)); f.write(bytes(self.bin))
