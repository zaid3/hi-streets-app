import argparse, csv, json, zipfile, collections, unicodedata, math, re
from urllib.parse import urlsplit
from pathlib import Path
parser=argparse.ArgumentParser(description='Read-only local exact-match contact review; never writes to Supabase.')
parser.add_argument('--overture-zip',type=Path,required=True)
parser.add_argument('--directory-csv',type=Path,required=True,help='Public directory match keys exported as listing_keys JSON arrays')
parser.add_argument('--output',type=Path,required=True)
args=parser.parse_args()
root=args.output.parent
root.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(args.overture_zip) as archive:
    with archive.open('overture-contact-preview.jsonl') as f:
        places=[json.loads(l) for l in f]
with args.directory_csv.open(encoding='utf-8-sig') as f:
    directory=[r for row in csv.DictReader(f) for r in json.loads(row['listing_keys'])]
def normalized(s):
    s=unicodedata.normalize('NFKC',str(s or '')).casefold().replace('&','and')
    return ''.join(c for c in s if c.isalnum())
def postcode(s):
    match=re.search(r'\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b',str(s or '').upper())
    return re.sub(r'\s','',match.group(1)) if match else None
def distance(a,b):
    lat=math.radians((a['lat']+b['lat'])/2)
    return 111195*math.hypot(a['lat']-b['lat'],(a['lng']-b['lng'])*math.cos(lat))
def phone(value):
    digits=re.sub(r'\D','',value)
    if digits.startswith('0044'): digits='0'+digits[4:]
    elif digits.startswith('44'): digits='0'+digits[2:]
    if len(digits) in (10,11) and digits.startswith(('01','02','03','08')): return digits
    return None
def website(value):
    try:
        u=urlsplit(value); host=u.hostname or ''
        if u.scheme not in ('https','http') or u.username or u.password or not host or '.' not in host: return None
        if any(host==d or host.endswith('.'+d) for d in ('google.com','google.co.uk','goo.gl','maps.app.goo.gl','facebook.com','instagram.com','yelp.com','yell.com','tripadvisor.com','tripadvisor.co.uk','example.com','example.org')): return None
        return value
    except ValueError: return None
def domain(value): return (urlsplit(value).hostname or '').removeprefix('www.')
pindex=collections.defaultdict(list)
for p in places:
    if p['name'] and p['confidence']>=.85: pindex[normalized(p['name'])].append(p)
dindex=collections.defaultdict(list)
for d in directory: dindex[normalized(d['name'])].append(d)
stats=collections.Counter(); candidates=[]; 
for d in directory:
    pkey=normalized(d['name'])
    if not pkey or len(pkey)<4: continue
    matches=[(distance(d,p),p) for p in pindex[pkey] if distance(d,p)<=30]
    if len(matches)!=1:
        stats['ambiguous_overture' if matches else 'no_near_match']+=1;continue
    dist,p=matches[0]
    if len([other for other in dindex[pkey] if distance(other,p)<=30])!=1:
        stats['ambiguous_directory']+=1;continue
    oposts={postcode(a.get('postcode')) for a in p['addresses'] if isinstance(a,dict) and a.get('postcode')}
    oposts.discard(None); dpost=postcode(d['address'])
    if dpost and oposts and dpost not in oposts:
        stats['conflicting_postcode']+=1;continue
    # Health contacts use individually corroborated official websites and NHS/CQC only.
    if d['category'] in ('health','pharmacy','dentist') or re.search(r'health|medical|hospital|physio|clinic|dentist|pharmacy|optician|care_home',p['category'] or '',re.I):
        stats['health_review']+=1;continue
    # Match a named, already mapped place, not a home or private individual.
    if p['category'] is None or re.search(r'private_residence|residential|home_address|personal',p['category'],re.I):
        stats['unclear_category']+=1;continue
    if not d['address'] or not dpost or not oposts:
        # Close points without corroborating postcode are review candidates only.
        stats['no_exact_postcode']+=1;continue
    # Require all source licenses to be public compatible; retain exact dataset/record identifiers.
    if not p.get('sources') or any(s.get('license') not in ('CDLA-Permissive-2.0','CC0-1.0','Apache-2.0') for s in p['sources']):
        stats['license_review']+=1;continue
    pn=sorted({v for v in map(phone,p['phones']) if v}); urls=sorted({v for v in map(website,p['websites']) if v})
    # multiple differing numbers or domains require manual review; no arbitrary choice.
    domains={domain(v) for v in urls}
    web=min(urls,key=lambda u:(len(u),u)) if len(domains)==1 else None
    tel=pn[0] if len(pn)==1 else None
    ems=sorted(set(e.lower() for e in p['emails'] if isinstance(e,str) and re.fullmatch(r'(info|contact|hello|enquiries|enquiry|sales|reception|office|support|customerservice|admin)@[a-z0-9.-]+\.[a-z]{2,}',e,re.I) and web and (domain(web)==e.split('@')[1].lower() or domain(web).endswith('.'+e.split('@')[1].lower()))))
    email=ems[0] if len(ems)==1 else None
    patch={k:v for k,v,need in [('phone',tel,d['needs_phone']),('website',web,d['needs_website']),('email',email,d['needs_email'])] if v and need}
    if not patch: stats['no_missing_supported_fields']+=1;continue
    candidates.append({'id':d['id'],'name':d['name'],'address':d['address'],'category':d['category'],'overture_id':p['id'],'overture_name':p['name'],'overture_category':p['category'],'postcode':dpost,'distance_m':round(dist,2),'confidence':p['confidence'],'patch':patch,'sources':[{k:s.get(k) for k in ('property','dataset','license','record_id','update_time')} for s in p['sources']]})
    stats['eligible']+=1
    for k in patch: stats['fill_'+k]+=1
# Final stricter pass rejects inconsistent street numbers and shared or premium-rate phones.
by_id={p['id']:p for p in places}
phone_frequency=collections.Counter(r['patch'].get('phone') for r in candidates if r['patch'].get('phone'))
def house_number(value):
    match=re.match(r'^\s*(\d+[a-z]?(?:\s*[-–]\s*\d+[a-z]?)?)\b',str(value or ''),re.I)
    return re.sub(r'\s','',match.group(1).lower()) if match else None
reviewed=[]
for r in candidates:
    p=by_id[r['overture_id']]
    number=house_number(r['address'])
    other_numbers={house_number(a.get('freeform')) for a in p['addresses'] if isinstance(a,dict)}
    other_numbers.discard(None)
    if number and other_numbers and number not in other_numbers:
        stats['street_number_conflict']+=1;continue
    patch=r['patch'].copy()
    if 'phone' in patch and (phone_frequency[patch['phone']]>1 or patch['phone'].startswith(('084','087'))):
        stats['shared_or_premium_phone']+=1;patch.pop('phone')
    if not patch:continue
    meta={'source':'Overture Maps Places','source_url':'https://docs.overturemaps.org/guides/places/','license_url':'https://docs.overturemaps.org/attribution/','release':p['source_release'],'overture_id':r['overture_id'],'confidence':r['confidence'],'match':'unique normalized name + same full postcode + within 30m; no conflicting street number','distance_m':r['distance_m'],'sources':r['sources'],'verified_participant':False}
    reviewed.append({'id':r['id'],'name':r['name'],'address':r['address'],'phone':patch.get('phone',''),'website':patch.get('website',''),'email':patch.get('email',''),'metadata':json.dumps(meta,ensure_ascii=False,separators=(',',':'))})
with args.output.open('w',encoding='utf-8',newline='') as f:
    w=csv.DictWriter(f,fieldnames=('id','name','address','phone','website','email','metadata'));w.writeheader();w.writerows(reviewed)
print(json.dumps({'directory_records':len(directory),'preview_matches':len(candidates),'reviewed_rows':len(reviewed),'phone_fields':sum(bool(x['phone']) for x in reviewed),'website_fields':sum(bool(x['website']) for x in reviewed),'email_fields':sum(bool(x['email']) for x in reviewed),'excluded':dict(stats)},indent=2))
