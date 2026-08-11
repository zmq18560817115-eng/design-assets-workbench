from __future__ import annotations

import os
import subprocess
import sys


def test_production_guard_rejects_a_missing_sqlite_database(tmp_path):
    missing = tmp_path / "missing.db"
    code = "from app import database"
    env = {
        **os.environ,
        "DATABASE_URL": f"sqlite:///{missing}",
        "REQUIRE_EXISTING_DATABASE": "true",
    }
    completed = subprocess.run(
        [sys.executable, "-c", code],
        cwd=".",
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert completed.returncode != 0
    assert "生产数据库不存在或为空" in completed.stderr
