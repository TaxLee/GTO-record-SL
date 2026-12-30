// Exact showdown contributions for both seats in a single sweep, double precision.
// Ties contribute zero. At equal rank all queries precede every insertion.
#include <algorithm>
extern "C" void settle(int n0,int n1,const int* rank,const int* order,
    const int* cards,const double* rw0,const double* rw1,double* out0,double* out1){
  int n=n0+n1;
  for(int board=0;board<2704;++board,rank+=n,order+=n,rw0+=n0,rw1+=n1,out0+=n0,out1+=n1){
    int l=0;
    while(l<n && rank[order[l]]==0)++l;
    if(l==n)continue;
    double w[2][53]={},total[2][53]={};
    for(int i=l;i<n;i++){
      int h=order[i],s=h>=n0;double r=s?rw1[h-n0]:rw0[h];
      auto a=total[s];a[52]+=r;a[cards[2*h]]+=r;a[cards[2*h+1]]+=r;
    }
    while(l<n){
      int j=l+1;
      while(j<n&&rank[order[j]]==rank[order[l]])++j;
      for(int i=l;i<j;i++){
        int h=order[i],s=h>=n0,a=cards[2*h],b=cards[2*h+1];
        auto u=w[1-s];
        (s?out1[h-n0]:out0[h])=u[52]-u[a]-u[b];
      }
      for(int i=l;i<j;i++){
        int h=order[i],s=h>=n0;double r=s?rw1[h-n0]:rw0[h];
        auto u=w[s];u[52]+=r;u[cards[2*h]]+=r;u[cards[2*h+1]]+=r;
      }
      for(int i=l;i<j;i++){
        int h=order[i],s=h>=n0,a=cards[2*h],b=cards[2*h+1];
        auto u=w[1-s],v=total[1-s];
        (s?out1[h-n0]:out0[h])-= (v[52]-u[52])-(v[a]-u[a])-(v[b]-u[b]);
      }
      l=j;
    }
  }
}
