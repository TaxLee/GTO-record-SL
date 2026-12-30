"""Validate conditioning and payouts independently of each solver."""
import unittest
import copy
from score import *
from solve_os import Native
import pyspiel

class Verification(unittest.TestCase):
    def test_deals(self):
        expected={'flopQ':(30,289368),'turnK':(169,11676),'riverA':(916,320),'riverJ':(1105,360)}
        for key,c in SCENARIOS.items():
            g=Layout(c)
            self.assertEqual(expected[key],(len(g.pairs),g.infos()))
            self.assertTrue(len(g.pairs)<np.prod(g.n))
            for a,h in enumerate(g.H[0]):
                for b,f in enumerate(g.H[1]):
                    ok=not cards(h)&cards(f)
                    self.assertEqual(bool(g.ok[0][0,a,b]),ok)
                    self.assertEqual(g.ok[-1][:,a,b].sum(),g.ways[-1] if ok else 0)
            for k,(s,d,z,m,history) in g.menu.items():
                self.assertEqual(len(k),1+len(history))
                if not history:self.assertEqual(s,1)
                self.assertEqual(len(set(m)),len(m))
                if 'c' in m:
                    self.assertEqual(m[-1],'f')
                    self.assertGreater(z[1-s],z[s])
                for a in m:
                    if a[0] in 'rb':
                        self.assertLessEqual(z[s]+int(a[1:]),g.S)
                        if a[0]=='r':self.assertEqual(z[s]+int(a[1:]),g.S)
    def test_blocked_and_duplicate_inputs(self):
        for h in ('AsQs','QsAs','Qh7c','4h4h','Vh8s'):
            c=copy.deepcopy(SCENARIOS['flopQ'])
            c['ip'].append(h)
            with self.assertRaises(AssertionError):Layout(c)
    def test_merge_respects_all_pairs(self):
        g=Layout(SCENARIOS['flopQ'])
        ids,ch,reps=g.classes(True)
        self.assertEqual(list(map(len,reps)),[1,33,757])
        for d in [1,2]:
            valid=np.flatnonzero(g.public[d])
            sampled=[reps[d][ids[d][i]] for i in valid]
            self.assertTrue(np.array_equal(g.ok[d][valid],g.ok[d][sampled]))
            np.testing.assert_allclose(g.w[d][valid],g.w[d][sampled],atol=1.e-13)
    def test_native_tiny_and_equal_pots(self):
        small=copy.deepcopy(SCENARIOS['riverA'])
        small['ip']=['AhAs','9c8c','5c4c']
        small['oop']=['Ah8h','5c4c','KhQh']
        g=Layout(small);engine=Native(g,False)
        solver=pyspiel.CFRPlusSolver(engine.game)
        for _ in range(13):solver.evaluate_and_update_policy()
        v=engine.expand(solver.tabular_average_policy())
        direct=engine.native_value(v)
        r,detail=audit(g,v)
        self.assertAlmostEqual(r['ip']+r['oop'],g.P)
        for col in ('ip','nash'):self.assertAlmostEqual(direct[col],r[col])
        self.assertAlmostEqual(sum(rec.gain.sum() for rec in detail.values()),r['nash'])
        # Force XX and compare the self-play payoff to direct showdown equity.
        for k in ('t','t0'):
            v[k][:]=0;v[k][:,:,0]=1
        forced,_=audit(g,v)
        eq=sum((1+g.w[0][0,i,j])/2 for i,j in g.pairs)/len(g.pairs)
        self.assertAlmostEqual(forced['ip'],eq*g.P)
    def test_last_street_and_terminal_calls(self):
        for c in SCENARIOS.values():
            g=Layout(c)
            rng=np.random.default_rng(62914)
            v={}
            for k,(s,d,z,m,_) in g.menu.items():
                r=rng.uniform(.2,1,size=(52**d,g.n[s],len(m)))
                r/=r.sum(2,keepdims=True);r[~g.active[d][s]]=0
                v[k]=r
            _,detail=audit(g,v)
            for k,n in detail.items():
                s,d,z,m,_=g.menu[k]
                active=n.reach>0
                if 'c' in m and (d==g.L or max(z)==g.S):
                    gross=g.P+2*max(z)
                    call=max(z)-min(z)
                    winner=g.w[d] if s==0 else -g.w[d].swapaxes(1,2)
                    eq=((1+winner)*n.post/2).sum(2)
                    np.testing.assert_allclose(n.q[:,:,0][active],(gross*eq-call)[active],atol=1e-9)
                if 'f' in m:np.testing.assert_allclose(n.q[:,:,-1],0,atol=1.e-9)
                np.testing.assert_allclose(n.post.sum(2)[active],1,atol=1e-10)
                legal=g.ok[d] if s==0 else g.ok[d].swapaxes(1,2)
                self.assertFalse((n.post[~legal]>0).any())
    def test_kicker_and_tie(self):
        c=copy.deepcopy(SCENARIOS['riverA'])
        c.update(board=['As','Ks','Qs','Js','Ts'],ip=['8h7h','AdAc'],oop=['2c3d','4c5d'])
        g=Layout(c)
        self.assertFalse(np.any(g.w[0]))

if __name__=='__main__':unittest.main()
