// Optional single-thread fused kernel for the exact same backward recurrence as cut_values.
// Each call receives all 48 candidate rivers on one given turn, no sampling.
// The rows of R are the immutable policy arrays in order (board, action, hand).
#include <algorithm>
#include <cassert>
struct Step {int seat,street,arity, child[3], kind[3], payout[3];};
constexpr int NP=138, NQ=272, NF=52;
extern "C" void panel(const int turn,const int* rivers,const double* sign,
                      const double* const* R,const Step* info,const int* cuts,double* sums){
    alignas(64) double work[NF][NQ];
    for(int r=0;r<48;r++){
        for(int i=0;i<NP;i++){
            const double* ev=sign+(r*NP+i)*NQ;
            for(int k=0;k<NF;k++){
                auto &s=info[k];
                int board=(s.street==1)?turn:turn*52+rivers[r];
                int dim=(s.seat?NQ:NP);
                const double* probs=R[k]+board*s.arity*dim;
                double* cur=work[k];
                std::fill(cur,cur+NQ,0.);
                for(int a=0;a<s.arity;a++){
                    const double* p=probs+a*dim;
                    const int type=s.kind[a];
                    const double bonus=s.payout[a];
                    if(type==0){
                        const double* v=work[s.child[a]];
                        if(s.seat)for(int j=0;j<NQ;j++)cur[j]+=v[j]*p[j];
                        else {double w=p[i];for(int j=0;j<NQ;j++)cur[j]+=v[j]*w;}
                    }else if(type==1){
                        if(s.seat)for(int j=0;j<NQ;j++)cur[j]+=bonus*p[j];
                        else {double w=bonus*p[i];for(int j=0;j<NQ;j++)cur[j]+=w;}
                    }else{
                        if(s.seat)for(int j=0;j<NQ;j++)cur[j]+=bonus*ev[j]*p[j];
                        else {double w=bonus*p[i];for(int j=0;j<NQ;j++)cur[j]+=ev[j]*w;}
                    }
                }
            }
            for(int c=0;c<5;c++){
                double* dst=sums+(c*NP+i)*NQ;
                const double* src=work[cuts[c]];
                for(int j=0;j<NQ;j++)dst[j]+=(ev[j]==9.)?0.:src[j];
            }
        }
    }
}
