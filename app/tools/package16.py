"""Package source, reduced audit tables and conditional river profiles."""
from pathlib import Path
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
from hashlib import sha256
root=Path(__file__).resolve().parents[1]
solver=root/'solver'
full=solver/'full16'
files={f for f in full.rglob('*') if f.is_file() and '__pycache__' not in f.parts and f.suffix in
    {'.py','.md','.csv','.json','.sh','.cpp','.patch','.txt','.npz','.gz'}}
files.update(solver/f for f in ['TexasSolver-AGPL-3.0.txt','pocket-cfrplus.patch','pocket-dcfr-reach.patch','texas_console.mk',
    'wide/requirements.txt','wide/layout.py','wide/scenarios.json','wide/solve_os.py','wide/score.py','wide/export.py',
    'position15/cases.json','position15/NATIVE.md','position15/requirements.txt','position15/RANGES.md',
    'position15/pocket-weighted-flop.patch','position15/out/U40/equity.npy','position15/out/U40/dcfr_3200.npz',
    'position15/out/U40/os3200.npz'])
files.update(solver/'position15'/f for f in ['make_ranges.py','cases.py','audit15.py','run_native.py','run_spiel.py','sample.py',
     'select15.py','weighted_flop.py','test_weighted.py','weighted_efg.py','weighted_score.py','dense15.cpp'])
files.update(root/'src'/f for f in ['evData16.json','preflop15.json','preflop15.ts','evLogic.ts','evPractice.ts','evData.json','evData15.json',
    'full16.test.ts','cards.ts','Full16.tsx','Decision.tsx','full16.css','equity.ts','logic.ts','model.ts','sidePots.ts','stakes.ts'])
files.add(root/'tools/package16.py')
out=root/'public/Pocket-Solver-1.6.zip'
out.parent.mkdir(exist_ok=True)
sums=[]
with ZipFile(out,'w') as z:
    def add(key,data):
        info=ZipInfo('Pocket-Solver-1.6/'+key,(2026,12,30,0,0,0))
        info.external_attr=0o100644<<16
        z.writestr(info,data,compress_type=ZIP_DEFLATED,compresslevel=8)
        sums.append(sha256(data).hexdigest()+'  '+key+'\n')
    add('README.md',(full/'README.md').read_bytes())
    for f in sorted(files):add(str(f.relative_to(root)),f.read_bytes())
    add('SHA256SUMS',''.join(sums).encode())
with ZipFile(out) as z:assert z.testzip() is None
print(out.name,len(sums),out.stat().st_size)
assert out.stat().st_size < 24*1024**2
