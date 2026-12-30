"""Package only solver, evaluation and study data. Run from the repository root."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import hashlib

root = Path(__file__).resolve().parents[1]
target = root / 'public/Pocket-Solver-1.4.zip'
sources = ['src/'+s+'.ts' for s in ('cards','model','stakes','logic','equity','sidePots','evPractice','evLogic','evPractice.test','tree','treeCFR','treeShelf','treeReview','treeWorker','tree.test','solver')]
sources += ['tools/selectSpots.ts','public/flop.json','public/turn.json']
sources += [str(x.relative_to(root)) for x in (root/'src').glob('*.json')]
sources += [str(x.relative_to(root)) for x in (root/'solver').rglob('*') if x.is_file() and '__pycache__' not in x.parts and x.suffix not in {'.pyc','.so'} and x.name!='.DS_Store']
index = """# Pocket 1.4 复算工具

从 [solver/README.md](solver/README.md) 开始。查看四组交叉验证数据可直接打开 solver/wide/metrics.csv，完整说明在 solver/wide/README.md。

- solver/wide 含预计算策略和一键重建脚本。先按该目录说明执行 python rebuild.py 生成 train-best.json，再返回根目录运行 tools/selectSpots.ts。未附带 TexasSolver 可执行程序及牌力字典。
- src/evData.json 保存网站实际收录的 128 道计分题和 67 道观察题。src/evLogic.ts 定义数据校验、可信度与损失判分。src/evPractice.ts 定义练习进度与重练。这里仅包含复算所需代码。
- solver/REPLAY.md 记录原双组合数值回归，solver/wide/QUADRATIC.md 说明独立时间权重对照。solver/flop_check 包含不会计分的 A♠Q♠ 反例。
- 在本目录可执行 sha256sum -c SHA256SUMS 核对解压后的原始文件。校验之后再重新计算，避免覆盖原始输入。
"""
digest = []
with ZipFile(target, 'w', compression=ZIP_DEFLATED, compresslevel=8) as z:
    def write(path, data):
        f = ZipInfo('Pocket-Solver-1.4/' + path, (2026,12,29,0,0,0))
        f.external_attr = 0o100644 << 16
        z.writestr(f,data,compress_type=ZIP_DEFLATED,compresslevel=8)
        digest.append(hashlib.sha256(data).hexdigest() + '  '+path+'\n')
    write('README.md', index.encode('utf-8'))
    for name in sorted(set(sources)):
        write(name, (root/name).read_bytes())
    write('SHA256SUMS', ''.join(digest).encode())
with ZipFile(target) as z:
    assert z.testzip() is None
print('zip ok',len(digest),'files,',target.stat().st_size,'bytes')
