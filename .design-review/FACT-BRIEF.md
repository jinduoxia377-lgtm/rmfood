# 两个"外部事实"的取证结论

> 取证方式：两位只读顾问分头走代码 + 我本人对构建产物的独立交叉验证。
> 时间：2026-12-17 17:52–18:06。仓库有并发进程在改文件，行号以读取时磁盘内容为准。

---

## 摘要

| 事实 | 状态 | 答案 |
|:--|:--|:--|
| 业务：是否存在自助注册 | ✅ **已定案** | 前端没有；**后端有一个公开无鉴权的自助注册端点**（后门） |
| 业务：真实审核时长 | ✅ **已定案** | 人工队列，硬时限 **7 个自然日**（超时自动 expired） |
| 法务：B2B 展示配方是否构成保健食品广告 | ⚠️ **已压缩成 3 个可用「是/否」回答的问题** | 仍需持牌律师，但不再需要一次完整审查 |

**最重要的一条不在两个问题里**：白名单准入存在一扇**代码层的后门**，见第一节。

---

## 一、P0：白名单准入有一扇后门 —— ✅ 已按"保留代码、默认关闭"处置

`backend/app/api/auth.py:165-192`

```python
@router.post("/register")
async def register(data: UserCreate, ...):   # 无鉴权依赖
```

`AuthService.register` 直接创建 `role=RESEARCHER, is_active=True` 的用户（`services/auth.py:271-272`）。安全中间件只给它 3 次/分限流（`security_middleware.py:177`），并把它列入 CSRF 豁免（`:900`）——也就是说，系统**把它当作公开注册端点对待**。

后果：任何人 `POST /api/v1/auth/register` 即可拿到可用账号，**完全绕过白名单审核**。而全站文案都在说「平台需白名单准入，提交后由团队审核」。

佐证它确实是"活端点"而非死代码（我逐条复核过）：
- **router 级也没有鉴权**：`auth.py:49` `router = APIRouter(prefix="/auth", tags=["认证"])`，**没有 `dependencies=`**。所以不是"漏看了一层装饰器"。
- 前端 `api/auth.ts:15-16` 定义了 `authApi.register`，但全仓 `*.tsx/*.ts` **零调用点**（我独立 grep 复核：零命中）→ 前端不用的死代码，后端却仍是公开路由。
- 建出来的账号**直接可用**：`services/auth.py:271-272` `role=UserRole.RESEARCHER, is_active=True`。
- 另有 legacy 通道 `POST /auth/pre-register`（无验证码）只入 pending 队列，前端同样零调用。

**这是产品定位与实现之间的直接矛盾，也是安全事件级别的暴露面。** 处理只有两条路：删除该端点，或把它改成 `Depends(require_role(ADMIN))`。

---

## 二、业务事实（已定案，无需问人）

### 2.1 自助注册
- 前端路由表（`App.tsx:392-512`）公开路由只有 `/login` `/forgot-password` `/auth/reset-password` `/whitelist-apply` `/landing` `/invitations/accept` + 信息页 + `/` `/en` `/de`；**无 `/register` `/signup` `/join`**，兜底 `*` → `/404`。
- `pages/auth/` 只有 Login / ForgotPassword / ResetPassword，无 RegisterPage。
- 登录页唯一入口是 `<Link to="/whitelist-apply">申请准入</Link>`（`LoginPage.tsx:169-181`，注释写明「v6.0 替换原邮箱预登记折叠表单」）。
- 死链：`InvitationAcceptPage.tsx:95-100` 有「没有账号？去注册」→ `/register`，路由不存在 → 落到 404。
- 营销页 CTA 也落到 `/login`：`CTABanner.tsx:173-179`「免费注册」、`Pricing.tsx:211-213`。

**结论**：产品层面**只有白名单申请**，无自助注册。例外就是第一节那个后端端点。

### 2.2 审核流程与时长
- 状态枚举（`models/pre_register.py:39-44`）：`pending` / `approved` / `rejected` / `expired`。
- 管理端 9 个接口（`api/pre_register_admin.py:452-764`）：队列、单个批准、批量批准、单个拒绝、批量拒绝、重发验证码、重新激活、撤销拒绝、导出。批准需 `ADMIN` 角色 + `USER_CREATE` 权限（`:539-543`），且只允许审 `pending`（`:225-239`）。
- **全仓没有任何"pending 直接置 approved"的自动分支。**
- 硬时限：`services/whitelist.py:36` `REVIEW_DEADLINE_DAYS = 7  # 审核截止 7 天（超时自动 expired）`；`:469` `review_deadline = now + timedelta(days=7)`；`main.py:331-352` 每 5 分钟扫描一次 `expire_overdue_applications`。
- 重新申请冷却 7 天（`REAPPLY_COOLDOWN_DAYS = 7`）；验证码 10 分钟（`VERIFY_CODE_TTL_SECONDS = 600`）；名额 500（`core/whitelist_quota.py:24`）。
- 批准后（`pre_register_admin.py:308-354`）：由邮箱前缀生成用户名 → 生成 12 位临时密码 → 建 `User(role=目标角色, plan="free", is_active=True)` → 归入白名单组织 → 回填 `user_id/reviewed_at` → 发审核结果邮件（邮件失败则把临时密码回传管理端响应）。

**结论**：人工队列 + 7 天自动过期。**「1-2 个工作日」没有任何代码依据**——它是纯文案（`i18n/*/pages/whitelist.ts:58`），**零引用、从未渲染**，且项目自己的计划文档就把它列为待决问题（`docs/whitelist-apply-development-plan.md:290`「审核 SLA『1-2 个工作日』是否可承诺」）。

**可对外承诺的正确口径**：不是"1-2 个工作日"，而是"**7 个自然日内必有结果**"——这句有代码背书，且 `ReviewStatusCard` 已经在渲染倒计时。

### 2.3 合作意向表单的服务端契约
`backend/app/api/collaboration.py:52-61`，服务端**必填 5 项**：

| 字段 | 约束 |
|:--|:--|
| `name` | 必填，1–120 |
| `email` | 必填，EmailStr |
| `organization` | **选填**，≤200 |
| `phone` | 选填，≤40 |
| `inquiry_type` | 必填，∈ {research, partnership, data, other} |
| `message` | **必填**，1–4000 |
| `consent` | 必填，且必须为 `True` |

**所以此前"把 `message` 改选填"的建议是错的**——会直接 422。我上一轮拒绝执行这个改动是对的。`organization` 改必填服务端不会拒（只要 ≤200 字符，但前端没加 `maxLength`，超长会 422）。

其他契约：同邮箱已有 `new` 记录 → 409 `duplicate`；邮箱冷却 120s → 409 `cooldown`；IP 限流 5 次/600s → 429。

### 2.4 `/landing` 的时长承诺全部没有依据，且表单打向一个不存在的接口
| 键 | 文案 | 依据 |
|:--|:--|:--|
| `landing.cta.dialogDesc` / `successBody` | 顾问将在 **24 小时内**与您联系 | **无** |
| `landing.pricing.dialogDesc` / `successBody` | 销售团队将在 **1 个工作日内**与您联系 | **无** |
| `landing.cta.sub` | **30 秒完成注册** | **矛盾**（没有自助注册） |
| `landing.pricing...enterprise.features` | **7×24** 专属支持、**SLA 99.9%** | **无** |
| `landing.faq` | 响应 **< 6s**、99.9% 可用性 | **无** |

更硬的事实：这些表单提交到 `POST /api/v1/leads/demo-booking`（`landing/shared/apiClient.ts:129`），而后端 `app/**/*.py` 里搜 `demo-booking|leads` **零命中**——**端点不存在**。也就是说这些表单必然失败，而页面还在承诺"24 小时内联系"。

---

## 三、法务事实（已压缩到 3 问）

### 3.1 先纠正一个我一直用错的前提

我一直把首页当作"白名单准入的封闭产品"。**代码层面不成立，而且这是有意为之**：

`App.tsx:494-500` 的注释写得很清楚——

> 公开路由 — 企业官网首页（未登录访客的站点根入口）
> `/` 不再被 AuthGuard 包裹：AuthGuard 会把未登录访客弹到 /login，而**企业首页必须对游客可见**。

也就是说：**白名单准入保护的是应用（`/dashboard`、`/databases`、`/formulas` 等），不是企业官网。** 首页、`/about-platform`、`/data`、`/innovation`、`/stories`、`/herb-dictionary`、`/peptide-dictionary` 全部是公开营销/信息页。

这不改变合规结论（公开页仍然渲染功效/适应症），但改变**论证地基**：本站同时是一个面向公众的营销站 + 一个封闭的研发工具，不能用"整站准入"来免除营销页的广告法义务。而页脚那句"仅供医疗卫生专业人士参考"正是试图用一个声明覆盖两类不同受众——这是它失效的根源。

### 3.2 未登录可达且渲染功效/适应症的页面（3 条）

| # | 页面 | 数据接口 | 渲染内容 |
|:--|:--|:--|:--|
| 1 | `/about-platform` | `GET /api/v1/databases/food-materials/{id}` | 适应症 + 功效（各带免责句） |
| 2 | `/herb-dictionary/:id` | `GET /api/v1/databases/rmchm/herbs/{id}` + `/relations` | 功效、性味、归经、**相关疾病** |
| 3 | `/peptide-dictionary` | `/api/v1/public/peptide-catalog/*` | 活性标签（体外/预测），带"非人体疗效"注 |

关键佐证：`backend/app/api/db_modules/retail_products.py:193-210` 的 `current_user: Optional[User] = Depends(get_current_user)`，注释写「可选认证（不破坏公开免费只读站）」，且只对**未审校行**做 404 门控。即**审校通过的原料，其功效/适应症对匿名访客完全可见**。

登录后的 `/databases`（`FoodMaterialDetailDrawer.tsx:1026-1067` 整节"功效与适应症"）与 `/formulas/cases/:id`（案例正文全文）同样渲染这类内容。

### 3.3 本站没有保健功能产品声明

全仓检索（排除 `knowledge/` 语料）：**0 处**"本站具有××保健功能"的产品声称。免责句 ≥9 处。其余命中全是：法规转述（`peptideCatalog.ts:22`「普通食品标签上均不得直接使用保健功能表述」）、AI 合规检查模板、字段名、数据字典、免责句。

**真正的高风险不在 UI，在生成侧**：

| file:line | 原文 | 风险 |
|:--|:--|:--|
| `services/academicReportService.ts:1107` | 「……配伍严谨，**疗效确切**。」 | 生成的报告正文里直接出现疗效声称 |
| `promptOptimizer.ts:281` | 把「提高免疫力」改写为「免疫调节/免疫功能支持……符合保健食品功能范围」 | 把功效表述"洗"成合规口径 |
| `professionalIntelligenceEngine.ts:730` | 「黄芪**治疗**高血压/心力衰竭：多项 Meta 分析证实…」 | AI 知识文本，可被引用进回答 |

### 3.4 冻结的那句免责声明，在最需要它的地方不存在

`SiteFooter.tsx:72-84` 的 `ComplianceNotice` 只渲染在 `marketing` / `info` 变体（`HomePage.tsx:318`、`LandingPage.tsx:77`、`PublicLayout.tsx:55`）。

**`bare` 变体不渲染它**（`SiteFooter.tsx:313-337`），而 `MainLayout.tsx:604` 用的正是 `bare` —— 也就是说 `/databases`、`/formulas/cases`、`/ai` 这些**真正含功效/适应症内容的应用页，没有任何页脚免责声明**。

而受众本身也是错配的：声明写「仅供全球地区的**医疗卫生专业人士**参考」，站点自述受众却是「食品科学研究人员、药食同源产品研发工程师、保健品企业研发团队及中医药院校师生」（`FaqsPage.tsx:8`）、「面向研发人员的功能性食品配方研发辅助工具」（`landing.ts:167`）。

### 3.5 给持牌律师的三个问题（每个都能用"是/否 + 一句依据"回答）

**Q1 未登录访客在 `/about-platform` 与 `/herb-dictionary/:id` 可直接读到原料的"功效/适应症/相关疾病"字段，是否构成《食品安全法》第 73 条、《广告法》第 17 条规制的"涉及疾病预防、治疗功能"宣传？**
- 答「是」→ 公开页下线 `indications` 字段，`effects` 改为不面向公众的研发术语或加登录墙；后端两个公开端点对匿名请求裁剪这些字段。
- 答「否」→ 保留现有免责句，并在页脚把"医疗卫生专业人士"改成与 B2B 研发受众一致的表述，补字段级说明留档。

**Q2 页脚"仅供医疗卫生专业人士参考"能否把本站排除在"面向消费者的广告/宣传"之外？**
- 答「能」→ 文案可保留，但必须同时渲染到 `bare` 页脚（当前不渲染），否则数据页无声明可援引。
- 答「不能」→ 改写为研发用途限定，三语同步，走 `docs/marketing/05_法务拍板送审清单.md` 的 D8 签字流程。

**Q3 平台生成的报告/案例正文出现"疗效确切""治疗"等措辞，平台作为工具提供方是否承担广告主/发布者责任？**
- 答「是」→ 生成侧加词表拦截（`bestPractices.ts:943-948` 已有规则可复用），案例 20 正文人工复核，保留生成日志备举证。
- 答「否」→ 仍应把 `academicReportService.ts:1107` 改为中性表述，导出件固定页脚加免责模板。

### 3.6 仓库里已有可直接引用的合规资产

| 路径 | 已回答什么 |
|:--|:--|
| `docs/marketing/03_合规_可信度审计.md` | 33 项审计矩阵，疗效承诺列为 🔴 绝不可对外 |
| `docs/marketing/05_法务拍板送审清单.md` | D1–D8 逐项拍板，含 D8 全页脚免责措辞（硬门禁） |
| `docs/marketing/06_TODO_legal清零处置表.md` | 24 处 `TODO(legal)` 的处置结论 |
| `docs/CN113142574A_合规待核验清单.md` | **直接对应案例 20**：人参/干姜/陈皮合规身份、剂量折算、安全性监测 |

⚠️ 注意：`docs/design/L0_L3_安全合规闸门架构设计.md` 里的 **L3 指药材禁用黑名单**，与本轮的"功效表述层级"无关，勿混用。

---

## 四、不需要等律师就能做的（no-regret）

这些无论 Q1–Q3 答什么都该做，且不改任何视觉：

1. **关掉那扇后门**（第一节）——删除或加 `ADMIN` 门禁。
2. **把页脚免责声明渲染到 `bare` 变体**，让数据页也有声明可援引。
3. **把 `academicReportService.ts:1107` 的"疗效确切"改成中性表述**。
4. **清掉 `/landing` 那 5 处无依据承诺**，并修掉打向不存在接口的表单。
5. **白名单口径统一为"7 个自然日内必有结果"**（有代码背书），废弃"1-2 个工作日"。
6. **公开端点对匿名请求裁剪 `indications`** —— 这一条取决于 Q1，但裁剪是无损的（登录后仍可见）。

## 五、还需要人拍板的

1. `/auth/register` 是"历史遗留未删"还是"有意保留的内部开号通道"？（代码无 flag、无注释、无测试断言它 403）
2. 首页到底有没有准入拦截？前端路由层没有，是否由网关实现？
3. 生产 SMTP 是否配置？（决定"批准邮件"是否真发出，代码只在启动时告警）
4. 真实人工时效（运营实际几天批完）——代码只有 7 天上限，没有统计埋点。

---

## 六、本轮已执行的整改（2026-12-17 18:00–18:50）

### 6.1 `/auth/register`：保留代码，默认关闭

按"该端点是为将来开放自助注册预留的"这一决定，**不删除**，改为开关控制：

| 改动 | 位置 |
|:--|:--|
| 新增 `self_registration_enabled()`，默认 `off` | `backend/app/core/config.py` |
| 端点入口加门禁：未开启返回 403「自助注册暂未开放。如需使用平台，请提交准入申请。」 | `backend/app/api/auth.py:165` |
| 测试期统一置为 `on`，保证既有后端测试行为不变 | `backend/tests/conftest.py` |

开启方式：环境变量 `AUTH_SELF_REGISTRATION=on`（`on`/`1`/`true`/`yes`，大小写不敏感），下次服务启动生效。

开关逻辑已单测：默认 → `False`；`on` → `True`；`false` → `False`。

### 6.2 `frontend/public/`：14 项内部资料与调试页已删除（释放 1.57 MB）

删除：`audit/`（7 张审计截图 1.39 MB）、`docs/`、`handbook/`（内部开发手册）、`debug-errors.js`、`react-slider-test.html`、`slider-{diagnostic,standalone,test}.html`、`test-echarts{,-detailed,-simple}.html`、`theme-diagnostic.{html,js}`、`theme-test.js`。

**未删**（有真实引用，不是垃圾）：`settings-page-fix.png` 与 `theme-fix-success.png` —— `InterfaceSection.tsx` 在用，是首页第 6 节的界面截图。

### 6.3 `config/nlp/`：改为构建期静态导入，`public/config/` 已撤下

原先 4 个 JSON（含**合规判定规则库** `regulatoryPatterns.json`）放在 `public/config/nlp/`，任何人可直接访问 `/config/nlp/regulatoryPatterns.json`。

改为在 `src/config/nlp/index.ts` 里静态 `import`，内容内联进带哈希的 JS chunk：路径不可枚举、不可直读，且少 4 次运行时请求。已验证规则内容出现在 `dist/assets/index-*.js` 中，全仓已无任何代码请求 `/config/`。

**副作用（已知可接受）**：配置不能再"部署后替换 JSON 即生效"，改动需重新构建。若将来需要热更新，应改为从需鉴权的后端接口取，而不是放回 `public/`。

### 6.4 nginx 增加服务端兜底

`deploy/nginx/nginx.conf` 在 SPA 兜底前新增：

```nginx
location ^~ /audit/    { return 404; }
location ^~ /docs/     { return 404; }
location ^~ /handbook/ { return 404; }
location ^~ /config/   { return 404; }
location ~ ^/(debug-errors\.js|react-slider-test\.html|slider-(diagnostic|standalone|test)\.html|test-echarts(-detailed|-simple)?\.html|theme-diagnostic\.(html|js)|theme-test\.js)$ { return 404; }
```

注意 `/docs` 精确路径仍是 SPA 信息页，故只拦 `/docs/` 下的静态文件。

### 6.5 验证结果

| 项 | 结果 |
|:--|:--|
| `dist/` 目录 | 仅剩 `assets/` `echarts/` `logos/`；`audit/` `docs/` `handbook/` `config/` 全部消失 |
| `/audit/dashboard-dark.png` | 已不可访问（文件已不存在） |
| 合规规则是否进包 | ✅ 命中 `dist/assets/index-DKHJynsH.js` |
| 首页渲染 | 区块 `[900, 1012, 701, 841, 693, 573, 877]`、页高 6337、overflowX 0 —— **与整改前完全一致** |
| `tsc -b` | 0 |
| 前端测试（`src/config` + `src/components/ai`） | **1310 项全过 / 116 文件** |
| Python 语法 | `py_compile` 通过 |
| 后端测试 | ⚠️ **无法验证**：本机 Postgres 不可达，6 个测试全部在 fixture setup 阶段 `TimeoutError`，非断言失败 |

### 6.6 追加整改（19:32–19:50，授权后补做）

| 项 | 改动 |
|:--|:--|
| 过时文档 | `src/config/nlp/README.md` 三处 + `MIGRATION_CHECKLIST.md` 一处，`public/config` 路径全部改为静态导入口径，并写明「禁止放回静态目录：那会让合规判定规则可被公网直读」 |
| 生成正文的疗效声称 | `academicReportService.ts:1107`「配伍严谨，**疗效确切**」→「配伍严谨，**配伍依据可溯源（经典理论 + 公开文献）**」。依据：项目自己的 `peptideMaterials.test.ts:7` 就把「疗效确切」列为 `FORBIDDEN` 词 |
| 白名单口径 | 三语 `pages.whitelist.success.desc`「1-2 个工作日」→「**7 个自然日**」（有 `REVIEW_DEADLINE_DAYS = 7` 背书），中文补「以申请页显示的截止日期为准」 |

**验证**：`tsc -b` = 0；i18n key 三语同步；受影响测试 45 项全过（`academicReportServiceV2` / `academicExportService` / `literaturePseudoCitationDegrade` / `pages/auth` / `pages/whitelist`）；重建后首页 `[900, 1012, 701, 841, 693, 573, 877]`、页高 6337、溢出 0 —— 与前一轮完全一致。

另外核了两件之前只标记未验证的事：

- **`sitemap.xml`**：XML 合法，30 条 URL，未列任何被删路径。那 +139 行未提交改动**不是我改的**（并发生成），内容无问题。
- **nginx 配置结构**：本机没有 nginx / docker 二进制，跑不了 `nginx -t`。手工校验：花括号 24/24 平衡、21 个 `location` 块、无重复 `location`、新增 5 条拦截（`/audit/` `/docs/` `/handbook/` `/config/` + 调试文件名正则）。

### 6.7 仍待处理（需要你一句话确认）

1. **页脚免责声明在 `bare` 变体不渲染**——`SiteFooter.tsx:373` 的注释写「受众声明 + 免责声明 + 版权行（`ComplianceNotice` 统一渲染，**全 variant 一致**）」，但 `:320` 的 `if (variant === 'bare')` 提前 return 了。**注释描述的意图与实现不符**。而 `MainLayout.tsx:604` 用的正是 `bare`，所以 `/databases`、`/formulas/cases`、`/ai` 这些含功效内容的页面没有页脚声明。
   我没动它——页脚是你在本轮明确冻结的区域。要补的话只需把那句 `CopyrightRow` 挪到 `bare` 分支里，但会改变这些页面的页脚视觉，所以等你的话。
2. **`academicReportService` 还有两处肯定式声称**（同属 L3，我改了最明确的那一处，这两处措辞更含糊、判断需要你）：
   - `:754`「本配方针对免疫增强和抗疲劳**双重功效**」
   - `:1219`「各成分功效互补，**共同实现**${effects}等功效」
3. **`/landing` 表单打向不存在的端点**——我独立复核确认：`backend/app` 下**没有 `lead` 相关文件**，`api/__init__.py` 的路由注册表里也没有 `leads`，而前端 `landing/shared/apiClient.ts:129` 确实 POST `/api/v1/leads/demo-booking`。所以预约演示表单必然失败，页面却承诺「24 小时内联系」。改法有两种（补齐后端端点 / 撤掉承诺改走邮件或准入），都涉及营销文案，需要你定。
4. **生产部署**：`nginx -t && nginx -s reload` 才让新的拦截规则生效；本次只改了仓库里的配置。
