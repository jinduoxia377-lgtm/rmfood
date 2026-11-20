"""术语库阶段 2 验收探针：/statistics 性能与契约、/export 契约与边界。

用法：
    python backend/scripts/verify_terminology_stage2.py
    # 或指定后端地址与令牌
    RMFOOD_API=http://127.0.0.1:8000 python backend/scripts/verify_terminology_stage2.py --token <JWT>

只读：仅 GET，不写库。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = os.getenv("RMFOOD_API", "http://127.0.0.1:8000")
TERM = API + "/api/v1/terminology"
DEFAULT_TOKEN = os.getenv("RMFOOD_TEST_TOKEN", "")

FAILURES: list[str] = []


def get(path: str, token: str | None, expect: int = 200) -> tuple[int, object, int]:
    url = TERM + path
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, headers=headers)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read().decode("utf-8")
            code = resp.status
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        code = exc.code
    except Exception as exc:  # noqa: BLE001
        print(f"  [EXC] GET {path} -> {exc}")
        FAILURES.append(f"{path} 连接异常：{exc}")
        return 0, None, 0
    ms = int((time.perf_counter() - t0) * 1000)
    try:
        body = json.loads(raw)
    except Exception:  # noqa: BLE001
        body = raw[:200]
    status = "OK " if code == expect else "FAIL"
    if code != expect:
        FAILURES.append(f"{path} 期望 {expect} 实际 {code}")
    print(f"  [{status}] GET {path:<52} {code} {ms:>5}ms")
    return code, body, ms


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--token", default=DEFAULT_TOKEN)
    args = parser.parse_args()
    if not args.token:
        print("缺少令牌：请通过 --token 或 RMFOOD_TEST_TOKEN 提供")
        return 2

    print("① /statistics 契约与耗时（连续 3 次）")
    times = []
    for _ in range(3):
        _, body, ms = get("/statistics", args.token)
        times.append(ms)
        data = (body or {}).get("data") or {}
        stats = data.get("category_stats") or []
        total_terms = data.get("total_terms")
        total_cats = data.get("total_categories")
        if stats and total_terms is not None:
            if sum(item["term_count"] for item in stats) != total_terms:
                FAILURES.append("statistics: sum(term_count) != total_terms")
            if len(stats) != total_cats:
                FAILURES.append("statistics: len(category_stats) != total_categories")
            if not any(item["term_count"] == 0 for item in stats):
                FAILURES.append("statistics: 缺少 term_count=0 的分类")
            print(f"     totals: terms={total_terms} cats={total_cats} variants={data.get('total_variants')} "
                  f"validations={data.get('total_validations')} cat_stats={len(stats)}")
    print(f"     耗时: {times} ms（中位数 {sorted(times)[1]}ms）")

    print("② /export 契约")
    code, body, ms = get("/export", args.token)
    data = (body or {}).get("data") or {}
    terms = data.get("terms") or []
    for key in ("version", "generated_at", "total", "terms"):
        if key not in data:
            FAILURES.append(f"export: 缺少字段 {key}")
    if data.get("total") != len(terms):
        FAILURES.append("export: total != len(terms)")
    if terms:
        sample = terms[0]
        for key in ("id", "term", "category", "definition", "synonyms", "related_terms", "is_standard"):
            if key not in sample:
                FAILURES.append(f"export: 条目缺少字段 {key}")
        if not isinstance(sample.get("synonyms"), list) or not isinstance(sample.get("related_terms"), list):
            FAILURES.append("export: synonyms/related_terms 非数组")
    print(f"     version={data.get('version')} total={data.get('total')} 条目数={len(terms)}")

    print("③ /export?category_id=2000（只应返回该分类）")
    _, body2, _ = get("/export?category_id=2000", args.token)
    terms2 = ((body2 or {}).get("data") or {}).get("terms") or []
    cats = {t.get("category") for t in terms2}
    print(f"     total={len(terms2)} 分类集合={cats}")
    if len(cats) > 1:
        FAILURES.append(f"export: category_id 过滤失效 -> {cats}")

    print("④ /export?updated_since=2030-01-01T00:00:00Z（应为 0）")
    _, body3, _ = get("/export?" + urllib.parse.urlencode({"updated_since": "2030-01-01T00:00:00Z"}), args.token)
    total3 = ((body3 or {}).get("data") or {}).get("total")
    print(f"     total={total3}")
    if total3 != 0:
        FAILURES.append("export: 未来时间过滤未生效")

    print("⑤ /export?updated_since=not-a-date（应 400）")
    get("/export?" + urllib.parse.urlencode({"updated_since": "not-a-date"}), args.token, expect=400)

    print("⑥ /export 匿名（应 401）")
    get("/export", None, expect=401)

    print("⑦ 既有端点回归（抽样）")
    get("/categories", args.token)
    get("/terms?page=1&page_size=3", args.token)
    get("/search?query=%E9%BB%84%E8%8A%AA&limit=3", args.token)

    print()
    if FAILURES:
        print(f"❌ 失败 {len(FAILURES)} 项：")
        for item in FAILURES:
            print("   -", item)
        return 1
    print("✅ 全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
