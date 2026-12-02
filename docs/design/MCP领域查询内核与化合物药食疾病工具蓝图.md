# MCP 领域查询内核 + 化合物/药食-疾病工具 蓝图

> 状态：设计蓝图 **v2（2026-11-11 修订，mcp-architect）**
> 范围：**只设计不改代码**。下一位专家（backend）照此实现。
> 目标：为新增两块最高价值 MCP（化合物 / 药食-疾病）先抽一个**共享领域查询内核**，让 HTTP 与 stdio 两形态薄 adapter 复用，避免再写两遍、藏两份 bug。
> 事实地基：本蓝图所有表字段/行数/关联键连通性均经**只读实测**（information_schema + COUNT + JOIN 探针），非臆测。断点处如实标注。

---

## ⚡ v2 关键修订（务必先读，推翻 v1 的一个核心判断）

**全库表名扫描发现了被遗漏的第三套体系 `rmchm_*`**（前两轮探针只查了 tcm_* / herb_food_*，漏了它）。经端到端实测，**它补上了断链**：

| 断链（v1 判定"不可行"） | v2 实测结论 |
|:--|:--|
| "按疾病查药材 search_herbs_by_disease 暂不可行" | ❌ **v1 判断错误** → ✅ **rmchm_herb_diseases(24251 行) 经 rmchm_id 直接关联药材↔疾病，端到端可查**（487 药材 ↔ 326 疾病，100% 可解析到 rmchm_herbs.name_cn + is_food_homology）。**该工具恢复实现。** |
| TCMSP 体系可做 disease 关联（lead 猜测） | ❌ **纠正**：`tcm_compound_targets=0`、`tcm_target_diseases=0`，TCMSP **只有实体表有数据、关联边全空**，herb→disease 可达 **0**。TCMSP 疾病链**同样断**。 |

**三套体系职责最终划分**：
- **化合物 MCP → TCMSP 体系**（`tcm_compounds` 13728 + `tcm_herb_compounds` 33460，有 ORM，数据最全最规范）。
- **药食-疾病 MCP（含按疾病查药材）→ rmchm 体系**（`rmchm_herb_diseases` 24251 直接关联 + `rmchm_herbs` 726 含性味归经/is_food_homology，**唯一能 herb↔disease 的体系**）。
- **herb_food 体系**（disease→target→compound 通但 herb→compound 断）→ **降级为备选/靶点补充**，不再作为 G3 主数据源（围着重构断裂链无意义）。

> 下文 §A（内核）不变；§B（化合物）微调命名；**§C 被本 §F（rmchm 新规格）取代**；§D 待核实项部分已解答。

---

## 0. 结论先行（TL;DR）

1. **内核放哪**：新建 `app/services/mcp_server/domain/` 包（纯查询函数层，async 纯函数，db session 作首参）。**不**放 `app/domain/`（那是 DDD 领域层，须零外部依赖；而这些查询直接依赖 ORM/裸 SQL，属应用服务层）。
2. **接口形态**：`async def query_xxx(db, *, args...) -> dict | list[dict]`，返回结构化 dict，顶层带 `_source: "db"`；**宁缺毋滥**——查不到返回 `[]` / `{"error": "..."}`，**绝不编造**（沿用 stdio 药理/稳定性工具约定）。
3. **两形态薄适配**：HTTP `handlers.py` 与 stdio `server.py` 都只做「参数提取 → `asyncio.wait_for(内核, DB_TIMEOUT_S)` → 渲染」。参数校验放 **adapter 层**（MCP schema 已约束），内核只做 limit clamp 等轻防御。
4. **务实边界**：**本轮只让化合物/药食-疾病新工具走内核**；已有 22(HTTP)+11(stdio) 工具**不强制迁移**（迁移是后续独立重构，不捆进来扩大风险）。
5. **化合物 MCP**：3 个工具（`get_compound`/`search_compounds`/`search_compounds_by_herb`），走 **tcm 族**——`tcm_herb_compounds`(33460 行) **通**，可做"按药材查活性成分"。
6. **药食-疾病 MCP**：3 个工具（`get_disease_links`/`search_diseases`/`get_target_diseases`），走 **herb_food 族**——`disease→target→compound` **通**（3495 化合物）。
7. **诚实红线（实测发现的断链，必须写进工具 description）**：
   - "按疾病查药材"（`search_herbs_by_disease`）**暂不可行**——`herb_food_herb_compound` **0 行**，herb→compound 断；tcm 族 target/disease 关联**全 0 行**，compound→disease 断。两族都无法从疾病反查药材。**降级方案见 §C4。**

---

## A. 领域查询内核设计

### A1. 放哪 + 模块组织

```
app/services/mcp_server/domain/
├── __init__.py          # 导出公共查询函数（供两形态 adapter import）
├── _common.py           # 共享：source 常量、limit clamp、行→dict 助手、错误约定
├── compounds.py         # 化合物查询（tcm_compounds / tcm_herb_compounds）
└── herb_disease.py      # 药食-疾病查询（herb_food_* 表族，裸 SQL）
```

**为何放 services/mcp_server/domain 而非 app/domain**：
- ADR-004/ADR-001 六边形要求 `app/domain/` 领域层**零外部依赖**。而这些查询直接依赖 SQLAlchemy ORM/裸 SQL（基础设施），属**应用服务层**。
- 放 `services/mcp_server/domain/` 表明它是"MCP 专用的领域查询聚合"，与既有 `services/mcp_server/handlers.py`（HTTP adapter）、`herb_food_query.py`（既有裸 SQL 查询服务，可作参考/部分复用）同层，职责清晰：**MCP 工具的只读数据访问内核**。

### A2. 接口形态

```python
# _common.py
DB_SOURCE = "db"

def clamp_limit(v, default=20, max_=100) -> int: ...
def row_to_dict(row) -> dict: ...   # ORM row → dict（getattr 安全取值）

# compounds.py（示例：按药材查活性成分）
async def search_compounds_by_herb(
    db, *, herb_name_cn: str | None = None, herb_id: int | None = None,
    min_ob: float | None = None, limit: int = 20,
) -> list[dict]:
    """返回 [{compound_id, name, ob_percent, dl_value, logp, tpsa, content_percent, mw, ...}]
    每条顶层带 _source="db"。查不到返回 []。不编造。"""
```

**约定**：
- **async 纯函数**，首参 `db`（AsyncSession），由 adapter 注入（HTTP 经 `Depends(get_db)`，stdio 经 `db.py` 的 `db_session()`）。内核**不自己建 engine/session**。
- **返回纯数据 dict/list[dict]**，顶层/每条带 `_source`。不返回 ORM 对象（解耦 adapter 与 ORM 惰性加载）。
- **错误处理约定（宁缺毋滥）**：
  - 查不到 → 返回 `[]`（列表型）或 `{"error": "未找到...", "_source": "db"}`（单体型）。**不返回编造的占位数值**。
  - DB 异常 → 内核**只抛异常/返回 None 语义**，由 adapter 统一 `asyncio.wait_for(DB_TIMEOUT_S=3.0)` 超时 + try/except 降级成"查询暂不可用"。内核不吞异常、不做 sample 兜底。
- **source 标注**：tcm_compounds 自带 `source` 列（TCMSP 实测 vs model_derived），查询结果原样带出；关联表 content_percent 等标注来源表。

### A3. 两形态如何薄适配

**HTTP（`handlers.py`）新增 handler**：
```python
async def _search_compounds_by_herb(db, args: Dict) -> List[Dict]:
    from app.services.mcp_server.domain import compounds
    return await compounds.search_compounds_by_herb(
        db,
        herb_name_cn=args.get("herb_name_cn"),
        herb_id=args.get("herb_id"),
        min_ob=args.get("min_ob"),
        limit=clamp_limit(args.get("limit", 20)),
    )
```
- 注册：往 `MCP_TOOL_REGISTRY` 加工具 JSON Schema（input_schema）；`handle_tool_call` 的 handlers dict 加一项映射。
- HTTP adapter 多薄：**只做** args 取值 + 调内核 + 返回（渲染交给 `/api/v1/mcp/tools` 的 JSON 直返，无需 text 渲染）。

**stdio（`server.py` + 新 `tools_domain.py`）**：
```python
# tools_domain.py —— stdio adapter（渲染成 text content）
async def call_tool_domain(name, args, tenant_id):
    try:
        real = await asyncio.wait_for(
            domain.search_compounds_by_herb(db_session(), ...), timeout=DB_TIMEOUT_S)
    except asyncio.TimeoutError:
        real = None
    if real is None:  return {..., "isError": True, "查询暂不可用"}
    if not real:      return {..., "暂无数据（宁缺毋滥）"}
    return {"content": [{"type": "text", "text": _render(real)}]}
```
- 注册：`server.py` 的 `_handle` 里把未命中的 name 转发给 `call_tool_domain`（与既有 `call_tool_pharmaco`/`call_tool_stability` 转发模式一致）；`TOOL_DEFINITIONS` 合并 `TOOL_DEFINITIONS_DOMAIN`。
- stdio adapter 多薄：参数提取 + wait_for 降级 + text 渲染（**渲染只在 stdio 做**，HTTP 走 JSON）。

**参数校验放哪层**：MCP `inputSchema`（required/type）已做第一道；adapter 层做二道（缺参→isError、limit clamp、id/name 二选一）；内核只做防御性 clamp，不重复校验。

### A4. 务实边界（重要）
- **本轮只让化合物/药食-疾病新工具走内核**。已有 22+11 工具**不迁移**——它们迁移是独立重构任务，捆进来会扩大回归风险（尤其 HTTP 版刚修好 FoodMaterial 字段 bug）。
- 内核设计时**预留**后续迁移空间（函数签名稳定、source 约定统一），但不主动改老工具。

---

## B. 化合物 MCP 工具规格（tcm_compounds 13728 行）

**数据事实（实测）**：
- `tcm_compounds` 13728 行。列：`id, name, molecular_formula, molecular_weight, smiles, inchi, ob_percent, dl_value, drug_likeness, bioavailability_score, hba, hbd, logp, tpsa, tcmsp_compound_id, source, created_at, updated_at`。
- `tcm_herb_compounds` **33460 行**（herb_id↔compound_id 多对多 + `content_percent` 含量%），**herb_id 100% 命中 tcm_herbs.id**（33460/33460）→ "按药材查活性成分"**可用**。
- ⚠️ `tcm_compound_targets` / `tcm_target_diseases` **全 0 行** → 化合物**无法关联靶点/疾病**（TCMSP 网络药理的 target/disease 边未导入）。**勿承诺 compound→disease 功能。**

### B1. `get_compound`
- **入参**：`compound_id`(int，与 name 二选一，优先) / `name`(string，精确匹配 tcm_compounds.name)。
- **返回字段**：`compound_id, name, molecular_formula, molecular_weight, smiles, inchi, ob_percent, dl_value, drug_likeness, bioavailability_score, hba, hbd, logp, tpsa, tcmsp_compound_id, source` + 顶层 `_source="db"`。
- **source 标注**：带出 `source` 列原值（TCMSP 实测 / model_derived）；分子描述子（OB%/logP/TPSA）注明"TCMSP 来源"。
- **查询例**：`get_compound {compound_id: 123}` / `get_compound {name: "quercetin"}`。

### B2. `search_compounds`
- **入参**：`query`(string，必填，匹配 name ILIKE / tcmsp_compound_id / molecular_formula)、`min_ob`(float，可选，过滤 OB%≥阈值，网络药理常用)、`limit`(int，默认20，≤100)。
- **返回**：list[dict]，每条 `compound_id, name, molecular_formula, molecular_weight, ob_percent, dl_value, logp, tpsa, source`。
- **source**：同上带 source 列。
- **查询例**：`search_compounds {query: "flavon", min_ob: 30, limit: 20}`。

### B3. `search_compounds_by_herb`（⭐网络药理核心，数据最扎实）
- **入参**：`herb_name_cn`(string，与 herb_id 二选一) / `herb_id`(int，优先，指 tcm_herbs.id)、`min_ob`(float，可选)、`limit`(int，默认30)。
- **返回**：list[dict]，每条 `compound_id, name, ob_percent, dl_value, logp, tpsa, molecular_weight, content_percent(含量%，来自 tcm_herb_compounds), source`，按 ob_percent DESC 排序。
- **JOIN 链**（实测通）：`tcm_herb_compounds hc JOIN tcm_compounds c ON c.id=hc.compound_id`，`WHERE hc.herb_id = :herb_id`；herb_name_cn 需先查 tcm_herbs.id（`WHERE name_cn=:name`）。
- **source**：化合物字段带 source 列；`content_percent` 标注来自 `tcm_herb_compounds`。
- **查询例**：`search_compounds_by_herb {herb_name_cn: "茯苓", min_ob: 30}` → 茯苓的活性成分（TCMSP OB%≥30）。
- ⚠️ **注意**：此处的 herb 是 **tcm_herbs（612，TCMSP 药材）**，非 herb_food_herbs（106 食药物质）。若调用方传的是食药物质名，需先经 §D 的名称桥接。

---

## C. 药食-疾病关联 MCP 工具规格（herb_food_diseases 8319 行）

**数据事实（实测）**：herb_food_* 表族（**无 ORM，裸 SQL text() 查询**，参考既有 `services/herb_food_query.py`）：
- `herb_food_diseases` **8319**：`id, source_id, name_en, name_cn, umls_type, disgenet_type, pubmed_id`。
- `herb_food_targets` 7516：`id, source_id, gene_symbol, protein_name`。
- `herb_food_compounds` 7276：`id, source_id, name_cn, name_en, molecular_formula, smiles`。
- `herb_food_compound_target` **57243**：`compound_id, target_id, evidence_source`。
- `herb_food_target_disease` **58983**：`target_id, disease_id`。
- ✅ **通**：`disease→target→compound`（3495 个不同 compound 可达）。
- ❌ **断**：`herb_food_herb_compound` **0 行** → herb→compound 断，**"按疾病查药材"暂不可行**（见 C4）。
- 证据溯源字段：`pubmed_id`（疾病级）、`evidence_source`（compound-target 级）、`umls_type`/`disgenet_type`（疾病分类）。

### C1. `get_disease_links`
- **入参**：`disease`(string，必填，name_cn 或 name_en，模糊优先精确) / `disease_id`(int，优先)、`limit`(int，默认30)。
- **返回**：`{disease: {id,name_en,name_cn,umls_type,disgenet_type,pubmed_id}, targets:[{target_id,gene_symbol,protein_name}], compound_count, target_count}` + `_source="db"`。
- **JOIN 链**（实测通）：`herb_food_diseases d JOIN herb_food_target_disease td ON td.disease_id=d.id JOIN herb_food_compound_target ct ON ct.target_id=td.target_id`。
- **source**：疾病带 `pubmed_id`（文献溯源）；compound-target 带 `evidence_source`。
- **查询例**：`get_disease_links {disease: "hyperuricemia"}` → 该病的关联靶点+化合物+pubmed 溯源。

### C2. `search_diseases`
- **入参**：`query`(string，必填，name_cn LIKE / name_en ILIKE)、`limit`(int，默认20)。
- **返回**：list[dict] `{disease_id, name_en, name_cn, umls_type, disgenet_type, pubmed_id}`。
- **复用**：既有 `herb_food_query.search_diseases()` 已实现此逻辑，内核可直接调用或照搬其 SQL。
- **查询例**：`search_diseases {query: "高尿酸", limit: 10}`。

### C3. `get_target_diseases`
- **入参**：`target_id`(int) / `gene_symbol`(string，二选一)、`limit`(int，默认30)。
- **返回**：list[dict] `{disease_id, name_en, name_cn, pubmed_id}` —— 该靶点关联的疾病。
- **JOIN**：`herb_food_target_disease td JOIN herb_food_diseases d ON d.id=td.disease_id WHERE td.target_id=:tid`。
- **source**：疾病带 pubmed_id。
- **查询例**：`get_target_diseases {gene_symbol: "XDH"}` → XDH（黄嘌呤氧化酶）靶点关联的疾病（降尿酸机理）。

### C4. ⚠️ `search_herbs_by_disease` —— 暂不可行，降级方案
- **原设想**：按疾病反查关联药材（配方选材核心）。
- **实测阻断**：`herb_food_herb_compound`（herb↔compound）**0 行**，herb_food 族 herb→compound 断；tcm 族 compound→target→disease **全 0 行**。两族都无完整的 disease→…→herb 路径。
- **降级方案（本轮）**：**不实现该工具**，或实现为"经名称桥接的近似版"——`herb_food_herbs`(106 食药物质) 与 `tcm_herbs`(612) 按名称交集仅 **89**，可用 `search_compounds_by_herb(tcm_herb) + get_disease_links` 在应用层拼近似关联，但**证据链不完整、需明确标注"近似/未经靶点验证"**。**建议本轮不做，留待 `herb_food_herb_compound` 数据回填后（见 §D）再实现**，避免给未经证实的药材-疾病关联背书。
- **工具 description 红线**：凡涉疾病关联的工具，须注明"网络药理关联（计算推导），非临床诊断依据"。

---

## D. 数据字段待核实清单（交 backend 实现前核实）

| # | 待核实项 | 影响 | 现有线索 |
|:--|:--|:--|:--|
| D1 | `tcm_compounds.source` 列的**实际取值分布**（TCMSP实测 vs model_derived 各占多少） | 决定 source 标注话术 | 列存在（varchar），默认值待查 |
| D2 | `tcm_herb_compounds.content_percent` **填充率**（多少行非 null） | "按药材查活性成分"是否带含量 | 列存在，行数 33460，填充率未知 |
| D3 | `herb_food_diseases.name_cn` / `pubmed_id` **填充率** | search_diseases/get_disease_links 的中文检索与溯源可用度 | 列存在；既有 search_diseases 已按 name_cn 查 |
| D4 | **`herb_food_herb_compound` 为何 0 行**？是待回填还是废弃表？ | 决定 `search_herbs_by_disease` 能否做（§C4） | **关键阻断**，需数据侧确认 |
| D5 | **tcm 族 `tcm_compound_targets`/`tcm_target_diseases` 为何全 0 行**？TCMSP target/disease 边是否计划导入？ | 决定化合物能否关联靶点/疾病 | **关键阻断** |
| D6 | `tcm_herb_compounds.herb_id` 与 `herb_food_herbs.id` **ID 空间是否一致**（实测 7830 行 name 交集但语义未确认） | 跨族查询正确性 | 需 backend 确认两者是否同一套 herb 主键 |
| D7 | `herb_food_herbs`(106) 是否即"食药物质目录"，`category`/`max_dosage`/`restrictions` 字段质量 | 后续药食物质目录工具 | 列存在（ARRAY/varchar） |

---

## E. 落地顺序建议（给实现者）

1. **先建内核骨架** `domain/__init__.py` + `_common.py`（source 常量、clamp、row_to_dict、错误约定）。
2. **化合物 3 工具先做**（数据最扎实：tcm_herb_compounds 33460 通）——`search_compounds_by_herb` 是明星工具。
3. **药食-疾病 3 工具**（disease→target→compound 通）——复用/照搬 `herb_food_query.py` 裸 SQL。
4. **两形态接线**：HTTP 加 handler+registry；stdio 加 `tools_domain.py`+server 转发（照 pharmaco/stability 模式）。
5. **`search_herbs_by_disease` 暂缓**，等 D4/D5 数据回填。
6. 每个工具：宁缺毋滥降级 + source 标注 + "网络药理关联非诊断依据" 免责。

---

## 附：实测证据（本蓝图依据）
- 表/列/行数：`information_schema.columns` + `COUNT(*)` 探针（只读）。
- 关联键连通性：`JOIN ... COUNT(*)` 探针——tcm_herb_compounds∩tcm_herbs=33460（通）；tcm compound→target=0、target→disease=0（断）；herb_food disease→target→compound=3495 化合物（通）；herb_food_herb_compound=0（断）；名称桥接 tcm∩herb_food herb=89。
- 既有参考实现：`services/herb_food_query.py`（herb_food_* 裸 SQL 查询层，含 search_diseases/rank_herbs_for_disease）、`services/mcp_server/handlers.py`（HTTP adapter）、`app/mcp_server/tools_pharmaco.py`/`tools_stability.py`（stdio 宁缺毋滥 adapter 范例）。
- 全程只读，未改任何业务代码；探针脚本已删。

---

## F. 药食-疾病 MCP 最终规格（v2：改用 rmchm 体系，取代 §C）

> §C（herb_food 方案）**作废**。理由见文首 v2 修订。herb_food 链 herb→compound 断（`herb_food_herb_compound`=0），围着它设计"按疾病查药材"是死路；rmchm 有直接关联。

### F0. rmchm 体系数据事实（实测）
- **`rmchm_herbs` 726 行**（药材主表，**字段最富，含药食同源标记**）：`id, rmchm_id, rmchm_code, name_cn, name_pinyin, name_latin, name_eng, nature_cn(性), meridians_cn(归经), category_cn, use_part(药用部位), alias, function_cn(功能主治), function_en, ob_percent, dl_value, is_food_homology(食药同源 bool), is_toxic(毒性 bool), tcmsp_id, compounds_count, targets_count, diseases_count, data_quality_score, source_versions`。
  - **is_food_homology 分布**：True=**107**（食药同源）/ False=619 → 直接对齐平台"药食同源"定位。
- **`rmchm_herb_diseases` 24251 行**：`id, rmchm_id, disease_name, dis_id, icd9, icd10`。经 `rmchm_id` **100% 可解析**到 rmchm_herbs（24251/24251 JOIN 命中）。**487 药材 ↔ 326 疾病**。
- **`rmchm_herb_compounds` 19020 行**：`rmchm_id, compound_name, mol_id, mw, ob, dl, hdon, hacc, alogp, caco2, bbb, tpsa`（每药材的活性成分，**100% JOIN 命中**）。
- **`rmchm_herb_targets` 21613 行**：`rmchm_id, target_name, tar_id, drugbank_id, kegg`（每药材的靶点，**100% JOIN 命中**）。
- **关联键 = `rmchm_id`（varchar，非自增 id）**，四表（herbs/diseases/compounds/targets）靠它串联 → **每药材的网络药理三元组（化合物/靶点/疾病）齐全**。
- 端到端验证：`disease_name ILIKE '%arrhythm%'` → **白果(is_food_homology=True)** / 白花菜子(False) / 白花蛇舌草…✅
- ⚠️ 注意：`diseases_count/compounds_count/targets_count` 是 rmchm_herbs 上的**冗余计数字段**，部分为 0 或封顶（如土茯苓/炙黄芪 compounds_count=50 或 0），**勿全信**，以实际 JOIN COUNT 为准。

### F1. `search_herbs_by_disease`（⭐⭐ 配方选材核心，v1 判定不可行→v2 恢复）
- **入参**：`disease`(string，必填，匹配 disease_name ILIKE)、`food_homology_only`(bool，可选，**默认 true**——平台聚焦食药同源，只回 is_food_homology=true 的)、`limit`(int，默认20)。
- **返回**：list[dict]，每条 `{herb_rmchm_id, name_cn, name_latin, is_food_homology, is_toxic, nature_cn, meridians_cn, function_cn, disease_name, source:"db"}`，按相关度/药食同源优先排序。
- **JOIN**：`rmchm_herb_diseases d JOIN rmchm_herbs h ON h.rmchm_id=d.rmchm_id WHERE d.disease_name ILIKE :pat`；`food_homology_only=true` 时追加 `AND h.is_food_homology=true`。
- **source**：`"db"`；溯源字段 `rmchm_id`（rmchm 公开库）、`is_food_homology`（国家标准食药物质标记）。
- **查询例**：`search_herbs_by_disease {disease: "hyperuricemia", food_homology_only: true}` → 降尿酸相关食药同源药材（配方选材入口）。
- **免责**：网络药理/文献关联，非临床诊断依据。

### F2. `get_herb_diseases`
- **入参**：`herb_name_cn`(string，与 rmchm_id 二选一) / `rmchm_id`(string，优先)、`limit`(int，默认30)。
- **返回**：`{herb: {name_cn, is_food_homology, is_toxic, nature_cn, meridians_cn, function_cn}, diseases: [{disease_name, dis_id, icd10}], disease_count}` + `_source="db"`。
- **JOIN**：`rmchm_herb_diseases d JOIN rmchm_herbs h ON h.rmchm_id=d.rmchm_id WHERE h.name_cn=:name`（或 `d.rmchm_id=:rid`）。
- **查询例**：`get_herb_diseases {herb_name_cn: "茯苓"}` → 茯苓关联的疾病谱。

### F3. `get_herb_network`（药材网络药理 summary，机理支撑）
- **入参**：`herb_name_cn`(string，与 rmchm_id 二选一) / `rmchm_id`。
- **返回**：`{herb: {name_cn, is_food_homology, ob_percent, dl_value}, compounds_count, targets_count, diseases_count, top_compounds:[{compound_name, ob, dl, tpsa}...前N], targets_sample:[target_name...], diseases_sample:[disease_name...]}` + `_source="db"`。
- **实现**：聚合 `rmchm_herb_compounds` / `rmchm_herb_targets` / `rmchm_herb_diseases`（各按 rmchm_id），count 用实际 JOIN，sample 取 top-N。**不用** rmchm_herbs 的冗余计数字段。
- **查询例**：`get_herb_network {herb_name_cn: "茯苓"}` → 茯苓的化合物/靶点/疾病三元组概览（写方解机理用）。

### F4. rmchm 体系 vs 化合物工具（§B）的分工
- **§B 化合物工具（get_compound/search_compounds/compounds_by_herb）仍走 TCMSP**：`tcm_compounds` 字段最规范（SMILES/InChI/TCMSP ID）、`tcm_herb_compounds` 有 `content_percent` 含量、有 ORM。
- **§F 药食-疾病工具走 rmchm**：唯一能 herb↔disease + 带 is_food_homology。
- **两体系不要混用主键**：TCMSP 用 `tcm_herbs.id`(int) / `tcm_compounds.id`(int)；rmchm 用 `rmchm_id`(varchar)。工具 description 须标明数据来源体系，避免调用方混淆。
- **潜在增强（后续，非本轮）**：`rmchm_herbs.tcmsp_id` 可桥接 rmchm↔tcm_herbs，未来可把 rmchm 药材映射到 TCMSP 化合物详情——本轮不做，记入 §D。

---

## E2. 落地顺序（v2 更新）
1. **内核骨架** `domain/__init__.py` + `_common.py`（不变）。
2. **化合物 3 工具**（§B，TCMSP 体系，`tcm_herb_compounds` 33460 通）——`compounds_by_herb` 明星。
3. **药食-疾病 3 工具**（**§F rmchm 体系**，取代 §C）——`search_herbs_by_disease` 是配方选材核心、`get_herb_network` 是机理支撑，**优先级最高**。
4. **两形态接线**：HTTP handler+registry；stdio `tools_domain.py`+转发（照 pharmaco/stability 模式）。
5. **§C herb_food 方案作废**，`herb_food_query.py` 仅作 SQL 写法参考。
6. 每工具：宁缺毋滥降级 + source 标注 + "网络药理关联非诊断依据"免责。

## D2. 待核实项更新（v2）
| # | 待核实 | 状态 |
|:--|:--|:--|
| D4 | herb_food_herb_compound 为何 0 行 | **已不重要**（G3 改用 rmchm，不依赖 herb_food 链） |
| D5 | tcm 族 compound→target→disease 为何全 0 | **已确认断**（TCMSP 疾病链不可用，G3 弃用 TCMSP 疾病方向） |
| D8 | **rmchm_herb_diseases.dis_id/icd9/icd10 多为空串**（样例全 ''），疾病编码可用度待查 | 新增：disease_name 有值但编码空，工具返回以 disease_name 为主 |
| D9 | **rmchm_herbs.compounds_count/targets_count/diseases_count 冗余字段不准**（有 0/封顶 50） | 新增：已定夺**用实际 JOIN COUNT，不用冗余字段**（§F3） |
| D10 | rmchm_herbs.tcmsp_id 桥接 rmchm↔tcm_herbs 可用度 | 后续增强（本轮不做） |
| D1/D2/D3/D6/D7 | tcm_compounds.source 分布 / content_percent 填充率 / 名称桥接 / ID 空间 | 仍待 backend 核实（§B 用） |
