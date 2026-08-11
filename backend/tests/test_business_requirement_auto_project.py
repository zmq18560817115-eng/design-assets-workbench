from __future__ import annotations

import tempfile
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import business_requirement_review, models


def test_confirmation_replaces_a_missing_internal_project_automatically():
    with tempfile.TemporaryDirectory(prefix="requirement-auto-project-") as root:
        engine = create_engine(f"sqlite:///{Path(root) / 'unit.db'}")
        models.Base.metadata.create_all(engine)
        session = sessionmaker(bind=engine)()
        requirement = models.BusinessRequirement(
        project_id=999,
        title="奶瓶宣传",
        request_text="真实需求",
        raw_requirement="真实需求",
        product_category="奶瓶",
        product_name="奶瓶",
        channel="小红书",
        content_purpose="上新宣传",
        page_role="单品介绍",
        canvas_ratio="3:4",
        brief_source="feishu://brief/1",
        required_modules_json="[]",
        forbidden_modules_json="[]",
        status="draft",
    )
        session.add(requirement)
        session.commit()

        reviewed = business_requirement_review.review(
            session, requirement, action="confirm", reviewer="张蓉琪"
        )

        assert reviewed.status == "confirmed"
        assert reviewed.project_id != 999
        project = session.get(models.Project, reviewed.project_id)
        assert project is not None
        assert project.name == "奶瓶宣传"
        assert project.business_line == "奶瓶"
        session.close()
        engine.dispose()
