"""RAGService 惰性初始化 / BM25 构建成本回归测试（2026-12 后端启动性能事故）。

事故：``rag_service.py`` 模块级 ``rag_service = RAGService()`` 在导入阶段
全量 ``collection.get`` 230MB ChromaDB（1.6 万块）并建 BM25 索引，``import``
永不返回，uvicorn 永远绑定不到 8000 端口。

本测试锁定以下不变量：
1. 导入模块 / ``from module import rag_service`` 不构造 RAGService（只拿到惰性代理）；
2. ``get_rag_service()`` 幂等且线程安全（并发调用只构造一次）；
3. BM25 索引构建失败时降级为纯向量检索，绝不向调用方抛异常；
4. 构建只请求 ``include=["documents"]``（不读 metadatas），默认时限 180s；
5. ``delete_document`` 不在请求线程全量重建，而是置未就绪 + 后台重建。
"""

import importlib
import threading
import time

RAG_MODULE = "app.services.ai.rag.rag_service"


def _rag_module():
    """按需导入被测模块（避免测试收集期做重导入）。"""
    return importlib.import_module(RAG_MODULE)


def test_import_does_not_construct_rag_service(monkeypatch):
    """导入模块与 from-import 代理都不得构造 RAGService。"""
    rag_module = _rag_module()
    # 隔离其它测试可能留下的实例，确保断言针对"导入 + 取代理"本身
    monkeypatch.setattr(rag_module, "_rag_service_instance", None)

    constructed = []
    real_init = rag_module.RAGService.__init__

    def _counting_init(self, *args, **kwargs):
        constructed.append(1)
        return real_init(self, *args, **kwargs)

    monkeypatch.setattr(rag_module.RAGService, "__init__", _counting_init)

    from app.services.ai.rag.rag_service import rag_service as proxy

    assert isinstance(proxy, rag_module._LazyRAGServiceProxy)
    assert rag_module._rag_service_instance is None
    assert constructed == []

    # repr / type 也不能意外触发构造
    assert type(proxy).__name__ == "_LazyRAGServiceProxy"
    repr(proxy)
    assert constructed == []


def test_proxy_delegates_and_constructs_on_first_use(monkeypatch):
    """惰性代理首次访问属性时才构造，并把属性访问委托给真实单例。"""
    rag_module = _rag_module()
    constructed = []

    class _FakeRAGService:
        def __init__(self):
            constructed.append(1)
            self.answer = 42

    monkeypatch.setattr(rag_module, "RAGService", _FakeRAGService)
    monkeypatch.setattr(rag_module, "_rag_service_instance", None)

    assert constructed == []
    assert rag_module.rag_service.answer == 42
    assert len(constructed) == 1
    assert isinstance(rag_module._rag_service_instance, _FakeRAGService)


def test_get_rag_service_is_singleton_and_thread_safe(monkeypatch):
    """并发调用 get_rag_service() 只构造一次，且返回同一实例。"""
    rag_module = _rag_module()
    constructed = []

    class _FakeRAGService:
        def __init__(self):
            constructed.append(1)
            time.sleep(0.05)  # 放大竞态窗口，暴露缺少双检锁的问题

    monkeypatch.setattr(rag_module, "RAGService", _FakeRAGService)
    monkeypatch.setattr(rag_module, "_rag_service_instance", None)

    results = []
    barrier = threading.Barrier(8)

    def _worker():
        barrier.wait()
        results.append(rag_module.get_rag_service())

    threads = [threading.Thread(target=_worker) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=10)

    assert len(results) == 8
    assert len(constructed) == 1
    assert all(r is results[0] for r in results)

    # 幂等：再次调用不重新构造
    assert rag_module.get_rag_service() is results[0]
    assert len(constructed) == 1


def _make_service(collection):
    """绕过 __init__ 构造一个只含 BM25 所需字段的 RAGService。"""
    rag_module = _rag_module()
    svc = rag_module.RAGService.__new__(rag_module.RAGService)
    svc._bm25_ready = False
    svc._bm25_lock = threading.Lock()
    svc._reset_bm25_index()

    class _FakeVectorStore:
        def __init__(self, coll):
            self._collection = coll
            self.deleted = []

        def delete_by_source(self, source, user_id=None):
            self.deleted.append((source, user_id))
            # 模拟 Chroma：删除后按来源移除块，后续 get 不再返回它们
            if hasattr(self._collection, "delete_by_source"):
                self._collection.delete_by_source(source, user_id)

    svc.vector_store = _FakeVectorStore(collection)
    return svc


class _RaisingCollection:
    """模拟 ChromaDB WAL 异常：任何 get 都抛错。"""

    def __init__(self):
        self.calls = 0

    def get(self, **kwargs):
        self.calls += 1
        raise RuntimeError("unable to open database file")


class _PagedCollection:
    """模拟 ChromaDB 分页 get。

    与真实 Chroma 一致：``ids`` 总是返回；``documents`` / ``metadatas`` 仅在
    ``include`` 显式请求时返回 —— 这样若被测代码读取未请求的字段会直接失败，
    从而锁定「构建路径只读 documents」。
    """

    def __init__(self, docs):
        # docs: [(doc_id, content)] 或 [(doc_id, content, metadata)]
        self._docs = [self._normalize(d) for d in docs]
        self.calls = []

    @staticmethod
    def _normalize(doc):
        if isinstance(doc, dict):
            return (doc["id"], doc.get("document", ""), doc.get("metadata") or {})
        doc_id, content = doc[0], doc[1]
        meta = doc[2] if len(doc) > 2 else {}
        return (doc_id, content, meta)

    @property
    def includes(self):
        return [call["include"] for call in self.calls]

    def get(self, include=None, limit=None, offset=0):
        self.calls.append({"include": include, "limit": limit, "offset": offset})
        page = self._docs[offset:offset + limit]
        data = {
            "ids": [doc_id for doc_id, _, _ in page],
            "documents": [content for _, content, _ in page],
        }
        if include and "metadatas" in include:
            data["metadatas"] = [meta for _, _, meta in page]
        return data

    def delete_by_source(self, source, user_id=None):
        self._docs = [
            doc for doc in self._docs
            if not (doc[2].get("source") == source and doc[2].get("user_id") == user_id)
        ]


def test_build_bm25_index_degrades_when_collection_get_raises():
    """_collection.get 抛异常时降级且不抛出，索引标记为就绪。"""
    collection = _RaisingCollection()
    svc = _make_service(collection)

    svc._build_bm25_index()  # 不得抛出

    assert svc._bm25_ready is True
    assert svc._total_docs == 0
    assert svc._bm25_index == {}
    assert collection.calls == 1

    # 已就绪后 _ensure_bm25_index 不再重试（避免每次查询都等一次全量构建）
    svc._ensure_bm25_index()
    assert collection.calls == 1


def test_build_bm25_index_pages_and_is_idempotent(monkeypatch):
    """分页拉取全部文档；_ensure_bm25_index 幂等。"""
    monkeypatch.setenv("RAG_BM25_BUILD_PAGE_SIZE", "100")
    docs = [(f"doc-{i}", "ginseng herb") for i in range(150)]
    collection = _PagedCollection(docs)
    svc = _make_service(collection)

    svc._ensure_bm25_index()

    assert svc._bm25_ready is True
    assert svc._total_docs == 150
    assert [call["offset"] for call in collection.calls] == [0, 100]

    # 幂等：第二次调用不再拉取
    svc._ensure_bm25_index()
    assert len(collection.calls) == 2


def test_build_bm25_index_requests_documents_only(monkeypatch):
    """构建只请求 include=["documents"]，不读取 metadatas（降成本核心改动）。"""
    monkeypatch.setenv("RAG_BM25_BUILD_PAGE_SIZE", "100")
    docs = [(f"doc-{i}", "ginseng herb", {"source": "x.md"}) for i in range(250)]
    collection = _PagedCollection(docs)
    svc = _make_service(collection)

    svc._build_bm25_index()

    assert svc._total_docs == 250
    assert len(collection.calls) == 3
    assert collection.includes == [["documents"], ["documents"], ["documents"]]
    assert all("metadatas" not in (inc or []) for inc in collection.includes)


def test_bm25_build_timeout_defaults_to_180(monkeypatch):
    """默认时限 180s（真实库全量约 100–110s），环境变量仍可覆盖。"""
    rag_module = _rag_module()
    assert rag_module._DEFAULT_BM25_BUILD_TIMEOUT == 180

    monkeypatch.delenv("RAG_BM25_BUILD_TIMEOUT", raising=False)
    assert rag_module.RAGService._bm25_build_timeout() == 180.0

    monkeypatch.setenv("RAG_BM25_BUILD_TIMEOUT", "300")
    assert rag_module.RAGService._bm25_build_timeout() == 300.0

    # 误配为 0 时下限保护为 1s，避免永远建不完
    monkeypatch.setenv("RAG_BM25_BUILD_TIMEOUT", "0")
    assert rag_module.RAGService._bm25_build_timeout() == 1.0


def test_kick_bm25_build_skips_when_build_in_progress(monkeypatch):
    """构建中（锁被占用）时 kick 不重复起线程，避免首个请求被构建锁阻塞。"""
    svc = _make_service(_PagedCollection([]))
    svc._bm25_lock.acquire()
    try:
        called = []
        monkeypatch.setattr(svc, "_ensure_bm25_index", lambda: called.append(1))
        svc._kick_bm25_build()
        assert called == []
    finally:
        svc._bm25_lock.release()


def test_kick_bm25_build_starts_background_thread_when_idle(monkeypatch):
    """索引未就绪且无构建在跑时，kick 起后台线程构建并置就绪。"""
    svc = _make_service(_PagedCollection([]))
    done = threading.Event()
    real_build = svc._build_bm25_index

    def _slow_build():
        real_build()
        done.set()

    monkeypatch.setattr(svc, "_build_bm25_index", _slow_build)
    svc._kick_bm25_build()
    assert done.wait(10), "后台构建线程未在 10s 内完成"
    assert svc._bm25_ready is True


def test_delete_document_kicks_background_rebuild_without_blocking(monkeypatch):
    """delete 立即返回：置 _bm25_ready=False 并触发后台重建，不在请求线程全量重建。

    断言：
    1. delete 返回时仍未就绪（说明没有同步重建完）；
    2. 确实调用了 _kick_bm25_build（非阻塞后台入口）；
    3. 后台重建完成后就绪，且索引不再包含已删块。
    """
    docs = [
        ("keep-1", "ginseng herb", {"source": "keep.md", "user_id": "u1"}),
        ("drop-1", "obsolete text", {"source": "obsolete.md", "user_id": "u1"}),
    ]
    collection = _PagedCollection(docs)
    svc = _make_service(collection)
    # 删除前先建好索引，确保已删块此刻仍在 BM25 索引中
    svc._ensure_bm25_index()
    assert "drop-1" in svc._doc_lengths
    assert svc._total_docs == 2

    kicked = []
    release = threading.Event()
    real_ensure = svc._ensure_bm25_index

    def _kick():
        kicked.append(1)

        def _run():
            # 阻塞到主线程完成「非阻塞」断言后再真正重建
            release.wait(10)
            real_ensure()

        threading.Thread(target=_run, name="test-bm25-rebuild", daemon=True).start()

    monkeypatch.setattr(svc, "_kick_bm25_build", _kick)

    started = time.monotonic()
    svc.delete_document("obsolete.md", user_id="u1")
    elapsed = time.monotonic() - started

    # 1) 请求线程未做全量重建：立即返回且索引未就绪
    assert elapsed < 1.0
    assert svc.vector_store.deleted == [("obsolete.md", "u1")]
    assert svc._bm25_ready is False
    # 2) 触发了后台构建
    assert kicked == [1]

    # 3) 后台构建完成后：就绪，且已删块不再在索引中
    release.set()
    deadline = time.monotonic() + 10
    while not svc._bm25_ready and time.monotonic() < deadline:
        time.sleep(0.01)
    assert svc._bm25_ready is True
    assert "drop-1" not in svc._doc_lengths
    assert "keep-1" in svc._doc_lengths
    assert svc._total_docs == 1
