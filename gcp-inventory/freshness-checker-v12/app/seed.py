"""One-time seed of inventory.* from the repo snapshot (run from a workstation with bq load rights).
usage: python app/seed.py <inventory.snapshot.json.gz> <out_dir> <source_commit>
Writes NDJSON files for units / unit_facts / unit_events / dealers / snapshot_meta; deploy.sh loads them with bq load."""
import json, gzip, sys, os, datetime as D, hashlib, collections as C
from urllib.parse import urlparse
src, out, commit = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
NOW = D.datetime.now(D.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%fZ')
RUN = 'seed-' + D.datetime.now(D.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
snap = json.load(gzip.open(src))
units = snap['units']
FACTS = ['priceUsd','msrpUsd','lengthFt','dryWeightLbs','gvwrLbs','hitchWeightLbs','sleeps','slideouts','freshWaterGal',
         'greyWaterGal','blackWaterGal','bunkhouse','entryDoors','solar','lithiumBattery','generator','fourSeason','outdoorKitchen']
def fv(u, k):
    f = u.get(k) or {}
    return f.get('value') if isinstance(f, dict) else None
def host(url): return urlparse(url).netloc.lower() if url else None
fu = open(f'{out}/units.ndjson','w'); ff = open(f'{out}/unit_facts.ndjson','w'); fe = open(f'{out}/unit_events.ndjson','w')
st = C.Counter(); dealers = C.defaultdict(lambda: {'ids':set(),'names':set(),'withUrl':0,'total':0})
ids = set()
for u in units:
    assert u['id'] not in ids, u['id']; ids.add(u['id'])
    p = u['provenance']; url = p.get('listingUrl'); h = host(url)
    status = 'active' if url else 'unverifiable'
    reason = 'seeded_from_snapshot' if url else 'no_listing_url'
    st[status] += 1
    d = u.get('dealer') or {}
    row = {'unitId':u['id'],'vin':u.get('vin'),'stockNumber':u.get('stockNumber'),'title':u.get('title'),'year':u.get('year'),
           'make':u.get('make'),'model':u.get('model'),'trim':u.get('trim'),'floorplanCode':u.get('floorplanCode'),'rvType':u.get('rvType'),
           'condition':u.get('condition'),'dealerStatus':u.get('status'),
           **{k:fv(u,k) for k in ['priceUsd','msrpUsd','lengthFt','dryWeightLbs','gvwrLbs','hitchWeightLbs','sleeps','slideouts']},
           'dealerId':d.get('id'),'dealerName':d.get('name'),'dealerCity':d.get('city'),'dealerState':d.get('state'),'dealerLat':d.get('lat'),'dealerLng':d.get('lng'),
           'dealerDomain':p.get('dealerDomain'),'listingUrl':url,'listingHost':h,'harvestMethod':p.get('harvestMethod'),'lastSeenBasis':p.get('lastSeenBasis'),
           'firstSeenAt':p.get('firstSeenAt'),'lastSeenAt':p.get('lastSeenAt'),'verifiedAt':p.get('verifiedAt'),'verifiedVia':p.get('verifiedVia'),
           'status':status,'statusReason':reason,'statusChangedAt':NOW,'lastCheckedAt':None,'lastCheckResult':None,'lastCheckRunId':None,
           'priceFact':None,'doc':json.dumps(u, ensure_ascii=True, separators=(',',':')),'seededAt':NOW,'updatedAt':NOW}
    fu.write(json.dumps(row)+'\n')
    obs0 = p.get('lastSeenAt')
    def fact(field, f):
        if not isinstance(f, dict) or f.get('value') is None: return
        ff.write(json.dumps({'unitId':u['id'],'field':field,'value':f['value'],'source':f.get('source'),'confidence':f.get('confidence'),
                             'sourceUrl':f.get('sourceUrl'),'observedAt':f.get('observedAt') or obs0,'note':f.get('note'),'runId':RUN,'insertedAt':NOW})+'\n')
        st['facts'] += 1
    for k in FACTS: fact(k, u.get(k))
    for grp in ('powertrain','towing'):
        for k, f in (u.get(grp) or {}).items(): fact(f'{grp}.{k}', f)
    fact('provenance.lastSeenAt', {'value':obs0,'source':'dealer_listing','confidence':'high' if p.get('lastSeenBasis')=='dealer_page_verified' else 'medium',
                                   'sourceUrl':url,'observedAt':obs0,'note':f"seeded; basis {p.get('lastSeenBasis')}"})
    fe.write(json.dumps({'eventId':hashlib.sha1((RUN+u['id']).encode()).hexdigest(),'unitId':u['id'],'eventType':'seeded','observedAt':NOW,'runId':RUN,
                         'listingUrl':url,'finalUrl':None,'httpStatus':None,'oldValue':None,'newValue':{'status':status},'detail':reason})+'\n')
    key = h or ('nourl:'+(p.get('dealerDomain') or ''))
    dd = dealers[key]; dd['total'] += 1; dd['withUrl'] += 1 if url else 0
    if d.get('id'): dd['ids'].add(d['id'])
    if d.get('name'): dd['names'].add(d['name'])
fu.close(); ff.close(); fe.close()
with open(f'{out}/dealers.ndjson','w') as f:
    for k, dd in dealers.items():
        if k.startswith('nourl:'): continue
        plat = 'camping_world' if 'campingworld.com' in k else None
        f.write(json.dumps({'domain':k,'dealerIds':sorted(dd['ids'])[:50],'names':sorted(dd['names'])[:20],'unitsWithUrl':dd['withUrl'],'unitsTotal':dd['total'],
                            'platform':plat,'rateLimitPerSec':0.6,'maxConcurrent':2,'queueName':None,'queueKind':None,'robotsNote':None,'lastBotWallAt':None,'updatedAt':NOW})+'\n')
hdr = {k:v for k,v in snap.items() if k!='units'}
with open(f'{out}/snapshot_meta.ndjson','w') as f:
    f.write(json.dumps({'id':'source','schemaVersion':snap['schemaVersion'],'builtAt':snap['builtAt'],'header':json.dumps(hdr,ensure_ascii=True,separators=(',',':')),
                        'sourceCommit':commit,'loadedAt':NOW})+'\n')
with open(f'{out}/runs.ndjson','w') as f:
    f.write(json.dumps({'runId':RUN,'kind':'seed','startedAt':NOW,'finishedAt':NOW,'status':'ok','stats':json.dumps({'units':len(units),**st,'dealers':len(dealers)}),
                        'note':f'seeded from lib/agent-core/data/inventory.snapshot.json.gz @ {commit}'})+'\n')
print(json.dumps({'runId':RUN,'units':len(units),**st,'hostsWithUrl':sum(1 for k in dealers if not k.startswith('nourl:'))}))
