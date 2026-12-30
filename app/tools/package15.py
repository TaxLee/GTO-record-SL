"""Deterministic offline verification kit, two independent archives sharing one root."""
from pathlib import Path
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
from hashlib import sha256
root=Path(__file__).resolve().parents[1]
solver=root/'solver'
def add_tree(path):
    return {p for p in path.rglob('*') if p.is_file() and '__pycache__' not in p.parts
            and p.suffix in {'.npz','.npy','.py','.md','.csv','.json','.patch','.txt','.cpp'}}
position=add_tree(solver/'position15')
deep=add_tree(solver/'deep15')
m40={p for p in position if 'M40' in p.parts}
part1=position-m40
part2=deep|m40
for name in ['pocket-cfrplus.patch','pocket-dcfr-reach.patch','texas_console.mk','TexasSolver-AGPL-3.0.txt']:
    part1.add(solver/name)
for name in ['layout.py','scenarios.json','score.py','export.py','solve_os.py','metrics.json','requirements.txt']:
    part1.add(solver/'wide'/name)
for n in [40,120,400]:
    for pre in ['dcfr_','os']:
        part1.add(solver/'wide/out/flopQ'/f'{pre}{n}.npz')
for name in ['cards','evLogic','evPractice','evPractice.test','preflop15','preflop15.test','position15.test','equity','sidePots','model','logic','stakes']:
    part1.add(root/'src'/(name+'.ts'))
for name in ['preflop15','evData','evData15']:
    part1.add(root/'src'/(name+'.json'))
part1.add(root/'tools/package15.py')
assert part1.isdisjoint(part2)
def pack(idx,name,files):
    path=root/'public'/name
    lines=[]
    with ZipFile(path,'w') as z:
        def emit(key,b):
            meta=ZipInfo('Pocket-Solver-1.5/'+key,(2026,12,29,0,0,0))
            meta.external_attr=0o100644<<16
            z.writestr(meta,b,compress_type=ZIP_DEFLATED,compresslevel=7)
            lines.append(sha256(b).hexdigest()+'  '+key+'\n')
        if idx==1:emit('README.md',(solver/'position15/README.md').read_bytes())
        else:emit('三街数据说明.md','将本包与 Pocket-Solver-1.5.zip 合并解压到同一目录，两包无重名文件。按 README.md 复核。\n'.encode())
        for f in sorted(files):
            emit(str(f.relative_to(root)),f.read_bytes())
        emit('SHA256SUMS-'+str(idx),''.join(lines).encode())
    with ZipFile(path) as z:assert z.testzip() is None
    print(path.name,len(lines),path.stat().st_size,flush=True)
    assert path.stat().st_size<24*1024**2
pack(1,'Pocket-Solver-1.5.zip',part1)
pack(2,'Pocket-Deep-1.5.zip',part2)
