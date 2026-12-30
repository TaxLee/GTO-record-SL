// M40 fixed-size replay of the Pocket DCFR update. No sampling or suit reduction.
// Read compact rank and menu data prepared by prep_M40.py. CPU x86_64, round to nearest.
// Compile with -ffp-contract=off -O3, without -ffast-math.
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <vector>
#include <string>
#include <chrono>
using std::vector;
using V=std::array<float,8>;
using D=std::array<double,8>;
struct Action {int actor,d,n,prize,cost,next[3];};
struct Hist {V reg[3],p[3];D acc[3];};
struct Row {uint8_t order[5],len[5],block[2][5];};
struct Board {int rank[2][5];Row win[2],lose[2],all[2];vector<int> next;};
constexpr int N=2757;
Board boards[N];
int card[2][5][2],order[52];
V prior[2]{};
vector<Action> actions;
vector<vector<Hist>> state;
constexpr int offset[3]={0,1,53},count[3]={1,52,2704};
int t;double mult,disc;
void init(std::ifstream& f){
    auto read=[&](void *a,int n){f.read((char*)a,n);assert(f.good());};
    int nk;read(&nk,4);
    actions.resize(nk);read(actions.data(),nk*sizeof(Action));
    read(card,sizeof card);read(order,sizeof order);
    for(auto& r:prior)read(r.data(),sizeof(float)*5);
    for(auto& b:boards)read(b.rank,sizeof b.rank);
    auto present=[](Board& b) {
        for(auto& u:b.rank)for(int h:u)if(h>0)return true;
        return false;
    };
    for(int i=0;i<N;i++){
        auto& b=boards[i];
        if(!present(b))continue;
        if(i<53){
            for(int c:order){
                int id=i==0?1+c:53+(i-1)*52+c;
                if(present(boards[id]))b.next.push_back(id);
            }
            assert(b.next.size()==(i?48:49));
        }
        for(int s=0;s<2;++s){
            int o=1-s;
            auto plan=[&](Row& row,int wins){
                vector<int> idx;
                for(int h=0;h<5;h++)if(!wins||b.rank[o][h]>0)idx.push_back(h);
                if(wins)std::stable_sort(idx.begin(),idx.end(),[&](int a,int d){return b.rank[o][a]>b.rank[o][d];});
                if(wins<0)std::reverse(idx.begin(),idx.end());
                for(int j=0;j<5;++j)row.order[j]=j<int(idx.size())?idx[j]:5;
                for(int h=0;h<5;h++){
                    auto r=b.rank[s][h];int len=0;
                    row.block[0][h]=row.block[1][h]=5;
                    if(r>0)for(int j:idx){
                        if(wins>0&&b.rank[o][j]<=r)break;
                        if(wins<0&&b.rank[o][j]>=r)break;
                        ++len;
                        for(int c=0;c<2;c++)for(int k=0;k<2;k++)
                            if(card[s][h][c]==card[o][j][k]){
                                // Only two blockers can coexist for one card in this fixed game.
                                if(row.block[c][h]!=5)row.block[c][h]=7;
                                else row.block[c][h]=j;
                            }
                    }
                    row.len[h]=len;
                }
            };
            plan(b.win[s],1);plan(b.lose[s],-1);plan(b.all[s],0);
        }
    }
    for(auto a:actions){
        state.emplace_back(count[a.d]);
        for(auto& st:state.back())for(int j=0;j<a.n;j++)st.p[j].fill(1.f/a.n);
    }
}
template<int s>
inline V sum(const Row& row,const V& reach){
    float pref[6];pref[0]=0;
    for(int j=0;j<5;j++)pref[j+1]=pref[j]+reach[row.order[j]];
    V x{};
    for(int h=0;h<5;h++){
        float v=pref[row.len[h]];
        for(int c=0;c<2;c++){
            int b=row.block[c][h];
            if(b==7){
                float blocked=0;
                for(int j=0;j<row.len[h];j++){
                    int i=row.order[j];
                    if(card[1-s][i][0]==card[s][h][c]||card[1-s][i][1]==card[s][h][c])blocked+=reach[i];
                }
                v-=blocked;
            }else v-=reach[b];
        }
        x[h]=v;
    }
    return x;
}
template<int s>
V rec(int path,int bi,const V& opp,const V& own,float prize=0){
    int depth=(bi>0)+(bi>52);
    auto& b=boards[bi];
    V value{};
    if((path==-2?2:actions[path].d)>depth){
        for(int child:b.next){
            V o{},u{};
            const auto& rank=boards[child].rank;
            for(int h=0;h<5;h++){
                o[h]=rank[1-s][h]>0?opp[h]/(45-depth):0.f;
                u[h]=rank[s][h]>0?own[h]:0.f;
            }
            const V v=rec<s>(path,child,o,u,prize);
            for(int h=0;h<5;h++)value[h]+=v[h];
        }
        return value;
    }
    if(path==-2){
        V w=sum<s>(b.win[s],opp),l=sum<s>(b.lose[s],opp);
        for(int h=0;h<5;h++)value[h]=w[h]*prize+l[h]*(-prize);
        return value;
    }
    const auto& a=actions[path];
    auto& st=state[path][bi-offset[depth]];
    V q[3];
    const bool mine=a.actor==s;
    for(int j=0;j<a.n;j++){
        V r{};
        for(int h=0;h<5;h++)r[h]=(mine?own[h]:opp[h])*st.p[j][h];
        if(a.next[j]==-1){
            q[j]=sum<s>(b.all[s],mine?opp:r);
            float cost=mine?-a.cost:a.cost;
            for(int h=0;h<5;h++)q[j][h]*=cost;
        }else q[j]=rec<s>(a.next[j],bi,mine?opp:r,mine?r:own,a.prize);
        for(int h=0;h<5;h++)value[h]+=mine?q[j][h]*st.p[j][h]:q[j][h];
    }
    if(mine){
        V total{};
        for(int j=0;j<a.n;j++){
            for(int h=0;h<5;h++){
                st.acc[j][h]+=mult*own[h]*st.p[j][h];
                float v=st.reg[j][h]+(q[j][h]-value[h]);
                v=v>0.f?float(v*disc):.5f*v;
                st.reg[j][h]=v;
                total[h]+=std::max(0.f,v);
            }
        }
        for(int j=0;j<a.n;j++)for(int h=0;h<5;h++)
            st.p[j][h]=total[h]>0.f?std::max(0.f,st.reg[j][h])/total[h]:1.f/a.n;
    }
    return value;
}
void save(const std::string &path){
    std::ofstream out(path,std::ios::binary);
    for(int k=0;k<int(actions.size());k++){
        int n=actions[k].n;
        for(auto& r:state[k])for(int h=0;h<5;h++){
            double su=0;for(int j=0;j<n;j++)su+=r.acc[j][h];
            for(int j=0;j<n;j++){
                float v=su==0.?1.f/n:float(r.acc[j][h]/su);
                out.write((char*)&v,sizeof(v));
            }
        }
    }
    assert(out.good());
}
int main(int argc,char** argv){
    assert(argc>=4);
    std::ifstream in(argv[1],std::ios::binary);init(in);
    auto start=std::chrono::steady_clock::now();
    V root={1,1,1,1,1,0,0,0};
    int k=3;
    for(t=1;k<argc;t++){
        const double p=std::pow(double(t),1.5);
        mult=double(t)*t;disc=p/(p+1.);
        rec<0>(0,0,prior[1],root);rec<1>(0,0,prior[0],root);
        if(t==std::stoi(argv[k])){
            save(std::string(argv[2])+std::to_string(t)+".bin");k++;
            std::cout<<t<<" "<<std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count()<<std::endl;
        }
    }
}
