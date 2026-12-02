# provenance 生产回填考古报告（只读取证）

调查时间：2026-11-11 12:0x CST ｜ 工作目录 D:\RMFOODFP ｜ 性质：纯只读，未执行脚本、未连生产库、未写任何库

## 一、结论：回填**已完成**（高置信度）

2026-11-11 上午 08:51–08:55 存在一条完整的"生成SQL → 备份 → 事务执行 → 验证"编排链，产物时间戳连续且相互印证：

| 产物 | mtime (CST) | 说明 |
|---|---|---|
| `backend/scripts/_rm_prov_apply.py` | 08:51:55 | apply 编排脚本 |
| `backend/scripts/_rm_prov_gen_sql.py` | 08:52:53 | SQL 生成脚本 |
| `_deploy_tmp/prov_backfill_prod.sql` | 08:53:04 | 生成的回填 SQL（内嵌生成时间 `UTC 2026-11-11T00:53:04Z` = 08:53 CST） |
| `_deploy_tmp/t13_prov_exec.py` | 08:54:51 | **实际生产执行器**（备份→事务执行→验证） |
| `_deploy_tmp/prov_backup_prod.json` | 08:55:10 | 全表 (id,provenance) 备份，**由执行器在执行前写出** |

执行器 `t13_prov_exec.py` 的逻辑顺序是：①备份全表到 `prov_backup_prod.json` → ②事务执行 `prov_backfill_prod.sql`（出错 ROLLBACK）→ ③打印验证（total/NULL 分布/抽样）。备份文件已成功写出（8031 行，覆盖 id 1..8031），证明执行器至少跑到了备份步骤；结合其"备份→执行→验证"的串行设计，回填在 08:55 之后完成。

> 唯一保留项：验证段的 stdout（`[verify] total/NULL=…/分布/抽样`）是打印到控制台的，未持久化到文件，故"事务 COMMIT 成功"这一步是**强证据推断**而非落盘直接记录。若需 100% 闭环，可在生产只读执行 `SELECT provenance,count(*) FROM bioactive_peptides WHERE provenance IS NOT NULL GROUP BY provenance`（**仅 SELECT，需人工授权**）确认 NULL=0/预期分布。这不影响"移出仓"的决策（见下）。

回填内容：仅 `UPDATE bioactive_peptides SET provenance=… WHERE id=<prod_id> AND provenance IS NULL`（only-fill，绝不覆盖已有非空值，不碰其他列，不 INSERT/DELETE）。目标是为"第三阶段A 原肽批次1 遗留数据债"的 NULL provenance 行补 `synthetic_unverified` / `pubmed_audited` 等分层标记。

## 二、逐脚本核验（**背景假设有误，已修正**）

背景称"3 个脚本硬编码生产 PG 口令"——**经核查不成立**：

### 1. `_rm_prov_apply.py`（7544 B, 08:51:55）
- **用途**：provenance 回填 apply 编排，`--backup`/`--apply`/`--rollback` 三态。
- **生产口令**：❌ **未硬编码**。第 11 行 docstring 明示"生产 PG 口令从 deploy/.env.deploy 读取（POSTGRES_PASSWORD），不硬编码"，代码 `prod_pg_password()` 运行时读文件。
- **SSH**：硬编码 `HOST="106.12.20.131", SSH_USER="root"` + 免密 key 路径 `~/.ssh/rmfood_deploy`。**私钥不在仓内**，仅端点/路径硬编码。
- **本地串**：`postgresql://postgres:password@localhost:5432/rmfood` —— 本地开发库默认口令，非生产。
- **未跟踪**：`git status` = `??`，`git log --all` 为空。

### 2. `_rm_prov_gen_sql.py`（3141 B, 08:52:53）
- **用途**：从生产快照 + 本地映射生成 only-fill UPDATE SQL，**不连生产库**（只连本地库），输出交给执行方。
- **生产口令/SSH**：❌ 完全无。唯一连接串是本地库 `postgres:password@localhost`（非生产、非敏感）。
- **未跟踪**：`??`，无历史。

### 3. `_rm_validate_sync.py`（3813 B, 2026-11-10 19:58:08）
- **用途**：校验导出 JSON 保真性 + `plan()` 匹配逻辑自测。第 1 行明示"不连任何生产库"。
- **生产口令/SSH**：❌ 无（grep 无 password/106.12/paramiko/SSH/connect 命中）。纯本地逻辑自测。
- **未跟踪**：`??`，无历史。

> 附注：目录内还有第 4 个脚本 `_rm_release_gate.py`（2060 B, 11:51:28，最新），不在本次 3 个目标之列，未纳入结论。

## 三、风险评估

| 维度 | 结论 |
|---|---|
| 生产 PG 口令明文 | **无**。3 脚本均不含生产口令；apply 从 env 文件运行时读，执行器从容器运行时读。 |
| SSH 私钥入仓 | **无**。仅硬编码 key 路径 `~/.ssh/rmfood_deploy`，私钥本体在用户目录不在仓。 |
| 是否进 git 历史 | **从未**。3 脚本均 untracked，`git log --all` 空 → **无历史清除需求，无历史泄露风险**。 |
| 是否被 gitignore | **否**。当前以 untracked 形态暴露在工作区，但不含敏感明文，暴露面低。 |
| 真正敏感物 | 生产 SSH 端点 `106.12.20.131`/root 硬编码于 apply 与 `_deploy_tmp` 执行器；属基础设施信息，非凭证明文。 |

## 四、移出仓方案（推荐执行，风险低）

**判断：可安全移出。** 3 个脚本均无生产口令明文、从未进 git 历史、属一次性 deploy 编排且回填已完成。无论"COMMIT 闭环"是否再复核，移出都不损失生产安全性，反而消除 SSH 端点在仓内的无谓暴露。

`backend/archive/` 已被 `.gitignore:352` 覆盖（`git check-ignore` 确认），移入即自动脱离 git 跟踪范围。

### 具体命令（串行、仅本地文件移动，不碰 git 历史、不连库）

```bash
cd /d D:\RMFOODFP

# 1. 确认归档目录存在且被 gitignore（预期输出 backend/archive/）
mkdir -p backend/archive 2>nul
git check-ignore backend/archive/

# 2. 移动 3 个脚本（普通 mv，因 untracked，无需 git mv/rm）
move backend\scripts\_rm_prov_apply.py    backend\archive\
move backend\scripts\_rm_prov_gen_sql.py  backend\archive\
move backend\scripts\_rm_validate_sync.py backend\archive\

# 3. 核验：git status 不应再出现这 3 个 _rm_ 脚本
git status --short backend/scripts/
```

- 因为脚本**从未被 git 跟踪**，用普通 `move` 即可，**无需 `git rm --cached`，无需 `git filter-repo`/BFG 清历史**。
- 可选：连同 `_deploy_tmp/` 下的一次性执行器与中间产物（`t13_prov_exec.py`、`prov_backfill_prod.sql`、`prov_backup_prod.json`、`prod_peptide_null_prov.json`）一并归档或清理——它们含 SSH 端点，但口令为运行时获取，且 `_deploy_tmp/` 通常已 gitignore；按需处理。

### 是否需要清除 git 历史？
**不需要。** `git log --all -- <script>` 三者全空，证明从未提交。无历史泄露，无需 filter/BFG。

## 五、建议

1. **执行移出**（第四节命令），低风险，消除 SSH 端点无谓暴露。
2. **（可选，需人工授权，仅 SELECT）** 在生产只读复核 `provenance` 分布以100% 闭环"COMMIT 成功"，弥补验证 stdout 未落盘的唯一缺口。
3. **后续规范**：一次性 deploy 编排脚本建议统一落在 gitignore 覆盖的目录（如 `backend/archive/` 或 `_deploy_tmp/`）从一开始就不进仓，避免每次事后搬运。
