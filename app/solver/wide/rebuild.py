"""Rebuild all training pools and check every normalized profile, without invoking C++."""
import os, subprocess, sys
from pathlib import Path
import json

def main():
    here=Path(__file__).resolve().parent
    os.chdir(here)
    for name in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS']:os.environ[name]='1'
    def run(*args):
        subprocess.run([sys.executable,'-u',*args],check=True)
    run('-m','unittest','-v','test_wide')
    run('export.py')
    run('validate.py','--all','--out','rebuilt.json')
    ref=json.loads(Path('metrics.json').read_text(encoding='utf8'))
    data=json.loads(Path('rebuilt.json').read_text(encoding='utf8'))
    def same(a,b,path=''):
        if isinstance(a,list):
            assert len(a)==len(b),path
            for i,(x,y) in enumerate(zip(a,b)):same(x,y,path+'/'+str(i))
        elif isinstance(a,dict):
            assert set(a)==set(b),path
            for k in a:same(a[k],b[k],path+'/'+k)
        elif isinstance(a,float):
            assert abs(a-b)<1.e-8,(path,a,b)
        else:assert a==b,(path,a,b)
    same(ref,data)
    for mode,label in [('','linear'),('-dcfr','dcfr'),('-best','best')]:
        rows=json.loads(Path('train'+mode+'.json').read_text(encoding='utf8'))
        assert len(rows)==len(ref)
        for game,record in zip(rows,ref):
            target=record['tsEngine'] if label=='best' else label
            assert game['tsEngine']==target
            same(game['ts'],record[target])
            same(game['os'],record['os'])
    print('All three pools and numerical controls checked.')
if __name__=='__main__':main()
