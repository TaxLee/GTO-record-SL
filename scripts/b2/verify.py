"""Offline regression for the retained B2 run. No solver compilation or training."""
from scripts.b1.baseline import digest, read, require
from .validation import EVIDENCE, NAMES, review

REPORT_LOCK = 'b99cb9125f7a99e7eee09c93f8899a49c03899ae26a2f54ba239f83cfa5b5239'


def verify(folder=EVIDENCE):
    require(digest(folder/'report.json') == REPORT_LOCK, 'B2 report digest')
    report = read(folder/'report.json')
    require(digest(folder/'job.json') == report['manifest'], 'B2 manifest digest')
    job = read(folder/'job.json')
    result = review(job, folder)
    require(all(report[k] == v for k,v in result.items()) and result['pathCount'] == 5152,
            'B2 public report')
    audit = report['binaryAudit']
    require(set(audit) == set(NAMES) and all(
        v['probabilities'] == 79880290 and v['rowValues'] == 2823870 and
        0 <= v['maxMassError'] < 1e-9 and 0 <= v['maxSumError'] < 1e-12 for v in audit.values()),
        'binary audit record')
    for name in NAMES:
        if name.startswith('early'):
            records = audit[name]['realization']
            require([x['actions'] for x in records] == [12250, 1103844, 72460766] and
                    all(0 <= x['maxError'] <= 1e-10 for x in records), 'realization audit record')
    return job, report


if __name__ == '__main__':
    job, report = verify()
    for name in NAMES:
        p = job['profiles'][name]
        print(f"{name:10s} {p['nash']:.10f} chips  {p['ratio']:.9%}  global={p['passesGlobalOnly']}")
    print('OK B2 16 recorded profiles, 5152 public nodes. Global candidate:', report['candidate'])
    print('B2 checks global results only. See make b3-check for decisions.')
