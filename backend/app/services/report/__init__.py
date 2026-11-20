"""配方报告服务包。

两部分职责：
1. 配方贡献度/可解释性分析（原有）：ExplainabilityService / get_explainability_service
2. 配方报告真实分析（新增）：编排 synergy / compatibility / sensory 引擎汇总报告数据

引擎没有的维度一律返回 None /「待实测」，绝不以常量冒充实测值。
"""

# ── 原有：可解释性/贡献度分析 ──
from .explainability_report import (
    ExplainabilityReport,
    ExplainabilityService,
    get_explainability_service,
)

# ── 新增：报告真实分析引擎编排 ──
from .report_analysis_service import (
    analyze_formula_report,
    build_analysis_digest,
)

__all__ = [
    # 原有
    "ExplainabilityService",
    "ExplainabilityReport",
    "get_explainability_service",
    # 新增
    "analyze_formula_report",
    "build_analysis_digest",
]
