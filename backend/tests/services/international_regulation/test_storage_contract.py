"""存储契约：模型列宽不得窄于领域层允许的长度。

历史问题：``external_id`` 为 ``VARCHAR(128)``，而 ``jfsa_external_id`` 由
JFSA 长物质名 slug 生成，个别记录超过 128 字符，导致整批 INSERT 报
``StringDataRightTruncationError``。本测试把「领域上限 → 列宽」的对应关系
钉住，防止以后只改一边。
"""

from app.models.international_regulation import InternationalRegulatoryRecord
from app.services.international_regulation.domain import (
    MAX_CAS_NUMBER_LENGTH,
    MAX_EXTERNAL_ID_LENGTH,
    MAX_SOURCE_VERSION_LENGTH,
    MAX_STATUS_LENGTH,
    MAX_SUBSTANCE_LENGTH,
)

_EXPECTED_WIDTHS = {
    "external_id": MAX_EXTERNAL_ID_LENGTH,
    "substance": MAX_SUBSTANCE_LENGTH,
    "status": MAX_STATUS_LENGTH,
    "source_version": MAX_SOURCE_VERSION_LENGTH,
    "cas_number": MAX_CAS_NUMBER_LENGTH,
}


def test_model_columns_are_at_least_as_wide_as_domain_limits():
    columns = InternationalRegulatoryRecord.__table__.columns

    for name, limit in _EXPECTED_WIDTHS.items():
        length = getattr(columns[name].type, "length", None)
        assert length is not None, f"{name} 应是有界字符串列"
        assert length >= limit, (
            f"{name} 列为 VARCHAR({length})，但领域层允许到 {limit}，"
            "请同步加宽列或收紧上限"
        )


def test_topic_column_is_present_and_bounded():
    column = InternationalRegulatoryRecord.__table__.columns["topic"]
    length = getattr(column.type, "length", None)

    assert length is not None, "topic 应是有界字符串列"
    assert length >= 16, "topic 列宽至少容纳 homology / peptide / general"
    assert column.default is not None or column.server_default is not None
