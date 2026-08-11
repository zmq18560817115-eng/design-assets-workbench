from __future__ import annotations

import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import brief_asset_knowledge as service, models
from app.brief_asset_knowledge_routes import router
from app.database import Base, get_db


class BriefAssetKnowledgeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="brief-asset-knowledge-")
        self.engine = create_engine(f"sqlite:///{Path(self.tmp.name) / 'db.sqlite'}")
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.project = models.Project(name="羊脂膏公司成品项目")
        self.db.add(self.project)
        self.db.flush()
        self.company_image = models.Image(
            url="/uploads/final.png", filename="final.png",
            source_type="company_published", original_sha256="a" * 64,
        )
        self.external_image = models.Image(
            url="/uploads/external.png", filename="external.png",
            source_type="external_reference", original_sha256="b" * 64,
        )
        self.db.add_all([self.company_image, self.external_image])
        self.db.flush()
        self.company_case = models.Case(
            image_id=self.company_image.id, project_id=self.project.id,
            name="最终发布图", product_category="羊脂膏", page_role="参数对比",
        )
        self.external_case = models.Case(
            image_id=self.external_image.id, name="外部参考", product_category="羊脂膏",
        )
        self.requirement = models.BusinessRequirement(
            project_id=self.project.id, title="真实需求", raw_requirement="真实Brief",
            brief_source=json.dumps({"requirement_key": "existing-1"}, ensure_ascii=False),
            status="draft",
        )
        self.db.add_all([self.company_case, self.external_case, self.requirement])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()
        self.tmp.cleanup()

    def csv(self, key="new-1", filename="final.png", relation="final_output") -> bytes:
        return (
            "requirement_key,title,project_name,brief_source,product_category,raw_requirement,image_filename,relation_type,sequence_index,adoption_status,adoption_reason,reviewer\n"
            f"{key},导入需求,羊脂膏公司成品项目,飞书,羊脂膏,真实原文,{filename},{relation},1,adopted,实际采用,张茗淇\n"
        ).encode("utf-8")

    def test_csv_dry_run_execute_and_idempotency(self):
        before = self.db.query(models.BusinessRequirement).count()
        preview = service.preview_import(self.db, "brief.csv", self.csv())
        self.assertFalse(preview["has_blocking_errors"])
        self.assertEqual(self.db.query(models.BusinessRequirement).count(), before)
        first = service.execute_import(self.db, "brief.csv", self.csv())
        second = service.execute_import(self.db, "brief.csv", self.csv())
        self.assertEqual(first["created_requirements"], 1)
        self.assertEqual(first["created_links"], 1)
        self.assertTrue(second["idempotent"])
        imported = service._find_requirement(self.db, "new-1")
        self.assertEqual(imported.status, "draft")
        self.assertEqual(self.db.query(models.BusinessRequirementCaseLink).filter_by(requirement_id=imported.id).count(), 1)
        self.assertEqual(self.db.query(models.BusinessRequirementReviewEvent).filter_by(requirement_id=imported.id).count(), 2)

    def test_daily_entries_use_provenance_and_verified_final_output(self):
        test_record = models.BusinessRequirement(title="P3需求-不可见", status="confirmed", brief_source="")
        source_only = models.BusinessRequirement(
            title="旧来源但未形成业务闭环", status="confirmed",
            brief_source=json.dumps({"source_type": "feishu_document", "url": "https://example.invalid"}),
        )
        self.requirement.status = "confirmed"
        self.db.add_all([test_record, source_only, models.BusinessRequirementCaseLink(
            requirement_id=self.requirement.id, case_id=self.company_case.id,
            relation_type="final_output", page_role="product_display", sequence_index=1,
            adoption_status="adopted", adoption_reason="实际采用", reviewer="审核人",
            verification_status="verified", is_current=True,
        )])
        self.db.commit()

        daily = service.daily_requirements(self.db)
        self.assertEqual([row["id"] for row in daily], [self.requirement.id])
        projects = service.knowledge_projects(self.db)
        self.assertEqual([row["id"] for row in projects], [self.project.id])

        service.execute_import(self.db, "brief.csv", self.csv(key="new-draft", relation="selected_reference"))
        self.assertIn("导入需求", [row["title"] for row in service.daily_requirements(self.db)])

    def test_exact_matching_only_and_batch_block(self):
        preview = service.preview_import(self.db, "brief.csv", self.csv(filename="final"))
        self.assertTrue(preview["has_blocking_errors"])
        before = self.db.query(models.BusinessRequirement).count()
        with self.assertRaises(ValueError):
            service.execute_import(self.db, "brief.csv", self.csv(filename="final"))
        self.assertEqual(self.db.query(models.BusinessRequirement).count(), before)

    def test_external_reference_cannot_be_final_output(self):
        with self.assertRaises(ValueError):
            service.create_link(self.db, self.requirement.id, self.external_case.id, {"relation_type": "final_output"})

    def test_pending_hidden_then_verified_knowledge_and_markdown(self):
        link = service.create_link(self.db, self.requirement.id, self.company_case.id, {
            "relation_type": "final_output", "page_role": "parameter_comparison",
            "sequence_index": 1, "adoption_status": "adopted",
            "adoption_reason": "最终采用", "reviewer": "张茗淇",
        })
        self.assertEqual(service.project_knowledge(self.db, self.project.id)["published_cases"], [])
        verify_values = {
            "page_role": "parameter_comparison", "sequence_index": 1,
            "adoption_status": "adopted", "adoption_reason": "最终采用",
            "reviewer": "张茗淇",
            "confirmations": {"brief_image_match": True, "page_role": True, "sequence": True, "adoption_status": True, "adoption_reason": True},
        }
        service.verify_link(self.db, link, verify_values)
        service.verify_link(self.db, link, verify_values)
        data = service.project_knowledge(self.db, self.project.id)
        self.assertEqual(len(data["published_cases"]), 1)
        markdown = service.knowledge_markdown(data)
        self.assertIn(f"Case ID：{self.company_case.id}", markdown)
        self.assertIn("/uploads/final.png", markdown)
        events = self.db.query(models.BusinessRequirementReviewEvent).filter_by(requirement_id=self.requirement.id).all()
        self.assertEqual([row.action for row in events], ["case_link_created", "case_link_verified"])

    def test_xlsx_template_is_readable(self):
        path = Path(__file__).parents[1] / "templates" / "真实需求与最终发布图片导入模板.xlsx"
        rows = service.parse_spreadsheet(path.name, path.read_bytes())
        self.assertEqual(rows[0]["requirement_key"], "需求唯一编号")


    def test_historical_candidates_group_exact_sha_and_choose_canonical(self):
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        duplicate_image = models.Image(
            url="/uploads/final-copy.png", filename="final-copy.png",
            source_type="company_published", original_sha256="a" * 64,
        )
        self.db.add(duplicate_image)
        self.db.flush()
        duplicate_case = models.Case(
            image_id=duplicate_image.id, name="duplicate", product_category="lanolin",
        )
        self.db.add(duplicate_case)
        self.db.flush()
        self.db.add_all([
            models.LayoutBlueprint(case_id=duplicate_case.id, review_status="verified", version=1),
            models.CaseBusinessContext(
                case_id=duplicate_case.id, source_fingerprint="test",
                confirmation_status="verified",
            ),
        ])
        self.db.commit()
        payload = service.historical_case_candidates(self.db, self.requirement.id)
        self.assertEqual(payload["candidate_count"], 1)
        card = payload["candidates"][0]
        self.assertEqual(card["duplicate_case_ids"], [self.company_case.id, duplicate_case.id])
        self.assertEqual(card["canonical_case_id"], duplicate_case.id)
        searched = service.historical_case_candidates(
            self.db, self.requirement.id, str(self.company_case.id),
        )["candidates"][0]
        self.assertEqual(searched["canonical_case_id"], duplicate_case.id)

    def test_historical_candidates_do_not_group_different_sha(self):
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        other_image = models.Image(
            url="/uploads/other.png", filename="other.png",
            source_type="company_published", original_sha256="c" * 64,
        )
        self.db.add(other_image)
        self.db.flush()
        self.db.add(models.Case(image_id=other_image.id, name="other", product_category="lanolin"))
        self.db.commit()
        self.assertEqual(service.historical_case_candidates(self.db, self.requirement.id)["candidate_count"], 2)

    def test_visual_link_requires_confirmation_is_atomic_and_idempotent(self):
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        self.db.commit()
        values = [{"case_id": self.company_case.id, "page_role": "parameter_comparison", "sequence_index": 1, "adoption_reason": ""}]
        with self.assertRaises(ValueError):
            service.link_historical_final_outputs(self.db, self.requirement.id, values, "reviewer", False)
        self.assertEqual(self.db.query(models.BusinessRequirementCaseLink).count(), 0)
        first = service.link_historical_final_outputs(self.db, self.requirement.id, values, "reviewer", True)
        second = service.link_historical_final_outputs(self.db, self.requirement.id, values, "reviewer", True)
        self.assertEqual(first["created"], 1)
        self.assertTrue(second["idempotent"])
        link = self.db.query(models.BusinessRequirementCaseLink).one()
        self.assertEqual(link.verification_status, "verified")
        self.assertEqual(link.source_ref, "manual_visual_brief_linking")
        self.assertEqual(self.db.query(models.BusinessRequirementReviewEvent).filter_by(
            action="final_output_visual_link_verified",
        ).count(), 1)

    def test_visual_link_rejects_cross_category(self):
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "pump"
        self.db.commit()
        values = [{"case_id": self.company_case.id, "page_role": "parameter_comparison", "sequence_index": 1}]
        with self.assertRaises(ValueError):
            service.link_historical_final_outputs(self.db, self.requirement.id, values, "reviewer", True)
        self.assertEqual(self.db.query(models.BusinessRequirementCaseLink).count(), 0)

    def test_project_knowledge_hides_verified_but_rejected_final_output(self):
        link = models.BusinessRequirementCaseLink(
            requirement_id=self.requirement.id, case_id=self.company_case.id,
            relation_type="final_output", adoption_status="rejected",
            verification_status="verified",
        )
        self.db.add(link)
        self.db.commit()
        self.assertEqual(service.project_knowledge(self.db, self.project.id)["published_cases"], [])

    def _company_cases(self, count: int, prefix: str) -> list[models.Case]:
        rows = []
        for index in range(count):
            image = models.Image(
                url=f"/uploads/{prefix}-{index}.png",
                filename=f"{prefix}-{index}.png",
                source_type="company_published",
                original_sha256=f"{index + 10:064x}",
            )
            self.db.add(image)
            self.db.flush()
            case = models.Case(
                image_id=image.id, project_id=self.project.id,
                name=f"{prefix}-{index}", product_category="lanolin",
            )
            self.db.add(case)
            self.db.flush()
            rows.append(case)
        return rows

    def test_conflict_batches_replace_atomically_and_idempotently(self):
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        first = self._company_cases(9, "batch-a")
        second = self._company_cases(9, "batch-b")
        third = self._company_cases(7, "batch-c")
        created_a = dt.datetime(2026, 1, 1, 10, 0)
        created_b = dt.datetime(2026, 1, 1, 11, 0)
        created_c = dt.datetime(2026, 1, 1, 12, 0)
        for batch, created in ((first, created_a), (second, created_b), (third, created_c)):
            for index, case in enumerate(batch, 1):
                self.db.add(models.BusinessRequirementCaseLink(
                    requirement_id=self.requirement.id, case_id=case.id,
                    relation_type="final_output", page_role="other",
                    sequence_index=index, adoption_status="adopted",
                    reviewer="张茗淇", verification_status="verified",
                    verified_at=created, created_at=created, is_current=True,
                ))
        self.db.commit()
        state = service.historical_final_output_state(self.db, self.requirement.id)
        self.assertTrue(state["has_conflict"])
        self.assertEqual([row["item_count"] for row in state["batches"]], [9, 9, 7])
        self.assertEqual(state["target_count"], 9)

        values = [
            {"case_id": case.id, "page_role": "parameter_comparison", "sequence_index": index, "adoption_reason": ""}
            for index, case in enumerate(first, 1)
        ]
        for invalid in (
            values[:8],
            [{**row, "sequence_index": 1} for row in values],
            [{**row, "page_role": ""} for row in values],
        ):
            with self.assertRaises(ValueError):
                service.replace_historical_final_outputs(
                    self.db, self.requirement.id, invalid, "张茗淇", "修复重复批次", True,
                )
        with self.assertRaises(ValueError):
            service.replace_historical_final_outputs(
                self.db, self.requirement.id, values, "", "修复重复批次", True,
            )
        with self.assertRaises(ValueError):
            service.replace_historical_final_outputs(
                self.db, self.requirement.id, values, "张茗淇", "修复重复批次", False,
            )

        result = service.replace_historical_final_outputs(
            self.db, self.requirement.id, values, "张茗淇", "修复重复批次", True,
        )
        self.assertEqual(result["invalidated"], 16)
        self.assertEqual(len(result["links"]), 9)
        self.assertEqual(self.db.query(models.BusinessRequirementCaseLink).count(), 25)
        self.assertEqual(len(service.project_knowledge(self.db, self.project.id)["published_cases"]), 9)
        event_count = self.db.query(models.BusinessRequirementReviewEvent).filter_by(
            action="final_output_selection_replaced",
        ).count()
        repeated = service.replace_historical_final_outputs(
            self.db, self.requirement.id, values, "张茗淇", "修复重复批次", True,
        )
        self.assertTrue(repeated["idempotent"])
        self.assertEqual(self.db.query(models.BusinessRequirementReviewEvent).filter_by(
            action="final_output_selection_replaced",
        ).count(), event_count)

    def test_existing_final_outputs_cannot_be_silently_appended(self):
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        values = [{
            "case_id": self.company_case.id, "page_role": "product_display",
            "sequence_index": 1, "adoption_reason": "",
        }]
        service.link_historical_final_outputs(
            self.db, self.requirement.id, values, "张茗淇", True,
        )
        other = self._company_cases(1, "replacement")[0]
        with self.assertRaisesRegex(ValueError, "替换现有结果"):
            service.link_historical_final_outputs(
                self.db, self.requirement.id,
                [{"case_id": other.id, "page_role": "product_display", "sequence_index": 1}],
                "张茗淇", True,
            )
        self.assertEqual(self.db.query(models.BusinessRequirementCaseLink).count(), 1)

    def test_final_output_page_role_review_is_strict_atomic_and_idempotent(self):
        self.requirement.id = 2
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        cases = [self.company_case, *self._company_cases(2, "role-review")]
        for index, case in enumerate(cases, 1):
            self.db.add(models.BusinessRequirementCaseLink(
                requirement_id=2, case_id=case.id, relation_type="final_output",
                page_role="other", sequence_index=index, adoption_status="adopted",
                reviewer="张茗淇", verification_status="verified",
                verified_at=dt.datetime(2026, 1, 1), is_current=True,
            ))
        old = models.BusinessRequirementCaseLink(
            requirement_id=2, case_id=self.external_case.id, relation_type="final_output",
            page_role="other", sequence_index=1, adoption_status="not_adopted",
            reviewer="张茗淇", verification_status="verified", is_current=False,
        )
        self.db.add(old)
        self.db.commit()

        review = service.final_output_page_role_review(self.db, 2)
        self.assertEqual(review["item_count"], 3)
        self.assertNotIn(old.id, [item["relation_id"] for item in review["items"]])
        items = [
            {"relation_id": review["items"][0]["relation_id"], "page_role": "cover_hook", "sequence_index": 1, "other_reason": ""},
            {"relation_id": review["items"][1]["relation_id"], "page_role": "product_display", "sequence_index": 2, "other_reason": ""},
            {"relation_id": review["items"][2]["relation_id"], "page_role": "conclusion", "sequence_index": 3, "other_reason": ""},
        ]
        for invalid, reviewer, confirmation in (
            ([{**item, "page_role": "other", "other_reason": ""} for item in items], "张茗淇", True),
            ([{**item, "page_role": "other", "other_reason": "说明"} for item in items], "张茗淇", True),
            (items, "", True),
            (items, "张茗淇", False),
            (items[:-1], "张茗淇", True),
        ):
            with self.assertRaises(ValueError):
                service.confirm_final_output_page_roles(
                    self.db, 2, invalid, reviewer, confirmation,
                )
        self.assertTrue(all(row.page_role == "other" for row in self.db.query(
            models.BusinessRequirementCaseLink,
        ).filter_by(requirement_id=2, is_current=True)))

        result = service.confirm_final_output_page_roles(
            self.db, 2, items, "张茗淇", True, "逐张核对",
        )
        self.assertEqual(result["updated"], 3)
        self.assertEqual(result["events"], 3)
        self.assertEqual(old.page_role, "other")
        self.assertEqual([row.sequence_index for row in self.db.query(
            models.BusinessRequirementCaseLink,
        ).filter_by(requirement_id=2, is_current=True).order_by(
            models.BusinessRequirementCaseLink.sequence_index,
        )], [1, 2, 3])
        event_count = self.db.query(models.BusinessRequirementReviewEvent).filter_by(
            requirement_id=2, action="final_output_page_role_confirmed",
        ).count()
        repeated = service.confirm_final_output_page_roles(
            self.db, 2, items, "张茗淇", True, "逐张核对",
        )
        self.assertTrue(repeated["idempotent"])
        self.assertEqual(self.db.query(models.BusinessRequirementReviewEvent).filter_by(
            requirement_id=2, action="final_output_page_role_confirmed",
        ).count(), event_count)

    def test_role_review_can_atomically_fix_sequence_gap(self):
        self.requirement.id = 4
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        cases = [self.company_case, *self._company_cases(2, "sequence-review")]
        for sequence, case in zip((1, 2, 4), cases):
            self.db.add(models.BusinessRequirementCaseLink(
                requirement_id=4, case_id=case.id, relation_type="final_output",
                page_role="other", sequence_index=sequence, adoption_status="adopted",
                reviewer="张茗淇", verification_status="verified",
                verified_at=dt.datetime(2026, 1, 1), is_current=True,
            ))
        self.db.commit()
        review = service.final_output_page_role_review(self.db, 4)
        self.assertTrue(review["sequence_needs_review"])
        self.assertEqual(
            [item["suggested_sequence_index"] for item in review["items"]],
            [1, 2, 3],
        )
        items = [{
            "relation_id": item["relation_id"],
            "page_role": "cover_hook" if index == 1 else "parameter_comparison",
            "sequence_index": index,
            "other_reason": "",
        } for index, item in enumerate(review["items"], 1)]
        invalid = [{**item, "sequence_index": 1} for item in items]
        with self.assertRaisesRegex(ValueError, "连续且唯一"):
            service.confirm_final_output_page_roles(
                self.db, 4, invalid, "张茗淇", True, correction_reason="修正顺序",
            )
        result = service.confirm_final_output_page_roles(
            self.db, 4, items, "张茗淇", True,
            correction_reason="修正历史顺序缺口",
        )
        self.assertEqual(result["updated"], 3)
        self.assertEqual([row.sequence_index for row in self.db.query(
            models.BusinessRequirementCaseLink,
        ).filter_by(requirement_id=4, is_current=True).order_by(
            models.BusinessRequirementCaseLink.sequence_index,
        )], [1, 2, 3])
        event_count = self.db.query(models.BusinessRequirementReviewEvent).filter_by(
            requirement_id=4,
            action="final_output_sequence_and_page_role_confirmed",
        ).count()
        repeated = service.confirm_final_output_page_roles(
            self.db, 4, items, "张茗淇", True,
            correction_reason="修正历史顺序缺口",
        )
        self.assertTrue(repeated["idempotent"])
        self.assertEqual(self.db.query(models.BusinessRequirementReviewEvent).filter_by(
            requirement_id=4,
            action="final_output_sequence_and_page_role_confirmed",
        ).count(), event_count)

    def test_page_role_review_route_is_general_and_chinese_knowledge_label(self):
        self.requirement.id = 5
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        link = models.BusinessRequirementCaseLink(
            requirement_id=5, case_id=self.company_case.id, relation_type="final_output",
            page_role="other", sequence_index=1, adoption_status="adopted",
            reviewer="张茗淇", verification_status="verified",
            verified_at=dt.datetime(2026, 1, 1), is_current=True,
        )
        self.db.add(link)
        self.db.commit()
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_db] = lambda: self.db
        client = TestClient(app)
        response = client.get("/api/historical-linking/requirements/5/page-role-review")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["item_count"], 1)
        saved = client.post("/api/historical-linking/requirements/5/page-role-review", json={
            "reviewer": "张茗淇", "confirmation": True, "notes": "核对完成",
            "items": [{"relation_id": link.id, "page_role": "cover_hook", "sequence_index": 1, "other_reason": ""}],
        })
        self.assertEqual(saved.status_code, 200)
        markdown = service.knowledge_markdown(service.project_knowledge(self.db, self.project.id))
        self.assertIn("页面角色：封面引导", markdown)

    def test_conflict_preview_route_returns_http_200(self):
        self.requirement.status = "confirmed"
        self.requirement.product_category = "lanolin"
        self.company_case.product_category = "lanolin"
        rows = self._company_cases(2, "http-batch")
        created = dt.datetime(2026, 1, 1, 10, 0)
        for index, case in enumerate(rows, 1):
            self.db.add(models.BusinessRequirementCaseLink(
                requirement_id=self.requirement.id, case_id=case.id,
                relation_type="final_output", page_role="other",
                sequence_index=1, adoption_status="adopted",
                reviewer="张茗淇", verification_status="verified",
                verified_at=created, created_at=created, is_current=True,
            ))
        self.db.commit()
        app = FastAPI()
        app.include_router(router)

        def override_db():
            yield self.db

        app.dependency_overrides[get_db] = override_db
        response = TestClient(app).get(
            f"/api/historical-linking/requirements/{self.requirement.id}/candidates"
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["final_output_state"]["has_conflict"])


if __name__ == "__main__":
    unittest.main()
