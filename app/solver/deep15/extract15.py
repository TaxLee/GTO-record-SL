"""Cache an OpenSpiel EFG as a depth-first array, with its actual action order and payoffs."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'wide'))
import argparse, json, time, struct, os
from solve_os import Native, Layout, SCENARIOS, np

def extract(dest):
    cfg=SCENARIOS['flopQ']
    g=Layout(cfg)
    native=Native(g,merge=True)
    dest=Path(dest)
    dest.mkdir(exist_ok=True,parents=True)
    print('native EFG',native.meta,flush=True)
    info=[max(int(a.max()) for k,a in native.maps.items() if g.menu[k][0]==s) for s in (0,1)]
    assert sum(info)==native.meta['infosets']
    sizes=np.zeros(sum(info),np.int32)
    fmt=struct.Struct('<iiii2d')
    body=bytearray(native.meta['nodes']*fmt.size)
    pos=0
    def rec(state,pr):
        nonlocal pos
        i=pos;pos+=1
        if state.is_terminal():
            v,w=state.returns()
            assert v==-w
            fmt.pack_into(body,i*fmt.size,-2,0,-1,pos,pr,v)
        elif state.is_chance_node():
            outcomes=state.chance_outcomes()
            assert abs(sum(q for _,q in outcomes)-1)<1.e-10
            for j,q in outcomes:rec(state.child(j),q)
            fmt.pack_into(body,i*fmt.size,-1,len(outcomes),-1,pos,pr,0.)
        else:
            seat=state.current_player()
            x,y,h,_=state.information_state_string().split('-')
            assert int(x)==int(y)==seat and 0<int(h)<=info[seat]
            uid=sum(info[:seat])+int(h)-1
            actions=state.legal_actions()
            assert actions==list(range(len(actions))) and 2<=len(actions)<=12
            assert sizes[uid] in (0,len(actions))
            sizes[uid]=len(actions)
            for j in actions:rec(state.child(j),1.)
            fmt.pack_into(body,i*fmt.size,seat,len(actions),uid,pos,pr,0.)
    rec(native.game.new_initial_state(),1.)
    assert pos==native.meta['nodes'] and min(sizes)>1
    with (dest/'game.bin').open('wb') as f:
        f.write(struct.pack('<iii',pos,*info));f.write(sizes.astype('<i4').tobytes());f.write(body)
    np.savez(dest/'maps.npz',**native.maps,**{'class'+str(i):a for i,a in enumerate(native.ids)},count=np.array(info))
    meta={**native.meta,'infoPerSeat':info,'entries':int(sizes.sum())}
    (dest/'extract.json').write_text(json.dumps(meta,indent=2))
    print(meta,flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--dest',type=Path,default=Path('cache'))
    extract(p.parse_args().dest)
