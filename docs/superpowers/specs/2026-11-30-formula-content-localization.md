# 配方内容多语言本地化 Spec（方案 B 翻译表）

- 状态：待用户审批
- 日期：2026-11-30
- 关联拍板：cn+en+de / ai_recommendations 方解 + 逐味 role + description/SOP 全做 / 术语表辅助审校

## 1. 目标

对配方表 `formulas` 的中文内容字段建立三语（zh-CN / en-US / de-DE）本地化，使 en/de 用户在配方详情页看到本地化内容，而非降级为中文。不动现有 schema 语义，不引入 on-the-fly MT 质量风险。

## 2. 数据前提（已勘察）

- 平台已有 `name_cn`/`name_en` 双列约定（food_material/terminology/peptide_* 51 处）。
- `terminology` 表 1099 术语，1081 有 `term_en`（98% 覆盖）；君臣佐使 role 已在表内（君药 sovereign drug / 臣药 ministerial drug / 佐药 assistant drug / 使药 envoy drug）。
- `formulas` 内容字段分两种形态：
  - 标量：description / processing_method(SOP) / dosage / storage_conditions / review_notes
  - JSON：composition(peptides/ingredients/process_steps) / ai_recommendations(scores/mechanism/constitution/rag_evidence) / safety_check / synergy_analysis
- `ai_recommendations.mechanism` 是方解主体（explanation/constitution/synergy/mechanisms[].note/disclaimer）。

## 3. 架构：翻译表（方案 B）

### 3.1 表 `translations`

| 列 | 类型 | 说明 |
|---|---|---|
| id | BigInteger PK | |
| entity | String(50) index | 寻址实体类型，如 `formulas` |
| entity_id | BigInteger index | 寻址实体 ID，如 1746 |
| locale | String(10) index | `en-US` / `de-DE`（中文为源，不存） |
| field_path | String(200) index | 寻址字段，标量用列名；JSON 用点路径（如 `ai_recommendations.mechanism.explanation`、`composition.ingredients[].role`） |
| value | Text | 本地化文本 |
| is_assisted | Boolean | true=MT 生成待审校，false=人工确认 |
| term_confidence | Float nullable | 复用 terminology 匹配置信度 |
| created_at / updated_at | | |

唯一约束：`(entity, entity_id, locale, field_path)`。

中文（zh-CN）为源语言不存翻译行；en-US / de-DE 各存一行。

### 3.2 寻址约定

- 标量字段：`field_path = 'description'` / `'processing_method'`
- JSON 标量键：`field_path = 'ai_recommendations.mechanism.explanation'`
- JSON 数组元素：`field_path = 'ai_recommendations.mechanism.mechanisms[0].note'`（按下标）
- composition 逐味 role：`composition.ingredients[2].role`、`composition.process_steps[0].description`

数组按**下标**寻址——回填后源数组顺序不得变更，否则需重算路径。此约定写入读取端 adapter 注释。

## 4. 字段范围（已拍板，全做）

- `description`（标量）
- `processing_method`（SOP，标量）
- `ai_recommendations.mechanism.*`（方解主体：explanation/constitution/synergy/mechanisms[]/disclaimer）
- `composition.ingredients[].role`（逐味 role）
- `composition.process_steps[].description`（制作步骤）

不在首期：逐味逐字段的逐 compounds/targets 翻译（科学名词，MT 质量风险高，待术语表补齐后再议）。

## 5. 执行阶段

| 阶段 | 内容 | 产出 |
|---|---|---|
| **P1 schema + migration** | 建 `translations` 表 DDL + SQLAlchemy model + Alembic migration（ADR-007） | migration 文件 |
| **P2 术语映射** | assess terminology 对方解/role 术语覆盖；建 术语→译文 辅助映射 | 术语映射表 |
| **P3 读取端富化** | 六边形 adapter：配方 serializer 读取时按 locale JOIN translations，缺失行诚实降级中文 | 富化 serializer |
| **P4 pilot 回填 1746** | 首方 1746 三语回填（en/de），逐味 role 走术语映射，方解/SOP 走术语表辅助+待审校 | 1746 三语数据 |
| **P5 审校** | is_assisted=true 行人工/审校确认 | 审校记录 |
| **P6 全量推广** | pilot 验证后推广全配方 | — |

## 6. 质量约束

- 术语表辅助审校，不接受纯 MT 上线（你 QA 已踩德文术语错译红线）。
- 方解长文本：术语映射保证专业词准确，整体译文 is_assisted=true 待审校。
- 逐味 role：优先复用 terminology 的 君药/臣药/佐药/使药 标准译名。
- 缺失行诚实降级中文（不臆造空译文），与 frontend i18n 降级约定一致。

## 7. 待确认

- P4 pilot 是否仅 1746，还是含少量多形态配方（纯标量/纯 JSON/混合）以验证 adapter 全路径？
- 逐味 role 标准译名是否锁定 terminology 现有 4 条（sovereign/ministerial/assistant/envoy drug），还是引入更细分级？
