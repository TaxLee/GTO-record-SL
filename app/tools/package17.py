"""Package source, reduced audit tables and weighted turn/river profiles."""
from pathlib import Path
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
from hashlib import sha256
root=Path(__file__).resolve().parents[1]
solver=root/'solver'
full=solver/'full17'
files={f for f in full.rglob('*') if f.is_file() and '__pycache__' not in f.parts and f.suffix in
    {'.py','.md','.csv','.json','.sh','.cpp','.patch','.txt','.npz','.gz','.rows'}}
files.update(solver/f for f in ['TexasSolver-AGPL-3.0.txt','pocket-cfrplus.patch','pocket-dcfr-reach.patch','texas_console.mk',
    'wide/requirements.txt','wide/layout.py','wide/scenarios.json','wide/solve_os.py','wide/score.py','wide/export.py',
    'position15/cases.json','position15/NATIVE.md','position15/requirements.txt','position15/RANGES.md',
    'position15/pocket-weighted-flop.patch','full16/game16.py','full16/audit16.py','full16/measure16.py','full16/river16.py',
    'full16/spiel/prepare16.py','full16/spiel/paths16.py','full16/spiel/expand16.py',
    'full16/tx/setup16.py','full16/tx/replay16.cpp','full16/tx/prep16.py','full16/tx/pocket-native-snapshot.patch'])
files.update(solver/'position15'/f for f in ['make_ranges.py','cases.py','audit15.py','run_native.py','run_spiel.py','sample.py',
     'select15.py','weighted_flop.py','test_weighted.py','weighted_efg.py','weighted_score.py','dense15.cpp'])
# Include the whole client and tests so the package can be built outside the site.
files.update(f for f in (root/'src').glob('*') if f.is_file())
files.update(root/f for f in ['package.json','package-lock.json','tsconfig.json','index.html','sw.mjs','tests/flows.cjs'])
files.update(f for f in (root/'public').glob('*') if f.is_file() and f.suffix not in ('.zip','.html'))
files.add(root/'tools/package17.py')
files.add(root/'public/Pocket-Depth-1.7.html')
out=root/'public/Pocket-Solver-1.7.zip'
out.parent.mkdir(exist_ok=True)
sums=[]
with ZipFile(out,'w') as z:
    def add(key,data):
        info=ZipInfo('Pocket-Solver-1.7/'+key,(2026,12,30,0,0,0))
        info.external_attr=0o100644<<16
        z.writestr(info,data,compress_type=ZIP_DEFLATED,compresslevel=8)
        sums.append(sha256(data).hexdigest()+'  '+key+'\n')
    add('README.md',(full/'README.md').read_bytes())
    for f in sorted(files):add(str(f.relative_to(root)),f.read_bytes())
    add('SHA256SUMS',''.join(sums).encode())
with ZipFile(out) as z:assert z.testzip() is None
print(out.name,len(sums),out.stat().st_size)
assert out.stat().st_size < 24*1024**2
