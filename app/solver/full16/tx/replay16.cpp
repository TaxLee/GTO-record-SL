// Fixed U40 tree replay of TexasSolver console 02c8021 with Pocket 1.5 DCFR.
// Averaging, chance accumulation, showdown and card removal follow the upstream
// float evaluation order, including the rank ties in GCC std::sort. AGPL-3.0.
// Build with g++ -O3 -march=native -ffp-contract=off -fopenmp -std=c++17.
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
constexpr int N=2757,H[2]={138,272},B[3]={1,52,2704},O[3]={0,1,53},L=272;
constexpr int offs[2]={0,138};
struct alignas(64) V {float a[L];};
struct Action {int s,d,n,prize,cost,next[3];};
struct Hand {int a,b,same;};
struct Item {uint16_t id,stop; uint8_t a,b;};
struct Side {int n;Item up[L],down[L];};
struct Board {int rank[410]; V active[2];Side row[2];int nt,next[52];};
struct State {vector<float> p,reg;vector<double> sum;int stride;};
Board board[N];
Hand hand[2][L];
V prior[2]{},root[2]{};
vector<Action> A;
vector<State> st;
double mult,disc;
void init(ifstream& f){
    auto rd=[&](void*p,int n){f.read((char*)p,n);assert(f.good());};
    int n,order[52];rd(&n,4);assert(n==62);
    A.resize(n);rd(A.data(),n*sizeof(Action));
    for(int s:{0,1})for(int i=0;i<H[s];i++){
        auto& h=hand[s][i];rd(&h,8);
        root[s].a[i]=1;
    }
    rd(order,sizeof order);
    for(int s:{0,1}){
        rd(prior[s].a,H[s]*4);
        for(int i=0;i<H[s];i++){
            auto& h=hand[s][i];h.same=L;
            for(int j=0;j<H[1-s];j++){
                auto& u=hand[1-s][j];if((h.a==u.a&&h.b==u.b)||(h.a==u.b&&h.b==u.a))h.same=j;
            }
        }
    }
    for(auto& b:board)rd(b.rank,sizeof b.rank);
    for(int i=0;i<N;++i){
        auto& b=board[i];
        if(!*max_element(b.rank,b.rank+410))continue;
        int idx[2][L];
        for(int s:{0,1}){
            auto r=b.rank+offs[s];
            int &k=b.row[s].n;
            for(int h=0;h<H[s];h++)if(r[h]){idx[s][k++]=h;b.active[s].a[h]=1;}
            if(i>52)sort(idx[s],idx[s]+k,[&](int a,int v){return r[a]>r[v];});
        }
        if(i<=52){
            for(int c:order){
                int id=i==0?1+c:53+(i-1)*52+c;
                if(*max_element(board[id].rank,board[id].rank+410))b.next[b.nt++]=id;
            }
            assert(b.nt==(i?48:49));continue;
        }
        for(int s:{0,1}){
            auto &m=b.row[s];auto& other=b.row[1-s];
            auto r=b.rank+offs[s],o=b.rank+offs[1-s];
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
        int size=B[a.d]*r.stride;
        r.p.assign(size,1.f/a.n);r.reg.assign(size,0.f);r.sum.assign(size,0.);
    }
}
template<bool win>
inline void sweep(const Item* __restrict me,const Item* __restrict opp,int Hn,const float* __restrict reach,float* __restrict val,float prize){
    float by[52]={},total=0;
    for(int i=0,j=0;i<Hn;i++){
        auto x=me[i];
        while(j<x.stop){
            auto y=opp[j++];float v=reach[y.id];total+=v;by[y.a]+=v;by[y.b]+=v;
        }
        float z=(total-by[x.a]-by[x.b])*prize;
        if(win) val[x.id]=z;else val[x.id]+=z;
    }
}
template<int s>inline void showdown(const Board& b,const float* opp,float* val,float prize){
    const auto& m=b.row[s];const auto& o=b.row[1-s];
    sweep<true>(m.up,o.up,m.n,opp,val,prize);
    sweep<false>(m.down,o.down,m.n,opp,val,-prize);
}
template<int s>inline void fold(const Board& b,const float* __restrict opp,float* __restrict val,float prize){
    float by[52]={},total=0;
    for(int j=0;j<H[1-s];j++){
        auto h=hand[1-s][j];float v=opp[j];total+=v;by[h.a]+=v;by[h.b]+=v;
    }
    for(int i=0;i<H[s];i++){
        auto h=hand[s][i];
        val[i]=b.active[s].a[i]*((total-by[h.a]-by[h.b]+(h.same==L?0.f:opp[h.same]))*prize);
    }
}
template<int s> void rec(int path,int bi,const float* opp,const float* own,float* val,float prize);
template<int s> inline void child(int path,int next,const float* opp,const float* own,float* val,float prize,int d){
    const auto& b=board[next];V r,u;
    for(int i=0;i<H[1-s];i++)r.a[i]=b.active[1-s].a[i]*(opp[i]/(45-d));
    if(path==-2&&d==1){
        fill(val,val+H[s],0.f);showdown<s>(b,r.a,val,prize);return;
    }
    for(int i=0;i<H[s];i++)u.a[i]=b.active[s].a[i]*own[i];
    rec<s>(path,next,r.a,u.a,val,prize);
}
template<int s> __attribute__((noinline)) void chance(int path,int bi,const float* opp,const float* own,float* val,float prize){
    auto& b=board[bi];
    if(bi==0){
        V buf[52];
        #pragma omp parallel for schedule(static)
        for(int i=0;i<b.nt;i++)child<s>(path,b.next[i],opp,own,buf[i].a,prize,0);
        for(int i=0;i<b.nt;i++)for(int h=0;h<H[s];h++)val[h]+=buf[i].a[h];
    }else{
        for(int i=0;i<b.nt;i++){
            V v;child<s>(path,b.next[i],opp,own,v.a,prize,1);
            for(int h=0;h<H[s];h++)val[h]+=v.a[h];
        }
    }
}
template<int s,int n>inline void update(float* __restrict p,float* __restrict r,double* __restrict sum,const float* __restrict own,const V* __restrict q,const float* __restrict val){
    const int M=H[s];
    #pragma omp simd
    for(int h=0;h<M;h++){
        float total=0;
        const double w=mult*own[h];
        for(int j=0;j<n;j++){
            int i=h+j*M;
            sum[i]+=w*p[i];
            float v=r[i]+(q[j].a[h]-val[h]);
            v=v>0.f?float(v*disc):v*.5f;
            r[i]=v;total+=max(0.f,v);
        }
        for(int j=0;j<n;j++){
            int i=h+j*M;
            p[i]=total==0.f?1.f/n:max(0.f,r[i])/total;
        }
    }
}
template<int s>void rec(int path,int bi,const float* opp,const float* own,float* val,float prize){
    fill(val,val+H[s],0.f);
    int d=(bi>0)+(bi>52);
    if((path==-2?2:A[path].d)>d) return chance<s>(path,bi,opp,own,val,prize);
    if(path==-2)return showdown<s>(board[bi],opp,val,prize);
    auto& a=A[path];auto& store=st[path];
    int pos=(bi-O[d])*store.stride;
    float* p=store.p.data()+pos;
    V q[3],r;
    if(a.s==s){
        for(int j=0;j<a.n;++j){
            int ch=a.next[j];auto pr=p+j*H[s];
            if(ch==-1)fold<s>(board[bi],opp,q[j].a,-a.cost);
            else{
                if(ch!=-2)for(int h=0;h<H[s];h++)r.a[h]=own[h]*pr[h];
                rec<s>(ch,bi,opp,ch==-2?own:r.a,q[j].a,a.prize);
            }
            for(int h=0;h<H[s];h++)val[h]+=q[j].a[h]*pr[h];
        }
        if(a.n==2)update<s,2>(p,store.reg.data()+pos,store.sum.data()+pos,own,q,val);
        else update<s,3>(p,store.reg.data()+pos,store.sum.data()+pos,own,q,val);
    }else for(int j=0;j<a.n;++j){
        int ch=a.next[j];auto pr=p+j*H[1-s];
        for(int h=0;h<H[1-s];h++)r.a[h]=opp[h]*pr[h];
        if(ch==-1)fold<s>(board[bi],r.a,q[j].a,a.cost);
        else rec<s>(ch,bi,r.a,own,q[j].a,a.prize);
        for(int h=0;h<H[s];h++)val[h]+=q[j].a[h];
    }
}
void save(string name){
    ofstream out(name+".tmp",ios::binary);
    for(int k=0;k<int(A.size());k++){
        auto a=A[k];auto& stt=st[k];int M=H[a.s];
        vector<float> buff(stt.stride);
        for(int b=0;b<B[a.d];b++){
            auto sum=stt.sum.data()+b*stt.stride;
            for(int h=0;h<M;h++){
                double total=0;
                for(int j=0;j<a.n;j++)total+=sum[j*M+h];
                for(int j=0;j<a.n;j++)buff[h*a.n+j]=total>0.?float(sum[j*M+h]/total):1.f/a.n;
            }
            out.write((char*)buff.data(),buff.size()*4);
        }
    }
    out.close();if(!out.good()||rename((name+".tmp").c_str(),name.c_str())!=0)throw runtime_error("write checkpoint failed");
}
int main(int argc,char**argv){
    if(argc<4)return 1;
    for(int k=3,last=0;k<argc;k++){int n=stoi(argv[k]);if(n<=last)throw runtime_error("steps must be positive and increasing");last=n;}
    ifstream f(argv[1],ios::binary);init(f);
    auto start=chrono::steady_clock::now();
    V v;
    for(int k=3,t=1;k<argc;t++){
        auto power=pow(double(t),1.5);mult=double(t)*t;disc=power/(power+1.);
        rec<0>(0,0,prior[1].a,root[0].a,v.a,0.f);
        rec<1>(0,0,prior[0].a,root[1].a,v.a,0.f);
        if(t==stoi(argv[k])){save(string(argv[2])+to_string(t)+".bin");k++;}
        if(t<=5||t%25==0)cout<<t<<" "<<chrono::duration<double>(chrono::steady_clock::now()-start).count()<<endl;
        if(ifstream("cache/stop").good())break;
    }
}
