# -*- coding: utf-8 -*-
"""Formula Case Study API"""

import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ...api.deps import get_current_user, get_db_session
from ...core.multi_tenant.tenant_security import current_tenant_id
from ...models.formula import Formula
from ...models.formula_case import CaseComment, CaseLike, FormulaCase
from ...models.user_model import User

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/formulas/cases", tags=["配方案例"])


async def require_current_user(
    current_user: Optional[User] = Depends(get_current_user),
) -> User:
    """强制登录依赖：未认证（token 缺失/无效）时返回 401。

    get_current_user 返回 Optional[User]（None=匿名），供公开端点做可选认证。
    写操作（create/update/delete/like/bookmark/report/my-bookmarks）必须登录，
    不能复用可选语义，否则 current_user 为 None 时 .id 会 AttributeError 或越权。
    """
    if current_user is None:
        raise HTTPException(status_code=401, detail="需要登录")
    return current_user


class CaseCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    formula_id: int
    category: Optional[str] = Field(None, max_length=100)
    tags: List[str] = Field(default_factory=list)
    summary: str = Field(..., min_length=10, max_length=500)
    content: str = Field(..., min_length=1)
    cover_image: Optional[str] = None
    is_featured: bool = False
    generated_by_ai: bool = False


class CaseUpdate(BaseModel):
    # 与 CaseCreate 对齐的必填语义校验：CaseCreate 有 min_length，CaseUpdate 原本没有，
    # 导致 PUT {"title":""} 返回 200 并把空标题写进库（实测过），案例在列表里变成空标题。
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    category: Optional[str] = Field(None, max_length=100)
    tags: Optional[List[str]] = None
    summary: Optional[str] = Field(None, min_length=10, max_length=500)
    content: Optional[str] = Field(None, min_length=1)
    cover_image: Optional[str] = None
    is_featured: Optional[bool] = None


class CaseResponse(BaseModel):
    id: int
    title: str
    formula_id: int
    category: Optional[str]
    tags: List[str]
    summary: str
    content: str
    cover_image: Optional[str]
    views: int
    likes: int
    bookmarks: int
    is_featured: bool
    generated_by_ai: bool
    created_by: int
    creator_name: Optional[str]
    formula_name: Optional[str]
    created_at: str
    updated_at: str

    class Config:
        from_attributes = True


class BookmarkResponse(BaseModel):
    case_id: int
    is_bookmarked: bool


class CaseListResponse(BaseModel):
    """案例列表分页信封。

    前端需要 total 才能算出总页数并渲染分页器；此前直接返回裸数组，
    total 无处可取，分页组件永远拿不到真实总数。
    featured 是同一筛选条件下的推荐案例总数（非当前页条数）。
    """

    cases: List["CaseResponse"]
    total: int
    featured: int


class TrendingCase(BaseModel):
    id: int
    title: str
    category: Optional[str]
    views: int
    likes: int
    bookmarks: int
    summary: str
    cover_image: Optional[str]
    formula_name: Optional[str]
    creator_name: Optional[str]
    created_at: str


# 允许用于列表排序的列。禁止把任意属性名喂给 getattr + desc()：
# 关系属性（如 formula）会让 desc() 抛 ArgumentError，直接变成 500。
_SORTABLE_COLUMNS = frozenset(
    {"created_at", "updated_at", "views", "likes", "bookmarks", "title"}
)


def _build_base_query(org_id=None):
    q = select(FormulaCase).join(Formula, FormulaCase.formula_id == Formula.id)
    if org_id:
        q = q.where(
            or_(
                FormulaCase.organization_id == org_id,
                FormulaCase.organization_id.is_(None),
            )
        )
    # 匿名 / 无租户上下文（org_id 为 None）时不做 organization_id 过滤：
    # 案例库面向公开访客展示。旧逻辑强制 organization_id IS NULL，
    # 而真实案例全部挂在具体 org 下，导致匿名列表恒为空。
    # 排除测试夹具：formula.name 以 'audit-' 开头的案例（单味 0g 等草稿），
    # 不对外展示，避免访客把测试数据当成真实参考。
    q = q.where(~Formula.name.like("audit-%"))
    return q


async def _enrich_case(db, case):
    formula = await db.get(Formula, case.formula_id) if case.formula_id else None
    creator_name = None
    formula_name = None
    if formula:
        formula_name = formula.name
        if formula.creator_id:
            try:
                creator = await db.get(User, formula.creator_id)
                creator_name = creator.username if creator else None
            except Exception:
                pass
    return CaseResponse(
        id=case.id, title=case.title, formula_id=case.formula_id,
        category=case.category, tags=case.tags or [],
        summary=case.summary, content=case.content,
        cover_image=case.cover_image, views=case.views,
        likes=case.likes, bookmarks=case.bookmarks,
        is_featured=case.is_featured, generated_by_ai=case.generated_by_ai,
        created_by=case.created_by, creator_name=creator_name,
        formula_name=formula_name, created_at=str(case.created_at),
        updated_at=str(case.updated_at),
    )


@router.get("", response_model=CaseListResponse, summary="案例列表")
async def list_cases(
    category: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None),
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    featured_only: bool = Query(False),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(lambda: None),
):
    org_id = current_tenant_id()
    q = _build_base_query(org_id)
    if category:
        q = q.where(FormulaCase.category == category)
    if tag:
        q = q.where(FormulaCase.tags.contains([tag]))
    if keyword:
        q = q.where(
            or_(
                FormulaCase.title.ilike(f"%{keyword}%"),
                FormulaCase.summary.ilike(f"%{keyword}%"),
            )
        )
    if featured_only:
        q = q.where(FormulaCase.is_featured.is_(True))
    if sort_by not in _SORTABLE_COLUMNS:
        sort_by = "created_at"
    order_col = getattr(FormulaCase, sort_by)
    q = q.order_by(desc(order_col) if sort_dir == "desc" else order_col)
    # total 必须在套用 offset/limit 之前、基于同一个筛选查询计数，
    # 否则统计到的是当前页条数而非筛选后的总数。
    total_q = select(func.count()).select_from(q.subquery())
    total = (await db.execute(total_q)).scalar_one()
    # featured 取「同筛选条件下的推荐案例总数」，不能数当前页内的条数：
    # page_size=20 而总推荐数=35 时会谎报成 20。
    featured_q = select(func.count()).select_from(
        q.where(FormulaCase.is_featured.is_(True)).subquery()
    )
    featured = (await db.execute(featured_q)).scalar_one()
    q = q.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(q)
    cases = result.scalars().all()
    enriched = [await _enrich_case(db, c) for c in cases]
    return CaseListResponse(cases=enriched, total=total, featured=featured)


@router.get("/stats", summary="案例统计")
async def case_stats(db: AsyncSession = Depends(get_db_session)):
    org_id = current_tenant_id()
    # 所有统计都基于与列表完全相同的可见集合（_build_base_query）。
    # 旧实现里 total/featured 走可见集合，但 total_views/likes/bookmarks
    # 的三条 SELECT 没有 FROM 过滤、categories 也没排除 audit 夹具，
    # 导致同一响应体内 total=2 而 total_views 把测试数据一起累加。
    visible = _build_base_query(org_id).subquery()
    total = (await db.execute(select(func.count()).select_from(visible))).scalar_one()
    featured = (
        await db.execute(
            select(func.count()).select_from(visible).where(visible.c.is_featured.is_(True))
        )
    ).scalar_one()

    def _visible_sum(column_name):
        # 必须取别名上的列（visible.c.views），直接引用 FormulaCase.views
        # 会让语句隐式再 JOIN 一次基表，行数被放大。
        return select(func.sum(func.coalesce(visible.c[column_name], 0))).select_from(visible)

    total_views = (await db.execute(_visible_sum("views"))).scalar_one() or 0
    total_likes = (await db.execute(_visible_sum("likes"))).scalar_one() or 0
    total_bookmarks = (await db.execute(_visible_sum("bookmarks"))).scalar_one() or 0
    cat_q = (
        select(visible.c.category, func.count().label("cnt"))
        .where(visible.c.category.isnot(None))
        .group_by(visible.c.category)
    )
    cats = [(r[0], r[1]) for r in (await db.execute(cat_q)).all() if r[0]]
    return {
        "total": total,
        "featured": featured,
        "total_views": total_views,
        "total_likes": total_likes,
        "total_bookmarks": total_bookmarks,
        "categories": [{"category": c, "count": n} for c, n in cats],
    }


@router.get("/categories", summary="分类列表")
async def list_categories(db: AsyncSession = Depends(get_db_session)):
    org_id = current_tenant_id()
    # 分类统计必须与列表同口径，否则 chips 合计与 total 对不上：
    # 旧实现手抄了一份租户过滤、且漏掉 audit- 排除。
    visible = _build_base_query(org_id).subquery()
    q = (
        select(visible.c.category, func.count().label("count"))
        .where(visible.c.category.isnot(None))
        .group_by(visible.c.category)
    )
    result = await db.execute(q)
    return [{"category": row[0], "count": row[1]} for row in result.all() if row[0]]


@router.get("/trending", response_model=List[TrendingCase], summary="热门案例排行")
async def trending_cases(limit: int = Query(10, ge=1, le=50), db: AsyncSession = Depends(get_db_session)):
    org_id = current_tenant_id()
    q = _build_base_query(org_id)
    score_expr = desc(
        func.coalesce(FormulaCase.views, 0)
        + func.coalesce(FormulaCase.likes, 0) * 3
        + func.coalesce(FormulaCase.bookmarks, 0) * 5
    )
    q = q.order_by(score_expr).limit(limit)
    result = await db.execute(q)
    cases = result.scalars().all()
    response = []
    for case in cases:
        formula = await db.get(Formula, case.formula_id) if case.formula_id else None
        creator_name = None
        formula_name = None
        if formula:
            formula_name = formula.name
            if formula.creator_id:
                try:
                    u = await db.get(User, formula.creator_id)
                    creator_name = u.username if u else None
                except Exception:
                    pass
        response.append(TrendingCase(
            id=case.id, title=case.title, category=case.category,
            views=case.views, likes=case.likes, bookmarks=case.bookmarks,
            summary=case.summary, cover_image=case.cover_image,
            formula_name=formula_name, creator_name=creator_name,
            created_at=str(case.created_at),
        ))
    return response


@router.get("/by-formula/{formula_id}", response_model=List[CaseResponse], summary="按配方查询案例")
async def cases_by_formula(formula_id: int, db: AsyncSession = Depends(get_db_session)):
    org_id = current_tenant_id()
    q = _build_base_query(org_id).where(FormulaCase.formula_id == formula_id)
    q = q.order_by(desc(FormulaCase.created_at))
    result = await db.execute(q)
    cases = result.scalars().all()
    return [await _enrich_case(db, c) for c in cases]


@router.get("/{case_id}", response_model=CaseResponse, summary="案例详情")
async def get_case(case_id: int, db: AsyncSession = Depends(get_db_session)):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    org_id = current_tenant_id()
    if org_id and case.organization_id != org_id and case.organization_id is not None:
        raise HTTPException(status_code=403, detail="无权访问")
    case.views += 1
    await db.commit()
    await db.refresh(case)
    return await _enrich_case(db, case)


class CaseCommentCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=2000)
    author: Optional[str] = Field(None, max_length=100)


class CaseCommentResponse(BaseModel):
    id: int
    content: str
    author: Optional[str]
    parent_id: Optional[int]
    likes: int
    created_at: str
    replies: List["CaseCommentResponse"] = []

    class Config:
        from_attributes = True


@router.get("/{case_id}/comments", response_model=List[CaseCommentResponse], summary="获取案例评论")
async def get_case_comments(
    case_id: int,
    db: AsyncSession = Depends(get_db_session),
):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    comments = (await db.execute(
        select(CaseComment).where(CaseComment.case_id == case_id).order_by(CaseComment.created_at)
    )).scalars().all()
    top_level = [c for c in comments if not c.parent_id]
    reply_map: dict[int, List[CaseComment]] = {}
    for c in comments:
        if c.parent_id:
            reply_map.setdefault(c.parent_id, []).append(c)
    def build_response(c: CaseComment) -> CaseCommentResponse:
        return CaseCommentResponse(
            id=c.id, content=c.content, author=c.user.username if c.user else None,
            parent_id=c.parent_id, likes=c.likes, created_at=str(c.created_at),
            replies=[build_response(r) for r in reply_map.get(c.id, [])],
        )
    return [build_response(c) for c in top_level]


@router.post("/{case_id}/comments", response_model=CaseCommentResponse, summary="发表案例评论")
async def create_case_comment(
    case_id: int,
    req: CaseCommentCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    comment = CaseComment(case_id=case_id, user_id=current_user.id, content=req.content)
    db.add(comment)
    await db.commit()
    await db.refresh(comment)
    return CaseCommentResponse(
        id=comment.id, content=comment.content, author=current_user.username,
        parent_id=comment.parent_id, likes=0, created_at=str(comment.created_at),
    )


@router.post("", response_model=CaseResponse, summary="创建案例")
async def create_case(
    req: CaseCreate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    formula = await db.get(Formula, req.formula_id)
    if not formula:
        raise HTTPException(status_code=404, detail="配方不存在")
    org_id = current_tenant_id()
    if org_id and formula.organization_id != org_id:
        raise HTTPException(status_code=403, detail="无权操作该配方的案例")
    case = FormulaCase(
        title=req.title, formula_id=req.formula_id,
        category=req.category, tags=req.tags or [],
        summary=req.summary, content=req.content,
        cover_image=req.cover_image, is_featured=req.is_featured,
        generated_by_ai=req.generated_by_ai,
        created_by=current_user.id, organization_id=org_id,
    )
    db.add(case)
    await db.commit()
    await db.refresh(case)
    return await _enrich_case(db, case)


@router.put("/{case_id}", response_model=CaseResponse, summary="更新案例")
async def update_case(
    case_id: int,
    req: CaseUpdate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    if case.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="无权修改此案例")
    # title/summary/content 在模型里是 nullable=False：
    # 显式传 null 会把列写成 None，触发数据库约束错误（500）。
    # 这三列只接受真实字符串，null 视为「本次不修改」。
    non_nullable = {"title", "summary", "content"}
    for field, value in req.model_dump(exclude_unset=True).items():
        if value is None and field in non_nullable:
            continue
        setattr(case, field, value)
    await db.commit()
    await db.refresh(case)
    return await _enrich_case(db, case)


@router.delete("/{case_id}", summary="删除案例")
async def delete_case(
    case_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    if case.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="无权删除此案例")
    await db.delete(case)
    await db.commit()
    return {"success": True}


@router.post("/{case_id}/like", summary="点赞案例")
async def like_case(
    case_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    existing = await db.execute(
        select(CaseLike).where(CaseLike.case_id == case_id, CaseLike.user_id == current_user.id)
    )
    liked = existing.scalar_one_or_none() is not None
    if liked:
        await db.delete(existing.scalar_one())
        case.likes = max(0, case.likes - 1)
    else:
        db.add(CaseLike(case_id=case_id, user_id=current_user.id))
        case.likes += 1
    await db.commit()
    await db.refresh(case)
    return {"case_id": case_id, "is_liked": not liked}


@router.post("/{case_id}/bookmark", response_model=BookmarkResponse, summary="收藏案例")
async def bookmark_case(
    case_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    result = await db.execute(
        text("SELECT id FROM case_bookmarks WHERE case_id = :cid AND user_id = :uid LIMIT 1"),
        {"cid": case_id, "uid": current_user.id},
    )
    existing = result.fetchone()
    if existing:
        await db.execute(text("DELETE FROM case_bookmarks WHERE id = :bid"), {"bid": existing.id})
        case.bookmarks = max(0, case.bookmarks - 1)
        is_bookmarked = False
    else:
        await db.execute(
            text("INSERT INTO case_bookmarks (case_id, user_id, created_at) VALUES (:cid, :uid, NOW())"),
            {"cid": case_id, "uid": current_user.id},
        )
        case.bookmarks += 1
        is_bookmarked = True
    await db.commit()
    await db.refresh(case)
    return BookmarkResponse(case_id=case_id, is_bookmarked=is_bookmarked)


@router.get("/my-bookmarks", response_model=List[CaseResponse], summary="我的收藏")
async def my_bookmarks(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    org_id = current_tenant_id()
    q = _build_base_query(org_id)
    q = q.join(text("case_bookmarks"), text("formula_cases.id = case_bookmarks.case_id")) \
         .where(text("case_bookmarks.user_id = :uid"), uid=current_user.id)
    q = q.order_by(desc(text("case_bookmarks.created_at")))
    result = await db.execute(q)
    cases = result.scalars().all()
    return [await _enrich_case(db, c) for c in cases]


@router.post("/{case_id}/report", summary="举报案例")
async def report_case(
    case_id: int,
    reason: str = Query(..., min_length=5, max_length=500),
    report_type: str = Query(..., pattern="^(spam|inappropriate|wrong_content|copyright)$"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_current_user),
):
    case = await db.get(FormulaCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="案例不存在")
    await db.execute(
        text("INSERT INTO case_reports (case_id, user_id, report_type, reason, created_at) VALUES (:cid, :uid, :rtype, :reason, NOW())"),
        {"cid": case_id, "uid": current_user.id, "rtype": report_type, "reason": reason},
    )
    await db.commit()
    return {"success": True, "message": "举报已提交"}
