"""Build small, portable teaching data from completed, separately audited runs."""
from inspect17 import *
from pathlib import Path
import shutil,sys,argparse
def copy(f,to):
    to.parent.mkdir(exist_ok=True,parents=True)
    shutil.copyfile(f,to)
def archive(folder,to):
    # Source files are immutable inputs. Only portable artifacts belong in the release.
    assert not to.exists(), 'Use an empty target'
    to.mkdir(parents=True)
    for f in sorted(folder.rglob('*')):
        if not f.is_file():continue
        key=f.relative_to(folder)
        if key.parts[0] not in ['turn','river','ref','main']:continue
        if 'tx' in key.parts or 'bin' in key.parts:continue
        if f.name=='scenarios.json':continue
        if f.suffix not in ('.npz','.txt','.json','.csv','.rows'):continue
        if key.parts[1].startswith('native-') and f.name!='comparison.json':continue
        if f.name=='tmp_log.txt':continue
        copy(f,to/key)
def bundle(src,dest):
    run=src/'run17';final=src/'final17'
    dest.mkdir(exist_ok=False,parents=True)
    bank=[];plots=dict(panels=[])
    for depth in ['100','200']:
        folder=final/depth
        out=dest/'data'/depth
        active=depth=='200' and (final/'smooth/main/scenarios.json').exists()
        mainRoot=final/'smooth' if active else folder
        mainRun=run/'smooth' if active else run/depth
        archive(folder,out)
        if active:
            (out/'main').rename(out/'standard')
            (out/'ref/os1200').rename(out/'standard/ref')
            shutil.copytree(mainRoot/'ref/os1200',out/'ref/os1200')
            shutil.copytree(mainRoot/'main',out/'main',ignore=shutil.ignore_patterns('scenarios.json'))
            copy(run/depth/'ts800_os1200.json',out/'standard/comparison.json')
        main=read(mainRoot/'main/scenarios.json')
        analysis=read(mainRoot/'main/analysis.json')
        if depth=='200' and (run/'smooth/os1200.json').exists():
            obs=read(folder/'main/analysis.json')['os']
            late=[dict(n=n,**read(run/f'smooth/os{n}.json')) for n in (800,1000,1200)]
            analysis['sensitivity']=dict(adopted=active,standard=obs,discount=late)
            for n in (800,1000,1200):
                for ext in ['txt','mixture.json']:
                    copy(run/f'smooth/os{n}.{ext}',out/f'sensitivity/discount{n}.{ext}')
                copy(run/depth/f'os{n}.txt',out/f'sensitivity/standard{n}.txt')
            save(out/'sensitivity/profiles.json',analysis['sensitivity'])
        names=(folder/'last').read_text().strip().split()
        assert names==['ts'+str(main['steps'][-1]),'os'+str(main['osSteps'][-1])]
        analysis['ref']=[]
        for name in names:
            d=out/'ref'/name
            a=read(d/'agreement.json')
            assert abs(a['threeStreet']['ip']-main[name[:2]][-1]['ip'])<1.e-7
            analysis['ref'].append(dict(checked=a['checked'],error=a['maxAbs']['maxQ']))
        bank.append(main);plots['panels'].append(analysis)
        for key in ['turn','river']:
            x=read(folder/key/'scenarios.json')
            assert x['parent']==names[0] and x['alternate']['parent']==names[1]
            bank.append(x)
        copy(run/depth/'case.json',out/'case.json')
        copy(run/depth/'meta.json',out/'meta.json')
        for key in ('ts','os'):
            for i in (main['steps'] if key=='ts' else main['osSteps']):
                copy(mainRun/(key+str(i)+'.txt'),out/'public'/(key+str(i)+'.txt'))
        copy(mainRun/('_'.join(names)+'.json'),out/'comparison.json')
    for directory,name,key in [('100_200','ts600','control'),('200_100','ts800','reverse')]:
        folder=run/directory
        c=Case(folder)
        profile=dict(n=int(name[2:]),**analyze(View(c,name,raw=False)))
        plots[key]=profile
        out=dest/'data'/directory
        for file in ['case.json','meta.json',name+'.txt']:
            copy(folder/file,out/file)
        save(out/'analysis.json',profile)
    save(dest/'analysis17.json',plots)
    save(dest/'evData17.json',bank)
    print('bank',[(g['id'],dict(Counter(x['status'] for x in g['spots']))) for g in bank])
    print('output',dest,flush=True)
if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('job',type=Path);cli.add_argument('dest',type=Path)
    args=cli.parse_args();bundle(args.job.resolve(),args.dest.resolve())
