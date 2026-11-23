"""回归测试：_classify_chain_length 必须容忍 length=NULL。

背景（2026-11-23 实测发现）：
    bioactive_peptides.length 有 10 行为 NULL（命名/非标准肽，如 Carnosine）。
    旧实现签名 `residues: int` 且首行 `if residues <= 0`，当调用方传 p.length
    (None) 时抛 TypeError -> GET /databases/peptides 整页 500。
    该缺陷被 origin_kingdom=FUNGI 过滤（唯一 Saccharomyces 行 length 为 NULL）暴露。
"""
import pytest

from app.api.db_modules.peptides import _classify_chain_length


def test_none_returns_none():
    """NULL 残基数 → 返回 None（未知），绝不抛异常。"""
    assert _classify_chain_length(None) is None


def test_zero_and_negative_return_none():
    assert _classify_chain_length(0) is None
    assert _classify_chain_length(-3) is None


@pytest.mark.parametrize(
    ("residues", "expected"),
    [
        (2, "DI_TRI_PEPTIDE"),
        (3, "DI_TRI_PEPTIDE"),
        (4, "SHORT_PEPTIDE"),
        (10, "SHORT_PEPTIDE"),
        (11, "MEDIUM_PEPTIDE"),
        (30, "MEDIUM_PEPTIDE"),
        (31, "LONG_PEPTIDE"),
        (43, "LONG_PEPTIDE"),
        (1, None),  # 单残基不属于任何分级
    ],
)
def test_boundaries(residues, expected):
    assert _classify_chain_length(residues) == expected
