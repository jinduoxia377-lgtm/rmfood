"""
structured_json_repair 单测：截断/残缺 JSON 配方卡的后端持久化前修复。

背景（P0-4）：
  chat_messages 表 role='assistant' 且 content LIKE '```json%' 的最近 25 条里
  有 7 条未闭合（id=963 尾缀 `"status`、id=875 尾缀 `"AKT1/NF`、id=899 尾缀 `"PP` 等），
  前端只能显示「不完整的 JSON 数据」警告。本测试保证后端在持久化前用
  ensure_valid_json_or_markdown 修复或降级，绝不残留无法解析的 ```json 块。

夹具：frontend/src/components/ai/features/components/structured/__tests__/truncated-fixtures.json
  （从 chat_messages 提取的 7 条真实截断/畸形配方卡：id = 875, 893, 897, 899, 923, 935, 963）。
"""
import json
import re
from pathlib import Path

import pytest

from app.services.ai.structured_json_repair import (
    ensure_valid_json_or_markdown,
    repair_truncated_json,
)

_FIXTURES_PATH = (
    Path(__file__).resolve().parents[2]
    / "frontend"
    / "src"
    / "components"
    / "ai"
    / "features"
    / "components"
    / "structured"
    / "__tests__"
    / "truncated-fixtures.json"
)


@pytest.fixture(scope="module")
def fixtures() -> list[dict]:
    assert _FIXTURES_PATH.exists(), f"夹具文件不存在: {_FIXTURES_PATH}"
    with open(_FIXTURES_PATH, encoding="utf-8") as f:
        data = json.load(f)
    assert len(data) >= 7, f"夹具应至少 7 条，实际 {len(data)}"
    return data


def _has_broken_json_block(text: str) -> bool:
    """判断文本中是否仍残留「无法解析的 ```json 代码块」。"""
    if "```json" not in text:
        return False
    m = re.search(r"```json\s*\n?([\s\S]*?)(```|$)", text)
    if not m:
        return False
    try:
        json.loads(m.group(1).strip())
        return False
    except Exception:
        return True


def _extract_json_body(text: str) -> str | None:
    """从含 ```json 围栏的文本中提取首个 JSON 主体（以 { 开头）。"""
    m = re.search(r"```json\s*\n?([\s\S]*?)(```|$)", text)
    if not m:
        return None
    body = m.group(1).strip()
    return body if body.startswith("{") else None


def test_repair_truncated_json_fixes_majority(fixtures):
    """repair_truncated_json 应能修复大多数真实截断数据为可解析 JSON。"""
    repaired_count = 0
    for fx in fixtures:
        repaired = repair_truncated_json(fx["content"])
        if repaired is not None and repaired != fx["content"]:
            body = _extract_json_body(repaired)
            assert body is not None, f"id={fx['id']} 修复结果未含 JSON 主体"
            parsed = json.loads(body)
            assert isinstance(parsed, dict)
            repaired_count += 1
    # 至少 6/7 应能修复（875 为深层漏闭括号畸形，由降级兜底）
    assert repaired_count >= 6, f"仅修复 {repaired_count}/{len(fixtures)}"


def test_ensure_valid_leaves_no_broken_json_block(fixtures):
    """ensure_valid_json_or_markdown 后不应残留无法解析的 ```json 块（7/7）。"""
    for fx in fixtures:
        safe, changed = ensure_valid_json_or_markdown(fx["content"])
        assert not _has_broken_json_block(safe), (
            f"id={fx['id']} 仍残留无法解析的 ```json 块"
        )
        assert changed, f"id={fx['id']} 应被修复或降级（changed=True）"


def test_ensure_valid_preserves_parseable(fixtures):
    """已可解析的完整 JSON 代码块不应被误改。"""
    complete = '```json\n{"responseType":"recommendation","title":"t","blocks":[{"type":"header","data":{"title":"t"}}]}\n```'
    safe, changed = ensure_valid_json_or_markdown(complete)
    assert safe == complete
    assert changed is False


def test_repair_handles_unclosed_string_with_newline():
    """字符串值中途截断且残留换行符：应转义换行并修复（id=811 场景）。"""
    truncated = (
        '```json\n{"responseType":"recommendation","title":"x","blocks":['
        '{"type":"ingredient-detail","data":{"name":"葛根","efficacy":"解肌退热、生津止渴、升阳'
    )
    repaired = repair_truncated_json(truncated)
    assert repaired is not None
    body = _extract_json_body(repaired)
    assert body is not None
    parsed = json.loads(body)
    assert parsed["blocks"][0]["type"] == "ingredient-detail"


def test_repair_auto_inserts_missing_brace():
    """内部漏闭 `}`（如 `]}]},` 后直接进入下一 block）应自动补插（id=923 场景）。"""
    truncated = (
        '```json\n{"responseType":"recommendation","title":"x","blocks":['
        '{"type":"synergy-chart","data":{"type":"hierarchy","nodes":[],"edges":[]},'
        '{"type":"data-table","data":{"title":"t","columns":[],"rows":[]}}'
    )
    repaired = repair_truncated_json(truncated)
    assert repaired is not None
    body = _extract_json_body(repaired)
    assert body is not None
    parsed = json.loads(body)
    assert len(parsed["blocks"]) == 2
