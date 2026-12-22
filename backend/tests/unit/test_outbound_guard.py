"""R-2 回归测试：用户填写 base_url 的出站 SSRF 防护。

覆盖 `app.api.ai_modules.outbound_guard.validate_outbound_base_url` 的判定规则：
- 预设 provider 默认地址放行 / 空值回退预设
- 回环、链路本地（云元数据）、file: 协议、userinfo、非白名单公网域名 → 400
- AI_ALLOWED_OUTBOUND_HOSTS 精确/后缀白名单
- 白名单域名解析到内网 IP → 拒绝（先解析再校验）
以及两个端点的接线：/models/list、/models/user-key/test 在发请求前先过校验。

纯逻辑测试：DNS 用 monkeypatch 注入固定结果，不联网、不触库。
"""
import socket

import httpx
import pytest
from fastapi import HTTPException

from app.api.ai_modules import models_and_tools
from app.api.ai_modules.models_and_tools import (
    LLMModelsListRequest,
    UserLLMKeyRequest,
    list_llm_models,
)
from app.api.ai_modules.outbound_guard import (
    ALLOWED_HOSTS_ENV,
    validate_outbound_base_url,
)

PUBLIC_IP = "93.184.216.34"


@pytest.fixture(autouse=True)
def _clean_allowlist_env(monkeypatch):
    """默认白名单为空，避免宿主环境变量影响断言"""
    monkeypatch.delenv(ALLOWED_HOSTS_ENV, raising=False)


def _patch_dns(monkeypatch, ip=PUBLIC_IP):
    """把任意主机名解析为固定公网 IP（不联网）"""
    calls = []

    def fake_getaddrinfo(host, port, *args, **kwargs):
        calls.append((host, port))
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port or 443))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    return calls


def _assert_400(raw, provider, detail_part):
    with pytest.raises(HTTPException) as exc:
        validate_outbound_base_url(raw, provider)
    assert exc.value.status_code == 400
    assert detail_part in str(exc.value.detail), exc.value.detail


def _assert_400_empty(provider):
    with pytest.raises(HTTPException) as exc:
        validate_outbound_base_url("", provider)
    assert exc.value.status_code == 400
    assert "无预设默认地址" in str(exc.value.detail)


class TestPresetAllowed:
    def test_empty_raw_returns_preset_default(self):
        assert (
            validate_outbound_base_url("", "deepseek")
            == "https://api.deepseek.com/v1"
        )
        assert (
            validate_outbound_base_url(None, "openai")
            == "https://api.openai.com/v1"
        )

    def test_unknown_provider_without_default_is_rejected(self):
        _assert_400_empty("custom")

    def test_preset_url_allowed(self, monkeypatch):
        _patch_dns(monkeypatch)
        url = "https://api.deepseek.com/v1"
        assert validate_outbound_base_url(url, "deepseek") == url

    def test_whitelisted_hostname_resolving_to_private_is_rejected(self, monkeypatch):
        """先解析再校验：白名单域名解析到内网也必须拒绝"""
        _patch_dns(monkeypatch, ip="127.0.0.1")
        _assert_400("https://api.deepseek.com/v1", "deepseek", "私有/保留")


class TestRejectsInternal:
    def test_loopback(self):
        _assert_400("http://127.0.0.1:6379", "deepseek", "私有/保留")

    def test_cloud_metadata(self):
        _assert_400("http://169.254.169.254/latest/meta-data", "deepseek", "私有/保留")

    def test_rfc1918(self):
        _assert_400("http://10.0.0.5/v1", "openai", "私有/保留")
        _assert_400("http://192.168.1.10/v1", "openai", "私有/保留")
        _assert_400("http://172.16.0.1/v1", "openai", "私有/保留")

    def test_unspecified_and_ipv6_loopback(self):
        _assert_400("http://0.0.0.0:8000/v1", "openai", "私有/保留")
        _assert_400("http://[::1]:8000/v1", "openai", "私有/保留")

    def test_localhost_name(self):
        _assert_400("http://localhost:8000/v1", "openai", "localhost")

    def test_hex_ip_deformation(self, monkeypatch):
        """0x7f.0.0.1 经 libc 解析为 127.0.0.1，必须按解析结果拒绝"""
        _patch_dns(monkeypatch, ip="127.0.0.1")
        _assert_400("http://0x7f.0.0.1:6379", "openai", "私有/保留")


class TestRejectsBadShape:
    def test_file_scheme(self):
        _assert_400("file:///etc/passwd", "deepseek", "协议非法")

    def test_other_schemes(self):
        for raw in ("ftp://example.com/x", "gopher://127.0.0.1:6379/_", "data:text/plain,hi"):
            _assert_400(raw, "deepseek", "协议非法")

    def test_userinfo(self):
        _assert_400("http://user:pass@api.deepseek.com", "deepseek", "用户信息")

    def test_userinfo_host_confusion(self):
        _assert_400("http://api.deepseek.com@evil.example.com", "deepseek", "用户信息")

    def test_invalid_port(self):
        _assert_400("http://api.deepseek.com:99999/v1", "deepseek", "端口非法")


class TestHostAllowlist:
    def test_non_whitelisted_public_domain_rejected(self, monkeypatch):
        _patch_dns(monkeypatch)
        _assert_400("https://evil.example.com/v1", "deepseek", "不在允许出站的白名单内")

    def test_suffix_spoof_rejected(self, monkeypatch):
        _patch_dns(monkeypatch)
        _assert_400("https://api.deepseek.com.evil.com/v1", "deepseek", "不在允许出站的白名单内")

    def test_env_exact_host_allowed(self, monkeypatch):
        _patch_dns(monkeypatch)
        monkeypatch.setenv(ALLOWED_HOSTS_ENV, "gateway.example.com")
        url = "https://gateway.example.com/v1"
        assert validate_outbound_base_url(url, "custom") == url

    def test_env_suffix_host_allowed(self, monkeypatch):
        _patch_dns(monkeypatch)
        monkeypatch.setenv(ALLOWED_HOSTS_ENV, "GATEWAY.example.com,.mycorp.io")
        assert (
            validate_outbound_base_url("https://gateway.example.com/v1", "custom")
            == "https://gateway.example.com/v1"
        )
        assert (
            validate_outbound_base_url("https://llm.mycorp.io/v1", "custom")
            == "https://llm.mycorp.io/v1"
        )

    def test_env_does_not_open_internal_addresses(self, monkeypatch):
        monkeypatch.setenv(ALLOWED_HOSTS_ENV, "127.0.0.1")
        _assert_400("http://127.0.0.1:6379", "custom", "私有/保留")


class _BoomClient:
    """若端点未过校验就发请求，这里会炸"""

    def __init__(self, *args, **kwargs):
        raise AssertionError("校验未生效：端点在 400 之前就构造了 httpx 客户端")


class _FakeResponse:
    status_code = 200
    text = ""

    def json(self):
        return {"data": [{"id": "m1"}]}


class _FakeClient:
    def __init__(self, *args, **kwargs):
        self.calls = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def get(self, url, headers=None):
        _FakeClient.last_url = url
        return _FakeResponse()


class TestEndpointWiring:
    @pytest.mark.asyncio
    async def test_models_list_rejects_loopback(self, monkeypatch):
        async def noop_rate_limit(user_id):
            return None

        monkeypatch.setattr(models_and_tools, "_check_models_proxy_rate_limit", noop_rate_limit)
        monkeypatch.setattr(httpx, "AsyncClient", _BoomClient)
        req = LLMModelsListRequest(
            provider="deepseek", api_key="k" * 32, base_url="http://127.0.0.1:6379"
        )
        with pytest.raises(HTTPException) as exc:
            await list_llm_models(req, current_user=type("U", (), {"id": 1})())
        assert exc.value.status_code == 400
        assert "私有/保留" in str(exc.value.detail)

    @pytest.mark.asyncio
    async def test_models_list_allows_preset_url(self, monkeypatch):
        async def noop_rate_limit(user_id):
            return None

        _patch_dns(monkeypatch)
        monkeypatch.setattr(models_and_tools, "_check_models_proxy_rate_limit", noop_rate_limit)
        monkeypatch.setattr(httpx, "AsyncClient", _FakeClient)
        req = LLMModelsListRequest(
            provider="deepseek",
            api_key="k" * 32,
            base_url="https://api.deepseek.com/v1",
        )
        result = await list_llm_models(req, current_user=type("U", (), {"id": 1})())
        assert result["base_url"] == "https://api.deepseek.com/v1"
        assert _FakeClient.last_url == "https://api.deepseek.com/v1/models"

    @pytest.mark.asyncio
    async def test_user_key_test_rejects_non_whitelisted_domain(self, monkeypatch):
        _patch_dns(monkeypatch)
        monkeypatch.setattr(httpx, "AsyncClient", _BoomClient)
        req = UserLLMKeyRequest(
            provider="deepseek",
            api_key="k" * 32,
            base_url="https://evil.example.com/v1",
        )
        with pytest.raises(HTTPException) as exc:
            await models_and_tools.test_user_llm_key(
                req, current_user=type("U", (), {"id": 1})()
            )
        assert exc.value.status_code == 400
        assert "不在允许出站的白名单内" in str(exc.value.detail)
