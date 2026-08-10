import datetime as dt
import json
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import models, real_search_holdout
from app.database import Base


class RealSearchHoldoutTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine)
        self.db = self.Session()
        for requirement_id in range(1, 11):
            self.db.add(models.BusinessRequirement(
                id=requirement_id,
                title=f"真实需求{requirement_id}",
                raw_requirement="真实Brief",
                status="confirmed",
                product_category="吸奶器" if requirement_id == 2 else "恒温杯",
                content_purpose="产品测评",
                page_role="参数对比",
            ))
        dataset = models.LayoutSearchDataset(
            dataset_version=real_search_holdout.DATASET_VERSION,
            name="真实检索验收",
            created_by="张茗淇",
            frozen_at=dt.datetime.utcnow(),
        )
        self.db.add(dataset)
        self.db.flush()
        for requirement_id in real_search_holdout.HOLDOUT_IDS:
            self.db.add(models.LayoutSearchDatasetRequirement(
                dataset_id=dataset.id,
                requirement_id=requirement_id,
                dataset_split="holdout",
                holdout_executed=False,
                holdout_read=False,
            ))
        for result_id in range(1, 47):
            self.db.add(models.LayoutSearchGroundTruth(
                requirement_id=1,
                result_type="case",
                result_id=result_id,
                expected_relevance="irrelevant",
                reviewer="张茗淇",
                dataset_version=real_search_holdout.DATASET_VERSION,
                dataset_split="calibration",
                frozen_at=dt.datetime.utcnow(),
            ))
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    @staticmethod
    def gates():
        return {
            "gates": {
                "confirmed_requirements_exactly_10": True,
                "verified_case_contexts_at_least_50": True,
                "searchable_company_cases_at_least_50": True,
                "verified_formal_patterns_at_least_5": True,
            },
            "searchable_company_case_count": 50,
            "searchable_case_ids": list(range(1, 51)),
        }

    def test_execute_creates_only_three_case_only_runs_once(self):
        empty_snapshot = {
            "cases": [], "patterns": [], "external_references": [],
            "pattern_search_enabled": False,
            "pattern_pause_reason": real_search_holdout.PATTERN_PAUSE_REASON,
            "scoring_version": real_search_holdout.SCORING_VERSION,
        }
        with patch.object(real_search_holdout.real_search_acceptance, "prerequisites", return_value=self.gates()), patch.object(
            real_search_holdout, "_holdout_snapshot", return_value=empty_snapshot
        ) as search:
            result = real_search_holdout.execute_once(
                self.db, code_commit="abc123", actor="张茗淇"
            )
        self.assertEqual(search.call_count, 3)
        self.assertEqual(self.db.query(models.LayoutSearchRun).count(), 3)
        self.assertFalse(result["pattern_search_enabled"])
        self.assertEqual([task["requirement"]["id"] for task in result["tasks"]], [2, 7, 8])
        for run in self.db.query(models.LayoutSearchRun).all():
            snapshot = json.loads(run.result_snapshot_json)
            query = json.loads(run.query_snapshot_json)
            self.assertEqual(snapshot["patterns"], [])
            self.assertTrue(query["holdout_freeze"]["immutable"])
            self.assertEqual(query["holdout_freeze"]["ranking_parameters"]["pattern_limit"], 0)

        with patch.object(real_search_holdout.real_search_acceptance, "prerequisites", return_value=self.gates()):
            with self.assertRaises(real_search_holdout.HoldoutExecutionError):
                real_search_holdout.execute_once(self.db, code_commit="abc123", actor="张茗淇")
        self.assertEqual(self.db.query(models.LayoutSearchRun).count(), 3)

    def test_rerank_receives_no_calibration_labels(self):
        requirement = self.db.get(models.BusinessRequirement, 2)
        base = {"cases": [], "patterns": [], "external_references": []}
        with patch.object(real_search_holdout, "_base_case_snapshot", return_value=base), patch.object(
            real_search_holdout.ranking_v2, "rerank_snapshot", return_value={"cases": [], "patterns": []}
        ) as rerank:
            real_search_holdout._holdout_snapshot(self.db, requirement, {1, 2})
        self.assertEqual(rerank.call_args.kwargs["known_labels"], set())

    def test_feedback_requires_all_answers_and_is_idempotent(self):
        empty_snapshot = {
            "cases": [], "patterns": [], "external_references": [],
            "pattern_search_enabled": False,
            "pattern_pause_reason": real_search_holdout.PATTERN_PAUSE_REASON,
            "scoring_version": real_search_holdout.SCORING_VERSION,
        }
        with patch.object(real_search_holdout.real_search_acceptance, "prerequisites", return_value=self.gates()), patch.object(
            real_search_holdout, "_holdout_snapshot", return_value=empty_snapshot
        ):
            real_search_holdout.execute_once(self.db, code_commit="abc123", actor="张茗淇")
        decisions = [
            {"requirement_id": requirement_id, "result_type": "none", "result_id": 0,
             "relevance": "relevant", "reasons": ["当前没有合适结果"], "notes": ""}
            for requirement_id in (2, 7, 8)
        ]
        with self.assertRaises(real_search_holdout.HoldoutExecutionError):
            real_search_holdout.submit_feedback(self.db, reviewer="", decisions=decisions)
        with self.assertRaises(real_search_holdout.HoldoutExecutionError):
            real_search_holdout.submit_feedback(self.db, reviewer="张茗淇", decisions=decisions[:2])
        first = real_search_holdout.submit_feedback(self.db, reviewer="张茗淇", decisions=decisions)
        second = real_search_holdout.submit_feedback(self.db, reviewer="张茗淇", decisions=decisions)
        self.assertEqual(first["created"], 3)
        self.assertEqual(second["created"], 0)
        self.assertTrue(second["idempotent"])
        self.assertEqual(self.db.query(models.LayoutSearchGroundTruth).filter_by(dataset_split="holdout").count(), 0)


if __name__ == "__main__":
    unittest.main()
