"""
food_materials 本地 -> 生产 合并脚本（默认 dry-run，绝不直接写生产库）。
================================================================

职责
----
读取本地导出 JSON（backend/scripts/data/food_materials_export.json，144 行），
与生产库 food_materials 做只读比对，产出 INSERT / UPDATE / 重名待确认 统计；
`--execute` 时把将执行的 SQL 写到文件，交 deploy-engineer 在**备份+事务**下人工执行。

红线
----
- 本脚本**永不**对生产库执行写操作。它对生产库**只读**（SELECT）。
- 生产连接串**不硬编码**：必须通过 `--prod-dsn` 或环境变量 `PROD_DATABASE_URL`
  传入。缺少时退化为 offline 结构报告（不连任何生产库）。
- 生产有、本地无的行**绝不动、绝不删**。

匹配键
------
1. external_id：本地与生产都非空且相等 → 强匹配。
2. 否则 name_cn 精确相等 → 弱匹配。
3. 任一侧 name_cn 重名（同名多行）→ 该名字整组标为「重名待人工确认」，不盲匹配。

用法
----
  # 1) offline 结构报告（不连生产，发布经理可跑）
  backend\\venv\\Scripts\\python.exe backend\\scripts\\sync_food_materials_to_prod.py

  # 2) 连生产做只读 dry-run（deploy-engineer 跑，需备份先行）
  ... sync_food_materials_to_prod.py --prod-dsn "postgresql://user:pass@host:5432/db"

  # 3) 生成 SQL 文件（仍不直接写库；deploy-engineer 人工在事务中执行）
  ... sync_food_materials_to_prod.py --prod-dsn "..." --execute --sql-out upsert_food_materials.sql
"""
from __future__ import annotations

import argparse
import json
import os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.dirname(HERE)

DEFAULT_JSON = os.path.join(HERE, "data", "food_materials_export.json")

# ── 富集字段白名单：只 upsert 这些业务字段 ─────────────────────────────
WHITELIST = [
    "gb_code", "name_latin", "name_en", "aliases",
    "category", "sub_category", "food_homology", "toxicity_class",
    "active_ingredients", "compound_refs",
    "effects", "indications",
    "ob_percent", "dl_value", "bioavailability_score",
    "safe_dose_min", "safe_dose_max", "contraindications", "interactions",
    "regulatory_status", "approved_regions", "max_daily_intake",
    "suppliers", "origin_countries",
    "description", "image_url", "msds_url", "coa_url",
    "source_db", "data_quality", "review_status",
]

# ── 排除列：永不 upsert ────────────────────────────────────────────
#   id / created_at / updated_at / created_by : 自增主键与审计字段，两库不同
#   search_vector / search_tokens_a-d        : 生产 schema 无这些列
#   embedding                                : 本地可能已算、生产未算，单独确认
#   external_id                              : 匹配键，不作为 UPDATE 字段（防身份漂移）
#   reviewed_by / reviewed_at                : 审核人/时间属审计，不自动覆盖
EXCLUDED_ALWAYS = [
    "id", "created_at", "updated_at", "created_by",
    "search_vector", "search_tokens_a", "search_tokens_b",
    "search_tokens_c", "search_tokens_d",
    "embedding", "external_id",
    "reviewed_by", "reviewed_at",
]


def load_local(path: str) -> list[dict]:
    with open(path, "r", encoding="utf-8") as f:
        payload = json.load(f)
    rows = payload["rows"]
    print(f"[local] 加载 {len(rows)} 行 (声明 row_count={payload.get('row_count')})，"
          f"列数={len(payload.get('column_names', []))}")
    return rows


def _parse_dsn(dsn: str) -> str:
    return (
        dsn.replace("postgresql+asyncpg://", "postgresql://")
        .replace("postgresql+psycopg2://", "postgresql://")
    )


def fetch_prod(dsn: str) -> list[dict]:
    """只读拉取生产 food_materials 的匹配键 + 白名单字段。绝不写。"""
    import psycopg2
    from psycopg2.extras import RealDictCursor

    conn = psycopg2.connect(_parse_dsn(dsn))
    conn.set_session(readonly=True, autocommit=True)  # 强制只读会话
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cols = ["id", "external_id", "name_cn"] + WHITELIST
            # 生产可能缺部分白名单列（schema 漂移），逐列探测
            cur.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name='food_materials'"
            )
            prod_cols = {r["column_name"] for r in cur.fetchall()}
            use = [c for c in cols if c in prod_cols]
            missing = [c for c in cols if c not in prod_cols]
            if missing:
                print(f"[prod] 注意：生产缺列（自动跳过）= {missing}")
            cur.execute(f"SELECT {', '.join(use)} FROM food_materials ORDER BY id")
            rows = [dict(r) for r in cur.fetchall()]
            print(f"[prod] 读取 {len(rows)} 行（只读会话）")
            return rows
    finally:
        conn.close()


def build_index(rows: list[dict]) -> tuple[dict, dict, list]:
    """返回 (by_external_id, by_name_cn, duplicate_name_groups)。"""
    by_ext: dict[str, list[dict]] = defaultdict(list)
    by_name: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        ext = r.get("external_id")
        if ext:
            by_ext[str(ext).strip()].append(r)
        nm = r.get("name_cn")
        if nm:
            by_name[str(nm).strip()].append(r)
    dup_names = sorted(n for n, rs in by_name.items() if len(rs) > 1)
    return dict(by_ext), dict(by_name), dup_names


def plan(local: list[dict], prod: list[dict]) -> dict:
    """计算 INSERT / UPDATE / 重名待确认 / prod-only 分类。"""
    l_ext, l_name, l_dup = build_index(local)
    p_ext, p_name, p_dup = build_index(prod)

    ambiguous_names = set(l_dup) | set(p_dup)  # 任一侧重名 → 整组待人工

    inserts: list[dict] = []
    updates: list[dict] = []      # (local_row, prod_row, changed_fields)
    dup_conflicts: list[dict] = []  # 重名待人工确认
    matched_prod_ids: set[int] = set()

    for lr in local:
        nm = (lr.get("name_cn") or "").strip()
        ext = (lr.get("external_id") or "").strip()
        prod_hit = None
        # 1) external_id 强匹配
        if ext and ext in p_ext and len(p_ext[ext]) == 1:
            prod_hit = p_ext[ext][0]
        # 2) name_cn 精确匹配（须两侧均无重名）
        elif nm and nm not in ambiguous_names and nm in p_name and len(p_name[nm]) == 1:
            prod_hit = p_name[nm][0]

        if prod_hit is not None:
            changed = {}
            for f in WHITELIST:
                if f not in prod_hit:
                    continue  # 生产无此列
                lv, pv = lr.get(f), prod_hit.get(f)
                # 归一化比较（list/dict/None 视为结构相等即不更新）
                if lv != pv:
                    changed[f] = (pv, lv)
            matched_prod_ids.add(prod_hit["id"])
            if changed:
                updates.append({"local": lr, "prod": prod_hit, "changed": changed})
            # 无变化则忽略
        else:
            # 未匹配到唯一生产行
            if nm in ambiguous_names:
                dup_conflicts.append({"local": lr, "reason": f"name_cn '{nm}' 存在重名"})
            else:
                inserts.append(lr)

    prod_only = [pr for pr in prod if pr["id"] not in matched_prod_ids]
    return {
        "inserts": inserts,
        "updates": updates,
        "dup_conflicts": dup_conflicts,
        "prod_only": prod_only,
        "ambiguous_names": sorted(ambiguous_names),
        "local_dup_names": l_dup,
        "prod_dup_names": p_dup,
    }


# ── 原生 ARRAY 列 -> 元素类型（用于生成 Postgres 数组字面量 + 显式 cast）──
# 生产这些列是 Postgres 原生数组类型，不能用 JSON 字符串字面量。
# 字符数组统一 cast 到 text[]（varchar[] 与 text[] 二进制兼容，text[] 安全）；
# compound_refs 是 ARRAY(BigInteger) -> bigint[]。
ARRAY_CAST = {
    "aliases": "text[]",
    "active_ingredients": "text[]",
    "effects": "text[]",
    "contraindications": "text[]",
    "interactions": "text[]",
    "approved_regions": "text[]",
    "origin_countries": "text[]",
    "compound_refs": "bigint[]",
}

# json 类型的列：JSON 字符串字面量本身正确，无需数组处理
JSON_COLUMNS = {"suppliers", "embedding"}


def _pg_array_literal(values, cast: str) -> str:
    """
    把 Python list 渲染为 `ARRAY[...]::<cast>` 形式（推荐，避免手写 array literal 转义地狱）。
    每个元素作为独立的标准 SQL 字面量：
      - 字符串元素 -> '...'（单引号加倍转义，元素内逗号/引号/反斜杠/花括号均安全）
      - 整数/浮点元素（bigint[] 等数值数组）-> 直接写数字
      - None -> NULL
    空列表 -> ARRAY[]::text[]（合法，非 NULL）。
    例：['木樨花','a,b','c"d'] -> ARRAY['木樨花','a,b','c"d']::text[]
    """
    parts = []
    for v in values:
        if v is None:
            parts.append("NULL")
        elif isinstance(v, bool):
            parts.append("TRUE" if v else "FALSE")
        elif isinstance(v, (int, float)):
            parts.append(repr(v))
        else:
            parts.append("'" + str(v).replace("'", "''") + "'")
    return "ARRAY[" + ",".join(parts) + "]::" + cast


def _sql_lit(col: str, v) -> str:
    """把 Python 值渲染为 SQL 字面量。col 用于区分 ARRAY / JSON / 标量列。"""
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if col in ARRAY_CAST:
        # 原生数组列：必须是 Postgres 数组字面量（不是 JSON 串）
        if isinstance(v, (list, tuple)):
            return _pg_array_literal(list(v), ARRAY_CAST[col])
        # 标量落到数组列（异常情况）：包成单元素数组
        return _pg_array_literal([v], ARRAY_CAST[col])
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, (list, dict)):
        # JSON 列（suppliers/embedding）或其它：JSON 字符串字面量
        return "'" + json.dumps(v, ensure_ascii=False).replace("'", "''") + "'"
    return "'" + str(v).replace("'", "''") + "'"


def gen_sql(plan_: dict) -> str:
    parts = ["-- food_materials 本地->生产 合并 SQL（由 sync_food_materials_to_prod.py 生成）",
             "-- 请在备份后、显式事务中执行：BEGIN; ... COMMIT;",
             "-- 本文件仅含 INSERT(本地新增) 与 UPDATE(富集字段)；生产独有行绝不动。",
             "BEGIN;"]
    for lr in plan_["inserts"]:
        cols = ["name_cn"] + [c for c in WHITELIST if c in lr and lr[c] is not None]
        # name_cn 必填
        vals = [_sql_lit("name_cn", lr.get("name_cn"))] + [_sql_lit(c, lr[c]) for c in cols[1:]]
        parts.append(f"INSERT INTO food_materials ({', '.join(cols)}) "
                     f"VALUES ({', '.join(vals)});")
    for u in plan_["updates"]:
        pid = u["prod"]["id"]
        sets = ", ".join(f"{f} = {_sql_lit(f, nv)}" for f, (_ov, nv) in u["changed"].items())
        parts.append(f"UPDATE food_materials SET {sets} WHERE id = {pid};  "
                     f"-- name_cn={u['prod'].get('name_cn')}")
    parts.append("COMMIT;")
    return "\n".join(parts) + "\n"


def offline_report(local: list[dict]) -> None:
    """不连生产的结构报告：白名单覆盖率 + 排除列 + name_cn 唯一性。"""
    print("\n=== OFFLINE 结构报告（未连接任何生产库）===")
    _, _, dup = build_index(local)
    print(f"本地 name_cn 重名组 = {len(dup)}" + (f" -> {dup}" if dup else "（无）"))
    print(f"白名单字段数 = {len(WHITELIST)}")
    print(f"排除列数 = {len(EXCLUDED_ALWAYS)} -> {EXCLUDED_ALWAYS}")
    print("白名单字段非空覆盖率（衡量富集潜力）：")
    for f in WHITELIST:
        n = sum(1 for r in local if r.get(f) not in (None, [], {}, ""))
        print(f"  {f:24} {n:3}/{len(local)}")
    ext_n = sum(1 for r in local if r.get("external_id"))
    print(f"external_id 覆盖 = {ext_n}/{len(local)}（低，故主匹配靠 name_cn）")


def main() -> int:
    ap = argparse.ArgumentParser(description="food_materials 本地->生产合并（默认 dry-run，只读生产）")
    ap.add_argument("--local-json", default=DEFAULT_JSON)
    ap.add_argument("--prod-dsn", default=os.environ.get("PROD_DATABASE_URL", ""),
                    help="生产库只读连接串；不传则跑 offline 报告。绝不硬编码。")
    ap.add_argument("--execute", action="store_true",
                    help="生成 SQL 文件（仍不直接写生产库，交 deploy-engineer 事务执行）")
    ap.add_argument("--sql-out", default=os.path.join(HERE, "data", "food_materials_upsert.sql"))
    args = ap.parse_args()

    local = load_local(args.local_json)

    if not args.prod_dsn:
        offline_report(local)
        print("\n[提示] 未提供 --prod-dsn，仅做 offline 报告。要得到 INSERT/UPDATE/重名统计，"
              "请由 deploy-engineer 传入生产只读连接串。")
        return 0

    prod = fetch_prod(args.prod_dsn)
    p = plan(local, prod)
    print("\n=== DRY-RUN 统计（未写任何库）===")
    print(f"  本地行数            = {len(local)}")
    print(f"  生产行数            = {len(prod)}")
    print(f"  INSERT（本地新增）  = {len(p['inserts'])}")
    print(f"  UPDATE（富集字段）  = {len(p['updates'])}")
    print(f"  重名待人工确认      = {len(p['dup_conflicts'])}")
    print(f"  生产独有（不动）    = {len(p['prod_only'])}")
    print(f"  排除列数            = {len(EXCLUDED_ALWAYS)} -> {EXCLUDED_ALWAYS}")
    if p["prod_dup_names"]:
        print(f"  生产 name_cn 重名   = {p['prod_dup_names']}")
    if p["dup_conflicts"]:
        print("  重名明细：")
        for d in p["dup_conflicts"]:
            print(f"    - {d['local'].get('name_cn')} :: {d['reason']}")
    if p["updates"]:
        print("  UPDATE 抽样（前 5）：")
        for u in p["updates"][:5]:
            print(f"    - prod_id={u['prod']['id']} {u['prod'].get('name_cn')} "
                  f"字段={list(u['changed'].keys())}")

    if args.execute:
        sql = gen_sql(p)
        with open(args.sql_out, "w", encoding="utf-8") as f:
            f.write(sql)
        print(f"\n[execute] SQL 已生成 -> {args.sql_out}（脚本未写库；"
              f"请 deploy-engineer 备份后在事务中人工执行）")
    else:
        print("\n[dry-run] 默认模式，未生成 SQL、未写任何库。"
              "加 --execute 仅生成 SQL 文件（仍需人工执行）。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
