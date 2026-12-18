"""公开面泄漏收口的共享投影工具（酶种打码 / 机密键剥离）。

背景：`bioactive_peptides.hydrolysis_enzyme`（酶种，含商品酶名与通用蛋白酶名）
属企业机密（方案 S1/S3 拍板「一律隐藏」）。除了活性肽列表/详情/导出，
匿名可访问的聚合端点（排行、仪表盘概览、交叉检索）同样会把它带出去，
故把「词表 + 打码 + 递归剥离」集中到本模块，各路由在**响应组装层**调用，
不改聚合 SQL（内部看板口径不变）。

用法（匿名时投影，登录时原样返回内部视图）::

    from ._redaction import project_for_viewer

    return project_for_viewer(payload, is_authenticated=current_user is not None)
"""
from __future__ import annotations

import re

# 匿名视角需要打码的酶种词表（商品酶名 + 通用蛋白酶名，含中文）。
# 与 backend/tests/api/test_peptides_redaction.py 的 ENZYME_TOKENS 保持一致。
ENZYME_TOKENS = (
    "Alcalase", "Flavourzyme", "Protamex", "Papain", "Bromelain",
    "Thermolysin", "Trypsin", "Pepsin", "Neutrase", "Corolase", "Collagenase",
    "胰蛋白酶", "风味酶", "碱性蛋白酶",
)

# 需要整键删除的机密字段名（酶种一律不下发，任何嵌套层级都删）
SECRET_KEYS = frozenset({"hydrolysis_enzyme"})

# 打码占位符（与 peptides.py 一致，便于前端识别「已脱敏」而非「数据缺失」）
PLACEHOLDER = "〔酶种已隐去〕"

ENZYME_RE = re.compile("|".join(re.escape(t) for t in ENZYME_TOKENS), re.IGNORECASE)


def redact_enzyme_text(text):
    """把文本中的酶种名替换为占位符（非字符串/空串原样返回）。"""
    if not isinstance(text, str) or not text:
        return text
    return ENZYME_RE.sub(PLACEHOLDER, text)


def strip_enzyme_payload(obj):
    """递归剥离机密键，并对所有字符串值做酶种打码。

    支持 dict / list / tuple / 标量；dict 的**键**也做打码
    （概览的酶种分布曾以酶名为 key）。同名键打码后若撞车，数值型值做累加，
    避免「两个酶被打成同一个键」时静默丢计数。
    返回新对象，不修改入参（避免污染缓存或调用方复用的数据）。
    """
    if isinstance(obj, dict):
        out: dict = {}
        for k, v in obj.items():
            if isinstance(k, str) and k in SECRET_KEYS:
                continue
            new_key = redact_enzyme_text(k) if isinstance(k, str) else k
            new_val = strip_enzyme_payload(v)
            if new_key in out and isinstance(out[new_key], (int, float)) and isinstance(new_val, (int, float)):
                out[new_key] += new_val
            else:
                out[new_key] = new_val
        return out
    if isinstance(obj, (list, tuple)):
        return [strip_enzyme_payload(v) for v in obj]
    if isinstance(obj, str):
        return redact_enzyme_text(obj)
    return obj


def project_for_viewer(payload, *, is_authenticated: bool):
    """按查看者身份投影响应：匿名 → 剥离+打码；登录 → 原样返回（内部视图）。"""
    if is_authenticated:
        return payload
    return strip_enzyme_payload(payload)
