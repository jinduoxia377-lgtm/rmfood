"""专业术语服务 (Async版本)
提供术语验证、纠错、标准化等核心功能
"""
import difflib
import logging
import re
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.terminology import (
    Term,
    TermCategory,
    TermNormalizationRule,
    TermValidation,
    TermVariant,
)
from app.schemas.terminology import TermCategoryOut, TermOut, TermValidationResponse

logger = logging.getLogger(__name__)


class TerminologyService:
    """术语服务主类"""

    # 导出时分批读取的行数，避免一次性把所有 ORM 对象载入会话
    EXPORT_BATCH_SIZE = 500

    def __init__(self, db: AsyncSession):
        self.db = db
        self.normalization_rules: List[TermNormalizationRule] = []
        self.term_index: Dict[str, Term] = {}
        self.term_names: List[str] = []
        self.category_index: defaultdict = defaultdict(list)
        # 延迟加载索引
        self._indexed = False

    async def _ensure_indexed(self):
        """确保索引已构建"""
        if self._indexed:
            return
        await self._load_normalization_rules()
        await self._build_term_index()
        self._indexed = True

    async def _load_normalization_rules(self):
        """加载标准化规则"""
        result = await self.db.execute(
            select(TermNormalizationRule).where(TermNormalizationRule.enabled.is_(True))
        )
        rules = result.scalars().all()
        self.normalization_rules = sorted(rules, key=lambda r: r.priority)

    async def _build_term_index(self):
        """构建术语索引用于快速搜索"""
        result = await self.db.execute(select(Term))
        terms = result.scalars().all()
        self.term_index = {t.term.lower(): t for t in terms}
        self.term_names = [t.term.lower() for t in terms]
        self.category_index = defaultdict(list)
        for term in terms:
            self.category_index[term.category_id].append(term)
        self._indexed = True

    def normalize_term(self, term: str) -> str:
        """术语标准化预处理"""
        if not term:
            return term

        # 1. 去除首尾空格
        result = term.strip()

        # 2. 去除特殊字符和多余空格
        result = re.sub(r'\s+', '', result)

        # 3. 应用标准化规则
        for rule in self.normalization_rules:
            if rule.rule_type == "regex":
                result = re.sub(rule.pattern, rule.replacement, result)
            elif rule.rule_type == "exact":
                if result == rule.pattern:
                    result = rule.replacement

        # 4. 转换为小写（用于匹配）
        return result.lower()

    async def validate_term(self, input_term: str, category_id: Optional[int] = None,
                            strict_mode: bool = False) -> TermValidationResponse:
        """验证术语并返回纠错建议"""
        await self._ensure_indexed()
        normalized_input = self.normalize_term(input_term)

        if not normalized_input:
            return TermValidationResponse(
                input_term=input_term,
                is_valid=False,
                confidence=0.0,
                correction_needed=True
            )

        # 1. 精确匹配
        if normalized_input in self.term_index:
            term = self.term_index[normalized_input]
            if category_id and term.category_id != category_id:
                pass
            else:
                await self._record_validation(input_term, term.id, True, 1.0)
                return TermValidationResponse(
                    input_term=input_term,
                    is_valid=True,
                    confidence=1.0,
                    matched_term=await self._term_to_out(term)
                )

        # 2. 搜索变体（同义词、拼写错误等）
        variant_match = await self._search_variants(normalized_input, category_id)
        if variant_match:
            term, confidence = variant_match
            await self._record_validation(input_term, term.id, True, confidence)
            return TermValidationResponse(
                input_term=input_term,
                is_valid=True,
                confidence=confidence,
                matched_term=await self._term_to_out(term),
                correction_needed=confidence < 1.0
            )

        # 3. 模糊匹配
        suggestions = await self._fuzzy_search(normalized_input, category_id, limit=5)

        if suggestions:
            best_suggestion = suggestions[0]
            if not strict_mode and best_suggestion['confidence'] >= 0.8:
                term = await self._get_term_by_id(best_suggestion['term_id'])
                if term:
                    await self._record_validation(input_term, term.id, True, best_suggestion['confidence'])
                    return TermValidationResponse(
                        input_term=input_term,
                        is_valid=True,
                        confidence=best_suggestion['confidence'],
                        matched_term=await self._term_to_out(term),
                        suggested_term=term.term,
                        correction_needed=True,
                        alternatives=suggestions[1:]
                    )
            else:
                await self._record_validation(input_term, None, False, 0.0)
                return TermValidationResponse(
                    input_term=input_term,
                    is_valid=False,
                    confidence=0.0,
                    suggested_term=suggestions[0]['term'] if suggestions else None,
                    correction_needed=True,
                    alternatives=suggestions
                )

        # 4. 完全不匹配
        await self._record_validation(input_term, None, False, 0.0)
        return TermValidationResponse(
            input_term=input_term,
            is_valid=False,
            confidence=0.0,
            correction_needed=True
        )

    async def batch_validate_terms(self, terms: List[str], category_id: Optional[int] = None,
                                   strict_mode: bool = False) -> List[TermValidationResponse]:
        """批量验证术语"""
        results = []
        for term in terms:
            result = await self.validate_term(term, category_id, strict_mode)
            results.append(result)
        return results

    async def _search_variants(self, term: str, category_id: Optional[int]) -> Optional[Tuple[Term, float]]:
        """搜索术语变体"""
        result = await self.db.execute(select(TermVariant).where(TermVariant.variant == term))
        variants = result.scalars().all()

        for variant in variants:
            term_obj = await self._get_term_by_id(variant.term_id)
            if term_obj:
                if not category_id or term_obj.category_id == category_id:
                    return term_obj, variant.similarity
        return None

    async def _fuzzy_search(self, term: str, category_id: Optional[int], limit: int = 5) -> List[Dict]:
        """模糊搜索术语"""
        await self._ensure_indexed()
        candidates = []

        if category_id and category_id in self.category_index:
            term_list = self.category_index[category_id]
        else:
            term_list = list(self.term_index.values())

        for t in term_list:
            normalized_term = self.normalize_term(t.term)
            if normalized_term:
                similarity = self._calculate_similarity(term, normalized_term)
                if similarity >= 0.6:
                    candidates.append({
                        'term_id': t.id,
                        'term': t.term,
                        'confidence': similarity,
                        'category_id': t.category_id
                    })

        candidates.sort(key=lambda x: -x['confidence'])
        return candidates[:limit]

    def _calculate_similarity(self, str1: str, str2: str) -> float:
        """计算两个字符串的相似度"""
        ratio = difflib.SequenceMatcher(None, str1, str2).ratio()

        # 如果一个是另一个的子串，提高相似度
        if str1 in str2 or str2 in str1:
            ratio = min(1.0, ratio * 1.2)

        return ratio

    async def _record_validation(self, input_term: str, term_id: Optional[int],
                                 is_valid: bool, confidence: float):
        """记录验证结果"""
        validation = TermValidation(
            input_term=input_term,
            matched_term_id=term_id,
            is_valid=is_valid,
            confidence=confidence,
            correction_needed=not is_valid or confidence < 1.0
        )
        self.db.add(validation)
        await self.db.commit()

        # 更新术语使用频率
        if term_id:
            term = await self._get_term_by_id(term_id)
            if term:
                term.frequency = (term.frequency or 0) + 1
                await self.db.commit()

    async def _get_term_by_id(self, term_id: int) -> Optional[Term]:
        """根据ID获取术语"""
        result = await self.db.execute(select(Term).where(Term.id == term_id))
        return result.scalar_one_or_none()

    async def _term_to_out(self, term: Term) -> TermOut:
        """转换为输出格式"""
        result = await self.db.execute(select(TermCategory).where(TermCategory.id == term.category_id))
        category = result.scalar_one_or_none()
        return TermOut(
            id=term.id,
            term=term.term,
            term_en=term.term_en,
            pinyin=term.pinyin,
            pinyin_abbr=term.pinyin_abbr,
            abbreviation=term.abbreviation,
            definition=term.definition,
            definition_en=term.definition_en,
            category_id=term.category_id,
            category_name=category.name if category else None,
            subcategory=term.subcategory,
            unit=term.unit,
            examples=term.examples,
            synonyms=term.synonyms,
            related_terms=term.related_terms,
            source=term.source,
            is_standard=term.is_standard,
            confidence=term.confidence,
            frequency=term.frequency,
            created_at=term.created_at,
            updated_at=term.updated_at
        )

    async def get_term(self, term_id: int) -> Optional[TermOut]:
        """获取单个术语"""
        term = await self._get_term_by_id(term_id)
        if term:
            return await self._term_to_out(term)
        return None

    async def search_terms(self, query: str, category_id: Optional[int] = None,
                           fuzzy_search: bool = True, max_results: int = 10) -> List[TermOut]:
        """搜索术语"""
        await self._ensure_indexed()
        query_normalized = self.normalize_term(query)

        if not query_normalized:
            return []

        if fuzzy_search:
            suggestions = await self._fuzzy_search(query_normalized, category_id, max_results)
            results = []
            for s in suggestions:
                term = await self._get_term_by_id(s['term_id'])
                if term:
                    results.append(await self._term_to_out(term))
            return results
        else:
            stmt = select(Term)
            if category_id:
                stmt = stmt.where(Term.category_id == category_id)

            stmt = stmt.where(
                or_(
                    Term.term.ilike(f"%{query_normalized}%"),
                    Term.term_en.ilike(f"%{query_normalized}%"),
                    Term.pinyin.ilike(f"%{query_normalized}%")
                )
            ).limit(max_results)
            result = await self.db.execute(stmt)
            terms = result.scalars().all()

            return [await self._term_to_out(t) for t in terms]

    async def get_categories(self) -> List[TermCategoryOut]:
        """获取所有分类"""
        result = await self.db.execute(select(TermCategory).order_by(TermCategory.sort_order))
        categories = result.scalars().all()
        return [TermCategoryOut.from_orm(c) for c in categories]

    async def get_category_by_id(self, category_id: int) -> Optional[TermCategoryOut]:
        """根据ID获取分类"""
        result = await self.db.execute(select(TermCategory).where(TermCategory.id == category_id))
        category = result.scalar_one_or_none()
        if category:
            return TermCategoryOut.from_orm(category)
        return None

    async def get_statistics(self) -> Dict[str, Any]:
        """获取术语统计信息（聚合查询版，消除逐分类 count 的 N+1）

        共 2 条 SQL：
        1. 四项总量用标量子查询合并为一次往返；
        2. 分类统计用 LEFT JOIN + GROUP BY 一次聚合，保留没有术语的分类（term_count=0）。

        排序规则与原实现保持一致：term_count 降序，再按 category_name 升序
        （category_name 显式使用 C collation，保证跨数据库环境的顺序确定）。
        """
        # 1. 总量统计：单条 SQL 内四个标量子查询
        totals_stmt = select(
            select(func.count()).select_from(Term).scalar_subquery().label("total_terms"),
            select(func.count()).select_from(TermCategory).scalar_subquery().label("total_categories"),
            select(func.count()).select_from(TermVariant).scalar_subquery().label("total_variants"),
            select(func.count()).select_from(TermValidation).scalar_subquery().label("total_validations"),
        )
        totals = (await self.db.execute(totals_stmt)).one()

        # 2. 分类统计：LEFT JOIN 保证无术语分类也出现，GROUP BY 一次完成聚合
        category_stmt = (
            select(
                TermCategory.id.label("category_id"),
                TermCategory.name.label("category_name"),
                func.count(Term.id).label("term_count"),
            )
            .select_from(TermCategory)
            .outerjoin(Term, Term.category_id == TermCategory.id)
            .group_by(TermCategory.id, TermCategory.name)
            # category_name 使用 C 排序（UTF8 下等价码点序），避免不同数据库
            # 默认 collation（如中文拼音序）导致跨环境顺序漂移
            .order_by(func.count(Term.id).desc(), TermCategory.name.collate("C").asc())
        )
        rows = (await self.db.execute(category_stmt)).all()

        return {
            "total_terms": int(totals.total_terms or 0),
            "total_categories": int(totals.total_categories or 0),
            "total_variants": int(totals.total_variants or 0),
            "total_validations": int(totals.total_validations or 0),
            "category_stats": [
                {
                    "category_id": row.category_id,
                    "category_name": row.category_name,
                    "term_count": int(row.term_count or 0),
                }
                for row in rows
            ],
        }

    @staticmethod
    def _parse_iso8601(value: str) -> datetime:
        """解析 ISO8601 时间字符串，统一为带时区的 UTC datetime

        Raises:
            ValueError: 字符串为空或不是合法的 ISO8601 时间
        """
        raw = (value or "").strip()
        if not raw:
            raise ValueError("updated_since 不能为空")
        # 兼容以 Z 结尾的 UTC 写法（Python < 3.11 的 fromisoformat 不识别）
        if raw.endswith(("Z", "z")):
            raw = raw[:-1] + "+00:00"
        try:
            parsed = datetime.fromisoformat(raw)
        except ValueError as exc:
            raise ValueError(f"updated_since 不是合法的 ISO8601 时间: {value}") from exc
        # 未带时区时按 UTC 处理，与数据库 DateTime(timezone=True) 对齐
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed

    async def export_terms(self, category_id: Optional[int] = None,
                           updated_since: Optional[str] = None) -> Dict[str, Any]:
        """导出术语快照（供前端与 AI 的 TerminologyLookup 使用）

        Args:
            category_id: 可选，按分类过滤
            updated_since: 可选，ISO8601 时间，仅导出该时间之后更新的术语

        Returns:
            dict: 含 version / generated_at / total / terms 的导出数据

        Notes:
            - version 取本次导出条目 max(updated_at) 的日期；无数据时取当天（本地日期）
            - updated_at 按数据库存储值输出（本项目为 timestamp without time zone，
              即 Asia/Shanghai 墙钟时间，与既有 TermOut 口径一致）
            - synonyms / related_terms 为 NULL 时统一返回 []，调用方无需判空
            - 使用 stream + yield_per 分批读取，避免一次性载入全部 ORM 对象
        """
        since = self._parse_iso8601(updated_since) if updated_since else None

        stmt = (
            select(Term, TermCategory.name.label("category_name"))
            .outerjoin(TermCategory, Term.category_id == TermCategory.id)
            .order_by(Term.id.asc())
        )
        if category_id is not None:
            stmt = stmt.where(Term.category_id == category_id)
        if since is not None:
            stmt = stmt.where(Term.updated_at >= since)

        # 分批流式读取（asyncpg 服务端游标），控制单次载入的对象数量。
        # 必须显式 close：服务端游标未释放会把连接以「正在执行」状态还回连接池，
        # 后续复用该连接的所有请求都会报 asyncpg InterfaceError:
        # cannot perform operation: another operation is in progress（进而 503）。
        stmt = stmt.execution_options(yield_per=self.EXPORT_BATCH_SIZE)
        result = await self.db.stream(stmt)

        terms: List[Dict[str, Any]] = []
        max_updated_at: Optional[datetime] = None

        try:
            async for term, category_name in result:
                if term.updated_at is not None:
                    if max_updated_at is None or term.updated_at > max_updated_at:
                        max_updated_at = term.updated_at
                terms.append({
                    "id": term.id,
                    "term": term.term,
                    "term_en": term.term_en,
                    "pinyin": term.pinyin,
                    "category": category_name,
                    "definition": term.definition,
                    "synonyms": term.synonyms if isinstance(term.synonyms, list) else [],
                    "related_terms": term.related_terms if isinstance(term.related_terms, list) else [],
                    "source": term.source,
                    "is_standard": term.is_standard,
                    "confidence": term.confidence,
                    "updated_at": term.updated_at.isoformat() if term.updated_at else None,
                })
        finally:
            await result.close()

        now_utc = datetime.now(timezone.utc)
        # updated_at 为数据库墙钟时间（本项目库为 timestamp without time zone），
        # 无数据时的“当天”取与之一致的本地日期；generated_at 固定用 UTC
        version = (max_updated_at.date() if max_updated_at else now_utc.astimezone().date()).isoformat()

        return {
            "version": version,
            "generated_at": now_utc.isoformat(),
            "total": len(terms),
            "terms": terms,
        }

    async def suggest_terms(self, input_term: str, limit: int = 5,
                            include_synonyms: bool = True) -> List[Dict]:
        """获取术语建议"""
        await self._ensure_indexed()
        normalized_input = self.normalize_term(input_term)

        if not normalized_input:
            return []

        # 获取模糊匹配结果
        suggestions = await self._fuzzy_search(normalized_input, None, limit)

        # 如果包含同义词，添加更多建议
        if include_synonyms and suggestions:
            for suggestion in suggestions:
                term = await self._get_term_by_id(suggestion['term_id'])
                if term and term.synonyms:
                    for synonym in term.synonyms[:3]:
                        if synonym.lower() != normalized_input:
                            suggestions.append({
                                'term': synonym,
                                'confidence': suggestion['confidence'] * 0.8,
                                'is_synonym': True
                            })

        # 去重并排序
        seen = set()
        unique_suggestions = []
        for s in suggestions:
            key = s['term'] if isinstance(s, dict) else s
            if key not in seen:
                seen.add(key)
                unique_suggestions.append(s)

        unique_suggestions.sort(key=lambda x: -x['confidence'])
        return unique_suggestions[:limit]

    async def batch_delete_terms(self, term_ids: List[int]) -> int:
        """批量删除术语及其关联数据

        数据库外键未配置 ON DELETE 级联，因此按既有单条 delete_term 的做法在 service
        内先行处理关联表，全部用批量 SQL（in_）避免逐条 N+1：
          1. term_variants.term_id -> 删除（硬删，变体离开术语无意义）
          2. term_validations.matched_term_id -> 置 NULL（保留验证审计记录）
          3. terms.id -> 删除目标术语
        Returns:
            实际删除的术语数量
        """
        if not term_ids:
            return 0
        # 去重，防止同一 id 重复出现影响计数
        ids = list(dict.fromkeys(term_ids))

        await self.db.execute(delete(TermVariant).where(TermVariant.term_id.in_(ids)))
        await self.db.execute(
            update(TermValidation)
            .where(TermValidation.matched_term_id.in_(ids))
            .values(matched_term_id=None)
        )
        result = await self.db.execute(delete(Term).where(Term.id.in_(ids)))
        await self.db.commit()

        deleted = int(result.rowcount or 0)
        # 索引已失效，后续验证/搜索需重建
        self._indexed = False
        return deleted

    async def batch_update_terms(self, term_ids: List[int],
                                 is_standard: Optional[bool] = None,
                                 category_id: Optional[int] = None) -> int:
        """批量更新术语（is_standard 和/或 category_id）

        单条 UPDATE ... WHERE id IN (...) 批量 SQL，无 N+1。
        Returns:
            实际更新的术语数量
        """
        if not term_ids:
            return 0
        ids = list(dict.fromkeys(term_ids))

        values: Dict[str, Any] = {}
        if is_standard is not None:
            values["is_standard"] = is_standard
        if category_id is not None:
            values["category_id"] = category_id
        if not values:
            return 0

        result = await self.db.execute(
            update(Term).where(Term.id.in_(ids)).values(**values)
        )
        await self.db.commit()

        updated = int(result.rowcount or 0)
        if "category_id" in values:
            # 分类归属变更影响分类索引
            self._indexed = False
        return updated

    async def add_term_variant(self, term_id: int, variant: str,
                               similarity: float = 0.8, variant_type: str = "synonym"):
        """添加术语变体"""
        result = await self.db.execute(select(TermVariant).where(TermVariant.variant == variant))
        existing = result.scalar_one_or_none()
        if existing:
            existing.similarity = similarity
            existing.variant_type = variant_type
        else:
            new_variant = TermVariant(
                variant=variant,
                term_id=term_id,
                similarity=similarity,
                variant_type=variant_type
            )
            self.db.add(new_variant)
        await self.db.commit()
        self._indexed = False

    async def add_normalization_rule(self, pattern: str, replacement: str,
                                     rule_type: str = "regex", priority: int = 100,
                                     description: Optional[str] = None):
        """添加标准化规则"""
        rule = TermNormalizationRule(
            pattern=pattern,
            replacement=replacement,
            rule_type=rule_type,
            priority=priority,
            description=description,
            enabled=True
        )
        self.db.add(rule)
        await self.db.commit()
        self._indexed = False

    async def update_statistics(self):
        """更新统计信息"""
        from app.models.terminology import TermStatistics
        result = await self.db.execute(select(TermCategory))
        categories = result.scalars().all()

        for category in categories:
            result = await self.db.execute(
                select(func.count()).where(Term.category_id == category.id).select_from(Term)
            )
            term_count = result.scalar()
            result = await self.db.execute(
                select(func.count()).select_from(TermValidation)
            )
            validation_count = result.scalar()
            result = await self.db.execute(
                select(func.count()).where(TermValidation.correction_needed.is_(True)).select_from(TermValidation)
            )
            correction_count = result.scalar()

            result = await self.db.execute(
                select(TermStatistics).where(TermStatistics.category_id == category.id)
            )
            stats = result.scalar_one_or_none()

            if stats:
                stats.total_terms = term_count
                stats.validation_count = validation_count
                stats.correction_count = correction_count
                stats.accuracy_rate = (validation_count - correction_count) / max(validation_count, 1)
            else:
                stats = TermStatistics(
                    category_id=category.id,
                    total_terms=term_count,
                    validation_count=validation_count,
                    correction_count=correction_count,
                    accuracy_rate=(validation_count - correction_count) / max(validation_count, 1)
                )
                self.db.add(stats)

        await self.db.commit()
