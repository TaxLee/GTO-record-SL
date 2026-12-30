from copy import deepcopy
import gzip
import json
from unittest import TestCase
from scripts.b1.baseline import read
from scripts.b2.verify import verify as verify_b2
from .verify import BANK, EVIDENCE, verify_game, check_replay


class NegativeChecks(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.job, cls.report = verify_b2()
        cls.replay = read(EVIDENCE/'replay.json')
        cls.proof = read(EVIDENCE/'proof.json')
        with gzip.open(EVIDENCE/'reasons.gz') as f:
            cls.reasons = json.load(f)

    def setUp(self):
        self.game, = read(BANK)
        self.row = self.game['spots'][0]

    def reject(self, message):
        with self.assertRaisesRegex(ValueError, message):
            verify_game(self.game,self.proof,self.replay,self.job,self.reasons)

    def test_wrong_profile(self):
        changed = deepcopy(self.replay)
        changed['native']['os2400']['summary']['profileSHA256'] = self.job['profiles']['early2400']['digests']['.bin']
        with self.assertRaisesRegex(ValueError, 'native policy'):
            check_replay(changed, self.job, self.report['manifest'])

    def test_native_threshold(self):
        changed = deepcopy(self.replay)
        changed['native']['ts800']['agreement']['maxAbs']['maxQ'] = 1e-7
        with self.assertRaisesRegex(ValueError, 'native EV'):
            check_replay(changed, self.job, self.report['manifest'])

    def test_cross_ev(self):
        changed = deepcopy(self.replay)
        changed['cross']['osIP_tsOOP'] = self.job['profiles']['ts800']['upper'] + .01
        with self.assertRaisesRegex(ValueError, 'cross EV'):
            check_replay(changed, self.job, self.report['manifest'])

    def test_missing_period(self):
        self.row['os'].pop(0)
        self.reject('action evidence')

    def test_changed_reach(self):
        self.row['ts'][1]['reach'] = 1.e-7
        self.reject('admission')

    def test_changed_ev(self):
        self.row['os'][1]['q'][0] += 0.02*self.row['pot']
        self.reject('admission')

    def test_posterior(self):
        self.row['opponentTV'] += .001
        self.reject('admission')

    def test_menu(self):
        self.row['actions'].reverse()
        self.reject('menu')

    def test_duplicate(self):
        self.game['spots'].append(self.row)
        self.reject('duplicate')
