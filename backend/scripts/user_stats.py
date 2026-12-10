"""Owner CLI utility to inspect aggregate user counts in SQLite (no credentials or tasks)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.routes.admin import build_users_summary
from app.db.database import SessionLocal, init_db


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        summary = build_users_summary(db)
        print("TaskFlow Database — User Count Summary")
        print("--------------------------------------")
        print(f"Total registered users : {summary.total_users}")
        print(f"New signups (last 7d)  : {summary.recent_signups_7d}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
