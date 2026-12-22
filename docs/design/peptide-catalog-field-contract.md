# 食源活性多肽详情页 · 字段契约与去重处置

> **数字以 `peptide-dictionary-ia-spec-v1.md` 为准。** 本文档由数据契约专家产出，其中两处数字经 lead 实测复核后更正：
> - `claimDetail` 不是「24/24 逐字一致」，而是 **22/24 = 可写段＋禁写段拼接**（LP-18/LP-23 只有禁写段，分隔符不同故无一条逐字相等）；
> - 删除 `claimDetail` 只减 **12,849 字节（2.7%）**，不是 40.6 KB / 8.6%；且会改变 `catalogSourceHashes` 并波及 3 个测试。
>
> 最终裁决：`claimDetail` **只在 UI 停渲染，数据保留**（见规范 §11 决策 D4）。

> 实测：24 条逐字段统计（脚本 `temp_files/audit_catalog_keys*.mjs`，可复算）。数据值不改，只改哪些键上屏。

## 结论

`catalogFieldKey` 实为 **31 个**（含 3 个条件键），`catalogItemDictionary` 点路径 **13 个**。处置：**18 保留 / 7 合并 / 5 停渲染 / 1 仅回落**；词典 11 行全保留。`claimDetail` 非逐字复制，而是 `可写段 +「；」+ 禁写段` 的拼接（22 条可拆、LP-18/23 不可拆），8-gram 覆盖率 1.00 即**零信息增量**：保留 `claimWritable[]`/`claimForbidden[]`，`claimDetail` 退出公开 JSON、只留内部全量。正文 13 块降为 **11 块**，公开 JSON 减 **40.6 KB（8.6%）**，且不动 `catalogSourceHashes`。

## 字段清单与处置

| 键 | 中文标签 | 组 | 条目数 | 处置 | 目标区块 | 理由 |
|:--|:--|:--|--:|:--|:--|:--|
| nameEn | 英文名 | fact | 24 | keep | hero | 标题已承载 |
| source | 原料来源 | fact | 24 | keep | 关键事实 | 无替代源 |
| sequence | 代表序列/组成 | fact | 24 | keep | 关键事实 | 等宽+复制 |
| molecularWeight | 分子量 | fact | 24 | keep | 关键事实 | 无替代源 |
| marker | 标志物 | fact | 24 | keep | 关键事实 | 已掩码 m/z |
| categoryCn | 中国类别 | fact | 24 | keep | 关键事实 | 短值 |
| productLine | 产品线事实 | fact | 2 | keep | 关键事实 | 仅 2 条表格 |
| layerVerdict | 本汇编判定 | layer | 24 | keep | 分层与判定 | 公开结论 |
| layerDefinition | 分层定义 | layer | 24 | drop | — | 内部口径，R8 不上屏 |
| processFit | 工艺匹配 | layer | 24 | keep | 分层与判定 | 与工艺概览异层 |
| regulatoryFeasibility | 法规可行性 | layer | 24 | merge | 法规与定位 | 与 legality 同题 |
| economics | 经济性 | layer | 24 | drop | — | 值仅空/不适用 |
| processOverview | 工艺概览 | process | 24 | keep | 莱茵工艺 | 4 键合并 |
| processConstraintNote | 放大合规与安全约束 | process | 14 | keep | 莱茵工艺 | 条件键 |
| confidentialityNote | 工艺信息披露说明 | process | 24 | keep | 莱茵工艺 | 固定文本 |
| qualityAttributes | 关键质量属性 | quality | 24 | keep | 质量与放行 | 三栏并存 |
| releaseSpec | 分析放行规格 | quality | 24 | keep | 质量与放行 | spec 两列 |
| releaseMarker | 放行用标志物 | quality | 24 | merge | 关键事实(marker) | 12/24 同文 |
| evidenceDesign | 人体证据与效应量 | evidence | 24 | merge | 人体证据与注册 | 三段同题，仅兜底 |
| evidenceRaw | 证据（辞条原始） | evidence | 24 | drop | — | 等级+阶段已载 |
| claimBoundary | 宣称禁区与注册建议 | evidence | 24 | drop | — | 档位/禁写/注册已全 |
| allergenLabel | 过敏原与标签强制项 | evidence | 24 | merge | 安全性与注意事项 | 与过敏原同题 |
| materialCategory | 原料类别 | compliance | 24 | keep | 法规与定位 | 7 值 |
| chinaFoodUse | 中国可作食品原料 | compliance | 24 | keep | 法规与定位 | 三值不压平 |
| confidenceLevel | 置信度 | compliance | 24 | keep | 法规与定位 | 4 档 |
| targetStandard | 目标标准 | compliance | 24 | merge | 法规与定位 | 与 legality 同块，两源不并值 |
| importExportGate | 进出口门槛 | compliance | 8 | merge | 法规与定位(trade) | 「同上」脚注保留 |
| chinaClaimable | 中国可标档位 | compliance | 24 | keep | 可标边界 | 3 值档位 |
| registrationFeasibility | 注册可行性 | compliance | 24 | merge | 人体证据与注册 | 与 registration 同块 |
| claimDetail | 可写与禁写 | compliance | 24 | drop | — | 与双清单同文 |
| originNote | 原辞条要点 | conclusion | 24 | derive | hero | 与 summary 同文，仅回落 |
| definition | 定义导读 | dict | 24 | keep | 本篇要点 | 原文 |
| actions[].action/detail/stage | 作用/已知内容/阶段 | dict | 24 | keep | 主要作用与证据等级 | 116 行 |
| evidenceQuality | 人体证据质量评述 | dict | 24 | keep | 人体证据与注册 | 唯一含降级判断 |
| claimNote | 可标边界说明段 | dict | 2 | keep | 本篇要点 | 仅 2 条 |
| claimWritable[] | 可写 | dict | 22 | keep | 可标边界 | 二选一保留方 |
| claimForbidden[] | 禁写 | dict | 24 | keep | 可标边界 | 二选一保留方 |
| registration | 注册选题建议 | dict | 24 | keep | 人体证据与注册 | 原文 |
| compliance[] legality/naming/claimRedline/trade | 原料合法性/类别与命名/宣称红线/进出口 | dict | 24 | keep | 法规与定位 | 固定键 |
| compliance[] allergen/additives | 过敏原/添加剂 | dict | 24 | keep | 安全性与注意事项 | 固定键 |
| processNotes[] marker/mwDistribution | 标志物选择/分子量分布 | dict | 24 | keep | 工艺与检测要点 | 固定键 |
| processNotes[] stability | 稳定性与货架期 | dict | 24 | keep | 安全性与注意事项 | 固定键 |

## 影响与最小改动

- **生成器**（`temp_files/gen_peptide_catalog.py`，两段式）：`build_internal` 不改（614 行按内部条目算哈希，`catalogSourceHashes` 24 值不变）；第二段 `sanitize` 加 `PUBLIC_DROP_KEYS`，1367 行过滤加 `or`。`_meta` 里「两句以「；」连接」须改为「以双清单呈现，claimDetail 仅存内部全量」。
- **脱敏文档**：R0 表加行「公开侧删除（重复字段，内部保留）」；20 行键集 31→30（必出 28→27）；§11 加脚注。
- **数据测试**：`peptideCatalogData.test.ts` 42 行删键、88 行 28–30→27–29、106 行 31→30、325–341 行专测改断言双清单；`peptideCatalogSanitization.test.ts` 130 行 deleted 加 `claimDetail`；`PeptideCatalogDetailPage.test.tsx` 344–353/390 行 dt 计数重算（法规与定位 4+4、安全 3+1、工艺 2）。

## 迁移步骤

1. 冻结键集：重跑审计脚本，核对 31 键/13 路径与条目数（24/8/2/22/2）。
2. UI 止血：`compliance` 组加 `withoutKeys(['claimDetail'])`，「合规与宣称」并入「法规与定位」，删「证据与合规」空组（验证：`rg claimDetail frontend/src` 只剩测试与数据；LP-01「可写与禁写」只 1 次）。
3. 生成器加 `PUBLIC_DROP_KEYS` 并重跑（验证：`claimDetail` 计数 0、字段数 27–29、哈希 24 值与旧值逐条相等、内置自检命中 0）。
4. 改 3 个测试文件（验证：`npx vitest run src/knowledge src/pages/peptide-catalog` 全绿）。
5. 改规则文档与 `_meta` 措辞（验证：i18n-key-guard 通过，scope 断言同步后仍绿）。
6. 跑五道门禁 typecheck / test / lint / ui:guard / i18n:guard（验证：均 exit 0，ui-guard 违规不高于基线）。
7. 三语 + 390px 目检 LP-01/LP-13/LP-18（验证：无横向滚动、空标题、重复句，en/de 的 dt 无 CJK）。

## 取舍建议

- **方案 A（推荐）**：数据收紧 + UI 归并一次到位；重复句不可能回归，payload 减 40.6 KB。成本：生成器 3 行、3 个测试、1 份文档。
- **方案 B（保守，同 `peptide-catalog-detail-spec.md` 现取）**：只改 UI、数据不动。当天可上，但重复句仍在数据里，任何新取键都会再暴露。
- **节奏**：先 B 止血，再 A 收口；A 完成前禁止新增 `claimDetail` 渲染点。
- **不要反选**：删双清单留 `claimDetail`，丢列表语义与 LP-18/23「只有禁写」结构，是倒退。
- **差异点**：`marker` 三处同题。建议删 `releaseMarker`、留 fact 短值与 `processNotes.marker` 依据；若设计组定「事实组删 marker」，则后者为唯一承载。
- **同类条目**：`getRelatedCatalogItems` 现算，无数据键，属文案问题。
