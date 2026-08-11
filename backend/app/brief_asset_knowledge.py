"""Strict brief-to-case links, spreadsheet import, and dynamic project knowledge."""
from __future__ import annotations

import csv
import datetime as dt
import hashlib
import io
import json
import re
import sqlite3
import zipfile
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

from sqlalchemy import exists
from sqlalchemy.orm import Session, joinedload, selectinload

from . import crud, models
from .business_contract import PAGE_ROLES


RELATION_TYPES = {"selected_reference", "final_output", "revision_before", "rejected"}
VERIFICATION_STATUSES = {"pending", "verified", "rejected"}
PAGE_ROLE_LABELS = {
    "cover_hook": "封面引导",
    "problem_statement": "问题提出",
    "product_display": "产品展示",
    "function_explanation": "功能说明",
    "parameter_comparison": "参数对比",
    "usage_step": "使用步骤",
    "service_assurance": "服务保障",
    "conclusion": "总结",
    "call_to_action": "行动引导",
    "other": "其他",
}
IMPORT_FIELDS = [
    "requirement_key", "title", "project_name", "brief_source",
    "product_category", "product_name", "channel", "content_purpose",
    "page_role", "raw_requirement", "canvas_ratio", "business_priority",
    "case_id", "image_filename", "image_sha256", "relation_type",
    "sequence_index", "adoption_status", "adoption_reason", "reviewer",
]


def _json(value: str | None, default: Any) -> Any:
    try:
        return json.loads(value or "")
    except (TypeError, ValueError, json.JSONDecodeError):
        return default


def _xlsx_rows(content: bytes) -> list[dict[str, str]]:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in archive.namelist():
            root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            shared = ["".join(node.itertext()) for node in root]
        sheet_name = "xl/worksheets/sheet1.xml"
        if sheet_name not in archive.namelist():
            raise ValueError("Excel缺少第一个工作表")
        root = ET.fromstring(archive.read(sheet_name))
        ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        matrix: list[list[str]] = []
        for row in root.findall(".//m:sheetData/m:row", ns):
            values: dict[int, str] = {}
            for cell in row.findall("m:c", ns):
                ref = cell.attrib.get("r", "A1")
                letters = re.match(r"[A-Z]+", ref)
                column = 0
                for char in letters.group(0) if letters else "A":
                    column = column * 26 + ord(char) - 64
                kind = cell.attrib.get("t")
                value_node = cell.find("m:v", ns)
                inline = cell.find("m:is", ns)
                value = "" if value_node is None else (value_node.text or "")
                if kind == "s" and value:
                    value = shared[int(value)]
                elif kind == "inlineStr" and inline is not None:
                    value = "".join(inline.itertext())
                values[column - 1] = value.strip()
            width = max(values, default=-1) + 1
            matrix.append([values.get(index, "") for index in range(width)])
    if not matrix:
        return []
    headers = [value.strip() for value in matrix[0]]
    return [
        {headers[index]: value for index, value in enumerate(row) if index < len(headers) and headers[index]}
        for row in matrix[1:] if any(value.strip() for value in row)
    ]


def parse_spreadsheet(filename: str, content: bytes) -> list[dict[str, str]]:
    suffix = filename.lower().rsplit(".", 1)[-1]
    if suffix == "csv":
        text = content.decode("utf-8-sig")
        return [{str(k).strip(): str(v or "").strip() for k, v in row.items()} for row in csv.DictReader(io.StringIO(text))]
    if suffix == "xlsx":
        return _xlsx_rows(content)
    raise ValueError("仅支持.xlsx或.csv文件")


def _mapped(row: dict[str, str], mapping: dict[str, str]) -> dict[str, str]:
    return {field: str(row.get(mapping.get(field, field), "") or "").strip() for field in IMPORT_FIELDS}


def _requirement_key(requirement: models.BusinessRequirement) -> str:
    payload = _json(requirement.brief_source, {})
    return str(payload.get("requirement_key") or "") if isinstance(payload, dict) else ""


def _is_traceable_import(requirement: models.BusinessRequirement) -> bool:
    """Identify a business import from provenance metadata, never from its title."""
    payload = _json(requirement.brief_source, {})
    return bool(
        isinstance(payload, dict)
        and payload.get("requirement_key")
        and payload.get("source_file")
        and payload.get("source_file_sha256")
    )


def _is_traceable_brief(requirement: models.BusinessRequirement | None) -> bool:
    return bool(requirement and str(requirement.brief_source or "").strip())


def _qualified_final_output_exists():
    return exists().where(
        models.BusinessRequirementCaseLink.requirement_id == models.BusinessRequirement.id,
        models.BusinessRequirementCaseLink.relation_type == "final_output",
        models.BusinessRequirementCaseLink.verification_status == "verified",
        models.BusinessRequirementCaseLink.adoption_status == "adopted",
        models.BusinessRequirementCaseLink.is_current.is_(True),
        exists().where(
            models.Case.id == models.BusinessRequirementCaseLink.case_id,
            exists().where(
                models.Image.id == models.Case.image_id,
                models.Image.source_type == "company_published",
            ),
        ),
    )


def daily_requirements(db: Session) -> list[dict[str, Any]]:
    """Daily designer queue: established real briefs plus traceable imported drafts."""
    rows = db.query(models.BusinessRequirement).filter(
        models.BusinessRequirement.brief_source != "",
    ).order_by(
        models.BusinessRequirement.updated_at.desc(),
        models.BusinessRequirement.id.desc(),
    ).all()
    qualified_ids = {
        row[0] for row in db.query(models.BusinessRequirement.id).filter(
            _qualified_final_output_exists(),
        ).all()
    }
    visible = [row for row in rows if row.id in qualified_ids or _is_traceable_import(row)]
    return [crud.serialize_business_requirement(row) for row in visible]


def knowledge_projects(db: Session) -> list[dict[str, Any]]:
    rows = db.query(models.Project).join(
        models.BusinessRequirement,
        models.BusinessRequirement.project_id == models.Project.id,
    ).filter(
        models.BusinessRequirement.brief_source != "",
        _qualified_final_output_exists(),
    ).distinct().order_by(models.Project.id).all()
    return [
        {
            "id": row.id,
            "name": row.name,
            "description": row.description,
            "knowledge_url": f"/api/projects/{row.id}/knowledge",
        }
        for row in rows
    ]


def _find_requirement(db: Session, key: str) -> models.BusinessRequirement | None:
    if not key:
        return None
    return next((row for row in db.query(models.BusinessRequirement).all() if _requirement_key(row) == key), None)


def _find_case(db: Session, row: dict[str, str]) -> tuple[models.Case | None, str]:
    if row["case_id"]:
        try:
            case = db.get(models.Case, int(row["case_id"]))
        except ValueError:
            return None, "Case ID格式错误"
        return (case, "") if case else (None, "Case ID不存在")
    query = db.query(models.Case).join(models.Image, models.Image.id == models.Case.image_id)
    if row["image_sha256"]:
        matches = query.filter(models.Image.original_sha256 == row["image_sha256"]).all()
    elif row["image_filename"]:
        matches = query.filter(models.Image.filename == row["image_filename"]).all()
    else:
        return None, "未提供Case ID、精确文件名或SHA"
    if len(matches) != 1:
        return None, "无法唯一精确匹配图片" if matches else "无法匹配图片"
    return matches[0], ""


def preview_import(
    db: Session, filename: str, content: bytes, mapping: dict[str, str] | None = None,
) -> dict[str, Any]:
    raw_rows = parse_spreadsheet(filename, content)
    mapping = mapping or {}
    file_sha = hashlib.sha256(content).hexdigest()
    rows, counts = [], {"new_requirements": 0, "duplicate_requirements": 0, "new_links": 0, "duplicate_links": 0, "missing": 0, "conflicts": 0, "unmatched_images": 0}
    seen_keys: set[str] = set()
    for index, raw in enumerate(raw_rows, 2):
        row = _mapped(raw, mapping)
        errors: list[str] = []
        warnings: list[str] = []
        key = row["requirement_key"]
        if not key or not row["title"]:
            errors.append("缺少requirement_key或title")
            counts["missing"] += 1
        if key in seen_keys:
            errors.append("文件内requirement_key重复")
            counts["conflicts"] += 1
        seen_keys.add(key)
        requirement = _find_requirement(db, key)
        counts["duplicate_requirements" if requirement else "new_requirements"] += 1
        if requirement:
            conflict_fields = []
            for field in ("title", "product_category", "product_name", "channel", "content_purpose", "page_role", "canvas_ratio", "business_priority"):
                incoming = row.get(field, "")
                current = str(getattr(requirement, field, "") or "")
                if incoming and current and incoming != current:
                    conflict_fields.append(field)
            if conflict_fields:
                errors.append(f"已有需求字段冲突：{','.join(conflict_fields)}")
                counts["conflicts"] += 1
        case = None
        relation_requested = bool(row["relation_type"] or row["case_id"] or row["image_filename"] or row["image_sha256"])
        if relation_requested:
            if row["relation_type"] not in RELATION_TYPES:
                errors.append("relation_type不合法")
                counts["conflicts"] += 1
            case, case_error = _find_case(db, row)
            if case_error:
                errors.append(case_error)
                counts["unmatched_images"] += 1
            if case and row["relation_type"] == "final_output" and case.image.source_type != "company_published":
                errors.append("final_output必须是company_published")
                counts["conflicts"] += 1
            if requirement and case and row["relation_type"] in RELATION_TYPES:
                duplicate = db.query(models.BusinessRequirementCaseLink).filter_by(
                    requirement_id=requirement.id, case_id=case.id, relation_type=row["relation_type"]
                ).first()
                counts["duplicate_links" if duplicate else "new_links"] += 1
            elif case:
                counts["new_links"] += 1
        if row["project_name"]:
            projects = db.query(models.Project).filter(models.Project.name == row["project_name"]).all()
            if len(projects) > 1:
                errors.append("项目名称存在多个精确匹配")
                counts["conflicts"] += 1
        rows.append({"row_number": index, "values": row, "requirement_id": requirement.id if requirement else None, "case_id": case.id if case else None, "errors": errors, "warnings": warnings, "status": "blocked" if errors else "ready"})
    source_columns = list(raw_rows[0].keys()) if raw_rows else []
    return {"filename": filename, "file_sha256": file_sha, "source_columns": source_columns, "row_count": len(rows), "counts": counts, "has_blocking_errors": any(row["errors"] for row in rows), "rows": rows}


def _event(db: Session, requirement_id: int, action: str, reviewer: str, changed: list[str], notes: str) -> None:
    db.add(models.BusinessRequirementReviewEvent(
        requirement_id=requirement_id, action=action, previous_state="unchanged",
        new_state="unchanged", changed_fields_json=json.dumps(changed, ensure_ascii=False),
        reviewer=reviewer or "导入待确认", notes=notes,
    ))


def execute_import(db: Session, filename: str, content: bytes, mapping: dict[str, str] | None = None) -> dict[str, Any]:
    preview = preview_import(db, filename, content, mapping)
    if preview["has_blocking_errors"]:
        raise ValueError("导入存在严重错误，请先修正Dry-run结果")
    created_requirements = created_links = created_events = 0
    try:
        for item in preview["rows"]:
            row = item["values"]
            requirement = _find_requirement(db, row["requirement_key"])
            if not requirement:
                project = None
                if row["project_name"]:
                    project = db.query(models.Project).filter_by(name=row["project_name"]).one_or_none()
                    if not project:
                        project = models.Project(name=row["project_name"], description="由真实Brief导入", status="active")
                        db.add(project)
                        db.flush()
                source = json.dumps({"requirement_key": row["requirement_key"], "brief_source": row["brief_source"], "url": row["brief_source"] if row["brief_source"].startswith(("http://", "https://")) else "", "source_file": filename, "source_file_sha256": preview["file_sha256"]}, ensure_ascii=False)
                requirement = models.BusinessRequirement(
                    project_id=project.id if project else None, title=row["title"],
                    brief_source=source, product_category=row["product_category"],
                    product_name=row["product_name"], channel=row["channel"],
                    content_purpose=row["content_purpose"], page_role=row["page_role"],
                    raw_requirement=row["raw_requirement"], request_text=row["raw_requirement"],
                    canvas_ratio=row["canvas_ratio"], business_priority=row["business_priority"],
                    reviewer=row["reviewer"], status="draft",
                )
                db.add(requirement)
                db.flush()
                _event(db, requirement.id, "spreadsheet_import_draft", row["reviewer"], ["brief_source"], f"来源文件SHA256：{preview['file_sha256']}")
                created_requirements += 1
                created_events += 1
            case, _ = _find_case(db, row)
            if case and row["relation_type"]:
                link = db.query(models.BusinessRequirementCaseLink).filter_by(
                    requirement_id=requirement.id, case_id=case.id,
                    relation_type=row["relation_type"],
                ).first()
                if not link:
                    link = models.BusinessRequirementCaseLink(
                        requirement_id=requirement.id, case_id=case.id,
                        relation_type=row["relation_type"], page_role=row["page_role"],
                        sequence_index=int(row["sequence_index"]) if row["sequence_index"] else None,
                        adoption_status=row["adoption_status"] or "pending",
                        adoption_reason=row["adoption_reason"], reviewer=row["reviewer"],
                        source_ref=f"spreadsheet:{preview['file_sha256']}:row:{item['row_number']}",
                        verification_status="pending",
                    )
                    db.add(link)
                    _event(db, requirement.id, "case_link_created", row["reviewer"], ["case_link"], f"Case {case.id}，关系 {row['relation_type']}")
                    created_links += 1
                    created_events += 1
        db.commit()
        return {"created_requirements": created_requirements, "created_links": created_links, "created_events": created_events, "idempotent": created_requirements == created_links == created_events == 0}
    except Exception:
        db.rollback()
        raise


def serialize_link(link: models.BusinessRequirementCaseLink) -> dict[str, Any]:
    return {column.name: getattr(link, column.name) for column in link.__table__.columns}


def _local_image_path(url: str | None) -> Path | None:
    if not url or not url.startswith("/uploads/"):
        return None
    return Path(__file__).resolve().parent.parent / "uploads" / url.removeprefix("/uploads/")


def _exact_case_sha(case: models.Case) -> str:
    image = case.image
    if not image:
        return ""
    path = _local_image_path(image.url)
    if path and path.is_file():
        digest = hashlib.sha256()
        with path.open("rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
        return digest.hexdigest()
    return str(image.original_sha256 or "").strip().lower()


def historical_requirements(db: Session) -> list[dict[str, Any]]:
    rows = db.query(models.BusinessRequirement).filter(
        models.BusinessRequirement.status == "confirmed",
        models.BusinessRequirement.brief_source != "",
        _qualified_final_output_exists(),
    ).order_by(models.BusinessRequirement.id).all()
    return [crud.serialize_business_requirement(row) for row in rows]


def _canonical_case(db: Session, cases: list[models.Case]) -> tuple[models.Case, str]:
    case_ids = [row.id for row in cases]
    blueprint_ids = {
        row[0] for row in db.query(models.LayoutBlueprint.case_id).filter(
            models.LayoutBlueprint.case_id.in_(case_ids),
            models.LayoutBlueprint.review_status == "verified",
        ).distinct().all()
    }
    context_ids = {
        row[0] for row in db.query(models.CaseBusinessContext.case_id).filter(
            models.CaseBusinessContext.case_id.in_(case_ids),
            models.CaseBusinessContext.confirmation_status == "verified",
        ).distinct().all()
    }
    canonical = min(
        cases,
        key=lambda row: (
            -(2 if row.id in blueprint_ids and row.id in context_ids else 1 if row.id in blueprint_ids else 0),
            row.id,
        ),
    )
    if canonical.id in blueprint_ids and canonical.id in context_ids:
        reason = "优先选择同时具有 verified Blueprint 和 verified BusinessContext 的Case"
    elif canonical.id in blueprint_ids:
        reason = "优先选择具有 verified Blueprint 的Case"
    else:
        reason = "同等条件下选择ID最小的Case"
    return canonical, reason


def historical_case_candidates(
    db: Session, requirement_id: int, search: str = "",
) -> dict[str, Any]:
    requirement = db.get(models.BusinessRequirement, requirement_id)
    if not _is_traceable_brief(requirement) or requirement.status != "confirmed":
        raise ValueError("仅支持10条已确认历史真实需求")
    query = db.query(models.Case).join(models.Image, models.Image.id == models.Case.image_id).filter(
        models.Image.source_type == "company_published",
        models.Case.product_category == requirement.product_category,
    )
    term = search.strip().lower()
    cases = query.order_by(models.Case.id).all()
    grouped: dict[str, list[models.Case]] = {}
    unavailable: list[int] = []
    for case in cases:
        exact_sha = _exact_case_sha(case)
        if not exact_sha:
            unavailable.append(case.id)
            exact_sha = f"unavailable:{case.id}"
        grouped.setdefault(exact_sha, []).append(case)
    cards = []
    for exact_sha, duplicates in grouped.items():
        if term and not any(
            term in str(row.id) or term in str(row.image.filename or "").lower()
            for row in duplicates
        ):
            continue
        canonical, reason = _canonical_case(db, duplicates)
        cards.append({
            "sha256": "" if exact_sha.startswith("unavailable:") else exact_sha,
            "canonical_case_id": canonical.id,
            "canonical_reason": reason,
            "duplicate_case_ids": [row.id for row in duplicates],
            "duplicate_count": len(duplicates),
            "name": canonical.name,
            "filename": canonical.image.filename,
            "image_url": canonical.image.url,
            "product_category": canonical.product_category,
            "page_role": canonical.page_role or "",
        })
    cards.sort(key=lambda item: item["canonical_case_id"])
    return {
        "requirement": crud.serialize_business_requirement(requirement),
        "candidate_count": len(cards),
        "unhashable_case_ids": unavailable,
        "candidates": cards,
        "final_output_state": historical_final_output_state(db, requirement_id),
    }


def historical_final_output_state(db: Session, requirement_id: int) -> dict[str, Any]:
    links = db.query(models.BusinessRequirementCaseLink).filter_by(
        requirement_id=requirement_id, relation_type="final_output",
    ).order_by(
        models.BusinessRequirementCaseLink.created_at,
        models.BusinessRequirementCaseLink.id,
    ).all()
    grouped: dict[str, list[dict[str, Any]]] = {}
    for link in links:
        case = db.get(models.Case, link.case_id)
        key = str(link.created_at or "unknown")
        grouped.setdefault(key, []).append({
            "link": serialize_link(link),
            "case_id": case.id,
            "name": case.name,
            "filename": case.image.filename if case.image else "",
            "image_url": case.image.url if case.image else "",
            "sha256": _exact_case_sha(case),
        })
    batches = []
    for index, (created_at, items) in enumerate(grouped.items()):
        batches.append({
            "batch_id": chr(ord("A") + index),
            "created_at": created_at,
            "item_count": len(items),
            "items": items,
        })
    current = [
        item for batch in batches for item in batch["items"]
        if item["link"].get("is_current", True)
        and item["link"]["verification_status"] == "verified"
        and item["link"]["adoption_status"] == "adopted"
    ]
    sequences = [item["link"]["sequence_index"] for item in current]
    has_conflict = len(current) > 0 and (
            len(sequences) != len(set(sequences))
            or sorted(sequences) != list(range(1, len(sequences) + 1))
        )
    return {
        "has_conflict": has_conflict,
        "current_count": len(current),
        "target_count": max((batch["item_count"] for batch in batches), default=0) if has_conflict else None,
        "batches": batches,
    }


def _suggest_page_role(
    db: Session,
    requirement: models.BusinessRequirement,
    case: models.Case,
    sequence_index: int,
    total: int,
) -> tuple[str, str]:
    context = db.query(models.CaseBusinessContext).filter_by(
        case_id=case.id, confirmation_status="verified",
    ).first()
    for value, source in (
        (getattr(context, "page_role", ""), "已确认业务上下文"),
        (case.page_role, "现有案例字段"),
        (requirement.page_role, "真实Brief已确认字段"),
    ):
        normalized = str(value or "").strip()
        if normalized in PAGE_ROLE_LABELS and normalized != "other":
            return normalized, source
    if sequence_index == 1:
        return "cover_hook", "图片顺序为第1张"
    if total > 1 and sequence_index == total:
        return "conclusion", "图片顺序为最后1张"
    return "other", "现有结构化证据不足，需人工查看图片"


def final_output_page_role_review(db: Session, requirement_id: int) -> dict[str, Any]:
    requirement = db.get(models.BusinessRequirement, requirement_id)
    if not requirement or requirement.status != "confirmed":
        raise ValueError("业务需求不存在")
    links = db.query(models.BusinessRequirementCaseLink).filter_by(
        requirement_id=requirement_id,
        relation_type="final_output",
        verification_status="verified",
        adoption_status="adopted",
        is_current=True,
    ).order_by(
        models.BusinessRequirementCaseLink.sequence_index,
        models.BusinessRequirementCaseLink.id,
    ).all()
    if not links:
        raise ValueError("该需求没有当前有效的已确认最终发布图片")
    expected_sequences = list(range(1, len(links) + 1))
    current_sequences = [link.sequence_index for link in links]
    sequence_needs_review = current_sequences != expected_sequences
    items = []
    for suggested_sequence, link in enumerate(links, 1):
        case = db.get(models.Case, link.case_id)
        if not case or not case.image:
            raise ValueError(f"关系{link.id}无法追溯到Case和图片")
        suggestion, basis = _suggest_page_role(
            db, requirement, case, int(link.sequence_index or 0), len(links),
        )
        items.append({
            "relation_id": link.id,
            "case_id": case.id,
            "filename": case.image.filename,
            "image_url": case.image.url,
            "sequence_index": link.sequence_index,
            "suggested_sequence_index": suggested_sequence,
            "current_page_role": link.page_role or "",
            "current_page_role_label": PAGE_ROLE_LABELS.get(link.page_role or "", link.page_role or "待确认"),
            "suggested_page_role": suggestion,
            "suggested_page_role_label": PAGE_ROLE_LABELS[suggestion],
            "suggestion_basis": basis,
        })
    return {
        "requirement": crud.serialize_business_requirement(requirement),
        "item_count": len(items),
        "needs_review": sequence_needs_review or any(
            not item["current_page_role"] or item["current_page_role"] == "other"
            for item in items
        ),
        "sequence_needs_review": sequence_needs_review,
        "sequence_issue": (
            f"当前顺序为{current_sequences}，必须修正为{expected_sequences}"
            if sequence_needs_review else ""
        ),
        "items": items,
    }


def _backup_sqlite_before_role_review(db: Session) -> str:
    database = db.get_bind().url.database
    if not database or database == ":memory:":
        return ""
    source = Path(database).resolve()
    if not source.is_file():
        return ""
    backup_dir = source.parent / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    destination = backup_dir / f"{source.stem}-before-page-role-review-{stamp}{source.suffix}"
    with sqlite3.connect(source) as source_db, sqlite3.connect(destination) as backup_db:
        source_db.backup(backup_db)
        if backup_db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("页面角色保存前数据库备份完整性检查失败")
    return str(destination)


def confirm_final_output_page_roles(
    db: Session,
    requirement_id: int,
    items: list[dict[str, Any]],
    reviewer: str,
    confirmation: bool,
    notes: str = "",
    correction_reason: str = "",
) -> dict[str, Any]:
    requirement = db.get(models.BusinessRequirement, requirement_id)
    if not requirement or requirement.status != "confirmed":
        raise ValueError("业务需求不存在")
    reviewer = reviewer.strip()
    if not reviewer:
        raise ValueError("审核人不能为空")
    if not confirmation:
        raise ValueError("必须勾选已核对图片内容与真实Brief")
    active = db.query(models.BusinessRequirementCaseLink).filter_by(
        requirement_id=requirement_id,
        relation_type="final_output",
        verification_status="verified",
        adoption_status="adopted",
        is_current=True,
    ).order_by(models.BusinessRequirementCaseLink.sequence_index).all()
    active_by_id = {row.id: row for row in active}
    submitted_ids = [int(item.get("relation_id") or 0) for item in items]
    if len(submitted_ids) != len(set(submitted_ids)) or set(submitted_ids) != set(active_by_id):
        raise ValueError("必须且只能提交该需求全部当前有效最终图片")
    submitted_sequences = [int(item.get("sequence_index") or 0) for item in items]
    if sorted(submitted_sequences) != list(range(1, len(active) + 1)):
        raise ValueError("图片顺序必须从1开始、连续且唯一")
    sequence_changed = any(
        active_by_id[int(item["relation_id"])].sequence_index != int(item["sequence_index"])
        for item in items
    )
    correction_reason = correction_reason.strip()
    if sequence_changed and not correction_reason:
        raise ValueError("修正图片顺序时必须填写修正原因")
    roles: list[str] = []
    for item in items:
        role = str(item.get("page_role") or "").strip()
        if role not in PAGE_ROLE_LABELS:
            raise ValueError(f"关系{item.get('relation_id')}缺少合法页面角色")
        if role == "other" and not str(item.get("other_reason") or "").strip():
            raise ValueError("选择其他时必须填写说明")
        roles.append(role)
    if len(items) > 1 and all(role == "other" for role in roles):
        raise ValueError("多图项目不能全部选择其他")
    unchanged = all(
        active_by_id[int(item["relation_id"])].page_role == str(item["page_role"]).strip()
        and active_by_id[int(item["relation_id"])].sequence_index == int(item["sequence_index"])
        and active_by_id[int(item["relation_id"])].reviewer == reviewer
        for item in items
    )
    if unchanged:
        return {
            "updated": 0, "events": 0, "idempotent": True,
            "backup_path": "", "links": [serialize_link(row) for row in active],
        }
    backup_path = _backup_sqlite_before_role_review(db)
    now = dt.datetime.utcnow()
    updated = events = 0
    try:
        for item in items:
            row = active_by_id[int(item["relation_id"])]
            new_role = str(item["page_role"]).strip()
            new_sequence = int(item["sequence_index"])
            if (
                row.page_role == new_role
                and row.sequence_index == new_sequence
                and row.reviewer == reviewer
            ):
                continue
            previous_role = row.page_role or ""
            previous_sequence = row.sequence_index
            changed_fields = []
            if previous_role != new_role:
                changed_fields.append("page_role")
            if previous_sequence != new_sequence:
                changed_fields.append("sequence_index")
            row.page_role = new_role
            row.sequence_index = new_sequence
            row.reviewer = reviewer
            row.updated_at = now
            _event(
                db, requirement_id,
                "final_output_sequence_and_page_role_confirmed" if sequence_changed
                else "final_output_page_role_confirmed",
                reviewer, changed_fields,
                json.dumps({
                    "relation_id": row.id,
                    "previous_sequence_index": previous_sequence,
                    "new_sequence_index": new_sequence,
                    "previous_page_role": previous_role,
                    "new_page_role": new_role,
                    "other_reason": str(item.get("other_reason") or "").strip(),
                    "correction_reason": correction_reason,
                    "reviewed_at": now.isoformat(),
                    "notes": notes.strip(),
                }, ensure_ascii=False),
            )
            updated += 1
            events += 1
        db.commit()
        return {
            "updated": updated, "events": events, "idempotent": False,
            "backup_path": backup_path,
            "links": [serialize_link(row) for row in active],
        }
    except Exception:
        db.rollback()
        raise


def _validate_final_output_items(
    db: Session, requirement: models.BusinessRequirement,
    items: list[dict[str, Any]], *, exact_count: int | None = None,
) -> list[tuple[dict[str, Any], models.Case]]:
    if exact_count is not None and len(items) != exact_count:
        raise ValueError(f"必须恰好选择{exact_count}张最终发布图片")
    case_ids = [int(item.get("case_id") or 0) for item in items]
    if len(case_ids) != len(set(case_ids)) or any(case_id <= 0 for case_id in case_ids):
        raise ValueError("提交中存在重复或无效Case")
    sequences = [item.get("sequence_index") for item in items]
    if any(not isinstance(value, int) for value in sequences):
        raise ValueError("每张图片必须填写合法顺序")
    if sorted(sequences) != list(range(1, len(items) + 1)):
        raise ValueError("图片顺序必须连续且唯一")
    validated = []
    selected_roles: list[str] = []
    for item, case_id in zip(items, case_ids):
        case = db.get(models.Case, case_id)
        if not case or not case.image or case.image.source_type != "company_published":
            raise ValueError(f"Case {case_id}不是公司已发布素材")
        if case.product_category != requirement.product_category:
            raise ValueError(f"Case {case_id}与需求产品品类不一致")
        page_role = str(item.get("page_role") or "").strip()
        if page_role not in PAGE_ROLES:
            raise ValueError(f"Case {case_id}缺少合法页面角色")
        if page_role == "other" and not str(item.get("other_reason") or "").strip():
            raise ValueError(f"Case {case_id}选择其他时必须填写说明")
        selected_roles.append(page_role)
        validated.append((item, case))
    if len(selected_roles) > 1 and all(role == "other" for role in selected_roles):
        raise ValueError("多图项目不能全部选择其他")
    return validated


def link_historical_final_outputs(
    db: Session, requirement_id: int, items: list[dict[str, Any]], reviewer: str,
    confirmation: bool, over_ten_confirmed: bool = False,
) -> dict[str, Any]:
    requirement = db.get(models.BusinessRequirement, requirement_id)
    if not _is_traceable_brief(requirement) or requirement.status != "confirmed":
        raise ValueError("仅支持10条已确认历史真实需求")
    reviewer = reviewer.strip()
    if not confirmation:
        raise ValueError("必须勾选最终发布稿确认声明")
    if not reviewer:
        raise ValueError("必须填写审核人")
    if not items or len(items) > 20:
        raise ValueError("每个需求请选择1至20张最终发布图片")
    if len(items) > 10 and not over_ten_confirmed:
        raise ValueError("选择超过10张图片，必须完成二次确认")
    validated = _validate_final_output_items(db, requirement, items)
    case_ids = [case.id for _, case in validated]
    active = db.query(models.BusinessRequirementCaseLink).filter_by(
        requirement_id=requirement_id, relation_type="final_output", is_current=True,
        verification_status="verified", adoption_status="adopted",
    ).all()
    if active:
        active_by_case = {row.case_id: row for row in active}
        unchanged = len(active) == len(items) and all(
            case_id in active_by_case
            and active_by_case[case_id].page_role == str(item.get("page_role") or "").strip()
            and active_by_case[case_id].sequence_index == item.get("sequence_index")
            and active_by_case[case_id].adoption_reason == str(item.get("adoption_reason") or "").strip()
            and active_by_case[case_id].reviewer == reviewer
            for item, case_id in zip(items, case_ids)
        )
        if unchanged:
            return {"created": 0, "updated": 0, "events": 0, "idempotent": True,
                    "project_id": requirement.project_id,
                    "links": [serialize_link(row) for row in active]}
        raise ValueError("该需求已有最终发布图片，本次操作将替换现有结果，请进入替换预览并二次确认")
    now = dt.datetime.utcnow()
    created = updated = events = 0
    try:
        candidate_data = historical_case_candidates(db, requirement_id)
        candidate_by_id = {item["canonical_case_id"]: item for item in candidate_data["candidates"]}
        for (item, case), case_id in zip(validated, case_ids):
            card = candidate_by_id.get(case_id)
            if not case or not card:
                raise ValueError(f"Case {case_id}不是当前需求的规范候选Case")
            if not case.image or case.image.source_type != "company_published":
                raise ValueError(f"Case {case_id}不是公司成品")
            if case.product_category != requirement.product_category:
                raise ValueError(f"Case {case_id}与需求产品品类不一致")
            page_role = str(item.get("page_role") or "").strip()
            sequence_index = item.get("sequence_index")
            if not page_role or not isinstance(sequence_index, int) or sequence_index < 1:
                raise ValueError(f"Case {case_id}缺少合法页面角色或图片顺序")
            adoption_reason = str(item.get("adoption_reason") or "").strip()
            existing = db.query(models.BusinessRequirementCaseLink).filter_by(
                requirement_id=requirement_id, case_id=case_id, relation_type="final_output",
            ).first()
            canonical_note = (
                f"精确SHA重复Case：{card['duplicate_case_ids']}；规范Case {case_id}；"
                f"选择依据：{card['canonical_reason']}"
            )
            if existing:
                unchanged = (
                    existing.page_role == page_role
                    and existing.sequence_index == sequence_index
                    and existing.adoption_status == "adopted"
                    and existing.adoption_reason == adoption_reason
                    and existing.reviewer == reviewer
                    and existing.source_ref == "manual_visual_brief_linking"
                    and existing.verification_status == "verified"
                )
                if unchanged:
                    continue
                previous = json.dumps(serialize_link(existing), ensure_ascii=False, default=str)
                existing.page_role = page_role
                existing.sequence_index = sequence_index
                existing.adoption_status = "adopted"
                existing.adoption_reason = adoption_reason
                existing.reviewer = reviewer
                existing.source_ref = "manual_visual_brief_linking"
                existing.verification_status = "verified"
                existing.verified_at = now
                existing.is_current = True
                existing.invalidated_at = None
                existing.invalidation_reason = ""
                _event(db, requirement_id, "final_output_visual_link_updated", reviewer,
                       ["page_role", "sequence_index", "adoption_reason"], f"{canonical_note}；前一状态：{previous}")
                updated += 1
                events += 1
            else:
                db.add(models.BusinessRequirementCaseLink(
                    requirement_id=requirement_id, case_id=case_id,
                    relation_type="final_output", page_role=page_role,
                    sequence_index=sequence_index, adoption_status="adopted",
                    adoption_reason=adoption_reason, reviewer=reviewer,
                    source_ref="manual_visual_brief_linking",
                    verification_status="verified", verified_at=now,
                    is_current=True,
                ))
                _event(db, requirement_id, "final_output_visual_link_verified", reviewer,
                       ["case_link", "verification_status"], canonical_note)
                created += 1
                events += 1
        db.commit()
        return {
            "created": created, "updated": updated, "events": events,
            "idempotent": created == updated == events == 0,
            "project_id": requirement.project_id,
            "links": [serialize_link(row) for row in db.query(models.BusinessRequirementCaseLink).filter_by(
                requirement_id=requirement_id, relation_type="final_output",
            ).order_by(models.BusinessRequirementCaseLink.sequence_index, models.BusinessRequirementCaseLink.id).all()],
        }
    except Exception:
        db.rollback()
        raise


def replace_historical_final_outputs(
    db: Session, requirement_id: int, items: list[dict[str, Any]], reviewer: str,
    replacement_reason: str, confirmation: bool,
) -> dict[str, Any]:
    requirement = db.get(models.BusinessRequirement, requirement_id)
    if not _is_traceable_brief(requirement) or requirement.status != "confirmed":
        raise ValueError("仅支持10条已确认历史真实需求")
    reviewer = reviewer.strip()
    replacement_reason = replacement_reason.strip()
    if not confirmation:
        raise ValueError("必须确认所选图片是该Brief真实最终发布图片")
    if not reviewer:
        raise ValueError("必须填写审核人")
    if not replacement_reason:
        raise ValueError("必须填写替换原因")
    state = historical_final_output_state(db, requirement_id)
    validated = _validate_final_output_items(
        db, requirement, items,
        exact_count=state["target_count"] if state["has_conflict"] else None,
    )
    desired_count = len(validated)
    selected_ids = [case.id for _, case in validated]
    all_links = db.query(models.BusinessRequirementCaseLink).filter_by(
        requirement_id=requirement_id, relation_type="final_output",
    ).order_by(models.BusinessRequirementCaseLink.id).all()
    by_case = {row.case_id: row for row in all_links}
    current = [row for row in all_links if row.is_current and row.verification_status == "verified" and row.adoption_status == "adopted"]
    current_by_case = {row.case_id: row for row in current}
    exact = len(current) == desired_count and set(current_by_case) == set(selected_ids) and all(
        current_by_case[case.id].sequence_index == item["sequence_index"]
        and current_by_case[case.id].page_role == str(item["page_role"]).strip()
        and current_by_case[case.id].reviewer == reviewer
        for item, case in validated
    )
    if exact:
        return {"created": 0, "updated": 0, "invalidated": 0, "events": 0,
                "idempotent": True, "project_id": requirement.project_id,
                "links": [serialize_link(row) for row in current]}
    now = dt.datetime.utcnow()
    previous_snapshot = [serialize_link(row) for row in all_links]
    created = updated = invalidated = 0
    try:
        for row in current:
            if row.case_id not in selected_ids:
                row.is_current = False
                row.adoption_status = "not_adopted"
                row.invalidated_at = now
                row.invalidation_reason = replacement_reason
                invalidated += 1
        for item, case in validated:
            row = by_case.get(case.id)
            if row is None:
                row = models.BusinessRequirementCaseLink(
                    requirement_id=requirement_id, case_id=case.id,
                    relation_type="final_output", source_ref="manual_visual_brief_linking",
                )
                db.add(row)
                by_case[case.id] = row
                created += 1
            changed = (
                not row.is_current or row.page_role != str(item["page_role"]).strip()
                or row.sequence_index != item["sequence_index"]
                or row.adoption_status != "adopted" or row.verification_status != "verified"
                or row.reviewer != reviewer
            )
            row.page_role = str(item["page_role"]).strip()
            row.sequence_index = item["sequence_index"]
            row.adoption_status = "adopted"
            row.adoption_reason = str(item.get("adoption_reason") or "").strip()
            row.reviewer = reviewer
            row.source_ref = "manual_visual_brief_linking"
            row.verification_status = "verified"
            row.verified_at = now
            row.is_current = True
            row.invalidated_at = None
            row.invalidation_reason = ""
            if changed and row.id is not None:
                updated += 1
        db.flush()
        new_links = db.query(models.BusinessRequirementCaseLink).filter_by(
            requirement_id=requirement_id, relation_type="final_output", is_current=True,
            verification_status="verified", adoption_status="adopted",
        ).order_by(models.BusinessRequirementCaseLink.sequence_index).all()
        if len(new_links) != desired_count or [row.sequence_index for row in new_links] != list(range(1, desired_count + 1)):
            raise ValueError("替换后的当前有效关系未形成唯一连续顺序")
        _event(
            db, requirement_id, "final_output_selection_replaced", reviewer,
            ["is_current", "invalidated_at", "invalidation_reason", "sequence_index", "page_role"],
            json.dumps({
                "reason": replacement_reason,
                "previous_links": previous_snapshot,
                "selected_relation_ids": [row.id for row in new_links],
                "selected_case_ids": [row.case_id for row in new_links],
                "invalidated_relation_ids": [row.id for row in all_links if not row.is_current],
            }, ensure_ascii=False, default=str),
        )
        db.commit()
        return {"created": created, "updated": updated, "invalidated": invalidated,
                "events": 1, "idempotent": False, "project_id": requirement.project_id,
                "links": [serialize_link(row) for row in new_links]}
    except Exception:
        db.rollback()
        raise


def create_link(db: Session, requirement_id: int, case_id: int, values: dict[str, Any]) -> models.BusinessRequirementCaseLink:
    requirement = db.get(models.BusinessRequirement, requirement_id)
    case = db.get(models.Case, case_id)
    if not requirement or not case:
        raise ValueError("需求或案例不存在")
    relation_type = str(values.get("relation_type") or "")
    if relation_type not in RELATION_TYPES:
        raise ValueError("relation_type不合法")
    if relation_type == "final_output" and case.image.source_type != "company_published":
        raise ValueError("最终发布图片必须为company_published")
    existing = db.query(models.BusinessRequirementCaseLink).filter_by(
        requirement_id=requirement_id, case_id=case_id, relation_type=relation_type
    ).first()
    if existing:
        return existing
    link = models.BusinessRequirementCaseLink(
        requirement_id=requirement_id, case_id=case_id, relation_type=relation_type,
        page_role=str(values.get("page_role") or case.page_role or ""),
        sequence_index=values.get("sequence_index"), adoption_status=str(values.get("adoption_status") or "pending"),
        adoption_reason=str(values.get("adoption_reason") or ""), reviewer=str(values.get("reviewer") or ""),
        source_ref=str(values.get("source_ref") or "manual"), verification_status="pending",
    )
    db.add(link)
    db.flush()
    _event(db, requirement_id, "case_link_created", link.reviewer, ["case_link"], f"Case {case_id}，关系 {relation_type}")
    db.commit()
    db.refresh(link)
    return link


def verify_link(db: Session, link: models.BusinessRequirementCaseLink, values: dict[str, Any]) -> models.BusinessRequirementCaseLink:
    case = db.get(models.Case, link.case_id)
    reviewer = str(values.get("reviewer") or "").strip()
    confirmations = values.get("confirmations") or {}
    required_checks = {"brief_image_match", "page_role", "sequence", "adoption_status", "adoption_reason"}
    if not reviewer or not required_checks.issubset({key for key, value in confirmations.items() if value}):
        raise ValueError("必须完成人工对应、页面角色、顺序、采用状态和采用原因确认")
    page_role = str(values.get("page_role") or link.page_role or "").strip()
    sequence_index = values.get("sequence_index", link.sequence_index)
    adoption_status = str(values.get("adoption_status") or link.adoption_status or "").strip()
    adoption_reason = str(values.get("adoption_reason") or link.adoption_reason or "").strip()
    if not page_role or sequence_index is None or not adoption_status or not adoption_reason:
        raise ValueError("关系字段仍不完整")
    if page_role not in PAGE_ROLES:
        raise ValueError("页面角色不合法")
    if page_role == "other" and not str(values.get("other_reason") or "").strip():
        raise ValueError("选择其他时必须填写说明")
    if link.relation_type == "final_output" and case.image.source_type != "company_published":
        raise ValueError("最终发布图片必须为company_published")
    if link.relation_type == "final_output" and page_role == "other":
        other_current = db.query(models.BusinessRequirementCaseLink).filter(
            models.BusinessRequirementCaseLink.requirement_id == link.requirement_id,
            models.BusinessRequirementCaseLink.relation_type == "final_output",
            models.BusinessRequirementCaseLink.id != link.id,
            models.BusinessRequirementCaseLink.is_current.is_(True),
            models.BusinessRequirementCaseLink.verification_status == "verified",
            models.BusinessRequirementCaseLink.adoption_status == "adopted",
        ).all()
        if other_current and all(row.page_role == "other" for row in other_current):
            raise ValueError("多图项目不能全部选择其他")
    if (
        link.verification_status == "verified"
        and link.reviewer == reviewer
        and link.page_role == page_role
        and link.sequence_index == sequence_index
        and link.adoption_status == adoption_status
        and link.adoption_reason == adoption_reason
    ):
        return link
    previous = link.verification_status
    link.page_role = page_role
    link.sequence_index = sequence_index
    link.adoption_status = adoption_status
    link.adoption_reason = adoption_reason
    link.reviewer = reviewer
    link.verification_status = "verified"
    link.verified_at = dt.datetime.utcnow()
    _event(db, link.requirement_id, "case_link_verified", reviewer, ["verification_status", "page_role", "sequence_index", "adoption_status", "adoption_reason"], f"{previous} → verified，Case {link.case_id}")
    db.commit()
    db.refresh(link)
    return link


def project_knowledge(db: Session, project_id: int) -> dict[str, Any]:
    project = db.get(models.Project, project_id)
    if not project:
        raise ValueError("项目不存在")
    traceable_requirements = db.query(models.BusinessRequirement).filter(
        models.BusinessRequirement.project_id == project_id,
        models.BusinessRequirement.brief_source != "",
    ).order_by(models.BusinessRequirement.id).all()
    traceable_ids = [row.id for row in traceable_requirements]
    qualified_ids = {
        row[0] for row in db.query(models.BusinessRequirement.id).filter(
        models.BusinessRequirement.id.in_(traceable_ids),
        _qualified_final_output_exists(),
    ).all()
    }
    requirements = [row for row in traceable_requirements if row.id in qualified_ids]
    if not requirements:
        requirements = traceable_requirements
    requirement_ids = [row.id for row in requirements]
    links = db.query(models.BusinessRequirementCaseLink).filter(
        models.BusinessRequirementCaseLink.requirement_id.in_(requirement_ids),
        models.BusinessRequirementCaseLink.verification_status == "verified",
        models.BusinessRequirementCaseLink.is_current.is_(True),
    ).order_by(models.BusinessRequirementCaseLink.sequence_index, models.BusinessRequirementCaseLink.id).all()
    case_ids = list({row.case_id for row in links})
    case_map = {
        row.id: row for row in db.query(models.Case).options(
            joinedload(models.Case.image),
            selectinload(models.Case.tags),
        ).filter(models.Case.id.in_(case_ids)).all()
    }
    blueprints = {}
    for row in db.query(models.LayoutBlueprint).filter(
        models.LayoutBlueprint.case_id.in_(case_ids),
        models.LayoutBlueprint.review_status == "verified",
    ).order_by(models.LayoutBlueprint.case_id, models.LayoutBlueprint.version.desc(), models.LayoutBlueprint.id.desc()).all():
        blueprints.setdefault(row.case_id, row)
    contexts = {
        row.case_id: row for row in db.query(models.CaseBusinessContext).filter(
            models.CaseBusinessContext.case_id.in_(case_ids),
            models.CaseBusinessContext.confirmation_status == "verified",
        ).all()
    }
    reviews = {}
    for row in db.query(models.CaseReview).filter(
        models.CaseReview.case_id.in_(case_ids),
    ).order_by(models.CaseReview.case_id, models.CaseReview.id.desc()).all():
        reviews.setdefault(row.case_id, row)
    cases = []
    for link in links:
        case = case_map[link.case_id]
        blueprint = blueprints.get(case.id)
        context = contexts.get(case.id)
        review = reviews.get(case.id)
        case_data = {
            "id": case.id,
            "name": case.name,
            "product_category": case.product_category,
            "content_purpose": case.content_purpose,
            "page_role": case.page_role,
            "brief_ref": case.brief_ref,
        }
        case_data["image"] = {
            "id": case.image.id,
            "url": case.image.url,
            "filename": case.image.filename,
            "source_type": case.image.source_type,
            "original_sha256": case.image.original_sha256,
        } if case.image else None
        case_data["tags"] = [{"id": tag.id, "name": tag.name, "category": tag.category} for tag in case.tags]
        cases.append({"link": serialize_link(link), "case": case_data, "blueprint": {"id": blueprint.id, "version": blueprint.version, "reading_flow": blueprint.reading_flow, "information_density": blueprint.information_density, "module_count": blueprint.module_count} if blueprint else None, "context": {"content_purpose": context.content_purpose, "channel": context.channel, "page_role": context.page_role, "evidence_strength": context.evidence_strength, "reviewer": context.reviewer} if context else None, "keep_methods": _json(review.keep_reasons, []) if review else [], "avoid_issues": _json(review.avoid_reasons, []) if review else []})
    published = [
        row for row in cases
        if row["link"]["relation_type"] == "final_output"
        and row["link"]["adoption_status"] == "adopted"
    ]
    return {
        "project": {"id": project.id, "name": project.name, "description": project.description},
        "requirements": [crud.serialize_business_requirement(row) for row in requirements],
        "published_cases": published,
        "case_relations": cases,
    }


def knowledge_markdown(data: dict[str, Any]) -> str:
    project = data["project"]
    lines = ["---", f"项目ID: {project['id']}", f"项目名称: {json.dumps(project['name'], ensure_ascii=False)}", f"需求ID: {json.dumps([row['id'] for row in data['requirements']], ensure_ascii=False)}", f"案例ID: {json.dumps([row['case']['id'] for row in data['published_cases']], ensure_ascii=False)}", "---", "", f"# {project['name']}", "", "## 真实业务需求"]
    for requirement in data["requirements"]:
        lines += [f"### {requirement['title']}", requirement.get("raw_requirement") or "待补充", f"- 产品：{requirement.get('product_name') or '待补充'}", f"- 渠道：{requirement.get('channel') or '待补充'}", f"- 内容用途：{requirement.get('content_purpose') or '待补充'}", ""]
    lines.append("## 最终发布图片")
    for row in data["published_cases"]:
        case, link = row["case"], row["link"]
        role_label = PAGE_ROLE_LABELS.get(link["page_role"] or "", link["page_role"] or "待补充")
        lines += [f"### {link['sequence_index']}. {case['name']}", f"![{case['name']}]({case['image']['url']})" if case.get("image") else "图片：待补充", f"- Case ID：{case['id']}", f"- 页面角色：{role_label}", f"- 采用原因：{link['adoption_reason'] or '待补充'}", f"- 审核人：{link['reviewer'] or '待补充'}", f"- 蓝图：{json.dumps(row['blueprint'], ensure_ascii=False) if row['blueprint'] else '待补充'}", f"- 业务上下文：{json.dumps(row['context'], ensure_ascii=False) if row['context'] else '待补充'}", f"- 可保留方法：{'、'.join(row['keep_methods']) if row['keep_methods'] else '待补充'}", f"- 应避免问题：{'、'.join(row['avoid_issues']) if row['avoid_issues'] else '待补充'}", ""]
    lines.append("## 参考与修改关系")
    other_relations = [row for row in data.get("case_relations", []) if row["link"]["relation_type"] != "final_output"]
    if not other_relations:
        lines.append("待补充")
    for row in other_relations:
        lines.append(f"- {row['link']['relation_type']}：Case {row['case']['id']}，{row['link']['adoption_reason'] or '待补充'}")
    return "\n".join(lines)
