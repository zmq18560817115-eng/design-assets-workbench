from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from sqlalchemy import create_engine, inspect, text

from app import database


class CaseLinkMigrationTest(unittest.TestCase):
    def test_old_database_receives_recoverable_link_state_columns(self):
        with tempfile.TemporaryDirectory(prefix="case-link-migration-") as folder:
            engine = create_engine(f"sqlite:///{Path(folder) / 'old.sqlite'}")
            with engine.begin() as connection:
                connection.execute(text(
                    "CREATE TABLE business_requirement_case_links ("
                    "id INTEGER PRIMARY KEY, requirement_id INTEGER NOT NULL, "
                    "case_id INTEGER NOT NULL, relation_type TEXT NOT NULL)"
                ))
            old_engine, old_url = database.engine, database.DATABASE_URL
            try:
                database.engine = engine
                database.DATABASE_URL = f"sqlite:///{Path(folder) / 'old.sqlite'}"
                database._auto_migrate()
                columns = {row["name"] for row in inspect(engine).get_columns(
                    "business_requirement_case_links"
                )}
                self.assertTrue({
                    "is_current", "invalidated_at", "invalidation_reason",
                }.issubset(columns))
                with engine.connect() as connection:
                    connection.execute(text(
                        "INSERT INTO business_requirement_case_links "
                        "(id, requirement_id, case_id, relation_type) "
                        "VALUES (1, 1, 1, 'final_output')"
                    ))
                    current = connection.execute(text(
                        "SELECT is_current FROM business_requirement_case_links WHERE id=1"
                    )).scalar_one()
                    self.assertEqual(current, 1)
            finally:
                database.engine = old_engine
                database.DATABASE_URL = old_url
                engine.dispose()


if __name__ == "__main__":
    unittest.main()
