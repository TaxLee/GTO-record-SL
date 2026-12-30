"""Compile disposable local copies. Never patch the historical solver directory."""
from pathlib import Path
from subprocess import run
from scripts.b1.baseline import FULL, digest, require

HERE = Path(__file__).resolve().parent
FLAGS = ['-std=c++17', '-O3', '-mcpu=native', '-fno-fast-math', '-ffp-contract=off', '-pthread']


def replace_once(text, old, new):
    require(text.count(old) == 1, 'unrecognized source: ' + old)
    return text.replace(old, new)


def build(out):
    out.mkdir()
    (out/'proof').mkdir()
    (out/'turns.h').write_bytes((HERE/'turns.h').read_bytes())
    dc = replace_once((FULL/'dcfr.cpp').read_text(), '#include <omp.h>', '#include "turns.h"')
    plus = '#include "turns.h"\n' + (FULL/'plus17.cpp').read_text()
    # The trace includes main under a different name, so spell out the implicit return.
    dc = replace_once(dc, 'if(ifstream(string(argv[1])+"/stop").good())break;\n    }\n}',
                      'if(ifstream(string(argv[1])+"/stop").good())break;\n    }\n    return 0;\n}')
    prefix = '#pragma omp parallel for schedule(dynamic,1)\n'
    dc = replace_once(dc, prefix+'        for(int i=0;i<len;i++)visit(i);', 'parallel_turns(len,visit);')
    plus = replace_once(plus, prefix+'  for(int j=0;j<m;j++)visit(j);', 'parallel_turns(m,visit);')
    # Only the independent control changes the running sum. Regrets and the
    # current policy never read this accumulator.
    direct = replace_once(plus, 'sum[i]+=step*own.x[i]*p[i];',
                          'sum[i]+=(step<=400 ? 0.05 : 1.0)*step*own.x[i]*p[i];')
    sources = {'dcfr': dc, 'plus': plus, 'direct': direct,
               'proof/trace': (FULL/'proof/trace_dcfr.cpp').read_text(),
               'ev': (FULL/'evaluate17.cpp').read_text()}
    report = {}
    for name, source in sources.items():
        path = out/(name+'.cpp')
        path.write_text(source)
        run(['clang++', *FLAGS, path, '-o', out/path.stem], check=True)
        report[path.stem] = {'source': digest(path), 'binary': digest(out/path.stem)}
    return report
