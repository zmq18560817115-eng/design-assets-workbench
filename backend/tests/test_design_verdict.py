"""设计师作品判定的持久化守护（隔离引擎，无跨测试污染）。"""
from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

_tmp = tempfile.TemporaryDirectory(prefix="design-assets-verdict-test-")
_root = Path(_tmp.name)
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_root / 'unused.db'}")
os.environ.setdefault("UPLOAD_DIR", str(_root / "uploads"))
os.environ.setdefault("VISION_PROVIDER", "mock")

from app import crud, models  # noqa: E402
from app.database import Base  # noqa: E402
from app.schemas import DesignVerdictCreate  # noqa: E402

_engine = create_engine(
    f"sqlite:///{_root / 'verdict.db'}",
    connect_args={"check_same_thread": False},
)
Base.metadata.create_all(_engine)
_Session = sessionmaker(bind=_engine)


class DesignVerdictTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with _Session() as db:
            req = models.BusinessRequirement(title="判定测试需求")
            db.add(req)
            db.commit()
            cls.rid = req.id

    def _create(self, payload):
        with _Session() as db:
            req = db.get(models.BusinessRequirement, self.rid)
            return crud.serialize_design_verdict(
                crud.create_design_verdict(db, req, payload)
            )

    def test_round_trip_of_labels_and_snapshots(self):
        data = self._create(DesignVerdictCreate(
            reviewer="设计负责人",
            overall="needs_revision",
            layout_quality="acceptable",
            color_quality="poor",
            issues=["主视觉太小", "配色对比不足"],
            suggestions="放大主视觉，提高主辅色对比",
            work_blueprint={"canvas_ratio": "2:3", "modules_json": [{"type": "main_title"}]},
            system_report={"compliance": {"verdict": "warn"}, "structure": {"verdict": "na"}},
        ))
        self.assertEqual(data["requirement_id"], self.rid)
        self.assertEqual(data["overall"], "needs_revision")
        self.assertEqual(data["issues"], ["主视觉太小", "配色对比不足"])
        self.assertEqual(data["work_blueprint"]["canvas_ratio"], "2:3")
        self.assertEqual(data["system_report"]["compliance"]["verdict"], "warn")

    def test_optional_snapshots_default_null(self):
        data = self._create(DesignVerdictCreate(reviewer="R", overall="meets"))
        self.assertEqual(data["issues"], [])
        self.assertIsNone(data["work_blueprint"])
        self.assertIsNone(data["system_report"])
        self.assertEqual(data["layout_quality"], "")

    def test_invalid_overall_rejected(self):
        with self.assertRaises(Exception):
            DesignVerdictCreate(reviewer="R", overall="great")


if __name__ == "__main__":
    unittest.main()
