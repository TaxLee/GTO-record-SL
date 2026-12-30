"""Check the final saved profiles with OpenSpiel native best response and expected returns."""
from score import *
from solve_os import Native
import time

def probe(key,engines,merge):
    started=time.monotonic()
    g=Layout(SCENARIOS[key])
    print('start',key,'merge',merge,flush=True)
    game=Native(g,merge)
    print(key,game.meta,round(time.monotonic()-started,1),flush=True)
    result=dict(**game.meta,id=key)
    for engine in engines:
        it=g.cfg['steps'][-1]
        v=checkpoint(g,engine,it)
        av=audit(g,v,False)[0]
        nv=game.native_value(v)
        diff=max(abs(av['nash']-nv['nash']),abs(av['ip']-nv['ip']))
        assert diff<1e-7,(key,engine,diff)
        result[engine]=dict(**nv,iteration=it,maxError=diff)
        print(key,engine,nv,'delta',diff,round(time.monotonic()-started,1),flush=True)
        del v
    name='native_'+'_'.join(engines)+('_group' if merge else '')+'.json'
    (Path('out')/key/name).write_text(json.dumps(result,indent=2))

if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--keys',nargs='+',default=list(SCENARIOS))
    a.add_argument('--engines',nargs='+',default=['ts','os'])
    a.add_argument('--merge',action='store_true')
    args=a.parse_args()
    for key in args.keys:probe(key,args.engines,args.merge)
