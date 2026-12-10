#!/usr/bin/env python3
"""Turn the OpenStreetMap extract of Falmouth into js/mapdata.js.

The game map is real Falmouth shrunk to a quarter of its size (SCALE), so the
whole seafront is a two-minute walk. Run from the repo root:

    python3 tools/build_map.py            # writes js/mapdata.js and tools/map-preview.png

Data: tools/osm/falmouth.json, an Overpass extract. Map data (c) OpenStreetMap
contributors, ODbL.
"""
import json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools', 'osm', 'falmouth.json')
OUT = os.path.join(ROOT, 'js', 'mapdata.js')
PREVIEW = os.path.join(ROOT, 'tools', 'map-preview.png')

SCALE = 0.25
LAT0, LON0 = 50.150, -5.060
KX = 111320 * math.cos(math.radians(LAT0)) * SCALE
KZ = 111320 * SCALE
# Map edges: Swanpool in the west, Pendennis Point in the east, the Prince of
# Wales Pier in the north, the bay in the south.
LON_W, LON_E, LAT_S, LAT_N = -5.0800, -5.0395, 50.1385, 50.1590


def proj(lat, lon):
    return ((lon - LON0) * KX, -(lat - LAT0) * KZ)


X0, Z1 = proj(LAT_S, LON_W)
X1, Z0 = proj(LAT_N, LON_E)
RECT = (X0, Z0, X1, Z1)

ROAD_CLASS = {'primary': 8, 'secondary': 8, 'tertiary': 7, 'unclassified': 6, 'pedestrian': 6, 'residential': 5.5}
# Residential streets kept on the quarter-scale map: the seafront ones and the
# ones that join the sights up. The rest would pack the town too tightly.
KEEP_RESIDENTIAL = {
    'Queen Mary Road', 'Gyllyngvase Hill', 'Gyllyngvase Terrace', 'Arwenack Avenue', 'Pendarves Road',
    'Wodehouse Terrace', 'Florence Terrace', 'Emslie Road', 'Marlborough Road', 'Woodlane', 'Grenville Road',
    'Spernen Wyn Road', 'Stracey Road', 'Harbour Terrace', 'Gyllyng Street', 'New Street', 'Swans Reach',
}
DROP_NAMED = {'Pennance Road', 'Tregenver Road', 'Trevethan Road', 'Kimberley Park Road', 'Trescobeas Road',
              'Boslowick Road', 'Penmere Hill', 'Swanpool Hill', 'Old Hill', 'Pendennis Rise'}

POI_NAMES = {
    'Pendennis Castle', 'Little Dennis', 'National Maritime Museum Cornwall', 'Gyllyngvase Beach', 'Swanpool Beach',
    'Queen Mary Garden', 'Gyllyngdune Gardens', 'Falmouth Hotel', 'Prince of Wales Pier', 'Custom House Quay',
    'Killigrew Monument', 'Arwenack House', 'Falmouth Art Gallery', 'Shell Grotto', 'Royal Duchy Hotel',
    'Fox Rosehill Garden', 'Welcome to Falmouth Docks', 'St Michael\'s Hotel & Spa', 'Falmouth Tourist Information Centre',
}


def clip(poly, rect):
    """Sutherland-Hodgman: clip a polygon to an axis-aligned rectangle."""
    x0, z0, x1, z1 = rect
    edges = [(lambda p: p[0] >= x0, lambda a, b: inter_x(a, b, x0)),
             (lambda p: p[0] <= x1, lambda a, b: inter_x(a, b, x1)),
             (lambda p: p[1] >= z0, lambda a, b: inter_z(a, b, z0)),
             (lambda p: p[1] <= z1, lambda a, b: inter_z(a, b, z1))]
    out = poly
    for inside, cut in edges:
        src, out = out, []
        for i, cur in enumerate(src):
            prev = src[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(cut(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cut(prev, cur))
    return out


def inter_x(a, b, x):
    t = (x - a[0]) / (b[0] - a[0])
    return (x, a[1] + (b[1] - a[1]) * t)


def inter_z(a, b, z):
    t = (z - a[1]) / (b[1] - a[1])
    return (a[0] + (b[0] - a[0]) * t, z)


def seg_dist(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    L = dx * dx + dz * dz
    t = 0 if L == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L))
    return math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t)


def simplify(pts, tol, keep=lambda i: False):
    """Douglas-Peucker, never dropping points where keep(i) is true."""
    if len(pts) < 3:
        return list(range(len(pts)))
    out = {0, len(pts) - 1} | {i for i in range(len(pts)) if keep(i)}
    anchors = sorted(out)
    for a, b in zip(anchors, anchors[1:]):
        stack = [(a, b)]
        while stack:
            i, j = stack.pop()
            best, k = 0, -1
            for m in range(i + 1, j):
                d = seg_dist(pts[m], pts[i], pts[j])
                if d > best:
                    best, k = d, m
            if best > tol:
                out.add(k)
                stack += [(i, k), (k, j)]
    return sorted(out)


def inside_rect(p, pad=0):
    return X0 - pad <= p[0] <= X1 + pad and Z0 - pad <= p[1] <= Z1 + pad


def r1(v):
    return round(v, 1)


def main():
    data = json.load(open(SRC))
    els = data['elements']
    ways = [e for e in els if e['type'] == 'way']

    # ---------- land ----------
    coast = [w for w in ways if w.get('tags', {}).get('natural') == 'coastline']
    by_start = {}
    for w in coast:
        g = w['geometry']
        by_start[(g[0]['lat'], g[0]['lon'])] = w
    # Start at the piece south of Swanpool and follow the shore east round the point
    # and up the harbour to Greenbank.
    start = min(coast, key=lambda w: w['geometry'][0]['lat'])
    chain, w, seen = [], start, set()
    while w and w['id'] not in seen:
        seen.add(w['id'])
        chain += [proj(p['lat'], p['lon']) for p in w['geometry']][(1 if chain else 0):]
        end = w['geometry'][-1]
        w = by_start.get((end['lat'], end['lon']))
        if chain[-1][0] < proj(50.16, -5.072)[0]:
            break  # past Greenbank: the rest is the Penryn river, off the map
    # Close the land round the west, far outside the map, then clip.
    far = [proj(50.175, -5.11), proj(50.12, -5.11)]
    land = clip(chain + far, RECT)
    keep_corner = lambda i: land[i][0] in (X0, X1) or land[i][1] in (Z0, Z1)
    land = [land[i] for i in simplify(land, 0.6, keep_corner)]

    rocks = []
    for w in coast:
        g = w['geometry']
        if g[0] == g[-1] and len(g) < 12:
            pts = [proj(p['lat'], p['lon']) for p in g]
            rocks.append([r1(sum(p[0] for p in pts) / len(pts)), r1(sum(p[1] for p in pts) / len(pts))])

    # ---------- roads, as a graph ----------
    node_xy, uses, road_ways = {}, {}, []
    for w in ways:
        t = w.get('tags', {})
        hw = t.get('highway')
        if hw not in ROAD_CLASS:
            continue
        name = t.get('name', '')
        if name in DROP_NAMED:
            continue
        if hw == 'residential' and name not in KEEP_RESIDENTIAL:
            continue
        if t.get('area') == 'yes':
            continue
        ids = w['nodes']
        for nid, p in zip(ids, w['geometry']):
            node_xy[nid] = proj(p['lat'], p['lon'])
        # split where the way leaves the map
        run = []
        for nid in ids + [None]:
            if nid is not None and inside_rect(node_xy[nid], -2):
                run.append(nid)
            else:
                if len(run) >= 2:
                    road_ways.append((run, ROAD_CLASS[hw], name, hw))
                run = []
    for run, *_ in road_ways:
        for i, nid in enumerate(run):
            uses[nid] = uses.get(nid, 0) + (2 if 0 < i < len(run) - 1 else 1)
    roads, used = [], set()
    for run, width, name, hw in road_ways:
        pts = [node_xy[n] for n in run]
        idx = simplify(pts, 0.8, lambda i: uses.get(run[i], 0) > 2 or uses.get(run[i], 0) > 1 and 0 < i < len(run) - 1)
        nodes = [run[i] for i in idx]
        used.update(nodes)
        roads.append({'name': name, 'w': width, 'kind': hw, 'n': nodes})
    # Merge nodes closer than 1.5 m (the scale squeezes some junctions together).
    ids = sorted(used)
    alias = {}
    for i, a in enumerate(ids):
        if a in alias:
            continue
        for b in ids[i + 1:]:
            if b not in alias and math.dist(node_xy[a], node_xy[b]) < 1.5:
                alias[b] = a
    canon = lambda n: alias.get(n, n)
    # Keep the largest connected piece, so every road is reachable on foot.
    adj = {}
    for r in roads:
        r['n'] = [canon(n) for n in r['n']]
        r['n'] = [n for i, n in enumerate(r['n']) if i == 0 or n != r['n'][i - 1]]
        for a, b in zip(r['n'], r['n'][1:]):
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
    comps, done = [], set()
    for n in adj:
        if n in done:
            continue
        comp, stack = set(), [n]
        while stack:
            m = stack.pop()
            if m in comp:
                continue
            comp.add(m)
            stack += adj[m] - comp
        done |= comp
        comps.append(comp)
    main_comp = max(comps, key=len)
    dropped = sum(len(c) for c in comps) - len(main_comp)
    roads = [r for r in roads if len(r['n']) >= 2 and r['n'][0] in main_comp]
    index = {}
    for r in roads:
        for n in r['n']:
            index.setdefault(n, len(index))
    nodes = [None] * len(index)
    for n, i in index.items():
        x, z = node_xy[n]
        nodes[i] = [r1(x), r1(z)]
    for r in roads:
        r['n'] = [index[n] for n in r['n']]

    # ---------- areas and sights ----------
    def area(w):
        pts = [proj(p['lat'], p['lon']) for p in w['geometry']]
        pts = clip(pts[:-1] if pts[0] == pts[-1] else pts, RECT)
        if len(pts) < 3:
            return None
        return [[r1(x), r1(z)] for x, z in (pts[i] for i in simplify(pts, 0.5))]

    beaches, parks, piers = [], [], []
    for w in ways:
        t = w.get('tags', {})
        g = w['geometry']
        if t.get('natural') == 'beach':
            a = area(w)
            if a:
                beaches.append({'name': t.get('name', 'Castle Beach'), 'poly': a})
        elif t.get('leisure') in ('park', 'garden') and t.get('name'):
            a = area(w)
            if a and abs(poly_area(a)) > 60:
                parks.append({'name': t['name'], 'poly': a})
        elif t.get('man_made') == 'pier':
            pts = [proj(p['lat'], p['lon']) for p in g]
            if not all(inside_rect(p) for p in pts):
                continue
            closed = g[0] == g[-1]
            piers.append({'name': t.get('name', ''), 'closed': closed,
                          'pts': [[r1(x), r1(z)] for x, z in (pts[i] for i in simplify(pts, 0.4))]})

    pois = {}
    for e in els:
        t = e.get('tags', {})
        n = t.get('name')
        if n in POI_NAMES and n not in pois:
            if e['type'] == 'node':
                x, z = proj(e['lat'], e['lon'])
            else:
                pts = [proj(p['lat'], p['lon']) for p in e['geometry']]
                x, z = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
            pois[n] = [r1(x), r1(z)]

    out = {
        'scale': SCALE, 'rect': [r1(v) for v in RECT], 'land': [[r1(x), r1(z)] for x, z in land], 'rocks': rocks,
        'nodes': nodes, 'roads': roads, 'beaches': beaches, 'parks': parks, 'piers': piers, 'pois': pois,
    }
    with open(OUT, 'w') as f:
        f.write('// Generated by tools/build_map.py from OpenStreetMap data (c) OpenStreetMap contributors, ODbL.\n')
        f.write('// Real Falmouth at a quarter scale: x is east, z is south, in metres. Do not edit by hand.\n')
        f.write('export const MAP = ' + json.dumps(out, separators=(',', ':')) + ';\n')
    print(f'land {len(land)} pts, {len(nodes)} road nodes, {len(roads)} roads (dropped {dropped} unconnected nodes), '
          f'{len(beaches)} beaches, {len(parks)} parks, {len(piers)} piers, {len(pois)} sights')
    print('rect', [r1(v) for v in RECT])
    for k, v in sorted(pois.items()):
        print(f'  {k}: {v}')
    preview(out)


def poly_area(p):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2


def preview(m):
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return
    x0, z0, x1, z1 = m['rect']
    k = 2
    img = Image.new('RGB', (int((x1 - x0) * k), int((z1 - z0) * k)), '#3f8fd0')
    d = ImageDraw.Draw(img)
    P = lambda p: ((p[0] - x0) * k, (p[1] - z0) * k)
    d.polygon([P(p) for p in m['land']], fill='#8fcf6a')
    for b in m['beaches']:
        d.polygon([P(p) for p in b['poly']], fill='#f3dd9b')
    for p in m['parks']:
        d.polygon([P(q) for q in p['poly']], fill='#5aa84a')
    for p in m['piers']:
        d.line([P(q) for q in p['pts']], fill='#8a6a4a', width=int(4 * k))
    for r in m['roads']:
        d.line([P(m['nodes'][i]) for i in r['n']], fill='#555555', width=int(r['w'] * k * 0.7))
    for gx in range(-350, 370, 25):
        d.line([P((gx, z0)), P((gx, z1))], fill='#ffffff' if gx % 50 == 0 else '#c0e0ff', width=1)
        if gx % 50 == 0:
            d.text(P((gx + 1, z0 + 2)), str(gx), fill='#000000')
    for gz in range(-250, 325, 25):
        d.line([P((x0, gz)), P((x1, gz))], fill='#ffffff' if gz % 50 == 0 else '#c0e0ff', width=1)
        if gz % 50 == 0:
            d.text(P((x0 + 2, gz + 1)), str(gz), fill='#000000')
    for n, v in m['pois'].items():
        x, z = P(v)
        d.ellipse([x - 4, z - 4, x + 4, z + 4], fill='#ff2060')
        d.text((x + 6, z - 6), n, fill='#000000')
    img.save(PREVIEW)


if __name__ == '__main__':
    sys.exit(main())
