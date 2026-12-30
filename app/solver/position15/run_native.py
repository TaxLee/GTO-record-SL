"""Native weighted single-street TexasSolver adapter. No sampling or hand bucketing."""
import argparse
from pathlib import Path
import subprocess, time, json, os, math, sys
import numpy as np

def cards(h):
    return frozenset((h[:2],h[2:]))

def command(g):
    board=g['board']
    assert len(board)==3 and len(set(board))==3
    lines=['set_pot '+str(g['pot']),'set_effective_stack '+str(g['stack']),'set_board '+','.join(board)]
    for pos in ('ip','oop'):
        h=g[pos]; w=g['w'+pos]
        assert len(h)==len(w) and len(set(map(cards,h)))==len(h)
        assert all(not cards(k).intersection(board) and len(cards(k))==2 for k in h)
        assert all(0<x<=1 for x in w)
        lines.append('set_range_'+pos+' '+','.join(a+':'+format(b,'.12g') for a,b in zip(h,w)))
        for k,a in [('bet',g['sizes'][0]),('raise',g['raise'])]:
            if a:lines.append('set_bet_sizes '+pos+',flop,'+k+','+','.join(map(str,a)))
    n=max(g['steps'])
    return '\n'.join(lines+['set_allin_threshold 1000','build_tree','set_thread_num 1','set_accuracy -1','set_max_iteration '+str(n),'set_print_interval '+str(n-1),'set_use_isomorphism 0','start_solve'])+'\n'

def decode(g, path):
    values={}; menus={}
    def visit(node,key,who,paid,cnt):
        assert node['node_type']=='action_node' and node['player']==who
        hand=g['oop' if who else 'ip']
        p={cards(x):y for x,y in node['strategy']['strategy'].items()}
        assert set(p)==set(map(cards,hand))
        a=node['actions']
        due=max(paid)-paid[who]
        sizes=g['raise'] if due else g['sizes'][0]
        possible=[min(g['stack']-paid[who],due+math.floor((g['pot']+2*max(paid))*float(np.float32(x))/100+.5)) for x in sizes if cnt<4]
        m=['CALL' if due else 'CHECK']+[('RAISE ' if due else 'BET ')+str(x) for x in dict.fromkeys(possible) if x>due]+(['FOLD'] if due else [])
        assert a==node['strategy']['actions'] and m==[x.removesuffix('.000000') for x in a],(key,m,a)
        v=np.array([p[cards(x)] for x in hand],dtype=np.float64)
        assert v.shape==(len(hand),len(m)) and (v>=0).all() and abs(v.sum(axis=1)-1).max()<1e-5
        values[key]=(v/v.sum(axis=1,keepdims=True))[None]
        menus[key]=dict(player=who,actions=m,paid=paid)
        for i,x in enumerate(m):
            if x in ('CALL','FOLD') or (who==0 and x=='CHECK'):continue
            z=paid.copy()
            if x!='CHECK':z[who]+=int(x.split()[1])
            visit(node['childrens'][a[i]],key+str(i),1-who,z,cnt+(x!='CHECK'))
    visit(json.loads(path.read_bytes()),'t',1,[0,0],0)
    return values,menus

def run(g,solver,resources,out,rerun):
    steps=g['steps']; target=out/g['id']; target.mkdir(exist_ok=True,parents=True)
    cmd=command(g)
    print(g['id'], 'starting', len(g['ip']),len(g['oop']),steps,flush=True)
    t=time.monotonic()
    def collect():
        if (target/'win_twice.csv').exists() and not (target/'eq.npy').exists():
            z=np.loadtxt(target/'win_twice.csv',dtype=int,delimiter=',',ndmin=2)
            legal=np.array([[not (cards(a)&cards(b)) for b in g['oop']] for a in g['ip']])
            assert z.shape==legal.shape and (legal==(z>=0)).all() and z.max()<=1980
            np.save(target/'eq_tmp.npy',np.where(legal,z/1980.,-1))
            (target/'eq_tmp.npy').replace(target/'eq.npy')
            print(g['id'],'equity',int(legal.sum()),'legal',round(time.monotonic()-t,2),flush=True)
        for n in steps:
            name=target/f'dcfr_{n}.npz'
            path=target/f'step{n}.json'
            if path.exists() and not name.exists():
                v,m=decode(g,path)
                (target/'menus.json').write_text(json.dumps(m,indent=2))
                np.savez_compressed(target/'tmp.npz',**v)
                (target/'tmp.npz').replace(name)
                print(g['id'],'TS',n,len(v),'nodes',round(time.monotonic()-t,2),flush=True)
    if rerun:
        for name in ['eq.npy','win_twice.csv']+[f'dcfr_{n}.npz' for n in steps]+[f'step{n}.json' for n in steps]:
            (target/name).unlink(missing_ok=True)
        (target/'cmd.txt').write_text(cmd)
        with (target/'raw.log').open('wb') as f:
            env=dict(os.environ,POCKET_RUNOUT='1',POCKET_DEPTH='1',POCKET_SNAPSHOTS=' '.join(map(str,steps)))
            proc=subprocess.Popen([str(solver.resolve()),'-i','cmd.txt','-r',str(resources.resolve())],env=env,cwd=target,stdout=f,stderr=subprocess.STDOUT)
            try:
                while proc.poll() is None:
                    time.sleep(.3);collect()
                assert proc.returncode==0, (g['id'], (target/'raw.log').read_bytes()[-220:])
            finally:
                if proc.poll() is None: proc.terminate();proc.wait()
        log=(target/'raw.log').read_text(errors='ignore').splitlines()
        (target/'console.log').write_text('\n'.join(x for x in log if len(x)<300)+'\n')
        assert json.loads((target/'tmp_log.txt').read_text().splitlines()[-1])['iteration']==max(steps)-1
    collect()
    assert (target/'eq.npy').exists() and all((target/f'dcfr_{n}.npz').exists() for n in steps)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--solver',type=Path,required=True)
    p.add_argument('--resources',type=Path)
    p.add_argument('--cases',type=Path,default=Path('cases.json'))
    p.add_argument('--out',type=Path,default=Path('out'))
    p.add_argument('--keys',nargs='+')
    p.add_argument('--decode-only',action='store_true')
    a=p.parse_args()
    cases={c['id']:c for c in json.loads(a.cases.read_bytes())}
    for key in (a.keys or cases):
        run(cases[key],a.solver,a.resources or a.solver.parent/'resources',a.out,not a.decode_only)
