"""Read the v1.7 archive only. Bytes are checked before parsing, including CSV/NPZ."""

import hashlib
import io
import json
from pathlib import Path

import numpy as np


APP = Path(__file__).resolve().parents[2] / "app"
RELEASE_MANIFEST = "c81cde78e6f3b3c12831dd8668325a69bf2004a8b10bb789ca720fe5c9db9fc8"
MANIFEST = "6b405e13ecf403dc54937ab8051fce100abf195969297be7f852dea5bc1fef7f"


def require(condition, label):
    if not condition:
        raise ValueError(label)


def compare(actual, expected, label, tolerance=0):
    """No relative tolerance. Numeric tolerances apply only to recomputed quantities."""
    a, b = np.asarray(actual), np.asarray(expected)
    require(a.shape == b.shape and np.isfinite(a).all() and np.isfinite(b).all(), f"{label} 形状或数值无效")
    error = np.max(np.abs(a - b), initial=0)
    require(error <= tolerance, f"{label} 最大差 {error:.12g}")


def input_digests(path, expected):
    raw = path.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == expected, f"{path.name} 交接清单摘要不符")
    return {k: v for k, v in json.loads(raw)["files"].items()
            if k.startswith("solver/") or (k.startswith("src/") and k.endswith(".json"))}


class Archive:
    def __init__(self, app=APP):
        self.app = app
        # B1 was run against v1.7.0. Keep its original pin and check the independent
        # v1.7.1 handoff for the same complete set of solver and quiz inputs.
        self.expected = input_digests(app / "handoff/baseline-v1.7.0.json", MANIFEST)
        release = input_digests(app / "handoff/baseline.json", RELEASE_MANIFEST)
        require(self.expected == release, "历史求解或题库输入已改变")
        self.used = {}

    def check(self, key, content):
        digest = hashlib.sha256(content).hexdigest()
        require(digest == self.expected.get(key), f"{key} 源文件摘要不符")
        self.used[key] = digest

    def bytes(self, key):
        require(key in self.expected, f"{key} 不在交接清单中")
        content = (self.app / key).read_bytes()
        self.check(key, content)
        return content

    def json(self, key):
        return json.loads(self.bytes(key))

    def arrays(self, key):
        with np.load(io.BytesIO(self.bytes(key)), allow_pickle=False) as source:
            return dict(source)
