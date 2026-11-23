"""
活性度量单点读适配器（P0 活性度量重构 · S2 后端读适配）

全库唯一实现点，供 API 读 / 双写 / 回填脚本复用。职责：

1. resolve_activity(row) —— 把一行活性肽（ORM 对象或 dict）解析成规范化度量视图：
   {measure_type, value_numeric, value_unit, potency_direction, activity_display}
   读优先级：value_numeric + value_unit 非空则用新字段；否则回退 activity_value/activity_unit。
2. 单位归一（μ/µ→u、μmol/L→uM 等）。
3. 从 activity_unit / activity_value 抽 measure_type 关键词（IC50/Ki/MIC/%...）。
4. dose / substrate 解析（"μg/mL MIC"、"%DPPH@0.5mg/mL"、"mM COX-2 IC50"）。
5. potency_direction 归一 + strength_sort_key(row)（方向归一化的排序键，强→弱）。

铁律：只读真实列，绝不编造度量/方向数据。value_numeric 未回填前，结构化值回退解析
activity_value 的前导数字（仅用于排序/展示，不落库）；measure_type 无法判定时不臆测
 potency 方向，保持 UNSPECIFIED 且展示不加工度量前缀。

注意：本模块不 import ORM 模型（避免与 S0 并行加列耦合）。一律用 getattr/dict.get
访问新列（measure_type/value_numeric/value_unit/assay_*/potency_direction/needs_review），
列尚未由 S0 建好时安全返回 None，代码按列存在写、运行时优雅降级。
"""
from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

# ── potency_direction 三值 ──────────────────────────────────────────────
LOWER_IS_STRONGER = "LOWER_IS_STRONGER"  # 浓度越低越强：IC50/Ki/MIC/EC50...
HIGHER_IS_STRONGER = "HIGHER_IS_STRONGER"  # 百分比越高越强：%inhibition/%activity
UNSPECIFIED = "UNSPECIFIED"
_KNOWN_DIRECTIONS = {LOWER_IS_STRONGER, HIGHER_IS_STRONGER, UNSPECIFIED}

# ── 度量类型关键词（顺序敏感：先长后短、先特异后泛化）──────────────────
#   code → (匹配正则, 是否 LOWER_IS_STRONGER)
_MEASURE_PATTERNS: list[tuple[str, re.Pattern[str], bool]] = [
    ("IC50", re.compile(r"ic\s*-?\s*50|ic\s*₅₀", re.I), True),
    ("IC90", re.compile(r"ic\s*-?\s*90", re.I), True),
    ("EC50", re.compile(r"ec\s*-?\s*50|ed\s*-?\s*50", re.I), True),
    ("EC90", re.compile(r"ec\s*-?\s*90", re.I), True),
    ("KI", re.compile(r"\bki\b|\bk\s*i\s*值", re.I), True),
    ("MIC", re.compile(r"\bmic\b", re.I), True),
    ("MBC", re.compile(r"\bmbc\b", re.I), True),
    ("PERCENT", re.compile(r"%|percent|抑制率|抑制活性|活性百分|inhibition", re.I), False),
]

# measure_type code → 人类可读标签（展示用）
MEASURE_LABELS: dict[str, str] = {
    "IC50": "IC50",
    "IC90": "IC90",
    "EC50": "EC50",
    "EC90": "EC90",
    "KI": "Ki",
    "MIC": "MIC",
    "MBC": "MBC",
    "PERCENT": "",
    # UNSPECIFIED → 无标签（不显示度量前缀）
}

_LOWER_MEASURES = {code for code, _, low in _MEASURE_PATTERNS if low}
_HIGHER_MEASURES = {code for code, _, low in _MEASURE_PATTERNS if not low}

# ── 单位归一表：归一 key(去空白、μ/µ→u、小写) → 规范展示 unit ────────────
_UNIT_ALIASES: dict[str, str] = {
    "um": "uM", "umol/l": "uM", "umol": "uM",
    "nm": "nM", "nmol/l": "nM", "nmol": "nM",
    "mm": "mM", "mmol/l": "mM", "mmol": "mM",
    "m": "M", "mol/l": "M", "mol": "M",
    "ug/ml": "ug/mL", "μg/ml": "ug/mL", "µg/ml": "ug/mL",
    "mg/ml": "mg/mL", "g/ml": "g/mL",
    "ug/l": "ug/L", "mg/l": "mg/L", "g/l": "g/L",
    "%": "%", "percent": "%",
    "iu/mg": "IU/mg", "iu/ml": "IU/mL",
    "teac": "uM TEAC",
}

# 数值提取：去掉度量关键词后取第一个数字（避免把 "IC50" 里的 50 当值）
_NUM_RE = re.compile(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?")
# "@剂量" 片段：@0.5mg/mL → dose=0.5, unit=mg/mL
_DOSE_RE = re.compile(r"@\s*([-+]?\d*\.?\d+)\s*([a-zA-Zμµ%°/]+)?")


def _get(row, key: str):
    """从 ORM 对象或 dict 安全取列值；不存在/未建列返回 None。"""
    if isinstance(row, dict):
        return row.get(key)
    return getattr(row, key, None)


def _as_str(v) -> str:
    return v.strip() if isinstance(v, str) else ("" if v is None else str(v).strip())


def _to_float(v) -> float | None:
    """把 NUMERIC/Decimal/float/int/纯数字字符串安全转 float；失败/空返回 None。"""
    if v is None:
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, Decimal):
        try:
            return float(v)
        except (ValueError, InvalidOperation):
            return None
    s = _as_str(v)
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def normalize_unit(unit: str | None) -> str | None:
    """单位归一：μ/µ→u、μmol/L→uM、μg/mL→ug/mL 等。无法识别时回退去噪后的原文。

    - 含 "%" → 单位即百分比，返回 "%"（底物如 DPPH 由 parse_assay_context 捕获）。
    - 否则剥掉度量关键词（IC50/MIC/...）与剂量片段（@...），命中别名表返回规范写法；
      再尝试首 token 命中（"mM COX-2 IC50"→mM、"μM TEAC"→uM）；
      都不中则返回去噪后的基础单位（诚实回显，不臆造）。
    """
    s = _as_str(unit)
    if not s:
        return None
    # 剥掉 @剂量片段，只取 @ 左侧单位部分
    base = s.split("@", 1)[0].strip()
    if not base:
        return None
    if "%" in base:
        return "%"
    # 剥掉浓度型度量关键词（避免 "μg/mL MIC"/"mM COX-2 IC50" 污染单位；% 已单独处理）
    cleaned = base
    for code, pat, _ in _MEASURE_PATTERNS:
        if code == "PERCENT":
            continue
        cleaned = pat.sub(" ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -/.,")
    if not cleaned:
        return base

    def _key(tok: str) -> str:
        return tok.replace("μ", "u").replace("µ", "u").strip().lower()

    collapsed = _key(cleaned)
    if collapsed in _UNIT_ALIASES:
        return _UNIT_ALIASES[collapsed]
    tokens = cleaned.split()
    if tokens and _key(tokens[0]) in _UNIT_ALIASES:
        return _UNIT_ALIASES[_key(tokens[0])]
    return cleaned


def detect_measure_type(*texts: str) -> str | None:
    """从若干文本（unit / activity_value / measure 列）抽 measure_type code。

    按特异度顺序匹配；命中返回 code（如 IC50/MIC/PERCENT），无命中返回 None。
    """
    blob = " ".join(t for t in (_as_str(x) for x in texts) if t)
    if not blob:
        return None
    for code, pat, _ in _MEASURE_PATTERNS:
        if pat.search(blob):
            return code
    return None


def _direction_from_measure(measure_type: str | None) -> str:
    if measure_type in _LOWER_MEASURES:
        return LOWER_IS_STRONGER
    if measure_type in _HIGHER_MEASURES:
        return HIGHER_IS_STRONGER
    return UNSPECIFIED


def parse_assay_context(unit: str | None) -> dict:
    """从 activity_unit 解析剂量/底物上下文（不臆测，抽不到为 None）。

    支持形态：
      "μg/mL MIC"          → {substrate:None, dose:None, dose_unit:None}
      "%DPPH@0.5mg/mL"     → {substrate:"DPPH", dose:0.5, dose_unit:"mg/mL"}
      "mM COX-2 IC50"      → {substrate:"COX-2", dose:None, dose_unit:None}
      "%inhibition@1mg/mL" → {substrate:"inhibition", dose:1.0, dose_unit:"mg/mL"}
    """
    s = _as_str(unit)
    out = {"substrate": None, "assay_dose": None, "assay_dose_unit": None}
    if not s:
        return out

    substrate_part = s
    if "@" in s:
        left, _, right = s.partition("@")
        substrate_part = left
        m = _DOSE_RE.search("@" + right)
        if m:
            out["assay_dose"] = _to_float(m.group(1))
            du = _as_str(m.group(2))
            out["assay_dose_unit"] = du or None
    # substrate：去掉度量关键词、剂量片段与单位 token（μ/µ 先折叠为 u 便于匹配）
    sub = substrate_part
    for code, pat, _ in _MEASURE_PATTERNS:
        sub = pat.sub(" ", sub)
    sub = sub.replace("μ", "u").replace("µ", "u")
    sub = re.sub(r"@\s*[-+]?\d*\.?\d+\s*[a-zA-Z%°/]*", " ", sub)
    sub = re.sub(r"\b(um|nm|mm|cm|dm|mol/l|mol|ug|mg|g|kg|ml|l|iu|teac|%|"
                 r"ic50|ic90|ec50|ec90|ki|mic|mbc|ed50)\b", " ", sub, flags=re.I)
    sub = re.sub(r"\s+", " ", sub).strip(" -/.,")
    # 残留若不含字母（纯单位/数字碎片）→ 视为无底物
    if not re.search(r"[A-Za-z]", sub):
        sub = ""
    out["substrate"] = sub or None
    return out


def _parse_number_from_value(activity_value: str) -> float | None:
    """从自由文本 activity_value 抽前导数值（如 "10.54±1.38"→10.54、"IC50 = 12.3"→12.3）。

    仅用于排序/展示回退，不作为落库度量值；抽不到返回 None（诚实，不编造）。
    """
    s = _as_str(activity_value)
    if not s:
        return None
    # 先剔除度量关键词，避免 "IC50 = 12.3" 误取 50
    stripped = s
    for _, pat, _ in _MEASURE_PATTERNS:
        stripped = pat.sub(" ", stripped)
    m = _NUM_RE.search(stripped)
    return _to_float(m.group(0)) if m else None


def _fmt_num(v: float) -> str:
    """数值展示：整数不带小数点，小数保留最多 4 位并去尾零。"""
    if v == int(v):
        return str(int(v))
    s = f"{v:.4f}".rstrip("0").rstrip(".")
    return s


def _raw_has_measure(raw: str, measure_type: str | None) -> bool:
    """判断原始 activity_value 文本是否已含度量前缀（避免展示重复 "IC50 IC50 12.3"）。"""
    if not measure_type or measure_type == UNSPECIFIED:
        return True
    label = MEASURE_LABELS.get(measure_type)
    if not label:
        return True
    return bool(re.search(re.escape(label).replace(r"\ ", r"\s*"), raw, re.I))


def resolve_activity(row) -> dict:
    """单点解析一行活性肽 → 规范化度量视图（全库唯一实现点）。

    读优先级：
      1) value_numeric + value_unit 非空 → 用新字段（结构化权威值）。
      2) 否则回退 activity_value / activity_unit（value_numeric 未回填前）。

    返回 dict：
      measure_type     : 规范 code（IC50/Ki/MIC/PERCENT/...）或 UNSPECIFIED
      value_numeric    : float | None（新列优先，回退解析 activity_value 前导数）
      value_unit       : 归一后的展示单位（uM/nM/%/ug/mL/...）或 None
      potency_direction: LOWER_IS_STRONGER / HIGHER_IS_STRONGER / UNSPECIFIED
      activity_display : 人类可读展示串（UNSPECIFIED 不加度量前缀；未回填时回退原文）
    """
    activity_value_raw = _as_str(_get(row, "activity_value"))
    activity_unit_raw = _as_str(_get(row, "activity_unit"))
    value_numeric_col = _to_float(_get(row, "value_numeric"))
    value_unit_col = _as_str(_get(row, "value_unit"))
    measure_type_col = _as_str(_get(row, "measure_type"))
    potency_col = _as_str(_get(row, "potency_direction"))

    has_new_numeric = value_numeric_col is not None

    # 单位：优先 value_unit 列，回退 activity_unit 归一
    unit = normalize_unit(value_unit_col) or normalize_unit(activity_unit_raw)

    # measure_type：优先新列（且非 UNSPECIFIED），回退从 unit/value 文本抽关键词
    measure_type = measure_type_col if measure_type_col else None
    if not measure_type or measure_type == UNSPECIFIED:
        derived = detect_measure_type(activity_unit_raw, activity_value_raw)
        measure_type = derived or (measure_type_col or UNSPECIFIED)
    measure_type = measure_type or UNSPECIFIED

    # potency_direction：新列(非默认值) 优先 → 从 measure 推导 → UNSPECIFIED
    if potency_col in _KNOWN_DIRECTIONS and potency_col != UNSPECIFIED:
        potency_direction = potency_col
    else:
        potency_direction = _direction_from_measure(measure_type)

    # value_numeric：新列优先，回退解析 activity_value（不落库，仅排序/展示）
    value_numeric = value_numeric_col
    if value_numeric is None:
        value_numeric = _parse_number_from_value(activity_value_raw)

    # activity_display：诚实展示，measure=UNSPECIFIED 不加度量前缀
    activity_display = _build_display(
        measure_type, value_numeric, unit, activity_value_raw,
        has_new_numeric=has_new_numeric,
    )

    return {
        "measure_type": measure_type,
        "value_numeric": value_numeric,
        "value_unit": unit,
        "potency_direction": potency_direction,
        "activity_display": activity_display,
    }


def _build_display(measure_type, value_numeric, unit, raw_value, *, has_new_numeric):
    label = MEASURE_LABELS.get(measure_type) if measure_type else None
    label = label or ""

    # 新字段可用：结构化数值 + 单位 + 度量前缀
    if has_new_numeric and value_numeric is not None:
        core = f"{_fmt_num(value_numeric)} {unit}".strip() if unit else _fmt_num(value_numeric)
        return f"{label} {core}".strip() if label else core

    # 回退：value_numeric 未回填，诚实回显原始 activity_value（不编造结构化值）
    raw = _as_str(raw_value)
    if raw:
        if label and not _raw_has_measure(raw, measure_type):
            return f"{label} {raw}".strip()
        return raw

    # 仅单位无值
    if unit:
        return f"{label} {unit}".strip() if label else unit
    return label or None


def strength_sort_key(row) -> tuple[int, float]:
    """方向归一化排序键（升序 = 强→弱），供 Python 侧排序复用。

    - LOWER_IS_STRONGER：value_numeric 升序（值小=强，排前）。
    - HIGHER_IS_STRONGER：value_numeric 取负升序（值大=强，排前）。
    - UNSPECIFIED：沉到有方向数据之后。
    - 无数值：沉到最后。
    """
    a = resolve_activity(row)
    pd, v = a["potency_direction"], a["value_numeric"]
    if v is None:
        return (2, 0.0)
    if pd == LOWER_IS_STRONGER:
        return (0, v)
    if pd == HIGHER_IS_STRONGER:
        return (0, -v)
    return (1, 0.0)


__all__ = [
    "LOWER_IS_STRONGER",
    "HIGHER_IS_STRONGER",
    "UNSPECIFIED",
    "MEASURE_LABELS",
    "resolve_activity",
    "normalize_unit",
    "detect_measure_type",
    "parse_assay_context",
    "strength_sort_key",
]
