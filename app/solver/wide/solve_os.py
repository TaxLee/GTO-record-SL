"""Native OpenSpiel EFG solver. Only flopQ uses exact public-signal equivalence."""
from layout import *
import argparse,time,pyspiel
class Native:
    def __init__(self,g,merge=None):
        if merge is None:merge=g.L==2
        self.g=g
        ids,ch,reps=g.classes(merge)
        self.ids=ids
        self.maps={k:np.zeros((len(reps[d]),g.n[s]),dtype=np.int32) for k,(s,d,_,_,_) in g.menu.items()}
        count=[0,0]
        seq=['EFG 2 R "Pocket14" { "IP" "OOP" }']
        tag={n:' { '+' '.join('"a%d"'%i for i in range(n))+' } 0' for n in range(2,6)}
        @lru_cache(None)
        def chanstr(seq,width):
            return ' { '+' '.join(f'"c{i}" {n/width:.17g}' for i,n in enumerate(seq))+' } 0'
        def chance(s,width):
            seq.append('c "" '+str(len(seq))+chanstr(tuple(s),width))
        def term(v):
            seq.append('t "" %d { %d %d }'%(len(seq),v,-v))
        def deal(k,d,idx,mx):
            opts=ch[(d,idx,*pair)]
            chance([n for _,n in opts],48-len(g.B)-d)
            for nxt,_ in opts:
                if mx==g.S:
                    if d+1==g.L:show(nxt,mx)
                    else:deal(k,d+1,nxt,mx)
                else:visit(k,nxt)
        def show(idx,mx):
            term(g.w[g.L][reps[-1][idx],*pair]*(g.P//2+mx))
        def visit(k,idx):
            s,d,z,menu,_=g.menu[k]
            h=pair[s]
            ii=self.maps[k][idx,h]
            if not ii:
                count[s]+=1;ii=count[s];self.maps[k][idx,h]=ii
            seq.append('p "" %d %d'%(s+1,ii)+tag[len(menu)])
            for j,a in enumerate(menu):
                nxt=k+str(j)
                if a=='f':term((2*s-1)*(g.P//2+z[s]))
                elif a=='c' or (a=='x' and s==0):
                    if d==g.L:show(idx,max(z))
                    else:deal(nxt,d,idx,max(z))
                else:visit(nxt,idx)
        chance([1]*len(g.pairs),len(g.pairs))
        for pair in g.pairs:visit('t',0)
        self.meta=dict(nodes=len(seq)-1,infosets=sum(count),classes=[len(z) for z in reps],merged=merge,expandedInfosets=g.infos())
        text='\n'.join(seq)+'\n'
        del seq
        self.game=pyspiel.load_efg_game(text)
        root=self.game.new_initial_state().child(0)
        assert root.information_state_string()=='1-1-1-'
    def expand(self,tab):
        x={}
        for k,(s,d,z,menu,_) in self.g.menu.items():
            a=self.maps[k]
            arr=np.zeros(a.shape+(len(menu),))
            for i,h in zip(*np.nonzero(a)):
                probs=tab.get_state_policy(f'{s}-{s}-{a[i,h]}-')
                assert len(probs)==len(menu)
                for j,p in probs:arr[i,h,j]=p
            x[k]=arr[self.ids[d]]
            x[k][self.ids[d]<0]=0
        return x
    def native_value(self,x):
        table={}
        for k,(s,d,z,menu,_) in self.g.menu.items():
            a=self.maps[k]
            ids=self.ids[d]
            valid=np.flatnonzero(ids>=0)
            _,first=np.unique(ids[valid],return_index=True)
            arr=x[k][valid[first]]
            assert np.max(np.abs(arr[ids[valid]]-x[k][valid]))<1e-9
            for i,h in zip(*np.nonzero(a)):table[f'{s}-{s}-{a[i,h]}-']=list(enumerate(arr[i,h].tolist()))
        assert len(table)==self.meta['infosets']
        tab=pyspiel.TabularPolicy(table)
        ev=pyspiel.expected_returns(self.game.new_initial_state(),tab,-1,True)
        return dict(ip=ev[0]+self.g.P/2,nash=pyspiel.nash_conv(self.game,tab))
def solve(key,steps=None):
    start=time.monotonic()
    g=Layout(SCENARIOS[key])
    print(key,'layout',time.monotonic()-start,flush=True)
    engine=Native(g)
    dest=Path('out')/key;dest.mkdir(parents=True,exist_ok=True)
    (dest/'shape.json').write_text(json.dumps(engine.meta,indent=2))
    print(key,engine.meta,round(time.monotonic()-start,1),flush=True)
    solver=pyspiel.CFRPlusSolver(engine.game)
    steps=steps or g.cfg['steps']
    for it in range(1,max(steps)+1):
        solver.evaluate_and_update_policy()
        if it in steps:
            profile=engine.expand(solver.tabular_average_policy())
            np.savez_compressed(dest/('os'+str(it)),**profile)
        if it in steps or it in [1,5,10] or it%100==0:print(key,'OpenSpiel',it,round(time.monotonic()-start,1),flush=True)
if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--keys',nargs='+',default=list(SCENARIOS))
    a.add_argument('--steps',nargs='+',type=int)
    args=a.parse_args()
    for key in args.keys:solve(key,args.steps)
