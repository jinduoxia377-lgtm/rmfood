"""向量路回退的守护测试。

守两件事：
1. **扩展探测只做一次**：以前每次搜索都先发 `embedding::vector <=>`，在没装
   pgvector 的库上必然失败 + rollback，白跑一趟还刷满 warning。
2. **批量余弦的边界**：长度不一致 / 空向量 / 零查询向量都不能算出假相似度，
   否则会给无关条目一个看似合理的分数，混进融合结果。
"""
from __future__ import annotations

import pytest

from app.services.search.vector_searcher import VectorSearcher


class _FakeResult:
    def __init__(self, value):
        self._value = value

    def scalar(self):
        return self._value


class _CountingDB:
    """记录 execute 调用次数的最小假会话。"""

    def __init__(self, scalar_value):
        self.scalar_value = scalar_value
        self.calls = 0

    async def execute(self, *args, **kwargs):
        self.calls += 1
        return _FakeResult(self.scalar_value)


@pytest.fixture(autouse=True)
def _reset_probe_cache():
    """探测结果缓存在类属性上，用例之间必须清掉，否则互相污染。"""
    VectorSearcher._pgvector_available = None
    yield
    VectorSearcher._pgvector_available = None


@pytest.mark.asyncio
async def test_pgvector_probe_runs_once_then_cached():
    """探测一次即可：第二次调用不应再发 SQL。"""
    db = _CountingDB(None)  # None → 没有 vector 扩展
    searcher = VectorSearcher(db)

    assert await searcher.pgvector_available() is False
    assert db.calls == 1

    assert await searcher.pgvector_available() is False
    assert db.calls == 1, "第二次探测又发了 SQL —— 缓存没生效，白白多一趟往返"

    # 另一个实例（同进程）也应命中缓存
    assert await VectorSearcher(db).pgvector_available() is False
    assert db.calls == 1


@pytest.mark.asyncio
async def test_pgvector_probe_detects_installed_extension():
    db = _CountingDB(1)  # 查到了 vector 扩展
    searcher = VectorSearcher(db)
    assert await searcher.pgvector_available() is True


@pytest.mark.asyncio
async def test_pgvector_probe_failure_is_treated_as_unavailable():
    """探测本身报错时按「不可用」处理，不能让搜索整体 500。"""

    class _BoomDB:
        async def execute(self, *args, **kwargs):
            raise RuntimeError("boom")

    assert await VectorSearcher(_BoomDB()).pgvector_available() is False


def test_batch_cosine_matches_single_cosine():
    searcher = VectorSearcher(db=None)  # type: ignore[arg-type]
    q = [1.0, 0.0, 0.0]
    embs = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [-1.0, 0.0, 0.0]]
    sims = searcher._batch_cosine(q, embs)
    assert sims[0] == pytest.approx(1.0, abs=1e-6)
    assert sims[1] == pytest.approx(0.0, abs=1e-6)
    assert sims[2] == pytest.approx(-1.0, abs=1e-6)


def test_batch_cosine_rejects_mismatched_and_empty_vectors():
    """长度不一致 / 非 list / 空向量 → None，绝不返回一个假分数。"""
    searcher = VectorSearcher(db=None)  # type: ignore[arg-type]
    q = [1.0, 0.0, 0.0]
    sims = searcher._batch_cosine(q, [[1.0, 0.0], [], None, "not-a-list", [1.0, 0.0, 0.0]])
    assert sims[:4] == [None, None, None, None]
    assert sims[4] == pytest.approx(1.0, abs=1e-6)


def test_batch_cosine_zero_query_vector_yields_nothing():
    """encode_query 失败会回退成零向量；零向量对任何条目都不该算相似。"""
    searcher = VectorSearcher(db=None)  # type: ignore[arg-type]
    sims = searcher._batch_cosine([0.0, 0.0, 0.0], [[1.0, 2.0, 3.0], [0.0, 0.0, 0.0]])
    assert sims == [None, None]


def test_batch_cosine_empty_input():
    searcher = VectorSearcher(db=None)  # type: ignore[arg-type]
    assert searcher._batch_cosine([1.0, 0.0], []) == []
