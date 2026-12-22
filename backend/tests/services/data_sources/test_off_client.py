"""OFFClient 单元测试（使用 mock）

NOTE(2026-12-21): ``OFFClient._http_client`` 是 ``__init__`` 里创建的**实例属性**，
``@patch.object(OFFClient, '_http_client')`` 需要类属性 → 6 个测试全部
``AttributeError: <class 'OFFClient'> does not have the attribute '_http_client'``。
改为 patch ``httpx.Client``，构造出来的实例就拿到 MagicMock。
"""
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app.services.data_sources.off_api import OFFClient

PATCH_HTTP = "app.services.data_sources.off_api.httpx.Client"


def _query(url: str) -> dict[str, list[str]]:
    """取出请求 URL 的查询参数（OFF 客户端会 URL 编码，直接对原始串做子串断言会
    把 `en:snacks` 误判为 `en%3Asnacks`）。"""
    return parse_qs(urlparse(url).query)


class TestOFFClient:
    """OFFClient 测试套件"""

    def test_initialization(self):
        """测试客户端初始化"""
        client = OFFClient()
        assert client._http_client is not None
        # httpx.Client 应该有 timeout 和 headers 属性
        assert hasattr(client._http_client, 'timeout')

    @patch(PATCH_HTTP)
    def test_search_by_keyword_success(self, mock_client_cls, caplog):
        """测试关键词搜索成功响应"""
        # Arrange
        mock_http = mock_client_cls.return_value
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "count": 10,
            "products": [{"code": "123", "product_name": "Test"}]
        }
        mock_http.get.return_value = mock_response

        client = OFFClient()

        # Act
        result = client.search_by_keyword("test product")

        # Assert
        assert result["count"] == 10
        assert len(result["products"]) == 1
        assert result["products"][0]["code"] == "123"
        mock_http.get.assert_called_once()
        call_args = mock_http.get.call_args[0][0]
        assert _query(call_args)["search_terms"] == ["test product"]

    @patch(PATCH_HTTP)
    def test_search_by_keyword_with_filters(self, mock_client_cls):
        """测试带过滤器的关键词搜索"""
        mock_http = mock_client_cls.return_value
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {"count": 0, "products": []}
        mock_http.get.return_value = mock_response

        client = OFFClient()
        client.search_by_keyword(
            "test",
            brand="BrandX",
            category_tag="en:snacks"
        )

        # Assert品牌和分类参数被包含在请求中
        query = _query(mock_http.get.call_args[0][0])
        assert query["brands"] == ["BrandX"]
        assert query["categories_tags_contains"] == ["en:snacks"]

    @patch(PATCH_HTTP)
    def test_search_by_barcode_found(self, mock_client_cls):
        """测试条码查询找到产品"""
        mock_http = mock_client_cls.return_value
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {"product": {"code": "12345", "product_name": "Test"}}
        mock_http.get.return_value = mock_response

        client = OFFClient()
        result = client.search_by_barcode("12345")

        assert result is not None
        assert result["product"]["code"] == "12345"

    @patch(PATCH_HTTP)
    def test_search_by_barcode_not_found(self, mock_client_cls):
        """测试条码查询未找到产品（返回 404）"""
        mock_http = mock_client_cls.return_value
        mock_response = MagicMock()
        mock_response.status_code = 404
        mock_http.get.return_value = mock_response

        client = OFFClient()
        result = client.search_by_barcode("99999")

        assert result is None

    @patch(PATCH_HTTP)
    def test_search_by_category(self, mock_client_cls):
        """测试分类搜索"""
        mock_http = mock_client_cls.return_value
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {"count": 5, "products": []}
        mock_http.get.return_value = mock_response

        client = OFFClient()
        result = client.search_by_category("en:snacks")

        assert result["count"] == 5
        query = _query(mock_http.get.call_args[0][0])
        assert query["categories_tags_contains"] == ["en:snacks"]

    @patch(PATCH_HTTP)
    def test_search_by_keyword_on_error(self, mock_client_cls):
        """网络错误应向上抛出，由服务层做镜像故障转移（client 层不静默吞错）"""
        mock_http = mock_client_cls.return_value
        # 真实网络故障在 httpx 里就是 ConnectError(HTTPError 子类)。
        # 原断言「返回空结果」与实现相反：off_api.py:83-88 记录日志后 `raise`，
        # 目的是让服务层换镜像重试。
        mock_http.get.side_effect = httpx.ConnectError("Network error")

        client = OFFClient()
        with pytest.raises(httpx.HTTPError):
            client.search_by_keyword("test")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
