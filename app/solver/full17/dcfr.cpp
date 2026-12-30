// Pocket 1.7 2026-12-30. TexasSolver (console 02c8021) DCFR replay, AGPL-3.0.
// Port of tx/replay16.cpp to the exact public.bin suit quotient, with binary64 CFVs,
// corrected blocker subtraction and per-stabilizer regret matching.
// g++ -O3 -march=native -mprefer-vector-width=512 -ffp-contract=off -fopenmp -std=c++17 dcfr.cpp -o dcfr
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <cstdio>
#include <vector>
#include <string>
#include <chrono>
#include <omp.h>
using namespace std;
constexpr int L=320;
struct alignas(64) V {double a[L];};
struct Action {int s,d,n,prize,cost,next[3];};
struct Hand {int a,b;};
struct Item {uint16_t id,stop; uint8_t a,b;};
struct Side {int n;Item up[L],down[L];};
struct Edge {int id; vector<int> perms;};
struct Board {
    int rank[2][L],orbit[2][L];V active[2];Side row[2];
    vector<Edge> child;vector<double> mat[2];bool fixed;
};
struct State {vector<double> data;int stride;};
int H[2],B[3],O[3],hp[2][6][L],same[2][L];
vector<Board> board;
Hand hand[2][L];
V prior[2]{},root[2]{};
vector<Action> A;
vector<State> st;
double mult,disc;
void init(ifstream& f){
    auto rd=[&](void*p,int n){f.read((char*)p,n);assert(f.good());};
    auto get=[&](){int x;rd(&x,4);return x;};
    H[0]=get();H[1]=get();
    assert(H[0]<=L&&H[1]<=L);
    const int nb=get(),nt=get(),n=get();
    O[0]=0;O[1]=1;O[2]=nb;B[0]=1;B[1]=nb-1;B[2]=nt-nb;
    for(int s:{0,1}){
        rd(hand[s],8*H[s]);rd(prior[s].a,8*H[s]);
        for(auto &p:hp[s])rd(p,H[s]*4);
        fill_n(root[s].a,H[s],1.);
    }
    for(int s:{0,1})for(int i=0;i<H[s];i++){
        auto h=hand[s][i];same[s][i]=L;
        for(int j=0;j<H[1-s];j++){
            auto u=hand[1-s][j];
            if((h.a==u.a&&h.b==u.b)||(h.a==u.b&&h.b==u.a))same[s][i]=j;
        }
    }
    static_assert(sizeof(Action)==32);
    A.resize(n);rd(A.data(),n*sizeof(Action));
    board.resize(nt);
    for(int i=0;i<nt;i++){
        auto &b=board[i];
        for(int s:{0,1})rd(b.rank[s],H[s]*4);
        vector<int> stab(get());rd(stab.data(),4*stab.size());
        b.fixed=stab.size()>1;
        int idx[2][L];
        for(int s:{0,1}){
            auto r=b.rank[s];int &k=b.row[s].n;k=0;
            for(int h=0;h<H[s];h++){
                int orb=h;for(int p:stab)orb=min(orb,hp[s][p][h]);b.orbit[s][h]=orb;
                b.active[s].a[h]=r[h]>0?1.:0.;
                if(r[h])idx[s][k++]=h;
            }
            if(i>=nb)sort(idx[s],idx[s]+k,[&](int a,int v){return r[a]>r[v];});
        }
        if(i<nb){
            b.child.resize(get());
            for(auto &e:b.child){e.id=get();e.perms.resize(get());rd(e.perms.data(),4*e.perms.size());}
            for(auto &m:b.mat)m.resize(H[0]*H[1]);
            rd(b.mat[0].data(),8*H[0]*H[1]);
            for(int h=0;h<H[0];h++)for(int j=0;j<H[1];j++)b.mat[1][j*H[0]+h]=-b.mat[0][h*H[1]+j];
            continue;
        }
        for(int s:{0,1}){
            auto &m=b.row[s];auto& other=b.row[1-s];
            auto r=b.rank[s],o=b.rank[1-s];
            int j=0,k=0;
            for(int u=0;u<m.n;u++){
                int h=idx[s][u],v=idx[s][m.n-1-u];
                while(j<other.n&&o[idx[1-s][j]]>r[h])++j;
                while(k<other.n&&o[idx[1-s][other.n-1-k]]<r[v])++k;
                auto add=[&](int z,int e){return Item{uint16_t(z),uint16_t(e),uint8_t(hand[s][z].a),uint8_t(hand[s][z].b)};};
                m.up[u]=add(h,j);m.down[u]=add(v,k);
            }
        }
    }
    st.resize(n);
    for(int k=0;k<n;k++){
        auto a=A[k];auto& r=st[k];r.stride=H[a.s]*a.n;
        assert(a.n==2||a.n==3);r.data.resize(B[a.d]*3*r.stride);
        for(int b=0;b<B[a.d];b++)fill_n(r.data.data()+b*3*r.stride,r.stride,1./a.n);
    }
}
template<bool win>
inline void sweep(const Item* __restrict me,const Item* __restrict opp,int Hn,const double* __restrict reach,double* __restrict val,double prize){
    double by[52]={},total=0;
    for(int i=0,j=0;i<Hn;i++){
        auto x=me[i];
        while(j<x.stop){
            auto y=opp[j++];double v=reach[y.id];total+=v;by[y.a]+=v;by[y.b]+=v;
        }
        double z=total-by[x.a]-by[x.b];
        if(z<1.e-12*total){
            z=0.;
            for(int k=0;k<j;k++){
                auto y=opp[k];
                if(y.a!=x.a&&y.b!=x.a&&y.a!=x.b&&y.b!=x.b)z+=reach[y.id];
            }
        }
        if(win) val[x.id]=z*prize;else val[x.id]+=z*prize;
    }
}
template<int s>inline void showdown(int bi,const double* opp,double* val,double prize){
    const auto& b=board[bi];
    if(bi<O[2]){
        for(int i=0;i<H[s];i++){
            const double *row=b.mat[s].data()+i*H[1-s];double x=0;
            #pragma omp simd reduction(+:x)
            for(int j=0;j<H[1-s];j++)x+=row[j]*opp[j];
            val[i]=prize*x;
        }
        return;
    }
    fill_n(val,H[s],0.);
    const auto& m=b.row[s];const auto& o=b.row[1-s];
    sweep<true>(m.down,o.down,m.n,opp,val,prize);
    sweep<false>(m.up,o.up,m.n,opp,val,-prize);
}
template<int s>inline void fold(const Board& b,const double* __restrict opp,double* __restrict val,double prize){
    double by[52]={},total=0,overlap[L+1];overlap[L]=0.;
    for(int j=0;j<H[1-s];j++){
        auto h=hand[1-s][j];double v=opp[j];total+=v;by[h.a]+=v;by[h.b]+=v;overlap[j]=v;
    }
    for(int i=0;i<H[s];i++){
        auto h=hand[s][i];
        auto z=total-by[h.a]-by[h.b]+overlap[same[s][i]];
        if(z<1e-12*total){
            z=0.;
            for(int j=0;j<H[1-s];j++){
                auto q=hand[1-s][j];
                if(h.a!=q.a&&h.b!=q.a&&h.a!=q.b&&h.b!=q.b)z+=opp[j];
            }
        }
        val[i]=b.active[s].a[i]*z*prize;
    }
}
template<int s> void rec(int path,int bi,const double* opp,const double* own,double* val);
template<int s> __attribute__((noinline)) void chance(int path,int bi,const double* opp,const double* own,double* val){
    const auto &b=board[bi];const int len=int(b.child.size());
    V out[52];
    auto visit=[&](int i){
        int id=b.child[i].id;const auto& node=board[id];V r,u;
        for(int j=0;j<H[1-s];j++)r.a[j]=node.active[1-s].a[j]*opp[j];
        for(int j=0;j<H[s];j++)u.a[j]=node.active[s].a[j]*own[j];
        rec<s>(path,id,r.a,u.a,out[i].a);
    };
    if(!bi){
        #pragma omp parallel for schedule(dynamic,1)
        for(int i=0;i<len;i++)visit(i);
    }else for(int i=0;i<len;i++)visit(i);
    fill_n(val,H[s],0.);
    for(int i=0;i<len;i++)for(int p:b.child[i].perms)
        for(int j=0;j<H[s];j++)val[j]+=out[i].a[hp[s][p][j]];
    for(int j=0;j<H[s];j++)val[j]/=bi?44.:45.;
}
template<int s,int n>inline void update(double* __restrict p,double* __restrict r,double* __restrict sum,const double* __restrict own,const V* __restrict q,double* __restrict val){
    const int M=H[s];
    #pragma omp simd
    for(int h=0;h<M;h++){
        double total=0,v=0;
        const double w=mult*own[h];
        for(int j=0;j<n;j++)v+=p[h+j*M]*q[j].a[h];
        val[h]=v;
        for(int j=0;j<n;j++){
            int i=h+j*M;
            sum[i]+=w*p[i];
            double a=r[i]+(q[j].a[h]-v);
            a=a>0.?a*disc:a*.5;
            r[i]=a;total+=max(0.,a);
        }
        for(int j=0;j<n;j++){
            int i=h+j*M;
            p[i]=total==0.?1./n:max(0.,r[i])/total;
        }
    }
}
template<int s>void rec(int path,int bi,const double* opp,const double* own,double* val){
    auto& a=A[path];auto& store=st[path];
    double* p=store.data.data()+(bi-O[a.d])*3*store.stride;
    V q[3],r;
    if(a.s==s){
        for(int j=0;j<a.n;++j){
            int ch=a.next[j];
            if(ch==-1)fold<s>(board[bi],opp,q[j].a,-a.cost);
            else if(ch==-2)showdown<s>(bi,opp,q[j].a,a.prize);
            else{
                for(int h=0;h<H[s];h++)r.a[h]=own[h]*p[j*H[s]+h];
                if(A[ch].d==a.d)rec<s>(ch,bi,opp,r.a,q[j].a);
                else chance<s>(ch,bi,opp,r.a,q[j].a);
            }
        }
        if(a.n==2)update<s,2>(p,p+store.stride,p+2*store.stride,own,q,val);
        else update<s,3>(p,p+store.stride,p+2*store.stride,own,q,val);
        if(board[bi].fixed)for(int j=0;j<a.n;j++)for(int h=0;h<H[s];h++)
            p[j*H[s]+h]=p[j*H[s]+board[bi].orbit[s][h]];
    }else {
        for(int j=0;j<a.n;++j){
            int ch=a.next[j];auto pr=p+j*H[1-s];
            for(int h=0;h<H[1-s];h++)r.a[h]=opp[h]*pr[h];
            if(ch==-1)fold<s>(board[bi],r.a,q[j].a,a.cost);
            else if(ch==-2)showdown<s>(bi,r.a,q[j].a,a.prize);
            else if(A[ch].d==a.d)rec<s>(ch,bi,r.a,own,q[j].a);
            else chance<s>(ch,bi,r.a,own,q[j].a);
        }
        for(int h=0;h<H[s];h++)val[h]=q[0].a[h]+q[1].a[h]+(a.n==3?q[2].a[h]:0.);
    }
}
void save(string name){
    ofstream out(name+".tmp",ios::binary);
    for(int k=0;k<int(A.size());k++){
        auto a=A[k];auto& stt=st[k];int M=H[a.s];
        vector<double> buff(stt.stride);
        for(int b=0;b<B[a.d];b++){
            auto sum=stt.data.data()+(b*3+2)*stt.stride;
            for(int h=0;h<M;h++){
                double total=0;
                for(int j=0;j<a.n;j++)total+=sum[j*M+h];
                for(int j=0;j<a.n;j++)buff[h+j*M]=total>0.?sum[j*M+h]/total:1./a.n;
            }
            out.write((char*)buff.data(),buff.size()*8);
        }
    }
    out.close();if(!out.good()||rename((name+".tmp").c_str(),name.c_str())!=0)throw runtime_error("write checkpoint failed");
}
int main(int argc,char**argv){
    if(argc<3)return 1;
    for(int k=2,last=0;k<argc;k++){int n=stoi(argv[k]);if(n<=last)throw runtime_error("steps must be positive and increasing");last=n;}
    ifstream f(string(argv[1])+"/public.bin",ios::binary);init(f);
    auto start=chrono::steady_clock::now();
    V v;
    for(int k=2,t=1;k<argc;t++){
        auto power=pow(double(t),1.5);mult=double(t)*t;disc=power/(power+1.);
        rec<0>(0,0,prior[1].a,root[0].a,v.a);
        rec<1>(0,0,prior[0].a,root[1].a,v.a);
        if(t==stoi(argv[k])){save(string(argv[1])+"/ts"+to_string(t)+".bin");k++;}
        if(t<=5||t%25==0)cout<<t<<" "<<chrono::duration<double>(chrono::steady_clock::now()-start).count()<<endl;
        if(ifstream(string(argv[1])+"/stop").good())break;
    }
}
