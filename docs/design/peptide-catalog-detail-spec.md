# 食源活性多肽详情页 · 前端设计规范

> **章节划分与去重裁决以 `peptide-dictionary-ia-spec-v1.md` 为准。** 本文档保留版式、组件、响应式、无障碍的细节规范；其中「13 个同权区块压成 5 个 h2 章节 + 9 个 h3 区块」经 lead 调整为 **5 章 10 块**（注册路径独立成块），第 1 节表格里「法规与定位」归入「可标边界」章的分组亦已改并入 05 章。
> 另更正：`claimDetail` 与 claimWritable/claimForbidden 并非「24/24 逐字一致」，而是 22/24 为拼接关系。

> 依据：详情页、词典区块、Shell/FieldGroup/FieldValue、catalog.css、peptide-catalog.json（24 条实测）、脱敏规则。数据原文不改写、不编造；门禁全过。

## 1. 版式规范

**结论：13 个同权区块压成 5 个 h2 章节 + 9 个 h3 区块；主栏单一纵轴，右栏只放「事实 + 目录 + 同类」。**

- 分工：主栏承载正文；右栏放关键事实卡、页内锚点目录、同类条目；免责声明留页脚。
- 层级：h1 全局唯一（hero 条目名），h2 章节，h3 区块。

| 章节 h2 | 区块 h3 | 数据来源 |
|:--|:--|:--|
| 本篇要点 | 一句话结论 / 边界说明 | definition、claimNote |
| 作用与证据 | 作用与证据等级（表）/ 人体证据评述 | actions、evidenceQuality、evidenceRaw |
| 可标边界 | 可写与禁写 / 法规与定位 | claimWritable、claimForbidden、compliance |
| 工艺与质量 | 莱茵工艺 / 工艺与检测要点 / 质量与放行 | process、processNotes、quality |
| 安全与合规 | 安全性与注意事项 / 合规与宣称 | allergenLabel、additives、stability、compliance 字段组 |

- 间距：章节 32px、区块 20px、行 10px；标题上方留白大于下方（24/10），标题归属下一块。
- 形态选择：≥2 列且 ≥3 行用表格；标签-值一一对应用定义列表（CatalogFieldGroup）；同质短句无第二维用清单；单段 >120 字用长段落。
- 病根：`.catalog-group__title` 与 `.catalog-dict__subtitle` 同为 1.375rem，h2 与 h3 视觉无差。

## 2. 组件规范

**结论：现有 4 个组件覆盖 85%，需新增 3 个、扩参 1 个；不得新增数据键。**

- 复用：`CatalogDetailShell`（不改）、`CatalogFieldGroup`（扩参）、`CatalogFieldValue`、`Badge`（已支持 variant/lang）。
- `CatalogFieldGroup` 新增可选 props：`id?: string`（锚点，写 aria-labelledby）、`headingLevel?: 2 | 3`（默认 2，章节内传 3）。向后兼容中药材页。
- 新增 `CatalogSection`：章节容器，渲染 h2、`id`、序号，`aria-labelledby` 指向标题。
  ```ts
  interface CatalogSectionProps {
    id: string;        // 锚点 ID，同时用于 aria-labelledby
    title: string;     // 已本地化章节标题
    index?: number;    // 1..5 章节序号，用于视觉降权
    children: ReactNode;
  }
  ```
- 新增 `CatalogToc`：`<nav><ol>`，当前区块 `aria-current="location"`；≤1024px 折叠为 `<details>`。
  ```ts
  interface CatalogTocProps {
    title: string;                              // 「本页目录」
    items: { id: string; label: string }[];     // label 为已本地化标题
  }
  ```
- 新增 `CatalogProse`：长文本统一排版，替代散落的 lead/body/note 三套类。
  ```ts
  interface CatalogProseProps {
    variant?: 'lead' | 'body' | 'note'; // 18px/1.75、15px/1.8、14px 弱化
    lang?: string;                      // 数据原文传 'zh-CN'
    children: ReactNode;
  }
  ```
- 去重靠页面层不渲染，不删数据：`claimDetail` 与 claimWritable/claimForbidden 24/24 逐字一致。

## 3. 视觉权重排序

**结论：h2 降权 + 编号 + 细线承担层级，h3 保持，h1 是唯一重元素。**

| 元素 | 权重 | 实现 |
|:--|:--|:--|
| h1 条目名 | 重 | 2rem/600，仅 hero |
| 右栏事实卡 | 重 | h4 + 边框底 |
| h2 章节 | 中 | 1.125rem/600 + 序号 01–05 + 底部 1px 线 |
| h3 区块 | 中 | 1.125rem/600，无分隔线 |
| 表格 | 中 | 行分隔线，表头 0.75rem 弱色 |
| dt 标签 / 正文 / 提示 | 轻 | 0.875rem/600、0.9375rem/1.7、0.75rem 弱色 |

- 降权三件套：编号（`font-variant-numeric: tabular-nums`）、h2 缩小加线、常驻锚点导航。
- 视觉分隔：章节间 32px + 顶部细线；区块间 20px；字段间 dt/dd 行线。
- 禁止：13 个 h2 并列、每块一张 1.375rem 卡片（现状）。

## 4. 响应式（390px）

**结论：一列优先、表格横滚、长词可断、目录折叠。**

- ≤1024px：右栏置底，但关键事实卡必须移到正文之前（DOM 顺序或 `order`）。
- ≤767px：字段组改单列（dt 上 dd 下），标签不再占 168px 固定列。
- 表格：外层 `overflow-x:auto`，表格设 `min-width`；长文本列禁 `nowrap`；首列 `th[scope=row]` 可 sticky-left。
- 清单：可写/禁写并排仅 ≥1024px；窄屏堆叠，保留 20px 悬挂缩进。
- 长段落：`overflow-wrap:anywhere`（防德语 `Registrierungsweg` 撑破），禁 `break-all`。
- 目录：窄屏折叠；锚点目标加 `scroll-margin-top: 80px` 避吸顶导航。

## 5. 无障碍

**结论：表格 caption + scope 统一，数据原文恒 `lang="zh-CN"`，锚点必须有焦点落点。**

- 层级：h1→h2→h3 不跳级；右栏整块用 `<aside aria-labelledby>`，标题 h2，与主栏章节平级。
- table：统一 `<caption class="sr-only">`，删除 `aria-label`（现 actions 用 caption、productLine 用 aria-label，不一致）。
- th scope：列头 `scope="col"`，行头 `scope="row"`；productLine 首列现为 `td`，应改 `th`。
- lang：所有数据原文恒 `lang="zh-CN"`；en/de 界面标题不标；hero 显示英文名时不标（现状正确）。
- 锚点：目标加 `tabindex="-1"`，跳转后焦点落到目标容器。
- 缺口：h3 与字段组标题均无 id，TOC 无法实现。

## 6. 文案规范

**结论：标题统一「名词短语、无句号」，zh ≤8 字 / en ≤28 字符 / de ≤32 字符。**

- 中文 4–8 字（「主要作用与证据等级」8 字偏长，可改「作用与证据」）；英文 ≤28 字符（现 `Reported effects and evidence level` 35 字符超限）；德文 ≤32 字符（`Beschriebene Wirkungen und Evidenzstufe` 超限）。三语键集必须同构（parity 测试会校验）。
- 表头：名词、无标点、≤6 字（作用/已知内容/阶段；项目/定义/标注）。
- 空值：统一「—」不带空格；字段组空值整行不渲染，不得出现空 `<td>` 或 `N/A`。
- 数据原文不译、不改写、不改标点，恒标 zh-CN。
- 新增键：`tocTitle`、`sectionOverview`…`sectionSafety`，三语同步。

## 7. 当前实现不专业的地方

| 问题 | 改法 | 严重度 |
|:--|:--|:--|
| 13 个 h2 同字号并列，无层级 | 5 h2 + 9 h3，h2 降权加序号 | 高 |
| `claimDetail` 与可标边界三处同文（24/24 逐字） | 详情页不渲染 `claimDetail`，由双清单承载 | 高 |
| 过敏原在 `allergenLabel` 与安全区块双份 | 安全区块只留 additives + stability，删 allergenLabel 行 | 高 |
| `marker`（事实组）与 `processNotes.marker` 重复 | 事实组删 marker，归「工艺与检测要点」 | 高 |
| evidenceRaw / evidenceDesign / evidenceQuality 三段同题 | Raw 压成 Badge 档位，Design 与 Quality 合并评述 | 中 |
| 无锚点、无页内目录，只能线性滚 | 新增 CatalogToc + 区块 id | 中 |
| 右栏 DOM 在主栏之后，移动端事实卡沉底 | 调整 DOM 顺序或 `order` | 中 |
| 表格语义不一致：caption / aria-label / 首列 td | 统一 sr-only caption + th scope=row | 中 |
| 词典区块未标 lang，读屏用界面语言读中文 | CatalogProse 或 section 统一 zh-CN | 中 |
| `economics` 24 条中 20 条为空，仅靠过滤隐藏 | 保持过滤，提示并入组级 note | 低 |
| 「同上」脚注只解释 LP-01，无链接 | 脚注加 LP-01 链接 | 低 |
| h1 复用 h2 字号，与章节差距过小 | h1 加字重/字距区分，移动端 1.75rem | 低 |
| CSS 硬值 28px / 999px 散落 | 换 `--space-apple-xl` / `--radius-full` | 低 |
| 德语长词可能溢出 390px | 区块标题与正文加 `overflow-wrap:anywhere` | 低 |
