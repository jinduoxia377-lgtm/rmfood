# homology 多版本 / seed 多入口 权威性考古报告

> 只读调查，未改动/删除任何文件。日期 2026-11-11。
> 方法：定向文件枚举 + git log -- <each> + 工作树 diff + 全仓引用扫描（限定 backend/app、scripts、migrations、tests、docs，排除 venv/__pycache__/tests-reports）。

## 0. 总览结论（先看这个）

| 组 | 权威/规范 | 废弃残留 | 关键判据 |
|---|---|---|---|
| **homology 分析脚本**（backend/scripts/） | 无"权威分析版"。真正权威在 `app/services/data_sources/china_food_regulations.py` 的 `FOOD_HOMOLOGY_CATALOG`（官方106种）；唯一现代规范工具是 `normalize_food_homology.py` | v3.3–v3.10 全序列 11 个一次性分析/修复脚本 | 全部为独立脚本，**零 importer**，只写 JSON 报告；服务层用的是另一个 `food_homology_service.py` |
| **seed 入口**（backend/scripts/） | `seed_data.py`（唯一规范全量初始化入口） | `run_seed.py`、`seed_database.py` | seed_data.py 功能全（模块化/env/dry-run/confirm）、行数1042、依赖 config；另两者硬编码 localhost 弱口令、一次性 |

---

## 1. homology 组

### 1.1 文件清单（确切路径，均在 `D:\RMFOODFP\backend\scripts\`）

| 文件 | docstring 版本 | mtime | 行数 | 用途 |
|---|---|---|---|---|
| `homology_analysis.py` | （无版本号）深度分析与修复 | 2026-11-10 | 145 | 读取 `rmchm_merged_herbs_v32.json` 比对106目录，写 `homology_analysis_report.json` |
| `homology_analysis_v33.py` | v3.3 | 2026-11-10 | 161 | 深度分析+修复，写 `homology_analysis_v33.json` |
| `homology_deep_analysis.py` | v3.3（与v33几乎同源） | 2026-11-10 | 133 | 深度分析+修复，写 `homology_deep_analysis.json` |
| `homology_analysis_v35.py` | v3.5 | 2026-11-10 | 203 | 深度分析，写 `homology_analysis_v35.json` |
| `fix_homology_v34.py` | v3.4 | 2026-09-08 | 122 | 一次性：为 RMCHM 添加106种标记 |
| `fix_homology_v35.py` | v3.5 | 2026-09-08 | 146 | 一次性：药食同源标记修复 |
| `homology_precise_analysis_v36.py` | v3.6 | 2026-09-08 | 169 | 精准分析，避免重复计数 |
| `homology_fix_v37.py` | v3.7 | 2026-09-08 | 207 | 修复，精确匹配 |
| `homology_final_fix_v38.py` | v3.8 | 2026-09-08 | 207 | "最终修复"，确保106全正确标记 |
| `homology_final_verify_v39.py` | v3.9 | 2026-09-08 | 116 | "最终验证报告"，读 `rmchm_merged_herbs_v38.json` |
| `homology_complete_v310.py` | v3.10 | 2026-09-08 | 151 | "最终完善"，106 100%覆盖 |
| **`normalize_food_homology.py`** | （现代工具） | 见下 | 192 | 目录归一化，argparse + dry-run/--apply/--yes-i-know，幂等，引用权威基准 |
| `sync_food_homology.py` | （无docstring） | — | — | 裸 psycopg2，DELETE 非官方草药 |
| `cleanup_food_homology.py` | （无docstring） | — | — | 裸 psycopg2，DELETE 同样4味（榧子/蜂蜜/佛手/蝮蛇） |

### 1.2 git 时间线证据

- 所有 11 个版本脚本 `git log --oneline -- <each>` **均只返回 1 个 commit**：`bd4b64c`（2026-09-16，"fix: add aria-label…"，一个大批量无关提交）。→ 无逐版本演进历史，**是同一批一次性脚本被整体提交**。
- mtime 分两簇：**v3.4–v3.10 冻结在 2026-09-08 17:44–18:00**（一小时内的连续迭代，典型一次性修复链）；基名版（homology_analysis/_v33/_v35/_deep_analysis）mtime 2026-11-10。
- 工作树有未提交改动（`M` 状态）：4 个基名脚本各仅 2 行改动 —— 把 docstring/注释里的"2025年版"改回"**2024版**"（合规版本号纠偏扫荡的一部分，同批还有 run_seed/seed_database 的 `ChP 2020→2025`、seed_data 的 `GB 2760-2014→2024`）。**仅注释版本号，非逻辑改动，不构成"新版权威"。**

### 1.3 引用扫描证据（关键）

全仓（app/scripts/migrations/tests/docs）扫描 importer：

- **11 个版本脚本：0 个 importer**。没有任何 router/service/api 调用它们。它们只 `print` + 写 JSON 到 `D:/RMFOODFP/data/rmchm/homology_analysis*.json`。→ 纯独立一次性脚本。
- `food_homology_service.py`（`app/services/`）**是运行时合规检查服务**（"从数据库读取官方106种目录，支持实时查询和搜索"），与 scripts/ 下分析脚本**无任何 import 关系**——名字含 homology 但是两码事，别混淆。
- `import_herb_food_homology.py`（`app/services/`）：独立导入器，`python -m app.services.import_herb_food_homology` 运行，也不引用分析脚本。
- `normalize_food_homology.py`：docstring 明确**权威基准 = `backend/app/services/data_sources/china_food_regulations.py` 的 `FOOD_HOMOLOGY_CATALOG`（官方106种）**，且有 dry-run/幂等/二次确认。这是唯一"现代规范工具"。
- docs 提及（非代码引用）：`docs/rmchm-final-report-v34/v35/v310.md`、`rmchm-data-completion-report.md` 把 v34/v35/v310 列为"修复引擎"——**仅为历史报告归档提及，非运行时依赖**。

### 1.4 权威判定

- **运行时权威**：`app/services/data_sources/china_food_regulations.py::FOOD_HOMOLOGY_CATALOG`（官方106种）+ `app/services/food_homology_service.py`（读取该目录做实时合规检查）。scripts/ 下的分析脚本**都不是权威**。
- **scripts/ 内唯一值得保留的规范工具**：`normalize_food_homology.py`（有 CLI、幂等、以权威目录为基准、标注 P0-2/P0-4 任务）。
- **废弃残留**：`homology_analysis.py`、`_v33`、`_deep_analysis`、`_v35`、`fix_homology_v34/_v35`、`_v36`、`_v37`、`_final_fix_v38`、`_final_verify_v39`、`_complete_v310`（共 11 个），以及裸 SQL 的 `sync_food_homology.py`、`cleanup_food_homology.py`。

### 1.5 安全移除方案（建议，未执行）

1. 新建 `backend/archive/homology_analysis_versions/`（若尚不存在）。
2. 移入以下 13 个文件：
   - 分析版：`homology_analysis.py`、`homology_analysis_v33.py`、`homology_deep_analysis.py`、`homology_analysis_v35.py`
   - 修复/验证版：`fix_homology_v34.py`、`fix_homology_v35.py`、`homology_precise_analysis_v36.py`、`homology_fix_v37.py`、`homology_final_fix_v38.py`、`homology_final_verify_v39.py`、`homology_complete_v310.py`
   - 裸SQL清理：`sync_food_homology.py`、`cleanup_food_homology.py`（含硬编码口令，更应隔离）
3. **保留** `normalize_food_homology.py`（规范工具）。
4. 一并清理对应 `backend/scripts/__pycache__/` 里的 `homology_*.cpython-*.pyc`。
5. **保留** `app/services/food_homology_service.py`、`import_herb_food_homology.py`（运行时）与 `migrations/*food_homology*.sql/py`（迁移历史，勿动）。
6. 迁移用 `git mv`（保留历史），archive 目录加入 CI 排除；移除前确认无 cron/CI/Makefile 引用（本次扫描 app/scripts/migrations/tests/docs 未发现，但建议发布前再全局搜一次 `homology_` 于部署脚本）。

---

## 2. seed 组

> 说明：backend/scripts/ 下还有大量**领域专用** seeder（seed_bots / seed_food_materials / seed_formula_cases / seed_knowledge_graph / seed_terminology / seed_orgs_terms / seed_peptide_categories / seed_food_peptides_100plus / seed_pubmed_ace_peptides / seed_rag_formula_docs / seed_coa_sample_data / seed_food_material_dosage / import_terminology_seed / rag_rebuild_seed 等）。这些是**单一职责的领域填充脚本，非"通用入口"多版本**，不在废弃判定内（各司其职，按需保留）。本节聚焦"通用全量入口"的 3+1 个候选。

### 2.1 候选入口对比

| 文件 | docstring | 行数 | mtime | 特征 |
|---|---|---|---|---|
| **`seed_data.py`** | "数据库种子数据初始化脚本"，功能：协同系数库/安全阈值/示例配方/兼容规则；用法 `python -m scripts.seed_data --env dev\|prod --confirm / --modules / --dry-run` | 1042 | 2026-11-10 | **最完整**：模块化、环境区分、dry-run、confirm 门槛、依赖 config/.env |
| `run_seed.py` | "Seed food_materials and tcm_herbs - final version" | 141→157 | 2026-11-10 | **硬编码** localhost/postgres/password；35列 food_materials；一次性 |
| `seed_database.py` | "Seed database - auto-generated" | 98→109 | 2026-11-10 | **auto-generated**、硬编码口令、14列；是 run_seed 的更简陋前驱 |
| `check_seed.py` | "Check seeded data and verify" | 19 | 2026-08-17 | 校验脚本（非 seed 入口），走 app session，无硬编码口令，可保留 |

### 2.2 引用/时间线证据

- `app/main.py:128` 的 `seed_data` 是 **lazy-import 块里的 `app/models/seed_data.py`（模型定义，含 SynergyInteraction 等）**，**不是** `scripts/seed_data.py`。二者同名不同物，勿据此误判 scripts 版被运行时引用。
- `scripts/seed_data.py` 的规范用法在头部 docstring + 文件尾（1036–1038）重复给出 `python -m scripts.seed_data ...`；`migrations/add_herb_pharmaco_params.sql:75` 注释"seed_data.py 已定义模型"指向其配套模型。
- docs（DEVELOPMENT_COMPLETION_REPORT、ADMIN_CONFIG_GUIDE）把 `backend/scripts/seed_data.py` 列为"★ 新增: 种子数据初始化"/"批量导入阈值脚本"——文档背书的规范入口。
- `run_seed.py` / `seed_database.py`：除自身外**无 importer**，且 `run_seed.py` 自称 "final version" 却是硬编码口令的一次性脚本；`seed_database.py` 直接标 "auto-generated"，是 run_seed 的简化前身。工作树改动仅 `ChP 2020→2025` 注释级。

### 2.3 规范入口判定

- **唯一规范全量入口 = `backend/scripts/seed_data.py`**（模块化 + env + dry-run + confirm + 走 config，最完整、文档背书）。
- **废弃入口 = `run_seed.py`、`seed_database.py`**（硬编码弱口令、一次性、无模块化，且 seed_database 是 run_seed 的下位前驱）。
- `check_seed.py` 保留（校验工具，安全）。

### 2.4 安全移除方案（建议，未执行）

1. 移 `run_seed.py`、`seed_database.py` 至 `backend/archive/seed_deprecated/`（`git mv` 保历史）。
2. **强烈建议**：这两文件含明文 `password='password'`，归档同时应加入 `.gitignore` 或确保 archive 不随发布包分发。
3. 清理 `__pycache__/run_seed.*`、`seed_database.*` 的 .pyc。
4. **保留** `seed_data.py`（规范入口）、`check_seed.py`（校验）及所有领域专用 seeder。
5. 若有 README/部署文档提到 `run_seed.py`/`seed_database.py`，同步改为 `python -m scripts.seed_data`。

---

## 3. 重要提醒（避免误删）

- homology 组的 v3.x 脚本虽废弃，但 **`food_homology_service.py` / `import_herb_food_homology.py`（在 app/services/，非 scripts/）是运行时组件，绝不可移除**——本次扫描确认无脚本依赖它们，反之它们也不依赖分析脚本，属独立运行时。
- seed 组的 `app/models/seed_data.py`（模型）与 `scripts/seed_data.py`（初始化脚本）**同名不同职责，都保留**。
- `docs/rmchm-final-report-*.md` 等历史报告引用了 v34/v35/v310 脚本名，属归档文档，随脚本一并进 archive 即可，不影响运行时。
- 本次唯一发现的"疑似废弃但仍可能有用"项：**`normalize_food_homology.py`**——名字朴素但它是唯一带幂等/dry-run/权威基准的现代工具，**建议明确保留并作为 scripts 内药食同源目录维护的规范入口**，勿当废弃版误移。
