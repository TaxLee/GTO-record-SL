"""Render the compact Chinese audit report from already computed diagnostic tables."""
from pathlib import Path
import argparse,json

def read(path):return json.loads(path.read_text())
def render(root,tx='dcfr_400',ref='os400'):
    table=[]
    for name in (tx,ref):
        fold=root/name
        s=read(fold/'summary.json')
        a=read(fold/'agreement.json')
        assert a['checked']==5330 and not a['undefined']
        h=s['base']['returns']
        gains=h['flopGains']
        table.append([name,s,a,h,gains])
    text=['# U40 翻牌价值复核结果','',
       '两种策略各自冻结后续行动。收益与误差使用筹码单位，根池为 90。下表按 IP 视角列出根收益。翻牌偏离收益指一方在翻牌采用最优应对、其余策略不变时的增益。','',
       '| 策略 | 原生 EFG 节点 | IP 根收益 | IP 翻牌偏离 | OOP 翻牌偏离 | 翻牌 NashConv | 三街 NashConv |',
       '|---|---:|---:|---:|---:|---:|---:|']
    for n,s,a,h,g in table:
        text.append(f"| {n} | {s['tree']['nodes']:,} | {a['IP']['pyspiel']:.10f} | {g[0]:.9f} | {g[1]:.9f} | {a['flopOnlyNashConv']:.9f} | {a['allStreetsNashConv']:.9f} |")
    text+=['','每份策略均核对 2,050 个原始信息集、5,330 项行动。下表列出最大绝对误差。根收益极差取原生 OpenSpiel、独立手牌矩阵、外部三街 CF 三者的极差。续局抽查逐对检查 1,980 种有序发牌。','',
        '| 策略 | 根收益极差 | Q 原生与矩阵 | Q 原生与 CF | Q 矩阵与 CF | 到达率原生与 CF | 续局抽查手牌对 | 续局抽查误差 |',
        '|---|---:|---:|---:|---:|---:|---:|---:|']
    for n,s,a,h,g in table:
        m=a['maxAbs']; c=s['crossCheck']
        text.append(f"| {n} | {a['IP']['range']:.3e} | {m['nativeToArrayQ']:.3e} | {m['nativeToCFQ']:.3e} | {m['arrayToCFQ']:.3e} | {m['nativeToCFReach']:.3e} | {c['checkedPairs']} | {max(c['maxDiff'].values()):.3e} |")
    stats=read(root/'substitution.json')
    w=stats['overall']['weighted']
    text+=['','## 替换翻牌与续局策略','',
        'T 是 TexasSolver，O 是对照策略。前一字母表示双方翻牌策略，后一字母表示双方转河牌策略。替换前后发牌权重不变。','',
        '| 策略 | IP 根收益 | 翻牌 NashConv |',
        '|---|---:|---:|']
    for k,h in stats['root'].items():
        text.append(f"| {k} | {h['ip']:.10f} | {h['flopNash']:.9f} |")
    text+=['',
        f"TT 和 OO 的共同到达权重下，行动 TV 均值为 {w['TV']:.3%}。逐手最大行动 Q 差的加权均值为当前池的 {w['maxAbsQ']:.3%}。按两条替换路径平均，翻牌分量与续局分量各自的最大绝对值均值分别为 {w['maxAbsQFlop']:.3%}、{w['maxAbsQLater']:.3%}。分量在单个动作上可以相互抵消，取绝对值和最大值后不直接相加。",'',
        '## 冻结重解','',
        '保留 O 的续局矩阵，原生 CFR+ 从均匀策略开始重新求解翻牌。表中 TV 与最大损失变化以原策略 O 为参照，按原策略与重解策略的较小到达率加权。','',
        '| 轮数 | IP 根收益 | 翻牌 NashConv | TV 均值 | 最大损失变化均值占当前池 |',
        '|---|---:|---:|---:|---:|']
    s=table[1][1]
    for it,tr in s['trial'].items():
        v=tr['vsBase']
        text.append(f"| {it} | {tr['pyspiel']['ip']:.10f} | {tr['pyspiel']['flopNash']:.9f} | {v['meanTV']:.3%} | {v['meanMaxLossChangeOverCurrentPot']:.3%} |")
    last=str(max(map(int,s['trial'])))
    tr=s['trial'][last]
    text+=['',
        f"第 {last} 轮相对 O 的 IP 根收益差为 {tr['pyspiel']['ip']-s['base']['pyspiel']['ip']:+.8f}。原策略的翻牌 NashConv 为 {s['base']['pyspiel']['flopNash']:.9f}。这轮重解仍有较大偏离收益，不用于判分。",'',
        '以下分组和加权改用原始 T 与 O 的较小到达率。低到达组低于 10⁻⁵，分歧组和其余组只含达到该值的信息集。分歧判据和具体样例见 README.md 与 stability.json。','',
        f'| 分组 | 信息集 | 第 {last} 轮对 O 的 TV 中位数 | 最大损失变化占当前池的中位数 |',
        '|---|---:|---:|---:|']
    for key,v in read(root/'stability.json')['groups'][last].items():
        title={'low':'低到达','disagree':'分歧','other':'其余'}[key]
        text.append(f"| {title} | {v['count']} | {v['medianTV']:.3%} | {v['medianMaxLossChange']:.3%} |")
    text+=['','逐手有符号误差存于各策略目录的 errors.csv.gz，按动作的替换分解存于 substitution.csv.gz。数值一致性检验针对同一给定策略。两份策略彼此是否一致以及是否满足题库准入条件，需要另行检验。','']
    (root/'REPORT.md').write_text('\n'.join(text))
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--root',type=Path,default=Path('.'))
    p.add_argument('--tx',default='dcfr_400')
    p.add_argument('--ref',default='os400')
    render(**vars(p.parse_args()))
