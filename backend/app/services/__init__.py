"""RMFOOD 服务层

采用 PEP 562 惰性导出：模块级 ``__getattr__`` 在首次访问时才导入对应子模块。
改造前这里是 30+ 行无条件 eager import，任何 ``from app.services.xxx import ...``
都会先执行本文件，把 torch / 报告库 / scipy 等重依赖全部拉进启动链
（实测 ``import app.services`` 约 13.3s）。

子模块本身（如 ``news_service``、``whitelist``）**不放进映射表**：
``from app.services import news_service`` 由 Python 导入机制按子模块处理。
"""
import importlib

# 显式映射表：导出名 -> (子模块全名, 子模块内属性名)
_LAZY_EXPORTS = {
    # ── AI 服务（内部已做惰性代理，这里只转发属性访问）──
    "AIService": ("app.services.ai", "AIService"),
    "ai_service": ("app.services.ai", "ai_service"),
    # ── 认证 / 用户 ──
    "AuthService": ("app.services.auth", "AuthService"),
    "UserService": ("app.services.user", "UserService"),
    # ── 配方 / 实验 / 原料 / 肽 ──
    "FormulaService": ("app.services.formula", "FormulaService"),
    "ExperimentService": ("app.services.experiment_service", "ExperimentService"),
    "IngredientService": ("app.services.ingredient", "IngredientService"),
    "PeptideService": ("app.services.peptide", "PeptideService"),
    "FormulaDesigner": ("app.services.formula_designer", "FormulaDesigner"),
    "AnswerFormatter": ("app.services.answer_formatter", "AnswerFormatter"),
    # ── 成本计算 ──
    "CostCalculator": ("app.services.cost_calculator", "CostCalculator"),
    "CostCalculationResult": ("app.services.cost_calculator", "CostCalculationResult"),
    "CostEffectivenessResult": ("app.services.cost_calculator", "CostEffectivenessResult"),
    "OptimizationResult": ("app.services.cost_calculator", "OptimizationResult"),
    "CostBreakdownItem": ("app.services.cost_calculator", "CostBreakdownItem"),
    "CostUnit": ("app.services.cost_calculator", "CostUnit"),
    "cost_calculator": ("app.services.cost_calculator", "cost_calculator"),
    "calculate_formula_cost": ("app.services.cost_calculator", "calculate_formula_cost"),
    "calculate_cost_effectiveness": (
        "app.services.cost_calculator",
        "calculate_cost_effectiveness",
    ),
    "optimize_cost_constraints": (
        "app.services.cost_calculator",
        "optimize_cost_constraints",
    ),
    "INGREDIENT_COSTS": ("app.services.cost_calculator", "INGREDIENT_COSTS"),
    # ── 数据预处理 ──
    "DataPreprocessingPipeline": (
        "app.services.data_preprocessing_pipeline",
        "DataPreprocessingPipeline",
    ),
    "data_preprocessing_pipeline": (
        "app.services.data_preprocessing",
        "data_preprocessing_pipeline",
    ),
    "ParameterNormalizer": ("app.services.data_preprocessing", "ParameterNormalizer"),
    "MissingValueHandler": ("app.services.data_preprocessing", "MissingValueHandler"),
    "EffectEncoder": ("app.services.data_preprocessing", "EffectEncoder"),
    "HerbFeatureExtractor": ("app.services.data_preprocessing", "HerbFeatureExtractor"),
    "CompatibilityFeatureBuilder": (
        "app.services.data_preprocessing",
        "CompatibilityFeatureBuilder",
    ),
    "PreprocessingConfig": ("app.services.data_preprocessing", "PreprocessingConfig"),
    "EFFECT_ENCODINGS": ("app.services.data_preprocessing", "EFFECT_ENCODINGS"),
    "CATEGORY_ENCODINGS": ("app.services.data_preprocessing", "CATEGORY_ENCODINGS"),
    "AutoDataCleaner": ("app.services.data_preprocessing_pipeline", "AutoDataCleaner"),
    "OutlierDetector": ("app.services.data_preprocessing_pipeline", "OutlierDetector"),
    "AutoFeatureEngineer": (
        "app.services.data_preprocessing_pipeline",
        "AutoFeatureEngineer",
    ),
    "DataQualityMonitor": (
        "app.services.data_preprocessing_pipeline",
        "DataQualityMonitor",
    ),
    "PipelineManager": ("app.services.data_preprocessing_pipeline", "PipelineManager"),
    "PipelineConfig": ("app.services.data_preprocessing_pipeline", "PipelineConfig"),
    # ── 通知 / 工作流 ──
    "NotificationService": ("app.services.notification", "NotificationService"),
    "WorkflowService": ("app.services.workflow", "WorkflowService"),
    # ── 文件生成 ──
    "FileGeneratorService": ("app.services.file_generator", "FileGeneratorService"),
    "file_generator_service": ("app.services.file_generator", "file_generator_service"),
    "FileFormat": ("app.services.file_generator", "FileFormat"),
    "TaskStatus": ("app.services.file_generator", "TaskStatus"),
    # ── 文档模板（重依赖：报告库）──
    "DocumentTemplateService": ("app.services.document_templates", "DocumentTemplateService"),
    "document_template_service": (
        "app.services.document_templates",
        "document_template_service",
    ),
    "DocumentConverter": ("app.services.document_templates", "DocumentConverter"),
    "MarkdownParser": ("app.services.document_templates", "MarkdownParser"),
    "HTMLParser": ("app.services.document_templates", "HTMLParser"),
    "ChineseMedicineReportTemplate": (
        "app.services.document_templates",
        "ChineseMedicineReportTemplate",
    ),
    "ExperimentDataTemplate": ("app.services.document_templates", "ExperimentDataTemplate"),
    "FormulaAnalysisReportTemplate": (
        "app.services.document_templates",
        "FormulaAnalysisReportTemplate",
    ),
    # ── 合成数据 ──
    "SyntheticFormulaGenerator": (
        "app.services.synthetic_data_generator",
        "SyntheticFormulaGenerator",
    ),
    "SyntheticDataQualityAssessor": (
        "app.services.synthetic_data_generator",
        "SyntheticDataQualityAssessor",
    ),
    "SyntheticDataStorage": (
        "app.services.synthetic_data_generator",
        "SyntheticDataStorage",
    ),
    "Formula": ("app.services.synthetic_data_generator", "Formula"),
    "generate_ingredient_perturbations": (
        "app.services.synthetic_data_generator",
        "generate_ingredient_perturbations",
    ),
    # ── 约束惩罚机制 ──
    "ConstraintPenaltyMechanism": (
        "app.services.constraint_penalty",
        "ConstraintPenaltyMechanism",
    ),
    "PenaltyFunctionFactory": ("app.services.constraint_penalty", "PenaltyFunctionFactory"),
    "SoftConstraintScorer": ("app.services.constraint_penalty", "SoftConstraintScorer"),
    "ConstraintVisualizer": ("app.services.constraint_penalty", "ConstraintVisualizer"),
    "PenaltyForm": ("app.services.constraint_penalty", "PenaltyForm"),
    "Constraint": ("app.services.constraint_penalty", "Constraint"),
    "create_penalty_aware_objective": (
        "app.services.constraint_penalty",
        "create_penalty_aware_objective",
    ),
    # ── 历史学习 ──
    "EnhancedHistoricalLearner": (
        "app.services.historical_learning",
        "EnhancedHistoricalLearner",
    ),
    "EnhancedSimilarityCalculator": (
        "app.services.historical_learning",
        "EnhancedSimilarityCalculator",
    ),
    "KnowledgeGraphEnhancer": (
        "app.services.historical_learning",
        "KnowledgeGraphEnhancer",
    ),
    "FeedbackLearningSystem": (
        "app.services.historical_learning",
        "FeedbackLearningSystem",
    ),
    "FormulaEmbedding": ("app.services.historical_learning", "FormulaEmbedding"),
    # ── 知识库 / 检索 / 推理 ──
    "HERB_KNOWLEDGE_BASE": ("app.services.knowledge_base", "HERB_KNOWLEDGE_BASE"),
    "search_herbs": ("app.services.knowledge_base", "search_herbs"),
    "get_herb": ("app.services.knowledge_base", "get_herb"),
    "get_food_homology_herbs": ("app.services.knowledge_base", "get_food_homology_herbs"),
    "get_herbs_by_effect": ("app.services.knowledge_base", "get_herbs_by_effect"),
    "IntentAnalyzer": ("app.services.intent_analyzer", "IntentAnalyzer"),
    "KnowledgeRetriever": ("app.services.knowledge_retriever", "KnowledgeRetriever"),
    "Reasoner": ("app.services.reasoner", "Reasoner"),
    "ThinkingEngine": ("app.services.thinking_engine", "ThinkingEngine"),
    "thinking_engine": ("app.services.thinking_engine", "thinking_engine"),
}


def __getattr__(name):
    """PEP 562 惰性属性访问：首次访问时导入子模块并缓存到 globals()"""
    target = _LAZY_EXPORTS.get(name)
    if target is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    module = importlib.import_module(target[0])
    value = getattr(module, target[1])
    globals()[name] = value
    return value


# 注意: __all__ 中的 "get_current_user" 为历史遗留名字，改造前也未绑定在本包命名空间
# （其来源是 app.services.auth 的 PEP 562 向后兼容别名 → app.api.deps.get_current_active_user）。
# 为保持 `from app.services import *` 等既有语义不变，这里同样不绑定它。
__all__ = [
    "AuthService",
    "get_current_user",
    "UserService",
    "FormulaService",
    "ExperimentService",
    "IngredientService",
    "PeptideService",
    "AIService",
    "ai_service",
    "CostCalculator",
    "CostCalculationResult",
    "CostEffectivenessResult",
    "OptimizationResult",
    "CostBreakdownItem",
    "CostUnit",
    "cost_calculator",
    "calculate_formula_cost",
    "calculate_cost_effectiveness",
    "optimize_cost_constraints",
    "INGREDIENT_COSTS",
    "DataPreprocessingPipeline",
    "data_preprocessing_pipeline",
    "ParameterNormalizer",
    "MissingValueHandler",
    "EffectEncoder",
    "HerbFeatureExtractor",
    "CompatibilityFeatureBuilder",
    "PreprocessingConfig",
    "EFFECT_ENCODINGS",
    "CATEGORY_ENCODINGS",
    "NotificationService",
    "WorkflowService",
    "FileGeneratorService",
    "file_generator_service",
    "FileFormat",
    "TaskStatus",
    "DocumentTemplateService",
    "document_template_service",
    "DocumentConverter",
    "MarkdownParser",
    "HTMLParser",
    "ChineseMedicineReportTemplate",
    "ExperimentDataTemplate",
    "FormulaAnalysisReportTemplate",
    "SyntheticFormulaGenerator",
    "SyntheticDataQualityAssessor",
    "SyntheticDataStorage",
    "Formula",
    "generate_ingredient_perturbations",
    "ConstraintPenaltyMechanism",
    "PenaltyFunctionFactory",
    "SoftConstraintScorer",
    "ConstraintVisualizer",
    "PenaltyForm",
    "Constraint",
    "create_penalty_aware_objective",
    "EnhancedHistoricalLearner",
    "EnhancedSimilarityCalculator",
    "KnowledgeGraphEnhancer",
    "FeedbackLearningSystem",
    "FormulaEmbedding",
    "AutoDataCleaner",
    "OutlierDetector",
    "AutoFeatureEngineer",
    "DataQualityMonitor",
    "PipelineManager",
    "HERB_KNOWLEDGE_BASE",
    "search_herbs",
    "get_herb",
    "get_food_homology_herbs",
    "get_herbs_by_effect",
    "IntentAnalyzer",
    "KnowledgeRetriever",
    "Reasoner",
    "FormulaDesigner",
    "AnswerFormatter",
    "ThinkingEngine",
    "thinking_engine",
]
