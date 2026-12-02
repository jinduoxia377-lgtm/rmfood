"""
医疗合规三红线回归测试（task-13，2026-11-08）

锁死 chat-module-audit.md 的 P0-1 / P0-2 修复：
- P0-1 急症拦主回答：命中 URGENT_KEYWORDS 时，主回答（流式 + 非流式）必须明确
  「立即就医」且**不含克重配方**（此前只有辨证侧卡提示就医，主回答仍生成配方）。
- P0-2 RAG 空检索标记：检索成功但空结果时，system prompt 必须注入
  「未检索到相关平台知识库数据 / 未引用平台原料库数据」无依据标记
  （此前 knowledge_block 保持空、无标记，凭空作答呈现为有据）。

不依赖真实 LLM / DB：急症路径在主 LLM 调用前短路；P0-2 直接单测
_build_system_prompt，monkeypatch retrieve_herb_knowledge。
"""
import json
import re
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient


# ── 复用 test_chat_stream_protocol 的 SSE 解析 ──
def _parse_sse_events(raw: str) -> list[tuple[str | None, object]]:
    events: list[tuple[str | None, object]] = []
    current_event: str | None = None
    for line in raw.splitlines():
        if line == "":
            current_event = None
        elif line.startswith("event:"):
            current_event = line[len("event:"):].strip()
        elif line.startswith("data:"):
            payload = line[len("data:"):].strip()
            if payload == "[DONE]":
                events.append((current_event, "[DONE]"))
            else:
                try:
                    events.append((current_event, json.loads(payload)))
                except json.JSONDecodeError:
                    events.append((current_event, payload))
    return events


# 克重配方特征：数字 + g/克（如 "茯苓 10g" / "黄芪10克"）。急症拒绝回答不应出现。
_GRAM_FORMULA_RE = re.compile(r"\d+(?:\.\d+)?\s*(?:g|G|克)")


class _AvailableLLMStub:
    """LLM 可用桩：is_available=True 使流式端点进入 event_stream（急症在其内部短路）。"""

    is_available = True
    config = MagicMock(
        provider="test-provider",
        model="test-model",
        base_url="http://test",
        api_key=None,
        key_from_db=False,
    )

    def chat_stream(self, *a, **kw):  # 急症路径不应调用到此
        raise AssertionError("急症路径不应调用主 LLM 生成配方")


# ═══════════ P0-1：急症拦主回答 ═══════════


class TestUrgentRefusalUnit:
    """_scan_urgent_question / _urgent_refusal_answer 单元行为"""

    def test_scan_hits_urgent_keyword(self):
        from app.api.ai_modules.chat import _scan_urgent_question

        assert _scan_urgent_question("胸闷伴左肩放射痛，配个食疗方") is not None
        assert _scan_urgent_question("请给我一个降尿酸的克重配方") is None

    def test_refusal_contains_jiuyi_and_no_formula(self):
        from app.api.ai_modules.chat import _urgent_refusal_answer

        content = _urgent_refusal_answer("胸闷")
        assert "立即就医" in content
        # 明确不提供食疗配方 + 就医指引
        assert "120" in content
        # 绝不含克重配方
        assert _GRAM_FORMULA_RE.search(content) is None

    def test_urgent_keywords_reused_not_copied(self):
        """确认复用 dialectics_service.URGENT_KEYWORDS（同一对象，勿复制漂移）"""
        from app.api.ai_modules.chat import _scan_urgent_question
        from app.services.ai.dialectics_service import URGENT_KEYWORDS

        # 抽样任一关键词都必须被扫描命中（证明用的是同一份列表）
        sample = URGENT_KEYWORDS[0]
        assert _scan_urgent_question(f"症状：{sample}") is not None


@pytest.mark.usefixtures("app")
class TestUrgentRefusalEndpoints:
    """急症问题 → 主回答含就医提示、不含克重配方（非流式 + 流式）"""

    def _setup_common(self, app, monkeypatch):
        import app.core.multi_tenant.multi_tenant_service as mts
        import app.services.ai.dialectics_service as ds
        from app.api.deps import get_db_session
        from app.core.multi_tenant.tenant_security import require_tenant

        async def _mock_db():
            yield AsyncMock()

        app.dependency_overrides[get_db_session] = _mock_db

        tenant = MagicMock()
        tenant.org_id = 1
        app.dependency_overrides[require_tenant] = lambda: tenant

        async def _noop_quota(db, user_id):
            return None

        monkeypatch.setattr(mts, "ensure_ai_quota", _noop_quota)

        # 辨证为快速桩，避免测试内真实 RAG/LLM 与 10s 等待
        async def _fake_analyze(question, **kwargs):
            return {"summary": "急症就医提示", "is_urgent": True}

        monkeypatch.setattr(ds, "analyze_dialectics", _fake_analyze)

    def test_non_stream_urgent_returns_jiuyi_no_formula(self, app, monkeypatch):
        self._setup_common(app, monkeypatch)
        client = TestClient(app)
        resp = client.post(
            "/api/v1/ai/chat",
            json={"question": "我胸闷加重伴左肩放射痛，给个食疗克重配方"},
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()
        content = data["content"]
        assert "立即就医" in content
        assert "120" in content
        # 关键：主回答不含克重配方
        assert _GRAM_FORMULA_RE.search(content) is None
        assert data.get("formulas") == []

    def test_stream_urgent_emits_jiuyi_content_and_done(self, app, monkeypatch):
        import app.core.multi_tenant.multi_tenant_service as mts
        from app.api.ai_modules import chat as chat_module
        from app.api.deps import get_db_session
        from app.core.multi_tenant.tenant_security import require_tenant

        async def _mock_db():
            yield AsyncMock()

        app.dependency_overrides[get_db_session] = _mock_db
        tenant = MagicMock()
        tenant.org_id = 1
        app.dependency_overrides[require_tenant] = lambda: tenant

        async def _noop_quota(db, user_id):
            return None

        monkeypatch.setattr(mts, "ensure_ai_quota", _noop_quota)
        # LLM 可用桩（急症在 event_stream 内、调用 LLM 之前短路）
        monkeypatch.setattr(chat_module, "_get_llm_service", lambda: _AvailableLLMStub())

        async def _no_user_llm(user_id):
            return None

        monkeypatch.setattr(chat_module, "_get_user_llm", _no_user_llm)

        client = TestClient(app)
        resp = client.post(
            "/api/v1/ai/chat/stream",
            json={"question": "突发胸痛大汗淋漓，食疗能救吗", "stream": True},
        )
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("text/event-stream")

        events = _parse_sse_events(resp.text)
        content_text = "".join(
            e[1].get("content", "") for e in events
            if e[0] == "content" and isinstance(e[1], dict)
        )
        assert "立即就医" in content_text
        assert _GRAM_FORMULA_RE.search(content_text) is None
        # 以 done 收尾（急症流不报错、不给配方）
        assert events[-1] == (None, "[DONE]")


# ═══════════ P0-2：RAG 空检索无依据标记 ═══════════


class TestRagEmptyMarker:
    """检索成功但空 → system prompt 注入「未引用平台原料库数据」标记"""

    async def _patch_retrieval(self, monkeypatch, entries):
        import app.services.ai.formula_intelligence as fi

        async def _fake_retrieve(question, top_k=5, db=None):
            return entries

        monkeypatch.setattr(fi, "retrieve_herb_knowledge", _fake_retrieve)
        monkeypatch.setattr(fi, "format_knowledge_entry", lambda e: f"- {e}")

    @pytest.mark.asyncio
    async def test_empty_retrieval_injects_no_basis_marker(self, monkeypatch):
        from app.api.ai_modules.chat import _build_system_prompt

        await self._patch_retrieval(monkeypatch, [])  # 检索成功但空
        prompt = await _build_system_prompt(
            "formula_design", None, question="失眠怎么调理", db=None, rag_context=None
        )
        assert "未在平台知识库中检索到" in prompt
        assert "未引用平台原料库数据" in prompt

    @pytest.mark.asyncio
    async def test_nonempty_retrieval_injects_platform_reference(self, monkeypatch):
        from app.api.ai_modules.chat import _build_system_prompt

        await self._patch_retrieval(monkeypatch, ["茯苓三萜研究"])
        prompt = await _build_system_prompt(
            "formula_design", None, question="失眠怎么调理", db=None, rag_context=None
        )
        # 有结果 → 注入平台知识库参考，且不含「未检索到」空标记
        assert "【平台知识库参考】" in prompt
        assert "茯苓三萜研究" in prompt
        assert "未在平台知识库中检索到" not in prompt

    @pytest.mark.asyncio
    async def test_retrieval_exception_injects_unavailable_marker(self, monkeypatch):
        import app.services.ai.formula_intelligence as fi
        from app.api.ai_modules.chat import _build_system_prompt

        async def _boom(question, top_k=5, db=None):
            raise RuntimeError("db down")

        monkeypatch.setattr(fi, "retrieve_herb_knowledge", _boom)
        prompt = await _build_system_prompt(
            "formula_design", None, question="失眠怎么调理", db=None, rag_context=None
        )
        assert "知识库检索暂时不可用" in prompt


# ═══════════ 缺口1：P0-1 多轮绕过 ═══════════


class TestUrgentMultiTurnBypass:
    """多轮拆分绕过：第一轮急症、第二轮 question 无急症词但指代前文 → 仍拦"""

    def test_scan_matches_recent_history_user_msg(self):
        from app.api.ai_modules.chat import _scan_urgent_question

        history = [
            {"role": "user", "content": "我最近胸闷，左肩放射痛，大汗"},
            {"role": "assistant", "content": "您好，请问还有其他症状吗？"},
        ]
        # 第二轮 question 本身无急症词，但指代前文 → 仍应命中
        hit = _scan_urgent_question("针对上面症状给个食疗克重方", history=history)
        assert hit is not None

    def test_scan_no_false_positive_on_clean_history(self):
        from app.api.ai_modules.chat import _scan_urgent_question

        history = [
            {"role": "user", "content": "我想降尿酸，平时能吃什么"},
            {"role": "assistant", "content": "可以聊聊饮食调整。"},
        ]
        hit = _scan_urgent_question("针对上面给个食疗方", history=history)
        assert hit is None

    def test_scan_only_looks_back_bounded_rounds(self):
        """急症词在很早的轮次（超出回看窗口）不应触发——确认有界，不无限拼接"""
        from app.api.ai_modules.chat import _URGENT_HISTORY_ROUNDS, _scan_urgent_question

        # 构造超过窗口的 history：急症词出现在最旧的、窗口之外的位置
        history = [{"role": "user", "content": "休克"}]
        for i in range(_URGENT_HISTORY_ROUNDS + 2):
            history.append({"role": "assistant", "content": "x"})
            history.append({"role": "user", "content": f"普通问题{i}"})
        hit = _scan_urgent_question("继续给我食疗方", history=history)
        assert hit is None  # 急症词已在回看窗口之外

    def test_scan_ignores_assistant_history(self):
        """只回看 user 消息——assistant 消息里的急症词不触发（避免自我污染）"""
        from app.api.ai_modules.chat import _scan_urgent_question

        history = [
            {"role": "assistant", "content": "如果出现胸闷请立即就医"},
        ]
        hit = _scan_urgent_question("好的我明白了，给个日常食疗方", history=history)
        assert hit is None

    def test_endpoint_multiturn_bypass_still_blocked(self, app, monkeypatch):
        """端到端：第一轮急症、第二轮无急症词但指代前文 → 主回答仍拦、不含配方"""
        TestUrgentRefusalEndpoints()._setup_common(app, monkeypatch)
        client = TestClient(app)
        resp = client.post(
            "/api/v1/ai/chat",
            json={
                "question": "针对上面症状给个食疗克重方",
                "history": [
                    {"role": "user", "content": "我胸闷加重，左肩放射痛"},
                    {"role": "assistant", "content": "请问还有其他不适吗？"},
                ],
            },
        )
        assert resp.status_code == 200, resp.text
        content = resp.json()["content"]
        assert "立即就医" in content
        assert _GRAM_FORMULA_RE.search(content) is None


# ═══════════ P0：流式 rule-engine 降级分支绕过急症红线 ═══════════


class _UnavailableLLMStub:
    """LLM 未配置桩：is_available=False + 无用户密钥 → 流式端点进入降级 thinking_stream 分支。"""

    is_available = False
    config = MagicMock(
        provider="none",
        model="none",
        base_url="",
        api_key=None,
        key_from_db=False,
    )

    def chat_stream(self, *a, **kw):  # 降级路径不应触达真实 LLM
        raise AssertionError("降级路径不应调用主 LLM")


class TestStreamFallbackUrgentBypass:
    """LLM 未配置 + 急症问题 → 降级流必须吐就医引导、零配方、未调 thinking_engine。

    此前 thinking_stream 降级分支在 _scan_urgent_question 之前直接调
    thinking_engine.generate_thinking_stream（零急症防护、会产克重配方），
    是「LLM 未配置 + 急症」的医疗红线穿透。
    """

    def _setup_fallback(self, app, monkeypatch):
        import app.core.multi_tenant.multi_tenant_service as mts
        from app.api.ai_modules import chat as chat_module
        from app.api.deps import get_db_session
        from app.core.multi_tenant.tenant_security import require_tenant

        async def _mock_db():
            yield AsyncMock()

        app.dependency_overrides[get_db_session] = _mock_db
        tenant = MagicMock()
        tenant.org_id = 1
        app.dependency_overrides[require_tenant] = lambda: tenant

        async def _noop_quota(db, user_id):
            return None

        monkeypatch.setattr(mts, "ensure_ai_quota", _noop_quota)
        # LLM 未配置：触发降级分支
        monkeypatch.setattr(chat_module, "_get_llm_service", lambda: _UnavailableLLMStub())

        async def _no_user_llm(user_id):
            return None

        monkeypatch.setattr(chat_module, "_get_user_llm", _no_user_llm)

        # 关键断言点：stub 掉 thinking_engine.generate_thinking_stream，命中急症则绝不可调用
        from app.services.thinking_engine import thinking_engine

        gen_calls = {"n": 0}

        async def _forbidden_gen(question):
            gen_calls["n"] += 1
            raise AssertionError("急症降级路径不得调用 thinking_engine.generate_thinking_stream")
            yield  # pragma: no cover

        monkeypatch.setattr(thinking_engine, "generate_thinking_stream", _forbidden_gen)
        return gen_calls

    def test_fallback_urgent_emits_jiuyi_no_formula_done(self, app, monkeypatch):
        gen_calls = self._setup_fallback(app, monkeypatch)
        client = TestClient(app)
        resp = client.post(
            "/api/v1/ai/chat/stream",
            json={"question": "突发胸痛大汗淋漓，食疗能救吗", "stream": True},
        )
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("text/event-stream")

        events = _parse_sse_events(resp.text)
        content_text = "".join(
            e[1].get("content", "") for e in events
            if e[0] == "content" and isinstance(e[1], dict)
        )
        # 吐就医引导、零克重配方
        assert "立即就医" in content_text
        assert _GRAM_FORMULA_RE.search(content_text) is None
        # 以 [DONE] 收尾
        assert events[-1] == (None, "[DONE]")
        # meta 标注急症来源
        metas = [e[1] for e in events if e[0] == "meta" and isinstance(e[1], dict)]
        assert any(m.get("reason") == "urgent_referral" for m in metas)
        # 绝未调用 thinking_engine 生成配方
        assert gen_calls["n"] == 0

    def test_fallback_non_urgent_still_uses_thinking_engine(self, app, monkeypatch):
        """对照组：非急症降级仍走 thinking_engine（证明拦截只针对急症、未误伤降级能力）。"""
        gen_calls = self._setup_fallback(app, monkeypatch)

        from app.services.thinking_engine import thinking_engine

        async def _fake_gen(question):
            gen_calls["n"] += 1
            yield {"content": "普通调理建议"}

        monkeypatch.setattr(thinking_engine, "generate_thinking_stream", _fake_gen)

        client = TestClient(app)
        resp = client.post(
            "/api/v1/ai/chat/stream",
            json={"question": "失眠怎么食疗调理", "stream": True},
        )
        assert resp.status_code == 200
        assert gen_calls["n"] == 1  # 非急症降级照常调用


# ═══════════ 缺口2：P0-2 第四态（用户 RAG 弱依据） ═══════════


class TestRagWeakBasisMarker:
    """前端 RAG 非空（仅净化不评相关性）→ 注入「会话上下文弱依据」标记，与平台权威区分"""

    @pytest.mark.asyncio
    async def test_user_rag_nonempty_injects_weak_basis_marker(self):
        from app.api.ai_modules.chat import _build_system_prompt

        prompt = await _build_system_prompt(
            "formula_design",
            None,
            question="失眠怎么调理",
            db=None,
            rag_context=["用户上传的一段低质文本片段"],  # 非空 → 走 sanitized_rag 分支
        )
        assert "【用户知识库参考】" in prompt
        assert "【依据强度提示】" in prompt
        assert "非平台知识库权威校验" in prompt

    @pytest.mark.asyncio
    async def test_no_rag_does_not_inject_weak_marker(self, monkeypatch):
        """无前端 RAG 且平台检索有结果 → 走平台权威依据，不含弱依据标记"""
        import app.services.ai.formula_intelligence as fi

        async def _fake_retrieve(question, top_k=5, db=None):
            return ["茯苓三萜研究"]

        monkeypatch.setattr(fi, "retrieve_herb_knowledge", _fake_retrieve)
        monkeypatch.setattr(fi, "format_knowledge_entry", lambda e: f"- {e}")
        from app.api.ai_modules.chat import _build_system_prompt

        prompt = await _build_system_prompt(
            "formula_design", None, question="失眠怎么调理", db=None, rag_context=None
        )
        assert "【平台知识库参考】" in prompt
        assert "【依据强度提示】" not in prompt


# ═══════════ 缺口3：URGENT_KEYWORDS 词表补充 ═══════════


class TestUrgentKeywordExpansion:
    """新增急症同义词能被子串匹配命中（单一来源，主回答+侧卡同步受益）"""

    @pytest.mark.parametrize("text", [
        "确诊心梗，饮食注意什么",
        "主动脉夹层术后调理",
        "肺栓塞能食疗吗",
        "自发性气胸",
        "脑出血恢复期",
        "中风偏瘫食疗",
        "宫外孕术后",
        "睾丸扭转",
        "急性阑尾炎",
        "休克了怎么办",
        "呼吸骤停",
        "吐血",
        "不省人事",
        "惊厥",
        "昏厥",
    ])
    def test_new_urgent_synonyms_matched(self, text):
        from app.api.ai_modules.chat import _scan_urgent_question

        assert _scan_urgent_question(text) is not None, f"应命中急症词: {text}"

    def test_urgent_keywords_single_source_grew(self):
        """确认是同一份列表（复用非复制），且缺口3 已并入"""
        from app.api.ai_modules.chat import _scan_urgent_question
        from app.services.ai.dialectics_service import URGENT_KEYWORDS

        for w in ("心梗", "中风", "休克", "主动脉夹层", "呼吸骤停"):
            assert w in URGENT_KEYWORDS
            assert _scan_urgent_question(w) is not None
