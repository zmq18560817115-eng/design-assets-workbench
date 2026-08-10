from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import brief_asset_knowledge as service, models
from app.database import Base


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
            "relation_type": "final_output", "page_role": "参数对比",
            "sequence_index": 1, "adoption_status": "adopted",
            "adoption_reason": "最终采用", "reviewer": "张茗淇",
        })
        self.assertEqual(service.project_knowledge(self.db, self.project.id)["published_cases"], [])
        verify_values = {
            "page_role": "参数对比", "sequence_index": 1,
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


if __name__ == "__main__":
    unittest.main()
