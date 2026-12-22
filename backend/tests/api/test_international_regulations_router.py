"""国际监管资料只读 API 测试。

覆盖：列表信封、来源/关键词/分页过滤、参数校验、详情 404、来源状态结构、
同步端点鉴权与幂等性，以及 ``SqlRecordStore`` 的查询构造（不连真实数据库）。

测试用最小 FastAPI 应用 + 依赖覆盖，避免依赖 PostgreSQL 与全局中间件。
"""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timezone
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.dialects import postgresql

from app.api.deps import get_current_user
from app.api.v1.international_regulations_router import (
    get_intl_regulation_service,
    router,
)
from app.models.international_regulation import InternationalRegulatoryRecord
from app.schemas.international_regulation import InternationalRecordOut
from app.services.international_regulation.domain import (
    Provenance,
    RecordType,
    RegulatoryRecord,
    RetrievalMethod,
    SourceId,
    Topic,
)
from app.services.international_regulation.ports import SourceHealth
from app.services.international_regulation.service import (
    InMemoryRecordStore,
    InternationalRegulationService,
)
from app.services.international_regulation.sql_store import SqlRecordStore

BASE = "/api/v1/international-regulations"
CHECKED_AT = datetime(2026, 12, 22, 6, 0, tzinfo=timezone.utc)


def _make_record(
    source: SourceId,
    external_id: str,
    *,
    title: str,
    substance: str | None,
    decision_date: date | None,
    summary: str = "参考摘要",
    synonyms: tuple[str, ...] = (),
    details: dict[str, Any] | None = None,
    topic: Topic = Topic.GENERAL,
) -> RegulatoryRecord:
    return RegulatoryRecord(
        source=source,
        external_id=external_id,
        record_type={
            SourceId.FDA_GRAS: RecordType.GRAS_NOTICE,
            SourceId.EFSA: RecordType.EFSA_OPINION,
            SourceId.JFSA: RecordType.JFSA_RISK_ASSESSMENT,
        }.get(source, RecordType.REGULATION_INSTRUMENT),
        title=title,
        substance=substance,
        substance_synonyms=synonyms,
        cas_number="9007-34-5" if substance == "Collagen" else None,
        status="effective",
        decision_date=decision_date,
        summary=summary,
        details=details or {"note": "seed"},
        source_url=f"https://example.test/{source.value}/{external_id}",
        provenance=Provenance(
            method=RetrievalMethod.BUNDLED_SNAPSHOT,
            retrieved_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
            source_url=f"https://example.test/{source.value}/{external_id}",
            source_version="2026.12",
            license_note="公开资料，仅作参考",
        ),
        topic=topic,
    )


_SEED_RECORDS = (
    _make_record(
        SourceId.FDA_GRAS,
        "GRAS-1",
        title="Collagen hydrolysate GRAS notice",
        substance="Collagen",
        decision_date=date(2024, 5, 1),
        synonyms=("gelatin", "collagen peptide"),
        topic=Topic.PEPTIDE,
    ),
    _make_record(
        SourceId.FDA_GRAS,
        "GRAS-2",
        title="Curcumin GRAS notice",
        substance="Curcumin",
        decision_date=date(2023, 1, 15),
        topic=Topic.HOMOLOGY,
    ),
    _make_record(
        SourceId.EFSA,
        "EFSA-1",
        title="Caffeine safety opinion",
        substance="Caffeine",
        decision_date=None,
    ),
)


class _StubAdapter:
    """A network-free regulatory source adapter."""

    def __init__(
        self,
        source: SourceId,
        records: list[RegulatoryRecord],
        *,
        ok: bool = True,
        error: str | None = None,
    ) -> None:
        self.source = source
        self._records = list(records)
        self._ok = ok
        self._error = error
        self.fetch_calls = 0

    async def fetch(
        self,
        *,
        query: str | None = None,
        limit: int | None = None,
    ) -> list[RegulatoryRecord]:
        self.fetch_calls += 1
        return list(self._records)

    async def health_check(self) -> SourceHealth:
        return SourceHealth(
            source=self.source,
            ok=self._ok,
            latency_ms=2.5,
            checked_at=CHECKED_AT,
            error=self._error,
        )


def _build_service() -> InternationalRegulationService:
    store = InMemoryRecordStore()
    asyncio.run(store.upsert_many(_SEED_RECORDS))
    return InternationalRegulationService(
        store=store,
        adapters=[
            _StubAdapter(
                SourceId.FDA_GRAS,
                [r for r in _SEED_RECORDS if r.source is SourceId.FDA_GRAS],
            ),
            _StubAdapter(
                SourceId.EFSA,
                [r for r in _SEED_RECORDS if r.source is SourceId.EFSA],
            ),
            _StubAdapter(SourceId.JFSA, [], ok=False, error="upstream timeout"),
        ],
    )


def _app_for(service: InternationalRegulationService) -> FastAPI:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    app.dependency_overrides[get_intl_regulation_service] = lambda: service
    return app


@pytest.fixture()
def service() -> InternationalRegulationService:
    return _build_service()


@pytest.fixture()
def client(service: InternationalRegulationService) -> TestClient:
    return TestClient(_app_for(service))


@pytest.fixture()
def anon_client(service: InternationalRegulationService) -> TestClient:
    app = _app_for(service)

    async def _anonymous() -> None:
        return None

    app.dependency_overrides[get_current_user] = _anonymous
    return TestClient(app)


@pytest.fixture()
def auth_client(service: InternationalRegulationService) -> TestClient:
    app = _app_for(service)

    async def _authenticated() -> Any:
        return SimpleNamespace(id=7, username="tester", is_active=True)

    app.dependency_overrides[get_current_user] = _authenticated
    return TestClient(app)


class TestListRecords:
    def test_envelope_and_shape(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/")
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["success"] is True
        data = body["data"]
        assert set(data) == {"items", "total", "limit", "offset"}
        assert data["total"] == 3
        assert data["limit"] == 20
        assert data["offset"] == 0
        assert len(data["items"]) == 3

        item = data["items"][0]
        for key in (
            "source",
            "external_id",
            "record_type",
            "topic",
            "title",
            "substance",
            "substance_synonyms",
            "cas_number",
            "status",
            "decision_date",
            "summary",
            "details",
            "source_url",
            "retrieval_method",
            "retrieved_at",
            "source_version",
            "license_note",
            "content_hash",
        ):
            assert key in item
        assert item["source"] in {"fda_gras", "efsa"}
        assert item["retrieval_method"] == "bundled_snapshot"
        assert item["details"] == {"note": "seed"}
        assert isinstance(item["content_hash"], str) and len(item["content_hash"]) == 64
        assert "provenance" not in item

    def test_source_filter(self, client: TestClient) -> None:
        data = client.get(f"{BASE}/", params={"source": "efsa"}).json()["data"]
        assert data["total"] == 1
        assert [item["source"] for item in data["items"]] == ["efsa"]

    def test_topic_filter(self, client: TestClient) -> None:
        peptide = client.get(f"{BASE}/", params={"topic": "peptide"}).json()["data"]
        assert peptide["total"] == 1
        assert [item["external_id"] for item in peptide["items"]] == ["GRAS-1"]
        assert peptide["items"][0]["topic"] == "peptide"

        homology = client.get(f"{BASE}/", params={"topic": "homology"}).json()["data"]
        assert homology["total"] == 1
        assert [item["external_id"] for item in homology["items"]] == ["GRAS-2"]

        general = client.get(f"{BASE}/", params={"topic": "general"}).json()["data"]
        assert general["total"] == 1
        assert [item["external_id"] for item in general["items"]] == ["EFSA-1"]

    def test_query_filter_is_case_insensitive(self, client: TestClient) -> None:
        # 标题/物质/来源编号/摘要四个字段都可命中；大小写不敏感。
        for needle, expected_total in (
            ("collagen", 1),
            ("COLLAGEN", 1),
            ("GRAS-1", 1),
            ("参考摘要", 3),
        ):
            data = client.get(f"{BASE}/", params={"q": needle}).json()["data"]
            assert data["total"] == expected_total, needle
        assert client.get(f"{BASE}/", params={"q": "no-such-needle"}).json()["data"][
            "total"
        ] == 0

    def test_pagination(self, client: TestClient) -> None:
        data = client.get(f"{BASE}/", params={"limit": 1, "offset": 1}).json()["data"]
        assert data["total"] == 3
        assert data["limit"] == 1
        assert data["offset"] == 1
        assert len(data["items"]) == 1

    @pytest.mark.parametrize(
        "params",
        (
            {"limit": 0},
            {"limit": 101},
            {"offset": -1},
            {"source": "not-a-source"},
            {"topic": "not-a-topic"},
            {"q": "x" * 101},
        ),
    )
    def test_invalid_params_return_422(self, client: TestClient, params: dict) -> None:
        assert client.get(f"{BASE}/", params=params).status_code == 422


class TestDetail:
    def test_detail_ok(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/fda_gras/GRAS-1")
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["success"] is True
        record = body["data"]
        assert record["external_id"] == "GRAS-1"
        assert record["substance"] == "Collagen"
        assert record["decision_date"] == "2024-05-01"
        assert record["substance_synonyms"] == ["gelatin", "collagen peptide"]

    def test_detail_404(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/fda_gras/DOES-NOT-EXIST")
        assert response.status_code == 404
        assert "detail" in response.json()

    def test_unknown_source_is_422(self, client: TestClient) -> None:
        assert client.get(f"{BASE}/unknown/GRAS-1").status_code == 422


class TestSourcesAndStats:
    def test_sources_shape(self, client: TestClient) -> None:
        response = client.get(f"{BASE}/sources")
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["success"] is True
        items = body["data"]
        assert len(items) == 3
        assert {item["source"] for item in items} == {"fda_gras", "efsa", "jfsa"}
        for item in items:
            assert set(item) == {
                "source",
                "ok",
                "latency_ms",
                "checked_at",
                "error",
                "note",
                "record_count",
            }
            assert isinstance(item["ok"], bool)
            assert isinstance(item["record_count"], int)
        by_source = {item["source"]: item for item in items}
        assert by_source["fda_gras"]["record_count"] == 2
        assert by_source["efsa"]["record_count"] == 1
        assert by_source["jfsa"]["record_count"] == 0
        assert by_source["jfsa"]["ok"] is False
        assert by_source["jfsa"]["error"] == "upstream timeout"

    def test_stats(self, client: TestClient) -> None:
        body = client.get(f"{BASE}/stats").json()
        assert body["success"] is True
        data = body["data"]
        assert data["total"] == 3
        assert data["by_source"] == {"fda_gras": 2, "efsa": 1}
        assert data["by_topic"] == {"peptide": 1, "homology": 1, "general": 1}
        assert data["last_sync"] is None


class TestSync:
    def test_sync_requires_auth(self, anon_client: TestClient) -> None:
        response = anon_client.post(f"{BASE}/sync", json={})
        assert response.status_code == 401
        assert response.headers.get("www-authenticate") == "Bearer"

    def test_sync_is_idempotent(
        self,
        auth_client: TestClient,
        service: InternationalRegulationService,
    ) -> None:
        first = auth_client.post(f"{BASE}/sync", json={})
        assert first.status_code == 200, first.text
        body = first.json()
        assert body["success"] is True
        report = body["data"]
        assert set(report) == {
            "started_at",
            "finished_at",
            "duration_seconds",
            "per_source",
            "errors",
            "total_written",
        }
        assert report["per_source"] == {"fda_gras": 2, "efsa": 1, "jfsa": 0}
        assert report["total_written"] == 3
        assert report["errors"] == {}

        # 重复调用：仍是 3 条，不产生重复行。
        second = auth_client.post(f"{BASE}/sync", json={"sources": ["fda_gras"]})
        assert second.status_code == 200, second.text
        assert second.json()["data"]["per_source"] == {"fda_gras": 2}

        stats = auth_client.get(f"{BASE}/stats").json()["data"]
        assert stats["total"] == 3
        assert stats["last_sync"] is not None

    def test_sync_rejects_unknown_source(self, auth_client: TestClient) -> None:
        assert auth_client.post(f"{BASE}/sync", json={"sources": ["nope"]}).status_code == 422


class TestSchemaSerialization:
    def test_record_out_from_domain(self) -> None:
        record = _SEED_RECORDS[0]
        payload = InternationalRecordOut.from_record(record).model_dump(mode="json")
        assert payload["source"] == "fda_gras"
        assert payload["record_type"] == "gras_notice"
        assert payload["retrieval_method"] == "bundled_snapshot"
        assert payload["decision_date"] == "2024-05-01"
        assert payload["retrieved_at"].startswith("2026-12-01T00:00:00")
        assert payload["content_hash"] == record.content_hash
        assert payload["license_note"] == "公开资料，仅作参考"


# ── SqlRecordStore：查询构造（无真实数据库） ─────────────────────────────


class _FakeResult:
    def __init__(
        self,
        rows: list[Any] | None = None,
        scalar_value: Any = None,
    ) -> None:
        self._rows = list(rows or [])
        self._scalar = scalar_value

    def scalars(self) -> "_FakeResult":
        return self

    def all(self) -> list[Any]:
        return list(self._rows)

    def scalar(self) -> Any:
        return self._scalar

    def scalar_one_or_none(self) -> Any:
        return self._rows[0] if self._rows else None


class _FakeSession:
    """Records statements and returns canned results in order."""

    def __init__(self, results: list[_FakeResult] | None = None) -> None:
        self._results = list(results or [])
        self.statements: list[Any] = []
        self.commits = 0

    async def execute(self, statement: Any, *args: Any, **kwargs: Any) -> _FakeResult:
        self.statements.append(statement)
        return self._results.pop(0) if self._results else _FakeResult()

    async def commit(self) -> None:
        self.commits += 1


def _row(**overrides: Any) -> SimpleNamespace:
    values = {
        "source": "fda_gras",
        "external_id": "GRAS-1",
        "record_type": "gras_notice",
        "topic": "peptide",
        "title": "Collagen hydrolysate GRAS notice",
        "substance": "Collagen",
        "substance_synonyms": ["gelatin"],
        "cas_number": "9007-34-5",
        "status": "effective",
        "decision_date": date(2024, 5, 1),
        "summary": "参考摘要",
        "details": {"note": "seed"},
        "source_url": "https://example.test/fda_gras/GRAS-1",
        "retrieval_method": "bundled_snapshot",
        "retrieved_at": datetime(2026, 12, 1, tzinfo=timezone.utc),
        "source_version": "2026.12",
        "license_note": "公开资料，仅作参考",
        "content_hash": "a" * 64,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _sql(statement: Any) -> str:
    return str(statement.compile(dialect=postgresql.dialect()))


class TestSqlRecordStore:
    async def test_list_records_builds_filter_and_order(self) -> None:
        session = _FakeSession([_FakeResult(scalar_value=2), _FakeResult(rows=[_row()])])
        store = SqlRecordStore(session)

        records, total = await store.list_records(
            source=SourceId.FDA_GRAS,
            topic=Topic.PEPTIDE,
            query="50%_off",
            limit=10,
            offset=5,
        )

        assert total == 2
        assert len(records) == 1
        assert records[0].source is SourceId.FDA_GRAS
        assert records[0].decision_date == date(2024, 5, 1)
        assert records[0].provenance.method is RetrievalMethod.BUNDLED_SNAPSHOT

        count_sql = _sql(session.statements[0])
        page_sql = _sql(session.statements[1])
        assert "international_regulatory_records.source =" in count_sql
        assert "international_regulatory_records.topic =" in count_sql
        # title/substance/external_id/summary/cas_number/status/synonyms
        assert page_sql.upper().count("ILIKE") == 7
        assert "ORDER BY" in page_sql.upper()
        assert "DESC NULLS LAST" in page_sql.upper()
        assert "LIMIT" in page_sql.upper()
        assert "OFFSET" in page_sql.upper()
        # LIKE 通配符被转义，用户输入按字面匹配。
        params = session.statements[1].compile(dialect=postgresql.dialect()).params
        assert any("\\%" in str(value) and "\\_" in str(value) for value in params.values())

    async def test_list_records_without_filters(self) -> None:
        session = _FakeSession([_FakeResult(scalar_value=0), _FakeResult(rows=[])])
        store = SqlRecordStore(session)

        records, total = await store.list_records(limit=20, offset=0)

        assert (records, total) == ([], 0)
        page_sql = _sql(session.statements[1])
        assert "ILIKE" not in page_sql.upper()
        assert "WHERE" not in page_sql.upper()

    async def test_list_records_unknown_source_returns_empty(self) -> None:
        session = _FakeSession()
        store = SqlRecordStore(session)

        records, total = await store.list_records(source="nope")  # type: ignore[arg-type]

        assert (records, total) == ([], 0)
        assert session.statements == []

    async def test_get_record(self) -> None:
        session = _FakeSession([_FakeResult(rows=[_row()])])
        store = SqlRecordStore(session)

        record = await store.get_record(SourceId.FDA_GRAS, "GRAS-1")

        assert record is not None
        assert record.external_id == "GRAS-1"
        # 域对象按实质字段重算哈希（存储列只用于变更检测）。
        assert record.content_hash == _SEED_RECORDS[0].content_hash

        missing_session = _FakeSession([_FakeResult(rows=[])])
        assert await SqlRecordStore(missing_session).get_record(
            SourceId.FDA_GRAS, "missing"
        ) is None

    async def test_upsert_uses_on_conflict_and_commits(self) -> None:
        session = _FakeSession()
        store = SqlRecordStore(session)

        # 同一 (source, external_id) 重复出现时只写一次。
        count = await store.upsert_many([_SEED_RECORDS[0], _SEED_RECORDS[0]])

        assert count == 1
        assert session.commits == 1
        upsert_sql = _sql(session.statements[0])
        assert "ON CONFLICT (source, external_id) DO UPDATE" in upsert_sql
        assert "content_hash" in upsert_sql
        assert "created_at" in upsert_sql  # insert 侧提供默认值

    async def test_upsert_empty_is_noop(self) -> None:
        session = _FakeSession()
        store = SqlRecordStore(session)

        assert await store.upsert_many([]) == 0
        assert session.statements == []
        assert session.commits == 0

    async def test_stats(self) -> None:
        session = _FakeSession(
            [
                _FakeResult(scalar_value=3),
                _FakeResult(rows=[("fda_gras", 2), ("efsa", 1)]),
                _FakeResult(rows=[("peptide", 2), ("general", 1)]),
                _FakeResult(scalar_value=datetime(2026, 12, 1, tzinfo=timezone.utc)),
            ]
        )
        store = SqlRecordStore(session)

        stats = await store.stats()

        assert stats["total"] == 3
        assert stats["by_source"] == {"fda_gras": 2, "efsa": 1}
        assert stats["by_topic"] == {"peptide": 2, "general": 1}
        assert stats["last_sync"] == datetime(2026, 12, 1, tzinfo=timezone.utc)


def test_orm_model_table_shape() -> None:
    """模型与迁移保持一致：表名、唯一键与索引列。"""

    table = InternationalRegulatoryRecord.__table__
    assert table.name == "international_regulatory_records"
    unique = {c.name: tuple(col.name for col in c.columns) for c in table.constraints}
    assert unique["uq_intl_reg_records_source_extid"] == ("source", "external_id")
    indexed = {
        tuple(col.name for col in index.columns)
        for index in table.indexes
    }
    assert ("source",) in indexed
    assert ("external_id",) in indexed
    assert ("substance",) in indexed
    assert ("topic",) in indexed


def test_orm_model_is_exported_from_models_package() -> None:
    """alembic/env.py 通过 ``from app.models import *`` 收集元数据，模型必须导出。"""

    import app.models as models

    assert models.InternationalRegulatoryRecord is InternationalRegulatoryRecord
