"""Replay OpenSpiel against previously frozen continuations, in disposable directories."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1] / 'app/solver/full17'
if not __debug__:
    raise RuntimeError('Assertions must be enabled')
with TemporaryDirectory(prefix='pocket-v17-') as temp:
    count = 0
    for depth, profile in [(100, 'ts600'), (100, 'os1000'), (200, 'ts800'), (200, 'os1200')]:
        source = root / f'data/{depth}/ref/{profile}'
        work = Path(temp) / profile
        work.mkdir()
        for name in ('case.json', 'inputs.npz', 'cut.json', 'flop.npz', 'flop.json'):
            shutil.copyfile(source / name, work / name)
        env = dict(os.environ, POCKET_CASE=str(work), OPENBLAS_NUM_THREADS='1',
                   MKL_NUM_THREADS='1', OMP_NUM_THREADS='1', PYTHONOPTIMIZE='')
        for script in ('audit.py', 'compare_rows.py'):
            subprocess.run([sys.executable, '-B', script], cwd=root / 'reference', env=env, check=True)
        result = json.loads((work / 'agreement.json').read_text())
        assert result['checked'] == (10274 if depth == 100 else 12250)
        assert max(result['maxAbs'].values()) < 1e-7
        count += result['checked']
        print(f"{depth} BB {profile} checked={result['checked']} maxQ={result['maxAbs']['maxQ']:.6g}", flush=True)
    assert count == 45048
    print('OK', count, 'flop action EVs with frozen continuations')
