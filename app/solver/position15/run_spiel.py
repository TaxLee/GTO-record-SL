"""Build complete weighted OpenSpiel EFG for the closed flop. Audit the accelerated export against native CFR+."""
from weighted_flop import *
import pyspiel, tempfile, struct, subprocess, argparse, sys, gc
class Native:
    def __init__(self,g):
        self.g=g
        count=[0,0]
        self.maps={}
        for k,(s,z,a,h) in g.menu.items():
            self.maps[k]=np.arange(count[s]+1,count[s]+g.m[s]+1)
            count[s]+=g.m[s]
        self.count=count
        self.sizes=np.zeros(sum(count),np.int32)
        for k,(s,z,a,h) in g.menu.items():
            self.sizes[self.maps[k]-1+sum(count[:s])]=len(a)
        from io import StringIO
        out=StringIO()
        put=out.write
        put('EFG 2 R "Pocket15" { "IP" "OOP" }\n')
        cache={}
        for k,(s,z,a,h) in g.menu.items():
            after=' { '+' '.join('"a%d"'%i for i in range(len(a)))+' } 0\n'
            cache[k]=['p "" %d %d'%(s+1,ix)+after for ix in self.maps[k]]
        counts=[0,0,0]
        def chance(probs):
            counts[0]+=1
            put('c "" %d { '%counts[0]+' '.join('"c%d" %.19f'%(i,x) for i,x in enumerate(probs))+' } 0\n')
        def visit(k):
            s,z,actions,_=g.menu[k]
            counts[1]+=1
            put(cache[k][pair[s]])
            for j,a in enumerate(actions):
                if a=='f':v=(2*s-1)*(g.P/2+z[s])
                elif a=='c' or (a=='x' and s==0):v=edge*(g.P/2+max(z))
                else:visit(k+str(j));continue
                counts[2]+=1
                put('t "" %d { %.14f %.14f }\n'%(counts[2],v,-v))
        chance(g.w.sum(1))
        for i,row in enumerate(g.w):
            chance(row[row>0]/row.sum())
            for j in np.flatnonzero(row):
                pair=i,j
                edge=g.u[pair]/g.w[pair]
                visit('t')
        self.nodes=sum(counts)
        print('tree',g.summary(),counts,flush=True)
        self.game=pyspiel.load_efg_game(out.getvalue())
        out.close()
        self.offset=np.cumsum(self.sizes)-self.sizes
    def extract(self,path):
        fmt=struct.Struct('<iiii2d')
        body=bytearray(self.nodes*fmt.size)
        pos=0
        def rec(state,pr):
            nonlocal pos
            i=pos;pos+=1
            if state.is_terminal():
                v,w=state.returns();assert abs(v+w)<1e-11
                fmt.pack_into(body,i*fmt.size,-2,0,-1,pos,pr,v)
            elif state.is_chance_node():
                outcomes=state.chance_outcomes()
                assert abs(sum(q for _,q in outcomes)-1)<1e-10
                for j,q in outcomes:rec(state.child(j),q)
                fmt.pack_into(body,i*fmt.size,-1,len(outcomes),-1,pos,pr,0.)
            else:
                seat=state.current_player()
                x,y,h,_=state.information_state_string().split('-')
                assert int(x)==int(y)==seat
                uid=sum(self.count[:seat])+int(h)-1
                actions=state.legal_actions()
                assert actions==list(range(len(actions))) and self.sizes[uid]==len(actions)
                for j in actions:rec(state.child(j),1.)
                fmt.pack_into(body,i*fmt.size,seat,len(actions),uid,pos,pr,0.)
        rec(self.game.new_initial_state(),1.)
        assert pos==self.nodes
        with path.open('wb') as f:
            f.write(struct.pack('<iii',pos,*self.count));f.write(self.sizes.astype('<i4').tobytes());f.write(body)
    def lookup(self,k,path):
        a=np.fromfile(path,dtype='<f8')
        assert len(a)==self.sizes.sum()
        return {k:a[self.offset[self.maps[k]-1+sum(self.count[:s])][:,None]+np.arange(len(moves))] for k,(s,z,moves,hist) in self.g.menu.items()}
    def table(self,x):
        return pyspiel.TabularPolicy({f'{s}-{s}-{m}-':list(enumerate(row.tolist())) for k,(s,z,a,h) in self.g.menu.items() for m,row in zip(self.maps[k],x[k])})
    def value(self,x):
        pol=self.table(x)
        ev=pyspiel.expected_returns(self.game.new_initial_state(),pol,-1,True)
        return dict(ip=ev[0]+self.g.P/2,nash=pyspiel.nash_conv(self.game,pol))
    def native_profile(self,policy):
        v={}
        for k,(s,z,a,h) in self.g.menu.items():
            v[k]=np.array([[p for j,p in sorted(policy.get_state_policy(f'{s}-{s}-{ii}-'))] for ii in self.maps[k]])
        return v
def solve(key,native_iters=10):
    g=Flop(key)
    ng=Native(g)
    summary=ng.g.summary()|dict(efgNodes=ng.nodes,osInfosets=sum(ng.count))
    steps=sorted(set(g.c['steps']+[native_iters]))
    with tempfile.TemporaryDirectory() as temp:
        path=Path(temp)/'tree.bin'
        ng.extract(path)
        print('extracted',flush=True)
        proc=subprocess.Popen([str(Path.cwd()/'dense15'),str(path),temp+'/step',*map(str,steps)])
        solver=pyspiel.CFRPlusSolver(ng.game)
        for _ in range(native_iters):solver.evaluate_and_update_policy()
        ref=ng.native_profile(solver.tabular_average_policy())
        del solver;gc.collect()
        print('direct check ready',flush=True)
        for t in steps:
            f=Path(temp)/('step%d.bin'%t)
            while (not f.exists() or f.stat().st_size!=ng.sizes.sum()*8) and proc.poll() is None:time.sleep(.4)
            x=ng.lookup(key,f)
            if t==native_iters:
                err=max(float(abs(x[k]-ref[k]).max()) for k in ref)
                print('native check',t,err,flush=True)
                assert err<1.e-8
                summary.update(directSteps=t,maxPolicyDiff=err,entries=int(ng.sizes.sum()))
            if t in g.c['steps']:
                np.savez_compressed(g.where/f'os{t}.npz',**g.expand(x))
            if t==steps[-1]:
                summary.update(final=ng.value(x))
                print(summary,flush=True)
                (g.where/'os_native.json').write_text(json.dumps(summary,indent=2))
        assert proc.wait()==0
if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('key',choices=GAMES)
    args.add_argument('--direct',type=int,default=10)
    a=args.parse_args(); solve(a.key,a.direct)
