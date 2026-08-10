"""Dry-run by default; execute the fixed case-only Holdout exactly once."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.database import SessionLocal  # noqa: E402
from app.real_search_holdout import execute_once, preview  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--code-commit", default="")
    parser.add_argument("--actor", default="张茗淇")
    args = parser.parse_args()
    with SessionLocal() as db:
        result = (
            execute_once(db, code_commit=args.code_commit, actor=args.actor)
            if args.execute
            else preview(db)
        )
    print(json.dumps(result, ensure_ascii=False, indent=2, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
