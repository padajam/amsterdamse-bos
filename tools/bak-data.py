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


def bak_bruggen():
    """Lijst van bruggen voor het zoekmenu: parallelle bruggen (wandel-, fiets-, ruiterpad) samen als één plek,
    met het brugnummer of de naam uit OpenStreetMap, anders 'Brug bij' de dichtstbijzijnde naam."""
    from shapely.geometry import shape, Point, LineString, Polygon
    kx = math.cos(math.radians(52.31)) * 111320; ky = 111320
    m = lambda p: (p[0] * kx, p[1] * ky)
    els = json.load(open(os.path.join(DATA, 'osm.json'), encoding='utf-8'))['elementen']
    grens = [shape(g) for g in json.load(open(os.path.join(DATA, 'grens.json')))['geometrieen']]
    grens += [Polygon(el['g']) for el in els if (el.get('tags') or {}).get('name') == 'Schinkelbos' and el.get('g') and len(el['g']) > 3]
    in_bos = lambda lon, lat: any(g.buffer(0).contains(Point(lon, lat)) for g in grens)
    SOORT = {'footway': 'wandelpad', 'path': 'wandelpad', 'pedestrian': 'wandelpad', 'track': 'wandelpad', 'cycleway': 'fietspad',
             'bridleway': 'ruiterpad', 'service': 'weg', 'residential': 'weg', 'tertiary': 'weg', 'unclassified': 'weg', 'living_street': 'weg', 'secondary': 'weg'}
    namen = []                                    # benoemde plekken in meters, voor 'Brug bij ...'
    for el in els:
        t = el.get('tags') or {}
        if el['type'] != 'way' or not t.get('name') or not el.get('g') or len(el['g']) < 2 or t.get('bridge') not in (None, 'no'): continue
        if t.get('highway') in ('motorway', 'motorway_link', 'trunk', 'primary', 'primary_link'): continue
        geo = Polygon([m(p) for p in el['g']]) if t.get('natural') == 'water' and len(el['g']) > 3 else LineString([m(p) for p in el['g']])
        namen.append((0 if t.get('natural') == 'water' or t.get('waterway') else 1, t['name'], geo))
    losse = []
    for el in els:
        t = el.get('tags') or {}
        if el['type'] != 'way' or t.get('bridge') in (None, 'no') or t.get('highway') not in SOORT or not el.get('g'): continue
        g = el['g']; mid = g[len(g) // 2] if len(g) > 2 else [(g[0][0] + g[-1][0]) / 2, (g[0][1] + g[-1][1]) / 2]
        if not in_bos(*mid): continue
        lengte = LineString([m(p) for p in g]).length
        if lengte < 2: continue
        losse.append({'mid': mid, 'ref': t.get('ref') if (t.get('ref') or '').isdigit() else None,
                      'naam': t.get('bridge:name') or (t['name'] if 'brug' in (t.get('name') or '').lower() else None),
                      'soort': SOORT[t['highway']], 'lengte': lengte})
    groepen = []
    for b in losse:                               # samenvoegen binnen 30 m
        p = m(b['mid'])
        for gr in groepen:
            if math.dist(p, gr['p']) < 30: gr['delen'].append(b); break
        else: groepen.append({'p': p, 'delen': [b]})
    uit = []
    for gr in groepen:
        d = gr['delen']; ref = next((b['ref'] for b in d if b['ref']), None); naam = next((b['naam'] for b in d if b['naam']), None)
        if ref and naam: label = f'Brug {ref} ({naam})'
        elif ref: label = f'Brug {ref}'
        elif naam: label = naam
        else:
            pt = Point(gr['p']); kand = sorted((n[2].distance(pt) + (0 if n[0] == 0 else 15), n[1]) for n in namen if n[2].distance(pt) < 600)
            label = f'Brug bij {kand[0][1]}' if kand else 'Brug'
        soorten = sorted({b['soort'] for b in d}, key=['wandelpad', 'fietspad', 'ruiterpad', 'weg'].index)
        lon = sum(b['mid'][0] for b in d) / len(d); lat = sum(b['mid'][1] for b in d) / len(d)
        uit.append({'naam': label, 'soort': soorten, 'lengte': round(max(b['lengte'] for b in d)), 'lon': round(lon, 6), 'lat': round(lat, 6), 'nummer': ref})
    tel = {}
    for b in uit: tel[b['naam']] = tel.get(b['naam'], 0) + 1
    gezien = {}
    for b in sorted(uit, key=lambda b: (-b['lat'], b['lon'])):       # zelfde naam: nummeren van noord naar zuid
        if tel[b['naam']] > 1: gezien[b['naam']] = gezien.get(b['naam'], 0) + 1; b['naam'] += f" ({gezien[b['naam']]})"
    uit.sort(key=lambda b: (b['nummer'] is None, int(b['nummer'] or 0), b['naam']))
    for b in uit: b.pop('nummer')
    bewaar('bruggen.json', json.dumps(uit, ensure_ascii=False, separators=(',', ':')))


POI_QUERY = ('[out:json][timeout:90];(' +
    'nwr["amenity"~"^(cafe|restaurant|bar|pub|biergarten|fast_food|ice_cream|bicycle_rental|boat_rental|theatre|arts_centre|community_centre|events_venue)$"]["name"]{bb};' +
    'nwr["shop"]["name"]{bb};' +
    'nwr["leisure"~"^(sports_centre|stadium|pitch|horse_riding|golf_course|marina|playground|swimming_area|swimming_pool|water_park|track|fitness_centre|nature_reserve|garden|sports_hall|ice_rink|bird_hide|picnic_site|dog_park)$"]["name"]{bb};' +
    'nwr["tourism"]["name"]{bb};nwr["sport"]["name"]{bb};nwr["club"]["name"]{bb};nwr["office"]["name"]{bb};nwr["craft"]["name"]{bb};' +
    'nwr["historic"]["name"]{bb};nwr["building"]["name"]{bb};nwr["man_made"~"^(tower|windmill|watermill)$"]["name"]{bb};' +
    ');out center tags qt;')


def soort_plek(t):
    """(groep, icoon, omschrijving) voor het zoekmenu"""
    a, l, sh, to, sp = t.get('amenity'), t.get('leisure'), t.get('shop'), t.get('tourism'), t.get('sport')
    if t.get('club') == 'scout': return 'Spelen en natuur', '⚜️', 'Scouting'
    if to == 'information': return None                 # informatieborden en routepunten: geen plek om naartoe te gaan
    if a in ('cafe', 'restaurant', 'bar', 'pub', 'biergarten', 'fast_food', 'ice_cream'):
        return 'Eten en drinken', {'ice_cream': '🍦', 'cafe': '☕', 'bar': '🍺', 'pub': '🍺', 'biergarten': '🍺'}.get(a, '🍽️'), {'cafe': 'Café', 'restaurant': 'Restaurant', 'ice_cream': 'IJs', 'fast_food': 'Snacks', 'biergarten': 'Terras'}.get(a, 'Café')
    if a in ('bicycle_rental', 'boat_rental') or sh in ('bicycle', 'boat'):
        return 'Ondernemers', '🚲' if 'bicycle' in (a or sh) else '🛶', 'Fietsverhuur' if 'bicycle' in (a or sh) else 'Botenverhuur'
    if l in ('horse_riding',) or sp == 'equestrian': return 'Sport', '🐎', 'Manege / paardrijden'
    if l in ('sports_centre', 'stadium', 'pitch', 'track', 'fitness_centre', 'sports_hall', 'ice_rink', 'golf_course', 'swimming_pool') or sp or t.get('club') == 'sport':
        ICO = {'rowing': '🚣', 'canoe': '🛶', 'hockey': '🏑', 'field_hockey': '🏑', 'soccer': '⚽', 'tennis': '🎾', 'golf': '⛳', 'swimming': '🏊', 'athletics': '🏃', 'climbing': '🧗', 'baseball': '⚾', 'cricket': '🏏', 'rugby': '🏉', 'archery': '🏹', 'ice_skating': '⛸️', 'equestrian': '🐎', 'cycling': '🚴'}
        NL = {'rowing': 'roeien', 'canoe': 'kanoën', 'hockey': 'hockey', 'field_hockey': 'hockey', 'soccer': 'voetbal', 'tennis': 'tennis', 'golf': 'golf', 'swimming': 'zwemmen', 'athletics': 'atletiek', 'climbing': 'klimmen', 'baseball': 'honkbal', 'cricket': 'cricket', 'rugby': 'rugby', 'archery': 'handboogschieten', 'ice_skating': 'schaatsen', 'cycling': 'wielrennen', 'korfball': 'korfbal', 'softball': 'softbal', 'running': 'hardlopen', 'climbing_adventure': 'klimbos', 'gymnastics': 'turnen', 'padel': 'padel', 'field_hockey;soccer': 'hockey', 'multi': 'diverse sporten'}
        eerste = (sp or '').split(';')[0]
        return 'Sport', ICO.get(eerste, '🏅'), 'Sport' + (': ' + NL.get(eerste, eerste.replace('_', ' ')) if eerste else '')
    if l == 'marina': return 'Sport', '⛵', 'Jachthaven'
    if to in ('camp_site', 'caravan_site'): return 'Ondernemers', '🏕️', 'Camping'
    if to in ('hotel', 'hostel', 'guest_house'): return 'Ondernemers', '🛏️', 'Overnachten'
    if a in ('theatre', 'arts_centre', 'events_venue', 'community_centre') or to in ('museum', 'gallery', 'artwork', 'attraction', 'viewpoint', 'zoo', 'information'):
        return 'Bezienswaardig', {'theatre': '🎭', 'museum': '🏛️', 'artwork': '🗿', 'viewpoint': '👀', 'zoo': '🐐', 'information': 'ℹ️'}.get(a or to, '⭐'), {'theatre': 'Theater', 'museum': 'Museum', 'artwork': 'Kunstwerk', 'viewpoint': 'Uitzichtpunt', 'zoo': 'Dieren', 'information': 'Informatie', 'attraction': 'Bezienswaardigheid', 'events_venue': 'Evenementen'}.get(a or to, 'Bezienswaardig')
    if t.get('historic'): return 'Bezienswaardig', '🏛️', 'Monument'
    if l in ('playground', 'water_park', 'swimming_area', 'picnic_site', 'dog_park'): return 'Spelen en natuur', {'playground': '🛝', 'swimming_area': '🏖️', 'water_park': '💦', 'picnic_site': '🧺', 'dog_park': '🐕'}[l], {'playground': 'Speeltuin', 'swimming_area': 'Zwemplek', 'water_park': 'Waterspeelplaats', 'picnic_site': 'Picknickplek', 'dog_park': 'Hondenlosloopgebied'}[l]
    if l in ('nature_reserve', 'garden', 'bird_hide'): return 'Spelen en natuur', '🌿' if l != 'bird_hide' else '🐦', {'nature_reserve': 'Natuurgebied', 'garden': 'Tuin', 'bird_hide': 'Vogelkijkhut'}[l]
    if sh or t.get('office') or t.get('craft'): return 'Ondernemers', '🏪', 'Bedrijf'
    if t.get('man_made'): return 'Bezienswaardig', '🗼', 'Toren'
    if t.get('building'): return 'Gebouwen', '🏠', 'Gebouw'
    return None


WEG_NAMEN = re.compile(r'^(oefenveld|veld \d+.*|.+ veld|kantoor amsterdamse bos|startpunt .*|raadhuis amstelveen)$', re.I)


def schoon_plekken(uit, strikt_binnen):
    """Rommel eruit: losse sportvelden, informatieborden, dubbele namen; bedrijven en gebouwen alleen echt in het Bos."""
    schoon, gezien = [], set()
    for p in uit:
        if WEG_NAMEN.match(p['naam']) or re.search(r'\d{4}$', p['naam']) and '.' in p['naam']: continue
        if p['sub'] == 'Informatie': continue
        if p['groep'] in ('Gebouwen',) or p['sub'] == 'Bedrijf':
            if not strikt_binnen(p['lon'], p['lat']): continue
        if p['naam'].lower().endswith('groep') and p['groep'] == 'Bezienswaardig': p.update(groep='Spelen en natuur', ico='⚜️', sub='Scouting')
        sleutel = p['naam'].lower().replace(' ', '')
        if sleutel in gezien: continue
        gezien.add(sleutel); schoon.append(p)
    return schoon


def bak_plekken():
    """Bedrijven, sport, horeca en bezienswaardigheden met een naam, binnen het Bos (± 50 m marge)."""
    from shapely.geometry import shape, Point, Polygon
    from shapely.ops import unary_union
    els = overpass(POI_QUERY.replace('{bb}', f'({BB_TXT})'))['elements']
    osm = json.load(open(os.path.join(DATA, 'osm.json'), encoding='utf-8'))['elementen']
    vl = [shape(g).buffer(0) for g in json.load(open(os.path.join(DATA, 'grens.json')))['geometrieen']]
    vl += [Polygon(el['g']).buffer(0) for el in osm if (el.get('tags') or {}).get('name') == 'Schinkelbos' and el.get('g') and len(el['g']) > 3]
    gebied = unary_union(vl).buffer(0.0007)
    uit, gezien = [], set()
    for el in els:
        t = el.get('tags') or {}
        lon, lat = (el['lon'], el['lat']) if 'lon' in el else (el.get('center', {}).get('lon'), el.get('center', {}).get('lat'))
        if lon is None or not gebied.contains(Point(lon, lat)): continue
        s = soort_plek(t)
        if not s or t.get('name') in ('Amsterdamse Bos', 'Schinkelbos'): continue
        groep, ico, sub = s
        sleutel = t['name'].lower()
        dubbel = next((p for p in uit if p['naam'].lower() == sleutel and abs(p['lat'] - lat) < 0.002 and abs(p['lon'] - lon) < 0.003), None)
        if dubbel:
            if dubbel['groep'] == 'Gebouwen' and groep != 'Gebouwen': dubbel.update(groep=groep, ico=ico, sub=sub)
            continue
        uit.append({'naam': t['name'], 'groep': groep, 'ico': ico, 'sub': sub, 'lon': round(lon, 6), 'lat': round(lat, 6),
                    **({'web': t.get('website') or t.get('contact:website')} if (t.get('website') or t.get('contact:website')) else {})})
    strikt = unary_union(vl)
    uit = schoon_plekken(uit, lambda lon, lat: strikt.contains(Point(lon, lat)))
    volg = ['Eten en drinken', 'Ondernemers', 'Sport', 'Bezienswaardig', 'Spelen en natuur', 'Gebouwen']
    uit.sort(key=lambda p: (volg.index(p['groep']), p['naam'].lower()))
    if len(uit) < 10: raise RuntimeError(f'verdacht weinig plekken: {len(uit)}')
    bewaar('plekken.json', json.dumps(uit, ensure_ascii=False, separators=(',', ':')))


GEBOUW_TAGS = ('building', 'name', 'height', 'building:levels', 'roof:shape', 'amenity', 'leisure', 'sport', 'shop', 'tourism', 'club')


def bak_gebouwen():
    """Voetafdrukken van alle gebouwen in het Bos en tot 100 m erbuiten, met soort, naam en hoogte."""
    from shapely.geometry import shape, Polygon, Point
    from shapely.ops import unary_union
    from shapely.affinity import scale
    q = f'[out:json][timeout:120];(way["building"]({BB_TXT});rel["building"]({BB_TXT}););out geom tags qt;'
    els = overpass(q)['elements']
    kx = math.cos(math.radians(52.31)) * 111320; ky = 111320
    osm = json.load(open(os.path.join(DATA, 'osm.json'), encoding='utf-8'))['elementen']
    vl = [shape(g).buffer(0) for g in json.load(open(os.path.join(DATA, 'grens.json')))['geometrieen']]
    vl += [Polygon(el['g']).buffer(0) for el in osm if (el.get('tags') or {}).get('name') == 'Schinkelbos' and el.get('g') and len(el['g']) > 3]
    grens = scale(unary_union(vl), kx, ky, origin=(0, 0))
    gebied, binnen = grens.buffer(100), grens
    uit = []
    for el in els:
        if el['type'] == 'way': ring = el.get('geometry') or []
        else: ring = next((m.get('geometry') for m in el.get('members', []) if m.get('role') == 'outer' and m.get('geometry')), [])
        ring = [(round(p['lon'], 6), round(p['lat'], 6)) for p in ring if p]
        if len(ring) < 4: continue
        pm = Polygon([(x * kx, y * ky) for x, y in ring])
        if not pm.is_valid: pm = pm.buffer(0)
        if pm.is_empty or not gebied.intersects(pm): continue
        t = {k: v for k, v in (el.get('tags') or {}).items() if k in GEBOUW_TAGS}
        c = pm.centroid
        uit.append({'r': ring, 't': t, 'b': bool(binnen.contains(Point(c.x, c.y)))})
    if len(uit) < 50: raise RuntimeError(f'verdacht weinig gebouwen: {len(uit)}')
    print(f'  {len(uit)} gebouwen, waarvan {sum(g["b"] for g in uit)} in het Bos')
    bewaar('gebouwen.json', json.dumps(uit, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    mislukt = []
    for naam, f in [('grens', bak_grens), ('ahn', bak_ahn), ('osm', bak_osm)]:
        print(naam + '…')
        try: f()
        except Exception as e: print(f'  {naam} niet gelukt: {e}'); mislukt.append(naam)
    for naam, f in [('bruggen', bak_bruggen), ('plekken', bak_plekken), ('gebouwen', bak_gebouwen)]:
        print(naam + '…')
        try: f()
        except Exception as e: print(f'  {naam} niet gelukt: {e}')
    if len(mislukt) == 3: sys.exit(1)
