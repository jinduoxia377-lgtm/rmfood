"""公开只读投影 API（无需鉴权，全部为投影视图，不写库）。

与 ``db_modules`` 同款做法：本文件声明共享 ``APIRouter``，各子模块向此 router
注册端点；``main.py`` 统一 ``include_router`` 并用 ``_eff_api_prefix`` 去重，
因此本 router 的 ``prefix`` 只写 ``/public``，最终路径为
``/api/v1/public/peptide-catalog/...``。

硬约束（见各子模块 docstring）：
- 只读：禁止 DDL/DML；
- 全部响应带 ``Cache-Control: public, max-age=300``；
- 白名单字段投影：绝不返回 DB 主键、内部列（hydrolysis_enzyme / food_material_id /
  dfbp_id / needs_review 等）。
"""
from fastapi import APIRouter

# 共享 router 实例，所有公开只读子模块向此 router 注册端点
router = APIRouter(prefix="/public", tags=["公开只读投影"])

# 导入子模块以触发端点注册（必须放在 router 定义之后，避免循环导入）
# - news：莱茵新闻公开读 P1-P8（/api/v1/public/news/*）
from . import news, peptide_catalog  # noqa: E402,F401
