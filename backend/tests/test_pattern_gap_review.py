import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image as PILImage
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import models
from app.database import Base
from app.pattern_gap_review_routes import REVIEW_SCOPE, build_pattern_gap_review_queue


class PatternGapReviewQueueTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.engine = create_engine(f"sqlite:///{self.root / 'test.db'}")
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        for scope in REVIEW_SCOPE:
            image = models.Image(url=f"/uploads/{scope['case_id']}.png", filename=f"{scope['case_id']}.png", source_type="company_published", uploader="test")
            self.db.add(image); self.db.flush()
            case = models.Case(id=scope["case_id"], image_id=image.id, name=f"Case {scope['case_id']}", product_category=scope["category"], industry="", scene="", summary="")
            self.db.add(case)
            self.db.add(models.LayoutBlueprint(case_id=case.id, version=1, review_status="verified", modules_json="[]"))
            self.db.add(models.CaseBusinessContext(case_id=case.id, source_fingerprint=f"fp-{case.id}", confirmation_status="verified"))
            PILImage.new("RGB", (20, 20), "white").save(self.root / f"{case.id}.png")
        for reference_id, category in ((371, "羊脂膏"), (375, "羊脂膏"), (64, "恒温杯")):
            image = models.Image(url=f"/uploads/{reference_id}.png", filename=f"{reference_id}.png", source_type="company_published", uploader="test")
            self.db.add(image); self.db.flush()
            self.db.add(models.Case(id=reference_id, image_id=image.id, name=f"Ref {reference_id}", product_category=category, industry="", scene="", summary=""))
        self.db.commit()

    def tearDown(self):
        self.db.close(); self.engine.dispose(); self.temp.cleanup()

    def add_annotation(self, case_id: int, *, include_product: bool = True):
        case = self.db.get(models.Case, case_id)
        regions = [
            {"id": "l", "type": "layout_block", "x": .05, "y": .05, "width": .9, "height": .9},
            {"id": "t", "type": "main_text", "x": .1, "y": .1, "width": .8, "height": .1},
        ]
        if include_product:
            regions.append({"id": "p", "type": "product_image", "x": .1, "y": .3, "width": .8, "height": .5})
        self.db.add(models.DisinfectionAnnotation(
            source_sha256=f"sha-{case_id}", original_image_path=str(self.root / case.image.filename),
            annotated_image_path=str(self.root / case.image.filename), source_type="company_published",
            product_category=case.product_category, regions_json=json.dumps(regions), status="pending_review",
        ))
        self.db.commit()

    def test_queue_is_exactly_four_and_fallback_is_241(self):
        for case_id in (367, 230, 240, 241): self.add_annotation(case_id)
        result = build_pattern_gap_review_queue(self.db, self.root)
        self.assertEqual([item["case_id"] for item in result["items"]], [367, 230, 240, 241])
        self.assertEqual(result["items"][-1]["role"], "fallback")
        self.assertEqual(result["writes"], 0)
        self.assertFalse(result["holdout_read"]); self.assertFalse(result["holdout_executed"])

    def test_case_367_missing_product_box_is_blocked(self):
        self.add_annotation(367, include_product=False)
        item = build_pattern_gap_review_queue(self.db, self.root)["items"][0]
        self.assertFalse(item["can_confirm"])
        self.assertIn("缺少产品区", item["blockers"])

    def test_category_qualified_filename_match_is_used(self):
        self.add_annotation(230)
        item = build_pattern_gap_review_queue(self.db, self.root)["items"][1]
        self.assertEqual(item["annotation"]["match_method"], "同品类＋原文件名")
        self.assertTrue(item["image_readable"])


if __name__ == "__main__":
    unittest.main()
