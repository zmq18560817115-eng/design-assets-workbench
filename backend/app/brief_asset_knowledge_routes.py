from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import brief_asset_knowledge as service, models
from .database import get_db


router = APIRouter(prefix="/api", tags=["brief-asset-knowledge"])


class LinkCreate(BaseModel):
    case_id: int = Field(ge=1)
    relation_type: Literal["selected_reference", "final_output", "revision_before", "rejected"]
    page_role: str = ""
    sequence_index: int | None = None
    adoption_status: str = "pending"
    adoption_reason: str = ""
    reviewer: str = ""
    source_ref: str = "manual"


class LinkVerify(BaseModel):
    page_role: str
    sequence_index: int = Field(ge=0)
    adoption_status: str
    adoption_reason: str
    reviewer: str = Field(min_length=1)
    confirmations: dict[str, bool]
    other_reason: str = ""


class HistoricalLinkItem(BaseModel):
    case_id: int = Field(ge=1)
    page_role: str = Field(min_length=1)
    sequence_index: int = Field(ge=1)
    adoption_reason: str = ""
    other_reason: str = ""


class HistoricalLinkSubmit(BaseModel):
    items: list[HistoricalLinkItem] = Field(min_length=1, max_length=20)
    reviewer: str = Field(min_length=1)
    confirmation: bool
    over_ten_confirmed: bool = False


class HistoricalLinkReplace(BaseModel):
    items: list[HistoricalLinkItem]
    reviewer: str = Field(min_length=1)
    replacement_reason: str = Field(min_length=1)
    confirmation: bool


class FinalOutputPageRoleItem(BaseModel):
    relation_id: int = Field(ge=1)
    page_role: str = Field(min_length=1)
    sequence_index: int = Field(ge=1)
    other_reason: str = ""


class FinalOutputPageRoleReviewSubmit(BaseModel):
    items: list[FinalOutputPageRoleItem] = Field(min_length=1)
    reviewer: str = Field(min_length=1)
    confirmation: bool
    notes: str = ""
    correction_reason: str = ""


async def _file_payload(file: UploadFile, mapping_json: str) -> tuple[bytes, dict[str, str]]:
    if not file.filename:
        raise HTTPException(status_code=422, detail="缺少文件名")
    content = await file.read()
    try:
        mapping = json.loads(mapping_json or "{}")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=422, detail="字段映射JSON不合法") from exc
    return content, mapping


@router.post("/business-requirement-links/import/preview")
async def preview_import(
    file: UploadFile = File(...), mapping_json: str = Form("{}"),
    db: Session = Depends(get_db),
):
    content, mapping = await _file_payload(file, mapping_json)
    try:
        return service.preview_import(db, file.filename or "", content, mapping)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/business-requirement-links/import/execute")
async def execute_import(
    file: UploadFile = File(...), mapping_json: str = Form("{}"),
    db: Session = Depends(get_db),
):
    content, mapping = await _file_payload(file, mapping_json)
    try:
        return service.execute_import(db, file.filename or "", content, mapping)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/business-requirement-links/template.csv")
def download_csv_template():
    path = Path(__file__).resolve().parent.parent / "templates" / "真实需求与最终发布图片导入模板.csv"
    if not path.exists():
        raise HTTPException(status_code=404, detail="CSV 模板不存在")
    return FileResponse(path, filename="真实需求与最终发布图片导入模板.csv", media_type="text/csv; charset=utf-8")


@router.get("/business-requirement-links/template.xlsx")
def download_xlsx_template():
    path = Path(__file__).resolve().parent.parent / "templates" / "真实需求与最终发布图片导入模板.xlsx"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Excel 模板不存在")
    return FileResponse(path, filename="真实需求与最终发布图片导入模板.xlsx")


@router.get("/business-requirements/{requirement_id}/case-links")
def list_links(requirement_id: int, db: Session = Depends(get_db)):
    if not db.get(models.BusinessRequirement, requirement_id):
        raise HTTPException(status_code=404, detail="业务需求不存在")
    return [service.serialize_link(row) for row in db.query(models.BusinessRequirementCaseLink).filter_by(requirement_id=requirement_id).order_by(models.BusinessRequirementCaseLink.id).all()]


@router.get("/daily/business-requirements")
def list_daily_requirements(db: Session = Depends(get_db)):
    return service.daily_requirements(db)


@router.get("/daily/knowledge-projects")
def list_knowledge_projects(db: Session = Depends(get_db)):
    return service.knowledge_projects(db)


@router.post("/business-requirements/{requirement_id}/case-links")
def create_link(requirement_id: int, payload: LinkCreate, db: Session = Depends(get_db)):
    try:
        row = service.create_link(db, requirement_id, payload.case_id, payload.model_dump(exclude={"case_id"}))
        return service.serialize_link(row)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.patch("/business-requirement-case-links/{link_id}/verify")
def verify_link(link_id: int, payload: LinkVerify, db: Session = Depends(get_db)):
    row = db.get(models.BusinessRequirementCaseLink, link_id)
    if not row:
        raise HTTPException(status_code=404, detail="需求案例关系不存在")
    try:
        return service.serialize_link(service.verify_link(db, row, payload.model_dump()))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/projects/{project_id}/knowledge")
def get_project_knowledge(project_id: int, db: Session = Depends(get_db)):
    try:
        return service.project_knowledge(db, project_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/projects/{project_id}/knowledge.md")
def export_project_knowledge(project_id: int, db: Session = Depends(get_db)):
    try:
        data = service.project_knowledge(db, project_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    content = service.knowledge_markdown(data)
    return Response(content=content, media_type="text/markdown; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="project-{project_id}-knowledge.md"'})


@router.get("/historical-linking/requirements")
def list_historical_requirements(db: Session = Depends(get_db)):
    return service.historical_requirements(db)


@router.get("/historical-linking/requirements/{requirement_id}/candidates")
def list_historical_candidates(
    requirement_id: int, search: str = "", db: Session = Depends(get_db),
):
    try:
        return service.historical_case_candidates(db, requirement_id, search)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/historical-linking/requirements/{requirement_id}/submit")
def submit_historical_links(
    requirement_id: int, payload: HistoricalLinkSubmit, db: Session = Depends(get_db),
):
    try:
        return service.link_historical_final_outputs(
            db, requirement_id, [item.model_dump() for item in payload.items],
            payload.reviewer, payload.confirmation, payload.over_ten_confirmed,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/historical-linking/requirements/{requirement_id}/replace")
def replace_historical_links(
    requirement_id: int, payload: HistoricalLinkReplace, db: Session = Depends(get_db),
):
    try:
        return service.replace_historical_final_outputs(
            db, requirement_id, [item.model_dump() for item in payload.items],
            payload.reviewer, payload.replacement_reason, payload.confirmation,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/historical-linking/requirements/{requirement_id}/page-role-review")
def get_final_output_page_role_review(
    requirement_id: int, db: Session = Depends(get_db),
):
    try:
        return service.final_output_page_role_review(db, requirement_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/historical-linking/requirements/{requirement_id}/page-role-review")
def submit_final_output_page_role_review(
    requirement_id: int,
    payload: FinalOutputPageRoleReviewSubmit,
    db: Session = Depends(get_db),
):
    try:
        return service.confirm_final_output_page_roles(
            db,
            requirement_id,
            [item.model_dump() for item in payload.items],
            payload.reviewer,
            payload.confirmation,
            payload.notes,
            payload.correction_reason,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/business-requirement-links/existing-candidates")
def existing_requirement_candidates(db: Session = Depends(get_db)):
    requirements = db.query(models.BusinessRequirement).filter(models.BusinessRequirement.id.between(1, 10)).order_by(models.BusinessRequirement.id).all()
    return [{"requirement_id": row.id, "title": row.title, "project_id": row.project_id, "product_category": row.product_category, "candidate_case_id": None, "reason": "缺少明确最终发布图片证据，等待人工填写"} for row in requirements]
