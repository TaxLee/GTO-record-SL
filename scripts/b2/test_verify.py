"""Negative controls use in-memory copies or disposable files, never the original evidence."""
import math
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np

from scripts.b1.baseline import read
from .realization import check_weighted
from .validation import DATA, EVIDENCE, check_mixture, check_plan, decision, path_summary, review


class SelectionTest(unittest.TestCase):
    def test_original_takes_priority_even_if_control_is_better(self):
        self.assertEqual(decision(dict(ts800=.09, os2400=.09, early2400=.01)), 'os')

    def test_no_display_rounding_or_earlier_checkpoint(self):
        above = math.nextafter(.09, math.inf)
        self.assertEqual(decision(dict(ts800=.08, os2000=.001, os2400=above, early2400=.09)), 'early')
        self.assertIsNone(decision(dict(ts800=.08, os2000=.001, os2400=above, early2400=above)))

    def test_dcfr_is_required(self):
        self.assertIsNone(decision(dict(ts800=.091, os2400=.001, early2400=.001)))

    def test_nonfinite_or_negative(self):
        for gap in [math.inf, -1, math.nan]:
            with self.assertRaisesRegex(ValueError, 'invalid gap'):
                decision(dict(ts800=.05, os2400=.06, early2400=gap))


class RealizationTest(unittest.TestCase):
    def test_parent_reach_is_required(self):
        # Two consecutive decisions by the same seat. An incorrect mixture
        # of conditional frequencies still has normalized rows.
        meta = dict(classes=[1], shape=[1,1], keys=['t','t0'],
                    public=[[0,0,[],['x','b'],[]], [0,0,[],['x','b'],[]]])
        maps = dict(id0=np.array([0]), perm0=np.array([0]), valid00=np.ones((1,1),bool))
        w = .95*400*401/(800*801)
        reach = (.7-w*.3)/(1-w)
        correct = (.7*.6-w*.3*.2)/(.7-w*.3)
        with TemporaryDirectory() as folder:
            f = Path(folder)
            np.array([.3,.7,.2,.8],'<f8').tofile(f/'os400.bin')
            np.array([.7,.3,.6,.4],'<f8').tofile(f/'os800.bin')
            np.array([reach,1-reach,correct,1-correct],'<f8').tofile(f/'early800.bin')
            self.assertLess(check_weighted(f,800,meta,maps)[0]['maxError'], 1e-15)
            wrong = (.6-w*.2)/(1-w)
            np.array([reach,1-reach,wrong,1-wrong],'<f8').tofile(f/'early800.bin')
            with self.assertRaisesRegex(ValueError, 'realization drift'):
                check_weighted(f,800,meta,maps)


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        self.m = read(EVIDENCE/'job.json')

    def test_incomplete(self):
        self.m['status'] = 'incomplete'
        with self.assertRaisesRegex(ValueError, 'checkpoint plan'):
            check_plan(self.m)

    def test_missing_original(self):
        self.m['profiles'].pop('os2000')
        with self.assertRaisesRegex(ValueError, 'checkpoint plan'):
            check_plan(self.m)

    def test_wrong_source(self):
        self.m['sources']['app/solver/full17/plus17.cpp'] = '0'*64
        with self.assertRaisesRegex(ValueError, 'source drift'):
            check_plan(self.m)

    def test_changed_public_map(self):
        self.m['inputs']['200']['map.npz'] = 'f'*64
        with self.assertRaisesRegex(ValueError, 'input drift'):
            check_plan(self.m)

    def test_different_trajectory(self):
        p = self.m['profiles']
        p['early2400']['parents']['os400'] = p['os800']['digests']['.bin']
        with self.assertRaisesRegex(ValueError, 'wrong trajectory'):
            check_plan(self.m)

    def test_reweighted_cut_and_denominator(self):
        for key,value in [('cutAt',401), ('earlyCoefficient',0.), ('windowWeight',2881200)]:
            meta = read(DATA/'meta.json')
            m = read(EVIDENCE/'early2400.mixture.json')
            m[key] = value
            with self.assertRaisesRegex(ValueError, 'weight schedule'):
                check_mixture(m, 2400, meta)

    def test_failed_reconstruction(self):
        m = read(EVIDENCE/'early1600.mixture.json')
        m['streets'][2]['maxMassError'] = 1e-5
        with self.assertRaisesRegex(ValueError, 'mixture control'):
            check_mixture(m, 1600, read(DATA/'meta.json'))

    def test_direct_mismatch(self):
        self.m['small']['200']['direct'][0]['realization'] = .01
        with self.assertRaisesRegex(ValueError, 'direct accumulation'):
            check_plan(self.m)

    def test_forged_global_result(self):
        p = self.m['profiles']['os2400']
        p['passesGlobalOnly'] = not p['passesGlobalOnly']
        with self.assertRaisesRegex(ValueError, 'root mismatch'):
            review(self.m, EVIDENCE)

    def test_transplanted_rows(self):
        self.m['profiles']['ts800']['digests']['.txt'] = 'b'*64
        with self.assertRaisesRegex(ValueError, 'output digest'):
            review(self.m, EVIDENCE)

    def test_shifted_child_mass(self):
        text = (EVIDENCE/'os1200.txt').read_text().splitlines()
        parts = text[2].split()
        parts[0] = '0'
        text[2] = ' '.join(parts)
        with TemporaryDirectory() as folder:
            path = Path(folder)/'shifted.txt'
            path.write_text('\n'.join(text))
            with self.assertRaisesRegex(ValueError, 'child reach'):
                path_summary(path, read(DATA/'meta.json'))
