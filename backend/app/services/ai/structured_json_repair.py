"""结构化 JSON 完整性校验与截断修复。

背景
----
LLM 输出配方卡 JSON（以 ```json 代码块包裹）时，若触发 max_tokens 上限或
服务端字符截断，会停在字符串/数组/对象中间，产生「以 ```json 开头但未闭合」
的残缺 JSON。此类内容一旦持久化到 chat_messages 表，前端无法解析，只能显示
「不完整的 JSON 数据」提示 —— 这是历史消息被判定为残缺 JSON 的根因
（证据：chat_messages 中 role='assistant' 且 content LIKE '```json%' 的最近
25 条里有 7 条未闭合，如 id=963 尾缀 `"status`、id=875 尾缀 `"AKT1/NF`、
id=899 尾缀 `"PP`）。

本模块在「LLM 返回后、持久化前」提供三层保障：
    1. 校验：提取 ```json 代码块并尝试 json.loads。
    2. 修复：解析失败时按安全顺序补全 ——
       ① 闭合未闭合字符串 `"`；
       ② 未闭合 key（如 `"status`）补 `: null`；
       ③ 截断在冒号后（值未开始）补 ` null`；
       ④ 去除尾部逗号；
       ⑤ 逆序闭合未配对括号（`}` / `]`）。
    3. 降级：仍无法解析时，把 json 代码块的开标签降级为普通 ``` 代码块，
       确保前端不再按 JSON 卡片解析，从而以 Markdown 文本渲染 ——
       绝不把残缺 JSON 以 ```json 前缀持久化。

约定：配方卡场景通常只有一个 ```json 块；本模块优先处理第一个（即配方卡），
其余按相同规则逐一处理（上限防御）。
"""

from __future__ import annotations

import json
import logging
import re

logger = logging.getLogger(__name__)

_JSON_FENCE_RE = re.compile(r"```json\b")


def _is_key_position(prev_char: str | None, stack: list[str]) -> bool:
    """判断当前打开的字符串是否处于「对象的 key 位置」。

    JSON 中，key 紧跟 `{` 或 `,` 之后，且此时处于对象上下文（栈顶为 `{`）；
    数组上下文（栈顶为 `[`）里 `,` 之后的字符串是元素值，不是 key。
    """
    return (
        prev_char in (None, "{", ",")
        and bool(stack)
        and stack[-1] == "{"
    )


def _repair_json_body(body: str, auto_insert: bool = False) -> str | None:
    """对单个（截断/残缺的）JSON 主体做最佳努力修复。

    返回修复后可被 json.loads 解析的 JSON 字符串；无法安全修复返回 None。

    auto_insert=True 时启用两种容错（对齐前端 endRepairJson）：
      - 遇到不匹配的闭合括号时补插缺失括号（封顶 10 次）；
      - 对象闭合后紧跟 `,` 但外层对象未闭合时补 `}`。
    用于修复 LLM 在 JSON 内部漏闭 `]`/`}` 的畸形输出（证据 id=899/923）。
    """
    stack: list[str] = []
    in_string = False
    escaped = False
    last_nonspace: str | None = None      # 最后一个非空白字符
    open_quote_prev: str | None = None    # 当前未闭合字符串开引号的前一字符
    string_is_key = False                 # 当前未闭合字符串是否为 key
    last_closed_string_is_key = False     # 最近一次闭合的字符串是否为 key
    auto = 0
    out: list[str] = []

    for ch in body:
        if in_string:
            if escaped:
                escaped = False
                out.append(ch)
                continue
            if ch == "\\":
                escaped = True
                out.append(ch)
                continue
            if ch == '"':
                in_string = False
                last_closed_string_is_key = _is_key_position(open_quote_prev, stack)
                out.append(ch)
                continue
            # P0-4：截断常发生在字符串值中途，末尾可能残留原始换行符；
            # JSON 字符串字面量不允许未转义换行，转义为 \\n / \\r（证据 id=811）。
            if ch == "\n":
                out.append("\\n")
                continue
            if ch == "\r":
                out.append("\\r")
                continue
            out.append(ch)
            continue
        if ch == '"':
            in_string = True
            open_quote_prev = last_nonspace
            string_is_key = _is_key_position(open_quote_prev, stack)
            out.append(ch)
            continue
        if ch in "{[":
            stack.append(ch)
            out.append(ch)
            last_nonspace = ch
        elif ch in "}]":
            open_ch = "{" if ch == "}" else "["
            if stack and stack[-1] == open_ch:
                stack.pop()
                out.append(ch)
                last_nonspace = ch
            elif auto_insert and auto < 10 and stack:
                # 补插缺失括号：先闭合栈顶（数组→`]`，对象→`}`），再消费当前字符
                miss = "]" if stack[-1] == "[" else "}"
                out.append(miss)
                stack.pop()
                auto += 1
                if stack and stack[-1] == open_ch:
                    stack.pop()
                    out.append(ch)
                    last_nonspace = ch
                elif stack:
                    miss2 = "]" if stack[-1] == "[" else "}"
                    out.append(miss2)
                    stack.pop()
                    auto += 1
                    if stack and stack[-1] == open_ch:
                        stack.pop()
                        out.append(ch)
                        last_nonspace = ch
                    else:
                        out.append(ch)
                        last_nonspace = ch
                else:
                    out.append(ch)
                    last_nonspace = ch
            else:
                return None  # 括号不匹配且无法自动修复
        else:
            # P0-4：LLM 偶发在「对象闭合后紧跟 , 但外层对象未闭合」处漏掉 `}`，
            # 典型如 `...]}]},`（edges 数组闭合后本应再补 `}` 却直接逗号进入下一 block）。
            if (
                auto_insert
                and auto < 10
                and ch == ","
                and stack
                and stack[-1] == "{"
                and last_nonspace == "}"
            ):
                out.append("}")
                stack.pop()
                auto += 1
            out.append(ch)
            if not ch.isspace():
                last_nonspace = ch

    repaired = "".join(out)
    if in_string:
        # ① 闭合未闭合字符串；孤立反斜杠先剥离，避免转义吞掉闭合引号
        if escaped:
            repaired = repaired[:-1]
        repaired += '"'
        # ② 未闭合 key 补 ": null"
        if string_is_key:
            repaired += ": null"
    elif last_nonspace == ":":
        # ③ 截断在 key 冒号之后、值尚未开始 → 补 null 值
        repaired += " null"
    elif last_nonspace == '"' and last_closed_string_is_key:
        # 完整 key 字符串已闭合但缺值 → 补 ": null"
        repaired += ": null"

    # ④ 去除尾部逗号/空白
    repaired = repaired.rstrip()
    repaired = repaired.rstrip(",").rstrip()
    # ⑤ 逆序闭合未配对括号
    closers = "".join("}" if o == "{" else "]" for o in reversed(stack))
    repaired += closers

    try:
        json.loads(repaired)
        return repaired
    except Exception:
        return None


def _find_json_block(text: str) -> tuple[int, int, str] | None:
    """定位第一个 ```json 代码块。

    返回 (body_start, body_end, body)：
      body_start —— JSON 主体起点（第一个 `{` 或 `[`，跳过开标签与可能的引导文字）；
      body_end   —— 闭合 ``` 的位置，或 len(text)（无闭合 → 截断块）；
      body       —— 待校验的 JSON 主体文本。
    未找到 ```json 块或主体时返回 None。
    """
    m = _JSON_FENCE_RE.search(text)
    if not m:
        return None
    open_fence_end = m.end()
    i_brace = text.find("{", open_fence_end)
    i_bracket = text.find("[", open_fence_end)
    candidates = [x for x in (i_brace, i_bracket) if x >= 0]
    if not candidates:
        return None
    body_start = min(candidates)
    close = text.find("```", body_start)
    if close >= 0:
        body_end = close
        body = text[body_start:close]
    else:
        body_end = len(text)
        body = text[body_start:]
    return body_start, body_end, body


def repair_truncated_json(content: str) -> str:
    """兼容接口：修复截断的 ```json 配方卡；无法修复时原样返回（调用方决定降级）。

    与 chat.py 旧 `_repair_truncated_json` 行为对齐：仅处理以 ```json 开头的
    首个配方卡块；修复成功会补全闭合 ``` 围栏；失败返回原文本。
    """
    if not content or "```json" not in content:
        return content
    found = _find_json_block(content)
    if not found:
        return content
    body_start, body_end, body = found
    try:
        json.loads(body)
        return content  # 已可解析，无需修复
    except Exception:
        pass
    repaired = _repair_json_body(body) or _repair_json_body(body, auto_insert=True)
    if repaired is None:
        return content
    tail = content[body_end:]
    if not tail.lstrip().startswith("```"):
        # 截断块：补全闭合围栏，形成完整 Markdown 代码块
        tail = (tail.rstrip() + "\n```") if tail.strip() else "\n```"
    logger.info("[JSONRepair] 修复截断 JSON 代码块: %d → %d 字符", len(body), len(repaired))
    return content[:body_start] + repaired + tail


def ensure_valid_json_or_markdown(text: str) -> tuple[str, bool]:
    """确保文本中不存在「无法解析的 ```json 代码块」。

    返回 (安全文本, 是否发生变化)。策略：
      - 每个 ```json 块若 json.loads 成功 → 保持不变；
      - 解析失败 → 尝试 _repair_json_body；成功则用修复后的 JSON 替换；
      - 仍失败 → 将 ```json 开标签降级为普通 ``` 代码块，使前端按 Markdown
        文本渲染而非尝试解析 JSON 卡片，绝不持久化残缺 JSON。
    """
    if not text or "```json" not in text:
        return text, False

    result = text
    changed = False
    # 防御：最多处理 8 个 json 块（配方卡场景通常仅 1 个）
    for _ in range(8):
        found = _find_json_block(result)
        if not found:
            break
        body_start, body_end, body = found
        try:
            json.loads(body)
            continue  # 该块可解析，跳过
        except Exception:
            pass
        repaired = _repair_json_body(body) or _repair_json_body(body, auto_insert=True)
        if repaired is not None:
            tail = result[body_end:]
            if not tail.lstrip().startswith("```"):
                tail = (tail.rstrip() + "\n```") if tail.strip() else "\n```"
            result = result[:body_start] + repaired + tail
            changed = True
            logger.info("[JSONRepair] 修复截断 JSON 代码块: %d → %d 字符", len(body), len(repaired))
        else:
            # 降级：去掉 json 语言标记 → 普通 Markdown 代码块
            idx = result.find("```json", max(0, body_start - 20))
            if idx >= 0:
                result = result[:idx] + "```" + result[idx + len("```json"):]
                changed = True
                logger.warning("[JSONRepair] JSON 无法修复，降级为 Markdown 代码块，避免持久化残缺 JSON")
            else:
                break
    return result, changed
