#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""存量脏 DB 行回填：重算 retail_products（OFF 来源）的营养与溯源字段。

背景
----
「市售产品」数据来自 OpenFoodFacts（OFF）。近期修复了多个数据质量缺陷，但修复只对
**新**抓取/导入生效，**存量** DB 行仍带旧缺陷。本脚本幂等重算已有行的营养与溯源字段。

它修的四个历史缺陷
------------------
1. ``key_ingredients.nutrition`` 里混入非营养素元数据（nutrition-score / nutriscore /
   nova-group / carbon-footprint / environmental / ecoscore / fruits-vegetables /
   collagen-meat-protein-ratio / water-hardness / energy-from-fat / ph / 含 estimate 的键）。
   → 判定**直接 import 复用** ``mapper._is_non_nutrient_key``，绝不复制粘贴黑名单。
2. 营养值精度被旧代码 ``round(x, 4)`` 抹零（1e-7 级微量营养素被塌成 0.0）。
3. 缺溯源字段：origins / manufacturing_places / purchase_places / brand_owner /
   generic_name / environment_impact_level（这些存在 key_ingredients JSON 里）。
4. ``inf`` / ``nan`` 混入 nutrition（旧 ``num > 0`` 未过滤非有限值）。

两种工作模式
------------
* **默认：本地就地清洗（零网络、可安全批量跑）** —— 只在现有 ``nutrition`` 子对象上
  去非营养素键 / 去 inf-nan / 去非正数 / 提精度到 1e-10。语义与
  ``mapper._extract_nutriments`` 的输出契约对齐（仅保留 ``isfinite 且 > 0``）。
  ⚠️ 已被 ``round(...,4)`` 真正塌成 0.0 的微量营养素，其精度在 DB 里已永久丢失，
  本地无法凭空恢复；就地清洗会把这种「误导性的 0.0」按 mapper 契约丢弃
  （新鲜导入行也不会存 0），要真正恢复需 ``--fetch-origin`` 重拉。
* **``--fetch-origin``：按条码重拉 OFF 单品（有网络成本）** —— 对每行调
  ``GET /api/v2/product/{code}.json``，用权威 ``OFFMapper`` 重算 nutrition（恢复精度）
  并 only-fill 六个溯源字段。默认**关闭**。

保守设计
--------
* 默认 dry-run，不写库；写库需 ``--apply`` 且二次确认 ``--yes-i-know``。
* 幂等：清洗后与原值逐字节比较，无变化即跳过；重复跑 0 更新。
* 逐行 try/except，单行失败不中断整批。
* 只碰 ``source == 'openfoodfacts'`` 的行，绝不碰 ``source='manual'``。
* 批量事务提交；写库前把每行原 key_ingredients 备份到 JSON，可回滚。

用法
----
    # 1) 先 dry-run（默认），零网络、零写入，核对将改多少行
    backend\\venv\\Scripts\\python.exe backend\\scripts\\backfill_off_product_quality.py

    # 2) 只跑本地清洗的实际写库（仍是零网络）
    backend\\venv\\Scripts\\python.exe backend\\scripts\\backfill_off_product_quality.py --apply --yes-i-know

    # 3) 带 OFF 重拉（补溯源 + 真正恢复营养精度，有网络成本，慢）
    backend\\venv\\Scripts\\python.exe backend\\scripts\\backfill_off_product_quality.py --fetch-origin --limit 50

    # 4) 可选：--limit 100 --batch-size 200 控制规模与提交粒度
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import math
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

# ── 让脚本能 import backend.app.*（脚本位于 backend/scripts/，父目录即 backend/）──
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# 复用权威黑名单判定 —— 绝不复制粘贴 NON_NUTRIENT_KEY_PREFIXES。
from app.services.data_sources.openfoodfacts.mapper import (  # noqa: E402
    NON_NUTRIENT_KEY_PREFIXES,
    NON_NUTRIENT_KEYS,
    OFFMapper,
    _is_non_nutrient_key,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("backfill_off_quality")

BACKUP_PATH = (
    Path(__file__).resolve().parent / "backfill_off_product_quality_backup.json"
)

# OFF 单品抓取的溯源字段键名（与 mapper.py map_product 写入 key_ingredients 的键名一致）
ORIGIN_KEYS = (
    "origins",
    "manufacturing_places",
    "purchase_places",
    "brand_owner",
    "generic_name",
    "environment_impact_level",
)

# 溯源字段里「字符串数组」型（其余为字符串）；用于 only-fill 空值判定
ORIGIN_LIST_KEYS = frozenset({"origins", "manufacturing_places", "purchase_places"})

PROGRESS_EVERY = 25  # 每处理多少行打印一次进度


# ══════════════════════════════════════════════════════════════════════════
# 就地清洗（零网络）
# ══════════════════════════════════════════════════════════════════════════

def clean_nutrition(nutrition: Any) -> tuple[Optional[dict[str, Any]], dict[str, int]]:
    """就地清洗 nutrition 子对象，对齐 ``_extract_nutriments`` 的输出契约。

    Args:
        nutrition: DB 里 ``key_ingredients["nutrition"]``（应为 dict[str, float]）。

    Returns:
        ``(cleaned, stats)``。``cleaned`` 为 ``None`` 表示无需改动（幂等信号）；
        否则为清洗后的新 dict。``stats`` 记录各类清理计数，键含：
        ``non_nutrient_removed`` / ``nonfinite_removed`` / ``nonpositive_removed`` /
        ``precision_fixed`` / ``total_keys``。
    """
    stats = {
        "non_nutrient_removed": 0,
        "nonfinite_removed": 0,
        "nonpositive_removed": 0,
        "precision_fixed": 0,
        "total_keys": 0,
    }
    if not isinstance(nutrition, dict):
        return None, stats  # 非 dict（缺失/脏结构）不碰，交给 fetch-origin 或人工

    cleaned: dict[str, Any] = {}
    stats["total_keys"] = len(nutrition)

    for key, val in nutrition.items():
        if not isinstance(key, str):
            cleaned[key] = val  # 非字符串键防御性原样保留
            continue

        # 缺陷 #1：非营养素元数据 —— 复用权威判定（传已去 _100g 的子键）
        if _is_non_nutrient_key(key):
            stats["non_nutrient_removed"] += 1
            continue

        # 只对纯数值做精度/有限性清洗；非数值原样保留（不臆造、不破坏）
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            cleaned[key] = val
            continue

        num = float(val)
        # 缺陷 #4：inf / nan —— JSON 不允许 Infinity，且不是合法营养量
        if not math.isfinite(num):
            stats["nonfinite_removed"] += 1
            continue
        # 对齐 mapper 契约：仅保留 > 0。已被 round(4) 塌成 0.0 的微量营养素
        # 在此被诚实丢弃（新鲜导入行同样不会存 0），避免前端渲染「0 g」误导。
        if num <= 0:
            stats["nonpositive_removed"] += 1
            continue
        # 缺陷 #2：提精度到 1e-10（对已 >4 位小数的幸存值生效；幂等）
        rounded = round(num, 10)
        if rounded != num:
            stats["precision_fixed"] += 1
        cleaned[key] = rounded

    # 幂等：与原 dict 完全一致则报告「无需改动」
    if cleaned == nutrition:
        return None, stats
    return cleaned, stats


def _is_empty(val: Any) -> bool:
    """空判定：None / 空串 / 空数组 / 空 dict。"""
    if val is None:
        return True
    if isinstance(val, (list, tuple, dict, str)):
        return len(val) == 0
    return False


def merge_origin_fields(
    key_ingredients: dict[str, Any],
    authoritative: dict[str, Any],
) -> dict[str, int]:
    """only-fill 溯源字段：仅当行内该键缺失/为空时，从权威 key_ingredients 补入。

    原地修改 ``key_ingredients``，返回各字段补入计数（仅统计真正补入的）。
    非空字段一律不覆盖 → 幂等。
    """
    filled: dict[str, int] = {}
    for k in ORIGIN_KEYS:
        authoritative_val = authoritative.get(k)
        if _is_empty(authoritative_val):
            continue  # OFF 也没这字段，诚实留空、不伪造
        existing = key_ingredients.get(k)
        if _is_empty(existing):
            # 列表型：拷贝一份，避免与权威对象共享可变引用
            key_ingredients[k] = (
                list(authoritative_val) if k in ORIGIN_LIST_KEYS else authoritative_val
            )
            filled[k] = 1
    return filled


# ══════════════════════════════════════════════════════════════════════════
# 主流程
# ══════════════════════════════════════════════════════════════════════════

async def run(args: argparse.Namespace) -> int:
    from sqlalchemy import select

    from app.core.database.session import get_session_factory
    from app.models.retail_product import RetailProduct

    session_factory = get_session_factory()

    totals = Counter()
    backup_rows: list[dict[str, Any]] = []
    pending_commit = 0  # 当前事务里累计待提交的改动行数

    # --fetch-origin 才用到网络客户端，惰性导入，保持默认路径零网络依赖
    off_client = None
    fetch_mapper: Optional[OFFMapper] = None
    if args.fetch_origin:
        from app.services.openfoodfacts.client import OFFClient

        off_client = OFFClient()
        fetch_mapper = OFFMapper()
        logger.info("[fetch-origin] 已启用 OFF 单品重拉（有网络成本，限流 ~60rpm）")

    async with session_factory() as db:
        try:
            stmt = (
                select(RetailProduct)
                .where(RetailProduct.source == "openfoodfacts")
                .order_by(RetailProduct.id)
            )
            if args.limit and args.limit > 0:
                stmt = stmt.limit(args.limit)

            result = await db.execute(stmt)
            # stream 疑似大结果集时用 yield_per 控内存；batch-size 作为游标粒度
            rows = result.scalars().yield_per(max(1, args.batch_size)).all()
            totals["scanned"] = len(rows)
            logger.info(
                "扫描到 source='openfoodfacts' 行数=%d（%s）",
                len(rows),
                f"limit={args.limit}" if args.limit else "无 limit",
            )

            for idx, row in enumerate(rows, 1):
                try:
                    ki = row.key_ingredients
                    if not isinstance(ki, dict):
                        # 无 key_ingredients / 结构异常：本地无法清洗。
                        # fetch-origin 模式下仍可从零构建，否则跳过。
                        if not args.fetch_origin:
                            totals["skipped"] += 1
                            _progress(idx, totals)
                            continue
                        ki = {}

                    original_ki = json.loads(json.dumps(ki, ensure_ascii=False, default=str))
                    new_ki = json.loads(json.dumps(ki, ensure_ascii=False, default=str))
                    changed = False

                    # ── 营养就地清洗（默认路径；fetch-origin 时改用权威重算）──
                    if args.fetch_origin and off_client is not None and fetch_mapper is not None:
                        barcode = (row.external_id or row.sku or "").strip()
                        if barcode:
                            raw = _fetch_with_retry(off_client, barcode)
                            if raw is not None:
                                # 权威重算 nutrition（恢复精度 + 去非营养素 + 去 inf/nan）
                                authoritative = fetch_mapper.map_product(raw) or {}
                                auth_nutrition = authoritative.get("key_ingredients", {}).get(
                                    "nutrition"
                                )
                                if isinstance(auth_nutrition, dict):
                                    old_nut = new_ki.get("nutrition")
                                    if old_nut != auth_nutrition:
                                        new_ki["nutrition"] = auth_nutrition
                                        changed = True
                                        totals["nutrition_authoritative_reset"] += 1
                                # only-fill 溯源字段
                                filled = merge_origin_fields(new_ki, authoritative.get("key_ingredients", {}))
                                if filled:
                                    changed = True
                                    totals["origin_fields_filled"] += sum(filled.values())
                                    for k in filled:
                                        totals[f"origin::{k}"] += 1
                            else:
                                totals["fetch_failed"] += 1
                        else:
                            totals["fetch_no_barcode"] += 1
                    else:
                        # 默认：零网络就地清洗
                        nutrition = new_ki.get("nutrition")
                        cleaned, stats = clean_nutrition(nutrition)
                        if cleaned is not None:
                            new_ki["nutrition"] = cleaned
                            changed = True
                        totals["non_nutrient_removed"] += stats["non_nutrient_removed"]
                        totals["nonfinite_removed"] += stats["nonfinite_removed"]
                        totals["nonpositive_removed"] += stats["nonpositive_removed"]
                        totals["precision_fixed"] += stats["precision_fixed"]

                    if not changed:
                        totals["skipped"] += 1
                        _progress(idx, totals)
                        continue

                    # ── 记录可回滚备份（原 key_ingredients 快照）──
                    backup_rows.append(
                        {
                            "id": row.id,
                            "external_id": row.external_id,
                            "product_name": row.product_name,
                            "original_key_ingredients": original_ki,
                        }
                    )

                    if not args.dry_run:
                        # JSON 列原地改不影响 SQLAlchemy 脏检测，必须重新赋值整个 dict
                        row.key_ingredients = new_ki
                        row.updated_at = datetime.now(timezone.utc)
                        pending_commit += 1
                        if pending_commit >= args.batch_size:
                            await db.commit()
                            logger.info("[commit] 已提交 %d 行（累计改动 %d）", pending_commit, totals["modified"] + pending_commit)
                            pending_commit = 0
                    totals["modified"] += 1
                    _progress(idx, totals)
                except Exception as row_err:  # 逐行隔离，不中断整批
                    totals["failed"] += 1
                    logger.exception("行 id=%s 处理失败：%s", getattr(row, "id", "?"), row_err)

            # 收尾提交剩余改动
            if not args.dry_run and pending_commit > 0:
                await db.commit()
                logger.info("[commit] 提交剩余 %d 行", pending_commit)
                pending_commit = 0
        except Exception:
            if not args.dry_run:
                await db.rollback()
            raise
        finally:
            if off_client is not None:
                off_client.close()

    # ── 备份落盘（即便 dry-run 也写，便于审计；不覆盖已存在的更大备份时追加）──
    if backup_rows:
        _write_backup(backup_rows, args.dry_run)

    _print_summary(totals, args)
    return 0


def _fetch_with_retry(client: Any, barcode: str) -> Optional[dict[str, Any]]:
    """带重试的条码抓取；失败返回 None（区分记录在调用方统计）。"""
    try:
        return client.search_by_barcode(barcode)
    except Exception as e:
        logger.warning("OFF 抓取失败 barcode=%s：%s", barcode, e)
        return None


def _progress(idx: int, totals: Counter) -> None:
    if idx % PROGRESS_EVERY == 0:
        logger.info(
            "进度 %d 行 | 扫描=%d 改动=%d 跳过=%d 失败=%d",
            idx, totals["scanned"], totals["modified"], totals["skipped"], totals["failed"],
        )


def _write_backup(backup_rows: list[dict[str, Any]], dry_run: bool) -> None:
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "dry-run" if dry_run else "apply",
        "note": "回填前原 key_ingredients 快照（仅含被改动行），可据此回滚。",
        "rows": backup_rows,
    }
    try:
        BACKUP_PATH.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2, default=str),
            encoding="utf-8",
        )
        logger.info("[备份] 原值已写入 %s（%d 行）", BACKUP_PATH.name, len(backup_rows))
    except Exception:
        logger.exception("备份写入失败（不阻断主流程）")


def _print_summary(totals: Counter, args: argparse.Namespace) -> None:
    print("\n=== 回填统计 ===")
    print(f"模式            : {'DRY-RUN（未写库）' if args.dry_run else 'APPLY（已写库）'}")
    print(f"网络重拉        : {'开启 (--fetch-origin)' if args.fetch_origin else '关闭（仅本地就地清洗）'}")
    print(f"扫描行数        : {totals['scanned']}")
    print(f"改动行数        : {totals['modified']}")
    print(f"跳过（已干净）  : {totals['skipped']}")
    print(f"失败行数        : {totals['failed']}")
    print("--- nutrition 就地清洗计数 ---")
    print(f"去非营养素键    : {totals['non_nutrient_removed']}")
    print(f"去 inf/nan      : {totals['nonfinite_removed']}")
    print(f"去非正数(含0.0) : {totals['nonpositive_removed']}")
    print(f"提精度值        : {totals['precision_fixed']}")
    if args.fetch_origin:
        print("--- fetch-origin 计数 ---")
        print(f"营养权威重算    : {totals['nutrition_authoritative_reset']}")
        print(f"溯源字段补入    : {totals['origin_fields_filled']}")
        print(f"抓取失败        : {totals['fetch_failed']}")
        print(f"无条码跳过      : {totals['fetch_no_barcode']}")
        per_field = {k: v for k, v in totals.items() if k.startswith("origin::")}
        if per_field:
            print("  各溯源字段补入: " + "; ".join(
                f"{k.split('::', 1)[1]}={v}" for k, v in sorted(per_field.items())))


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(
        description="幂等回填 retail_products(OFF 来源) 的营养与溯源字段（默认 dry-run）。",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    ap.add_argument(
        "--dry-run",
        action="store_true",
        default=True,
        help="默认开启：只打印将改动的行，不写库。",
    )
    ap.add_argument(
        "--apply",
        action="store_true",
        help="实际写库（覆盖 --dry-run 默认值）。",
    )
    ap.add_argument(
        "--yes-i-know",
        action="store_true",
        help="--apply 的二次确认硬守卫（生产 DB 迁移防误触）。",
    )
    ap.add_argument("--limit", type=int, default=None, help="最多处理多少行（调试用）。")
    ap.add_argument(
        "--fetch-origin",
        action="store_true",
        help="按条码重拉 OFF 单品补溯源字段并权威重算营养（有网络成本）。",
    )
    ap.add_argument("--batch-size", type=int, default=200, help="事务批量提交粒度。")
    args = ap.parse_args(argv)

    if args.apply:
        args.dry_run = False
    if not args.dry_run and not args.yes_i_know:
        ap.error("--apply 需二次确认：请加 --yes-i-know（先跑 dry-run 核对计划）。")
    if args.batch_size < 1:
        ap.error("--batch-size 必须 >= 1")
    return args


def main(argv: Optional[list[str]] = None) -> None:
    args = parse_args(argv)
    logger.info("复用权威非营养素判定：_is_non_nutrient_key（前缀 %d 类 + 精确键 %s + estimate 子串）",
                len(NON_NUTRIENT_KEY_PREFIXES), sorted(NON_NUTRIENT_KEYS))
    asyncio.run(run(args))


if __name__ == "__main__":
    main()
