# Prefer this checkout's optional toolchain. No global PATH changes.
export PATH := $(CURDIR)/.local/node24/bin:$(CURDIR)/.local/python/bin:$(PATH)
PYTHON ?= python3.12
PORT ?= 17170
REPO ?= GTO-record-SL
.PHONY: start install web solver frozen audit proof b2-check b3-check pages check

start:
	cd app && npm start -- --host 127.0.0.1 --port $(PORT) --strictPort

install:
	cd app && npm ci && npm ci --prefix handoff/qa

web:
	cd app && node handoff/check.mjs web
	node scripts/check-pages.mjs --root
	cd app && NODE_PATH="$(CURDIR)/app/handoff/qa/node_modules" node --test --test-concurrency=1 tests/ev-progress.cjs tests/study-progress.cjs

solver:
	cd app && PYTHON="$(PYTHON)" node handoff/check.mjs solver
	cd app/solver && "$(PYTHON)" -B -m unittest test_texas
	"$(PYTHON)" -IB scripts/audit-v17.py

frozen:
	"$(PYTHON)" -B scripts/check-frozen.py

proof:
	"$(PYTHON)" -B -m scripts.proof18
	"$(PYTHON)" -B -m unittest discover -s scripts/proof18 -p 'test_*.py'
	"$(PYTHON)" -B -m scripts.b1.verify
	"$(PYTHON)" -B -m unittest scripts.b1.test_verify

b2-check:
	"$(PYTHON)" -B -m scripts.b2.verify
	"$(PYTHON)" -B -m unittest scripts.b2.test_verify

audit:
	cd app && node --import tsx ../scripts/audit-state.mjs

pages: web
	cd app && node tools/pages.mjs "$(REPO)"
	node scripts/check-pages.mjs "$(REPO)"

b3-check:
	"$(PYTHON)" -B -m scripts.b3.verify
	"$(PYTHON)" -B -m unittest scripts.b3.test_verify

check: pages solver proof b2-check b3-check frozen
