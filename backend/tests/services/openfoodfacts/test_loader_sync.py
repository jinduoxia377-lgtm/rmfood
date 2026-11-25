"""OpenFoodFacts 同步加载器测试

真实实现 ``app.services.openfoodfacts.loader_sync.OFFLoaderSync`` 是【同步】类：
- ``__init__(self, conn_str)`` 需要连接串；
- ``connect()`` / ``disconnect()`` 为同步方法，连接句柄是 ``self.conn``（非 ``_conn``）；
- ``upsert_batch(products)`` 接收产品列表（无 cursor 参数）；
- ``upsert_products_with_progress(products, batch_size=500)``；
- 无 ``upsert_single``。

这些测试全部通过 mock ``psycopg2.connect`` / ``psycopg2.extras.execute_values`` 隔离，
不依赖真实数据库，因此在任何环境都能稳定运行（既不 ERROR 也不需要外部服务）。
"""

import json
from unittest.mock import MagicMock, patch

import pytest

from app.services.openfoodfacts.loader_sync import OFFLoaderSync

_CONN_STR = "host=localhost port=5432 user=postgres password=test dbname=rmfood"


class TestOFFLoaderSync:
    """OFFLoaderSync 单元测试"""

    @pytest.fixture
    def conn_str(self):
        """psycopg2 连接串 fixture（真实 __init__ 需要此参数）。"""
        return _CONN_STR

    @pytest.fixture
    def loader(self, conn_str):
        """构造同步加载器实例（不建立真实连接）。"""
        return OFFLoaderSync(conn_str)

    def test_connect_disconnect(self, loader):
        """连接和断开连接应正常工作（连接句柄挂在 self.conn）。"""
        mock_conn = MagicMock()

        with patch("psycopg2.connect", return_value=mock_conn) as mock_connect:
            loader.connect()
            mock_connect.assert_called_once_with(loader.conn_str)
            assert loader.conn is mock_conn

            loader.disconnect()
            mock_conn.close.assert_called_once()

    def test_upsert_batch_empty(self, loader):
        """空批次应安全处理，不触碰数据库连接。"""
        result = loader.upsert_batch([])
        assert result == {"inserted": 0, "updated": 0, "failed": 0}

    def test_platform_detection_async_mode(self, loader):
        """驱动路径检测：同步加载器使用 psycopg2，连接初始为空。"""
        assert loader.conn is None
        assert callable(loader.connect)
        assert callable(loader.upsert_batch)
        assert callable(loader.upsert_products_with_progress)

    @patch("psycopg2.extras.execute_values")
    def test_upsert_with_sample_data(self, mock_exec_values, loader):
        """带样本数据的入库操作应执行批量 UPSERT（INSERT ... ON CONFLICT）。"""
        mock_conn = MagicMock()
        with patch("psycopg2.connect", return_value=mock_conn):
            loader.connect()

        sample_data = [
            {
                "external_id": "123456",
                "product_name": "Test Product",
                "effects": ["ingredient1", "ingredient2"],
                "key_ingredients": {"energy": "100kJ"},
                "source": "openfoodfacts",
            }
        ]

        try:
            result = loader.upsert_products_with_progress(sample_data, batch_size=500)
            # 批量写入已提交且计数正确
            assert result["inserted"] == 1
            assert mock_exec_values.called
            # 执行的是 retail_products 的 UPSERT 语句
            sql = mock_exec_values.call_args.args[1]
            assert "retail_products" in sql
            assert "ON CONFLICT" in sql.upper()
            mock_conn.commit.assert_called()
        finally:
            loader.disconnect()

    @patch("psycopg2.extras.execute_values")
    def test_array_jsonb_serialization(self, mock_exec_values, loader):
        """数组列和 JSONB 字段应被正确序列化（Postgres 数组字面量 / JSON 字符串）。"""
        mock_conn = MagicMock()
        with patch("psycopg2.connect", return_value=mock_conn):
            loader.connect()

        test_record = {
            "external_id": "789012",
            "product_name": "Test Item",
            "effects": ["vitamin C", "calcium"],  # 数组列
            "key_ingredients": {"energy": "150kJ", "protein": "5g"},  # JSONB 字段
            "source": "test_source",
        }

        try:
            result = loader.upsert_batch([test_record])
            assert result["inserted"] == 1

            # execute_values(cursor, sql, values, ...) —— 取第三位 values
            rows = mock_exec_values.call_args.args[2]
            row = rows[0]
            # 数组列序列化为 Postgres 数组字面量 {'vitamin C','calcium'}
            assert "{'vitamin C','calcium'}" in row
            # JSONB 列序列化为 JSON 字符串
            expected_json = json.dumps(
                {"energy": "150kJ", "protein": "5g"}, ensure_ascii=False
            )
            assert expected_json in row
        finally:
            loader.disconnect()
