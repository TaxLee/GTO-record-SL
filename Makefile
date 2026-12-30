# Prefer this checkout's optional toolchain. No global PATH changes.
export PATH := $(CURDIR)/.local/node24/bin:$(CURDIR)/.local/python/bin:$(PATH)
PYTHON ?= python3.12
PORT ?= 17170
.PHONY: start install web solver frozen audit pages check

start:
	cd app && npm start -- --host 127.0.0.1 --port $(PORT) --strictPort

install:
	cd app && npm ci && npm ci --prefix handoff/qa

web:
	cd app && node handoff/check.mjs web
	node scripts/check-pages.mjs --root

solver:
	cd app && PYTHON="$(PYTHON)" node handoff/check.mjs solver
	cd app/solver && "$(PYTHON)" -B -m unittest test_texas
	"$(PYTHON)" -IB scripts/audit-v17.py

frozen:
	"$(PYTHON)" -B scripts/check-frozen.py

audit:
	cd app && node --import tsx ../scripts/audit-state.mjs

pages: web
	cd app && node tools/pages.mjs
	node scripts/check-pages.mjs

check: pages solver frozen
