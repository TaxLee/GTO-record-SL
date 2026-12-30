// OpenSpiel EFG replay. Reads only the exact DFS array produced by extract15.py.
// Preserve DFS order, all chance weights and local action order in each alternating update.
// Compile with -ffp-contract=off, without fast-math. Little-endian x86_64.
#include <algorithm>
#include <array>
#include <cassert>
#include <chrono>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <vector>
#include <string>
struct Raw {int32_t role,n,id,end; double p,pay;};
static_assert(sizeof(Raw)==32);
struct Node {int32_t role,n,id,end; double p,data;};
constexpr int MAXA=12;
struct Block {double p[MAXA],r[MAXA],s[MAXA];};
struct Info {int n; int start;};
using std::vector;
template<class T> void take(std::ifstream& f,T *a,size_t n=1) {
    f.read(reinterpret_cast<char*>(a),n*sizeof(T));assert(f.good());
}
vector<Raw> rows;
vector<Node> tree;
vector<Info> info;
vector<double> cur,reg,avg;
int n0,n1,nAll;
int compact(int i,double pc){
    const auto x=rows[i];
    const int first=tree.size();
    tree.push_back(Node{x.role,x.n,x.id,x.end,x.p,x.role==-2?x.pay:pc});
    bool terminal=x.role==-1;double val=0;
    int at=i+1;
    for(int j=0;j<x.n;++j){
        int hit=compact(at,x.role==-1?pc*rows[at].p:pc);
        if(tree[hit].role!=-2)terminal=false;
        if(terminal)val+=tree[hit].p*tree[hit].data;
        at=rows[at].end;
    }
    assert(x.end==at);
    if(terminal){
        // No player below this chance node. Its mean is constant over iterations.
        tree.resize(first+1);
        tree[first]=Node{-2,0,-1,first+1,x.p,val};
    }
    tree[first].end=tree.size();
    return first;
}
int step;
template<int side>
double traverse(int i,double own,double opp) {
    const auto& x=tree[i];
    if(x.role==-2)return side==0?x.data:-x.data;
    int next=i+1;
    double value=0.;
    if(x.role==-1){
        for(int j=0;j<x.n;++j) {
            value+=tree[next].p*traverse<side>(next,own,opp);
            next=tree[next].end;
        }
        return value;
    }
    if(own==0.&&opp==0.)return 0.;
    const int offset=info[x.id].start;
    const double *p=cur.data()+offset;
    if(x.role!=side){
        for(int j=0;j<x.n;++j){
            value+=p[j]*traverse<side>(next,own,opp*p[j]);next=tree[next].end;
        }
        return value;
    }
    double q[MAXA];
    for(int j=0;j<x.n;++j){
        q[j]=traverse<side>(next,own*p[j],opp);
        value+=p[j]*q[j];next=tree[next].end;
    }
    const double weight=opp*x.data, ownWeight=step*own;
    for(int j=0;j<x.n;++j){
        reg[offset+j]+=weight*(q[j]-value);
        avg[offset+j]+=ownWeight*p[j];
    }
    return value;
}
void match(int a,int b){
    for(int i=a;i<b;++i){
        const auto x=info[i];auto p=cur.data()+x.start,r=reg.data()+x.start;
        double sum=0;
        for(int j=0;j<x.n;++j){r[j]=std::max(0.,r[j]);sum+=r[j];}
        for(int j=0;j<x.n;++j)p[j]=sum>0?r[j]/sum:1./x.n;
    }
}
void save(const std::string &path) {
    std::ofstream out(path,std::ios::binary);
    for(const auto x:info){
        const double *s=avg.data()+x.start;
        double sum=0.;for(int j=0;j<x.n;++j)sum+=s[j];
        for(int j=0;j<x.n;++j){
            const double p=sum>0?s[j]/sum:1./x.n;
            out.write(reinterpret_cast<const char*>(&p),sizeof(double));
        }
    }
    assert(out.good());
}
int main(int argc,char **argv){
    assert(argc>=4);
    std::ifstream f(argv[1],std::ios::binary);
    int n;take(f,&n);take(f,&n0);take(f,&n1);nAll=n0+n1;
    int total=0;
    for(int i=0;i<nAll;++i){
        int m;take(f,&m);assert(2<=m&&m<=MAXA);info.push_back({m,total});total+=m;
    }
    rows.resize(n);take(f,rows.data(),n);f.close();
    for(const auto& a:rows)if(a.role>=0)assert(a.id>=0&&a.id<nAll&&a.role==int(a.id>=n0)&&a.n==info[a.id].n);
    tree.reserve(n);compact(0,1.);
    cur.resize(total);reg.resize(total);avg.resize(total);match(0,nAll);
    std::cout<<"nodes "<<n<<" compact "<<tree.size()<<" states "<<nAll<<" entries "<<total<<std::endl;
    auto t0=std::chrono::steady_clock::now();
    int k=3;
    for(step=1;k<argc;++step){
        traverse<0>(0,1.,1.);match(0,n0);
        traverse<1>(0,1.,1.);match(n0,nAll);
        if(step==std::stoi(argv[k])){
            save(std::string(argv[2])+std::to_string(step)+".bin");
            std::cout<<"step "<<step<<" seconds "<<std::chrono::duration<double>(std::chrono::steady_clock::now()-t0).count()<<std::endl;
            ++k;
        }
    }
}
