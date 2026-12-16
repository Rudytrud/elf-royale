"""Rewrite the textures inside a GLB in place (geometry, skin and animation untouched).
Fixes for image-to-3D (TRELLIS) PBR exports, chosen from measured texture statistics (Dec 16 investigation):
  stone   : metalness -> 0 (except gilded trim), low-saturation albedo lifted from ~0.30 to ~0.55 sRGB median
  foliage : near-black pine needles recoloured to a readable dark pine green; snow kept
  char    : metalness only where the generator was confident (>0.7 -> remapped), fabrics become dielectric
usage: python3 glb_retex.py <kind:stone|foliage|char|props> in.glb out.glb"""
import json, struct, sys, io, numpy as np
from PIL import Image

def read(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'glTF'
    off = 12; chunks = []
    while off < len(d):
        ln, ty = struct.unpack('<II', d[off:off + 8]); chunks.append((ty, d[off + 8:off + 8 + ln])); off += 8 + ln
    js = json.loads(chunks[0][1]); binb = chunks[1][1] if len(chunks) > 1 else b''
    return js, binb

def write(path, js, binb):
    j = json.dumps(js, separators=(',', ':')).encode()
    j += b' ' * ((4 - len(j) % 4) % 4); binb += b'\0' * ((4 - len(binb) % 4) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(binb)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(binb), 0x004E4942) + binb
    open(path, 'wb').write(out)

def rebuild(js, binb, replace):
    """replace: {bufferViewIndex: newBytes}; repacks the buffer keeping every other view's bytes."""
    views = js['bufferViews']; new = bytearray(); offs = []
    for i, v in enumerate(views):
        data = replace.get(i, binb[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
        pad = (-len(new)) % 4; new += b'\0' * pad
        offs.append((len(new), len(data))); new += data
    for v, (o, l) in zip(views, offs): v['byteOffset'] = o; v['byteLength'] = l
    js['buffers'][0]['byteLength'] = len(new)
    return bytes(new)

def _src(t):
    return t['source'] if 'source' in t else t.get('extensions', {}).get('EXT_texture_webp', {}).get('source')

def roles(js):
    r = {}
    for m in js.get('materials', []):
        p = m.get('pbrMetallicRoughness', {})
        if 'baseColorTexture' in p: r[_src(js['textures'][p['baseColorTexture']['index']])] = 'albedo'
        if 'metallicRoughnessTexture' in p: r[_src(js['textures'][p['metallicRoughnessTexture']['index']])] = 'mr'
    return r

def hsv(a):
    mx = a.max(-1); mn = a.min(-1); d = mx - mn
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.where(d < 1e-6, 0, np.where(mx == r, ((g - b) / np.maximum(d, 1e-6)) % 6, np.where(mx == g, (b - r) / np.maximum(d, 1e-6) + 2, (r - g) / np.maximum(d, 1e-6) + 4))) / 6
    return h, s, mx

def fix(kind, albedo, mr):
    a = albedo.astype(np.float32) / 255
    h, s, v = hsv(a)
    gold = (h > 0.08) & (h < 0.17) & (s > 0.35) & (v > 0.45)
    if mr is not None:
        m = mr.astype(np.float32) / 255
        met = m[..., 2]
        if kind in ('stone', 'foliage'):
            met = np.where(gold, np.clip((met - 0.4) / 0.4, 0, 1), 0.0)
        else:
            met = np.clip((met - 0.55) / 0.35, 0, 1) * np.where(gold | (s < 0.15), 1.0, 0.25)
        m[..., 2] = met
        m[..., 1] = np.clip(m[..., 1], 0.45 if kind == 'char' else 0.35, 1.0)
        mr = (m * 255 + 0.5).astype(np.uint8)
    if kind == 'stone':
        snowpx = (s < 0.12) & (v > 0.72)
        lift = (s < 0.28) & ~gold & ~snowpx
        v2 = np.minimum(0.22 + 0.85 * v, 0.74)  # stone median ~0.30 -> ~0.48 (mockup light-to-mid grey), mortar stays darker
        scale = np.where(lift, v2 / np.maximum(v, 1e-4), 1.0)[..., None]
        out = np.clip(a * scale, 0, 1)
        cool = np.where(lift, 1.0, 0.0)
        out[..., 2] = np.clip(out[..., 2] * (1 + 0.025 * cool), 0, 1); out[..., 0] = np.clip(out[..., 0] * (1 - 0.01 * cool), 0, 1)
        a = out
    elif kind == 'foliage':
        dark = (v < 0.42) & ~((s < 0.12) & (v > 0.35))
        nv = 0.30 + v * 0.85
        g = np.stack([nv * 0.42, nv * 0.78, nv * 0.55], -1)  # pine green, slightly blue
        t = np.clip((0.42 - v) / 0.12, 0, 1)[..., None] * dark[..., None]
        a = a * (1 - t) + g * t
    if kind != 'char':
        # snow highlights: compress near-white so lit snow keeps form instead of clipping, cool tint
        h2, s2, v2 = hsv(np.clip(a, 0, 1))
        snow = (s2 < 0.16) & (v2 > 0.72)
        k = np.where(snow, np.minimum(0.72 + (v2 - 0.72) * 0.6, 0.88) / np.maximum(v2, 1e-4), 1.0)[..., None]
        a = a * k
        a[..., 2] = np.where(snow, np.clip(a[..., 2] * 1.035, 0, 1), a[..., 2])
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), mr

def main(kind, src, dst):
    js, binb = read(src); rl = roles(js); imgs = js.get('images', [])
    data = {}
    for i, im in enumerate(imgs):
        bv = js['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
        data[i] = Image.open(io.BytesIO(binb[o:o + bv['byteLength']]))
    alb = [i for i, r in rl.items() if r == 'albedo']; mrs = [i for i, r in rl.items() if r == 'mr']
    rep = {}
    for ai in alb:
        A = np.asarray(data[ai].convert('RGB')); alpha = data[ai].getchannel('A') if data[ai].mode == 'RGBA' else None
        mi = mrs[0] if mrs else None
        MR = np.asarray(data[mi].convert('RGB')) if mi is not None else None
        if MR is not None and MR.shape[:2] != A.shape[:2]: MR = np.asarray(data[mi].convert('RGB').resize(A.shape[1::-1]))
        A2, MR2 = fix(kind, A, MR)
        for idx, arr, al in ((ai, A2, alpha), (mi, MR2, None)):
            if idx is None or arr is None: continue
            im = Image.fromarray(arr)
            if al is not None: im.putalpha(al)
            mime = imgs[idx].get('mimeType', 'image/png'); buf = io.BytesIO()
            if 'webp' in mime: im.save(buf, 'WEBP', quality=92)
            elif 'jpeg' in mime: im.save(buf, 'JPEG', quality=92)
            else: im.save(buf, 'PNG')
            rep[imgs[idx]['bufferView']] = buf.getvalue()
    write(dst, js, rebuild(js, binb, rep))
    print('retex', kind, src.split('/')[-1], 'images', len(rep))

if __name__ == '__main__':
    main(*sys.argv[1:4])
