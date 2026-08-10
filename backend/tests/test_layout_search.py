from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

_tmp = tempfile.TemporaryDirectory(prefix="layout-search-p3-test-")
_root = Path(_tmp.name)
os.environ["DATABASE_URL"] = f"sqlite:///{_root / 'test.db'}"
os.environ["UPLOAD_DIR"] = str(_root / "uploads")
os.environ["VISION_PROVIDER"] = "mock"
os.environ["LLM_API_KEY"] = ""
os.environ["LLM_MODEL"] = ""

from PIL import Image
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import config, models
from app.database import Base, SessionLocal
from app.layout_patterns import discover_candidates, structure_similarity
from app.layout_search import (
    SCORING_VERSION,
    acceptance_status,
    evaluation,
    normalized_module_counts,
)
from app.acceptance_pack import export_pack, import_pack
from app.business_taxonomy import normalize_business_value, values_match
from app.main import app


def company_case(db, **values) -> models.Case:
    image = models.Image(
        url=f"/uploads/fixture-{len(db.new)}.png",
        filename="fixture.png",
        source_type="company_finished_asset",
    )
    db.add(image)
    db.flush()
    case = models.Case(image_id=image.id, trust_status="verified", **values)
    db.add(case)
    db.flush()
    return case


class LayoutSearchTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.client.__enter__()
        cls.db = SessionLocal()
        fixture = json.loads(
            (Path(__file__).parent / "fixtures" / "layout_search_acceptance.json")
            .read_text(encoding="utf-8")
        )
        cls.groups = fixture["groups"]
        cls.case_ids: list[list[int]] = []
        cls.pattern_ids: list[int] = []
        cls.requirement_ids: list[int] = []
        for group_index, group in enumerate(cls.groups):
            case_ids, blueprint_ids = [], []
            for index in range(4):
                case = company_case(
                    cls.db,
                    name=f"P3-{group['key']}-{index}",
                    product_category=group["product_category"],
                    channel=group["channel"],
                    content_type=group["purpose"],
                    campaign_stage="正式投放",
                    business_goal=group["purpose"],
                    summary=f"{group['product_category']} {group['purpose']}",
                    status="public",
                )
                modules = cls.make_modules(group["modules"], index * .002)
                blueprint = models.LayoutBlueprint(
                    case_id=case.id,
                    canvas_ratio=group["canvas_ratio"],
                    orientation=group["orientation"],
                    grid_columns=12 if group["orientation"] == "landscape" else 6,
                    grid_rows=6 if group["orientation"] == "landscape" else 12,
                    reading_flow=(
                        "left-to-right" if group["orientation"] == "landscape"
                        else "top-to-bottom"
                    ),
                    information_density=group["density"],
                    text_image_ratio=.5,
                    module_count=len(modules),
                    modules_json=json.dumps(modules),
                    layout_signature=f"p3-{group['key']}",
                    version=1,
                    review_status="verified",
                    model_name="fixture",
                    prompt_version="fixture-v1",
                    editor="fixture",
                )
                cls.db.add(blueprint)
                cls.db.flush()
                case_ids.append(case.id)
                blueprint_ids.append(blueprint.id)
            pattern = models.LayoutPattern(
                name=f"P3-{group['key']}-pattern",
                pattern_code=f"P3-{group_index}",
                description=f"{group['channel']} {group['purpose']}",
                canvas_ratio=group["canvas_ratio"],
                orientation=group["orientation"],
                grid_columns=12 if group["orientation"] == "landscape" else 6,
                grid_rows=6 if group["orientation"] == "landscape" else 12,
                reading_flow=(
                    "left-to-right" if group["orientation"] == "landscape"
                    else "top-to-bottom"
                ),
                information_density=group["density"],
                modules_json=json.dumps(cls.make_modules(group["modules"])),
                module_structure_json=json.dumps(cls.make_modules(group["modules"])),
                module_count=len(group["modules"]),
                channel_tags=json.dumps([group["channel"]], ensure_ascii=False),
                scene_tags=json.dumps([group["purpose"]], ensure_ascii=False),
                business_goal_tags=json.dumps([group["purpose"]], ensure_ascii=False),
                evidence_case_ids_json=json.dumps(case_ids),
                evidence_blueprint_ids_json=json.dumps(blueprint_ids),
                source_case_ids=json.dumps(case_ids),
                source_blueprint_ids=json.dumps(blueprint_ids),
                evidence_count=4,
                confidence_level="candidate",
                review_status="verified",
                discovery_method="fixture",
                model_name="fixture",
                prompt_version="fixture-v1",
                editor="fixture",
            )
            cls.db.add(pattern)
            cls.db.flush()
            requirement = models.BusinessRequirement(
                title=f"P3需求-{group['key']}",
                product_category=group["product_category"],
                channel=group["channel"],
                content_purpose=group["purpose"],
                campaign_stage="正式投放",
                business_goal=group["purpose"],
                canvas_ratio=group["canvas_ratio"],
                orientation=group["orientation"],
                information_density=group["density"],
                required_modules_json=json.dumps(group["modules"][:3]),
                optional_modules_json="[]",
                forbidden_modules_json="[]",
                style_keywords_json="[]",
                reference_case_ids_json=json.dumps([case_ids[0]]),
                reference_case_ids=json.dumps([case_ids[0]]),
                status="confirmed",
            )
            cls.db.add(requirement)
            cls.db.flush()
            cls.case_ids.append(case_ids)
            cls.pattern_ids.append(pattern.id)
            cls.requirement_ids.append(requirement.id)

        draft_pattern = models.LayoutPattern(
            name="P3-draft-pattern", canvas_ratio="3:4",
            orientation="portrait", review_status="draft",
        )
        disabled_pattern = models.LayoutPattern(
            name="P3-disabled-pattern", canvas_ratio="3:4",
            orientation="portrait", review_status="disabled",
        )
        cls.db.add_all([draft_pattern, disabled_pattern])
        cls.db.flush()
        cls.draft_pattern_id = draft_pattern.id
        cls.disabled_pattern_id = disabled_pattern.id

        unverified_case = company_case(
            cls.db, name="P3-unverified-case", status="public"
        )
        modules = cls.make_modules(["main_title", "product_image"])
        cls.db.add(models.LayoutBlueprint(
            case_id=unverified_case.id, canvas_ratio="3:4",
            orientation="portrait", grid_columns=6, grid_rows=12,
            reading_flow="top-to-bottom", information_density="medium",
            text_image_ratio=.5, module_count=len(modules),
            modules_json=json.dumps(modules), version=1,
            review_status="ai_generated", model_name="fixture",
        ))
        cls.db.commit()
        cls.unverified_case_id = unverified_case.id
        assert sum(len(value) for value in cls.case_ids) == fixture["case_count"]
        assert len(cls.pattern_ids) == fixture["pattern_count"]
        assert len(cls.requirement_ids) == fixture["requirement_count"]

    @staticmethod
    def make_modules(types: list[str], offset: float = 0) -> list[dict]:
        return [{
            "id": f"{module_type}-{index + 1}",
            "type": module_type,
            "label": module_type,
            "x": round(.05 + (index % 3) * .29 + offset, 4),
            "y": round(.06 + index * .18 + offset, 4),
            "width": .24,
            "height": .11,
            "priority": index + 1,
            "importance": 1,
            "alignment": "center",
            "description": "",
            "content_summary": "",
            "confidence": .95,
        } for index, module_type in enumerate(types)]

    @staticmethod
    def blueprint(types: list[str]) -> SimpleNamespace:
        modules = LayoutSearchTest.make_modules(types)
        return SimpleNamespace(
            modules_json=json.dumps(modules), module_count=len(modules),
            grid_columns=6, grid_rows=12, reading_flow="top-to-bottom",
            layout_signature="same", orientation="portrait",
            canvas_ratio="3:4", information_density="medium",
        )

    def search(self, index=0, **patch):
        payload = {
            "pattern_limit": 10, "case_limit": 20,
            "include_unverified": False, "reanalyze_reference": False,
            **patch,
        }
        response = self.client.post(
            f"/api/business-requirements/{self.requirement_ids[index]}/layout-search",
            json=payload,
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.client.__exit__(None, None, None)

    def test_01_only_verified_patterns(self):
        ids = {row["id"] for row in self.search()["patterns"]}
        self.assertNotIn(self.draft_pattern_id, ids)

    def test_02_disabled_pattern_is_excluded(self):
        ids = {row["id"] for row in self.search()["patterns"]}
        self.assertNotIn(self.disabled_pattern_id, ids)

    def test_03_forbidden_module_results_are_excluded(self):
        requirement = self.db.get(models.BusinessRequirement, self.requirement_ids[0])
        requirement.forbidden_modules_json = json.dumps(["cta"])
        self.db.commit()
        result = self.search()
        self.assertNotIn(self.pattern_ids[0], {row["id"] for row in result["patterns"]})
        self.assertIn(self.pattern_ids[0], {row["id"] for row in result["excluded_results"]})
        requirement.forbidden_modules_json = "[]"
        self.db.commit()

    def test_04_missing_required_modules_are_downweighted(self):
        result = self.search(1)
        target = next(row for row in result["patterns"] if row["id"] == self.pattern_ids[0])
        self.assertTrue(target["missing_required_modules"])
        self.assertLess(target["score_breakdown"]["required_modules"], 25)

    def test_05_complete_required_modules_rank_higher(self):
        result = self.search(1)
        self.assertEqual(result["patterns"][0]["id"], self.pattern_ids[1])

    def test_06_module_ids_are_normalized(self):
        counts = normalized_module_counts([
            "selling_point-1", "selling_point-2", "product_image-1"
        ])
        self.assertEqual(counts["selling_point"], 2)
        self.assertEqual(counts["product_image"], 1)

    def test_07_module_counts_affect_structure_similarity(self):
        single = self.blueprint(["main_title", "product_image", "selling_point"])
        triple = self.blueprint([
            "main_title", "product_image", "selling_point",
            "selling_point", "selling_point",
        ])
        self.assertLess(structure_similarity(single, triple)["module_types"], 1)
        self.assertLess(structure_similarity(single, triple)["position_size"], 1)

    def test_08_orientation_affects_ordering(self):
        result = self.search(3)
        self.assertEqual(result["patterns"][0]["id"], self.pattern_ids[3])

    def test_09_canvas_ratio_affects_ordering(self):
        result = self.search(2)
        self.assertEqual(result["patterns"][0]["id"], self.pattern_ids[2])

    def test_10_information_density_affects_ordering(self):
        result = self.search(1)
        target = result["patterns"][0]
        self.assertEqual(target["score_breakdown"]["information_density"], 10)

    def test_11_omitted_fields_do_not_lose_points(self):
        requirement = models.BusinessRequirement(
            title="P3空约束", required_modules_json="[]",
            forbidden_modules_json="[]", style_keywords_json="[]",
        )
        self.db.add(requirement)
        self.db.commit()
        response = self.client.post(
            f"/api/business-requirements/{requirement.id}/layout-search",
            json={"pattern_limit": 10, "case_limit": 20},
        )
        self.assertEqual(response.status_code, 200, response.text)
        first = response.json()["patterns"][0]
        self.assertEqual(first["score_breakdown"]["business_scene"], 35)
        self.assertEqual(first["score_breakdown"]["layout_structure"], 20)

    def test_12_breakdown_equals_total(self):
        for row in self.search()["patterns"] + self.search()["cases"]:
            self.assertAlmostEqual(sum(row["score_breakdown"].values()), row["total_score"])

    def test_13_reasons_come_from_real_fields(self):
        reasons = self.search()["patterns"][0]["match_reasons"]
        self.assertTrue(any(reason.startswith("渠道匹配") for reason in reasons))
        self.assertIn("画布方向一致", reasons)

    def test_14_results_are_traceable(self):
        for row in self.search()["patterns"] + self.search()["cases"]:
            self.assertTrue(row["source_case_ids"])
            self.assertTrue(row["source_blueprint_ids"])

    def test_15_reference_image_creates_temporary_blueprint(self):
        path = config.UPLOAD_DIR / "p3-reference.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (600, 800), "#e8eef5").save(path)
        requirement = self.db.get(models.BusinessRequirement, self.requirement_ids[0])
        requirement.reference_image_path = "/uploads/p3-reference.png"
        self.db.commit()
        result = self.search(reanalyze_reference=True)
        self.assertEqual(
            result["search_summary"]["reference_analysis"]["generation_mode"],
            "deterministic_local",
        )

    def test_16_reference_image_does_not_create_case(self):
        before = self.db.query(models.Case).count()
        self.search()
        self.assertEqual(before, self.db.query(models.Case).count())

    def test_17_reference_failure_keeps_basic_search_available(self):
        requirement = self.db.get(models.BusinessRequirement, self.requirement_ids[1])
        requirement.reference_image_path = "/uploads/not-found-p3.png"
        self.db.commit()
        result = self.search(1, reanalyze_reference=True)
        self.assertTrue(result["patterns"])
        self.assertEqual(
            result["search_summary"]["reference_analysis"]["generation_mode"],
            "failed_fallback",
        )

    def test_18_reference_analysis_cache_is_reused(self):
        first = self.search()["search_summary"]["reference_analysis"]["id"]
        second = self.search()["search_summary"]["reference_analysis"]["id"]
        self.assertEqual(first, second)

    def test_19_search_run_snapshot_is_saved(self):
        result = self.search()
        run = self.db.get(models.LayoutSearchRun, result["search_run_id"])
        self.assertIsNotNone(run)
        self.assertEqual(run.scoring_version, SCORING_VERSION)
        self.assertIn("patterns", json.loads(run.result_snapshot_json))

    def test_20_relevance_feedback_is_saved(self):
        result = self.search()
        row = result["patterns"][0]
        response = self.client.post(
            f"/api/layout-search-runs/{result['search_run_id']}/feedback",
            json={
                "result_type": "pattern", "result_id": row["id"],
                "rank": row["rank"], "relevance": "relevant",
                "reviewer": "P3测试负责人", "notes": "fixture正确模式",
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            self.db.get(models.LayoutSearchFeedback, response.json()["id"]).reviewer,
            "P3测试负责人",
        )

    def test_21_precision_and_acceptance_fixture(self):
        version = "fixture-predefined-v1"
        # Freeze labels derived from fixture identities, never from returned ranks.
        for index in range(5):
            split = "calibration" if index < 3 else "holdout"
            for group_index, ids in enumerate(self.case_ids):
                relevance = "relevant" if group_index == index else (
                    "partially_relevant" if group_index == (index + 1) % 5
                    else "irrelevant"
                )
                for result_id in ids:
                    self.db.add(models.LayoutSearchGroundTruth(
                        requirement_id=self.requirement_ids[index],
                        result_type="case", result_id=result_id,
                        expected_relevance=relevance,
                        reviewer="fixture-evaluator",
                        reason=f"fixture group {group_index}",
                        dataset_version=version, dataset_split=split,
                    ))
            for group_index, result_id in enumerate(self.pattern_ids):
                self.db.add(models.LayoutSearchGroundTruth(
                    requirement_id=self.requirement_ids[index],
                    result_type="pattern", result_id=result_id,
                    expected_relevance=(
                        "relevant" if group_index == index else
                        "partially_relevant" if group_index == (index + 1) % 5
                        else "irrelevant"
                    ),
                    reviewer="fixture-evaluator",
                    reason=f"fixture group {group_index}",
                    dataset_version=version, dataset_split=split,
                ))
        self.db.commit()
        response = self.client.post(
            "/api/layout-search/ground-truth/freeze",
            json={"dataset_version": version},
        )
        self.assertEqual(response.status_code, 200, response.text)
        response = self.client.post(
            "/api/layout-search/evaluation/run",
            json={"dataset_version": version},
        )
        self.assertEqual(response.status_code, 200, response.text)
        report = evaluation(self.db, version)
        self.assertEqual(report["dataset"]["total"], 125)
        self.assertEqual(len(report["overall"]["requirements"]), 5)
        self.assertIn(report["status"], {"passed", "not_ready"})

    def test_22_legacy_match_endpoint_remains_available(self):
        response = self.client.post(
            f"/api/business-requirements/{self.requirement_ids[0]}/match"
        )
        self.assertEqual(response.status_code, 200, response.text)

    def test_23_single_and_triple_selling_points_are_not_identical(self):
        left = self.blueprint(["main_title", "product_image", "selling_point"])
        right = self.blueprint([
            "main_title", "product_image", "selling_point",
            "selling_point", "selling_point",
        ])
        self.assertLess(structure_similarity(left, right)["total"], 1)

    def test_24_single_and_double_products_are_not_identical(self):
        left = self.blueprint(["main_title", "product_image"])
        right = self.blueprint(["main_title", "product_image", "product_image"])
        self.assertLess(structure_similarity(left, right)["total"], 1)

    def test_25_same_type_set_with_different_counts_does_not_false_cluster(self):
        left = self.blueprint(["main_title", "product_image", "selling_point"])
        right = self.blueprint([
            "main_title", "main_title", "product_image", "product_image",
            "selling_point", "selling_point", "selling_point",
        ])
        self.assertLess(structure_similarity(left, right)["total"], .72)

    def test_26_unverified_cases_are_explicit_supplements_only(self):
        normal_ids = {row["id"] for row in self.search()["cases"]}
        supplement = self.search(include_unverified=True)
        supplement_row = next(
            row for row in supplement["cases"]
            if row["id"] == self.unverified_case_id
        )
        self.assertNotIn(self.unverified_case_id, normal_ids)
        self.assertEqual(supplement_row["review_status"], "ai_generated")
        self.assertIn("未确认补充结果", supplement_row["match_reasons"])

    def test_27_changed_algorithm_warns_about_historical_patterns(self):
        candidates = discover_candidates(self.db)
        warned = [row for row in candidates if row["historical_pattern_ids"]]
        self.assertTrue(warned)
        self.assertTrue(warned[0]["warnings"])

    def test_28_ground_truth_list_api(self):
        response = self.client.get(
            "/api/layout-search/ground-truth?dataset_version=fixture-predefined-v1"
        )
        self.assertEqual(len(response.json()), 125)

    def test_29_frozen_ground_truth_is_immutable(self):
        response = self.client.post("/api/layout-search/ground-truth", json={
            "requirement_id": self.requirement_ids[0], "result_type": "case",
            "result_id": self.case_ids[0][0], "expected_relevance": "relevant",
            "reviewer": "late", "reason": "", "dataset_version": "fixture-predefined-v1",
            "dataset_split": "calibration",
        })
        self.assertEqual(response.status_code, 400)

    def test_30_empty_dataset_cannot_freeze(self):
        response = self.client.post(
            "/api/layout-search/ground-truth/freeze",
            json={"dataset_version": "empty-v1"},
        )
        self.assertEqual(response.status_code, 400)

    def test_31_run_requires_frozen_ground_truth(self):
        response = self.client.post(
            "/api/layout-search/evaluation/run",
            json={"dataset_version": "empty-v1"},
        )
        self.assertEqual(response.status_code, 400)

    def test_32_evaluation_separates_splits(self):
        report = evaluation(self.db, "fixture-predefined-v1")
        self.assertEqual(report["calibration"]["metrics"]["requirement_count"], 3)
        self.assertEqual(report["holdout"]["metrics"]["requirement_count"], 2)

    def test_33_evaluation_has_direct_case_metric(self):
        self.assertIn(
            "case_direct_precision_at_5",
            evaluation(self.db, "fixture-predefined-v1")["overall"]["metrics"],
        )

    def test_34_evaluation_has_useful_case_metric(self):
        self.assertIn(
            "case_useful_precision_at_10",
            evaluation(self.db, "fixture-predefined-v1")["overall"]["metrics"],
        )

    def test_35_evaluation_has_case_recall(self):
        self.assertIn(
            "case_recall_at_10",
            evaluation(self.db, "fixture-predefined-v1")["overall"]["metrics"],
        )

    def test_36_evaluation_has_pattern_metrics(self):
        metrics = evaluation(self.db, "fixture-predefined-v1")["overall"]["metrics"]
        self.assertIn("pattern_direct_precision_at_3", metrics)
        self.assertIn("pattern_useful_precision_at_5", metrics)

    def test_37_evaluation_reports_false_positives_and_negatives(self):
        row = evaluation(
            self.db, "fixture-predefined-v1"
        )["overall"]["requirements"][0]
        self.assertIn("false_positives", row)
        self.assertIn("false_negatives", row)

    def test_38_evaluation_reports_traceability(self):
        metrics = evaluation(self.db, "fixture-predefined-v1")["overall"]["metrics"]
        self.assertEqual(metrics["traceability_rate"], 1)

    def test_39_unknown_dataset_is_not_ready(self):
        report = evaluation(self.db, "missing-v1")
        self.assertEqual(report["status"], "not_ready")
        self.assertEqual(report["message"], "尚未完成真实业务验收")

    def test_40_business_alias_is_exact_and_explained(self):
        self.assertEqual(normalize_business_value("channel", "RED"), "小红书")

    def test_41_unmatched_business_value_is_preserved(self):
        self.assertEqual(
            normalize_business_value("channel", "自建新品频道"), "自建新品频道"
        )

    def test_42_business_match_does_not_use_contains(self):
        self.assertFalse(values_match("channel", "小红书专题页", "小红书"))

    def test_43_reference_cache_has_content_identity(self):
        result = self.search()
        meta = result["search_summary"]["reference_analysis"]
        self.assertIn("image_sha256", meta)
        self.assertEqual(meta["analyzer_version"], "reference-layout-v2")

    def test_44_partially_relevant_uses_half_weight(self):
        row = evaluation(
            self.db, "fixture-predefined-v1"
        )["overall"]["requirements"][0]
        metric = row["precision_denominators"]["case_useful_precision_at_10"]
        result = self.search(0)
        labels = {
            truth.result_id: truth.expected_relevance
            for truth in self.db.query(models.LayoutSearchGroundTruth).filter(
                models.LayoutSearchGroundTruth.dataset_version
                == "fixture-predefined-v1",
                models.LayoutSearchGroundTruth.requirement_id
                == self.requirement_ids[0],
                models.LayoutSearchGroundTruth.result_type == "case",
            )
        }
        expected = sum(
            1 if labels.get(item["id"]) == "relevant"
            else .5 if labels.get(item["id"]) == "partially_relevant" else 0
            for item in result["cases"][:10]
        )
        self.assertEqual(metric["weighted_relevance_sum"], expected)
        self.assertEqual(metric["effective_denominator"], 10)

    def test_45_fixture_never_passes_real_acceptance(self):
        report = evaluation(self.db, "fixture-predefined-v1")
        self.assertEqual(report["status"], "not_ready")
        self.assertFalse(report["gates"]["real_dataset"])

    def test_46_requirement_count_gates_are_explicit(self):
        report = evaluation(self.db, "fixture-predefined-v1")
        self.assertFalse(report["gates"]["minimum_total_requirements"])
        self.assertFalse(report["gates"]["minimum_calibration_requirements"])
        self.assertFalse(report["gates"]["minimum_holdout_requirements"])

    def test_47_complete_data_with_bad_metrics_is_failed(self):
        self.assertEqual(
            acceptance_status({"data": True}, {"precision": False}), "failed"
        )

    def test_48_incomplete_data_is_not_ready(self):
        self.assertEqual(
            acceptance_status({"data": False}, {"precision": True}), "not_ready"
        )

    def test_48a_all_gates_passed_is_passed(self):
        self.assertEqual(
            acceptance_status(
                {"company_cases": True, "requirements": True},
                {"precision": True, "traceability": True},
            ),
            "passed",
        )

    def test_49_export_import_round_trip(self):
        payload = export_pack(self.db, "fixture-predefined-v1")
        original = payload["ground_truth"]
        with tempfile.TemporaryDirectory(prefix="acceptance-roundtrip-") as folder:
            engine = create_engine(f"sqlite:///{Path(folder) / 'fresh.db'}")
            Base.metadata.create_all(engine)
            FreshSession = sessionmaker(bind=engine)
            fresh = FreshSession()
            try:
                requirement_ids = {row["requirement_id"] for row in original}
                case_ids = {
                    row["result_id"] for row in original
                    if row["result_type"] == "case"
                }
                pattern_ids = {
                    row["result_id"] for row in original
                    if row["result_type"] == "pattern"
                }
                fresh.add_all(models.BusinessRequirement(
                    id=item_id, title=f"Requirement {item_id}",
                    status="confirmed",
                ) for item_id in requirement_ids)
                fresh.add_all(models.Case(
                    id=item_id, name=f"Case {item_id}",
                ) for item_id in case_ids)
                fresh.add_all(models.LayoutPattern(
                    id=item_id, name=f"Pattern {item_id}",
                ) for item_id in pattern_ids)
                fresh.commit()
                result = import_pack(fresh, payload, execute=True)
                self.assertFalse(result["dry_run"])
                imported = export_pack(
                    fresh, "fixture-predefined-v1"
                )["ground_truth"]
                comparable = lambda rows: sorted(
                    (row["requirement_id"], row["result_type"], row["result_id"],
                     row["expected_relevance"], row["dataset_split"],
                     row["reviewer"], row["reason"])
                    for row in rows
                )
                self.assertEqual(comparable(original), comparable(imported))
            finally:
                fresh.close()
                engine.dispose()

    def test_50_import_parses_frozen_at_string(self):
        payload = export_pack(self.db, "fixture-predefined-v1")
        payload["dataset_version"] = "fixture-time-v2"
        payload["dataset"]["dataset_version"] = "fixture-time-v2"
        for row in payload["ground_truth"]:
            row["dataset_version"] = "fixture-time-v2"
        import_pack(self.db, payload, execute=True)
        row = self.db.query(models.LayoutSearchGroundTruth).filter(
            models.LayoutSearchGroundTruth.dataset_version == "fixture-time-v2"
        ).first()
        self.assertIsInstance(row.frozen_at, __import__("datetime").datetime)

    def test_50a_import_accepts_legacy_naive_iso_time(self):
        payload = export_pack(self.db, "fixture-predefined-v1")
        payload["dataset_version"] = "fixture-legacy-time-v2"
        payload["dataset"]["dataset_version"] = "fixture-legacy-time-v2"
        for field in ("created_at", "frozen_at"):
            payload["dataset"][field] = payload["dataset"][field].removesuffix("Z")
        for row in payload["ground_truth"]:
            row["dataset_version"] = "fixture-legacy-time-v2"
            row["created_at"] = row["created_at"].removesuffix("Z")
            row["frozen_at"] = row["frozen_at"].removesuffix("Z")
        result = import_pack(self.db, payload, execute=True)
        self.assertFalse(result["dry_run"])

    def test_51_invalid_time_rolls_back_everything(self):
        payload = export_pack(self.db, "fixture-predefined-v1")
        payload["dataset_version"] = "fixture-invalid-time-v2"
        payload["dataset"]["dataset_version"] = "fixture-invalid-time-v2"
        payload["dataset"]["created_at"] = "not-a-time"
        for row in payload["ground_truth"]:
            row["dataset_version"] = "fixture-invalid-time-v2"
        with self.assertRaises(ValueError):
            import_pack(self.db, payload, execute=True)
        self.assertIsNone(self.db.query(models.LayoutSearchDataset).filter(
            models.LayoutSearchDataset.dataset_version
            == "fixture-invalid-time-v2"
        ).first())

    def test_52_import_dry_run_writes_nothing(self):
        payload = export_pack(self.db, "fixture-predefined-v1")
        payload["dataset_version"] = "fixture-dry-run-v2"
        payload["dataset"]["dataset_version"] = "fixture-dry-run-v2"
        for row in payload["ground_truth"]:
            row["dataset_version"] = "fixture-dry-run-v2"
        import_pack(self.db, payload, execute=False)
        self.assertIsNone(self.db.query(models.LayoutSearchDataset).filter(
            models.LayoutSearchDataset.dataset_version == "fixture-dry-run-v2"
        ).first())

    def test_53_cross_split_freeze_is_rejected(self):
        version = "cross-split-v1"
        self.db.add(models.LayoutSearchDataset(
            dataset_version=version, name=version, dataset_kind="real",
            created_by="tester",
        ))
        self.db.add_all([
            models.LayoutSearchGroundTruth(
                requirement_id=self.requirement_ids[0], result_type="case",
                result_id=self.case_ids[0][0], expected_relevance="relevant",
                reviewer="tester", reason="case reason", dataset_version=version,
                dataset_split="calibration",
            ),
            models.LayoutSearchGroundTruth(
                requirement_id=self.requirement_ids[0], result_type="pattern",
                result_id=self.pattern_ids[0], expected_relevance="relevant",
                reviewer="tester", reason="pattern reason", dataset_version=version,
                dataset_split="holdout",
            ),
        ])
        self.db.commit()
        response = self.client.post(
            "/api/layout-search/ground-truth/freeze",
            json={"dataset_version": version},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("多个 split", response.text)

    def test_53a_freeze_requires_both_dataset_splits(self):
        version = "missing-holdout-v1"
        self.db.add(models.LayoutSearchDataset(
            dataset_version=version, name=version, dataset_kind="real",
            created_by="tester",
        ))
        self.db.add_all([
            models.LayoutSearchGroundTruth(
                requirement_id=self.requirement_ids[0], result_type="case",
                result_id=self.case_ids[0][0], expected_relevance="relevant",
                reviewer="tester", reason="case", dataset_version=version,
                dataset_split="calibration",
            ),
            models.LayoutSearchGroundTruth(
                requirement_id=self.requirement_ids[0], result_type="pattern",
                result_id=self.pattern_ids[0], expected_relevance="relevant",
                reviewer="tester", reason="pattern", dataset_version=version,
                dataset_split="calibration",
            ),
        ])
        self.db.commit()
        response = self.client.post(
            "/api/layout-search/ground-truth/freeze",
            json={"dataset_version": version},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("holdout", response.text)

    def test_54_unconfirmed_requirement_cannot_freeze(self):
        requirement = models.BusinessRequirement(title="draft", status="draft")
        self.db.add(requirement)
        self.db.flush()
        version = "draft-requirement-v1"
        self.db.add(models.LayoutSearchDataset(
            dataset_version=version, name=version, dataset_kind="real",
            created_by="tester",
        ))
        self.db.add_all([
            models.LayoutSearchGroundTruth(
                requirement_id=requirement.id, result_type="case",
                result_id=self.case_ids[0][0], expected_relevance="relevant",
                reviewer="tester", reason="case", dataset_version=version,
                dataset_split="calibration",
            ),
            models.LayoutSearchGroundTruth(
                requirement_id=requirement.id, result_type="pattern",
                result_id=self.pattern_ids[0], expected_relevance="relevant",
                reviewer="tester", reason="pattern", dataset_version=version,
                dataset_split="calibration",
            ),
        ])
        self.db.commit()
        response = self.client.post(
            "/api/layout-search/ground-truth/freeze",
            json={"dataset_version": version},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("confirmed", response.text)

    def test_55_frozen_dataset_rejects_new_label(self):
        response = self.client.post("/api/layout-search/ground-truth", json={
            "requirement_id": self.requirement_ids[0], "result_type": "case",
            "result_id": self.case_ids[0][1], "expected_relevance": "relevant",
            "reviewer": "tester", "reason": "late",
            "dataset_version": "fixture-predefined-v1",
            "dataset_split": "calibration",
        })
        self.assertEqual(response.status_code, 400)

    def test_56_unfrozen_ground_truth_can_be_updated(self):
        version = "editable-v1"
        self.db.add(models.LayoutSearchDataset(
            dataset_version=version, name=version, dataset_kind="real",
            created_by="tester",
        ))
        row = models.LayoutSearchGroundTruth(
            requirement_id=self.requirement_ids[0], result_type="case",
            result_id=self.case_ids[0][0], expected_relevance="relevant",
            reviewer="before", reason="before", dataset_version=version,
            dataset_split="calibration",
        )
        self.db.add(row)
        self.db.commit()
        response = self.client.patch(
            f"/api/layout-search/ground-truth/{row.id}",
            json={
                "expected_relevance": "partially_relevant",
                "reviewer": "after", "reason": "updated reason",
                "dataset_split": "holdout",
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["reviewer"], "after")
        self.assertEqual(
            response.json()["expected_relevance"], "partially_relevant"
        )

    def test_57_unfrozen_ground_truth_can_be_deleted(self):
        version = "deletable-v1"
        self.db.add(models.LayoutSearchDataset(
            dataset_version=version, name=version, dataset_kind="real",
            created_by="tester",
        ))
        row = models.LayoutSearchGroundTruth(
            requirement_id=self.requirement_ids[0], result_type="pattern",
            result_id=self.pattern_ids[0], expected_relevance="irrelevant",
            reviewer="tester", reason="delete me", dataset_version=version,
            dataset_split="calibration",
        )
        self.db.add(row)
        self.db.commit()
        row_id = row.id
        response = self.client.delete(
            f"/api/layout-search/ground-truth/{row_id}"
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.db.expire_all()
        self.assertIsNone(self.db.get(models.LayoutSearchGroundTruth, row_id))

    def test_58_frozen_ground_truth_cannot_update_or_delete(self):
        row = self.db.query(models.LayoutSearchGroundTruth).filter(
            models.LayoutSearchGroundTruth.dataset_version
            == "fixture-predefined-v1"
        ).first()
        payload = {
            "expected_relevance": row.expected_relevance,
            "reviewer": row.reviewer, "reason": row.reason,
            "dataset_split": row.dataset_split,
        }
        self.assertEqual(self.client.patch(
            f"/api/layout-search/ground-truth/{row.id}", json=payload
        ).status_code, 400)
        self.assertEqual(self.client.delete(
            f"/api/layout-search/ground-truth/{row.id}"
        ).status_code, 400)

    def test_59_export_contains_scoring_versions(self):
        payload = export_pack(self.db, "fixture-predefined-v1")
        self.assertIn("scoring_versions", payload)
        self.assertIn(SCORING_VERSION, payload["scoring_versions"])

    def test_60_external_is_separate_and_rejected_is_excluded(self):
        case_id = self.case_ids[0][0]
        case = self.db.get(models.Case, case_id)
        original_source = case.image.source_type
        original_trust = case.trust_status
        try:
            case.image.source_type = "external_reference"
            case.trust_status = "verified"
            self.db.commit()
            external = self.search()
            self.assertNotIn(case_id, {row["id"] for row in external["cases"]})
            self.assertIn(
                case_id,
                {row["id"] for row in external["external_references"]},
            )
            supplemental = next(
                row for row in external["external_references"]
                if row["id"] == case_id
            )
            self.assertFalse(supplemental["company_score_eligible"])
            self.assertFalse(supplemental["acceptance_eligible"])
            self.assertNotIn(
                self.pattern_ids[0],
                {row["id"] for row in external["patterns"]},
            )

            case.image.source_type = "company_published"
            case.trust_status = "rejected"
            self.db.commit()
            rejected = self.search()
            self.assertNotIn(case_id, {row["id"] for row in rejected["cases"]})
            self.assertNotIn(
                case_id,
                {row["id"] for row in rejected["external_references"]},
            )
            self.assertNotIn(
                self.pattern_ids[0],
                {row["id"] for row in rejected["patterns"]},
            )
        finally:
            case.image.source_type = original_source
            case.trust_status = original_trust
            self.db.commit()

    def test_61_content_purpose_precedes_legacy_content_type(self):
        case_id = self.case_ids[0][0]
        case = self.db.get(models.Case, case_id)
        requirement = self.db.get(
            models.BusinessRequirement, self.requirement_ids[0]
        )
        original_content_type = case.content_type
        original_content_purpose = case.content_purpose
        try:
            case.content_type = "legacy-mismatch"
            case.content_purpose = requirement.content_purpose
            self.db.commit()
            matched = next(
                row for row in self.search()["cases"] if row["id"] == case_id
            )
            case.content_type = requirement.content_purpose
            case.content_purpose = "explicit-mismatch"
            self.db.commit()
            mismatched = next(
                row for row in self.search()["cases"] if row["id"] == case_id
            )
            self.assertGreater(
                matched["score_breakdown"]["business_scene"],
                mismatched["score_breakdown"]["business_scene"],
            )
        finally:
            case.content_type = original_content_type
            case.content_purpose = original_content_purpose
            self.db.commit()

    def test_62_explicit_v2_search_is_immutable_and_idempotent(self):
        requirement_id = self.requirement_ids[0]
        payload = {
            "pattern_limit": 10,
            "case_limit": 20,
            "include_unverified": False,
            "reanalyze_reference": False,
            "scoring_version": "layout-search-ranking-v2",
        }
        first = self.client.post(
            f"/api/business-requirements/{requirement_id}/layout-search",
            json=payload,
        )
        second = self.client.post(
            f"/api/business-requirements/{requirement_id}/layout-search",
            json=payload,
        )
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertEqual(first.json()["scoring_version"], "layout-search-ranking-v2")
        self.assertEqual(first.json()["search_run_id"], second.json()["search_run_id"])
        count = self.db.query(models.LayoutSearchRun).filter_by(
            requirement_id=requirement_id,
            scoring_version="layout-search-ranking-v2",
        ).count()
        self.assertEqual(count, 1)

    def test_63_identical_feedback_is_idempotent_but_changes_append(self):
        result = self.search()
        row = result["patterns"][0]
        url = f"/api/layout-search-runs/{result['search_run_id']}/feedback"
        payload = {
            "result_type": "pattern",
            "result_id": row["id"],
            "rank": row["rank"],
            "relevance": "relevant",
            "reviewer": "feedback-idempotency-reviewer",
            "notes": "same decision",
        }
        first = self.client.post(url, json=payload)
        second = self.client.post(url, json=payload)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(
            self.db.query(models.LayoutSearchFeedback).filter_by(
                search_run_id=result["search_run_id"],
                result_type="pattern",
                result_id=row["id"],
                reviewer="feedback-idempotency-reviewer",
            ).count(),
            1,
        )

        changed = self.client.post(
            url,
            json={**payload, "relevance": "irrelevant", "notes": "changed"},
        )
        self.assertEqual(changed.status_code, 200, changed.text)
        self.assertNotEqual(first.json()["id"], changed.json()["id"])
        self.assertEqual(
            self.db.query(models.LayoutSearchFeedback).filter_by(
                search_run_id=result["search_run_id"],
                result_type="pattern",
                result_id=row["id"],
                reviewer="feedback-idempotency-reviewer",
            ).count(),
            2,
        )

    def test_64_daily_v2_uses_only_eligible_company_cases_and_batches_feedback(self):
        image = models.Image(
            url="/uploads/daily-company.png",
            filename="daily-company.png",
            source_type="company_published",
        )
        self.db.add(image)
        self.db.flush()
        case = models.Case(
            image_id=image.id,
            name="daily-company-case",
            product_category="日常检索测试品类",
            content_purpose="产品说明",
            page_role="function_explanation",
            status="public",
        )
        self.db.add(case)
        self.db.flush()
        modules = self.make_modules(["main_title", "product_image", "selling_point"])
        self.db.add(models.LayoutBlueprint(
            case_id=case.id,
            canvas_ratio="3:4",
            orientation="portrait",
            grid_columns=6,
            grid_rows=12,
            reading_flow="top-to-bottom",
            information_density="medium",
            text_image_ratio=.5,
            module_count=len(modules),
            modules_json=json.dumps(modules),
            version=1,
            review_status="verified",
        ))
        self.db.add(models.CaseBusinessContext(
            case_id=case.id,
            content_purpose="产品说明",
            channel="小红书",
            page_role="function_explanation",
            source_fingerprint="daily-company-case",
            confirmation_status="verified",
            reviewer="daily-reviewer",
        ))
        requirement = models.BusinessRequirement(
            title="日常检索真实需求",
            product_category="日常检索测试品类",
            channel="小红书",
            content_purpose="产品说明",
            page_role="function_explanation",
            canvas_ratio="3:4",
            required_modules_json=json.dumps(["main_title", "product_image"]),
            optional_modules_json="[]",
            forbidden_modules_json="[]",
            status="confirmed",
        )
        self.db.add(requirement)
        self.db.commit()

        legacy_before = self.db.query(models.LayoutSearchRun).filter_by(
            scoring_version="layout-search-rules-v1"
        ).count()
        ground_truth_before = self.db.query(models.LayoutSearchGroundTruth).count()
        response = self.client.post(
            f"/api/business-requirements/{requirement.id}/daily-search",
            json={"case_limit": 5},
        )
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["scoring_version"], "layout-search-ranking-v2")
        self.assertEqual(payload["usage_mode"], "daily_use")
        self.assertEqual([row["id"] for row in payload["cases"]], [case.id])
        self.assertLessEqual(len(payload["cases"]), 5)
        self.assertEqual(payload["patterns"], [])
        self.assertEqual(payload["external_references"], [])
        self.assertEqual(
            self.db.query(models.LayoutSearchRun).filter_by(
                scoring_version="layout-search-rules-v1"
            ).count(),
            legacy_before,
        )
        self.assertEqual(self.db.query(models.LayoutSearchGroundTruth).count(), ground_truth_before)
        run = self.db.get(models.LayoutSearchRun, payload["search_run_id"])
        query = json.loads(run.query_snapshot_json)
        self.assertEqual(run.usage_mode, "daily_use")
        self.assertFalse(query["calibration_labels_read"])
        self.assertFalse(query["holdout_labels_read"])
        self.assertFalse(query["ground_truth_read"])

        decision = {
            "result_id": case.id,
            "rank": 1,
            "relevance": "relevant",
            "notes": "可采用",
        }
        first = self.client.post(
            f"/api/layout-search-runs/{run.id}/daily-feedback",
            json={"reviewer": "张茗淇", "decisions": [decision]},
        )
        second = self.client.post(
            f"/api/layout-search-runs/{run.id}/daily-feedback",
            json={"reviewer": "张茗淇", "decisions": [decision]},
        )
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(first.json()["created"], 1)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertTrue(second.json()["idempotent"])
        self.assertEqual(
            self.db.query(models.LayoutSearchFeedback).filter_by(search_run_id=run.id).count(),
            1,
        )
        self.assertEqual(first.json()["created_links"], 1)
        self.assertEqual(second.json()["created_links"], 0)
        self.assertEqual(
            self.db.query(models.BusinessRequirementCaseLink).filter_by(
                requirement_id=requirement.id, case_id=case.id,
                relation_type="selected_reference",
            ).count(),
            1,
        )
        self.db.query(models.LayoutSearchFeedback).filter_by(search_run_id=run.id).delete()
        self.db.query(models.BusinessRequirementCaseLink).filter_by(requirement_id=requirement.id).delete()
        self.db.query(models.BusinessRequirementReviewEvent).filter_by(requirement_id=requirement.id).delete()
        self.db.query(models.LayoutSearchRun).filter_by(requirement_id=requirement.id).delete()
        self.db.query(models.CaseBusinessContext).filter_by(case_id=case.id).delete()
        self.db.query(models.LayoutBlueprint).filter_by(case_id=case.id).delete()
        self.db.delete(requirement)
        self.db.delete(case)
        self.db.delete(image)
        self.db.commit()
