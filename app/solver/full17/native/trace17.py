"""Trace float32 cancellation in a few small-tree branches. First run check_float17.py."""
from native17 import *
def trace(folder):
    cpp=(folder/'replay_small.cpp').read_text()
    exe=folder/'trace_small'
    anchor='        if(a.n==2)update<s,2>'
    assert cpp.count(anchor)==1
    cpp=cpp.replace(anchor,r"""
        ifstream num;
        const int nk=A.size();
        if(path<0)abort();
        if((nk==198 || nk==322) && bi<=52){
            if(bi==0||bi==37||bi==41) {
                for(int h=0;h<H[s];h++){
                    auto u=hand[s][h];double mass=0.;
                    for(int i=0;i<H[1-s];i++){
                        auto v=hand[1-s][i];
                        if(u.a!=v.a && u.a!=v.b && u.b!=v.a && u.b!=v.b)mass+=opp[i];
                    }
                    cerr.precision(12);
                    cerr<<int(sqrt(mult))<<" "<<path<<" "<<bi<<" "<<h<<" "<<own[h]<<" "<<mass<<" "<<val[h];
                    for(int j=0;j<a.n;j++)cerr<<" "<<q[j].a[h];
                    for(int j=0;j<a.n;j++)cerr<<" "<<store.reg[pos+h+j*H[s]];
                    for(int j=0;j<a.n;j++)cerr<<" "<<p[h+j*H[s]];
                    cerr<<"\n";
                }
            }
        }
""".replace('        ifstream num;','')+anchor)
    new=folder/'trace_small.cpp';new.write_text(cpp)
    subprocess.run(['g++','-O3','-march=native','-ffp-contract=off','-fopenmp','-std=c++17',str(new),'-o',str(exe)],check=True)
    for d in [100,200]:
        base=folder/f'small{d}'
        c=json.loads((base/'case.json').read_text())
        g=Game(c)
        with (base/'trace.txt').open('w') as log:
            subprocess.run([str(exe),'cache/input.bin','cache/instrument','1','2','4'],cwd=base,env={**os.environ,'OMP_NUM_THREADS':'1'},stderr=log,check=True)
        for step in [1,2,4]:
            assert digest(base/'cache'/f'instrument{step}.bin')==digest(base/'cache'/f'step{step}.bin')
        entries=[]
        targets={100:{('t1001','5s','AsTs')},200:{('t11','', 'AsTs'),('t0200','4s','Ks9s')}}
        for line in (base/'trace.txt').read_text().splitlines():
            words=line.split()
            step,path,bi,h=map(int,words[:4])
            k=list(g.menu)[path]
            s,depth,z,A,hist=g.menu[k];H=g.H[s][h]
            card=DECK[bi-1] if bi else ''
            if (k,card,H) not in targets[d]:continue
            m=len(A);values=list(map(float,words[4:]))
            assert len(values)==3+3*m
            entries.append(dict(k=k,board=g.B+([card] if card else []),hand=H,seat=['IP','OOP'][s],actions=A,
                               step=step,own=values[0],compatibleOpponentMass=values[1],cfv=values[2],
                               actionCfv=values[3:3+m],previousRegrets=values[3+m:3+2*m],currentStrategy=values[3+2*m:]))
        assert len(entries)==4*len(targets[d]),len(entries)
        (base/'float_trace.json').write_text(json.dumps(entries,indent=2)+'\n')
if __name__=='__main__':trace(Path(sys.argv[1]).resolve())
