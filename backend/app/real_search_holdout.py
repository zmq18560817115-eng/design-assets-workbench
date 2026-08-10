"""Single-use, case-only Holdout execution for real search acceptance."""
from __future__ import annotations

import datetime as dt
import json
from typing import Any

from sqlalchemy.orm import Session

from . import calibration_ranking_v2 as ranking_v2
from . import crud, layout_search, models, real_search_acceptance


DATASET_VERSION = real_search_acceptance.DATASET_VERSION
HOLDOUT_IDS = real_search_acceptance.HOLDOUT_IDS
SCORING_VERSION = ranking_v2.SCORING_VERSION
PATTERN_PAUSE_REASON = "现有公司素材尚不能形成满足结构门禁的多品测评模式。"


class HoldoutExecutionError(ValueError):
    pass


def _loads(value: str | None, default: Any) -> Any:
    try:
        return json.loads(value or "")
    except (TypeError, ValueError, json.JSONDecodeError):
        return default


def _dataset_and_members(db: Session) -> tuple[models.LayoutSearchDataset, list[models.LayoutSearchDatasetRequirement]]:
    dataset = db.query(models.LayoutSearchDataset).filter_by(
        dataset_version=DATASET_VERSION
    ).one_or_none()
    if not dataset:
        raise HoldoutExecutionError("真实检索验收数据集不存在")
    members = (
        db.query(models.LayoutSearchDatasetRequirement)
        .filter_by(dataset_id=dataset.id, dataset_split="holdout")
        .order_by(models.LayoutSearchDatasetRequirement.requirement_id)
        .all()
    )
    if tuple(row.requirement_id for row in members) != HOLDOUT_IDS:
        raise HoldoutExecutionError("Holdout需求范围不是固定的2、7、8")
    return dataset, members


def preview(db: Session) -> dict[str, Any]:
    dataset, members = _dataset_and_members(db)
    checks = real_search_acceptance.prerequisites(db)
    calibration_frozen = db.query(models.LayoutSearchGroundTruth).filter(
        models.LayoutSearchGroundTruth.dataset_version == DATASET_VERSION,
        models.LayoutSearchGroundTruth.dataset_split == "calibration",
        models.LayoutSearchGroundTruth.frozen_at.is_not(None),
    ).count()
    gates = {
        **checks["gates"],
        "dataset_frozen": dataset.frozen_at is not None,
        "calibration_answers_frozen": calibration_frozen == 46,
        "holdout_not_executed": all(
            not row.holdout_executed and row.search_run_id is None for row in members
        ),
        "holdout_not_read": all(not row.holdout_read for row in members),
    }
    return {
        "mode": "dry-run",
        "dataset_version": DATASET_VERSION,
        "scoring_version": SCORING_VERSION,
        "holdout_requirement_ids": list(HOLDOUT_IDS),
        "searchable_case_count": checks["searchable_company_case_count"],
        "pattern_search_enabled": False,
        "pattern_pause_reason": PATTERN_PAUSE_REASON,
        "gates": gates,
        "will_create_runs": 3 if all(gates.values()) else 0,
    }


def _base_case_snapshot(
    db: Session,
    requirement: models.BusinessRequirement,
    allowed_case_ids: set[int],
) -> dict[str, Any]:
    cases: list[dict[str, Any]] = []
    excluded: list[dict[str, Any]] = []
    for case, blueprint, verified in layout_search._latest_case_blueprints(
        db, False, allowed_case_ids=allowed_case_ids
    ):
        if not ranking_v2._same_category(requirement, case):
            continue
        item, forbidden = layout_search._score_candidate(
            requirement,
            result_type="case",
            source=case,
            blueprint=blueprint,
            verified=verified,
            reference_blueprint=None,
            related_pattern_ids=[],
        )
        if forbidden:
            excluded.append({
                **item,
                "exclusion_reason": "触犯需求禁止项",
                "forbidden_hits": forbidden,
            })
        else:
            cases.append(item)
    cases.sort(key=lambda row: (-float(row["total_score"]), int(row["id"])))
    for rank, row in enumerate(cases, 1):
        row["rank"] = rank
    return {
        "cases": cases,
        "patterns": [],
        "external_references": [],
        "excluded_results": excluded,
        "constraints_applied": {
            "strict_product_category": True,
            "forbidden_modules_excluded": True,
            "allowed_case_ids_frozen": sorted(allowed_case_ids),
            "pattern_search_enabled": False,
        },
    }


def _holdout_snapshot(
    db: Session,
    requirement: models.BusinessRequirement,
    allowed_case_ids: set[int],
) -> dict[str, Any]:
    result = ranking_v2.rerank_snapshot(
        db,
        requirement,
        _base_case_snapshot(db, requirement, allowed_case_ids),
        known_labels=set(),
    )
    result["cases"] = result.get("cases", [])[:10]
    for item in result["cases"]:
        item.pop("label_status", None)
    result["patterns"] = []
    result["pattern_search_enabled"] = False
    result["pattern_pause_reason"] = PATTERN_PAUSE_REASON
    result["scoring_version"] = SCORING_VERSION
    return result


def execute_once(db: Session, *, code_commit: str, actor: str) -> dict[str, Any]:
    code_commit = code_commit.strip()
    actor = actor.strip()
    if not code_commit or not actor:
        raise HoldoutExecutionError("代码提交和执行人不能为空")
    dry_run = preview(db)
    failed = [key for key, passed in dry_run["gates"].items() if not passed]
    if failed:
        raise HoldoutExecutionError("Holdout运行门禁未通过: " + ", ".join(failed))
    dataset, members = _dataset_and_members(db)
    allowed_case_ids = set(real_search_acceptance.prerequisites(db)["searchable_case_ids"])
    run_at = dt.datetime.now(dt.UTC).replace(tzinfo=None)
    ranking_parameters = {
        "base_weights": dict(layout_search.WEIGHTS),
        "strict_product_category": True,
        "forbidden_modules_excluded": True,
        "case_limit": 10,
        "pattern_limit": 0,
        "reference_image_analysis": False,
        "candidate_scope": "verified_company_cases_with_verified_business_context",
    }
    try:
        for member in members:
            requirement = db.get(models.BusinessRequirement, member.requirement_id)
            if not requirement or requirement.status != "confirmed":
                raise HoldoutExecutionError(f"需求{member.requirement_id}不是confirmed")
            snapshot = _holdout_snapshot(db, requirement, allowed_case_ids)
            query_snapshot = crud.serialize_business_requirement(requirement)
            query_snapshot["holdout_freeze"] = {
                "dataset_version": DATASET_VERSION,
                "holdout_requirement_ids": list(HOLDOUT_IDS),
                "searchable_case_ids": sorted(allowed_case_ids),
                "ranking_parameters": ranking_parameters,
                "scoring_version": SCORING_VERSION,
                "code_commit": code_commit,
                "run_at": run_at.isoformat(),
                "actor": actor,
                "immutable": True,
            }
            run = models.LayoutSearchRun(
                requirement_id=requirement.id,
                query_snapshot_json=json.dumps(query_snapshot, ensure_ascii=False, default=str),
                result_snapshot_json=json.dumps(snapshot, ensure_ascii=False, default=str),
                scoring_version=SCORING_VERSION,
                reference_analysis_id=None,
                elapsed_ms=0,
            )
            db.add(run)
            db.flush()
            member.search_run_id = run.id
            member.holdout_executed = True
        dataset.search_version = SCORING_VERSION
        dataset.scoring_version = SCORING_VERSION
        dataset.last_run_at = run_at
        if PATTERN_PAUSE_REASON not in (dataset.description or ""):
            dataset.description = (dataset.description or "").rstrip() + " " + PATTERN_PAUSE_REASON
        db.commit()
    except Exception:
        db.rollback()
        raise
    return detail(db, mark_read=False)


def _public_case(db: Session, item: dict[str, Any]) -> dict[str, Any]:
    case = db.get(models.Case, int(item["id"]))
    context = db.query(models.CaseBusinessContext).filter_by(case_id=case.id).one_or_none()
    return {
        "id": case.id,
        "name": case.name,
        "rank": int(item["rank"]),
        "image_url": case.image.url if case.image else "",
        "product_category": case.product_category or "",
        "content_purpose": context.content_purpose if context else "",
        "page_role": context.page_role if context else "",
        "match_reasons": list(item.get("match_reasons") or []),
        "deduction_reasons": list(item.get("deduction_reasons") or []),
    }


def detail(db: Session, *, mark_read: bool) -> dict[str, Any]:
    dataset, members = _dataset_and_members(db)
    if not all(row.holdout_executed and row.search_run_id for row in members):
        raise HoldoutExecutionError("Holdout尚未完成单次正式运行")
    if mark_read and not all(row.holdout_read for row in members):
        for member in members:
            member.holdout_read = True
        db.commit()
    tasks = []
    for member in members:
        requirement = db.get(models.BusinessRequirement, member.requirement_id)
        run = db.get(models.LayoutSearchRun, member.search_run_id)
        snapshot = _loads(run.result_snapshot_json, {})
        feedback = db.query(models.LayoutSearchFeedback).filter_by(
            search_run_id=run.id
        ).order_by(models.LayoutSearchFeedback.id).all()
        tasks.append({
            "requirement": {
                "id": requirement.id,
                "title": requirement.title,
                "raw_requirement": requirement.raw_requirement,
                "product_category": requirement.product_category,
                "content_purpose": requirement.content_purpose,
                "page_role": requirement.page_role,
                "required_modules_json": _loads(requirement.required_modules_json, []),
                "forbidden_modules_json": _loads(requirement.forbidden_modules_json, []),
            },
            "search_run_id": run.id,
            "cases": [_public_case(db, item) for item in snapshot.get("cases", [])],
            "feedback_count": len(feedback),
        })
    return {
        "dataset_version": DATASET_VERSION,
        "name": "真实公司案例Holdout盲测",
        "scoring_version": SCORING_VERSION,
        "holdout_executed": True,
        "holdout_read": all(row.holdout_read for row in members),
        "pattern_search_enabled": False,
        "pattern_pause_reason": PATTERN_PAUSE_REASON,
        "human_answer_count": sum(item["feedback_count"] for item in tasks),
        "tasks": tasks,
    }


def submit_feedback(
    db: Session,
    *,
    reviewer: str,
    decisions: list[dict[str, Any]],
) -> dict[str, Any]:
    reviewer = reviewer.strip()
    if not reviewer:
        raise HoldoutExecutionError("人工验收必须填写审核人")
    _dataset, members = _dataset_and_members(db)
    expected: set[tuple[int, str, int]] = set()
    run_by_requirement: dict[int, models.LayoutSearchRun] = {}
    for member in members:
        run = db.get(models.LayoutSearchRun, member.search_run_id) if member.search_run_id else None
        if not run:
            raise HoldoutExecutionError("Holdout运行记录不完整")
        run_by_requirement[member.requirement_id] = run
        rows = _loads(run.result_snapshot_json, {}).get("cases", [])
        if rows:
            expected.update((member.requirement_id, "case", int(row["id"])) for row in rows)
        else:
            expected.add((member.requirement_id, "none", 0))
    supplied = {
        (int(row["requirement_id"]), str(row["result_type"]), int(row["result_id"]))
        for row in decisions
    }
    if len(supplied) != len(decisions) or supplied != expected:
        raise HoldoutExecutionError("必须完成全部Holdout案例判断后统一提交")
    existing = db.query(models.LayoutSearchFeedback).filter(
        models.LayoutSearchFeedback.search_run_id.in_([run.id for run in run_by_requirement.values()])
    ).all()
    if existing:
        return {"created": 0, "total": len(existing), "idempotent": True}
    relevance_map = {
        "relevant": "relevant",
        "irrelevant": "irrelevant",
        "uncertain": "partially_relevant",
    }
    try:
        for decision in decisions:
            requirement_id = int(decision["requirement_id"])
            result_type = str(decision["result_type"])
            result_id = int(decision["result_id"])
            run = run_by_requirement[requirement_id]
            rank = 0
            if result_type == "case":
                item = next(
                    row for row in _loads(run.result_snapshot_json, {}).get("cases", [])
                    if int(row["id"]) == result_id
                )
                rank = int(item["rank"])
            notes = "；".join(
                [str(value).strip() for value in decision.get("reasons", []) if str(value).strip()]
                + ([str(decision.get("notes") or "").strip()] if str(decision.get("notes") or "").strip() else [])
            )
            db.add(models.LayoutSearchFeedback(
                search_run_id=run.id,
                requirement_id=requirement_id,
                result_type=result_type,
                result_id=result_id,
                rank=rank,
                relevance=relevance_map[str(decision["relevance"])],
                reviewer=reviewer,
                notes=notes,
            ))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"created": len(decisions), "total": len(decisions), "idempotent": False}
