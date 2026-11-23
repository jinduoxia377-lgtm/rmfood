"""
公开只读端点的轻量进程内限流（per-IP 滑动窗口）

复用仓库既有的滑动窗口算法（与 app/utils/auth.py:check_rate_limit、
app/core/middleware/rate_limiter.py、app/api/ai_modules/demo.py 同一思路），
但做成可复用的 FastAPI 依赖工厂：仅挂到指定端点（Depends），
不引入全局中间件，不影响其他路由，也不依赖 slowapi 等第三方库。

设计要点：
- 依赖注入（Depends）而非全局中间件 → 天然按端点+方法隔离，不会误伤其他路由。
- 每进程内存态（dict + threading.Lock），单 worker 部署下精确；多 worker 时为
  每 worker 独立配额（本站 --workers 2、低流量，宽松阈值下可接受）。
- 阈值宽松（默认 60 次/分钟/IP）：正常浏览远达不到，仅拦截脚本式高频轰炸。
- 触发时返回 429 + Retry-After 响应头，符合 HTTP 语义。
- 内存有界：_check() 在持有 _lock 时周期性（每 _SWEEP_INTERVAL 秒一次）清扫
  所有 bucket 下「已离开保留期」的 IP 键，避免长期运行时非活跃 IP 的
  条目无限累积（慢速内存泄漏）。见下方 _RETENTION_SECONDS 说明。
"""
import time
from threading import Lock
from typing import Callable, Dict, List, Tuple

from fastapi import HTTPException, Request, status

from app.utils.client_ip import get_client_ip

# {bucket: {ip: [timestamp, ...]}}
_windows: Dict[str, Dict[str, List[float]]] = {}
_lock = Lock()

# 清扫节流间隔（秒）：两次全量清扫之间的最小间隔，避免每次请求都遍历全部键。
# 与典型窗口（60s）对齐的 5 倍，摊销开销可忽略（O(总键数)/5min）。
_SWEEP_INTERVAL = 300.0

# 保留期（秒）：比所有 bucket 的窗口都宽松的固定上限。任何 IP 的最后活跃时间
# 距今超过该值（即其时间戳列表过滤后为空）即视为陈旧并删除。由于实际窗口最长
# 为 60s 级别，3600s 的保留期远大于任何窗口，绝不会误删仍在窗口内的活跃 IP。
# 这把内存上界约束为「保留期内见过的 IP 数」，而非「进程启动以来见过的所有 IP」。
_RETENTION_SECONDS = 3600.0

# 上次全量清扫的时间戳（time.time()），0 表示尚未清扫过。
_last_sweep: float = 0.0


def _check(bucket: str, ip: str, max_requests: int, window_seconds: int) -> Tuple[bool, int, int]:
    """滑动窗口判定。

    副作用：在持有 _lock 期间，按 _SWEEP_INTERVAL 节流地做一次全量清扫，
    删除保留期（_RETENTION_SECONDS）之外的陈旧 IP 键，使内存有界。
    该清扫不改变本函数对当前 (bucket, ip) 的判定结果。

    Returns:
        (是否放行, 剩余配额, 触发限流时的 retry_after 秒数)
    """
    now = time.time()
    window_start = now - window_seconds

    with _lock:
        _sweep_if_due(now)

        per_ip = _windows.setdefault(bucket, {})
        timestamps = [t for t in per_ip.get(ip, []) if t > window_start]

        if len(timestamps) >= max_requests:
            # 已超限：不记录本次，返回需等待的秒数（距窗口内最早一次请求到期）。
            retry_after = max(1, int(window_seconds - (now - timestamps[0])))
            per_ip[ip] = timestamps
            return False, 0, retry_after

        timestamps.append(now)
        per_ip[ip] = timestamps
        remaining = max_requests - len(timestamps)
        return True, remaining, 0


def _sweep_if_due(now: float) -> None:
    """（调用方须持有 _lock）若距上次清扫超过 _SWEEP_INTERVAL，则做一次全量清扫。

    遍历所有 bucket 的所有 IP，删除「过滤掉超过保留期的旧时间戳后为空」的键，
    即那些已长期不活跃的 IP。O(总键数)，但由 _last_sweep 节流，摊销开销可忽略。
    """
    global _last_sweep
    if now - _last_sweep < _SWEEP_INTERVAL:
        return
    _last_sweep = now

    retention_start = now - _RETENTION_SECONDS
    for per_ip in _windows.values():
        # 先原地把每个 IP 的时间戳列表裁剪到保留期内。
        for ip in list(per_ip.keys()):
            pruned = [t for t in per_ip[ip] if t > retention_start]
            if pruned:
                per_ip[ip] = pruned
            else:
                del per_ip[ip]  # 陈旧且已空：删除键，释放内存。


def rate_limit_dependency(
    bucket: str,
    max_requests: int = 60,
    window_seconds: int = 60,
) -> Callable:
    """构造一个挂到端点上的 FastAPI 依赖（按 IP 限流）。

    Args:
        bucket: 配额桶名（同一 bucket 的多个端点共享每 IP 配额）。
        max_requests: 窗口内允许的最大请求数（宽松默认 60）。
        window_seconds: 窗口大小（秒，默认 60）。
    """

    async def _enforce(request: Request) -> None:
        client_ip = get_client_ip(request)
        allowed, _remaining, retry_after = _check(bucket, client_ip, max_requests, window_seconds)
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="请求过于频繁，请稍后重试",
                headers={"Retry-After": str(retry_after)},
            )

    return _enforce


def reset_rate_limit_windows() -> None:
    """测试辅助：清空所有限流窗口，并重置清扫节流时间戳。"""
    with _lock:
        _windows.clear()
        global _last_sweep
        _last_sweep = 0.0
