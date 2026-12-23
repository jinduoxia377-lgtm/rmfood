"""食源活性多肽国际法规参考域 —— 领域模型。

定位
----
只回答「某个多肽物质在某个辖区适用哪条法规、处于什么状态」，
不回答「这个配方合不合规」。与 ``international_regulation`` 一样是只读参考域，
不得被 compliance / formula 逻辑引用。

诚实性
------
每条 ``RegulatoryEntry`` 必须携带 ``official_url``、``evidence_quote``
（原文摘录）与带时区的 ``retrieved_at``；采集方式固定为
``curated_citation``（人工核对官方文本后录入），不冒充实时抓取。
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any

#: 记录级上限（与迁移中的列宽保持一致，见 ``tests/.../test_storage_contract.py``）。
MAX_CODE = 64
MAX_NAME = 128
MAX_CATEGORY = 32
MAX_SOURCE_PROTEIN = 256
MAX_TYPICAL_MW = 64
MAX_JURISDICTION = 16
MAX_ROUTE = 32
MAX_STATUS = 32
MAX_LEGAL_BASIS = 256
MAX_LICENSE_NOTE = 512
MAX_EVIDENCE_QUOTE = 4000
MAX_SYNONYM = 128
MAX_SYNONYMS = 32


class Jurisdiction(str, Enum):
    """辖区。"""

    EU = "eu"
    US = "us"
    JP = "jp"
    CODEX = "codex"


class Route(str, Enum):
    """监管路径（同一物质在同一辖区可能同时走多条路径）。"""

    NOVEL_FOOD = "novel_food"
    HEALTH_CLAIM = "health_claim"
    GRAS = "gras"
    NDI = "ndi"
    FUNCTIONAL_CLAIMS = "functional_claims"
    FOOD_MEDICINAL = "food_medicinal"


class Status(str, Enum):
    """该路径下的状态。"""

    #: 已获授权 / 已列入许可清单
    AUTHORISED = "authorised"
    #: 明确未获授权（如声称被 EFSA 否决）
    NOT_AUTHORISED = "not_authorised"
    #: 已列入法规清单（如 21 CFR 184 GRAS 清单）
    LISTED = "listed"
    #: 已有备案（如 FDA GRAS Notice、日本機能性表示食品届出）
    NOTIFIED = "notified"
    #: 该路径要求事先授权 / 备案，但本物质尚未取得
    REQUIRED = "required"
    #: 仅确认适用该制度框架，未找到针对本物质的具体决定
    FRAMEWORK_ONLY = "framework_only"


class Category(str, Enum):
    """物质类别。"""

    COLLAGEN = "collagen"  # 胶原/明胶类
    PLANT = "plant"  # 植物蛋白类（大豆/米/小麦/玉米/豌豆）
    DAIRY = "dairy"  # 乳蛋白类（乳清/酪蛋白）
    AQUATIC = "aquatic"  # 水产类（鱼/海参/牡蛎）
    EGG = "egg"  # 蛋类
    MEDICINAL_HOMOLOGY = "medicinal_homology"  # 药食同源类（阿胶/鹿角胶/龟甲胶）
    OTHER = "other"


RETRIEVAL_METHOD = "curated_citation"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _check_length(name: str, value: str, limit: int) -> None:
    if len(value) > limit:
        raise ValueError(f"{name} 超过 {limit} 字符上限（当前 {len(value)}）")


def _require_https(url: str, field_name: str = "official_url") -> None:
    if not url.startswith("https://"):
        raise ValueError(f"{field_name} 必须是 https 官方链接：{url!r}")


@dataclass(frozen=True, slots=True)
class Provenance:
    """采集溯源。"""

    method: str
    retrieved_at: datetime
    source_version: str
    license_note: str
    official_url: str

    def validate(self) -> None:
        if self.method != RETRIEVAL_METHOD:
            raise ValueError(
                f"retrieval method 必须是 {RETRIEVAL_METHOD}，当前 {self.method!r}"
            )
        if self.retrieved_at.tzinfo is None:
            raise ValueError("retrieved_at 必须带时区")
        _require_https(self.official_url)
        _check_length("license_note", self.license_note, MAX_LICENSE_NOTE)


@dataclass
class PeptideSubstance:
    """一个多肽物质（物质级，不是序列级）。"""

    code: str
    name_zh: str
    name_en: str
    category: Category
    synonyms: tuple[str, ...] = ()
    source_protein: str | None = None
    typical_mw: str | None = None
    notes: str | None = None

    def validate(self) -> None:
        _check_length("code", self.code, MAX_CODE)
        if not self.code or not all(
            ch.islower() or ch.isdigit() or ch == "-" for ch in self.code
        ):
            raise ValueError(f"code 必须是 kebab-case：{self.code!r}")
        if not self.name_zh.strip() or not self.name_en.strip():
            raise ValueError(f"{self.code}: name_zh / name_en 不能为空")
        _check_length("name_zh", self.name_zh, MAX_NAME)
        _check_length("name_en", self.name_en, MAX_NAME)
        if not isinstance(self.category, Category):
            raise ValueError(f"{self.code}: category 必须是 Category")
        if len(self.synonyms) > MAX_SYNONYMS:
            raise ValueError(f"{self.code}: 同义词过多")
        for synonym in self.synonyms:
            _check_length("synonym", synonym, MAX_SYNONYM)
        if self.source_protein is not None:
            _check_length("source_protein", self.source_protein, MAX_SOURCE_PROTEIN)
        if self.typical_mw is not None:
            _check_length("typical_mw", self.typical_mw, MAX_TYPICAL_MW)

    def content_hash(self) -> str:
        payload = {
            "code": self.code,
            "name_zh": self.name_zh,
            "name_en": self.name_en,
            "category": self.category.value,
            "synonyms": list(self.synonyms),
            "source_protein": self.source_protein,
            "typical_mw": self.typical_mw,
            "notes": self.notes,
        }
        return hashlib.sha256(
            json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()

    def to_dict(self) -> dict[str, Any]:
        return {
            "code": self.code,
            "name_zh": self.name_zh,
            "name_en": self.name_en,
            "category": self.category.value,
            "synonyms": list(self.synonyms),
            "source_protein": self.source_protein,
            "typical_mw": self.typical_mw,
            "notes": self.notes,
            "content_hash": self.content_hash(),
        }


@dataclass
class RegulatoryEntry:
    """物质 × 辖区 × 路径 的一条法规状态。"""

    substance_code: str
    jurisdiction: Jurisdiction
    route: Route
    status: Status
    legal_basis: str
    official_url: str
    evidence_quote: str
    evidence_summary: str
    provenance: Provenance
    details: dict[str, Any] = field(default_factory=dict)

    def validate(self) -> None:
        _check_length("substance_code", self.substance_code, MAX_CODE)
        if not isinstance(self.jurisdiction, Jurisdiction):
            raise ValueError(f"{self.substance_code}: jurisdiction 必须是 Jurisdiction")
        if not isinstance(self.route, Route):
            raise ValueError(f"{self.substance_code}: route 必须是 Route")
        if not isinstance(self.status, Status):
            raise ValueError(f"{self.substance_code}: status 必须是 Status")
        if not self.legal_basis.strip():
            raise ValueError(f"{self.substance_code}: legal_basis 不能为空")
        _check_length("legal_basis", self.legal_basis, MAX_LEGAL_BASIS)
        _require_https(self.official_url)
        if not self.evidence_quote.strip():
            raise ValueError(f"{self.substance_code}: evidence_quote 不能为空")
        _check_length("evidence_quote", self.evidence_quote, MAX_EVIDENCE_QUOTE)
        if not self.evidence_summary.strip():
            raise ValueError(f"{self.substance_code}: evidence_summary 不能为空")
        self.provenance.validate()

    def content_hash(self) -> str:
        payload = {
            "substance_code": self.substance_code,
            "jurisdiction": self.jurisdiction.value,
            "route": self.route.value,
            "status": self.status.value,
            "legal_basis": self.legal_basis,
            "official_url": self.official_url,
            "evidence_quote": self.evidence_quote,
            "evidence_summary": self.evidence_summary,
            "details": self.details,
        }
        return hashlib.sha256(
            json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()

    def to_dict(self) -> dict[str, Any]:
        return {
            "substance_code": self.substance_code,
            "jurisdiction": self.jurisdiction.value,
            "route": self.route.value,
            "status": self.status.value,
            "legal_basis": self.legal_basis,
            "official_url": self.official_url,
            "evidence_quote": self.evidence_quote,
            "evidence_summary": self.evidence_summary,
            "details": self.details,
            "retrieval_method": self.provenance.method,
            "retrieved_at": self.provenance.retrieved_at.isoformat(),
            "source_version": self.provenance.source_version,
            "license_note": self.provenance.license_note,
            "content_hash": self.content_hash(),
        }


def parse_retrieved_at(value: str) -> datetime:
    """解析 ISO 8601；无时区视为错误（诚实性要求）。"""

    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError(f"retrieved_at 必须带时区：{value!r}")
    return parsed


def utcnow() -> datetime:
    return _now()
