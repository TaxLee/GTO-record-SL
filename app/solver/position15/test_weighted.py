"""Independent double-precision weighted DCFR check for native v1.5 snapshots."""
from pathlib import Path
import argparse, tempfile, json, subprocess, os, itertools
from run_native import command, decode, cards
import numpy as np
from treys import Card, Evaluator

# One IP hand has a prior below the obsolete 0.005 filter.
G=dict(id='test',board=['Qh','8s','6s'],pot=120,stack=150,
 ip=['AsQs','JsTs','AdKd'],oop=['KdQd','8d8c'],
 wip=[.2,.7,.003],woop=[.91,.32],steps=[1,2,5,13],sizes=[[33.333333,75]],**{'raise':[40,80]})

def exact():
    ev=Evaluator()
    deck=[r+s for r in '23456789TJQKA'for s in 'cdhs']
    eq=np.full((3,2),-1.)
    for i,h in enumerate(G['ip']):
        for j,u in enumerate(G['oop']):
            if cards(h)&cards(u):continue
            score=0
            a,b=[list(map(Card.new,cards(x))) for x in (h,u)]
            runouts=[x for x in deck if x not in G['board'] and x not in cards(h)|cards(u)]
            for t,r in itertools.combinations(runouts,2):
                board=[Card.new(x) for x in G['board']+[t,r]]
                ia,ib=ev.evaluate(board,a),ev.evaluate(board,b)
                score+=2*(ia<ib)+(ia==ib)
            eq[i,j]=score/1980.
    return eq

def independent(menus, eq):
    valid=eq>=0
    result=np.where(valid,eq*2-1,0)
    weights=[np.array(G['wip']),np.array(G['woop'])]
    regret={}; total={}
    def norm(x):
        s=x.sum(1,keepdims=True)
        return np.divide(x,s,out=np.full(x.shape,1./x.shape[1]),where=s>0)
    def visit(key,reach):
        nd=menus[key]
        actor=nd['player']; paid=nd['paid']; menu=nd['actions']
        shape=(len(weights[actor]),len(menu))
        reg=regret.setdefault(key,np.zeros(shape))
        strat=norm(np.maximum(reg,0))
        value=[]
        for j,a in enumerate(menu):
            child=key+str(j)
            if child in menus:
                r=reach.copy(); r[actor]=r[actor]*strat[:,j]
                v=visit(child,r)
            elif a=='FOLD': v=(1 if actor==1 else -1)*valid*(60+paid[actor])
            else: v=result*(60+max(paid))
            value.append(v)
        children=np.stack(value,axis=2)
        mixed=(children*(strat[:,None,:] if actor==0 else strat[None,:,:])).sum(2)
        if actor==hero:
            counter=weights[1-hero]*reach[1-hero]
            diff=children-mixed[:,:,None]
            change=(diff*counter[None,:,None]).sum(1) if hero==0 else -(diff*counter[:,None,None]).sum(0)
            reg+=change
            reg*=np.where(reg>0,t**1.5/(t**1.5+1),.5)
            total.setdefault(key,np.zeros(shape))
            total[key]+=t*t*strat*reach[hero][:,None]
        return mixed
    for t in range(1,max(G['steps'])+1):
        for hero in (0,1):visit('t',[np.ones(3),np.ones(2)])
        if t in G['steps']:yield t,{k:norm(v) for k,v in total.items()}

def check(solver,resources):
    with tempfile.TemporaryDirectory() as d:
        root=Path(d)
        (root/'cmd.txt').write_text(command(G))
        env=dict(os.environ,POCKET_DEPTH='1',POCKET_RUNOUT='1',POCKET_SNAPSHOTS=' '.join(map(str,G['steps'])))
        subprocess.run([str(solver.resolve()),'-i','cmd.txt','-r',str(resources.resolve())],env=env,cwd=d,capture_output=True,check=True)
        eq=exact()
        win=np.loadtxt(root/'win_twice.csv',delimiter=',')
        assert np.array_equal(np.where(win<0,-1,win/1980),eq)
        _,menus=decode(G,root/'step1.json')
        out={'equity':eq.tolist(),'iterations':[]}
        for n,ref in independent(menus,eq):
            actual,_=decode(G,root/f'step{n}.json')
            error=max(float(abs(actual[k][0]-v).max()) for k,v in ref.items())
            out['iterations'].append(dict(step=n,items=sum(x.size for x in ref.values()),error=error))
            assert error<1.e-5,out
        return out
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--solver',type=Path,required=True)
    parser.add_argument('--resources',type=Path)
    a=parser.parse_args()
    print(json.dumps(check(a.solver,a.resources or a.solver.parent/'resources'),indent=2))
