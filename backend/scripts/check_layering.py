#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
分层越界门禁（方案A：锁现状防恶化）
====================================

零依赖（stdlib only，bare venv 可跑）。检测三类六边形架构越界，并把
**存量违规作为白名单基线放行**，仅对**新增违规报错退出**：

  1. domain-pure            : app/domain/** 不得 import sqlalchemy / fastapi / pydantic
  2. no-services-to-api     : app/services/** 不得 import app.api 层
  3. core-not-to-services   : app/core/** 不得 import app.services 层

相对导入用 AST + 包上下文**解析成绝对模块名**再判定，从而自动排除假阳性：
  - app/core/distributed/ray_manager.py 的 `from ..services...` 解析为
    app.core.services.*（该包不存在、非真实边）→ 不计入。
  - app/services/formula/safety_alert_system/{__init__,api}.py 的
    `from .api` / `from ..api.deps` 解析为 services 内部子包 → 不计入。

用法：
    python backend/scripts/check_layering.py            # 门禁：有新违规则 exit 1
    python backend/scripts/check_layering.py --list     # 仅列出当前全部越界（建基线用）

退出码：0 = 通过（无新增违规）；1 = 存在基线外的新增违规。

CI 接入建议（本仓库已有 backend/.github/workflows/architecture-integrity.yml）：
在该 job 的 steps 末尾追加一步即可（bare venv 无需装包）：
    - name: Layering gate (lock现状)
      run: |
        cd backend
        python scripts/check_layering.py
若日后安装 import-linter，可改用 `.importlinter` 配置；本脚本为当前零依赖首选。

白名单语义说明：基线按「文件:解析后的目标模块」放行（见 BASELINE_* 常量），
对行号漂移稳健；同一文件出现**新的目标模块**即视为新增违规被拦截。
每条基线均带 TODO 注释标注「待专项下沉」，白名单不是永久豁免。
"""
from __future__ import annotations

import argparse
import ast
import sys
from pathlib import Path

# --- 路径：脚本位于 backend/scripts/，app 包位于 backend/app/ ---
BACKEND_DIR = Path(__file__).resolve().parents[1]
APP_ROOT = BACKEND_DIR / "app"
TOP_PACKAGE = "app"  # app_root 目录对应的顶层包名

EXTERNAL_FORBIDDEN_IN_DOMAIN = {"sqlalchemy", "fastapi", "pydantic"}

# ---------------------------------------------------------------------------
# 白名单基线（存量违规，允许；新增不在基线 → 失败）
# 键格式: "<相对 app/ 的文件路径 POSIX>::<解析后的目标模块根或全名>"
# TODO(专项下沉): 每条均为待治理的存量技术债，非永久豁免。
# ---------------------------------------------------------------------------

# domain→外部（唯一违例：formula_model.py 自建 Base）
# TODO(专项下沉): app/domain/models/formula_model.py 的 ORM 副本应迁至
# infrastructure/models（见 ADR-001「domain 零外部依赖」）。
BASELINE_DOMAIN_EXTERNAL: set[str] = {
    "domain/models/formula_model.py::sqlalchemy",
}

# services→app.api（8 处）
# TODO(专项下沉): services 反向依赖 api 层，应通过依赖注入/ports 解耦。
BASELINE_SERVICES_TO_API: set[str] = {
    "services/auth.py::app.api.deps",                                   # :575,:578  TODO(专项下沉)
    "services/auth/decorators.py::app.api.deps",                        # :14        TODO(专项下沉)
    "services/ai/agent/github_supply_service.py::app.api.v1.github_mcp_router",  # :20 TODO(专项下沉)
    "services/label_check/label_check_service.py::app.api.v1.compliance_router",  # :680 TODO(专项下沉)
    "services/import_engine/celery/worker.py::app.api.db_modules.import_db",      # :12 TODO(专项下沉)
    "services/import_engine/celery/tasks.py::app.api.db_modules.import_db",       # :11 TODO(专项下沉)
    "services/import_engine/celery/tasks.py::app.api.deps",                       # :17 TODO(专项下沉)
}

# core→app.services（10 处真实边；ray_manager 的断链自动排除，不在此列）
# TODO(专项下沉): core 反向依赖 services，应下沉为 core 内实现或经 ports 反转。
BASELINE_CORE_TO_SERVICES: set[str] = {
    "core/database/init_db.py::app.services.data_sources.tcmsp_client",   # :20  TODO(专项下沉)
    "core/database/init_db.py::app.services.data_sources.dfbp_client",    # :136 TODO(专项下沉)
    "core/middleware/health_check.py::app.services.ai.shared.inference_queue",  # :36 TODO(专项下沉)
    "core/workflow/executors/agent_executors.py::app.services.ai.agent.orchestrator",  # :50,:134 TODO(专项下沉)
    "core/workflow/executors/built_in.py::app.services.ai.providers.provider_factory",  # :42 TODO(专项下沉)
    "core/workflow/executors/built_in.py::app.services.ai.formula_generation_service",  # :104 TODO(专项下沉)
    "core/workflow/executors/built_in.py::app.services.compliance",                     # :164 TODO(专项下沉)
    "core/workflow/executors/built_in.py::app.services.formula.synergy_engine",         # :212 TODO(专项下沉)
    "core/workflow/executors/built_in.py::app.services.experiment.signal_processor",    # :264 TODO(专项下沉)
}


def module_name_for_file(py_file: Path) -> tuple[str, str]:
    """返回 (该文件自身模块名, 其所属包名)，用于相对导入解析。"""
    rel = py_file.relative_to(APP_ROOT)
    parts = list(rel.with_suffix("").parts)
    is_pkg = parts[-1] == "__init__"
    if is_pkg:
        parts = parts[:-1]
    own_module = TOP_PACKAGE + "." + ".".join(parts)
    if is_pkg:
        containing_pkg = own_module
    else:
        containing_pkg = TOP_PACKAGE + "." + ".".join(parts[:-1]) if len(parts) > 1 else TOP_PACKAGE
    return own_module, containing_pkg


def resolve_imports(py_file: Path) -> list[tuple[int, str]]:
    """解析文件内每条 import，返回 [(行号, 绝对目标模块)]。相对导入按包上下文展开。"""
    try:
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
    except (SyntaxError, UnicodeDecodeError):
        return []
    _, containing_pkg = module_name_for_file(py_file)
    pkg_parts = containing_pkg.split(".") if containing_pkg else []

    results: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                results.append((node.lineno, alias.name))
        elif isinstance(node, ast.ImportFrom):
            if node.level == 0:
                base = node.module or ""
            else:
                # 相对导入：level=1 → 当前包；level=n → 上溯 (n-1) 层
                up = node.level - 1
                anchor = pkg_parts[: len(pkg_parts) - up] if up else pkg_parts
                base_parts = list(anchor)
                if node.module:
                    base_parts += node.module.split(".")
                base = ".".join(base_parts)
            if not base:
                continue
            # 边目标 = 被导入的模块（base）；`from X import sym` 的 sym 是模块内符号，
            # 不构成新的层边，故不额外展开（避免同一语句产生多个 key）。
            results.append((node.lineno, base))
            # 唯一例外：`from app import api/services/...` 顶层包 + 子层名 → 该子层是真实模块边
            if base == TOP_PACKAGE:
                for alias in node.names:
                    if alias.name in {"api", "services", "core", "domain"}:
                        results.append((node.lineno, base + "." + alias.name))
    return results


def root_of(module: str) -> str:
    return module.split(".")[0]


def scan() -> tuple[list[dict], list[dict], list[dict]]:
    """扫描三类越界，返回 (domain越界, services→api越界, core→services越界)。"""
    dom, s2a, c2s = [], [], []
    targets = {
        "domain": APP_ROOT / "domain",
        "services": APP_ROOT / "services",
        "core": APP_ROOT / "core",
    }
    for layer, layer_dir in targets.items():
        if not layer_dir.is_dir():
            continue
        for py_file in sorted(layer_dir.rglob("*.py")):
            if "__pycache__" in py_file.parts:
                continue
            rel_posix = py_file.relative_to(APP_ROOT).as_posix()
            for lineno, target in resolve_imports(py_file):
                if layer == "domain":
                    if root_of(target) in EXTERNAL_FORBIDDEN_IN_DOMAIN:
                        dom.append({"file": rel_posix, "line": lineno, "target": target,
                                    "key": f"{rel_posix}::{root_of(target)}"})
                elif layer == "services":
                    if target == "app.api" or target.startswith("app.api."):
                        s2a.append({"file": rel_posix, "line": lineno, "target": target,
                                    "key": f"{rel_posix}::{target}"})
                elif layer == "core":
                    if target == "app.services" or target.startswith("app.services."):
                        c2s.append({"file": rel_posix, "line": lineno, "target": target,
                                    "key": f"{rel_posix}::{target}"})
    return dom, s2a, c2s


def diff(found: list[dict], baseline: set[str]) -> list[dict]:
    return [v for v in found if v["key"] not in baseline]


def main() -> int:
    parser = argparse.ArgumentParser(description="分层越界门禁（锁现状防恶化）")
    parser.add_argument("--list", action="store_true",
                        help="仅列出当前全部越界（用于建立/校对白名单基线），不判失败")
    args = parser.parse_args()

    dom, s2a, c2s = scan()

    if args.list:
        print("=== 当前全部越界（--list，未过滤白名单）===")
        for title, items in (("domain→external", dom), ("services→app.api", s2a), ("core→app.services", c2s)):
            print(f"\n[{title}] {len(items)} 处")
            for v in items:
                print(f"  {v['file']}:{v['line']} -> {v['target']}")
        print(f"\n合计 domain={len(dom)} services→api={len(s2a)} core→services={len(c2s)}")
        return 0

    new_dom = diff(dom, BASELINE_DOMAIN_EXTERNAL)
    new_s2a = diff(s2a, BASELINE_SERVICES_TO_API)
    new_c2s = diff(c2s, BASELINE_CORE_TO_SERVICES)

    print("=== 分层越界门禁（方案A：锁现状）===")
    print(f"domain→external: 命中 {len(dom)}，白名单放行 {len(dom)-len(new_dom)}，新增违规 {len(new_dom)}")
    print(f"services→app.api: 命中 {len(s2a)}，白名单放行 {len(s2a)-len(new_s2a)}，新增违规 {len(new_s2a)}")
    print(f"core→app.services: 命中 {len(c2s)}，白名单放行 {len(c2s)-len(new_c2s)}，新增违规 {len(new_c2s)}")

    all_new = new_dom + new_s2a + new_c2s
    if all_new:
        print("\n[FAIL] 检测到基线外的新增越界违规：")
        for v in all_new:
            print(f"  {v['file']}:{v['line']} -> {v['target']}")
        print("\n若确属应放行的存量，请更新脚本内 BASELINE_* 白名单（并加 TODO 专项下沉注释）。")
        return 1

    print("\n[PASS] 无新增越界，分层现状已锁定。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
