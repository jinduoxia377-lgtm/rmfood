"""
P0-3 回归测试：MCP test 端点 SSRF 防护。

验证 admin_mcp_router 的：
- `_is_forbidden_ip`：内网/回环/链路本地/保留地址判定
- `_assert_safe_mcp_url`：协议白名单 + localhost/内网禁止

纯逻辑测试，不触库、不联网（IP 字面量 getaddrinfo 无需 DNS）。
"""
import pytest
from fastapi import HTTPException

from app.api.v1.admin_mcp_router import _assert_safe_mcp_url, _is_forbidden_ip


class TestIsForbiddenIp:
    @pytest.mark.parametrize("ip", [
        "127.0.0.1", "127.0.0.2",
        "10.0.0.1", "10.255.255.254",
        "172.16.0.1", "172.31.255.254",
        "192.168.0.1", "192.168.255.254",
        "169.254.1.1",
        "0.0.0.0",
        "::1",
        "fe80::1",
        "fd00::1",
    ])
    def test_forbidden(self, ip):
        assert _is_forbidden_ip(ip) is True, f"{ip} 应判为禁止访问"

    @pytest.mark.parametrize("ip", [
        "8.8.8.8", "1.1.1.1", "114.114.114.114", "2606:4700:4700::1111",
    ])
    def test_public(self, ip):
        assert _is_forbidden_ip(ip) is False, f"{ip} 应为可访问公网地址"


class TestAssertSafeMcpUrl:
    @pytest.mark.asyncio
    @pytest.mark.parametrize("url", [
        "http://localhost:9999/mcp",
        "http://127.0.0.1:9999/mcp",
        "http://10.0.0.5:8080/mcp",
        "http://192.168.1.10/mcp",
        "http://[::1]:8000/mcp",
    ])
    async def test_rejects_internal(self, url):
        with pytest.raises(HTTPException) as exc:
            await _assert_safe_mcp_url(url)
        assert exc.value.status_code == 400

    @pytest.mark.asyncio
    async def test_rejects_bad_scheme(self):
        with pytest.raises(HTTPException) as exc:
            await _assert_safe_mcp_url("ftp://example.com/mcp")
        assert exc.value.status_code == 400

    @pytest.mark.asyncio
    async def test_rejects_empty(self):
        with pytest.raises(HTTPException) as exc:
            await _assert_safe_mcp_url("")
        assert exc.value.status_code == 400

    @pytest.mark.asyncio
    async def test_allows_public_ip_literal(self):
        # 公网 IP 字面量：getaddrinfo 无需真实 DNS，应通过
        await _assert_safe_mcp_url("http://8.8.8.8/mcp")
        await _assert_safe_mcp_url("https://1.1.1.1/")
