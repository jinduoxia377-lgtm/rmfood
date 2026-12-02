"""
P0-5 最小确定性校验层单元测试（2026-11-08）

锁死 chat-module-audit.md P0-5 修复：
- 克重加和守恒：声明总量与各成分之和不符（±5% 容差外）→ 注入「声明Xg/实际加和Yg」；
  一致 → 不误报。
- 氮折算系数：出现含氮量×系数=蛋白计算 → 标注所引用系数、提醒核对（保守口径）。
- 功效机理断言绑定依据：空依据/弱依据 + 强机理断言 → 无依据警示；平台权威依据 → 不误报。

均为纯函数单测，不依赖真实 LLM / DB。
"""
import pytest

# ═══════════ 克重加和守恒 ═══════════


class TestMassSumConservation:
    """声明总量 vs 各成分加和（容差 ±5%）"""

    def test_mismatch_injects_declared_and_summed(self):
        """声明总量与加和不符 → 警示含声明值与加和值"""
        from app.api.ai_modules.chat import _validate_numeric_claims

        # 黄芪10g + 当归6g + 茯苓10g = 26g，却声明总克重 50g（偏差远超 ±5%）
        answer = (
            "推荐配方：\n"
            "- 黄芪 10g\n- 当归 6g\n- 茯苓 10g\n"
            "本配方总克重约 50g。"
        )
        warnings = _validate_numeric_claims(answer)
        mass = [w for w in warnings if "克重校验" in w]
        assert mass, "加和不符应触发克重校验警示"
        assert "声明50g" in mass[0]
        assert "实际加和" in mass[0]
        assert "26" in mass[0]  # 实际加和值

    def test_match_no_false_positive(self):
        """声明总量与加和一致（容差内）→ 不误报"""
        from app.api.ai_modules.chat import _validate_numeric_claims

        # 黄芪10g + 当归6g + 茯苓10g = 26g，声明总量 26g
        answer = (
            "推荐配方：\n"
            "- 黄芪 10g\n- 当归 6g\n- 茯苓 10g\n"
            "本配方总克重约 26g。"
        )
        warnings = _validate_numeric_claims(answer)
        assert not any("克重校验" in w for w in warnings), "加和一致不应误报"

    def test_within_tolerance_no_warning(self):
        """加和与声明在 ±5% 容差内 → 不误报"""
        from app.api.ai_modules.chat import _validate_numeric_claims

        # 加和 26g，声明 27g（偏差约 3.8%，容差内）
        answer = "黄芪 10g\n当归 6g\n茯苓 10g\n总克重 27g。"
        warnings = _validate_numeric_claims(answer)
        assert not any("克重校验" in w for w in warnings)

    def test_no_declared_total_no_warning(self):
        """无声明总量 → 判不准，不做加和校验（宁保守不误报）"""
        from app.api.ai_modules.chat import _validate_numeric_claims

        answer = "推荐配方：黄芪 10g、当归 6g、茯苓 10g。"
        warnings = _validate_numeric_claims(answer)
        assert not any("克重校验" in w for w in warnings)

    def test_no_herb_doses_no_warning(self):
        """无内置成分克重 → 不触发（避免把正文非配方 g 值误计）"""
        from app.api.ai_modules.chat import _validate_numeric_claims

        answer = "每日饮水量建议 2000g，本方案总克重 2000g。"
        warnings = _validate_numeric_claims(answer)
        assert not any("克重校验" in w for w in warnings)


# ═══════════ 氮折算系数标注 ═══════════


class TestNitrogenFactorAnnotation:
    """出现含氮量×系数=蛋白 → 标注所引用系数、提醒核对（保守，不判对错）"""

    def test_general_protein_coefficient_annotated(self):
        from app.api.ai_modules.chat import _validate_numeric_claims

        answer = "本方中蛋白粉理论蛋白含量 = 含氮量 × 6.25 = 12g。"
        warnings = _validate_numeric_claims(answer)
        nitrogen = [w for w in warnings if "折算系数" in w]
        assert nitrogen, "含氮量×系数计算应标注系数"
        assert "6.25" in nitrogen[0]

    def test_wheat_coefficient_annotated(self):
        from app.api.ai_modules.chat import _validate_numeric_claims

        answer = "小麦蛋白理论含量 = 含氮量 × 5.79。"
        warnings = _validate_numeric_claims(answer)
        nitrogen = [w for w in warnings if "折算系数" in w]
        assert nitrogen
        assert "5.79" in nitrogen[0]

    def test_no_nitrogen_calc_no_annotation(self):
        """无含氮量计算 → 不标注（避免误报）"""
        from app.api.ai_modules.chat import _validate_numeric_claims

        answer = "推荐配方：黄芪 10g、茯苓 10g，总克重 20g。"
        warnings = _validate_numeric_claims(answer)
        assert not any("折算系数" in w for w in warnings)

    def test_nitrogen_word_without_coefficient_no_annotation(self):
        """出现含氮量但无系数数字 → 判不准，不标注"""
        from app.api.ai_modules.chat import _validate_numeric_claims

        answer = "本原料含氮量较高，理论蛋白含量请参考检测报告。"
        warnings = _validate_numeric_claims(answer)
        assert not any("折算系数" in w for w in warnings)


# ═══════════ 功效机理断言绑定依据（groundedness）═══════════


class TestGroundednessWarnings:
    """强机理断言 + 依据态 → 无依据/弱依据/权威依据三态警示"""

    _MECHANISM_ANSWER = (
        "方解与机理：本方中茯苓三萜可通过调节 NF-κB 通路抑制炎症反应，"
        "显著降低血清尿酸水平。"
    )

    def test_strong_mechanism_empty_basis_warns(self):
        """空依据（检索成功但无命中）+ 强机理断言 → 无依据警示"""
        from app.api.ai_modules.chat import _KB_STATE_EMPTY, _append_groundedness_warnings

        warnings = _append_groundedness_warnings(self._MECHANISM_ANSWER, _KB_STATE_EMPTY)
        assert warnings, "空依据下的机理断言应警示"
        assert "缺乏平台知识库依据" in warnings[0]
        assert "模型生成" in warnings[0]

    def test_strong_mechanism_unavailable_basis_warns(self):
        """检索异常（依据不可用）+ 强机理断言 → 无依据警示"""
        from app.api.ai_modules.chat import (
            _KB_STATE_UNAVAILABLE,
            _append_groundedness_warnings,
        )

        warnings = _append_groundedness_warnings(
            self._MECHANISM_ANSWER, _KB_STATE_UNAVAILABLE
        )
        assert warnings
        assert "缺乏平台知识库依据" in warnings[0]

    def test_strong_mechanism_weak_basis_flags_weak(self):
        """弱依据（前端 RAG 非空）+ 强机理断言 → 弱依据提示"""
        from app.api.ai_modules.chat import _KB_STATE_WEAK_USER, _append_groundedness_warnings

        warnings = _append_groundedness_warnings(
            self._MECHANISM_ANSWER, _KB_STATE_WEAK_USER
        )
        assert warnings
        assert "弱依据" in warnings[0]
        assert "非平台知识库权威" in warnings[0]

    def test_platform_basis_no_false_positive(self):
        """平台知识库有命中（权威依据）→ 不误报"""
        from app.api.ai_modules.chat import _KB_STATE_PLATFORM, _append_groundedness_warnings

        warnings = _append_groundedness_warnings(
            self._MECHANISM_ANSWER, _KB_STATE_PLATFORM
        )
        assert warnings == [], "平台权威依据不应误报"

    def test_unknown_state_no_warning(self):
        """bot 上下文/未检索（判不准）→ 宁保守不提示"""
        from app.api.ai_modules.chat import _KB_STATE_NONE, _append_groundedness_warnings

        assert _append_groundedness_warnings(self._MECHANISM_ANSWER, _KB_STATE_NONE) == []
        assert _append_groundedness_warnings(self._MECHANISM_ANSWER, None) == []

    def test_no_mechanism_assertion_no_warning(self):
        """无强机理断言 → 不提示（即便依据为空）"""
        from app.api.ai_modules.chat import _KB_STATE_EMPTY, _append_groundedness_warnings

        plain = "推荐配方：黄芪 10g、茯苓 10g，煎煮代茶饮，每日一剂。"
        assert _append_groundedness_warnings(plain, _KB_STATE_EMPTY) == []

    @pytest.mark.asyncio
    async def test_resolve_kb_state_empty(self, monkeypatch):
        """_resolve_kb_state：平台检索成功但空 → empty"""
        import app.services.ai.formula_intelligence as fi
        from app.api.ai_modules.chat import _KB_STATE_EMPTY, _resolve_kb_state

        async def _fake_retrieve(question, top_k=5, db=None):
            return []

        monkeypatch.setattr(fi, "retrieve_herb_knowledge", _fake_retrieve)
        state = await _resolve_kb_state("formula_design", "失眠怎么调理", None, db=None)
        assert state == _KB_STATE_EMPTY

    @pytest.mark.asyncio
    async def test_resolve_kb_state_weak_user_rag(self, monkeypatch):
        """前端 RAG 非空 → weak_user"""
        from app.api.ai_modules.chat import _KB_STATE_WEAK_USER, _resolve_kb_state

        state = await _resolve_kb_state(
            "formula_design", "失眠", ["用户上传的低质片段"], db=None
        )
        assert state == _KB_STATE_WEAK_USER

    @pytest.mark.asyncio
    async def test_resolve_kb_state_platform_hit(self, monkeypatch):
        """平台检索有命中 → platform"""
        import app.services.ai.formula_intelligence as fi
        from app.api.ai_modules.chat import _KB_STATE_PLATFORM, _resolve_kb_state

        async def _fake_retrieve(question, top_k=5, db=None):
            return ["茯苓三萜研究"]

        monkeypatch.setattr(fi, "retrieve_herb_knowledge", _fake_retrieve)
        state = await _resolve_kb_state("formula_design", "失眠怎么调理", None, db=None)
        assert state == _KB_STATE_PLATFORM
