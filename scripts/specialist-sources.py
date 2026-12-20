"""Extract public reference data into disposable records for the offline index."""
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import sqlite3
import sys
from zipfile import ZipFile

base = Path('work/special')
base.mkdir(parents=True, exist_ok=True)
files = {
    'birds.zip': ('https://hosted-datasets.gbif.org/datasets/ioc.zip', 'fd8b737c63498650f1325ae9a41860040b69e00da97c445d1d655d0608418169'),
    'airports.csv': ('https://davidmegginson.github.io/ourairports-data/airports.csv', 'd8a9cee539e81664fd926483579c010b4d0f861da198e9b13f66f2938a931f89'),
    'gnis.zip': ('https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/DomesticNames/DomesticNames_National_Text.zip', '282bf669cb7b9c7fce83e72636b912564a86cbf3888eb4831f130cb56bc5e102'),
    'itis.zip': ('https://www.itis.gov/downloads/itisSqlite.zip', '3d440b655a0263e6ebd11c5ccf37d167141bd2958af1e85fc2b5cfeed21c20b7'),
}
refresh = '--refresh' in sys.argv
selected = sys.argv[sys.argv.index('--source') + 1] if '--source' in sys.argv else None
if selected and (not refresh or selected not in files):
    sys.exit('Invalid refresh source')
for filename, (url, digest) in files.items():
    if selected and filename != selected:
        continue
    path = base / filename
    if not path.exists() or '--download' in sys.argv:
        import subprocess
        subprocess.run(['curl','-fsSL','--proto','=https','--max-time','240','--max-filesize','450000000','--retry','2',url,'-o',str(path)+'.part'],check=True)
        Path(str(path)+'.part').replace(path)
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):
            h.update(block)
    if h.hexdigest()!=digest and not refresh:
        sys.exit(f'{filename} changed. Review the release and license before updating its digest.')

def emit(scope, label, *aliases):
    print(json.dumps([scope,label,*aliases],ensure_ascii=False))

def table(archive,filename,sep):
    stream = io.TextIOWrapper(archive.open(filename),encoding='utf-8-sig')
    return csv.DictReader(stream, delimiter=sep, quoting=csv.QUOTE_NONE)

if selected in (None, 'gnis.zip'):
    with ZipFile(base/'gnis.zip') as z:
        for row in table(z,'Text/DomesticNames_National.txt','|'):
            kind,name = row['feature_class'],row['feature_name']
            if not name or '(historical)' in name or re.search(r'\b(unnamed|unknown)\b',name,re.I):
                continue
            if kind=='Lake' or (kind=='Reservoir' and re.search(r'\bLake\b',name)):
                emit('world/lakes',name)
            elif kind=='Stream' and re.search(r'\bRiver\b',name):
                emit('world/rivers',name)
            elif kind=='Summit' and re.search(r'\b(Mount|Mountain|Peak)\b',name):
                emit('mountains',name)
            elif kind in ('Island','Falls'):
                emit('world/islands' if kind=='Island' else 'discover/falls',name)

if selected in (None, 'airports.csv'):
    with (base/'airports.csv').open(encoding='utf-8-sig') as handle:
        for row in csv.DictReader(handle):
            if row['type'] not in ('large_airport','medium_airport','small_airport'):
                continue
            codes=[row['iata_code'],row['icao_code']]
            if row['type']=='small_airport' and not any(codes):
                continue
            emit('auto/fields/airports',row['name'],*[c for c in codes if re.fullmatch('[A-Z]{3,4}',c)])

if selected in (None, 'birds.zip'):
    with ZipFile(base/'birds.zip') as z:
        species = {r['col:ID']:[r['col:scientificName']] for r in table(z,'NameUsage.tsv','\t')
                   if r['col:rank']=='species' and r['col:status']=='accepted' and not r['col:extinct']}
        languages = ('eng','spa','fra','por') + (('deu','nld','zho') if refresh else ())
        for r in table(z,'VernacularName.tsv','\t'):
            names=species.get(r['col:taxonID'])
            if names is not None and r['col:language'] in languages:
                if r['col:language']=='eng':
                    names.insert(0,r['col:name'])
                else:
                    names.append(r['col:name'])
        for names in species.values():
            emit('lex/bird',*names)

if selected in (None, 'itis.zip'):
    # ITIS identifiers for accepted taxonomic ancestors. Restrict large groups to
    # species with a recorded English common name to keep the phone index compact.
    roots = {
        'fish': {159785,914180,161061,161039,161050,159696,622223},
        'mammal': {179913}, 'rodent':{180130}, 'insect':{99208}, 'reptile':{173747},
        'ocean':{180403,180615,180637,180640,180676,180547},
        'raptor':{175262,177848,823961}, 'amphibian':{173420}, 'snake':{174118},
    }
    db=base/'ITIS.sqlite'
    with ZipFile(base/'itis.zip') as z:
        member=next(n for n in z.namelist() if n.endswith('/ITIS.sqlite'))
        with z.open(member) as src,db.open('wb') as out:
            shutil.copyfileobj(src,out)
    connection=sqlite3.connect(db.as_uri()+'?mode=ro' if db.is_absolute() else db.resolve().as_uri()+'?mode=ro',uri=True)
    records=connection.execute("""SELECT u.tsn, u.complete_name,h.hierarchy_string,v.vernacular_name,v.language
    FROM vernaculars v JOIN taxonomic_units u ON u.tsn=v.tsn JOIN hierarchy h ON h.TSN=v.tsn
    WHERE u.rank_id=220 AND u.name_usage='valid' AND v.language IN ('English','Spanish','French','Portuguese')
    ORDER BY u.tsn, v.language, v.vern_id""")
    from itertools import groupby
    for _,group in groupby(records,lambda r:r[0]):
        rows=list(group)
        if rows[0][4]!='English':
            continue
        _,scientific,lineage,common,_=rows[0]
        path=set(map(int,lineage.split('-')))
        for scope,parents in roots.items():
            if not path.isdisjoint(parents):
                emit('lex/'+scope,common,scientific,*[r[3] for r in rows[1:]])
    connection.close()
