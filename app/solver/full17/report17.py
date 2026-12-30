"""Build a private, mobile-friendly analysis from the exact release tables."""
from pathlib import Path
from html import escape
import sys,json
R=Path(__file__).resolve().parent
def read(f):return json.loads(f.read_text())
def pc(x,n=2):return f'{x:.{n}%}'
def pp(x):return f'{x*100:+.2f}'
def header(x):return '<h2>'+x+'</h2>'
def para(x):return '<p>'+x+'</p>'
def table(columns,rows):
    label,*other=columns.split('|')
    return '<div class="scroll"><table><thead><tr>'+''.join('<th>'+x+'</th>' for x in [label,*other])+'</tr></thead><tbody>'+''.join('<tr><th>'+str(key)+'</th>'+''.join('<td>'+str(val)+'</td>' for val in data)+'</tr>' for key,*data in rows)+'</tbody></table></div>'
def build(web,data,target):
    g=read(web/'evData17.json')
    src=read(web/'analysis17.json')
    p=src['panels']
    profiles=[z[e][-1] for z in p for e in ['ts','os']]
    a,u,c,w=profiles
    b,d=src['control'],src['reverse']
    def cb(q):return 1-q['lead'][0]
    def net(q):return q['barrels'][1]['net']
    def e(q):return q['root']['ip']/4
    def pole(q):return q['triple'][1]['extreme']
    def metrics(q):
        return [cb(q),*[line['rate'] for line in q['barrels']],net(q),*[v['rate'] for v in q['xr']],q['river'][1]['extreme'],pole(q)]
    keys=['翻牌持续下注','转牌第二枪','河牌第三枪','从翻牌起连打三街','翻牌过牌加注','转牌过牌加注','河牌过牌加注','全部首动下注两端','第三枪两端']
    A,B,C,D=map(metrics,[a,b,c,d])
    labels=['100 · TS','100 · OS','200 · TS','200 · OS']
    scores=sum(spot['status']=='pass' for x in g for spot in x['spots'])
    held=sum(len(x['spots']) for x in g)-scores
    body=['<div class="badge">POCKET　/　1.7　　策略研究</div><h1>筹码加深，第三枪怎么打？</h1><div class="board"><b>Q♠</b><b>8♠</b><b>6♠</b><span>UTG 对 BB<br>翻牌底池 22.5 BB</span></div>']
    def add(f,*args):body.append(f(*args))
    add(para,'六人桌只剩两人。UTG 开至 2.5 BB，BB 再加到 11 BB，UTG 跟注。翻后先行动的是 BB，也是翻前最后加注者。所有频率均按实际到达权重统计，主表中 TS 表示 TexasSolver DCFR 的双精度移植，OS 表示 OpenSpiel CFR+ 的公共树实现。')
    body.append('<div class="finding">')
    add(para,f'<strong>第三枪更少，下注范围更集中于两端。</strong>主解中，前两枪被跟注后，BB 继续下注从 {pc(A[2])} 变为 {pc(C[2])}。在这些下注里，权益落在两端的比例从 {pc(A[-1])} 变为 {pc(C[-1])}。两种频率的分母不同。')
    if max(c['root']['nash'],w['root']['nash'])>.09:
        add(para,f'<strong>计分边界</strong>　200 BB 的 OS 主树全局误差为 {pc(w["root"]["nash"]/90,4)}，高于 0.1%。200 BB 主树的策略比较用于观察。该深度只对独立复核的条件题计分。')
    body.append('</div>')
    add(header,'01　同一牌面，两种深度')
    add(table,'指标|100 · TS|100 · OS|200 · TS|200 · OS',[[label,*[pc(metrics(x)[i]) for x in profiles]] for i,label in enumerate(keys)])
    add(table,'翻牌首动拆分|过牌|⅓ 池|⅔ 池|有机会打第三枪',[[lb,*[pc(y) for y in x['lead']],pc(x['barrels'][1]['mass'])] for lb,x in zip(labels,profiles)])
    add(para,f'BB 首注 ⅓ 池的频率改变 {pp(c["lead"][1]-a["lead"][1])} 个百分点，⅔ 池改变 {pp(c["lead"][2]-a["lead"][2])} 个百分点。按各自路径，能走到第三枪决策的开局占比从 {pc(a["barrels"][1]["mass"])} 变为 {pc(c["barrels"][1]["mass"])}。')
    add(para,'第二枪以翻牌下注被跟注为条件。第三枪要求前两次下注都被跟注。对手弃牌或加注就离开此路径。“从翻牌起连打三街”还包括走到这个节点的概率，分母为全部合法起始配对。')
    add(para,'过牌加注率仅统计 BB 过牌后面对 UTG 下注且仍可加注的机会。河牌权益按行动前的对手范围和手牌阻断计算，平分计半。≤25% 与 ≥75% 两档合计为“两端”。低权益档还包含有一定摊牌价值的手牌，不能视为精确的诈唬比例。')
    add(header,'02　范围与后手各改变了多少')
    add(para,'100 与 200 BB 的翻前路径权重不同。另做两棵对照树，交换先验后重新求解。四棵树的起始底池和百分比菜单相同，下注上限由剩余筹码决定。')
    add(table,'深度 / 先验|UTG EV（BB）|全局误差|持续下注|第三枪|第三枪两端',[[name,f'{e(x):.4f}',pc(x['root']['nash']/90,4),pc(cb(x)),pc(metrics(x)[2]),pc(pole(x))] for name,x in zip(['A　100 / 100','B　100 / 200','D　200 / 100','C　200 / 200'],[a,b,d,c])])
    def decomp(i,values):
        x,y,z,t=values
        one=(y-x+z-t)/2
        two=z-x-one
        interaction=(z-y)-(t-x)
        return [i,*([f'{v:+.4f}' for v in (one,two,z-x,interaction)] if 'EV' in i else [pp(v) for v in (one,two,z-x,interaction)])]
    add(table,'主解变化|换范围|加深后手|总变化|交互差',[decomp(k,(A[j],B[j],C[j],D[j])) for j,k in enumerate(keys)]+[decomp('UTG EV · BB',list(map(e,(a,b,c,d))))])
    add(para,f'在 100 BB 后手不变时，单独换到 200 BB 的翻前范围使翻牌持续下注改变 {pp(B[0]-A[0])} 个百分点，第三枪改变 {pp(B[2]-A[2])} 个百分点。再加深后手，第三枪改变 {pp(C[2]-B[2])} 个百分点。')
    add(para,'频率以百分点计。“换范围”取 B−A 与 C−D 的均值，“加深后手”取 D−A 与 C−B 的均值。两列相加为总变化。交互差为 (C−B)−(D−A)，用于衡量两种次序的差异，不再加到总和中。')
    def interval(q,r):
        return (r['root']['lower']-q['root']['upper'])/4,(r['root']['upper']-q['root']['lower'])/4
    add(table,'UTG 博弈值变化 · BB|点估计|下界|上界',[[lb,f'{e(y)-e(x):+.4f}',*[f'{u:+.4f}' for u in interval(x,y)]] for lb,x,y in [('原始比较',a,c),('固定 100 BB 范围',a,d),('固定 200 BB 范围',b,c),('只换范围，100 BB',a,b),('只换范围，200 BB',d,c)]])
    add(para,'EV 是从翻牌起算、扣除未来投入后分得的价值。两人之和为 22.5 BB。上下界来自双方精确最佳回应，限于给定的离散行动树。这些界约束博弈值，无法直接约束某个混合频率。两组对照只供分析。')
    add(header,'03　为什么深度会改变第三枪')
    add(para,'翻牌下 ⅓ 池（7.5 BB），转牌下 ⅔ 池（25 BB），均被跟注后，河牌底池为 87.5 BB。100 BB 时只剩 56.5 BB，下注即全下。200 BB 时还剩 156.5 BB，可下注满池，对手仍可加注。')
    add(table,'小注起手|河牌下注 / 池|第三枪|低权益|中间档|高权益',[[lb,pc(q['riverSizing'][0]['amount']/350),pc(q['separate']['t1010']['rate']),*[pc(v) for v in q['riverSizing'][0]['mix'][1]['bins']]] for lb,q in zip(labels,profiles)])
    add(para,'若下注后只可能被跟或被弃，纯诈唬的保本弃牌率为 B/(P+B)，此处分别为 39.24% 与 50.00%。在 200 BB 树中，对方还可能加注。这一计算只说明风险与回报的变化，不能据此直接给出均衡诈唬频率。')
    add(table,'翻牌过牌后|有机会加注¹|面对小注加注|面对大注加注|实际过牌加注¹',[[lb,pc(q['xr'][0]['mass']),*[pc(v['rate']) for v in q['xrSize']],pc(q['xr'][0]['net'])] for lb,q in zip(labels,profiles)])
    add(para,f'¹ 相对开局。主解中，BB 过牌后 UTG 下 ⅔ 池的路径只占开局的 {pc(a["xrSize"][1]["mass"],3)} 和 {pc(c["xrSize"][1]["mass"],3)}。低到达分支的变化可能大于整体变化。')
    add(header,'04　同树交叉校验')
    for i,f in enumerate(p):
        game=g[i*3];m=game['metrics'][0]
        body.append('<h3>'+str(f['depth'])+' BB</h3>')
        add(para,f'保留 {f["combos"][0]} × {f["combos"][1]} 个正权组合，排除冲突后有 {f["pairs"]:,} 对。共 {f["paths"]} 个公开行动节点，按具体手牌和发牌展开为 {f["total"]:,} 个信息集。每对私牌有 45 × 44 种合法转河发牌。')
        add(table,'实现|轮次|UTG EV · BB|全局误差|翻牌贡献|转牌贡献|河牌贡献',[[name,x['n'],f'{e(x):.5f}',pc(x['root']['nash']/90,4),*[pc(sum(col)/90,4) for col in zip(*x['root']['gains'])]] for name in ['ts','os'] for x in f[name]])
        add(table,'街次|频率 TV|平均行动 EV 差 · BB|平均节点 EV 差 · BB',[[k,pc(m['tv'][j],3),f"{m['absQ'][j]/4:.5f}",f"{m['absV'][j]/4:.5f}"] for j,k in enumerate(['翻牌','转牌','河牌'])])
        add(para,f'互换位置后，TS 执 UTG 时的 EV 为 {m["tsIP_osOOP"]/4:.5f} BB，OS 执 UTG 为 {m["osIP_tsOOP"]/4:.5f} BB。分别固定各自的转河策略，原生 OpenSpiel 对每份策略核对 {f["ref"][0]["checked"]:,} 个翻牌行动 EV，最大绝对差 {max(v["error"] for v in f["ref"]):.2e} 筹码。')
    add(para,'全局误差为双方单独改用最佳回应可增加的总收益除以翻牌底池。按原策略的到达权重将采用最佳后续行动时的改进量拆到每一街。TV 为行动概率绝对差之和的一半。跨引擎差异用两个到达率中较小者加权，EV 取绝对差，行动 EV 再按双方策略的平均行动频率加权。')
    add(para,'两套全树计算使用加速实现。原生程序检查范围、菜单和缩小范围后的早期轨迹。固定续局校验用于验证给定策略的收益计算。小树后期存在数值分歧，尤其在正遗憾极接近零时。小规模回归与固定续局复核均不能替代三街最佳回应检查。')
    if p[1].get('sensitivity'):
        q=p[1]['sensitivity']
        add(header,'200 BB 的平均权重敏感性')
        add(para,'同一次 CFR+ 迭代轨迹，额外将前 400 轮策略的累积权重乘以 0.05，此后继续按原轮数线性加权。由己方到达实现量重新归一化，两份平均策略分别做全树最佳回应。')
        add(table,'轮次|原平均全局误差|调整后全局误差|原持续下注|调整后持续下注',[[t['n'],pc(t['root']['nash']/90,4),pc(h['root']['nash']/90,4),pc(cb(t)),pc(cb(h))] for t,h in zip(q['standard'],q['discount'])])
        add(para,'200 BB 主树 OS 行采用调整后的权重。原平均全局误差超标，不用它单独给题目打分。入选题还须在原平均下通过额外的局部一致性检查。下列条件求解使用未经调整的两组到达范围。' if q['adopted'] else '主树保留原平均。权重敏感性结果仅作研究比较，不参与判分。')
    comparisons=[]
    for f in p:
        path=data/str(f['depth'])/'turn/native-ts/comparison.json'
        if path.exists():
            z=read(path)['records'][-1]
            comparisons.append([str(f['depth'])+' BB',z['n'],f"{z['port']['ipAbs']/4:.2e}",*[pc(line['tv'],4) for line in z['port']['streets']],pc(max(line['maxAbsOnReach'] for line in z['port']['streets']),3)])
    if comparisons:
        add(table,'转牌复核|轮次|起点 EV 差 · BB|转牌 TV|河牌 TV|最大单动差',comparisons)
        add(para,'使用下文 9♥ 转牌第一组起始范围，原生 TexasSolver 与双精度移植版各自求解。最后一列只在两份策略的条件到达率均至少 0.001% 时取单项行动频率最大绝对差。它用于检查尾部，不能从平均 EV 相近推导出每一手的频率都相近。')
    add(header,'05　哪些低到达决策可以练')
    add(para,'选取两条路径。第一条为翻牌 BB 过牌、UTG 下 7.5 BB、BB 加至 30 BB、UTG 跟注，转牌 9♥，再解转牌和所有合法河牌。第二条为 BB 下 7.5 BB 和 25 BB 两次被跟，公牌依次为 9♥、2♦，从河牌重新求解。')
    local=[x for x in g if x['mode']=='resolve']
    add(table,'条件起点|范围来源|绝对路径概率|原策略误差|重算最差误差',[[str(x['depth'])+(' · 转' if len(x['board'])==4 else ' · 河'),['TS','OS'][j],pc(h['parentReach'],6),pc(x['before'][j]['nash']/x['pot'],5),pc(max(h[t][-1]['nash'] for t in ['ts','os'])/x['pot'],5)] for x in local for j,h in enumerate([x,x['alternate']])])
    add(para,'每行采用同一组到达权重，先评价原策略，再同时用两算法重算，列出较大误差。分母改用该起点底池。比较两套权重后，混合频率、每个行动的 EV、相对最优行动的损失和容差分类均需达标。原策略在其他路径和更早决策上保持不变。')
    add(table,'题组|核查决策|首轮通过|双范围通过|入库计分|观察',[[x['title'],f"{x['reviewed']['total']:,}",f"{x['reviewed'].get('nominal',x['reviewed']['passed']):,}",x['reviewed']['passed'] if x['mode']=='resolve' else '—',sum(y['status']=='pass' for y in x['spots']),sum(y['status']!='pass' for y in x['spots'])] for x in g])
    add(para,f'共新增 {scores} 道计分题、{held} 道观察题。主树初筛后再核对入选代表题的对手范围，条件重算只统计起始街的决策。去掉花色等价重复并限制单组数量。计分门槛见复算包。')
    add(para,'本次仅覆盖 Q♠8♠6♠ 的 UTG 对 BB 3-bet 池，采用 1.5 的教学翻前先验。允许翻牌两档首注，转牌、河牌各一档，下注受剩余筹码限制。更换下注菜单、局面或玩家倾向后，应重新求解。')
    body.append('<footer><a href="/#depth">返回深筹码训练</a><a href="/Pocket-Solver-1.7.zip">复算包</a></footer>')
    html='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pocket 1.7 · 深筹码三街对照</title><style>
    body{margin:0;background:#eef3f2;color:#1c3545;font:16px/1.8 system-ui,sans-serif;font-variant-numeric:tabular-nums}article{max-width:880px;padding:clamp(18px,5vw,56px);margin:auto;background:white}
    h1{font-size:clamp(24px,5vw,38px);margin:.35em 0;line-height:1.35}h2{font-size:clamp(19px,4vw,24px);padding-top:1em;border-top:1px solid #d4e3df;margin-top:1.6em}h3,.badge,a,strong{color:#006352}.badge{letter-spacing:1.4px;font-size:13px;font-weight:bold}
    .scroll{overflow:auto;margin:1.2em 0}table{border-collapse:collapse;width:100%;font-size:14px;white-space:nowrap}td,th{padding:.58em .85em;text-align:right;border-bottom:1px solid #d9e3ed}th:first-child{text-align:left;position:sticky;left:0;background:#f5f8fb}thead th,thead th:first-child{background:#204456;color:white}tr:nth-child(even){background:#f6f9fa}.board,.finding{padding:15px;border-radius:12px}.board,footer{display:flex;align-items:center;gap:6px;background:#09594c;color:white}.board b{display:block;padding:12px 8px;border-radius:6px;background:white;color:#162d3c;font-size:20px}.board span{margin-left:10px;line-height:1.4;font-size:14px}.finding{background:#edf6f3}.finding p{margin:0}footer{padding:14px 20px;justify-content:space-between;border-radius:12px}footer a{color:white}
    @media print{body,article{background:white;font-size:10pt;padding:0}.scroll,table{overflow:visible;width:100%;font-size:8pt;white-space:normal}table,.board,.finding{break-inside:avoid}h2,h3{break-after:avoid}footer{display:none}*{print-color-adjust:exact}}
    </style><article>'''+''.join(body)+'</article></html>'
    target.write_text(html)
if __name__=='__main__':build(R.parents[1]/'src',R/'data',R.parents[1]/'public/Pocket-Depth-1.7.html')
