"""生产环境媒体（/uploads）可达性守护。

为什么需要这个测试
------------------
`food_materials.image_url` 是**相对后端主机**的路径
（`/uploads/products/peptides/牡蛎肽粉_1x1.webp`）。前端与后端同源部署时，
浏览器按前端 origin 拼出 `/uploads/...`，所以**前端 origin 上必须有 `/uploads`
反向代理**，否则图片全部取不到。

缺这个块的后果不是干净的 404，而是**更隐蔽的坏图**：请求落进 SPA 回退
（`location /` → `try_files $uri $uri/ /index.html`），nginx 返回 `index.html`，
状态 200、`Content-Type: text/html`。浏览器按图片解析失败 → 破图，而 Network
面板显示 200，排查时极易误判成"图片文件不存在"。

本测试守四件事：
1. 每个「服务 SPA + 代理 /api/」的 nginx 配置，都必须有 `location /uploads/`。
2. 该块必须**转发给后端**，不能用 `alias /app/uploads/` 之类指向容器内不存在的
   目录（`docker/nginx/nginx-lan.conf` 曾是这样，而 nginx 容器并未挂载 uploads 卷）。
3. 打进生产前端镜像的那份配置（各 Dockerfile 里 COPY 的那份）必须被本测试覆盖
   —— 否则改的是别处，真正发出去的那份仍然缺块。
4. `/uploads` 的缓存时长不能长到让「原地覆盖同名图」看不见（图片按产品名命名，
   不是内容哈希，换图不改名是常态）。

关于 nosniff 的更正（2026-12-21 核查轮）
-----------------------------------------
上一轮曾断言「nginx 的 add_header 不继承会让 /uploads 丢掉后端发的 nosniff」——
**这个结论是错的**。nginx 的 add_header 不继承剥掉的是 **server 块级的 add_header**，
不会剥上游响应头；后端 `SecurityHeadersMiddleware`（`backend/app/core/security/
security_middleware.py`）对**所有**响应都发 `X-Content-Type-Options: nosniff`，
实测 `/uploads` 直连与经 Vite 代理都能看到该头。
配置里 `/uploads` 块内的 `add_header X-Content-Type-Options "nosniff"` 仍然保留，
但它的定位是**纵深防御**（万一将来上游换成不发该头的服务），不是修复回归。
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]  # backend/tests/unit -> repo root

# 已知会「服务 SPA + 代理 /api/」的 nginx 配置。新增部署入口时必须补进来。
NGINX_CONFS = [
    ROOT / "frontend/docker/nginx.conf",          # 生产前端镜像（被多个 Dockerfile 烧进去）
    ROOT / "deploy/nginx/nginx.conf",             # deploy/ 生产部署（真实入口）
    ROOT / "docker/nginx/nginx-lan.conf",         # 根 docker-compose.yml 挂载（CI 路径）
    ROOT / "docker/nginx/nginx-ssl-agnet.conf",   # SSL 版宿主机反代
    ROOT / "conf/nginx.conf",                     # 本机手工 nginx
    ROOT / "conf/nginx-local.conf",
]

# 已知的「活」compose 入口。`docker/compose.prod.yml` 是死配置（零调用，且任何
# 解析基准下都凑不齐挂载目标），刻意不列入——列进来只会让守护测一个没人跑的文件。
LIVE_COMPOSES = [
    ROOT / "deploy/docker-compose.deploy.yml",
    ROOT / "docker-compose.yml",
]

# Dockerfile 的**真实**构建上下文。不要写成「多个候选基址里有一个存在就算过」——
# 那正是 2026-12-21 核查轮抓到的假守护：`COPY nginx.conf` 写错时，候选里的
# `frontend/docker/` 仍存在，断言照样通过，而真实构建会在第二阶段直接失败。
DOCKERFILE_CONTEXTS = {
    "Dockerfile": ROOT,
    "Dockerfile.frontend-only": ROOT,
    "Dockerfile.optimized": ROOT,
    "Dockerfile.backend-only": ROOT,
    "deploy/Dockerfile.deploy": ROOT,
    "frontend/Dockerfile": ROOT / "frontend",
    "frontend/Dockerfile.frontend": ROOT / "frontend",
    "frontend/docker/Dockerfile.prod": ROOT / "frontend",
}

BACKEND_HOST_HINT = re.compile(r"backend", re.IGNORECASE)


def _location_blocks(text: str, name: str) -> list[str]:
    """取出所有 `location <name> { ... }` 的块体（花括号配平）。"""
    blocks: list[str] = []
    for match in re.finditer(rf"location\s+{re.escape(name)}\s*\{{", text):
        depth = 0
        start = match.end() - 1
        for i in range(start, len(text)):
            if text[i] == "{":
                depth += 1
            elif text[i] == "}":
                depth -= 1
                if depth == 0:
                    blocks.append(text[start + 1 : i])
                    break
    return blocks


def _existing_confs() -> list[Path]:
    return [path for path in NGINX_CONFS if path.exists()]


def test_conf_list_is_not_empty_and_covers_prod_image():
    """配置清单不能是空跑；且必须覆盖打进生产前端镜像的那份。"""
    existing = _existing_confs()
    assert existing, "一个 nginx 配置都没找到，测试等于没跑"
    assert ROOT / "frontend/docker/nginx.conf" in existing, (
        "生产前端镜像的 nginx.conf 不在守护范围内"
    )


def _dockerfile_candidates() -> list[Path]:
    candidates: list[Path] = []
    for base in (ROOT, ROOT / "frontend", ROOT / "frontend/docker", ROOT / "deploy"):
        candidates.extend(sorted(base.glob("Dockerfile*")))
    return candidates


def test_dockerfile_prod_bakes_the_conf_we_check():
    """每个会 COPY nginx 配置的 Dockerfile，都必须按**真实构建上下文**解析成功。

    这条防的是「改了 A 份配置，但发出去的是 B 份」：
      - `COPY` 的源文件在真实构建上下文下不存在 → 镜像构建直接失败，修好的配置发不出去
      - `COPY` 的源文件存在但没修 → 线上仍然缺 `/uploads`，图片照样坏

    ⚠️ 必须用 Dockerfile 的**真实**构建上下文解析。2026-12-21 核查轮抓到过假守护：
    旧写法枚举「仓库根 / frontend / frontend/docker」三个候选，只要任意一个存在
    就通过 —— 于是把 `frontend/Dockerfile.frontend` 改回 `COPY nginx.conf`（真实构建
    必失败）时，第三个候选 `frontend/docker/nginx.conf` 存在，测试仍然 22/22 全绿。
    """
    guarded = {p.resolve() for p in _existing_confs()}
    checked = 0
    unregistered: list[str] = []

    for dockerfile in _dockerfile_candidates():
        rel = dockerfile.relative_to(ROOT).as_posix()
        text = dockerfile.read_text(encoding="utf-8")
        sources = re.findall(r"^\s*COPY\s+(\S*nginx[^\s]*\.conf)\s+", text, re.MULTILINE)
        if not sources:
            continue

        base = DOCKERFILE_CONTEXTS.get(rel)
        if base is None:
            unregistered.append(rel)
            continue
        for src in sources:
            resolved = (base / src).resolve()
            assert resolved.exists(), (
                f"{rel} 的 `COPY {src}` 在真实构建上下文 {base.relative_to(ROOT) if base != ROOT else '.'}/ "
                f"下解析为 {resolved}，文件不存在 —— docker build 会在该阶段直接失败，"
                "修好的 nginx 配置永远发不出去。"
            )
            assert resolved in guarded, (
                f"{rel} 烧进去的是 {resolved.relative_to(ROOT)}，"
                "它不在 NGINX_CONFS 守护清单里 —— 请把该文件补进 NGINX_CONFS"
            )
            checked += 1

    assert not unregistered, (
        "以下 Dockerfile 会 COPY nginx 配置，但没有登记构建上下文，"
        f"测试无法验证其路径是否正确：{unregistered}。"
        "请在 DOCKERFILE_CONTEXTS 中登记（上下文取自对应 compose 的 build.context 或 Dockerfile 位置）。"
    )
    assert checked, "没有任何 Dockerfile 的 nginx COPY 被检查到，测试等于没跑"


def test_live_compose_nginx_mounts_resolve_against_compose_dir():
    """「活」compose 入口挂载的 nginx 配置必须存在，且在守护清单内。

    解析基准按 Docker Compose 官方规则：相对路径以**第一个 `-f` 文件所在目录**
    为基准。所以 `deploy/docker-compose.deploy.yml` 的 `./nginx/nginx.conf` →
    `deploy/nginx/nginx.conf`；根 `docker-compose.yml` 的
    `./docker/nginx/nginx-lan.conf` → `docker/nginx/nginx-lan.conf`。

    不再「compose 目录与仓库根两种都试」—— 那种宽松写法会掩盖真实的路径口径错误。
    `docker/compose.prod.yml` 是零调用的死配置，不列入（见文件头 LIVE_COMPOSES 注释）。
    """
    guarded = {p.resolve() for p in _existing_confs()}
    checked = 0
    for compose in LIVE_COMPOSES:
        assert compose.exists(), f"活 compose 入口不存在：{compose.relative_to(ROOT)}"
        text = compose.read_text(encoding="utf-8")
        mounts = re.findall(
            r"^\s*-\s*(\./[^\s:]*nginx[^\s:]*\.conf):", text, re.MULTILINE
        )
        assert mounts, f"{compose.relative_to(ROOT)} 没有挂载任何 nginx 配置"
        for mount in mounts:
            resolved = (compose.parent / mount).resolve()
            assert resolved.exists(), (
                f"{compose.relative_to(ROOT)} 挂载 {mount} → {resolved}，文件不存在。"
                "Docker Compose 以 compose 文件所在目录为基准解析相对路径"
            )
            assert resolved in guarded, (
                f"{compose.relative_to(ROOT)} 挂载 {mount} → "
                f"{resolved.relative_to(ROOT)}，不在 NGINX_CONFS 守护清单里"
            )
            checked += 1
    assert checked, "没有任何 compose 挂载被检查到，测试等于没跑"


@pytest.mark.parametrize("conf", _existing_confs(), ids=lambda p: str(p.relative_to(ROOT)))
def test_spa_conf_proxies_uploads(conf: Path):
    """服务 SPA 的 nginx 必须把 /uploads 转发给后端。"""
    text = conf.read_text(encoding="utf-8")
    if "location /" not in text:
        pytest.skip("该配置不服务 SPA")

    blocks = _location_blocks(text, "/uploads/")
    assert blocks, (
        f"{conf.relative_to(ROOT)} 缺少 `location /uploads/` 块。\n"
        "  后果：/uploads/* 落进 SPA 回退，返回 index.html（200 + text/html），\n"
        "        图片全部显示为破图，Network 面板却是 200，极难排查。"
    )

    body = blocks[0]
    assert "proxy_pass" in body, (
        f"{conf.relative_to(ROOT)} 的 /uploads 块没有 proxy_pass —— 媒体文件由后端提供，"
        "不应在 nginx 侧另找一个目录去读"
    )
    assert not re.search(r"^\s*alias\s+/app/", body, re.MULTILINE), (
        f"{conf.relative_to(ROOT)} 用 `alias /app/...` 指向容器内不存在的目录。\n"
        "  nginx 容器只挂载了 default.conf 与 ssl，uploads 卷挂在 backend 容器上。"
    )
    proxy_line = next(line for line in body.splitlines() if "proxy_pass" in line)
    assert BACKEND_HOST_HINT.search(proxy_line), (
        f"{conf.relative_to(ROOT)} 的 /uploads 没转发给后端：{proxy_line.strip()}"
    )
    assert "/uploads" in proxy_line, (
        f"{conf.relative_to(ROOT)} 的 proxy_pass 丢了 /uploads 路径：{proxy_line.strip()}"
    )


@pytest.mark.parametrize("conf", _existing_confs(), ids=lambda p: str(p.relative_to(ROOT)))
def test_uploads_block_keeps_nosniff(conf: Path):
    """/uploads 块里加了 add_header，就顺手把 nosniff 也补上（纵深防御，不是修复）。

    更正说明（2026-12-21 核查轮）：上一轮写这条测试时以为「nginx add_header 不继承
    会让 /uploads 丢掉后端发的 nosniff」——**那是误判**。add_header 不继承剥掉的是
    server 块级 add_header，不会剥上游响应头；后端 SecurityHeadersMiddleware 对所有
    响应都发 nosniff，实测 /uploads 直连与经代理都能看到该头。

    保留这条断言的价值：万一将来某个 /uploads 上游不再发该头，配置层仍有兜底。
    若某份配置的 /uploads 块完全不加 add_header，则跳过（此时 server 级头正常继承）。
    """
    text = conf.read_text(encoding="utf-8")
    for body in _location_blocks(text, "/uploads/"):
        if "add_header" not in body:
            continue
        assert "X-Content-Type-Options" in body, (
            f"{conf.relative_to(ROOT)} 的 /uploads 块声明了 add_header，"
            "按本项目的纵深防御约定应同时声明 X-Content-Type-Options \"nosniff\""
        )


@pytest.mark.parametrize("conf", _existing_confs(), ids=lambda p: str(p.relative_to(ROOT)))
def test_uploads_cache_is_short_enough(conf: Path):
    """/uploads 的缓存时长不能太长：图片按**产品名**命名，不是内容哈希。

    甲方要求「图片用产品名称命名」，运维换图最可能的动作是**原地覆盖同名文件**。
    一旦 max-age 太长，用户会在浏览器里看到旧图，且没有强制刷新入口。
    上限 300s，配合后端已有的 ETag 走 304（肽粉图仅 5.6KB，304 比传图便宜）。
    """
    text = conf.read_text(encoding="utf-8")
    for body in _location_blocks(text, "/uploads/"):
        match = re.search(r"max-age=(\d+)", body)
        if not match:
            continue
        max_age = int(match.group(1))
        assert max_age <= 300, (
            f"{conf.relative_to(ROOT)} 的 /uploads 缓存 {max_age}s，超过 300s 上限。\n"
            "  文件名是产品名不是内容哈希，原地覆盖换图时用户会被旧缓存挡住。"
        )


@pytest.mark.parametrize("conf", _existing_confs(), ids=lambda p: str(p.relative_to(ROOT)))
def test_conf_braces_balanced(conf: Path):
    """编辑过的配置必须花括号配平（本机没有 nginx，做不了 `nginx -t` 的替代）。"""
    text = conf.read_text(encoding="utf-8")
    # 去掉注释里的花括号，避免误判
    stripped = re.sub(r"#[^\n]*", "", text)
    assert stripped.count("{") == stripped.count("}"), (
        f"{conf.relative_to(ROOT)} 花括号不配平："
        f"{stripped.count('{')} 个 '{{' vs {stripped.count('}')} 个 '}}'"
    )


def test_vite_dev_proxy_matches_nginx_rule():
    """开发期 Vite 代理与生产 nginx 规则必须同形，否则「本地好用、上线坏图」。"""
    vite = ROOT / "frontend/vite.config.ts"
    assert vite.exists()
    text = vite.read_text(encoding="utf-8")
    assert "'/uploads/'" in text or '"/uploads/"' in text, (
        "vite.config.ts 缺 /uploads/ 代理 —— 开发期图片就会 404"
    )
