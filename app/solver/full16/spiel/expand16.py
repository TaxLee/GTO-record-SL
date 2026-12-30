"""Restore per-card, per-hand, per-history policies from exact canonical classes."""
import numpy as np,json,time,zipfile
from pathlib import Path
def expand(folder,step):
 folder=Path(folder)
 meta=json.loads((folder/'meta.json').read_text())
 with np.load(folder/'map.npz') as z: maps=dict(z)
 with open(folder/f'os{step}.bin','rb') as f:
  for k,(s,d,z,actions,hist) in zip(meta['keys'],meta['public']):
   c,n,m=meta['classes'][d],meta['shape'][s],len(actions)
   a=np.fromfile(f,dtype='<f8',count=c*n*m).reshape(c,m,n).transpose(0,2,1)
   a[~maps[f'valid{s}{d}']]=0
   ids=maps['id'+str(d)]
   perm=maps['perm'+str(d)]
   y=a[np.maximum(0,ids)[:,None],maps['hand'+str(s)][perm]]
   y[ids<0]=0.
   assert np.isfinite(y).all() and y.min()>=0 and np.max(abs(y.sum(axis=2)-(y.sum(axis=2)>0)))<1e-12
   yield k,y
  assert not f.read(1)
def save(folder,step,dest='out'):
 tmp=Path(dest,f'os{step}.tmp')
 with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=1) as z:
  for key,y in expand(folder,step):
   with z.open(key+'.npy','w') as f: np.lib.format.write_array(f,y)
 tmp.replace(tmp.with_suffix('.npz'))
 print('Expanded',step,time.ctime(),flush=True)
if __name__=='__main__':
 import sys
 Path('out').mkdir(exist_ok=True)
 for step in sys.argv[1:] or json.loads(Path('cache/meta.json').read_text())['steps']:
  while not Path('cache',f'os{step}.bin').exists(): time.sleep(1.)
  save('cache',step)
