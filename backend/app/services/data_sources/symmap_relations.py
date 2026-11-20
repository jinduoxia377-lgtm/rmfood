"""SymMap 关系边抓取器（compound→target→disease）

端点：POST http://www.symmap.org/related_components/
  headers: X-Requested-With: XMLHttpRequest（必需）
  form: rrid(源实体 SMIT/SMTT/...) + table_name(Gene/Disease/Mol/Herb) + filter(成分''/疾病'0')
实体码：SMHB=herb / SMIT=ingredient(Mol) / SMTT=target(Gene) / SMDE=disease

尊重式限速：单进程串行，1 req/s + 抖动；502 重试退避（3 次指数）。绝不并发轰炸 SymMap。
数据性质：SymMap 关系多为计算预测/文献关联，非临床验证疗效（导入时另行分级标注）。
"""
from __future__ import annotations

import json
import logging
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Optional

logger = logging.getLogger(__name__)

_BASE_URL = "http://www.symmap.org/related_components/"
_HEADERS = {
    "X-Requested-With": "XMLHttpRequest",
    "User-Agent": "Mozilla/5.0 (RMFOODFP research; SymMap data integration; academic use)",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "Referer": "http://www.symmap.org/",
}
_MIN_INTERVAL = 1.0  # 1 req/s 基线
_last_req_ts = [0.0]

_TAG_RE = re.compile(r"<[^>]+>")


def _throttle() -> None:
    """串行限速：距上次请求至少 _MIN_INTERVAL + 抖动。"""
    wait = _MIN_INTERVAL + random.uniform(0.0, 0.3) - (time.time() - _last_req_ts[0])
    if wait > 0:
        time.sleep(wait)
    _last_req_ts[0] = time.time()


def _clean_evidence(raw: Any) -> str:
    """SymMap evidence 是带 HTML 标签的自由文本，剥标签留纯文本（截断）。"""
    txt = _TAG_RE.sub("", str(raw or "")).strip()
    return txt[:500]


def _to_float(v: Any) -> Optional[float]:
    """SymMap score 安全转 float，非法返回 None。"""
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def fetch_related(rrid: str, table_name: str, filter_: str, retries: int = 3) -> Optional[list[dict]]:
    """抓一个实体的关系边，返回 list[dict]；重试耗尽/无数据返回 None。"""
    form = urllib.parse.urlencode({"rrid": rrid, "table_name": table_name, "filter": filter_}).encode()
    for attempt in range(retries):
        _throttle()
        try:
            req = urllib.request.Request(_BASE_URL, data=form, headers=_HEADERS, method="POST")
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8", "replace"))
            if isinstance(data, dict):
                return data.get("data") or []
            if isinstance(data, list):
                return data
            return []
        except urllib.error.HTTPError as e:
            if e.code == 502 and attempt < retries - 1:
                time.sleep(2 ** attempt)
                continue
            logger.warning("SymMap fetch %s/%s HTTP %s", rrid, table_name, e.code)
            return None
        except Exception as e:  # noqa: BLE001
            if attempt < retries - 1:
                time.sleep(2 ** attempt)
                continue
            logger.warning("SymMap fetch %s/%s failed: %s", rrid, table_name, e)
            return None
    return None


def compound_targets(smit_id: str) -> Optional[list[dict]]:
    """成分 SMITxxxx → 靶点(Gene) 边。filter=''"""
    return fetch_related(smit_id, "Gene", "")


def target_diseases(smtt_id: str) -> Optional[list[dict]]:
    """靶点 SMTTxxxx → 疾病(Disease) 边。filter='0'（实测定，filter='' 疾病首请求易 502）"""
    return fetch_related(smtt_id, "Disease", "0")


def classify_evidence(evidence_text: str) -> str:
    """自建证据分级（SymMap 无原生 tier，按 evidence 文本粗分）。

    🚨 绝不标成临床验证疗效；多数边 evidence 为空/泛化=证据弱，诚实反映。
    """
    t = (evidence_text or "").lower()
    if not t or t in ("none", "null"):
        return "none"
    if "clinical" in t or "patient" in t or "phase" in t:
        return "clinical"
    if "in vitro" in t or "in-vitro" in t or "in vivo" in t or "assay" in t or "ic50" in t or "ki " in t:
        return "in-vitro/in-vivo"
    if "dock" in t or "predict" in t or "molecular" in t or "similarity" in t or "matched" in t:
        return "predicted/docking"
    return "other"
