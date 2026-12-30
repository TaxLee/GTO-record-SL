"""Use copies of saved data for failure injection. Never edit the original evidence."""

import copy
import hashlib
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts.proof18 import Archive, verify, verify_games


class ProofTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.archive = Archive()
        cls.games = cls.archive.json("src/evData17.json")

    def reject(self, game_id, change):
        games = copy.deepcopy(self.games)
        game = next(g for g in games if g["id"] == game_id)
        change(game)
        with self.assertRaises(ValueError):
            verify_games(self.archive, games)

    def test_both_handoff_manifests_are_pinned(self):
        for name in ("baseline-v1.7.0.json", "baseline.json"):
            with self.subTest(name=name), TemporaryDirectory() as folder:
                handoff = Path(folder) / "handoff"
                handoff.mkdir()
                for file in ("baseline-v1.7.0.json", "baseline.json"):
                    raw = (self.archive.app / "handoff" / file).read_bytes()
                    (handoff / file).write_bytes(raw + (b" " if file == name else b""))
                with self.assertRaisesRegex(ValueError, "交接清单摘要不符"):
                    Archive(Path(folder))

    def test_release_cannot_change_b1_inputs(self):
        with TemporaryDirectory() as folder:
            handoff = Path(folder) / "handoff"
            handoff.mkdir()
            historical = "baseline-v1.7.0.json"
            (handoff / historical).write_bytes((self.archive.app / "handoff" / historical).read_bytes())
            release = json.loads((self.archive.app / "handoff/baseline.json").read_bytes())
            del release["files"]["src/evData17.json"]
            raw = json.dumps(release).encode()
            (handoff / "baseline.json").write_bytes(raw)
            with patch("scripts.proof18.archive.RELEASE_MANIFEST", hashlib.sha256(raw).hexdigest()):
                with self.assertRaisesRegex(ValueError, "历史求解或题库输入已改变"):
                    Archive(Path(folder))

    def test_coverage_is_explicit(self):
        report = verify()
        self.assertEqual(report["graded"], 248)
        self.assertEqual(report["observations"], 44)
        self.assertEqual(len(report["items"]), 292)
        self.assertEqual(report["bound"], {"flop": 122, "turn": 888, "river": 888})
        self.assertEqual(report["missingMainRows"], 742)
        self.assertEqual(len(report["fileDigests"]), 800)
        self.assertIn("src/evData.json", report["fileDigests"])
        self.assertIn("solver/full17/dcfr.cpp", report["fileDigests"])
        self.assertTrue(all(x["missing"] for x in report["items"] if x["game"].startswith("D")))

    def test_private_order_and_weight(self):
        def swap(game):
            game["ip"][0], game["ip"][1] = game["ip"][1], game["ip"][0]

        def halve(game):
            game["woop"][0] /= 2

        for change in [swap, halve]:
            for game in ["D100", "T100"]:
                with self.subTest(game=game, change=change.__name__):
                    self.reject(game, change)

    def test_actions_identity_and_pot(self):
        for name, value in [("hand", "QsAs"), ("pot", 91), ("actions", ["x", "x", "b60"]),
                            ("actions", ["x", "b60", "b30"]), ("history", ["x"]), ("id", "t-0-AhAc")]:
            with self.subTest(name=name, value=value):
                self.reject("D100", lambda g: g["spots"][0].update({name: value}))

    def test_missing_checkpoint_and_bad_values(self):
        self.reject("D100", lambda g: g["spots"][0]["ts"].pop())
        self.reject("D100", lambda g: g["osSteps"].reverse())
        self.reject("D100", lambda g: g["spots"][0]["os"][0].update(reach=float("nan")))
        self.reject("D100", lambda g: g["spots"][0]["ts"][-1]["q"].__setitem__(0, float("inf")))
        self.reject("T100", lambda g: g["spots"][0].update(alt={}))

    def test_parent_provenance_and_reach(self):
        self.reject("T100", lambda g: g.update(parent="ts800"))
        self.reject("T100", lambda g: g["alternate"].update(parent="os1200"))
        self.reject("T100", lambda g: g["alternate"].update(parentReach=0.3))
        self.reject("T100", lambda g: g["spots"][0]["original"][1].update(reach=0))
        self.reject("T100", lambda g: g.update(jointTV=0))
        self.reject("R1009h2d", lambda g: g.update(originHistory=["x", "x", "x", "x"]))

    def test_forged_label(self):
        self.reject("D200", lambda g: g["spots"][0].update(status="pass"))

    def test_same_name_different_contents(self):
        other_parent = self.archive.bytes("solver/full17/data/100/turn/os/ts500.rows")
        with self.assertRaisesRegex(ValueError, "摘要"):
            self.archive.check("solver/full17/data/100/turn/ts/ts500.rows", other_parent)

    def test_transplanted_profile_and_alternate_parent_weight(self):
        for suffix, mutate, expected in [
            ("ref/ts600/cut.json", lambda x: x.update(source="ts800.bin"), "固定续局来源"),
            ("turn/os/case.json", lambda x: x["wip"].__setitem__(0, x["wip"][0] / 2), "条件权重"),
        ]:
            original = self.archive.json

            def altered(key):
                data = original(key)
                if key.endswith(suffix):
                    mutate(data)
                return data

            with self.subTest(suffix=suffix), patch.object(self.archive, "json", side_effect=altered):
                with self.assertRaisesRegex(ValueError, expected):
                    verify_games(self.archive, self.games)

    def test_wrong_opponent_weights_and_history(self):
        def change_post(game):
            row = next(iter(game["basePost"].values()))
            row[0] /= 2

        self.reject("D100", change_post)
        self.reject("T100", change_post)
        self.reject("R1009h2d", lambda g: g["spots"][0]["original"].reverse())

    def test_small_ev_shift_even_if_classification_unchanged(self):
        def shifted(game):
            track = game["spots"][0]
            if "alt" in track:
                track = track["alt"]
            track["ts"][-1]["q"][0] += 0.00001

        for name in ["D100", "T100", "R1009h2d"]:
            with self.subTest(name=name):
                self.reject(name, shifted)
