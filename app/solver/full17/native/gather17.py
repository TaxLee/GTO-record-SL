"""Copy compact native audit evidence to a fresh destination, skipping large binary profiles."""
import sys,shutil,json
from pathlib import Path
src,dst=map(Path,sys.argv[1:])
dst.mkdir(exist_ok=False)
for name in ('100','200','200_100','100_200','small100','small200'):
    sub=dst/name;sub.mkdir()
    extra=('native4.bin.txt','comparison.json','replay_float.json','float_trace.json') if name.startswith('small') else ('menu.txt',)
    for f in ('case.json','cmd.txt','native.json','ranges.txt',*extra):
        shutil.copyfile(src/name/f,sub/f)
    if name.startswith('small'):
        x=[(src/name/f'native{n}.bin.txt').read_bytes() for n in (1,2,4)]
        assert x[0]==x[1]==x[2]
