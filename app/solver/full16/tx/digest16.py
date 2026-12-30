"""SHA-256 over raw arrays. A zipped and an unzipped NPZ have the same digest."""
from pathlib import Path
import argparse
import hashlib
import json
import numpy as np
from export16 import M,active,shape

def raw(path):
    with open(path,'rb') as src:
        return hashlib.file_digest(src,'sha256').hexdigest()

def normalized(path):
    h=hashlib.sha256()
    with np.load(path,allow_pickle=False) as data:
        assert set(data)=={row['k'] for row in M}
        for row in M:
            a=data[row['k']]
            assert a.shape==shape(row) and a.dtype==np.dtype('<f8')
            mask=active(row)
            assert np.all(a>=0.) and not np.any(a[~mask])
            assert np.abs(a.sum(2)[mask]-1.).max()<=1.e-12
            h.update(memoryview(np.ascontiguousarray(a)).cast('B'))
    return h.hexdigest()

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('steps',type=int,nargs='+')
    parser.add_argument('--check',action='store_true',help='verify available reference hashes')
    args=parser.parse_args()
    result={}
    for name in ['cache/input.bin','cache/menu.json','ref/cmd.txt']+[f'ref/native{i}.bin' for i in (1,2,4)]+[f'cache/step{i}.bin' for i in (1,2,4,*args.steps)]:
        result[name]=raw(name)
    for n in args.steps:
        name=f'out/dcfr_{n}.npz'
        result[name]=normalized(name)
    print(json.dumps(result,indent=2))
    if args.check:
        exp=json.loads(Path('evidence/digest16.json').read_text())
        changed=[name for name,value in result.items() if name in exp and value!=exp[name]]
        unknown=[name for name in result if name not in exp]
        if changed or unknown:
            raise SystemExit(f'SHA-256 mismatch {changed}, no reference {unknown}')
if __name__=='__main__':
    main()
