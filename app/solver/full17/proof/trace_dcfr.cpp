// Tiny-tree diagnostic only. State and traversal use the unmodified production source.
#define main dcfr_main
#include "../dcfr.cpp"
#undef main
int main(int argc,char**argv){
    if(argc!=2)return 1;
    string d=argv[1];ifstream f(d+"/public.bin",ios::binary);init(f);
    if(H[0]!=3||H[1]!=4)throw runtime_error("3x4 regression only");
    V v;
    for(int t=1;t<=4;t++){
        auto power=pow(double(t),1.5);mult=double(t)*t;disc=power/(power+1.);
        rec<0>(0,0,prior[1].a,root[0].a,v.a);
        rec<1>(0,0,prior[0].a,root[1].a,v.a);
        save(d+"/ts"+to_string(t)+".bin");
        if(t==3){
            ofstream g(d+"/reg3.bin",ios::binary);
            for(size_t k=0;k<A.size();k++){
                auto a=A[k];auto &z=st[k];
                for(int i=0;i<B[a.d];i++){
                    auto reg=z.data.data()+(3*i+1)*z.stride;
                    g.write((char*)reg,8*z.stride);
                }
            }
            if(!g.good())throw runtime_error("write failed");
        }
    }
}
