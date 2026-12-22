"""DFBP 同步取值归一化的回归测试

2026-12-21 修掉的两个「同步从未成功」的阻断点，这里各留一个断言：

1. ``activity_value`` 在 ``DFBP_PEPTIDE_DATABASE`` 里是 float，而
   ``BioactivePeptide.activity_value`` 是自由文本 ``String(100)``。
   直接赋值会触发 ``asyncpg.DataError: invalid input for query argument $1: 5.0
   (expected str, got float)``，7540 条肽链一条都写不进库。
2. 该列必须保持「原样文本」语义：``"10.54±1.38"`` 这类非纯数字不能被改写，
   dashboard 用 regexp 过滤纯数字行来算活性评分。
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from app.services.data_sources.dfbp_client import _as_text


class TestActivityValueAsText:
    def test_float_becomes_text(self):
        assert _as_text(5.0) == "5.0"

    def test_int_becomes_text(self):
        assert _as_text(7) == "7"

    def test_free_text_is_untouched(self):
        assert _as_text("10.54±1.38") == "10.54±1.38"

    def test_none_stays_none(self):
        assert _as_text(None) is None

    def test_kb_records_are_all_bindable_as_text(self):
        """知识库里每条 activity_value 转成文本后都是 str|None（可直接绑定）。"""
        from app.services.data_sources.dfbp_client import DFBP_PEPTIDE_DATABASE

        for pep in DFBP_PEPTIDE_DATABASE:
            value = _as_text(pep["activity_value"])
            assert value is None or isinstance(value, str)
