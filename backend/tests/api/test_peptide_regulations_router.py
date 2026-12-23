"""食源多肽国际法规只读 API 测试（依赖覆盖，不连数据库、不发网络请求）。"""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.deps import get_current_user
from app.api.v1.peptide_regulations_router import (
    get_peptide_regulation_service,
    router,
)
from app.services.peptide_regulation.domain import (
    Category,
    Jurisdiction,
    PeptideSubstance,
    Provenance,
    RegulatoryEntry,
    Route,
    Status,
)
from app.services.peptide_regulation.seed import load_seed
from app.services.peptide_regulation.service import PeptideRegulationService

BASE = "/api/v1/peptide-regulations"
CHECKED_AT = datetime(2026, 12, 23, 4, 0, tzinfo=timezone.utc)


def _substance(code: str, name_zh: str, category: Category) -> PeptideSubstance:
    return PeptideSubstance(
        code=code,
        name_zh=name_zh,
        name_en=code.replace("-", " ").title(),
        category=category,
        synonyms=("别名",),
        source_protein="示例蛋白",
        typical_mw="约 1 kDa",
    )


def _entry(
    code: str,
    jurisdiction: Jurisdiction,
    route: Route,
    status: Status,
    summary: str = "摘要",
) -> RegulatoryEntry:
    url = f"https://example.test/{code}/{jurisdiction.value}/{route.value}"
    return RegulatoryEntry(
        substance_code=code,
        jurisdiction=jurisdiction,
        route=route,
        status=status,
        legal_basis="示例法规依据",
        official_url=url,
        evidence_quote="原文摘录",
        evidence_summary=summary,
        provenance=Provenance(
            method="curated_citation",
            retrieved_at=CHECKED_AT,
            source_version="test",
            license_note="test",
            official_url=url,
        ),
        details={"register_code": "POL-HC-0000"},
    )


_SUBSTANCES = [
    _substance("collagen-peptide", "胶原蛋白肽", Category.COLLAGEN),
    _substance("soy-peptide", "大豆肽", Category.PLANT),
]
_ENTRIES = [
    _entry("collagen-peptide", Jurisdiction.EU, Route.NOVEL_FOOD, Status.LISTED),
    _entry("collagen-peptide", Jurisdiction.US, Route.GRAS, Status.NOTIFIED),
    _entry("collagen-peptide", Jurisdiction.JP, Route.FUNCTIONAL_CLAIMS, Status.FRAMEWORK_ONLY),
    _entry("soy-peptide", Jurisdiction.EU, Route.HEALTH_CLAIM, Status.NOT_AUTHORISED),
]


class FakeStore:
    def __init__(self) -> None:
        self.substances = list(_SUBSTANCES)
        self.entries = list(_ENTRIES)

    async def upsert_many(self, substances, entries) -> int:
        self.substances = list(substances)
        self.entries = list(entries)
        return len(entries)

    async def list_substances(
        self, *, category=None, jurisdiction=None, query=None, limit=50, offset=0
    ):
        items = list(self.substances)
        if category is not None:
            items = [item for item in items if item.category is category]
        if jurisdiction is not None:
            codes = {
                entry.substance_code
                for entry in self.entries
                if entry.jurisdiction is jurisdiction
            }
            items = [item for item in items if item.code in codes]
        if query:
            needle = query.lower()
            items = [
                item
                for item in items
                if needle in item.code.lower()
                or needle in item.name_zh.lower()
                or needle in item.name_en.lower()
            ]
        total = len(items)
        return items[offset : offset + limit], total

    async def get_substance(self, code: str):
        return next((item for item in self.substances if item.code == code), None)

    async def entries_for(self, substance_codes):
        return {
            code: [entry for entry in self.entries if entry.substance_code == code]
            for code in substance_codes
        }

    async def stats(self):
        return {
            "total": len(self.substances),
            "by_category": {"collagen": 1, "plant": 1},
            "by_jurisdiction": {"eu": 2, "us": 1, "jp": 1},
            "by_route": {"novel_food": 1, "gras": 1, "functional_claims": 1, "health_claim": 1},
            "last_sync": CHECKED_AT,
        }


def _build_service() -> PeptideRegulationService:
    return PeptideRegulationService(store=FakeStore())


def _app_for(service: PeptideRegulationService) -> FastAPI:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    app.dependency_overrides[get_peptide_regulation_service] = lambda: service
    return app


@pytest.fixture()
def client() -> TestClient:
    return TestClient(_app_for(_build_service()))


@pytest.fixture()
def anon_client() -> TestClient:
    app = _app_for(_build_service())

    async def _anonymous() -> None:
        return None

    app.dependency_overrides[get_current_user] = _anonymous
    return TestClient(app)


@pytest.fixture()
def auth_client() -> TestClient:
    app = _app_for(_build_service())

    async def _authenticated() -> Any:
        return SimpleNamespace(id=7, username="tester", is_active=True)

    app.dependency_overrides[get_current_user] = _authenticated
    return TestClient(app)


class TestListSubstances:
    def test_envelope_and_shape(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/")
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["success"] is True
        data = body["data"]
        assert data["total"] == 2
        assert data["limit"] == 50
        assert data["offset"] == 0

        collagen = next(item for item in data["items"] if item["code"] == "collagen-peptide")
        assert collagen["name_zh"] == "胶原蛋白肽"
        assert collagen["category"] == "collagen"
        assert len(collagen["entries"]) == 3
        entry = collagen["entries"][0]
        assert entry["retrieval_method"] == "curated_citation"
        assert entry["official_url"].startswith("https://")
        assert entry["evidence_quote"]

    def test_category_filter(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/", params={"category": "plant"})
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["total"] == 1
        assert data["items"][0]["code"] == "soy-peptide"

    def test_jurisdiction_filter(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/", params={"jurisdiction": "jp"})
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert [item["code"] for item in data["items"]] == ["collagen-peptide"]

    def test_query_filter(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/", params={"q": "大豆"})
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["total"] == 1
        assert data["items"][0]["code"] == "soy-peptide"

    def test_pagination(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/", params={"limit": 1, "offset": 1})
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["total"] == 2
        assert len(data["items"]) == 1

    @pytest.mark.parametrize(
        "params",
        [
            {"category": "unknown"},
            {"jurisdiction": "xx"},
            {"limit": 0},
            {"limit": 101},
            {"offset": -1},
        ],
    )
    def test_invalid_params_return_422(self, client: TestClient, params: dict) -> None:
        response = client.get(f"{BASE}/", params=params)
        assert response.status_code == 422, response.text


class TestDetail:
    def test_detail_ok(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/soy-peptide")
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["code"] == "soy-peptide"
        assert data["entries"][0]["status"] == "not_authorised"

    def test_detail_404(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/missing")
        assert response.status_code == 404, response.text


class TestStats:
    def test_stats_shape(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/stats")
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["total"] == 2
        assert data["by_jurisdiction"]["eu"] == 2
        assert data["last_sync"] is not None


class TestSync:
    def test_sync_requires_auth(self, anon_client: TestClient) -> None:
        response = anon_client.post(f"{BASE}/sync")
        assert response.status_code == 401, response.text

    def test_sync_writes_seed(self, auth_client: TestClient) -> None:
        response = auth_client.post(f"{BASE}/sync")
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        bundle = load_seed()
        assert data["substances"] == len(bundle.substances)
        assert data["entries"] == len(bundle.entries)
        assert data["source_version"]
