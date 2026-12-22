"""服务层惰性导出回归测试（PEP 562）

覆盖两处启动性能改造：
1. ``app/services/__init__.py``：eager import → 模块级 ``__getattr__`` 惰性 re-export；
2. ``app/services/ai_models/pepinvent_adapter.py``：顶层 torch/rdkit → 首次使用时导入。

关键断言都放在干净子进程里执行，避免同一 pytest 进程中其它用例已经导入重依赖
（torch/rdkit 等）造成误判。
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

import app.services as services

_BACKEND_DIR = Path(__file__).resolve().parents[1]

# 历史上就未绑定在 app.services 命名空间的名字（仅存在于 __all__，见模块内注释）
_LEGACY_UNBOUND = {"get_current_user"}
# 映射表里有、但历史 __all__ 未列出的名字（改造前可通过 from app.services import 获取）
_NOT_IN_ALL = {"PipelineConfig"}


def _run_python(code: str) -> str:
    """在干净子进程中执行代码，返回 stdout（失败时带 stderr 断言）"""
    proc = subprocess.run(
        [sys.executable, "-c", code],
        cwd=str(_BACKEND_DIR),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=180,
    )
    assert proc.returncode == 0, proc.stderr
    return proc.stdout.strip()


def test_all_matches_lazy_map():
    """__all__ 与映射表一一对应，不遗漏也不凭空增加导出名"""
    assert set(services.__all__) - set(services._LAZY_EXPORTS) == _LEGACY_UNBOUND
    assert set(services._LAZY_EXPORTS) - set(services.__all__) == _NOT_IN_ALL
    for name, target in services._LAZY_EXPORTS.items():
        module_name, attr_name = target
        assert module_name.startswith("app.services."), name
        assert attr_name, name


def test_submodules_not_in_lazy_map():
    """子模块不放进映射表，``from app.services import news_service`` 交由导入机制处理"""
    for submodule in (
        "news_service",
        "news_admin_service",
        "whitelist",
        "public_read_rate_limit",
    ):
        assert submodule not in services._LAZY_EXPORTS


def test_unknown_attribute_raises_attribute_error():
    """未知属性仍按 PEP 562 抛 AttributeError（而不是 ImportError 等）"""
    with pytest.raises(AttributeError, match="has no attribute"):
        getattr(services, "definitely_not_a_service_xyz")


def test_import_app_services_is_lightweight():
    """``import app.services`` 不得把 torch/rdkit/报告库等重依赖拉进启动链"""
    out = _run_python(
        """
import sys
import app.services  # noqa: F401
heavy = [
    m
    for m in ("torch", "rdkit", "matplotlib", "reportlab", "docx", "scipy")
    if m in sys.modules
]
print(",".join(heavy) or "none")
"""
    )
    assert out == "none"


def test_from_services_import_lazy_export_caches():
    """首次属性访问触发惰性导入，并缓存到模块 globals()"""
    out = _run_python(
        """
import app.services as s
assert "AnswerFormatter" not in vars(s), "惰性导出不应在 import app.services 时绑定"
from app.services import AnswerFormatter
assert vars(s)["AnswerFormatter"] is AnswerFormatter
assert getattr(s, "AnswerFormatter") is AnswerFormatter
print("OK")
"""
    )
    assert out == "OK"


def test_from_services_import_submodule():
    """``from app.services import <子模块>`` 保持可用"""
    out = _run_python(
        """
from app.services import public_read_rate_limit
assert public_read_rate_limit.__name__ == "app.services.public_read_rate_limit"
print("OK")
"""
    )
    assert out == "OK"


def test_pepinvent_adapter_import_is_lightweight():
    """导入适配器模块只做 find_spec 探测，不得真正加载 torch/rdkit"""
    out = _run_python(
        """
import sys
from app.services.ai_models.pepinvent_adapter import RDKIT_AVAILABLE, TORCH_AVAILABLE
print(TORCH_AVAILABLE, RDKIT_AVAILABLE, "torch" in sys.modules, "rdkit" in sys.modules)
"""
    )
    torch_available, rdkit_available, torch_loaded, rdkit_loaded = out.split()
    assert torch_available in {"True", "False"}
    assert rdkit_available in {"True", "False"}
    assert torch_loaded == "False", "导入期不应真正 import torch"
    assert rdkit_loaded == "False", "导入期不应真正 import rdkit"


def test_pepinvent_adapter_lazy_torch_loads_once():
    """首次使用时才真正 import torch，且多次调用只导入一次"""
    out = _run_python(
        """
import sys
import app.services.ai_models.pepinvent_adapter as m
assert m.torch is None, "模块级 torch 占位应为 None"
first = m._get_torch()
second = m._get_torch()
assert first is second, "多次调用应复用同一个 torch 模块对象"
print(m.TORCH_AVAILABLE, first is not None, "torch" in sys.modules)
"""
    )
    torch_available, got_module, torch_loaded = out.split()
    if torch_available == "True":
        assert got_module == "True"
        assert torch_loaded == "True"
    else:
        assert got_module == "False"
        assert torch_loaded == "False"
