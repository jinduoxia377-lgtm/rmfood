"""L1 辨证归纳层（Syndrome Induction Layer）。

阶段1科学性核心：从多维输入（功效标签 + 症状 + 体质 + 客观指标）归纳
证型 → 治法 → 经典方骨架，为 L2 优化引擎提供「治法主线」约束。

对外仅暴露 :class:`SyndromeInductionEngine` 与各 dataclass。
本包为纯函数式设计，无外部依赖（不依赖数据库 / 网络 / numpy）。
"""

from .syndrome_induction import (
    ClassicSkeleton,
    Evidence,
    RoleSlot,
    SkeletonConstraints,
    SyndromeInductionEngine,
    SyndromePattern,
    TreatmentIntent,
    TreatmentMethod,
)

__all__ = [
    "SyndromeInductionEngine",
    "SyndromePattern",
    "Evidence",
    "TreatmentMethod",
    "ClassicSkeleton",
    "RoleSlot",
    "TreatmentIntent",
    "SkeletonConstraints",
]
