from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from . import models, real_search_acceptance, real_search_holdout
from .database import get_db
from .schemas import RealSearchAcceptanceFeedbackCreate, RealSearchAcceptanceSubmit

router = APIRouter(prefix="/api/layout-search/acceptance", tags=["layout-search-acceptance"])
holdout_router = APIRouter(prefix="/api/layout-search/holdout", tags=["layout-search-holdout"])


@router.get("/{dataset_version}")
def detail(dataset_version: str, db: Session = Depends(get_db)):
    dataset = db.query(models.LayoutSearchDataset).filter_by(
        dataset_version=dataset_version
    ).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="验收数据集不存在")
    return real_search_acceptance.acceptance_detail(db, dataset)


@router.post("/{dataset_version}/feedback")
def feedback(
    dataset_version: str,
    payload: RealSearchAcceptanceFeedbackCreate,
    db: Session = Depends(get_db),
):
    try:
        return real_search_acceptance.add_judgment(
            db, dataset_version, **payload.model_dump()
        )
    except real_search_acceptance.AcceptancePreparationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/{dataset_version}/submit")
def submit(
    dataset_version: str,
    payload: RealSearchAcceptanceSubmit,
    db: Session = Depends(get_db),
):
    try:
        return real_search_acceptance.submit_ground_truth(
            db, dataset_version, reviewer=payload.reviewer,
            decisions=[item.model_dump() for item in payload.decisions],
        )
    except real_search_acceptance.AcceptancePreparationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@holdout_router.get("/{dataset_version}")
def holdout_detail(dataset_version: str, db: Session = Depends(get_db)):
    if dataset_version != real_search_holdout.DATASET_VERSION:
        raise HTTPException(status_code=404, detail="Holdout数据集不存在")
    try:
        return real_search_holdout.detail(db, mark_read=True)
    except real_search_holdout.HoldoutExecutionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@holdout_router.post("/{dataset_version}/submit")
def holdout_submit(
    dataset_version: str,
    payload: RealSearchAcceptanceSubmit,
    db: Session = Depends(get_db),
):
    if dataset_version != real_search_holdout.DATASET_VERSION:
        raise HTTPException(status_code=404, detail="Holdout数据集不存在")
    if any(item.result_type == "pattern" for item in payload.decisions):
        raise HTTPException(status_code=422, detail="本轮Holdout不验收排版模式")
    try:
        return real_search_holdout.submit_feedback(
            db,
            reviewer=payload.reviewer,
            decisions=[item.model_dump() for item in payload.decisions],
        )
    except real_search_holdout.HoldoutExecutionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
