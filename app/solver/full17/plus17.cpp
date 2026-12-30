// Public-tree implementation of alternating, linearly averaged OpenSpiel CFR+.
// Each pass integrates the full range of opposing hands at an information set.
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <chrono>
#include <fstream>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>
using namespace std;
constexpr int M=320;
struct alignas(64) V { double x[M]; };
struct Node {int s,d,n,prize,cost,c[3];};
struct Group {int id;vector<int> perms;};
struct Board {
  vector<Group> child;
  vector<int> rank[2],order[2],orbit[2];
  vector<double> mat[2];
};
struct Hand {int a,b;};
int n[2],nb,nt,nk,start[3],width[3],step;
Hand h[2][M];
int hp[2][6][M],same[2][M];
V prior[2];
vector<Node> nodes;
vector<Board> boards;
struct Data {
  vector<double> r,p,sum;
  void init(int l,int z){ r.resize(l*z);sum.resize(l*z);p.assign(l*z,1./z); }
};
vector<vector<Data>> info;
ifstream in;
int get(){int i;in.read((char*)&i,4);return i;}
vector<int> readints(int n){vector<int>a(n);in.read((char*)a.data(),4*n);return a;}
void init(string folder){
 in.open(folder+"/public.bin",ios::binary);in.exceptions(ios::badbit|ios::failbit);
 n[0]=get();n[1]=get();nb=get();nt=get();nk=get();assert(n[0]<=M&&n[1]<=M);
 start[0]=0;start[1]=1;start[2]=nb;width[0]=1;width[1]=nb-1;width[2]=nt-nb;
 for(int s:{0,1}){
  in.read((char*)h[s],8*n[s]);in.read((char*)prior[s].x,8*n[s]);
  for(int i=0;i<6;i++)in.read((char*)hp[s][i],4*n[s]);
 }
 for(int s:{0,1})for(int i=0;i<n[s];i++){
  auto [a,b]=h[s][i]; same[s][i]=M;
  for(int j=0;j<n[1-s];j++){auto [c,d]=h[1-s][j];if((a==c&&b==d)||(a==d&&b==c))same[s][i]=j;}
 }
 static_assert(sizeof(Node)==32);
 nodes.resize(nk);boards.resize(nt);info.resize(nk);in.read((char*)nodes.data(),nk*32);
 for(int k=0;k<nk;k++){
  Node a=nodes[k];info[k].resize(width[a.d]);for(auto &v:info[k])v.init(n[a.s],a.n);
 }
 for(int j=0;j<nt;j++){
  auto &b=boards[j];
  for(int s:{0,1})b.rank[s]=readints(n[s]);
  auto stab=readints(get());
  for(int s:{0,1}){
   for(int i=0;i<n[s];i++){
    int p=i;for(int x:stab)p=min(p,hp[s][x][i]);b.orbit[s].push_back(p);
    if(b.rank[s][i])b.order[s].push_back(i);
   }
   sort(b.order[s].begin(),b.order[s].end(),[&](int i,int j){return b.rank[s][i]<b.rank[s][j];});
  }
  if(j<nb){
   b.child.resize(get());for(auto& c:b.child){c.id=get();c.perms=readints(get());}
   for(auto&m:b.mat)m.resize(n[0]*n[1]);
   in.read((char*)b.mat[0].data(),8*n[0]*n[1]);
   for(int i=0;i<n[0];i++)for(int y=0;y<n[1];y++)b.mat[1][y*n[0]+i]=-b.mat[0][i*n[1]+y];
  }
 }
 in.close();
}
template<int s> void fold(const Board& b,const V& opp,V& pay,int cost){
 constexpr int t=1-s;
 double total=0,w[52]={},overlap[M+1];overlap[M]=0;
 for(int i=0;i<n[t];i++){
  auto [a,c]=h[t][i];double x=opp.x[i];total+=x;w[a]+=x;w[c]+=x;overlap[i]=x;
 }
 for(int i=0;i<n[s];i++){
  auto [a,c]=h[s][i];double u=total-w[a]-w[c]+overlap[same[s][i]];
#ifndef LEGACY_BLOCKERS
  if(total>0. && u<1.e-12*total){
   u=0.;
   for(int j=0;j<n[t];j++){auto [x,y]=h[t][j];if(a!=x&&a!=y&&c!=x&&c!=y)u+=opp.x[j];}
  }
#endif
  pay.x[i]=b.rank[s][i]?cost*u:0.;
 }
}
template<int s> void show(const Board& b,const V& opp,V& pay,int prize,int bi){
 constexpr int t=1-s;
 if(bi<nb){
  for(int i=0;i<n[s];i++){
   double x=0;const double* row=b.mat[s].data()+i*n[t];
   #pragma omp simd reduction(+:x)
   for(int j=0;j<n[t];j++)x+=row[j]*opp.x[j];
   pay.x[i]=x*prize;
  }
  return;
 }
 fill_n(pay.x,n[s],0.);
 for(int d:{1,-1}){
  double total=0,w[52]={};
  const auto& mine=b.order[s];const auto& other=b.order[t];
  int j=d==1?0:int(other.size())-1;
  for(int x=d==1?0:int(mine.size())-1;unsigned(x)<mine.size();x+=d){
   int i=mine[x];
   while(unsigned(j)<other.size() && d*b.rank[t][other[j]] < d*b.rank[s][i]){
    int o=other[j];auto [a,c]=h[t][o];double z=opp.x[o];total+=z;w[a]+=z;w[c]+=z;j+=d;
   }
   auto [a,c]=h[s][i];double u=total-w[a]-w[c];
#ifndef LEGACY_BLOCKERS
   if(total>0. && u<1.e-12*total){
    u=0.;
    for(int l=0;l<n[t];l++){auto [x,y]=h[t][l];if(a!=x&&a!=y&&c!=x&&c!=y&&d*b.rank[t][l]<d*b.rank[s][i])u+=opp.x[l];}
   }
#endif
   pay.x[i]+=d*prize*u;
  }
 }
}
template<int s> void rec(int k,int bi,const V& own,const V& opp,V& val);
template<int s> void chance(int k,int bi,const V& own,const V& opp,V& val){
 auto &groups=boards[bi].child;
 V child[52];
 const int m=groups.size();
 auto visit=[&](int j){
  int u=groups[j].id;
  const auto& b=boards[u];V alpha,beta;
  for(int i=0;i<n[s];i++)alpha.x[i]=b.rank[s][i]?own.x[i]:0.;
  for(int i=0;i<n[1-s];i++)beta.x[i]=b.rank[1-s][i]?opp.x[i]:0.;
  rec<s>(k,u,alpha,beta,child[j]);
 };
 if(bi==0){
  #pragma omp parallel for schedule(dynamic,1)
  for(int j=0;j<m;j++)visit(j);
 }else for(int j=0;j<m;j++)visit(j);
 fill_n(val.x,n[s],0.);
 for(int j=0;j<m;j++)for(int p:groups[j].perms)
  for(int i=0;i<n[s];i++)val.x[i]+=child[j].x[hp[s][p][i]];
 for(int i=0;i<n[s];i++)val.x[i]/=(bi?44.:45.);
}
template<int s> void rec(int k,int bi,const V& own,const V& opp,V& val){
 const Node& a=nodes[k];const Board &b=boards[bi];
 Data& z=info[k][bi-start[a.d]];
 const bool mine=a.s==s;
 V q[3],aux;int l=n[a.s];
 for(int j=0;j<a.n;j++){
  const auto *p=z.p.data()+j*l;
  const V& now=mine?own:opp;
  for(int i=0;i<l;i++)aux.x[i]=p[i]*now.x[i];
  const V &alpha=mine?aux:own,&beta=mine?opp:aux;
  int c=a.c[j];
  if(c==-1)fold<s>(b,beta,q[j],mine?-a.cost:a.cost);
  else if(c==-2)show<s>(b,beta,q[j],a.prize,bi);
  else if(nodes[c].d==a.d)rec<s>(c,bi,alpha,beta,q[j]);
  else chance<s>(c,bi,alpha,beta,q[j]);
 }
 if(!mine){
  for(int i=0;i<n[s];i++)val.x[i]=q[0].x[i]+q[1].x[i]+(a.n==3?q[2].x[i]:0.);
  return;
 }
 V norm;
 for(int i=0;i<l;i++){
  val.x[i]=q[0].x[i]*z.p[i]+q[1].x[i]*z.p[l+i]+(a.n==3?q[2].x[i]*z.p[2*l+i]:0.);
  norm.x[i]=0;
 }
 for(int j=0;j<a.n;j++){
  double *r=z.r.data()+j*l,*p=z.p.data()+j*l,*sum=z.sum.data()+j*l;
  for(int i=0;i<l;i++){
   sum[i]+=step*own.x[i]*p[i];
   r[i]=max(0.,r[i]+(q[j].x[i]-val.x[i]));
   norm.x[i]+=r[i];
  }
 }
 for(int j=0;j<a.n;j++){
  double *r=z.r.data()+j*l,*p=z.p.data()+j*l;
  // Representatives of the stabilizer prevent floating-point symmetry drift.
  for(int i=0;i<l;i++){
   int x=b.orbit[s][i];
   p[i]=norm.x[x]>0?r[x]/norm.x[x]:1./a.n;
  }
 }
}
void dump(string folder){
 auto file=folder+"/os"+to_string(step)+".bin";ofstream f(file+".tmp",ios::binary);
 f.exceptions(ios::failbit|ios::badbit);
 for(int k=0;k<nk;k++){
  auto a=nodes[k];int l=n[a.s];
  for(auto &v:info[k]){
   double u[3*M];for(int i=0;i<l;i++){
    double norm=0;for(int j=0;j<a.n;j++)norm+=v.sum[j*l+i];
    for(int j=0;j<a.n;j++)u[j*l+i]=norm>0?v.sum[j*l+i]/norm:1./a.n;
   }
   f.write((char*)u,8*a.n*l);
  }
 }
 f.close();if(rename((file+".tmp").c_str(),file.c_str()))abort();
}
int main(int argc,char**argv){
 assert(argc>2);init(argv[1]);
 V ones,val;fill_n(ones.x,M,1.);
 auto start=chrono::steady_clock::now();
 int at=2;
 for(step=1;step<=stoi(argv[argc-1]);step++){
  rec<0>(0,0,ones,prior[1],val);
  rec<1>(0,0,ones,prior[0],val);
  if(stoi(argv[at])==step){ dump(argv[1]);at++; }
  if(step%10==0&&ifstream(string(argv[1])+"/stopOS").good())break;
  if(step<=5||step%10==0){
   double t=chrono::duration<double>(chrono::steady_clock::now()-start).count();
   cerr<<step<<" iterations, "<<t<<" seconds, "<<t/step<<" s/it\n";
  }
 }
}
