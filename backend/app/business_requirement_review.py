"""Strict real-brief confirmation and append-only review history."""
from __future__ import annotations

import datetime as dt
import json

from sqlalchemy.orm import Session

from . import models

REQUIRED = (
    "title", "raw_requirement", "product_category", "product_name",
    "channel", "content_purpose", "page_role", "canvas_ratio", "brief_source", "reviewer",
)


def missing_fields(row: models.BusinessRequirement, reviewer: str = "") -> list[str]:
    missing = []
    for field in REQUIRED:
        value = reviewer if field == "reviewer" and reviewer else getattr(row, field, None)
        if value is None or (isinstance(value, str) and not value.strip()):
            missing.append(field)
    return missing


def ensure_project(db: Session, row: models.BusinessRequirement) -> models.Project:
    """Keep the internal project relation automatic and invisible to designers."""
    project = db.get(models.Project, row.project_id) if row.project_id else None
    if project:
        return project
    project = models.Project(
        name=row.title,
        description=f"由业务需求 #{row.id} 自动建立",
        business_line=row.product_category or "",
        status="active",
        is_gold=False,
    )
    db.add(project)
    db.flush()
    row.project_id = project.id
    return project


def review(db: Session, row: models.BusinessRequirement, *, action: str, reviewer: str, notes: str = "") -> models.BusinessRequirement:
    reviewer = reviewer.strip()
    if not reviewer:
        raise ValueError("审核人不能为空")
    if action not in {"confirm", "return"}:
        raise ValueError("不支持的审核操作")
    previous = row.status
    now = dt.datetime.utcnow()
    if action == "confirm":
        missing = missing_fields(row, reviewer)
        if missing:
            raise ValueError(f"需求缺少确认字段: {', '.join(missing)}")
        required = set(json.loads(row.required_modules_json or "[]"))
        forbidden = set(json.loads(row.forbidden_modules_json or "[]"))
        conflict = sorted(required & forbidden)
        if conflict:
            raise ValueError(f"必需模块与禁止模块冲突: {conflict}")
        ensure_project(db, row)
        row.status = "confirmed"
        row.confirmed_at = now
    else:
        row.status = "draft"
        row.confirmed_at = None
    row.reviewer = reviewer
    db.add(models.BusinessRequirementReviewEvent(
        requirement_id=row.id, action=action, previous_state=previous,
        new_state=row.status, changed_fields_json=json.dumps(["status", "reviewer", "confirmed_at"]),
        reviewer=reviewer, notes=notes,
    ))
    db.commit()
    db.refresh(row)
    return row
