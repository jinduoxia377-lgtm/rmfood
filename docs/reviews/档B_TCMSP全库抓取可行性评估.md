# 档B 可行性评估：尊重式限速抓取 TCMSP compound→target→disease 边到全库

> 评估日期：2026-11-12 ｜ 评估人：mcp-research
> 任务：只评估档B（全库/更多药食同源药材的 TCMSP 关联边采集）是否实际可行，交用户拍板。**未启动全量抓取、未写 DB/边表、未导入数据**——仅做端点可访问性探测 + 读源码，最多触及 1–2 个药材级请求。

---

## 一、可行性判定先行

### ❌ 档B（按 2023 版 TCMSP-Spider 方案批量程序化抓取）—— 不可行
**决定性实测**：TCMSP 已改版为**客户端渲染 + 数据经登录态接口加载**，旧爬虫依赖的"token + 页内嵌 grid JSON"已彻底失效。批量 HTTP 抓取无数据可取。

### ⚠️ 残余路径 = "重工程/不可规模化"，不构成务实的档B
- 要拿 TCMSP 关联边只剩两条路：① 无头浏览器自动化（渲染 JS + 过登录 + 抗反爬）② TCMSP-Exporter 油猴脚本（**需人工在登录浏览器里逐个点导出**）。两者都**不是"尊重式限速批量抓取"**能覆盖的形态。
- 故档B 实质不可行；建议改走**档C（SymMap）**或**人工小样（top-N）**。

---

## 二、可访问性实测（🟢实测，非推测）

### 2.1 TCMSP-Spider 的抓取机制（读源码确认）
- 端点：`https://www.tcmsp-e.com/tcmspsearch.php`
- 流程：GET 取 `SearchForm` 里的 CSRF `token` → `?qr={药材英文名}&qsr=herb_en_name&token=` 取单味整页 → 页内 `<script>` 变量嵌 3 个 grid：`grid`=成分、**`grid2`=compound→target 边**、**`grid3`=target→disease 边**。
- `search_save_herbs.py` **遍历 herb_list.txt，原生支持多药材**（非硬编码 Mahuang）。
- **⚠️ 仓库已归档**：作者明示 2023 停维护、"不再适配 TCMSP 新版页面/接口变化"，迁移到 TCMSP-Exporter（油猴脚本）。

### 2.2 端点实测（决定性）
| 探测 | 结果 |
|------|------|
| `tcmspsearch.php` | 返回 **37226 字节**，`token` **NOT FOUND** |
| `browse.php?qc=herbs` | 返回 **同款 37226 字节**，**无嵌入数据** |
| 数据特征检查 | 无 `MOL0` / `TAR0` / `herb_en_name` / `Glycyrrhiza` / `molecule_name` / `tcmspsearch` |
| 资源/接口 | **无任何 .php / api / fetch / axios / XHR / baseURL 引用** |

**结论**：这些端点现在返回的是**静态落地页/空壳**（含 base64 logo、站点 header），**不含任何关联边数据，也不含可复用的 token**。旧爬虫的抓取前提（服务端渲染的 grid JSON + 表单 token）**已不存在**。**因此"抓第 2 味药验证"在 HTTP 层无法完成——不是限速问题，是端点根本不返数据。**

> 注：37226 字节页面无 `<div id=app>`、无 `__NUXT/__NEXT`、无任何 JS 资源引用——它更像一个**精简落地页**（真实应用可能在前端框架里、按 UA/登录态另行下发，或需真实浏览器渲染才注入数据）。无论哪种，**纯 HTTP 程序化批量抓取都拿不到数据**。

### 2.3 为什么当年能抓、现在不能
2023 年 TCMSP 是服务端渲染，`tcmspsearch.php` 直接把 compound→target(grid2)/target→disease(grid3) 以 JSON 嵌在 HTML 里，token 也在表单里。**现已被前端化改造，数据改为运行时经（很可能需登录的）接口加载。** 这正是作者归档的原因。

---

## 三、速率限制 + ToS 合规

- **公开速率限制**：TCMSP **无公开的速率限制文档/API 配额**。因已无可用批量端点，"合理节奏"无从落地。
- **ToS / 署名**：TCMSP 官网未见明确的批量抓取授权条款；学术惯例是引用 TCMSP 论文（Ru et al., *J Cheminform* 2014）并在成果中注明数据来源。**但"引用允许"≠"允许规模化自动抓取"**——尤其当前数据藏在登录态接口后，绕过登录态批量取数存在 ToS/法律灰色风险。
- **规模估算（即便端点可用）**：
  - 全库 13729 化合物逐个取边，按尊重式 1 req/2s ≈ **7.6 小时纯请求时间**（不含登录/渲染/重试/反爬）。
  - 药食同源 107 药材，按每味 1 次整页请求 ≈ **几分钟**（但前提是端点返数据——当前不返）。
  - **耗时不是主要障碍；端点不返数据才是。**

---

## 四、覆盖范围建议

| 范围 | 化合物/药材量 | 务实性 | 建议 |
|------|--------------|--------|------|
| 全库 13729 化合物 | 13729 | ❌ 需对抗登录+渲染+反爬，工程量大、风险高、耗时不经济 | 不建议 |
| **药食同源优先（107 个 is_food_homology）** | 107 药材 | ⚠️ 数量务实，**但仍受"端点不返数据"阻断** | 范围正确，但需先解决可访问性 |
| top-N 药材（人工 Exporter 导出） | 5–20 | ✅ 可用 TCMSP-Exporter 人工登录导出，忠实、可溯源 | **短期唯一可行的 TCMSP 增量路径** |

**建议**：范围定为**药食同源优先**（对齐平台食源性定位），但**获取手段降级为"人工 Exporter 导出 top-N 药材"**，而非批量爬虫。

---

## 五、若坚持 TCMSP：残余的具体方案（有条件、不推荐作为主路线）

- **手段**：无头浏览器（Playwright/Selenium）加载 tcmsp-e.com，**需有效登录凭证**（用户注册账号），导航到每味药材的"Targets/Diseases"标签，等待 JS 渲染后抓取 grid2/grid3；尊重式限速（每味间隔数秒、加随机抖动）。
- **合规标注**：逐边 `evidence_source='TCMSP'`、`confidence`=SVM/RF 归一化；对外严格"计算预测关联，非临床验证"。
- **增量导入**：复用档A 已跑通的导入 + get_compound_diseases 工具链路（HTTP 29/stdio 18 已验证）。
- **风险与缓解**：
  - **登录墙/凭证**：需用户提供并维护 TCMSP 账号；凭证失效即中断。
  - **反爬/封 IP**：无头浏览器易被检测；需降速+抖动+可能代理，成本高。
  - **改版脆弱**：前端选择器/接口一变即崩（Spider 已因此归档）。
  - **数据质量**：TCMSP 关联是 SVM/RF 预测，非验证，须如实标注。
- **判定**：技术上"有条件可行"，但**工程成本、脆弱性、ToS 灰色、登录依赖**叠加，**不推荐作为全库采集主路线**。

---

## 六、推荐替代：档C（SymMap）更务实

- **本地已有 SymMap 维度表**（ingredients 26035 / targets 20965 / diseases 14086，含 `TCMSP_id` 跨库锚点）。
- **SymMap 是 plain HTTP、可程序化抓取**：项目内 `backend/scripts/scrape_symmap_function.py` 即抓 `http://www.symmap.org/detail/{symmap_id}`（与早前 Pipeworx 探明"SymMap 为 plain HTTP、form-POST JSON"一致）。
- SymMap 关系自带 **`evidence_tier`**（traditional_use / human_clinical / laboratory / computational_prediction），**合规标注比 TCMSP 的 SVM/RF 更成熟**，直接契合"预测≠疗效"红线。
- **建议**：化合物→靶点→疾病机理边，优先评估**抓 SymMap 关系端点**（ingredient↔target↔disease），把 TCMSP 仅作为 top-N 人工补充。

---

## 七、交用户拍板的决策要点

1. **档B（TCMSP 批量程序化抓取）判定：不可行**——TCMSP 已前端化+登录态化，旧爬虫端点返空壳，纯 HTTP 无数据可取；残余路径（无头浏览器/人工 Exporter）非"尊重式限速批量"形态。
2. **请用户在三条路里选**：
   - **A. TCMSP top-N 人工导出**（5–20 味药食同源，用 TCMSP-Exporter 登录导出，忠实可溯源，短期即可，但覆盖小）；
   - **C. SymMap 关系边采集**（推荐，plain HTTP 可抓、evidence_tier 成熟、对齐平台定位，需新建 SymMap 关系抓取工程）；
   - **B'. TCMSP 无头浏览器全量**（不推荐：登录+反爬+脆弱+ToS 灰色，成本/风险最高）。
3. **P0 不变量（任何路线都要守）**：逐边带 `evidence_source`/`confidence`；预测关联不得当临床疗效；不推断不补全；复用档A 导入+工具链路；导入前后与维度表主键强校验。

---

## 附：本次评估动作边界
- 仅做端点可访问性探测（tcmsp-e.com 首页/browse.php/tcmspsearch.php 各 1–2 次请求）+ 读 TCMSP-Spider 源码。
- **未启动任何批量抓取，未成功抓取第 2 味药（因端点不返数据），未写任何 DB/边表，未导入数据。**
