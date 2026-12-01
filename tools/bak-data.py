"""Zet de Bos-gegevens vooraf klaar in de map data/, zodat de kaart niet hoeft te wachten op drukke servers.

- data/osm.json   : bos, water, paden en bankjes uit OpenStreetMap (Overpass)
- data/grens.json : de grens van het Amsterdamse Bos en het Schinkelbos (iNaturalist)
- data/ahn.png + data/ahn.json : nauwkeurige hoogtes (AHN, Rijkswaterstaat), als 'terrarium'-plaatje

Draait vanzelf op GitHub (zie .github/workflows/bak-data.yml), elke week opnieuw.
Lukt een onderdeel niet, dan blijft het vorige bestand staan en haalt de kaart het zelf live op.
Let op: de Overpass-vragen moeten gelijk blijven aan laadOsm() in wereld.js.
"""
import io, json, math, os, re, sys, time, urllib.parse, urllib.request

HIER = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HIER, '..', 'data')
os.makedirs(DATA, exist_ok=True)

BB = dict(z=52.275, w=4.775, n=52.350, o=4.885)          # gelijk aan BB in wereld.js
BB_TXT = f"{BB['z']},{BB['w']},{BB['n']},{BB['o']}"
UA = {'User-Agent': 'amsterdamse-bos-kaart (github.com/padajam/amsterdamse-bos)'}
OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
            'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']


def haal(url, data=None, timeout=120):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def bewaar(naam, inhoud, binair=False):
    pad = os.path.join(DATA, naam)
    with open(pad, 'wb' if binair else 'w', encoding=None if binair else 'utf-8') as f:
        f.write(inhoud)
    print(f'  {naam}: {os.path.getsize(pad) // 1024} kB')


def overpass(q):
    fout = None
    for poging in range(6):                       # de servers zijn vaak druk: rustig opnieuw proberen
        for url in OVERPASS:
            try:
                d = json.loads(haal(url, ('data=' + urllib.parse.quote(q)).encode(), timeout=180))
                if 'remark' in d and 'error' in d['remark'].lower(): raise RuntimeError(d['remark'])
                return d
            except Exception as e:
                fout = e
                print(f'  {url}: {e}')
        time.sleep(30 * (poging + 1))
    raise RuntimeError(f'Overpass lukt niet: {fout}')


def bak_osm():
    bb = f'({BB_TXT})'
    qA = ('[out:json][timeout:60];(' +
          f'way["natural"="wood"]{bb};way["landuse"="forest"]{bb};rel["natural"="wood"]{bb};rel["landuse"="forest"]{bb};' +
          f'way["natural"="water"]{bb};rel["natural"="water"]{bb};way["waterway"="riverbank"]{bb};' +
          f'way["waterway"~"^(stream|canal|river)$"]{bb};way["natural"="tree_row"]{bb};' +
          f'way["name"="Schinkelbos"]{bb};rel["name"="Schinkelbos"]{bb};' +
          f'node["amenity"="bench"]{bb};node["leisure"="picnic_table"]{bb};);out geom qt;')
    qB = ('[out:json][timeout:60];way["highway"~"^(footway|path|cycleway|pedestrian|track|bridleway|motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street)(_link)?$"]["access"!~"^(private|no)$"]' + bb + ';out geom qt;')
    els = overpass(qA)['elements'] + overpass(qB)['elements']
    if len(els) < 500: raise RuntimeError(f'verdacht weinig elementen: {len(els)}')
    bewaar_osm(els)


TAGS = {'amenity', 'leisure', 'direction', 'name', 'natural', 'landuse', 'waterway', 'highway', 'bridge', 'layer',
        'bridge:structure', 'bridge:name', 'material', 'access', 'surface', 'bicycle', 'foot', 'horse', 'ref'}


def bewaar_osm(els):
    """Klein maken: alleen wat binnen 300 m van het Bos ligt, alleen gebruikte labels, coördinaten als [lon, lat] (7 decimalen = cm)."""
    from shapely.geometry import shape, Point, LineString, Polygon
    from shapely.ops import unary_union
    kx = math.cos(math.radians(52.31)) * 111320; ky = 111320          # graden -> meters
    m = lambda lon, lat: (lon * kx, lat * ky)
    vlakken = []
    try:
        for g in json.load(open(os.path.join(DATA, 'grens.json')))['geometrieen']:
            vlakken.append(shape(g))
    except Exception as e:
        print('  geen grens, dan niet bijsnijden:', e)
    for el in els:
        if (el.get('tags') or {}).get('name') == 'Schinkelbos' and el.get('geometry') and len(el['geometry']) > 3:
            vlakken.append(Polygon([(p['lon'], p['lat']) for p in el['geometry']]))
    gebied = None
    if vlakken:
        from shapely.affinity import scale
        gebied = scale(unary_union([v.buffer(0) for v in vlakken]), kx, ky, origin=(0, 0)).buffer(300)

    def binnen(punten):
        if gebied is None or not punten: return True
        pm = [m(lon, lat) for lon, lat in punten]
        return gebied.intersects(LineString(pm) if len(pm) > 1 else Point(pm[0]))

    r7 = lambda v: round(v, 7)
    uit = []
    for el in els:
        t = {k: v for k, v in (el.get('tags') or {}).items() if k in TAGS}
        n = {'type': el['type'], 'id': el['id']}
        if t: n['tags'] = t
        if el['type'] == 'node':
            if not binnen([(el['lon'], el['lat'])]): continue
            n['lon'], n['lat'] = r7(el['lon']), r7(el['lat'])
        elif el['type'] == 'way':
            g = [(r7(p['lon']), r7(p['lat'])) for p in el.get('geometry') or [] if p]
            if not g or not binnen(g): continue
            n['g'] = g
        else:
            leden, alle = [], []
            for lid in el.get('members') or []:
                l = {'type': lid['type'], 'role': lid.get('role', '')}
                if lid.get('geometry'):
                    l['g'] = [(r7(p['lon']), r7(p['lat'])) for p in lid['geometry'] if p]; alle += l['g']
                leden.append(l)
            if not binnen(alle): continue
            n['members'] = leden
        uit.append(n)
    print(f'  {len(uit)} van {len(els)} elementen binnen 300 m van het Bos')
    bewaar('osm.json', json.dumps({'gemaakt': time.strftime('%Y-%m-%d'), 'bb': BB_TXT, 'versie': 2, 'elementen': uit}, separators=(',', ':')))


def vind_gebied(naam, patroon):
    lijst = json.loads(haal('https://api.inaturalist.org/v1/places/autocomplete?' + urllib.parse.urlencode({'q': naam, 'per_page': 10})))['results']
    kies = next((p for p in lijst if re.fullmatch(patroon, p.get('name') or '', re.I)), None) or next((p for p in lijst if re.search(patroon, p.get('name') or '', re.I)), None)
    if not kies: return None
    plaats = (json.loads(haal(f"https://api.inaturalist.org/v1/places/{kies['id']}"))['results'] or [kies])[0]
    return {'id': kies['id'], 'geometrie': plaats.get('geometry_geojson')}


def bak_grens():
    bos = vind_gebied('Amsterdamse Bos', r'amsterdamse\s*bos')
    if not bos: raise RuntimeError('Amsterdamse Bos niet gevonden bij iNaturalist')
    schinkel = vind_gebied('Schinkelbos', 'schinkelbos')
    gebieden = [g for g in (bos, schinkel) if g]
    uit = {'id': ','.join(str(g['id']) for g in gebieden), 'geometrieen': [g['geometrie'] for g in gebieden if g['geometrie']], 'heeftSchinkel': bool(schinkel)}
    if not uit['geometrieen']: raise RuntimeError('geen grens gevonden')
    bewaar('grens.json', json.dumps(uit, separators=(',', ':')))


def naar_rd(lon, lat):                             # gelijk aan naarRD in wereld.js
    dp, dl = 0.36 * (lat - 52.15517440), 0.36 * (lon - 5.38720621)
    x = 155000 + 190094.945 * dl - 11832.228 * dp * dl - 114.221 * dp * dp * dl - 32.391 * dl ** 3 - 0.705 * dp - 2.340 * dp ** 3 * dl - 0.608 * dp * dl ** 3 + 0.148 * dp * dp * dl ** 3
    y = 463000 + 309056.544 * dp + 3638.893 * dl * dl + 73.077 * dp * dp - 157.984 * dp * dl * dl + 59.788 * dp ** 3 + 0.433 * dl - 6.439 * dp * dp * dl * dl - 0.032 * dp * dl + 0.092 * dl ** 4 - 0.054 * dp * dl ** 4
    return x, y


def bak_ahn():
    import numpy as np
    from PIL import Image
    hoeken = [naar_rd(*p) for p in [(BB['w'], BB['z']), (BB['o'], BB['z']), (BB['w'], BB['n']), (BB['o'], BB['n'])]]
    minX, maxX = math.floor(min(p[0] for p in hoeken)), math.ceil(max(p[0] for p in hoeken))
    minY, maxY = math.floor(min(p[1] for p in hoeken)), math.ceil(max(p[1] for p in hoeken))
    b, h = round((maxX - minX) / 7), round((maxY - minY) / 7)
    url = ('https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=dtm_05m&FORMAT=image/tiff' +
           f'&SUBSET=x({minX},{maxX})&SUBSET=y({minY},{maxY})&SCALESIZE=x({b}),y({h})')
    d = np.array(Image.open(io.BytesIO(haal(url, timeout=300))), dtype=np.float32)
    d[~((d > -100) & (d < 1000))] = np.nan
    for r in range(d.shape[0]):                    # gaten opvullen met de buren in dezelfde rij (zoals leesTiff)
        rij = d[r]; ok = ~np.isnan(rij)
        if ok.any(): rij[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), rij[ok])
    d = np.nan_to_num(d, nan=0.0)
    if d.max() - d.min() < 1: raise RuntimeError('AHN lijkt leeg')
    v = np.clip(np.round((d + 32768) * 256), 0, 2 ** 24 - 1).astype(np.uint32)       # terrarium: rood*256 + groen + blauw/256 - 32768
    rgb = np.stack([(v >> 16) & 255, (v >> 8) & 255, v & 255], axis=-1).astype(np.uint8)
    buf = io.BytesIO(); Image.fromarray(rgb, 'RGB').save(buf, 'PNG', optimize=True)
    bewaar('ahn.png', buf.getvalue(), binair=True)
    bewaar('ahn.json', json.dumps({'minX': minX, 'maxY': maxY, 'b': int(d.shape[1]), 'h': int(d.shape[0]), 'res': (maxX - minX) / d.shape[1], 'gemaakt': time.strftime('%Y-%m-%d')}))


if __name__ == '__main__':
    mislukt = []
    for naam, f in [('grens', bak_grens), ('ahn', bak_ahn), ('osm', bak_osm)]:
        print(naam + '…')
        try: f()
        except Exception as e: print(f'  {naam} niet gelukt: {e}'); mislukt.append(naam)
    if len(mislukt) == 3: sys.exit(1)
