"""Standalone runner in a writable working directory. Use --legacy to reproduce initial profiles."""
from pathlib import Path
import argparse,os
os.environ['OPENBLAS_NUM_THREADS']='1'
from paths16 import *
from prepare16 import prep
from expand16 import save
from subprocess import run
import shutil
p=argparse.ArgumentParser()
p.add_argument('--out',type=Path,default=Path('out'))
p.add_argument('--threads',type=int,default=2)
p.add_argument('--legacy',action='store_true',help='reproduce unguarded profiles')
p.add_argument('--verify',action='store_true',help='3x4 native pyspiel regression only')
p.add_argument('--compare',action='store_true',help='compare guarded and legacy arithmetic on the full game')
p.add_argument('steps',nargs='*',type=int)
a=p.parse_args()
assert a.threads>0
os.environ['OMP_NUM_THREADS']=str(a.threads)
steps=sorted(set(a.steps or ([50] if a.compare else [50,100,200,400,800])))
assert steps[0]>0
def compile_run(mode,folder,steps):
 exe=Path('plus16-'+mode).resolve()
 flags=['-DLEGACY_BLOCKERS'] if mode=='legacy' else []
 run(['g++','-O3','-std=c++17','-march=native','-fopenmp','-ffp-contract=off',*flags,str(HERE/'plus16.cpp'),'-o',str(exe)],check=True)
 run([str(exe),folder,*map(str,steps)],check=True)
def both(small,steps):
 prefix='check-' if small else ''
 for mode in ('guarded','legacy'):
  folder=prefix+mode
  if mode=='guarded':prep(folder,small)
  else:
   Path(folder).mkdir(exist_ok=True)
   for name in ('map.npz','meta.json','public.bin'):
    shutil.copyfile(Path(prefix+'guarded',name),Path(folder,name))
  compile_run(mode,folder,steps)
if a.verify:
 from verify16 import compare
 both(True,[1,2,3,4,5,10,20,50,100]);compare()
elif a.compare:
 from compare16 import compare
 both(False,steps)
 for step in steps:compare(step)
else:
 mode='legacy' if a.legacy else 'guarded'
 prep(mode);compile_run(mode,mode,steps)
 a.out.mkdir(exist_ok=True,parents=True)
 for step in steps:save(mode,step,a.out)
