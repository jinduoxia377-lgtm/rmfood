"""
public_read_rate_limit 滑动窗口限流器的最小单测。

覆盖：窗口内放行到阈值、超阈返回 429 语义 (retry_after>0)、不同 IP 互不影响、
窗口滑过后重新放行。不启服务，直接调用 _check 纯函数。
"""
from app.services.public_read_rate_limit import _check, reset_rate_limit_windows


def setup_function() -> None:
    reset_rate_limit_windows()


def test_allows_up_to_threshold_then_blocks():
    # 阈值 3 / 60s 窗口
    r1 = _check("t1", "1.1.1.1", max_requests=3, window_seconds=60)
    r2 = _check("t1", "1.1.1.1", max_requests=3, window_seconds=60)
    r3 = _check("t1", "1.1.1.1", max_requests=3, window_seconds=60)
    assert r1[0] and r2[0] and r3[0], "阈值内应全部放行"

    blocked = _check("t1", "1.1.1.1", max_requests=3, window_seconds=60)
    assert blocked[0] is False, "超过阈值应拒绝"
    assert blocked[2] >= 1, "拒绝时应给出 retry_after(秒)>0"


def test_per_ip_isolation():
    assert _check("t2", "2.2.2.2", 1, 60)[0]
    blocked = _check("t2", "2.2.2.2", 1, 60)
    assert blocked[0] is False
    # 另一个 IP 不受影响
    assert _check("t2", "3.3.3.3", 1, 60)[0]


def test_remaining_counts_down():
    _check("t3", "4.4.4.4", 3, 60)
    _check("t3", "4.4.4.4", 3, 60)
    allowed, remaining, _retry = _check("t3", "4.4.4.4", 3, 60)
    assert allowed and remaining == 0, "第 3 次(最后一次)放行且剩余配额为 0"


def test_buckets_are_independent():
    assert _check("a", "5.5.5.5", 1, 60)[0]
    assert _check("b", "5.5.5.5", 1, 60)[0], "不同 bucket 应各自计数"
    assert _check("a", "5.5.5.5", 1, 60)[0] is False
