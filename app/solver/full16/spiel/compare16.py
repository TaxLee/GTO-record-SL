"""Independent evaluation of legacy and guarded blocker arithmetic on all U40 infosets."""
from paths16 import *
from expand16 import expand
import audit16,numpy as np,tempfile,json,sys
def compare(step=50):
 g=audit16.init(Path('sum16.so'))
 results=dict(step=step,counts=g.counts)
 with tempfile.TemporaryDirectory(dir='.') as td:
  dirs=[]
  for mode in ('legacy','guarded'):
   folder=Path(td,mode);folder.mkdir();dirs.append(folder)
   v=dict(expand(mode,step))
   for k,(s,d,z,m,hist) in g.menu.items():
    a=v[k]
    assert np.max(abs(a.sum(2)-g.active[d][s]))<1.e-12
    a/=np.where(g.active[d][s],a.sum(2),1)[:,:,None]
   results[mode]=audit16.sweep(g,v,out=folder)
   print(mode,results[mode],flush=True)
   del v
  results['minReachWeighted'],_=audit16.report(g,dirs)
  counts=[dict(actions=0,over1e8=0,over1e3=0,max=0.,maxAt=None) for i in range(3)]
  for k,(s,d,z,m,hist) in g.menu.items():
   a,b=[np.load(p/(k+'.npy'),mmap_mode='r') for p in dirs]
   delta=abs(a[:,:,1:1+len(m)]-b[:,:,1:1+len(m)])
   stats=counts[d]
   stats['actions']+=int(g.active[d][s].sum()*len(m))
   stats['over1e8']+=int((delta>1.e-8).sum())
   stats['over1e3']+=int((delta>1.e-3).sum())
   if delta.max()>stats['max']:
    i,j,u=np.unravel_index(delta.argmax(),delta.shape)
    stats['max']=float(delta[i,j,u])
    stats['maxAt']=dict(board=g.board(i,d),hand=g.H[s][j],key=k,action=m[u],reach=[float(x[i,j,0]) for x in (a,b)])
  results['absoluteByStreet']=counts
 print(results,flush=True)
 Path('evidence').mkdir(exist_ok=True)
 Path('evidence',f'roundoff{step}.json').write_text(json.dumps(results,indent=2,allow_nan=False))
if __name__=='__main__':compare(int(sys.argv[1]) if len(sys.argv)>1 else 50)
