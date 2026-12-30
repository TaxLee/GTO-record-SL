// One canonical public board, both private cards explicit.  Exact backward evaluation
// only; no training, regret updates, or counterfactual recursion in this kernel.
#include <algorithm>
#include <cassert>
struct Step {int seat,street,arity, child[3], kind[3], payout[3];};
constexpr int MaxN=384, MaxK=416;
extern "C" void panel(int ns,int np,int nq,int nc,int tc,int rc,const double* sign,
                     const double* const* R,const Step* info,const int* cuts,double* out){
    assert(ns<=MaxK && nq<=MaxN && nc<=ns);
    alignas(64) double work[MaxK][MaxN];
    for(int i=0;i<np;i++){
        const double* ev=sign+i*nq;
        for(int k=0;k<ns;k++){
            auto &s=info[k];
            int board=(s.street==1)?tc:rc;
            int dim=s.seat?nq:np;
            const double* probs=R[k]+board*s.arity*dim;
            double* cur=work[k];
            std::fill(cur,cur+nq,0.);
            for(int a=0;a<s.arity;a++){
                const double* p=probs+a*dim;
                const int type=s.kind[a];
                const double bonus=s.payout[a];
                if(type==0){
                    const double* v=work[s.child[a]];
                    if(s.seat)for(int j=0;j<nq;j++)cur[j]+=v[j]*p[j];
                    else {double w=p[i];for(int j=0;j<nq;j++)cur[j]+=v[j]*w;}
                }else if(type==1){
                    if(s.seat)for(int j=0;j<nq;j++)cur[j]+=bonus*p[j];
                    else {double w=bonus*p[i];for(int j=0;j<nq;j++)cur[j]+=w;}
                }else{
                    if(s.seat)for(int j=0;j<nq;j++)cur[j]+=bonus*ev[j]*p[j];
                    else {double w=bonus*p[i];for(int j=0;j<nq;j++)cur[j]+=ev[j]*w;}
                }
            }
        }
        for(int c=0;c<nc;c++){
            double* dst=out+(c*np+i)*nq;
            const double* src=work[cuts[c]];
            for(int j=0;j<nq;j++)dst[j]=(ev[j]==9.)?0.:src[j];
        }
    }
}
