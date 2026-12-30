"""Extract continuation matrices from memory-mapped weighted, suit-canonical policies."""
from wagers import *
import ctypes as ct
import itertools, hashlib
def parse(source):
    parent=source.parent
    meta=json.loads((parent/'meta.json').read_text())
    assert meta['shape']==list(N) and meta['pairs']==LEGAL.sum()
    assert meta['keys']==list(TREE)
    assert meta['classes']==[1,23,675]
    mapping=dict(np.load(parent/'map.npz'))
    data=np.memmap(source,dtype='<f8',mode='r')
    idx=0;table={}
    for k,(d,s,moves,h) in TREE.items():
        m=meta['public'][len(table)]
        assert (m[0],m[1],m[3],m[4])==(s,d,moves,list(h))
        assert m[2][s]==COST[k][0] and m[2][1-s]==COST[k][1]
        shape=(meta['classes'][d],len(moves),N[s])
        stop=idx+math.prod(shape)
        block=data[idx:stop].reshape(shape)
        assert block.min()>=0 and abs(block.sum(1)-1).max()<1.e-9
        table[k]=block
        idx=stop
    assert len(data)==idx
    # Independent enumeration of re-labellings and checks for all ordered runouts.
    perms=[dict(zip('shcd','s'+''.join(p))) for p in itertools.permutations('hcd')]
    def trans(c,p):return c[0]+p[c[1]]
    maps=[]
    for s in [0,1]:
        ids={frozenset(hole(h)):i for i,h in enumerate(H[s])}
        m=np.array([[ids[frozenset(trans(c,p) for c in hole(h))] for h in H[s]] for p in perms])
        assert np.array_equal(m,mapping[f'hand{s}'])
        w=np.array(CFG[('wip','woop')[s]])
        assert np.all(w[m]==w)
        maps.append(m)
    turns=[i for i in LIVE if D[i][1] in 'sh']
    boards=[(t,r) for t in turns for r in LIVE if r!=t and D[r][1] in ('sh' if D[t][1]=='s' else 'shc')]
    assert len(turns)==23 and len(boards)==675
    for x,t in enumerate(turns):
        assert mapping['id1'][t]==x and mapping['perm1'][t]==0
    for x,(t,r) in enumerate(boards):
        assert mapping['id2'][52*t+r]==x and mapping['perm2'][52*t+r]==0
    mult=[{} for _ in boards]
    for t in LIVE:
        k=mapping['id1'][t];p=perms[mapping['perm1'][t]]
        assert trans(D[t],p)==D[turns[k]]
        for r in LIVE:
            if r==t:continue
            ix=t*52+r
            u=mapping['id2'][ix];e=mapping['perm2'][ix]
            assert u>=0
            assert (trans(D[t],perms[e]),trans(D[r],perms[e]))==tuple(D[j] for j in boards[u])
            mult[u][e]=mult[u].get(e,0)+1
    assert sum(sum(v.values()) for v in mult)==2352
    # A later canonical permutation must induce the same action distribution on
    # the turn. Test every turn hand under the turn stabilizer explicitly.
    maxturn=0.
    for k,(d,s,moves,h) in TREE.items():
        if d!=1:continue
        p=table[k]
        for a,t in enumerate(turns):
            for j,g in enumerate(perms):
                if trans(D[t],g)==D[t]:
                    maxturn=max(maxturn,float(abs(p[a]-p[a][:,maps[s][j]]).max()))
    assert maxturn<1.e-12,maxturn
    report('parsed',source.name,len(data),maxturn)
    return table,mapping,maps,turns,boards,mult

def foldin(r):
    table,mapping,maps,turns,boards,mult=r
    kernel=ct.CDLL(str(Path(__file__).with_name('panel.so').resolve())).panel
    kernel.argtypes=[ct.c_int]*6+[ct.c_void_p]*5; kernel.restype=None
    keys=[k for k in reversed(TREE) if k not in FLOP]
    desc=np.zeros((len(keys),12),np.int32)
    for i,k in enumerate(keys):
        d,s,moves,_=TREE[k]
        assert len(moves)<=3
        desc[i,:3]=(s,d,len(moves))
        for j in range(len(moves)):
            kid=k+str(j)
            if kid in FOLDS:desc[i,6+j]=1;desc[i,9+j]=FOLDS[kid]
            elif kid in ENDS:desc[i,6+j]=2;desc[i,9+j]=ENDS[kid]
            else:desc[i,3+j]=keys.index(kid);assert keys.index(kid)<i
    ptrs=np.array([table[k].ctypes.data for k in keys],dtype=np.uintp)
    cuts=np.array([keys.index(k) for k in CUT],np.int32)
    count=np.zeros(N,np.int16);tot=np.zeros(N,np.int16)
    means=np.zeros((len(CUT),*N),np.float64)
    v=means.copy()
    idxs=[(maps[0][i][:,None]*N[1]+maps[1][i][None,:]).ravel() for i in range(6)]
    # Use one fused postflop subtree evaluation per canonical board, followed by
    # a scatter to physical private hands under every corresponding public signal.
    cards={c:eval7.Card(c) for c in D}
    base=[[cards[u] for u in B+hole(h)] for side in H for h in side]
    for a,(t,river) in enumerate(boards):
        ok=(~BLOCKS[0][t]&~BLOCKS[0][river])[:,None]&(~BLOCKS[1][t]&~BLOCKS[1][river])[None,:]&LEGAL
        live=np.concatenate([~BLOCKS[s][t]&~BLOCKS[s][river] for s in (0,1)])
        ext=[cards[D[t]],cards[D[river]]]
        rank=np.array([eval7.evaluate(h+ext) if valid else -1 for valid,h in zip(live,base)],np.int32)
        sign=np.sign(rank[:N[0],None]-rank[None,N[0]:]).astype(np.int16)
        score=np.ascontiguousarray(np.where(ok,sign,9),dtype=np.float64)
        kernel(len(keys),*N,len(CUT),turns.index(t),a,*(x.ctypes.data for x in [score,ptrs,desc,cuts,v]))
        for p,weight in mult[a].items():
            idx=idxs[p]
            count.ravel()[:]+=weight*ok.ravel()[idx]
            tot.ravel()[:]+=weight*(sign*ok).ravel()[idx]
            if p==0:means+=v
            else:means.reshape(len(CUT),-1)[:]+=np.take(v.reshape(len(CUT),-1),idx,axis=1)
            assert weight==1
        if (a+1)%150==0:report('board',a+1)
    assert np.array_equal(count,1980*LEGAL)
    result={k:z/1980. for k,z in zip(CUT,means)}
    for k in ALLIN:result[k]=tot.astype(float)*(ENDS[k]/1980.)
    assert all(abs(z).max()<=S+neutral+1e-9 for z in result.values())
    return result

def spotcheck(r,values,n):
    table,mapping,maps,turns,boards,mult=r
    from treys import Card,Evaluator
    evaluator=Evaluator()
    board=[Card.new(c) for c in B]
    cards=[Card.new(c) for c in D]
    mx={k:0.0 for k in values}
    legal=np.argwhere(LEGAL)
    choices=np.linspace(0,len(legal)-1,min(n,len(legal)),dtype=int)
    for pair in legal[choices]:
        hs=[hole(H[s][h]) for s,h in enumerate(pair)]
        live=[r for r in LIVE if D[r] not in hs[0]+hs[1]]
        turn,river=np.where(~np.eye(45,dtype=bool))
        words=np.array(live)
        t,r=words[turn],words[river]
        assert len(t)==1980
        deals=[[cards[t],cards[r]]+board for t,r in zip(t,r)]
        ranks=[]
        for hand in hs:
            q=[Card.new(c) for c in hand]
            ranks.append(np.array([evaluator.evaluate(f,q) for f in deals]))
        outcome=np.sign(ranks[1]-ranks[0])
        for k in values:
            payoff=np.zeros(1980)
            mass=np.zeros(1980)
            stack=[(k,np.ones(1980))]
            while stack:
                node,p=stack.pop()
                if node in FOLDS or node in ENDS:
                    mass+=p
                    payoff+=p*(FOLDS[node] if node in FOLDS else ENDS[node]*outcome)
                else:
                    d,s,moves,_=TREE[node]
                    ix=t if d==1 else 52*t+r
                    ids=mapping['id'+str(d)][ix]
                    h=maps[s][mapping['perm'+str(d)][ix],pair[s]]
                    a=table[node][ids,:,h]
                    stack.extend((node+str(j),p*a[:,j]) for j in range(len(moves)))
            assert abs(mass-1).max()<1.e-10
            mx[k]=max(mx[k],float(abs(values[k][tuple(pair)]-payoff.mean())))
    assert max(mx.values())<1.e-8,mx
    return dict(checkedPairs=len(choices),orderedRunoutsPerPair=1980,maxDiff=mx)

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser();parser.add_argument('profile',type=Path);parser.add_argument('dest',type=Path)
    parser.add_argument('--checks',type=int,default=8)
    opt=parser.parse_args()
    p=opt.profile
    assert p.parent.resolve()==FOLDER.resolve()
    folder=opt.dest;folder.mkdir(exist_ok=True,parents=True)
    data=parse(p)
    x={k:data[0][k][0].T.copy() for k in FLOP}
    cuts=foldin(data)
    cross=spotcheck(data,cuts,opt.checks)
    with p.open('rb') as f:h=hashlib.file_digest(f,'sha256').hexdigest()
    summary=dict(source=p.name,case=CFG,cutKeys=CUT,allinKeys=ALLIN,pairs=int(LEGAL.sum()),attention='Flop-only deviations',sha256=h,crossCheck=cross)
    np.savez_compressed(folder/'inputs.npz',**x,**cuts)
    (folder/'cut.json').write_text(json.dumps(summary,indent=2)+'\n')
    (folder/'case.json').write_text(json.dumps(CFG,separators=(',',':'))+'\n')
    report('wrote',folder)
