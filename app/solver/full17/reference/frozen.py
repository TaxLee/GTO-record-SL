"""Independent OpenSpiel EFG where the two given players' post-flop-street decisions are held fixed."""
from wagers import *
import pyspiel,io,itertools,csv,gc

def summarize(profile,cut):
    """Evaluate each best flop-only deviation on original hands, never pick by hidden rival hand."""
    data={}
    def visit(k,r):
        d,seat,a,hist=FLOP[k]
        me=r[seat]
        rival=1-seat
        mass=(W if seat==0 else W.T)*r[rival][None,:]
        total=mass.sum(1)
        prob=profile[k]
        assert prob.shape==(N[seat],len(a)) and np.max(abs(prob.sum(1)-1))<1.e-10
        values=[]
        for j,m in enumerate(a):
            nxt=k+str(j)
            if nxt in FLOP:
                p=list(r);p[seat]=me*prob[:,j]
                value=visit(nxt,p)
            else:
                z=np.full(N,FOLDS[nxt],float) if m=='f' else cut[nxt]
                value=np.repeat(z[:,:,None],3,axis=2)
            values.append(value)
        values=np.stack(values,axis=-1)
        local=values if seat==0 else values.swapaxes(0,1)
        cf=(local*mass[:,:,None,None]).sum(1)*(1-2*seat)
        q=np.divide(cf[:,0],total[:,None],out=np.full_like(cf[:,0],np.nan),where=total[:,None]>0)+neutral+COST[k][0]
        if 'f' in a:assert np.nanmax(abs(q[:,a.index('f')]),initial=0)<1.e-8
        data[k]=dict(q=q,reach=total*me,p=prob,total=total)
        best=cf[:,1+seat,:].argmax(1)
        answer=(local*prob[:,None,None,:]).sum(-1)
        answer[:,:,1+seat]=local[np.arange(N[seat]),:,1+seat,best]
        return answer if not seat else answer.swapaxes(0,1)
    vals=visit('t',[np.ones(n) for n in N])
    ip,br_ip,br_oop=(W[:,:,None]*vals).sum((0,1))
    assert br_ip>=ip-1.e-9 and br_oop<=ip+1.e-9
    assert abs((data['t']['reach']*(data['t']['q']*profile['t']).sum(1)).sum()-neutral+ip)<1.e-8
    return dict(ip=float(neutral+ip),oop=float(neutral-ip),flopNash=float(br_ip-br_oop),flopGains=[float(br_ip-ip),float(ip-br_oop)]),data

def orbit(hands):
    permutations=[dict(zip('shcd','s'+''.join(l))) for l in itertools.permutations('hcd')]
    ids={};idx=[]
    for h in hands:
        key=min(tuple(sorted(c[0]+p[c[1]] for c in hole(h))) for p in permutations)
        idx.append(ids.setdefault(key,len(ids)))
    return np.array(idx)
def symmetry(x,cut):
    idx=[orbit(h) for h in H]
    dprob=0.; dpay=0.
    for s in (0,1):
        keep=np.unique(idx[s],return_index=True)[1]
        for k,(_,u,_,_) in FLOP.items():
            if u==s:dprob=max(dprob,float(abs(x[k]-x[k][keep][idx[s]]).max()))
        # If every row against a rival class has the same mass and mass-weighted
        # return, all class-symmetric flop policies preserve all conditional Q's.
        r=idx[1-s]
        left=W if s==0 else W.T
        for mat in [W]+[W*m for m in cut.values()]:
            current=mat if s==0 else mat.T
            adj=np.array([np.bincount(r,row,minlength=max(r)+1) for row in current])
            dpay=max(dpay,float(np.max(abs(adj-adj[keep][idx[s]])/left.sum(1)[:,None])))
    return dict(prob=dprob,conditionalPay=dpay),idx

class Engine:
    def __init__(self,profile,cut,full=False):
        self.test,group=symmetry(profile,cut)
        self.merged=not full and self.test['prob']<1.e-13 and self.test['conditionalPay']<1.e-11
        self.ids=group if self.merged else [np.arange(n) for n in N]
        self.first=[np.unique(a,return_index=True)[1] for a in self.ids]
        self.shape=tuple(map(len,self.first))
        lut=(self.ids[0][:,None]*self.shape[1]+self.ids[1][None,:]).ravel()
        def lump(x):return np.bincount(lut,x.ravel(),minlength=math.prod(self.shape)).reshape(self.shape)
        self.mass=lump(W)
        self.pay={k:np.divide(lump(W*v),self.mass,out=np.zeros_like(self.mass),where=self.mass>0) for k,v in cut.items()}
        self.num=[0,0]
        self.keys={}
        lines={}
        for k,(d,s,actions,hist) in FLOP.items():
            ids=range(self.num[s]+1,self.num[s]+self.shape[s]+1)
            self.keys[k]=[f'{s}-{s}-{i}-' for i in ids]
            self.num[s]+=len(ids)
            moves=' { '+' '.join('"a%d"'%j for j in range(len(actions)))+' } 0\n'
            lines[k]=[f'p "" {s+1} {i}'+moves for i in ids]
        count=[0,0,0]
        out=io.StringIO()
        put=out.write
        put('EFG 2 R "Pocket17-frozen" { "IP" "OOP" }\n')
        def chance(v):
            count[0]+=1
            put('c "" %d { '%count[0]+' '.join('"c%d" %.20f'%(z,p) for z,p in enumerate(v))+' } 0\n')
        def walk(k):
            _,s,actions,_=FLOP[k]
            count[1]+=1
            put(lines[k][pair[s]])
            for z,act in enumerate(actions):
                nxt=k+str(z)
                if nxt in FLOP:walk(nxt)
                else:
                    value=FOLDS[nxt] if act=='f' else self.pay[nxt][pair]
                    count[2]+=1
                    put('t "" %d { %.14f %.14f }\n'%(count[2],value,-value))
        chance(self.mass.sum(1))
        for i,each in enumerate(self.mass):
            chance(each[each>0]/each.sum())
            for j in np.flatnonzero(each):
                pair=(i,j)
                walk('t')
        self.meta=dict(nodes=sum(count),classes=list(self.shape),efgInfosets=sum(self.num),merged=self.merged,checks=self.test)
        report('EFG generated',self.meta)
        self.game=pyspiel.load_efg_game(out.getvalue())
        out.close();gc.collect()
        report('native loaded')
    def table(self,x):
        return pyspiel.TabularPolicy({key:list(enumerate(p.tolist())) for k,(_,u,_,_) in FLOP.items() for key,p in zip(self.keys[k],x[k][self.first[u]])})
    def extract(self,policy):
        return {k:np.array([[v for j,v in sorted(policy.get_state_policy(name))] for name in self.keys[k]])[self.ids[s]] for k,(_,s,a,h) in FLOP.items()}
    def native(self,x):
        pol=self.table(x)
        v=pyspiel.expected_returns(self.game.new_initial_state(),pol,-1,True)
        assert abs(sum(v))<1.e-9
        report('native root',v[0]+neutral)
        result=dict(ip=v[0]+neutral,flopNash=pyspiel.nash_conv(self.game,pol))
        report('native deviation',result)
        return result
    def action_audit(self,x,data,save=None):
        # Native expected_returns from every legal action's successor state.
        # Chance probabilities and action reach come from the parsed native game.
        pol=self.table(x)
        vv={k:np.zeros((self.shape[s],len(a)),float) for k,(_,s,a,h) in FLOP.items()}
        mm={k:np.zeros((self.shape[s],2),float) for k,(_,s,a,h) in FLOP.items()}
        def visit(k,state,r0,r1):
            _,s,a,_=FLOP[k]
            ix=pair[s]
            name=state.information_state_string()
            assert name==self.keys[k][ix]
            probs=pol.get_state_policy(name)
            assert len(probs)==len(a)
            mass=price*(r0 if s else r1)
            mm[k][ix,0]+=mass
            mm[k][ix,1]+=price*r0*r1
            for j,p in probs:
                nxt=k+str(j)
                child=state.child(j)
                pay=pyspiel.expected_returns(child,pol,-1,True)[s]
                vv[k][ix,j]+=mass*pay
                if nxt in FLOP:visit(nxt,child,r0 if s else r0*p,r1*p if s else r1)
        root=self.game.new_initial_state()
        for i,pi in root.chance_outcomes():
            node=root.child(i)
            live=np.flatnonzero(self.mass[i]>0)
            for j,pj in node.chance_outcomes():
                pair=(i,live[j]);price=pi*pj
                visit('t',node.child(j),1.,1.)
        checked=0;zero=0;delta=0.;dr=0.
        raw={}
        for k,(_,s,a,h) in FLOP.items():
            approx=np.divide(vv[k],mm[k][:,0,None],out=np.full_like(vv[k],np.nan),where=mm[k][:,0,None]>0)+neutral+COST[k][0]
            native=approx[self.ids[s]]
            usable=np.isfinite(data[k]['q'])
            assert np.array_equal(np.isfinite(native),usable)
            delta=max(delta,float(abs(native[usable]-data[k]['q'][usable]).max(initial=0)))
            ncls=np.bincount(self.ids[s])
            reconstructed=(mm[k][:,1]/ncls)[self.ids[s]]
            raw[k+'_q']=native
            raw[k+'_reach']=reconstructed
            dr=max(dr,float(abs(data[k]['reach']-reconstructed).max()))
            checked+=int(usable.sum());zero+=int((~usable).sum())
        report('native conditional values',checked,delta,dr)
        assert delta<1.e-7 and dr<1.e-10
        if save is not None:np.savez_compressed(save,**raw)
        return dict(checkedActions=checked,zeroCounterfactualActions=zero,maxAbsQ=delta,maxAbsReach=dr)
