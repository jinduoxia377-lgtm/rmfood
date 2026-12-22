"""统一出站地址校验（SSRF 防护）。

用户填写的 ``base_url`` 会被后端代理请求（``GET {base_url}/models``、
``POST {base_url}/chat/completions``）。若不校验，认证用户可将其指向内网
服务或云元数据地址（``169.254.169.254``），构成 SSRF。所有用户可控的
出站地址必须经过 :func:`validate_outbound_base_url`：

1. 空值 → 返回该 provider 的预设默认 base_url（不放行任意空值）；
2. 协议仅允许 http/https（拒绝 ``file:`` / ``ftp:`` / ``gopher:`` / ``data:`` 等）；
3. 拒绝带用户信息的 URL（``user:pass@host``，可用来混淆真实主机）；
4. **先解析再校验**：对 host 做 ``getaddrinfo``，任一解析结果落入
   私有/保留/回环/链路本地网段即拒绝，避免 ``http://0x7f.0.0.1``、
   ``http://2130706433`` 等 IP 变形绕过；
5. 主机名白名单：provider 预设域名（来自
   ``app.services.llm_service.PROVIDER_DEFAULTS``）+ 环境变量
   ``AI_ALLOWED_OUTBOUND_HOSTS``（逗号分隔，大小写不敏感，
   支持精确匹配与 ``.suffix`` 后缀匹配）。默认白名单为空时仅放行
   预设 provider 域名，用户自定义域名默认被拒。

已知残留风险（本轮不处理）：校验时解析一次、真正建连时 httpx 再解析一次，
理论上存在 DNS rebinding（两次解析返回不同地址）窗口。
"""
from __future__ import annotations

import ipaddress
import os
import socket
import urllib.parse

from fastapi import HTTPException, status

# 允许的出站协议
ALLOWED_SCHEMES: tuple[str, ...] = ("http", "https")

# 额外白名单环境变量（逗号分隔主机名，支持 .suffix 后缀匹配）
ALLOWED_HOSTS_ENV = "AI_ALLOWED_OUTBOUND_HOSTS"

# 私有/保留/回环/链路本地/未指定/组播网段（IPv4 + IPv6）
_FORBIDDEN_NETWORKS = tuple(
    ipaddress.ip_network(cidr)
    for cidr in (
        "0.0.0.0/8",
        "10.0.0.0/8",
        "100.64.0.0/10",      # 运营商级 NAT
        "127.0.0.0/8",
        "169.254.0.0/16",     # 链路本地（含云元数据 169.254.169.254）
        "172.16.0.0/12",
        "192.0.0.0/24",
        "192.0.2.0/24",
        "192.168.0.0/16",
        "198.18.0.0/15",
        "198.51.100.0/24",
        "203.0.113.0/24",
        "224.0.0.0/4",        # 组播
        "240.0.0.0/4",        # 保留
        "::/128",
        "::1/128",
        "fc00::/7",           # 唯一本地地址
        "fe80::/10",          # IPv6 链路本地
        "ff00::/8",           # IPv6 组播
    )
)


def _bad(reason: str) -> HTTPException:
    """构造 400 响应（校验失败一律 400，原因具体化）"""
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=reason)


def _provider_defaults() -> dict[str, dict[str, str]]:
    """懒加载 provider 预设表（单一事实来源：services.llm_service）。

    延迟导入避免本模块成为服务启动期重依赖；导入失败时返回空表（fail-closed：
    既没有预设默认地址，也没有预设白名单域名）。
    """
    try:
        from ...services.llm_service import PROVIDER_DEFAULTS

        return PROVIDER_DEFAULTS
    except Exception:  # pragma: no cover - 仅防御性兜底
        return {}


def _normalize_host(host: str | None) -> str:
    """主机名规范化：去空白、小写、去末尾点"""
    return (host or "").strip().lower().rstrip(".")


def preset_base_url(provider: str | None) -> str:
    """返回 provider 的预设默认 base_url（未知 provider 返回空串）"""
    entry = _provider_defaults().get((provider or "").strip().lower()) or {}
    return (entry.get("base_url") or "").strip()


def preset_hosts(provider: str | None) -> frozenset[str]:
    """返回 provider 预设域名集合（从 PROVIDER_DEFAULTS 的 base_url 解析，不硬编码）"""
    host = _normalize_host(urllib.parse.urlparse(preset_base_url(provider)).hostname)
    return frozenset({host}) if host else frozenset()


def env_allowed_hosts() -> frozenset[str]:
    """解析环境变量 AI_ALLOWED_OUTBOUND_HOSTS（逗号分隔，支持 .suffix）"""
    raw = os.environ.get(ALLOWED_HOSTS_ENV, "") or ""
    return frozenset(
        _normalize_host(item) for item in raw.split(",") if item.strip()
    )


def _host_matches(host: str, allowed: frozenset[str]) -> bool:
    """精确匹配或 ``.suffix`` 后缀匹配（大小写不敏感）"""
    for entry in allowed:
        if entry.startswith("."):
            base = entry[1:]
            if host == base or host.endswith(entry):
                return True
        elif host == entry:
            return True
    return False


def is_forbidden_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """判断解析出的 IP 是否属于私有/保留/回环/链路本地/未指定/组播地址"""
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_unspecified
        or ip.is_reserved
        or ip.is_multicast
    ):
        return True
    return any(ip in net for net in _FORBIDDEN_NETWORKS if net.version == ip.version)


def validate_outbound_base_url(raw: str | None, provider: str | None) -> str:
    """校验并返回可安全出站的 base_url；校验失败抛 400。

    参数:
        raw      — 用户填写的 base_url（可为空，空则回退 provider 预设默认值）
        provider — provider 标识（deepseek/openai/zhipu/qwen/...），用于预设地址与白名单

    返回:
        规范化（strip）后的 base_url

    异常:
        HTTPException(400)，detail 为具体中文原因（协议非法 / 私有地址 / 不在白名单 等）
    """
    provider_norm = (provider or "").strip().lower()
    candidate = (raw or "").strip()

    # 1. 空值 → provider 预设默认地址（未知 provider 且无地址则拒绝，不放行空值）
    if not candidate:
        candidate = preset_base_url(provider_norm)
        if not candidate:
            raise _bad(
                f"base_url 为空，且提供商 {provider_norm or '（未指定）'} 无预设默认地址，"
                "请填写允许出站的 API 地址"
            )

    parsed = urllib.parse.urlparse(candidate)

    # 2. 协议白名单
    scheme = (parsed.scheme or "").lower()
    if scheme not in ALLOWED_SCHEMES:
        raise _bad(f"base_url 协议非法：仅允许 http/https，实际为 {scheme or '空'}")

    # 3. 拒绝用户信息（user:pass@）
    if parsed.username is not None or parsed.password is not None:
        raise _bad("base_url 不允许包含用户信息（user:pass@）")

    host = _normalize_host(parsed.hostname)
    if not host:
        raise _bad("base_url 缺少有效主机名")

    # 4. localhost 及其子域显式拒绝（不依赖 DNS）
    if host == "localhost" or host.endswith(".localhost"):
        raise _bad(f"base_url 不允许指向 localhost：{host}")

    # 5. 端口合法性（urlparse.port 对非法端口抛 ValueError）
    try:
        port = parsed.port
    except ValueError:
        raise _bad("base_url 端口非法")

    # 6. 先解析再校验：所有解析结果都不得落入私有/保留网段
    try:
        infos = socket.getaddrinfo(host, port or None, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError, ValueError):
        raise _bad(f"base_url 主机解析失败：{host}")
    if not infos:
        raise _bad(f"base_url 主机无法解析：{host}")

    for info in infos:
        ip_str = str(info[4][0]).split("%", 1)[0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            continue
        if is_forbidden_ip(ip):
            raise _bad(
                f"base_url 指向私有/保留地址，禁止出站：{ip_str}（host={host}）"
            )

    # 7. 域名白名单：provider 预设域名 + AI_ALLOWED_OUTBOUND_HOSTS
    allowed = preset_hosts(provider_norm) | env_allowed_hosts()
    if not _host_matches(host, allowed):
        raise _bad(
            f"base_url 主机 {host} 不在允许出站的白名单内"
            f"（provider {provider_norm or '（未指定）'} 预设域名 + 环境变量 {ALLOWED_HOSTS_ENV}）"
        )

    return candidate
