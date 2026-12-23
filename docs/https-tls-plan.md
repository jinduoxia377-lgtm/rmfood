# rmfood.cn 启用 HTTPS 的专业方案（核查 + 实施计划）

> 核查时间：2026-12-23。范围：`rmfood.cn` 生产站（百度云 `106.12.20.131`，Docker + nginx 1.25.5）。
> 结论先行：**HTTPS 从未配置过，不是故障**；技术路径清晰（Let's Encrypt DNS-01 泛域名 + nginx 443 + acme.sh 自动续期），
> 真正的阻塞项是「云安全组 443」「ICP 备案状态」与「全站 276+ 处 `http://` 硬编码的协议迁移」。
>
> **实施状态（2026-12-23）— ✅ 已上线生产**：`https://rmfood.cn` 已对外提供服务，`http://` 全部 301 到 https。
> - 证书：**Let's Encrypt**，`rmfood.cn` + `www.rmfood.cn`（SAN），签发 **2026-12-23**，到期 **2027-03-23**，自动续期（`certbot.timer` 已启用，`--dry-run` 通过）；
> - 实际签发路径：**certbot + HTTP-01 webroot**（服务器上没有百度云 AK/SK，DNS-01 作为备选保留在 `deploy/scripts/issue_cert.sh`）；
> - 落盘：`/opt/rmfood/deploy/certs/{fullchain,privkey}.pem` → 容器内 `/etc/nginx/certs/`（compose 只读挂载）；
> - 续期钩子：`/etc/letsencrypt/renewal-hooks/deploy/rmfood-copy.sh`（同步证书 + `nginx -s reload`，并带 **staging 证书守卫**，避免 `--dry-run` 把测试证书推上线）；
> - nginx：3 个 server 块（www 收敛 / 80→301 / 443 正文），HSTS 当前 `max-age=300`，计划一周后升 `31536000; includeSubDomains`；
> - 应用配置：`FRONTEND_URL=https://rmfood.cn`、`COOKIE_SECURE=true`（CORS 实测为 `["https://rmfood.cn"]`）；
> - 协议迁移：`frontend/src/config/site.ts` 统一 `SITE_ORIGIN`，344 处 `http://` → `https://`，`dist` 中明文 URL 计数为 0。



---

## 1. 现状核查（全部有实测/仓库证据）

| 维度 | 实测/核查结果 | 证据 |
|---|---|---|
| 解析 | `rmfood.cn` / `www.rmfood.cn` → `106.12.20.131`（无 AAAA，无 CAA） | `Resolve-DnsName` 实测 |
| DNS 托管 | `ns1/ns2.bdydns.cn` → **百度智能云云解析**（不是 DNSPod） | NS 记录 |
| 主机 | 百度云 2C4G，Ubuntu 24.04（SSH `OpenSSH_9.6p1 Ubuntu-3ubuntu13.16`） | SSH banner；`deploy/DEPLOYMENT_REPORT.md:5` |
| 80 端口 | 200，`Server: nginx/1.25.5`，HTTP/1.1，无 CDN 头（直连源站） | `curl -I` |
| 443/8443 | **连接被拒（RST）**，无 TLS 监听 | `Test-NetConnection` |
| ACME 挑战路径 | `/.well-known/acme-challenge/test` → **200 text/html（SPA 首页）**，HTTP-01 现状必失败 | `curl` 实测 |
| 证书 | 仓库仅 `certs/agnet.ltd*.pem`（mkcert 自签，不含 rmfood.cn） | `certs/` |
| 证书工具 | `deploy/` 与 `scripts/` 中 certbot/acme.sh **0 命中** | 全仓检索 |
| 容器端口 | `deploy/docker-compose.deploy.yml:181` 仅 `80:80`；`Dockerfile.deploy:105` 仅 `EXPOSE 80` | 文件 |
| 证书挂载点 | web 容器只挂 `nginx.conf`，无证书目录 | compose L173-174 |
| nginx | 两个 server 块均 `listen 80`；www→apex 301 目标写死 `http://` | `deploy/nginx/nginx.conf:11/13/17` |
| 防火墙 | 主机 ufw 已放行 443（`deploy.sh:94`）；**云安全组无记录** | `deploy.sh` |
| 应用配置 | `FRONTEND_URL=http://106.12.20.131`、`COOKIE_SECURE=false`、CORS 由 FRONTEND_URL 派生 | `.env.deploy:48`、compose L92/109-110/120 |
| 后端 feed | `news.py:53` 默认 `_PUBLIC_BASE_URL_DEFAULT="https://rmfood.cn"`（已 https，与前端 http 冲突） | `backend/app/api/public/news.py` |
| CI | smoke 用 `https://rmfood.example.com`（不存在），与真实域名/协议均不符 | `.github/workflows/ci-cd.yml:524-525` |
| 备案 | 仓库 0 处备案信息，首页页脚**无 ICP 备案号** | 全仓 + 页面实测 |
| 协议硬编码 | `http://rmfood.cn` 共 276+ 处：sitemap 144、landing-static 44、llms 41、前端 SEO 65、脚本 19、deploy 3、docs 21 | 分目录统计 |
| 安全发现 | `.env.deploy` 含 root/DB/SMTP 明文口令并入库 | `deploy.sh:169`、`.env.deploy:8/19/26/42` |

**一句话**：80 是通的、主机防火墙已放行 443，缺的是「云安全组放行 + 证书 + 443 监听 + 协议迁移」。

---

## 2. 阻塞项清单（按必须先确认的顺序）

| # | 阻塞项 | 为什么卡住 | 怎么确认 | 责任 |
|---|---|---|---|---|
| 1 | **ICP 备案** | 大陆 IP 的 80/443 都要求备案；未备案云厂商会拦截 443 | 工信部备案系统查询域名/主体；首页页脚应展示备案号 | 运营 |
| 2 | **百度云安全组 443** | ufw 已放行但云安全组可能仍拒绝（RST 既可能无监听，也可能 SG reject） | 百度云控制台 → 安全组 → 入站规则 | 运维 |
| 3 | **证书来源** | 无任何 rmfood.cn 证书；mkcert 不可用于公网 | 见第 3 节选型 | 运维 |
| 4 | **compose/Dockerfile 443** | 端口未映射、镜像未 EXPOSE、无证书卷 | 见第 4 节改动 | 开发 |
| 5 | **nginx 443 server 块** | 现只有 80，且 canonical/301 写死 http | 见第 4 节配置 | 开发 |
| 6 | **全站协议迁移** | canonical/hreflang/JSON-LD/sitemap/llms/OG 全指向 http | 见第 5 节 | 开发 |
| 7 | **应用配置** | `FRONTEND_URL` 是 IP、`COOKIE_SECURE=false`、CORS 派生 | 见第 4 节 env | 开发 |
| 8 | **续期自动化** | 仓库无任何证书自动化 | 见第 4.4 节 | 运维 |

> 若第 1 项未确认，后面的工作都可能在 443 被云侧拦截时白做——**先查备案，再动配置**。

---

## 3. 证书方案选型

| 方案 | 成本 | 有效期/续期 | 大陆可用性 | 结论 |
|---|---|---|---|---|
| **A′. Let's Encrypt + DNS-01 泛域名（acme.sh + 百度云 AK/SK）** | 0 | 90 天，acme.sh 全自动 | 好（不依赖 80） | ✅ **主方案（v2 升级）** |
| A. Let's Encrypt + HTTP-01（certbot webroot） | 0 | 90 天，certbot 全自动 | 好（80 已验证可达） | ✅ 降级方案（不想交 AK/SK 时） |
| B. 百度云/腾讯云免费 DV | 0 | 90 天（2026 CA/B 上限 200 天），多为手动 | 好 | 备选/应急 |
| C. CDN/WAF 边缘 TLS（百度云 CDN / 腾讯云 EdgeOne） | 按流量 | 托管自动 | 需备案 + 加速域名审批 | 流量上来后的结构性升级 |
| D. Cloudflare 代理 | 0 | 自动 | 免费版大陆无节点，回源 HK/LAX，延迟 150–300ms，合规风险 | ❌ 不作生产主站 |
| E. 商业 DV/OV | ¥300–3000/年 | 1 年（受 CA/B 200 天限制） | 好 | 内容站 DV 即可，非首选 |

### 3.1 为什么 A′ 比 HTTP-01 更好

1. **不依赖 80 端口**：80 被封、被 CDN 占用、或日后只开 443 时仍可续期；HTTP-01 必须 80 可达。
2. **可签泛域名** `*.rmfood.cn`：一次覆盖 `www`、`staging`、未来任意子域，证书数量从 N 降到 1。
3. **可先签后开**：证书在 443 打开前就能签发并挂载，**把「两阶段发布」压成一次部署**，无 ACME 挑战路径的临时改动。
4. **迁移 CDN 后不返工**：源站被 CDN 遮挡时 DNS-01 照常工作。

已验证可行性：acme.sh 的 `dns_baidu` 插件存在且支持百度云 DNS（`Baidu_AK`/`Baidu_SK`，`bcd.baidubce.com` 与新版 `dns.baidubce.com` 双引擎，见 [插件源码](https://cdn.jsdelivr.net/gh/acmesh-official/acme.sh@master/dnsapi/dns_baidu.sh)）。
代价：需要在服务器保存一对**仅 DNS 读写权限**的百度云 AK/SK（用 `.env` 注入，权限 600，禁止入库）；插件为社区维护，首次需用 **LE staging CA** 实测。

### 3.2 若坚持 HTTP-01（A）

无需 AK/SK，`certbot` apt 安装即可；代价是必须先加 `/.well-known/acme-challenge/` location、只能签 `rmfood.cn` + `www`（不能泛域名）、且 80 必须长期可达。两者不冲突：**先用 A′，失败时回退 A**。

---

## 4. 实施方案（6 个阶段，约 4–5 人日）

### 阶段 0：前置确认（0.5 天，不改代码）
1. 工信部备案系统确认 `rmfood.cn` 备案主体与状态；页脚补备案号。
2. 百度云控制台确认安全组入站放行 `443/tcp`（源 `0.0.0.0/0`）。
3. 备份：`cp /opt/rmfood/deploy/nginx/nginx.conf /opt/rmfood/deploy/nginx/nginx.conf.bak-$(date +%F)`，
   记录 `docker ps`、`docker compose config` 输出。
4. 确认服务器上 `/opt/rmfood` 的 compose 与仓库一致（防止手工漂移）。

### 阶段 1：准备（0.5 天，站点行为不变）
A′ 用 DNS-01，**不需要改 80 的任何行为**；本阶段只做容器侧准备（443 端口、证书卷）。

**`deploy/docker-compose.deploy.yml`**（web 服务）：
```yaml
ports:
  - "80:80"
  - "443:443"
volumes:
  - ./nginx/nginx.conf:/etc/nginx/conf.d/default.conf:ro
  - ./certs:/etc/nginx/certs:ro        # acme.sh --install-cert 落盘处
```
**`deploy/Dockerfile.deploy`**：`EXPOSE 80` → `EXPOSE 80 443`。
**验证**：`docker exec rmfood_web ls /etc/nginx/certs` 能看到证书文件（阶段 2 产出前可为空目录）。

> 若走 HTTP-01 降级方案，本阶段还要在 80 块内加
> `location /.well-known/acme-challenge/ { root /var/www/certbot; try_files $uri =404; }`
> 并在 compose 挂 `./certs/acme:/var/www/certbot:ro`。

### 阶段 2：签发证书（0.5 天，A′ DNS-01）
```bash
# 1) 安装 acme.sh（大陆服务器优先走 Gitee 镜像，避免 GitHub 超时）
git clone --depth 1 https://gitee.com/neilpang/acme.sh.git /opt/acme.sh
cd /opt/acme.sh && ./acme.sh --install -m ops@rmfood.cn

# 2) 凭据只放 /opt/rmfood/deploy/.env（chmod 600，禁止入库）
#    Baidu_AK=...  Baidu_SK=...（百度云「仅 DNS 读写」子用户）
set -a; . /opt/rmfood/deploy/.env; set +a
acme.sh --set-default-ca --server letsencrypt

# 3) 先用 staging CA 实测插件，避免撞正式配额
acme.sh --issue --dns dns_baidu -d rmfood.cn -d '*.rmfood.cn' --keylength ec-256 --staging

# 4) 正式签发 + 落盘 + 热加载
acme.sh --issue --dns dns_baidu -d rmfood.cn -d '*.rmfood.cn' --keylength ec-256
acme.sh --install-cert -d rmfood.cn --ecc \
  --key-file       /opt/rmfood/certs/privkey.pem \
  --fullchain-file /opt/rmfood/certs/fullchain.pem \
  --reloadcmd      "docker exec rmfood_web nginx -s reload"

# 5) 续期由 acme.sh 自带的 crontab 完成，确认一下
crontab -l | grep acme.sh
acme.sh --info -d rmfood.cn | grep -E 'Renew|Le_NextRenewTime'
```
> `*.rmfood.cn` 已覆盖 `www`，无需单独加 `-d www.rmfood.cn`。
> staging 证书不被浏览器信任，只用于验证流程；正式签发后 staging 证书会被覆盖。
> 若不想交 AK/SK：改用 HTTP-01 降级方案（阶段 1 的 challenge location + `certbot certonly --webroot`），其余步骤相同。

### 阶段 3：启用 TLS（0.5 天）
**`deploy/nginx/nginx.conf`** 结构改为三块：
```nginx
# 80：只做 ACME 挑战 + 全站 301
server {
    listen 80;
    server_name rmfood.cn www.rmfood.cn;
    location /.well-known/acme-challenge/ { root /var/www/certbot; try_files $uri =404; }
    location / { return 301 https://rmfood.cn$request_uri; }
}

# 443：www → apex
server {
    listen 443 ssl;
    http2 on;                      # nginx ≥ 1.25.1
    server_name www.rmfood.cn;
    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;
    return 301 https://rmfood.cn$request_uri;
}

# 443：apex 主站（把原 80 块整体搬过来，只改 listen 与加 TLS 参数）
server {
    listen 443 ssl;
    http2 on;
    server_name rmfood.cn;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;
    ssl_session_tickets off;
    ssl_ecdh_curve X25519:secp256r1;

    # ……原有 location / /landing /en /de /llms.txt 等全部保留……
}
```
> LE 自 2025-08 停用 OCSP，`ssl_stapling on` 对 LE 无意义，可不配；如用商业证书再配 `resolver 119.29.29.29`。

**发布**：`bash deploy/scripts/enable_https.sh`（内含一次性容器 `nginx -t` 预检 + 重建 + 验收）。

> **仓库当前实现**：为避免复制整套 location 造成漂移，`deploy/nginx/nginx.conf` 现在是
> 「一个 server 块同时 `listen 80` 与 `listen 443 ssl`」的**双跑过渡态**；
> 阶段 4 完成全站协议迁移后，再拆成上面这种「80 → 301」「443 正文」两块结构。

### 阶段 4：跳转、HSTS 与应用配置（0.5 天）— ✅ 仓库已完成
- HSTS 先短后长：`add_header Strict-Transport-Security "max-age=300" always;` → 观察 1 周 → `max-age=31536000; includeSubDomains`（**preload 最后考虑，不可逆**）。
- `deploy/.env.deploy`：
  ```dotenv
  FRONTEND_URL=https://rmfood.cn
  COOKIE_SECURE=true
  ```
  compose 中 `SECURITY__COOKIE_SECURE` 同步为 `true`；`NEWS_PUBLIC_BASE_URL` 保持 `https://rmfood.cn`。
- 登录回归：`Set-Cookie` 带 `Secure; SameSite=…`，登录/刷新/退出全通。

### 阶段 5：全站协议迁移（1–2 天，必须与阶段 3 同窗口）— ✅ 仓库已完成
把「单一事实来源」建起来，避免以后再散落：

1. 新建 `frontend/src/config/site.ts`：
   ```ts
   export const SITE_ORIGIN = import.meta.env.VITE_SITE_ORIGIN ?? 'https://rmfood.cn';
   ```
2. 改造 5 个硬编码点：`HomeSEO.tsx:25`、`NewsSEO.tsx:38`、`landing/SEO.tsx:28`、`PageSEO.tsx:23`、`peptideItemList.ts:17` → `import { SITE_ORIGIN }`。
3. 构建脚本读 `process.env.SITE_ORIGIN`（默认 https）：`home-snapshot.mjs`、`prerender-landing.mjs`、`landing-guard.mjs`（**反向断言要从「只允许 http」改为「只允许 https」**）。
4. `frontend/index.html` 静态 JSON-LD（11 处）→ https。
5. 静态资产统一改 https：`public/sitemap.xml`（144 处，建议改成脚本生成）、`public/llms.txt`（24）、`public/llms-full.txt`（17）、`public/robots.txt`（Sitemap 行）、`landing-static/index.html`（44）。
6. nginx `www → apex` 与 canonical 全部改 `https://`；`conf/nginx.conf`、`docker/nginx/*` 同步。
7. 测试更新：`src/pages/news/__tests__/newsGeoSeo.test.tsx`（12 处断言）、`src/__tests__/geoFiles.test.ts`（5 处，含「无 https」断言）→ 改为断言 https。
8. CI：`.github/workflows/ci-cd.yml:524-525` 的 smoke URL 改为 `https://rmfood.cn`。
9. 文档：`docs/geo-ai-crawlers.md`、`docs/news/*`、`deploy/LANDING_PAGES_DEPLOY.md` 中的「仅 HTTP」说明全部更新。

> 顺序建议：先完成 canonical/JSON-LD/sitemap 的 https 化，再开 80→301，避免「http canonical → 301 → https」的短暂重复内容窗口。
>
> **实际执行记录（2026-12-23）**：
> - `config/site.ts` 已建，`HomeSEO` / `NewsSEO` / `PageSEO` / `landing/SEO` 改为引用 `SITE_ORIGIN`；
>   `landing/SEO.tsx` 与 `peptideItemList.ts` 中少量字面量保留（后者被 Node 构建脚本共用，不能用 `import.meta.env`），
>   值均为 `https://rmfood.cn`，且 `geoFiles.test.ts` 会拦截明文 `http://` 回归。
> - 构建脚本（`home-snapshot.mjs` / `landing-guard.mjs` / `prerender-landing.mjs`）已改为 https 字面量；
>   `landing-guard.mjs` 的反向断言同步改为「只允许 https://rmfood.cn（apex）」。
> - `verify_geo.sh` 默认目标改为 `https://rmfood.cn`（回环地址自动 `-k`），`sync_robots_sitemap.sh` 冒烟改打 443。
> - CI 无公网 smoke URL（只打 `localhost:8000/health`），无需改动；阶段 5 第 8 条不适用。

### 阶段 6：自动化与监控（0.5 天）
```bash
crontab -l | grep acme.sh          # acme.sh 安装时自动写入（默认每日检查）
acme.sh --cron --home /root/.acme.sh   # 手动跑一次，确认续期逻辑无报错
acme.sh --info -d rmfood.cn | grep -E 'Renew|Le_NextRenewTime'
```
- 续期钩子已写入证书（`--reloadcmd`），续期成功后自动 `docker exec rmfood_web nginx -s reload`。
- 到期监控（二选一）：
  - `openssl s_client -connect 127.0.0.1:443 -servername rmfood.cn </dev/null | openssl x509 -noout -enddate`，剩余 < 21 天告警；
  - 复用现有 Prometheus + blackbox_exporter：`probe_ssl_earliest_cert_expiry - time() < 14*86400`。
- 验收：SSL Labs ≥ A、`curl -I` 有 HSTS、`dist` 中 `http://rmfood.cn` 计数为 0、浏览器控制台无混合内容。

---

## 5. 验收清单

- [ ] `curl -I http://rmfood.cn/` → `301 https://rmfood.cn/…`
- [ ] `curl -I https://rmfood.cn/` → `200`，`strict-transport-security` 存在，`content-type` 正确
- [ ] `https://www.rmfood.cn/` → `301 https://rmfood.cn/`
- [ ] `openssl s_client`：SAN 含 `rmfood.cn` 与 `www.rmfood.cn`，到期 > 60 天，TLS1.2/1.3 可协商
- [ ] `curl -I https://rmfood.cn/llms.txt` → `200 text/plain`；`/nonexistent.txt` → `404`
- [ ] `https://rmfood.cn/sitemap.xml` 所有 `<loc>` 均为 https；llms/robots 同步
- [ ] 首页/信息页/目录页：canonical、hreflang、JSON-LD、og:url/og:image 全为 https
- [ ] 登录 → `Set-Cookie` 带 `Secure`；刷新后会话保持；CORS 允许 `https://rmfood.cn`
- [ ] `certbot renew --dry-run` 通过；`systemctl status certbot.timer` active
- [ ] `frontend/dist` 中 `grep -c 'http://rmfood.cn'` = 0
- [ ] CI smoke 指向真实 https 域名并通过

## 6. 回滚方案

1. 配置级：保留 `nginx.conf.bak`，`docker compose up -d` 用旧配置即可回到纯 80（443 可保留映射，无监听不影响）。
2. 证书级：LE 证书失效不影响 80；可先移除 443 server 块，待问题修复再启用。
3. 应用级：`COOKIE_SECURE` 改回 `false`、`FRONTEND_URL` 改回旧值即可恢复（登录态会重置）。
4. **不要**在未验证前开 HSTS preload；短 `max-age` 可在 5 分钟内回滚。

## 7. 风险与提醒

| 风险 | 影响 | 应对 |
|---|---|---|
| 备案未完成 | 443 被云厂商拦截 | 阶段 0 先查 |
| 安全组未放行 443 | 连接超时/拒绝 | 控制台确认后再实施 |
| 协议迁移不彻底 | 混合内容、canonical 指向 http、收录异常 | 阶段 5 清单逐项验收 |
| HSTS preload | 不可逆，子域必须全 HTTPS | 最后再考虑 |
| 证书 SAN 漏 www | www 访问报错 | 泛域名 `*.rmfood.cn` 已覆盖 www，apex 单独作为 SAN |
| 百度云 AK/SK 泄露 | DNS 记录可被篡改 | 只用「仅 DNS 读写」子用户；`.env` 权限 600 且不入库；定期轮换 |
| 明文口令入库 | 服务器可被直接接管 | **P0 安全整改**：轮换 root/DB/SMTP 口令并移出仓库 |

---

## 8. 服务器执行清单（阶段 1–5，可直接粘贴）

```bash
# 0) 把本仓库同步到 /opt/rmfood（沿用现有发布流程），并备份 nginx 配置
cd /opt/rmfood
cp deploy/nginx/nginx.conf deploy/nginx/nginx.conf.bak

# 1) 写入百度云 DNS 凭据（仅 DNS 读写子用户；勿提交仓库）
printf 'Baidu_AK=你的AK\nBaidu_SK=你的SK\n' >> deploy/.env
chmod 600 deploy/.env

# 2) 先用 LE staging 验证插件与 DNS 权限（不占正式配额、浏览器不信任）
bash deploy/scripts/issue_cert.sh --staging

# 3) 验证通过后正式签发（会覆盖 staging 证书）
bash deploy/scripts/issue_cert.sh

# 4) 启用 443：一次性容器跑 nginx -t → 重建 rmfood_web → 端到端验收
#    验收含：HTTP 80 → 301、HTTPS 200 + HTTP/2、HSTS 头、www → apex 301、证书 SAN 含泛域名
bash deploy/scripts/enable_https.sh

# 5) 手工复核（80 已是 301，必须用 https）
curl -sSI https://rmfood.cn/ | head -5
curl -sS https://rmfood.cn/llms.txt | head -3
bash deploy/scripts/verify_geo.sh https://127.0.0.1 --host rmfood.cn

# 6) 观察一周（HSTS 目前 max-age=300）：浏览器控制台无混合内容告警、登录 Set-Cookie 带 Secure
#    稳定后再把 nginx 里的 map $scheme $hsts_value 改为 31536000 + includeSubDomains
```

**回滚**（任一步异常）：
```bash
cp deploy/nginx/nginx.conf.bak deploy/nginx/nginx.conf
docker compose --env-file deploy/.env -f deploy/docker-compose.deploy.yml up -d --no-deps --force-recreate web
```
> 443 证书缺失时 nginx 会启动失败；`enable_https.sh` 的预检就是为了把这种失败挡在重建之前。

## 9. 实际执行记录（2026-12-23，已上线）

> 服务器上没有百度云 DNS AccessKey，因此**没有走 DNS-01**，改用 certbot + HTTP-01 webroot 完成首签；
> DNS-01 方案（`deploy/scripts/issue_cert.sh`）保留为可选路径，拿到 AK/SK 后可用它换成泛域名证书。

| 步骤 | 实际操作 |
|:--|:--|
| 备份 | `deploy/{nginx/nginx.conf,docker-compose.deploy.yml,Dockerfile.deploy,.env}` 均加了 `*.bak_pre_https_20261223_143508` |
| 前端产物 | 上传本地 `dist`（含 `spa.html`）→ 覆盖 `/opt/rmfood/frontend/dist`，并上传 `public/{llms,llms-full,robots,sitemap}` |
| 引导证书 | 先写一张 2 天期自签证书，保证 nginx 能带 443 启动（避免「配好 443 却没有证书 → nginx 起不来 → 80 一起挂」） |
| 镜像 | `docker compose build web` + `up -d --no-deps --force-recreate web` |
| 签发 | `apt install certbot` → `certbot certonly --webroot -w /opt/rmfood/deploy/acme-webroot -d rmfood.cn -d www.rmfood.cn` |
| 生效 | 证书复制到 `deploy/certs/` → `docker exec rmfood_web nginx -s reload` |
| 续期 | `certbot.timer` 已启用（次日 00:02 首次触发），钩子 `renewal-hooks/deploy/rmfood-copy.sh` 同步证书并 reload |
| 应用 | `deploy/.env` 改 `FRONTEND_URL=https://rmfood.cn`、`COOKIE_SECURE=true`，重建 backend（CORS 实测 `["https://rmfood.cn"]`） |

**上线验收（外网实测）**：

| 项 | 结果 |
|:--|:--|
| `http://rmfood.cn/` | `301` → `https://rmfood.cn/` |
| `https://rmfood.cn/` | `200`，`Strict-Transport-Security: max-age=300` |
| `https://www.rmfood.cn/` | `301` → `https://rmfood.cn/` |
| 证书 | Let's Encrypt，`ssl_verify=0`（链完整），SAN 含 `rmfood.cn` + `www.rmfood.cn` |
| 服务端 ALPN | HTTP/2（`curl -I https://127.0.0.1` 返回 `HTTP/2 200`；Windows 自带 curl 不支持 h2，故外网探测显示 1.1） |
| GEO 资产 | `/llms.txt` `200 text/plain`、`/llms-full.txt` `200`、`/sitemap.xml` `200 text/xml`、`/sitemap-news.xml` `200`（后端代理） |
| 页面 | `/`、`/en`、`/de`、`/docs`、`/landing` 均 `200`；`/docs/` `301` → `/docs` |
| 混合内容 | 首页 HTML 中 `http://` 出现 **0** 次，canonical 为 `https://rmfood.cn/` |
| 续期演练 | `certbot renew --dry-run` 成功，且 staging 证书被钩子守卫拦下，线上证书未被替换 |

**仍待观察**：HSTS 一周后升 `31536000; includeSubDomains`（preload 不做）；建议在百度云控制台确认 443 安全组对 `0.0.0.0/0` 放行（已验证外网可达）。
## 附：一句话回答「怎么解决 HTTPS」

**先确认备案与安全组 443，再用 acme.sh + DNS-01（百度云 AK/SK）给 `rmfood.cn` + `*.rmfood.cn`
签一张泛域名证书，在现有 Docker nginx 上加 443 server 块与 80→443 301，同时把全站 276+ 处
`http://` 收敛到 `SITE_ORIGIN` 常量并迁移 canonical/sitemap/llms，最后用 acme.sh crontab
自动续期 + 到期告警。** 预计 4–5 人日，零证书成本，回滚路径清晰。
