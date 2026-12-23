# 首页「黄芪案例 · Orbit 14」设计稿 v6

> **v6 替代 v5。** v5 的已核验数据层不变（黄芪 → 4 小分子 + 黄芪多糖 × 牛骨胶原肽 联用协同）；v6 把图上“同一时刻只有 1 条 glint”的节奏升级为**全图运动系统**：4 条弧 glint 重叠窗口 + 3 条轨道环流光 + 42 底网呼吸 + reticle 微闪 + 锚点 halo 脉冲 + APS→BBCP 联用流与扇线呼吸。全部仍是纯 CSS 动画，不增 JS 计时器、不触发布局。
> 状态：**已落入生产首页源码**（2026-12-23）；生产实现 = hero 右栏 `OrvitVisual` + `huangqiCaseRelations.ts` + 真实 CSS 轨迹 + i18n 标签。

![生产首页当前图版：黄芪 → 4 小分子化合物 + 黄芪多糖 × 牛骨胶原肽 联用协同（文献核验）](<D:/RMFOODFP/home-relation-1440.png>)

关系数据与证据边界：[huangqi-compound-peptide-relations.md](<D:/RMFOODFP/docs/plans/huangqi-compound-peptide-relations.md>)。独立动效原型仍保留：[home-orbit-live-demo.html](<D:/RMFOODFP/home-orbit-live-demo.html>)。

---

## 1. 数据闸门：哪些已经进图，哪些必须等

**已核验、当前允许进图**（`GET /api/v1/databases/cross-search?herb_name=黄芪`，`data_source: "database"`）：

- 黄芪（Astragalus membranaceus）→ 4 化合物：

| 中文显示名 | 接口原名（title 保留） | OB | DL | 关联靶点数 |
|:--|:--|--:|--:|--:|
| 黄芪甲苷 IV | Astragaloside IV | 2.03 | 0.68 | 25 |
| 毛蕊异黄酮 | Calycosin | 4.92 | 0.24 | 18 |
| 芒柄花素 | Formononetin | 4.31 | 0.22 | 22 |
| 黄芪甲苷 I | Astragaloside I | 1.76 | 0.65 | 19 |

**现已进图的文献核验关系：** 黄芪多糖（APS） × 牛骨胶原肽（BBCP） · `combination_synergy`（联用协同，不是直接结合） · 证据等级 `peer_reviewed_research_article`（摘要级） · *Food & Function* 2026;17(4):2003–2017 · DOI 10.1039/d5fo05131b。完整字段、作者与排除清单见 [huangqi-compound-peptide-relations.md](<D:/RMFOODFP/docs/plans/huangqi-compound-peptide-relations.md>)。

**仍未进图的候选/合成肽：**

- 后端 `cross-search` 还返回了 1 条 `related_peptides: Hyp-Gly`（来源 `Collagen`，`Bos taurus / fish`，活性 `Pro-collagen synthesis`，MW 188.08，`relevance_score: 1`）。
- 已读后台实现：该肽是按“可食来源关键词 + 药材功效关键词”得到的**药材级相关性**，**不是化合物—肽结合关系**，也没有一对一的化合物→肽映射。因此当前图**仍不画 Hyp-Gly 节点、不画候选虚线、不把它标成“食源活性多肽”**。
- Astragaloside IV 的 pPB / cardiac-targeting / Timovial–Epivial 文献属于**合成肽递送/载药体系**，不是食源活性多肽，故不收入；PEPTIDE_TARGET_PATHS 的 Pga→Tnf / VppY→NFKB1 无逐条引文，DB 的 Pga 还只是 `synthetic_unverified`，亦不收入。
- 4 个小分子化合物的化合物—食源肽关系仍待带引用的核验记录；数据侧需要的最小字段（`compound_id/name`、`peptide_id/sequence/name`、`relation_type`、`evidence_level`、`source`、`reference`、`evidence_note`、`confidence`）已固化为 `CaseRelation`。

---

## 2. 当前视觉（只画已核验部分）

- 母版仍是 `generate-mcp-art.mjs` 的 Orbit 14：14 外环 / 7 内环 / 42 底网 / 3 高亮弧 / 直径 / 4 reticle / 4 条轨道全部保留；首页 crop 1040×860、品牌绿/紫令牌、非缩放线重。
- **案例层当前：**
  - 黄芪复用左侧绿色锚点（绿色实心 + 双环 + 虚线环），HTML 标签 `黄芪 / 药材 · 4 化合物`；
  - 4 个小分子化合物节点在母版内呈扇形列（本地坐标 `(500,300) (538,372) (538,455) (500,527)`），各自 HTML 名标签在节点下方；
  - 黄芪 → 4 小分子化合物：绿色实线（1.25px/.92）+ 3.2px 白色 casing 切出光槽；
  - 黄芪 → 黄芪多糖 (APS)（本地约 `(600,250)`）：同款绿色组成线；
  - **APS → 牛骨胶原肽 (BBCP)**（BBCP 落在母版右上紫色锚点）：品牌绿→紫渐变联用协同线 + 白色 casing；线旁标签 `联用协同 · 文献`（≤640 隐藏）；
  - 图例两条：`—— 组成（黄芪 → 化合物 / 多糖）`、`—— 联用协同（文献研究）`；
  - 图注：**“黄芪案例 · 4 化合物 + 黄芪多糖 × 牛骨胶原肽；联用协同（文献）· 研究网络示意”**；图下文献行含来源、卷期页与 DOI 链接。
- **未画的：** Hyp-Gly、任何候选肽边、合成靶向肽（pPB 等）、“候选”图例。旧 9 节点三栏图退出首屏；真实数据仍由 hero 证据条与下方「据」节承载。
- 文献行会随图例增高约 20–30px；首页落位仍为 hero 右栏、620px 宽，1440 下右侧出血 30px；左栏标题/双 CTA/证据条不动。整图 `aria-hidden`，图注/HTML 标签/图例/文献行承担可读语义。

---

## 3. 化合物名：翻译体系（i18n）适配

图中所有 **SVG 内无文字**；化合物名、案例名、图注、图例全部是 HTML 文本，走语言切换：

| 键 / 内容 | 中文 | EN | DE |
|:--|:--|:--|:--|
| 图注 | 黄芪案例 · 4 化合物 · 组成关系；研究网络示意（非实际数据） | Astragalus case · 4 compounds · composition; research-network schematic (illustrative, not measured data) | Astragalus-Fall · 4 Wirkstoffe · Zusammensetzung; Forschungsnetz-Schema (schematisch, keine Realdaten) |
| 黄芪 | 黄芪 | Astragalus | Astragalus |
| 药材副标 | 药材 · 4 化合物 | Herb · 4 compounds | Heilpflanze · 4 Wirkstoffe |
| 4 化合物名 | 黄芪甲苷 IV / 毛蕊异黄酮 / 芒柄花素 / 黄芪甲苷 I | Astragaloside IV / Calycosin / Formononetin / Astragaloside I | Astragaloside IV / Calycosin / Formononetin / Astragaloside I |
| 图例 | 组成（黄芪 → 化合物） | Composition (Astragalus → compounds) | Zusammensetzung (Astragalus → Wirkstoffe) |

- 动效原型 `home-orbit-live-demo.html` 已实现 **中 / EN / DE 切换**；英文态显示 `Astragalus / Astragaloside IV / Calycosin / Formononetin / Astragaloside I`，切换后版式不破。
- `title` / 悬停层始终使用接口原名 + OB/DL（不翻译），中文名只作展示层；API 原名与参数留在数据 fixture。 
- 落源码时在 `zh-CN / en-US / de-DE` 的 `pages/home/hero` 下新增 `case.*` 键（caption、herbName、herbSub、compound1–4、legendComposition）；不得把中文写进 SVG 或组件常量。已按此落地，三语齐全。

---

## 4. 全图运动系统（v6，已实现）

- 当前生产页为准（本地 `/`）；旧 [home-orbit-live-demo.html](<D:/RMFOODFP/home-orbit-live-demo.html>) 只保留 v4 的三轨校样，不再代表当前节奏。
- 目的：Explanation（解释整个研究网络与联用关系在流动）。这是 rare/first-time 的首屏旗舰图，不是高频操作控件；支持 reduced-motion。
- **4 条弧 glint**：warm / triad / teal / dia（直径 8→1）。每条 3 层白芯（dash 52/84/120、线宽 1.7/1.35/1.05px、不透明度 .95/.48/.20）。各轨用不同周期与错开延迟（warm 12s/1.2s，triad 14s/3.8s，teal 16s/6.2s，dia 18s/8.4s），活跃窗 38%/34%/30%/28%，多段重叠，图上常同时有 2 条以上白芯在弧上走。
- **3 条轨道环流光**：主环 r=352 白色 70 单位 dash（26s）、外环 r=370 品牌绿 36 单位（32s，反向）、内环 r=221.5 品牌紫 42 单位（20s）；`stroke-dashoffset` 位移量取周长整数（2211.7 / 2324.8 / 1391.7），无缝循环。全时在环上走，任何时刻图上都不止一条运动线。
- **42 底网呼吸**：按 hop=1/3/5 分 3 组，组透明度在 .62↔1 间呼吸（9s/11s/13s，错开 0/1/2s），不逐边动画，避免视觉噪点。
- **锚点与 reticle**：黄芪 (herb)、BBCP (peptide)、APS、中央节点各有一层 halo 脉冲（5.4–7s，不透明度 0→.38→0）；4 组 reticle/lead 12s 均匀呼吸。
- **案例层**：扇线组（黄芪→4 化合物 + APS）7s 透明度 .7↔1；APS→BBCP 渐变边 5.2s 呼吸 .68↔1；边上一道白色 20 单位流粒每 5.6s 从 APS 滑向 BBCP（dash 20 / gap 480，延迟 1.8s）。
- **属性与曲线**：路径位移用 `stroke-dashoffset`（线性、恒定速，专业轨道感）；透明度呼吸用 `opacity` + 既有 `var(--ease-in-out)` 令牌；不改 width/height/top/left，无 JS 计时器、无 Canvas、无新请求。文字标签/图例/文献行全部静止。
- **减弱动效** `prefers-reduced-motion: reduce`：弧 glint、环流光、案例流粒、halo 脉冲 `display:none`；软边、reticle、扇线与联用边取消动画并设为满不透明度，保留静态底图与静态关系。

---

## 5. 生产落地状态（2026-12-23）

已落地：
- `HomePage.tsx`：hero 图注改为 `pages.home.hero.case.caption`，`<MoleculeVisual />` 替换为 `<OrvitVisual />`，新增 `hero-orbit.css` 导入。
- 新增 `hero/OrvitVisual.tsx`：JSX 内联母版 Orbit 14（1040×860 crop）+ case overlay（黄芪 → 4 小分子 + 黄芪多糖；APS → BBCP 联用协同）+ HTML i18n 标签/图例/文献行；SVG 内无文字。
- 新增 `hero/huangqiCaseRelations.ts`：文献核验关系数据（APS × BBCP；关系类型、证据等级、来源、DOI 引用、证据句）；**唯一记录**，不包含候选边。
- 新增 `hero/hero-orbit.css`：品牌令牌、620px 右出血布局、三语标签样式、APS/BBCP 标签与联用协同图例/文献行、真实 CSS 轨迹动画（3 条 glint，24s）、≤1420 响应式、reduced-motion。
- `zh-CN / en-US / de-DE` 的 `pages/home/hero/case.*` 已加键（caption / herbName / herbSub / compound1–4 / apsLabel / peptideName / peptideSub / legendComposition / legendSynergy / synergyTag / evidanceLabel）。
- 验证：`home-css-guards` 5 项 + `homeKeyRegistration` 4 项通过；`i18n-key-guard` OK；生产首页 1440 / 1280 / 390 三档截图通过；动效在真实页内 `animation-play-state: running`、`stroke-dashoffset` 实测在变化（非静帧）。

仍等待的只剩 **4 个 cross-search 小分子化合物的化合物—食源肽关系**（带引用的核验记录）；当前图上没有候选边、没有 Hyp-Gly。另 1 条已核验记录为 黄芪多糖 × 牛骨胶原肽 联用协同（DOI 10.1039/d5fo05131b），已进图。

团队分工：数据闸门（接口/后台口径核对）· i18n/UI（三语键与标签）· 动效（真实 CSS 轨迹与降级）· 前端整合（生产组件、内联 SVG、响应式与回归）。
