"""专业术语相关的Pydantic Schema"""
from datetime import datetime
from typing import Annotated, List, Optional

from pydantic import BaseModel, BeforeValidator, Field, model_validator


def _coerce_term_refs(value):
    """把 related_terms 归一为「术语名数组」。

    历史上该字段曾按 List[int]（术语 id）建模，但前端 `api/terminology.ts` 早已按
    `string[]` 渲染、术语库数据包也以术语名表达关联关系。此处统一收敛为字符串数组，
    并把误传的数字 id 转成字符串，避免同一字段出现 int/str 混型导致序列化层 422。

    Args:
        value: 任意输入（None / list / tuple / 单值）

    Returns:
        Optional[List[str]]: 去空后的字符串数组
    """
    if value is None:
        return None
    if isinstance(value, (list, tuple, set)):
        return [str(item).strip() for item in value if item is not None and str(item).strip()]
    if isinstance(value, str):
        return [value.strip()] if value.strip() else []
    return [str(value)]


# related_terms：术语名引用（兼容历史 int 输入，统一输出字符串）
TermRefs = Annotated[Optional[List[str]], BeforeValidator(_coerce_term_refs)]


class TermCategoryCreate(BaseModel):
    """创建术语分类"""
    name: str = Field(..., max_length=100)
    name_en: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = None
    parent_id: Optional[int] = None
    level: int = Field(1, ge=1, le=5)
    sort_order: int = 0


class TermCategoryUpdate(BaseModel):
    """更新术语分类"""
    name: Optional[str] = Field(None, max_length=100)
    name_en: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = None
    parent_id: Optional[int] = None
    level: Optional[int] = Field(None, ge=1, le=5)
    sort_order: Optional[int] = None


class TermCategoryOut(BaseModel):
    """术语分类输出"""
    id: int
    name: str
    name_en: Optional[str]
    description: Optional[str]
    parent_id: Optional[int]
    level: int
    sort_order: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class TermCreate(BaseModel):
    """创建术语"""
    term: str = Field(..., max_length=200)
    term_en: Optional[str] = Field(None, max_length=200)
    pinyin: Optional[str] = Field(None, max_length=200)
    pinyin_abbr: Optional[str] = Field(None, max_length=100)
    abbreviation: Optional[str] = Field(None, max_length=50)
    definition: str = Field(...)
    definition_en: Optional[str] = None
    category_id: int
    subcategory: Optional[str] = Field(None, max_length=100)
    unit: Optional[str] = Field(None, max_length=50)
    examples: Optional[List[str]] = None
    synonyms: Optional[List[str]] = None
    related_terms: TermRefs = None
    source: Optional[str] = Field(None, max_length=200)
    is_standard: bool = True
    confidence: float = Field(1.0, ge=0.0, le=1.0)
    frequency: int = 0


class TermUpdate(BaseModel):
    """更新术语"""
    term: Optional[str] = Field(None, max_length=200)
    term_en: Optional[str] = Field(None, max_length=200)
    pinyin: Optional[str] = Field(None, max_length=200)
    pinyin_abbr: Optional[str] = Field(None, max_length=100)
    abbreviation: Optional[str] = Field(None, max_length=50)
    definition: Optional[str] = None
    definition_en: Optional[str] = None
    category_id: Optional[int] = None
    subcategory: Optional[str] = Field(None, max_length=100)
    unit: Optional[str] = Field(None, max_length=50)
    examples: Optional[List[str]] = None
    synonyms: Optional[List[str]] = None
    related_terms: TermRefs = None
    source: Optional[str] = Field(None, max_length=200)
    is_standard: Optional[bool] = None
    confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    frequency: Optional[int] = None


class TermOut(BaseModel):
    """术语输出"""
    id: int
    term: str
    term_en: Optional[str]
    pinyin: Optional[str]
    pinyin_abbr: Optional[str]
    abbreviation: Optional[str]
    definition: str
    definition_en: Optional[str]
    category_id: int
    category_name: Optional[str]
    subcategory: Optional[str]
    unit: Optional[str]
    examples: Optional[List[str]]
    synonyms: Optional[List[str]]
    related_terms: TermRefs
    source: Optional[str]
    is_standard: bool
    confidence: float
    frequency: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class TermVariantCreate(BaseModel):
    """创建术语变体"""
    variant: str = Field(..., max_length=200)
    term_id: int
    similarity: float = Field(0.8, ge=0.0, le=1.0)
    variant_type: str = Field("synonym", pattern="^(synonym|typo|abbreviation)$")


class TermVariantOut(BaseModel):
    """术语变体输出"""
    id: int
    variant: str
    term_id: int
    term: Optional[str]
    similarity: float
    variant_type: str
    created_at: datetime

    class Config:
        from_attributes = True


class TermValidationRequest(BaseModel):
    """术语验证请求"""
    term: str = Field(..., max_length=200)
    category_id: Optional[int] = None
    strict_mode: bool = False


class TermValidationResponse(BaseModel):
    """术语验证响应"""
    input_term: str
    is_valid: bool
    confidence: float
    matched_term: Optional[TermOut] = None
    suggested_term: Optional[str] = None
    correction_needed: bool = False
    alternatives: Optional[List[dict]] = None


class BatchTermValidationRequest(BaseModel):
    """批量术语验证请求"""
    terms: List[str]
    category_id: Optional[int] = None
    strict_mode: bool = False


class TermNormalizationRuleCreate(BaseModel):
    """创建标准化规则"""
    pattern: str = Field(..., max_length=500)
    replacement: str = Field(..., max_length=500)
    rule_type: str = Field("regex", pattern="^(regex|exact|fuzzy)$")
    priority: int = 100
    description: Optional[str] = None
    enabled: bool = True


class TermNormalizationRuleOut(BaseModel):
    """标准化规则输出"""
    id: int
    pattern: str
    replacement: str
    rule_type: str
    priority: int
    description: Optional[str]
    enabled: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class TermSearchRequest(BaseModel):
    """术语搜索请求"""
    query: str = Field(..., max_length=200)
    category_id: Optional[int] = None
    fuzzy_search: bool = True
    max_results: int = 10


# 批量操作（删除/更新）单次允许的最大术语数量，防止误操作清空整表
TERM_BATCH_MAX = 500


class TermBatchDeleteRequest(BaseModel):
    """批量删除术语请求"""
    term_ids: List[int] = Field(..., min_length=1, max_length=TERM_BATCH_MAX)


class TermBatchUpdateRequest(BaseModel):
    """批量更新术语请求（至少提供 is_standard 或 category_id 之一）"""
    term_ids: List[int] = Field(..., min_length=1, max_length=TERM_BATCH_MAX)
    is_standard: Optional[bool] = None
    category_id: Optional[int] = None

    @model_validator(mode="after")
    def _at_least_one_field(self) -> "TermBatchUpdateRequest":
        """确保至少指定一个待更新字段，避免空更新请求静默成功"""
        if self.is_standard is None and self.category_id is None:
            raise ValueError("至少需要提供 is_standard 或 category_id 之一")
        return self


class TermStatisticsOut(BaseModel):
    """术语统计输出"""
    category_id: Optional[int]
    category_name: Optional[str]
    total_terms: int
    validation_count: int
    correction_count: int
    accuracy_rate: float
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class TermSuggestionRequest(BaseModel):
    """术语建议请求"""
    input: str = Field(..., max_length=200)
    limit: int = Field(5, ge=1, le=20)
    include_synonyms: bool = True


class TermSuggestionResponse(BaseModel):
    """术语建议响应"""
    suggestions: List[dict] = []
    matched_term: Optional[dict] = None
