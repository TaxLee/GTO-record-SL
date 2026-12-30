"""Measure local disagreements at all legal canonical states with exact multiplicities."""
from inspect17 import *
import tempfile,subprocess
def compile_pair(dest):
    code=(ROOT/'evaluate17.cpp').read_text()
    def replace(old,new):
        nonlocal code
        assert code.count(old)==1;code=code.replace(old,new)
    replace('int main(int argc,char**argv){','int main(int argc,char**argv){')
    replace('void visit(int k,int bi,const Pair& r,EV& out);', '''
FILE *tmp;
bool reading;
double total[3][4]{};
void visit(int k,int bi,const Pair& r,EV& out);
''')
    replace('    for(int i=0;i<n;i++){\n        double sum=0', '''
    double buf[MAX*7];
    if(reading)assert(fread(buf,sizeof(double),n*(2*a.n+1),tmp)==size_t(n*(2*a.n+1)));
    for(int i=0;i<n;i++){
        double sum=0''')
    replace('        m.mass+=per;', '''        double* row=buf+i*(1+2*a.n);
        double w0=reading?min(row[0],prob)*b.mult:0, mix=0;
        if(!reading)row[0]=prob;
        total[a.d][0]+=w0;
        m.mass+=per;''')
    replace('            m.act[j]+=per*px;', '''            double q=w.v[s][i]>0?val/w.v[s][i]+a.cost:0.;
            if(!reading){row[j+1]=px;row[j+1+a.n]=q;}
            else if(w0>0){
                double py=row[1+j],q0=row[1+j+a.n];
                total[a.d][1]+=w0*0.5*abs(py-px);
                total[a.d][2]+=w0*0.5*(px+py)*abs(q-q0);
                mix+=py*q0-px*q;
            }
            m.act[j]+=per*px;''')
    replace('        assert(abs(sum-1.)','        total[a.d][3]+=w0*abs(mix);assert(abs(sum-1.)')
    replace('    for(int i=0;i<H[o];i++){\n        double v=0,z=0;', '''    if(!reading)assert(fwrite(buf,sizeof(double),n*(2*a.n+1),tmp)==size_t(n*(2*a.n+1)));
    for(int i=0;i<H[o];i++){
        double v=0,z=0;''')
    code=code[:code.index('    EV out{};visit(0,0,init,out)')]+'''
    tmp=tmpfile();assert(tmp);
    auto p=profile[1];profile[1]=profile[0];EV out{};
    visit(0,0,init,out);
    rewind(tmp);reading=true;
    profile[0]=profile[1]=p;visit(0,0,init,out);
    assert(fgetc(tmp)==EOF);fclose(tmp);
    ofstream g(argv[4]);g<<setprecision(17);
    for(int i=0;i<3;i++){for(double x:total[i])g<<x<<" ";g<<"\\n";}
}
'''
    dest=Path(dest).resolve()
    t=dest.with_suffix('.cpp'); t.write_text(code)
    subprocess.run(['g++','-O3','-march=native','-ffp-contract=off','-std=c++17',str(t),'-o',str(dest)],check=True)
def cross(folder,a,b,exe,ev):
    folder=Path(folder)
    dest=folder/(a+'_'+b+'.json')
    if dest.exists():return read(dest)
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        out=Path(tmp)/'value'
        cmd=[str(folder),str(folder/(a+'.bin')),str(folder/(b+'.bin')),str(out)]
        subprocess.run([str(exe),*cmd],check=True)
        x=np.loadtxt(out);assert min(x[:,0])>0
        metrics=dict(zip(('tv','absQ','absV'),(x[:,1:]/x[:,:1]).T.tolist()))
        for j,key in enumerate(('tsIP_osOOP','osIP_tsOOP')):
            subprocess.run([str(ev),*cmd],check=True)
            metrics[key]=float(out.with_suffix('.txt').read_text().split()[0])
            cmd[1],cmd[2]=cmd[2],cmd[1]
        save(dest,metrics)
        return metrics
if __name__=='__main__':
    if len(sys.argv)==2:compile_pair(sys.argv[1])
    else:print(cross(*sys.argv[1:]))
