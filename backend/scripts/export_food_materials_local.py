"""
导出本地 food_materials 全部行为 JSON（供生产合并使用）。
======================================================

只读本地库，产出 backend/scripts/data/food_materials_export.json。
- ARRAY 字段（aliases/active_ingredients/effects/compound_refs/...）由 psycopg2
  自动解析为 Python list，json.dump 正确序列化。
- JSON 字段（suppliers/embedding）同样自动解析为 dict/list。
- datetime 序列化为 ISO8601 字符串。
- 不连接生产库，不做任何写操作。

用法（工作目录须为 backend，或设 PYTHONPATH）：
    backend\\venv\\Scripts\\python.exe backend\\scripts\\export_food_materials_local.py
"""
from __future__ import annotations

import json
import os
import sys
from datetime import date, datetime
from decimal import Decimal

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)
sys.path.insert(0, BACKEND)

from dotenv import load_dotenv  # noqa: E402

load_dotenv(os.path.join(BACKEND, ".env"))

import psycopg2  # noqa: E402
from psycopg2.extras import RealDictCursor  # noqa: E402

OUT_PATH = os.path.join(HERE, "data", "food_materials_export.json")


def _json_default(o):
    """datetime/date -> ISO 字符串；Decimal -> float。"""
    if isinstance(o, (datetime, date)):
        return o.isoformat()
    if isinstance(o, Decimal):
        return float(o)
    raise TypeError(f"Object of type {type(o).__name__} is not JSON serializable")


def _parse_dsn() -> str:
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        raise SystemExit("DATABASE_URL 未设置（backend/.env）")
    return (
        url.replace("postgresql+asyncpg://", "postgresql://")
        .replace("postgresql+psycopg2://", "postgresql://")
    )


def main() -> int:
    dsn = _parse_dsn()
    conn = psycopg2.connect(dsn)
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # 显式按列名取，避免依赖列顺序
            cur.execute("SELECT * FROM food_materials ORDER BY id")
            rows = [dict(r) for r in cur.fetchall()]
    finally:
        conn.close()

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    payload = {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "source": "local_pg_rmfood.food_materials",
        "row_count": len(rows),
        "column_names": sorted({k for r in rows for k in r.keys()}) if rows else [],
        "rows": rows,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2, default=_json_default)

    # 校验回读
    with open(OUT_PATH, "r", encoding="utf-8") as f:
        back = json.load(f)
    print(f"导出完成: {OUT_PATH}")
    print(f"  导出行数 = {payload['row_count']}  回读行数 = {len(back['rows'])}")
    print(f"  列数(并集) = {len(payload['column_names'])}")
    # 抽样确认 ARRAY 字段类型
    sample = next((r for r in rows if r.get("active_ingredients")), None)
    if sample:
        print(f"  抽样 active_ingredients 类型 = {type(sample['active_ingredients']).__name__}"
              f" 值(前3) = {sample['active_ingredients'][:3]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
