"""术语库药典版本口径统一：`2020年版` → `2025年版`（幂等，可干跑）。

背景
----
《中国药典》2025 年版自 2025-10-01 起为现行版。平台既有决定是「药典引用全栈统一为
2025 年版」，代码层（backend/app、frontend/src）已无 `2020年版` 残留；本脚本用于把
术语库 `terms.source` / `terms.definition` 中的版本号对齐到现行版。

    # 干跑（默认）
    python backend/scripts/fix_terminology_pharmacopoeia_version.py
    # 实际写库
    python backend/scripts/fix_terminology_pharmacopoeia_version.py --apply

说明
----
* 仅替换版本号字符串，不改动任何药理/性味归经表述。
* 两个版本间中药材性味归经无实质变化，替换不构成新的考据结论。
* 与 `import_terminology_seed.py`、`enrich_terminology_terms.py` 共用同一 DSN 环境变量。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path

import psycopg2

ROOT = Path(__file__).resolve().parents[2]
REPORT_PATH = ROOT / "backend" / "reports" / "terminology-pharma-version-report.json"

DSN = dict(
    host=os.getenv("RMFOOD_DB_HOST", "localhost"),
    dbname=os.getenv("RMFOOD_DB_NAME", "rmfood"),
    user=os.getenv("RMFOOD_DB_USER", "postgres"),
    password=os.getenv("RMFOOD_DB_PASSWORD", "password"),
    port=int(os.getenv("RMFOOD_DB_PORT", "5432")),
)

OLD, NEW = "2020年版", "2025年版"


def main() -> int:
    parser = argparse.ArgumentParser(description="术语库药典版本口径统一")
    parser.add_argument("--apply", action="store_true", help="实际写库（默认干跑）")
    parser.add_argument("--report", default=str(REPORT_PATH))
    args = parser.parse_args()

    conn = psycopg2.connect(**DSN)
    conn.autocommit = False
    cur = conn.cursor()
    report = {"mode": "APPLY" if args.apply else "DRY-RUN", "generated_at": datetime.now().isoformat(timespec="seconds")}
    try:
        cur.execute("SELECT count(*) FROM terms WHERE source LIKE %s OR definition LIKE %s", (f"%{OLD}%", f"%{OLD}%"))
        report["candidates"] = int(cur.fetchone()[0])

        cur.execute("SELECT count(*) FROM terms WHERE source LIKE %s", (f"%{OLD}%",))
        report["source_hits"] = int(cur.fetchone()[0])
        cur.execute("SELECT count(*) FROM terms WHERE definition LIKE %s", (f"%{OLD}%",))
        report["definition_hits"] = int(cur.fetchone()[0])

        if args.apply:
            cur.execute(
                "UPDATE terms SET source = replace(source, %s, %s), updated_at = now() WHERE source LIKE %s",
                (OLD, NEW, f"%{OLD}%"),
            )
            report["source_updated"] = cur.rowcount
            cur.execute(
                "UPDATE terms SET definition = replace(definition, %s, %s), updated_at = now() WHERE definition LIKE %s",
                (OLD, NEW, f"%{OLD}%"),
            )
            report["definition_updated"] = cur.rowcount
            conn.commit()
            print(f"[pharma] 已提交：source {report['source_updated']} / definition {report['definition_updated']}")
        else:
            conn.rollback()
            print(f"[pharma] 干跑：候选 {report['candidates']}（source {report['source_hits']} / definition {report['definition_hits']}）")

        cur.execute("SELECT count(*) FROM terms WHERE source LIKE %s", (f"%{OLD}%",))
        report["source_remaining"] = int(cur.fetchone()[0])
        cur.execute("SELECT count(*) FROM terms WHERE source LIKE %s", (f"%{NEW}%",))
        report["source_2025"] = int(cur.fetchone()[0])
        print(f"[pharma] 库内：残留 {report['source_remaining']} / 2025 年版 {report['source_2025']}")

        out = Path(args.report)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[pharma] 报告已写入 {out}")
        return 0
    except Exception as exc:  # noqa: BLE001
        conn.rollback()
        print(f"[pharma] 失败并回滚：{exc}")
        raise
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
