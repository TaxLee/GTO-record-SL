"""Compare equal-iteration terminal outputs across the fixed five cases."""
from pathlib import Path
import hashlib,json,argparse

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--baseline',type=Path,required=True,help='baseline.json in the wide study')
    p.add_argument('--original',type=Path,required=True,help='flop-regression-14.json for the 2x2 study')
    p.add_argument('--available',action='store_true',help='skip unfinished controls')
    args=p.parse_args()
    common=json.loads(args.baseline.read_bytes())
    original=json.loads(args.original.read_bytes())
    assert original['iterations']==401
    def record(name, steps, before, active, quad, dump):
        return dict(id=name,step=steps,dcfr_13_pct=before['pct'],linear_14_pct=active['pct'],
                    quadratic_pct=quad['pct'],quadratic_ip=quad['ip'],
                    reduction_vs_linear=1-quad['pct']/active['pct'],
                    raw_sha256=hashlib.sha256(dump.read_bytes()).hexdigest())
    result=[]
    for item in common:
        key=item['id']
        dest=Path('out')/key
        file=dest/'metrics.json'
        if not file.exists() and args.available:
            continue
        row=json.loads(file.read_bytes())
        assert row['step']==item['step']
        assert json.loads((dest/'tmp_log.txt').read_text().splitlines()[-1])['iteration']==row['step']-1
        result.append(record(key,item['step'],item['old'],item['new'],row['quadratic'],dest/'result.json'))
    dest=Path('full')
    if (dest/'metrics.json').exists() or not args.available:
        quad=json.loads((dest/'metrics.json').read_bytes())
        assert json.loads((dest/'tmp_log.txt').read_text().splitlines()[-1])['iteration']==400
        result.append(record('original2x2',401,original['ts13']['arrayAudit'],original['ts14']['arrayAudit'],quad,dest/'result.json'))
        result[-1]['aqCall']=quad['aqCall']
    Path('quadratic-control.json').write_text(json.dumps(result,indent=2)+'\n')
    for r in result:print(r['id'],r['step'],r['dcfr_13_pct'],r['linear_14_pct'],r['quadratic_pct'],r['reduction_vs_linear'])
if __name__=='__main__':main()
