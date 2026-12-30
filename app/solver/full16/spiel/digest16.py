"""Count all physical and quotient information sets, record the binary policy fingerprints."""
from paths16 import *
import json,hashlib,sys,numpy as np
def digest(mode='legacy'):
 path=Path(mode)
 meta=json.loads((path/'meta.json').read_text())
 totals={name:[0,0,0] for name in ['public','canonicalSlots','physicalInfosets','physicalActions']}
 with np.load(path/'map.npz') as z:
  for s,d,z0,m,h in meta['public']:
   ids=z['id'+str(d)]
   totals['public'][d]+=1
   valid=z[f'valid{s}{d}']
   totals['canonicalSlots'][d]+=int(valid.size)
   active=int(valid[ids[ids>=0]].sum())
   totals['physicalInfosets'][d]+=active;totals['physicalActions'][d]+=active*len(m)
 report=dict(counts=totals,handCounts=meta['shape'],legalPairs=meta['pairs'],orderedRunouts=meta['pairs']*1980,canonicalBoards=meta['classes'],mode=mode)
 report['sha256']={}
 for f in sorted(path.glob('*.bin')):
  with f.open('rb') as r:report['sha256'][f.name]=hashlib.file_digest(r,'sha256').hexdigest()
 Path('evidence').mkdir(exist_ok=True)
 Path('evidence',mode+'.json').write_text(json.dumps(report,indent=2))
 print(json.dumps(report,indent=2))
if __name__=='__main__':digest(*sys.argv[1:])
