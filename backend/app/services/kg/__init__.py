"""知识图谱服务模块"""

from .reasoning_engine import (
    ConflictResult,
    ConflictType,
    InferenceReport,
    KnowledgeGraphReasoningEngine,
    PathResult,
    SynergyResult,
    SynergyType,
    get_reasoning_engine,
)

# inference_agent 依赖 agent tools（进而依赖 RAG/LLM 栈），导入成本高，
# 且会通过 ``register_tool`` 的装饰链把整包工具拉进启动链。这里改为
# PEP 562 模块级惰性 re-export：``from app.services.kg import KGQueryTool``
# 仍然可用，但只有真正取用对应名字时才导入 inference_agent。
_LAZY_INFERENCE_EXPORTS = {
    "KGQueryTool": "KGQueryTool",
    "KGReasonTool": "KGReasonTool",
    "KGVisualizeTool": "KGVisualizeTool",
}

__all__ = [
    "KnowledgeGraphReasoningEngine",
    "PathResult",
    "SynergyResult",
    "SynergyType",
    "ConflictResult",
    "ConflictType",
    "InferenceReport",
    "get_reasoning_engine",
    "KGQueryTool",
    "KGReasonTool",
    "KGVisualizeTool",
]


def __getattr__(name: str):
    """按需导入 inference_agent 中的工具类（PEP 562）。"""
    if name in _LAZY_INFERENCE_EXPORTS:
        from importlib import import_module

        module = import_module(".inference_agent", __name__)
        value = getattr(module, _LAZY_INFERENCE_EXPORTS[name])
        globals()[name] = value  # 缓存，后续访问不再走 __getattr__
        return value
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
