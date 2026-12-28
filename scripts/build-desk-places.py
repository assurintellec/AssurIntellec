"""Build the static address packs. Python 3.10+, no third-party dependencies.

Usage: python3 scripts/build-desk-places.py /path/to/source-files
Input: GeoNames export/dump/{countryInfo.txt,admin1CodesASCII.txt,cities500.zip}
and export/zip/allCountries.zip, plus the unpacked libphonenumber-js 1.13.19
npm archive (package/). Sources and licenses in desk/places/sources.txt.
Keep the input files OUTSIDE the published assets folder.
"""
import collections, gzip, json, re, sys, unicodedata, zipfile
from pathlib import Path
from itertools import groupby

root = Path(__file__).resolve().parents[1] / 'desk'
out = root / 'places'
raw = Path(sys.argv[1])
out.mkdir(exist_ok=True)
vendor = root / 'vendor'
vendor.mkdir(exist_ok=True)
phone = raw/'package'
mobile = json.loads((phone/'metadata.min.json').read_text())['countries']
(vendor/'phone-1.13.19.js').write_bytes((phone/'bundle/libphonenumber-min.js').read_bytes().split(b'//# sourceMappingURL=')[0])
(vendor/'phone-licenses.txt').write_text('libphonenumber-js 1.13.19\nhttps://gitlab.com/catamphetamine/libphonenumber-js\n' +
 (phone/'LICENSE').read_text() + '\n\nNumbering metadata derived from Google libphonenumber.\nhttps://github.com/google/libphonenumber\n' + (phone/'LICENSE.Apache').read_text())

def rows(name):
    if name.endswith('.zip'):
        z = zipfile.ZipFile(raw/name)
        data = z.open(name.replace('.zip','.txt'))
    else:
        data = open(raw/name,'rb')
    with data:
        for line in data:
            if not line.startswith(b'#'):
                yield line.decode().rstrip('\r\n').split('\t')

def compact(val):
    return json.dumps(val, ensure_ascii=False, separators=(',',':')).encode()

def key(name):
    return ''.join(x for x in unicodedata.normalize('NFKD',name.casefold()) if x.isalnum())

countries = {x[0]:x[4] for x in rows('countryInfo.txt') if x[0] not in ('CS','AN')}
countries.update(NL='Netherlands',AC='Ascension Island',TA='Tristan da Cunha')
regions = collections.defaultdict(dict)
for k,name,ascii_name,_ in rows('admin1CodesASCII.txt'):
    cc, code = k.split('.',1)
    if cc in countries and code!='00':
        regions[cc][code] = {'IN.01':'Andaman and Nicobar Islands','DE.16':'Berlin'}.get(k,name)
regions['SG']={'SG':'Singapore'}
cities = collections.defaultdict(lambda:collections.defaultdict(dict))
for fields in rows('cities500.zip'):
    cc, code = fields[8],fields[10]
    if cc not in countries: continue
    name = fields[2] if cc=='IN' else fields[1]
    if cc=='SG': code='SG'
    if not regions[cc] or code in regions[cc]:
        city = cities[cc][regions[cc].get(code,countries[cc])]
        if 0<len(name)<=95 and int(fields[14])>city.get(name,-1): city[name]=int(fields[14])
for cc in countries:
    if not regions[cc]: regions[cc]={'00':countries[cc]}
    if cc in ('SG','AE','HK','GB','US','IN'):
        # Include common mailing names even when the gazetteer uses a longer name.
        for region,city in [('Singapore','Singapore'),('Dubai','Dubai'),('Abu Dhabi','Abu Dhabi'),('England','London'),('New York','New York'),('Delhi','New Delhi'),('Gujarat','Gandhinagar'),('Karnataka','Bengaluru'),('Haryana','Gurugram'),('Uttar Pradesh','Noida')]:
            if region in regions[cc].values(): cities[cc][region][city]=1000000
states = {cc:sorted(set(regions[cc].values()),key=key) for cc in countries}
names = {cc:{key(n):n for n in ls} for cc,ls in states.items()}
geoCodes = set('IN US GB FR JP IT NL PT RU BR RO TR ID KR PL LT UA AT CZ HR BG SK CH FI HU PK MD DK TH KE IE AZ LK BD MA EC PY BY PE BE ES PH CO EE LV NO'.split())
def region_name(cc,code,region):
    # Postal and administrative area codes are not the same in all countries.
    if cc=='ES':
        mapping=dict(AN='51',AR='52',AS='34',IB='07',CN='53',CB='39',CM='54',CL='55',CT='56',VC='60',EX='57',GA='58',RI='27',MD='29',MC='31',NC='32',PV='59')
        return regions[cc].get(mapping.get(code,code))
    if cc=='ID':
        return regions[cc].get(dict(zip('11 12 13 14 15 16 17 18 19 21 31 32 33 34 35 36 51 52 53 61 62 63 64 65 71 72 73 74 75 76 81 82 91 94'.split(),
                                      '01 26 24 37 05 32 03 15 35 40 04 30 07 10 08 33 02 17 18 11 13 12 14 42 31 21 38 22 34 41 28 29 39 36'.split())).get(code))
    if cc=='BG': region=region.split(' / ')[-1]
    if cc=='SK': region+=' Region'
    if cc in ('FR','JP','IN','US','GB','NL','MX','AT','BR','PL','RO','IT','PT') and code in regions[cc]:return regions[cc][code]
    if key(region) in names[cc]: return names[cc][key(region)]
    if cc in geoCodes and code in regions[cc]: return regions[cc][code]
    if cc=='DE' and code in ('BE','BY','BW','HE','NW','NI','RP','SL','SN','ST','SH','TH','BB','MV','HB','HH'):
        return regions[cc][dict(BE='16',BY='02',BW='01',HE='05',NW='07',NI='06',RP='08',SL='09',SN='13',ST='14',SH='10',TH='15',BB='11',MV='12',HB='03',HH='04')[code]]
    if cc=='MX' and code=='09':return 'Mexico City'
    if cc=='AU' and code=='ACT':return 'Australian Capital Territory'
    if cc=='NZ' and key(region+' Region') in names[cc]:return names[cc][key(region+' Region')]
    match=names[cc].get(key(region))
    if match: return match
    if len(states[cc])==1: return states[cc][0]
    return None

def norm_india(v):
    v=re.sub(r'\s*\([^)]*\)$','',v.strip()).strip()
    if v.isupper(): v=v.title()
    v=re.sub(r' City( Corporation)?$','',v)
    return {'Gandhi Nagar':'Gandhinagar','Ahmadabad':'Ahmedabad','Gurgaon':'Gurugram',
      'Kanpur Nagar':'Kanpur','Allahabad':'Prayagraj','Bangalore':'Bengaluru','Mysore':'Mysuru',
      'Bombay':'Mumbai','Baroda':'Vadodara','Poona':'Pune','Pondicherry':'Puducherry'}.get(v,v)

def india_candidates(pin,group):
    # PINs refer to delivery areas, which may span towns. Keep alternative
    # names alongside the main suggestion. Do not insert post offices as streets.
    options=collections.Counter()
    for code, district, town, office in group:
        d, t=norm_india(district),norm_india(town)
        if d in ('Leh','Kargil'):code='41'
        s=regions['IN'][code]
        if t.lower() in ('na','n/a','nil','-','unknown','none','not applicable','0',''):t=''
        if not d or d.lower() in ('na','n/a'): d=t or norm_india(office)
        if pin in ('743130','743136'):primary=office
        elif pin in ('394180','394185'):primary='Kamrej'
        elif pin in ('396191','396195'):primary='Vapi'
        elif pin=='400701':primary='Navi Mumbai'
        elif pin.startswith('395') and d=='Surat': primary='Surat'
        elif code=='07':primary='New Delhi' if t=='New Delhi' or pin=='110001' else 'Delhi'
        elif pin.startswith('560') and code=='19':primary='Bengaluru'
        elif pin.startswith('380') and code=='09':primary='Ahmedabad'
        elif pin.startswith('500') and code=='40':primary='Hyderabad'
        elif pin.startswith('600') and code=='25':primary='Chennai'
        elif pin.startswith('700') and code=='28':primary='Kolkata'
        elif pin.startswith('400') and d=='Mumbai':primary='Mumbai'
        elif pin.startswith('12200') and d=='Gurugram':primary=d
        elif pin=='396230' and code=='52':primary='Silvassa'
        elif pin=='462001':primary='Bhopal'
        elif pin=='201301':primary='Noida'
        elif d=='Coimbatore' and t.startswith(d):primary=d
        elif t and (t in cities['IN'][s] or t==d or t==norm_india(office)):primary=t
        else:primary=d or t
        for weight,v in [(10,primary),(2,d),(1,t)]:
            if v and len(v)<=95 and not re.search('[0-9:;/]',v):options[s,v]+=weight
    return options

def postal_rows(cc,lines):
    if cc not in countries or cc=='AE': return {}
    post=collections.defaultdict(list)
    by_city=collections.defaultdict(set)
    for region,entries in cities[cc].items():
        for city in entries:by_city[key(city)].add(region)
    region_cache={}
    for a in lines:
        pin=re.sub('[^0-9A-Z]','',a[1].upper())
        if not pin or len(pin)>16:continue
        place,region,code,admin2,admin3=a[2],a[3],a[4],a[5],a[7]
        if cc=='IN':
            post[pin].append((code,admin2,admin3,place));continue
        if cc=='SG':
            post[pin]=[('Singapore','Singapore')];continue
        if (code,region) not in region_cache:region_cache[code,region]=region_name(cc,code,region)
        s=region_cache[code,region]
        if cc in ('BD','PK','KE'):place=re.sub(' Gpo$','',place,flags=re.I)
        if cc=='IE':place=re.sub('^Dublin [0-9]+$','Dublin',place)
        if cc=='GB' and admin2=='Greater London':place='London'
        if cc=='CA':place=admin2 or place.split(' (')[0]
        if cc=='AU' and admin2 in ('Sydney','Melbourne','Brisbane','Adelaide','Perth','Hobart','Darwin'):place=admin2
        if cc=='MX' and admin3:place=admin3
        if cc in ('PT','KR','ID','TR') and admin2:place=admin2
        if cc=='JP' and admin2:place='Tokyo' if code=='40' and admin2.endswith(' Ku') else re.sub(r' (Shi|Ku|Gun)$','',admin2)
        if cc=='PL' and admin3:place=admin3
        if cc=='RU':place=re.sub(' [0-9]+$','',place)
        if cc=='ES' and admin3:place=admin3
        if not s and len(by_city[key(place)])==1:s=next(iter(by_city[key(place)]))
        if 0<len(place)<=95:post[pin].append((s,place))
    # Store pairs in a shared dictionary so large postal zones compress well.
    pairs={}; index={}
    for p,group in sorted(post.items()):
        ranking=india_candidates(p,group) if cc=='IN' else collections.Counter(group)
        if not ranking:continue
        codes=[]
        for (state,city), _ in ranking.most_common(12):
            state_id=states[cc].index(state) if state else -1
            codes.append(pairs.setdefault((state_id,city),len(pairs)))
        index[p]=codes[0] if len(codes)==1 else codes
    return {'names':list(pairs),'codes':index}

# Read one country at a time so we do not retain the worldwide source in RAM.
payload={}
stats={}
def add(cc,postal):
    if cc=='IN':
        for i in postal['codes'].values():
            r,city=postal['names'][i[0] if isinstance(i,list) else i]
            cities[cc][states[cc][r]].setdefault(city,0)
    if cc in ('AC','TA'):
        cities[cc][states[cc][0]][{'AC':'Georgetown','TA':'Edinburgh of the Seven Seas'}[cc]]=1
    citylist = [sorted(cities[cc][state],key=key) for state in states[cc]]
    if cc=='IN':
        assert len(states[cc])==36
        assert len(postal['codes'])>=19000
    stats[cc]=len(postal.get('codes',{}))
    payload[cc]=compact(dict(cities=citylist,**postal))
for cc,lines in groupby(rows('allCountries.zip'),lambda row:row[0]):
    if cc in countries:
        assert cc not in payload,cc
        add(cc,postal_rows(cc,lines))
for cc in countries:
    if cc not in payload:add(cc,{})
# India is a plain JSON asset. Other locations use on-demand compressed packs.
packs={'IN':'in.json'}
(out/'in.json').write_bytes(payload.pop('IN'))
batch={}
def flush():
    if not batch:return
    name='world-%02d.bin'%len(set(packs.values()))
    data=b'{'+b','.join(compact(cc)+b':'+value for cc,value in batch.items())+b'}'
    (out/name).write_bytes(gzip.compress(data, compresslevel=6,mtime=0))
    for cc in batch:packs[cc]=name
    batch.clear()
for cc in sorted(payload):
    if sum(map(len,batch.values()))+len(payload[cc])>670000:flush()
    batch[cc]=payload[cc]
flush()
catalog={cc:[countries[cc],mobile[cc][0] if cc in mobile else '',states[cc],packs[cc],stats[cc]] for cc in sorted(countries,key=lambda x:key(countries[x]))}
(out/'catalog.js').write_bytes(b'// Derived from GeoNames and libphonenumber-js. See sources.txt.\nconst deskPlaces = '+compact(catalog)+b';\n')
print(len(catalog),'countries and territories,',len(mobile),'calling regions,',sum(map(len,states.values())),'states,',sum(len(v) for c in cities.values() for v in c.values()),'places,',stats['IN'],'Indian PINs,',sum(stats.values()),'postal entries in',sum(n>0 for n in stats.values()),'countries/territories.')
