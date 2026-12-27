# 旧站 URL 重定向方案（S3-6）

> 目标：旧官网 `https://sites.google.com/view/rhein-molekul`（绑定 `office.rmfood.cn`）的 8 个页面，
> 在用户与搜索引擎看来都能落到新站对应页，不产生死链。

## 1. 先说结论：这不是 HTTP 301

| | 状态 |
|:--|:--|
| 旧域名 `office.rmfood.cn` 的解析权 | **不在我们手上**，指向 Google Sites 托管页面 |
| Google Sites 能否配置 301 | **不能**，无自定义重定向能力 |
| 因此当前实现 | **客户端重定向**（SPA 内 `<Navigate replace>`） |
| 搜索引擎能否看到 301 状态码 | **不能**，只会看到 200 + JS 跳转 |

客户端重定向能兜住「已经落到新域名上的旧链接」（外链、书签、PDF 里的网址），
但对 SEO 权重传递**没有帮助**——真正的 301 需要旧域名解析权，见 §3。

代码：`frontend/src/config/legacyRedirects.ts`，路由注册在 `frontend/src/App.tsx`。

## 2. 映射表

| 旧路径 | 新路径 | 旧页标题 | 依据 |
|:--|:--|:--|:--|
| `/home` | `/` | Home | 旧站 `/home` 与根路径正文逐字相同，仅 HTML 字节有差异 |
| `/service` | `/contact` | Service | 正文四段属咨询与服务，只有 DIRECTORY LISTING 是 SKU 目录（已并入 `/products`） |
| `/pricing-strategy` | `/products` | Pricing Strategy | 新站按 D4 决策不公开价格，产品与规格是唯一同义落点 |
| `/marketplace` | `/products` | Marketplace | 4 个胶原产品、白标与剂型说明已并入产品矩阵 |
| `/bolg` | `/news` | Bolg | 路径拼写确为 `bolg`（站方笔误），保持原拼写才能命中 |
| `/privacy-policy` | `/privacy` | Privacy Policy | 法务文本，新站隐私政策页承接 |

`/about` 旧新同路径，无需重定向。
`/`（根路径）本身即首页。

每条映射同时注册 `/en/*` 与 `/de/*` 前缀版本，重定向到对应的 `/en`、`/de` 目标页。

## 3. 如果要做真正的 301

需要两件事，缺一不可：

1. **旧域名的解析权**——把 `office.rmfood.cn` 的 DNS 指到我们自己的服务器（或 CDN）。
   在那之前，旧域名上的任何行为都由 Google 决定。
2. **服务器规则**。nginx 示例：

```nginx
# 旧站 → 新站（真 301）
location = /home             { return 301 https://rmfood.cn/; }
location = /service          { return 301 https://rmfood.cn/contact; }
location = /pricing-strategy { return 301 https://rmfood.cn/products; }
location = /marketplace      { return 301 https://rmfood.cn/products; }
location = /bolg             { return 301 https://rmfood.cn/news; }
location = /privacy-policy   { return 301 https://rmfood.cn/privacy; }

# 注意：SPA 需要把其余路径回退到 index.html，否则 /quality、/partners 等
# 直接访问会 404。回退必须在上面这些精确匹配之后。
location / {
    root /var/www/rmfood;
    try_files $uri $uri/ /index.html;
}
```

Cloudflare / Vercel / Netlify 同理，用各自的 Redirects 规则实现，语义一致。

> 顺序很重要：精确路径的 `location =` 优先于 `location /`，所以 301 规则写在前面即可。
> 但若平台把回退放在 Redirects 之前，旧路径会被 SPA 外壳吃掉，返回 200 而不是 301。

## 4. 验证

```powershell
cd D:\RMFOODFP\frontend
node --experimental-strip-types scripts/check-redirects.ts
```

脚本逐条真实访问旧路径，断言最终 URL 与目标一致、目标页有且只有一个 h1、不是 404 页、
无运行时报错。**只读代码不算验证**——路由顺序写错时，旧链接会被 `*` 兜底吃掉，
代码看起来完全正常。

## 5. 未做的事

- 旧站 `/bolg` 的单篇长文《30-Day Vegan Challenge》**未迁移正文**，只把入口指向 `/news`。
  若要保留该文，需单独搬运并决定它在新站的分类。
- 未生成旧站 8 个页面的 HTML 快照存档；归档需求见 `assets-report.md` 的图片清单。
