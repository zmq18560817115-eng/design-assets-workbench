"""Read-only review queue for the two Calibration pattern knowledge gaps."""
from __future__ import annotations

import json
from pathlib import Path

from fastapi import APIRouter, Depends
from PIL import Image as PILImage
from sqlalchemy.orm import Session

from . import config, models
from .database import get_db

router = APIRouter(prefix="/api/pattern-gap-review", tags=["pattern-gap-review"])

REVIEW_SCOPE = (
    {"case_id": 367, "category": "羊脂膏", "reference_case_ids": [371, 375], "similarity": 0.8881, "role": "primary"},
    {"case_id": 230, "category": "恒温杯", "reference_case_ids": [64], "similarity": 0.9500, "role": "primary"},
    {"case_id": 240, "category": "恒温杯", "reference_case_ids": [64], "similarity": 0.9500, "role": "primary"},
    {"case_id": 241, "category": "恒温杯", "reference_case_ids": [64], "similarity": 0.9500, "role": "fallback"},
)


def _json(value: str | None, fallback):
    try:
        return json.loads(value or "")
    except (TypeError, ValueError):
        return fallback


def _image_path(case: models.Case, upload_dir: Path) -> Path | None:
    if not case.image or not case.image.url:
        return None
    return upload_dir / Path(case.image.url).name


def _readable(path: Path | None) -> bool:
    if not path or not path.is_file():
        return False
    try:
        with PILImage.open(path) as image:
            image.verify()
        return True
    except (OSError, ValueError):
        return False


def _matching_annotation(db: Session, case: models.Case) -> models.DisinfectionAnnotation | None:
    direct = (
        db.query(models.DisinfectionAnnotation)
        .filter(models.DisinfectionAnnotation.case_id == case.id)
        .order_by(models.DisinfectionAnnotation.id.desc())
        .first()
    )
    if direct:
        return direct
    filename = (case.image.filename if case.image else "").casefold()
    matches = (
        db.query(models.DisinfectionAnnotation)
        .filter(
            models.DisinfectionAnnotation.product_category == case.product_category,
            models.DisinfectionAnnotation.source_type == "company_published",
        )
        .order_by(models.DisinfectionAnnotation.id.desc())
        .all()
    )
    return next(
        (row for row in matches if Path(row.original_image_path or "").name.casefold() == filename),
        None,
    )


def _quality_blockers(annotation: models.DisinfectionAnnotation | None) -> list[str]:
    if not annotation:
        return ["缺少对应彩框标注"]
    regions = _json(annotation.regions_json, [])
    types = {str(region.get("type") or "") for region in regions}
    labels = {"layout_block": "排版区", "product_image": "产品区", "main_text": "文字区"}
    blockers = [f"缺少{label}" for key, label in labels.items() if key not in types]
    for region in regions:
        try:
            x, y = float(region["x"]), float(region["y"])
            width, height = float(region["width"]), float(region["height"])
        except (KeyError, TypeError, ValueError):
            blockers.append("存在无法读取的框坐标")
            continue
        if min(x, y, width, height) < 0 or x + width > 1.000001 or y + height > 1.000001:
            blockers.append(f"框选越界：{region.get('id', 'unknown')}")
    if annotation.structure_cluster_key == "needs_box_fix" or annotation.structure_review_status == "needs_box_fix":
        blockers.append("标注已进入异常框队列")
    return list(dict.fromkeys(blockers))


def build_pattern_gap_review_queue(db: Session, upload_dir: Path | None = None) -> dict:
    upload_dir = upload_dir or config.UPLOAD_DIR
    items: list[dict] = []
    for scope in REVIEW_SCOPE:
        case = db.get(models.Case, scope["case_id"])
        if not case:
            items.append({**scope, "missing": True, "blockers": ["案例不存在"], "can_confirm": False})
            continue
        annotation = _matching_annotation(db, case)
        blueprint = (
            db.query(models.LayoutBlueprint)
            .filter(models.LayoutBlueprint.case_id == case.id)
            .order_by(models.LayoutBlueprint.version.desc(), models.LayoutBlueprint.id.desc())
            .first()
        )
        context = db.query(models.CaseBusinessContext).filter_by(case_id=case.id).first()
        source_path = _image_path(case, upload_dir)
        blockers = _quality_blockers(annotation)
        if case.image is None or case.image.source_type != "company_published":
            blockers.append("来源不是公司成品")
        if case.product_category != scope["category"]:
            blockers.append("产品品类不一致")
        if not _readable(source_path):
            blockers.append("原图不存在或无法读取")
        if not blueprint:
            blockers.append("缺少LayoutBlueprint")
        elif case.id == 367 and blueprint.review_status not in {"human_edited", "corrected", "verified"}:
            blockers.append("Case 367仅有AI草稿蓝图，需人工修订")
        references = []
        for reference_id in scope["reference_case_ids"]:
            reference = db.get(models.Case, reference_id)
            if reference and reference.image:
                references.append({"case_id": reference.id, "name": reference.name, "image_url": reference.image.url})
        regions = _json(annotation.regions_json, []) if annotation else []
        items.append({
            **scope,
            "missing": False,
            "case_name": case.name,
            "filename": case.image.filename if case.image else "",
            "image_url": case.image.url if case.image else "",
            "image_exists": bool(source_path and source_path.is_file()),
            "image_readable": _readable(source_path),
            "source_type": case.image.source_type if case.image else "",
            "product_category": case.product_category,
            "case_status": case.status,
            "traceable": bool(case.image and source_path and source_path.is_file()),
            "annotation": {
                "id": annotation.id,
                "status": annotation.status,
                "annotation_verified": bool(annotation.annotation_verified) or annotation.status == "verified",
                "structure_review_status": annotation.structure_review_status or "未审核",
                "warnings": _json(annotation.warnings_json, []),
                "regions": regions,
                "image_url": f"/api/layout-annotations/{annotation.id}/image",
                "match_method": "case_id" if annotation.case_id == case.id else "同品类＋原文件名",
            } if annotation else None,
            "blueprint": {
                "id": blueprint.id,
                "version": blueprint.version,
                "status": blueprint.review_status,
                "reading_flow": blueprint.reading_flow or "待人工确认",
                "modules": _json(blueprint.modules_json, []),
            } if blueprint else None,
            "business_context_status": context.confirmation_status if context else "missing",
            "company_recommended": bool(annotation.company_recommended) if annotation else False,
            "owner_confirmed": bool(annotation.recommendation_confirmed_by_lead) if annotation else False,
            "has_abnormal_boxes": bool(_quality_blockers(annotation)),
            "blockers": list(dict.fromkeys(blockers)),
            "can_confirm": not blockers,
            "references": references,
            "system_suggestion": (
                "先人工补齐产品框并修订蓝图，再判断是否作为羊脂膏多品测评证据。"
                if case.id == 367 else
                "核对矩阵/双列结构能否承载多品选购或测评；确认前不改变任何正式状态。"
            ),
            "formal_review_url": f"/cases/{case.id}",
        })
    return {"items": items, "count": len(items), "writes": 0, "holdout_read": False, "holdout_executed": False}


@router.get("")
def get_pattern_gap_review_queue(db: Session = Depends(get_db)) -> dict:
    return build_pattern_gap_review_queue(db)
