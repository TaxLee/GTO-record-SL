"""Validate the unshifted delayed mixture against direct accumulation, small100 only."""
import numpy as np
from pathlib import Path
import argparse,tempfile,subprocess,shutil,json
from late17 import run
def verify(folder,mixed,direct,keep):
    with np.load(folder/'map.npz') as a:w=dict(a)
    meta=json.loads((folder/'meta.json').read_text());M=meta['shape']
    assert M==[3,4]
    menu=dict(zip(meta['keys'],meta['public']))
    def expand(path):
        out={}
        with path.open('rb') as f:
            for k,(s,d,z,ac,h) in menu.items():
                width=meta['classes'][d];n=M[s];col=len(ac)
                ids=w['id'+str(d)];perm=w['perm'+str(d)]
                block=np.fromfile(f,dtype='<f8',count=width*col*n).reshape(width,col,n).transpose(0,2,1)
                out[k]=block[ids[:,None],w[f'hand{s}'][perm]]
            assert f.read(1)==b''
        return out
    views=[expand(path) for path in [mixed,direct,folder/'os50.bin',folder/'os100.bin']]
    report=[dict(actions=0,zero=0,mix=0.,realization=0.,conditional=0.,validReach1e5=0.,zeroDefault=0.) for _ in range(3)]
    for k,(s,d,_,a,_) in menu.items():
        i=np.arange(52**d);ids=w[f'id{d}'];perm=w[f'perm{d}'];valid=(ids[:,None]>=0)&w[f'valid{s}{d}'][ids[:,None],w[f'hand{s}'][perm]]
        seq=[]
        for table in views:
            r=np.ones((len(i),M[s]))
            for j in range(1,len(k)):
                prefix=k[:j]
                seat,street,*_=menu[prefix]
                if seat==s:r*=table[prefix][i//(52**(d-street)),:,int(k[j])]
            seq.append((table[k]*r[:,:,None])[valid])
        diff=abs(views[0][k]-views[1][k])[valid]
        zero=seq[1].sum(1)==0.
        ok=seq[1].sum(1)>=1.e-5
        rec=report[d];rec['actions']+=diff.size;rec['zero']+=int(zero.sum())
        for key,v in [('mix',abs(((1.-keep)*1275.*seq[2]+(3775.+keep*1275.)*seq[0])/5050.-seq[3])),
                       ('realization',abs(seq[0]-seq[1])),('conditional',diff),('validReach1e5',diff[ok]),
                       ('zeroDefault',abs(views[0][k][valid][zero]-1./len(a)))]:
            rec[key]=max(rec[key],float(v.max(initial=0.)))
    assert max(q['mix'] for q in report)<1.e-10
    assert max(q['realization'] for q in report)<1.e-10
    assert max(q['validReach1e5'] for q in report)<1.e-8
    return report
def test(src,folder,keep):
    with tempfile.TemporaryDirectory() as td:
        td=Path(td)
        code=src.read_text()
        update='sum[i]+=step*own.x[i]*p[i];'
        assert code.count(update)==1
        (td/'direct.cpp').write_text(code.replace(update,'sum[i]+=(step>50 ? 1.0 : '+str(keep)+')*step*own.x[i]*p[i];'))
        shutil.copyfile(folder/'public.bin',td/'public.bin')
        subprocess.run(['g++','-std=c++17','-Ofast','-fno-fast-math','-ffp-contract=off','-march=native',
            '-mprefer-vector-width=512','-fopenmp','-funroll-loops','-o',td/'direct',td/'direct.cpp'],check=True)
        subprocess.run([td/'direct',td,'100'],check=True)
        run(folder,50,100,td/'late.bin',keep)
        return verify(folder,td/'late.bin',td/'os100.bin',keep)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('source',type=Path);p.add_argument('folder',type=Path)
    p.add_argument('--keep',type=float,default=0.)
    a=p.parse_args();print(json.dumps(test(a.source,a.folder,a.keep),indent=2,allow_nan=False))
