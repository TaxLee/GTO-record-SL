"""Relative to solver/full16/<any-folder>, or explicit path for local development."""
from pathlib import Path
import os,sys
HERE=Path(__file__).resolve().parent
BASE=Path(os.environ.get('POCKET_SOLVER',HERE.parents[1]))
PRIOR=BASE/'position15'
sys.path[:0]=[str(BASE/'full16'),str(PRIOR),str(BASE/'wide')]
