// Independent EV and best response traversal. Terminal payoffs for both seats
// are computed on one sweep. No regret or averaging code is called here.
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <iostream>
#include <fstream>
#include <iomanip>
#include <cstdio>
#include <vector>
#include <string>
#include <sys/mman.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>
using namespace std;
constexpr int MAX=320;
using Row=array<double,MAX>;
struct Pair { Row v[2]; };
struct EV { Pair avg,br; };
struct Action {int s,d,n,prize,cost,ch[3];};
struct Deal {int b;vector<int> perm;};
struct Board {
    vector<Deal> next;
    int rank[2][MAX],mult=0;
    vector<int> order;
    vector<double> eq;
};
struct Hand {int a,b;};
struct Summary{
    double act[3]{},mass=0,v=0,local=0;
    // Each river histogram is weighted over (hand, board, path).
    double equity[3][3]{},eqSum[3]{};
    double maxReach=0;
};
vector<Board> boards;
vector<Action> menu;
vector<size_t> offsets;
vector<Summary> stats;
vector<vector<double>> rows;
int H[2],hp[2][6][MAX],same[2][MAX],origin[3],width[3];
Hand hands[2][MAX];
Pair init;
double norm,denom[3],gain[2][3];
const double* profile[2];
void load(string folder,string ip,string oop){
    ifstream f(folder+"/public.bin",ios::binary);f.exceptions(ios::failbit|ios::badbit);
    auto bytes=[&](void* x,int n){f.read((char*)x,n);};
    auto get=[&](){int x;bytes(&x,4);return x;};
    H[0]=get();H[1]=get();int nb=get(),nt=get(),n=get();
    for(int s=0;s<2;s++){
        assert(H[s]<=MAX);bytes(hands[s],8*H[s]);bytes(init.v[s].data(),8*H[s]);
        for(int p=0;p<6;p++)bytes(hp[s][p],4*H[s]);
    }
    for(int s=0;s<2;s++)for(int h=0;h<H[s];h++){
        auto [a,b]=hands[s][h];same[s][h]=-1;
        for(int j=0;j<H[1-s];j++){
            auto [u,v]=hands[1-s][j];
            if((a==u&&b==v)||(a==v&&b==u))same[s][h]=j;
            if(!s&&a!=u&&a!=v&&b!=u&&b!=v)norm+=init.v[0][h]*init.v[1][j];
        }
    }
    denom[0]=norm;denom[1]=norm*45;denom[2]=norm*1980;
    origin[0]=0;origin[1]=1;origin[2]=nb;
    width[0]=1;width[1]=nb-1;width[2]=nt-nb;
    menu.resize(n);stats.resize(n);rows.resize(n);
    static_assert(sizeof(Action)==32);bytes(menu.data(),32*n);
    size_t size=0;
    for(int k=0;k<n;k++){
        auto a=menu[k];offsets.push_back(size);size+=size_t(width[a.d])*a.n*H[a.s];
        if(a.d<2)rows[k].resize(size_t(width[a.d])*H[a.s]*(1+a.n*2));
    }
    for(int s=0;s<2;s++){
        if(s&&oop==ip){profile[1]=profile[0];break;}
        string file=s?oop:ip;
        int fd=open(file.c_str(),O_RDONLY);assert(fd>=0);
        struct stat info;assert(!fstat(fd,&info)&&size*8==size_t(info.st_size));
        profile[s]=(const double*)mmap(NULL,size*8,PROT_READ,MAP_PRIVATE,fd,0);
        assert(profile[s]!=MAP_FAILED);close(fd);
    }
    boards.resize(nt);boards[0].mult=1;
    for(int i=0;i<nt;i++){
        auto& b=boards[i];
        for(int s=0;s<2;s++)bytes(b.rank[s],4*H[s]);
        f.seekg(4*get(),ios::cur);
        assert(b.mult>0);
        if(i<nb){
            b.next.resize(get());
            for(auto& t:b.next){
                t.b=get();t.perm.resize(get());bytes(t.perm.data(),4*t.perm.size());
                boards[t.b].mult+=b.mult*t.perm.size();
            }
            b.eq.resize(H[0]*H[1]);bytes(b.eq.data(),8*b.eq.size());
        }else {
            for(int s=0;s<2;s++)for(int h=0;h<H[s];h++)if(b.rank[s][h])b.order.push_back(s*MAX+h);
            sort(b.order.begin(),b.order.end(),[&](int u,int v){return b.rank[u/MAX][u%MAX]<b.rank[v/MAX][v%MAX];});
        }
    }
}
struct Sum{double total=0,cards[52]={};void add(Hand h,double x){total+=x;cards[h.a]+=x;cards[h.b]+=x;}
double query(Hand h)const{return total-cards[h.a]-cards[h.b];}};
void mass(const Board& b,const Pair& r,Pair& m){
    for(int s=0;s<2;s++){
        Sum w;int o=1-s;
        for(int j=0;j<H[o];j++)w.add(hands[o][j],r.v[o][j]);
        for(int h=0;h<H[s];h++){
            if(!b.rank[s][h]){m.v[s][h]=0;continue;}
            auto x=hands[s][h];
            double z=w.query(x)+(same[s][h]<0?0:r.v[o][same[s][h]]);
            if(z<1.e-11*w.total){
                z=0;for(int l=0;l<H[o];l++){auto y=hands[o][l];if(x.a!=y.a&&x.a!=y.b&&x.b!=y.a&&x.b!=y.b)z+=r.v[o][l];}
            }
            m.v[s][h]=z;
        }
    }
}
// Total win mass minus loss mass. Handle a whole equal-rank group before inserting its members.
void show(const Board& b,const Pair& r,Pair& value){
    value={};
    if(!b.eq.empty()){
        for(int i=0;i<H[0];i++){
            double t=0;auto e=b.eq.data()+i*H[1];
            for(int j=0;j<H[1];j++){t+=e[j]*r.v[1][j];value.v[1][j]-=e[j]*r.v[0][i];}
            value.v[0][i]=t;
        }
        return;
    }
    const auto& v=b.order;
    for(int sign:{1,-1}){
        Sum a[2];int n=(int)v.size();
        for(int i=sign>0?0:n-1;unsigned(i)<unsigned(n);){
            auto rank=[&](int k){int u=v[k];return b.rank[u/MAX][u%MAX];};
            int j=i+sign;while(unsigned(j)<unsigned(n)&&rank(j)==rank(i))j+=sign;
            for(int l=i;l!=j;l+=sign){int s=v[l]/MAX,h=v[l]%MAX;
                double z=a[1-s].query(hands[s][h]);
                if(z<1e-12*a[1-s].total){
                    z=0;auto x=hands[s][h];
                    for(int m=sign>0?0:n-1;m!=i;m+=sign)if(v[m]/MAX!=s){
                        auto y=hands[1-s][v[m]%MAX];if(x.a!=y.a&&x.a!=y.b&&x.b!=y.a&&x.b!=y.b)z+=r.v[1-s][v[m]%MAX];
                    }
                }
                value.v[s][h]+=sign*z;
            }
            for(int l=i;l!=j;l+=sign){int s=v[l]/MAX,h=v[l]%MAX;a[s].add(hands[s][h],r.v[s][h]);}
            i=j;
        }
    }
}
void visit(int k,int bi,const Pair& r,EV& out);
void chance(int k,int bi,const Pair& r,EV& out){
    out={};double n=bi?44:45;
    for(const auto& t:boards[bi].next){
        Pair next=r;EV child;
        for(int s=0;s<2;s++)for(int i=0;i<H[s];i++)if(!boards[t.b].rank[s][i])next.v[s][i]=0;
        visit(k,t.b,next,child);
        for(int p:t.perm)for(int s=0;s<2;s++)for(int i=0;i<H[s];i++){
            int j=hp[s][p][i];
            out.avg.v[s][i]+=child.avg.v[s][j];out.br.v[s][i]+=child.br.v[s][j];
        }
    }
    for(int s=0;s<2;s++)for(int i=0;i<H[s];i++){out.avg.v[s][i]/=n;out.br.v[s][i]/=n;}
}
void visit(int k,int bi,const Pair& r,EV& out){
    auto a=menu[k];const auto& b=boards[bi];int s=a.s,o=1-s,n=H[s],ix=bi-origin[a.d];
    const auto* p=profile[s]+offsets[k]+size_t(ix)*a.n*n;
    auto& m=stats[k];Pair w,eq;
    mass(b,r,w);EV u[3];
    bool histogram=a.d==2&&a.ch[a.n-1]!=-1;
    if(histogram)show(b,r,eq);
    for(int j=0;j<a.n;j++){
        int t=a.ch[j];Pair next=r;
        for(int i=0;i<n;i++)next.v[s][i]*=p[j*n+i];
        if(t<0){
            Pair a0;
            if(t==-1){
                mass(b,next,a0);
                for(int l=0;l<2;l++)for(int i=0;i<H[l];i++)a0.v[l][i]*=l==s?-a.cost:a.cost;
            }else{
                show(b,next,a0);
                for(int l=0;l<2;l++)for(int i=0;i<H[l];i++)a0.v[l][i]*=a.prize;
            }
            u[j].avg=u[j].br=a0;
        }else if(menu[t].d==a.d)visit(t,bi,next,u[j]);else chance(t,bi,next,u[j]);
    }
    for(int i=0;i<n;i++){
        double sum=0,best=-1e99,v=0,brmix=0;
        double prob=w.v[s][i]*r.v[s][i]/denom[a.d];
        double per=prob*b.mult;
        double e=histogram&&w.v[s][i]>0?.5*(1.+eq.v[s][i]/w.v[s][i]):0;
        int bin=e<=.25+1e-10?0:e>=.75-1e-10?2:1;
        double *rec=a.d<2?rows[k].data()+(ix*n+i)*(2*a.n+1):nullptr;
        if(rec)rec[0]=prob;
        m.mass+=per;m.maxReach=max(m.maxReach,prob);
        for(int j=0;j<a.n;j++){
            double px=p[j*n+i],val=u[j].avg.v[s][i],br=u[j].br.v[s][i];
            sum+=px;v+=val*px;best=max(best,br);brmix+=px*br;
            assert(px>=0&&px<=1+1e-10);
            m.act[j]+=per*px;
            if(histogram){m.equity[j][bin]+=per*px;m.eqSum[j]+=per*px*e;}
            if(rec){
                rec[1+j]=px;rec[1+a.n+j]=w.v[s][i]>0?val/w.v[s][i]+a.cost:0;
                if(a.ch[j]==-1){assert(abs(rec[1+a.n+j])<1e-6);rec[1+a.n+j]=0;}
            }
        }
        assert(abs(sum-1.)<1.e-8);
        out.avg.v[s][i]=v;out.br.v[s][i]=best;
        double z=r.v[s][i]*b.mult/denom[a.d];
        m.local+=z*(best-brmix);m.v+=z*v+per*a.cost;
        gain[s][a.d]+=z*(best-brmix);
    }
    for(int i=0;i<H[o];i++){
        double v=0,z=0;for(int j=0;j<a.n;j++){v+=u[j].avg.v[o][i];z+=u[j].br.v[o][i];}
        out.avg.v[o][i]=v;out.br.v[o][i]=z;
    }
}
int main(int argc,char**argv){
    assert(argc==5);load(argv[1],argv[2],argv[3]);
    EV out{};visit(0,0,init,out);
    double v[2]={},br[2]={};
    for(int s=0;s<2;s++){
        for(int i=0;i<H[s];i++){v[s]+=init.v[s][i]*out.avg.v[s][i]/norm;br[s]+=init.v[s][i]*out.br.v[s][i]/norm;}
        assert(abs(br[s]-v[s]-gain[s][0]-gain[s][1]-gain[s][2])<1e-6);
    }
    assert(abs(v[0]+v[1])<1e-7&&abs(stats[0].mass-1.)<1e-8);
    ofstream f(string(argv[4])+".rows",ios::binary);f.exceptions(ios::badbit|ios::failbit);
    ofstream g(string(argv[4])+".txt");g<<setprecision(17);
    g<<v[0]+menu[0].cost<<" "<<menu[0].cost-br[1]<<" "<<menu[0].cost+br[0]<<" "<<br[0]+br[1]<<" "<<norm;
    for(auto &s:gain)for(double x:s)g<<" "<<x;g<<"\n";
    for(int k=0;k<int(menu.size());k++){
        if(!rows[k].empty())f.write((char*)rows[k].data(),rows[k].size()*8);
        auto& m=stats[k];g<<m.mass<<" "<<m.maxReach<<" "<<m.local<<" "<<m.v;
        for(int j=0;j<menu[k].n;j++){g<<" "<<m.act[j]<<" "<<m.eqSum[j];for(double x:m.equity[j])g<<" "<<x;}
        g<<"\n";
    }
}
