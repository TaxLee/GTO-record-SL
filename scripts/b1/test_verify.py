"""Synthetic damage to copies of the retained run must be rejected."""
import shutil
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.b1.verify import (EVIDENCE, FULL, ROOT, check_agreement, check_files, check_path_totals, joint,
                               read, verify_plan)


class ReproductionTest(unittest.TestCase):
    folder = EVIDENCE / 'b1-200-ts'

    def setUp(self):
        self.manifest = read(self.folder/'manifest.json')
        self.games = read(ROOT/'app/src/evData17.json')

    def reject_plan(self, reason):
        with self.assertRaisesRegex(ValueError, reason):
            verify_plan(self.manifest, 200, 'ts', self.games)

    def test_incomplete(self):
        self.manifest['status'] = 'incomplete'
        self.reject_plan('source or status')

    def test_wrong_average(self):
        self.manifest['average'] = 'own-reach * t'
        self.reject_plan('averaging')

    def test_missing_checkpoint(self):
        self.manifest['selected'].pop()
        self.reject_plan('checkpoint plan')

    def test_swapped_parent(self):
        self.games[-1]['alternate']['parent'] = 'ts800'
        self.reject_plan('historical parent')

    def test_mismatched_profile_same_filename(self):
        with TemporaryDirectory() as temp:
            copy = Path(temp)/'run'
            shutil.copytree(self.folder, copy)
            shutil.copyfile(EVIDENCE/'b1-100-ts/ts600.txt', copy/'ts600.txt')
            with self.assertRaisesRegex(ValueError, 'output digest'):
                check_files(copy, self.manifest, self.manifest['profiles'], ['ts450','ts600','ts800'])

    def test_mismatched_agreement(self):
        with self.assertRaisesRegex(ValueError, 'native continuation'):
            check_agreement(read(self.folder/'agreement.json'), self.manifest['profiles']['ts600'], 200)

    def test_transposed_gains_with_same_total(self):
        rows = (self.folder/'ts800.txt').read_text().splitlines()
        header = rows[0].split()
        rows[0] = ' '.join(header[:5]+header[8:]+header[5:8])
        with TemporaryDirectory() as temp:
            file = Path(temp)/'ts800.txt'
            file.write_text('\n'.join(rows))
            source = FULL/'data/200'
            with self.assertRaisesRegex(ValueError, 'seat/street'):
                check_path_totals(file, read(source/'meta.json'), joint(read(source/'case.json')).sum())
