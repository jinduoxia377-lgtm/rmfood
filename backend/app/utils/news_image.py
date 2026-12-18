"""莱茵新闻图片上传处理（A16，03-backend.md §6.2）

职责（安全契约，缺一不可）：
1. **大小上限 8MB**（与 02-frontend.md 前端校验一致）→ 413 ``IMAGE_TOO_LARGE``。
2. **魔数检测**：只认 JPEG / PNG / WebP（``file_security.detect_file_mime_from_content``）；
   SVG / GIF / BMP / TIFF 一律拒绝 → 415 ``UNSUPPORTED_IMAGE_TYPE``。
3. **Pillow 二次编码**：``verify()`` → 重新 ``open`` → ``convert("RGB")`` →
   ``thumbnail((1920, 1920))`` → WebP(quality=85)；重新编码天然剥离 EXIF/ICC/GPS，
   不保留原文件（防隐写/防 polyglot 文件）。
4. **解压炸弹防护**：``Image.MAX_IMAGE_PIXELS = 40_000_000``（约 40MP），超限拒绝。
5. **存储路径**：``backend/uploads/news/{yyyy}/{mm}/{uuid4().hex}.webp``
   （``uploads`` 已在 main.py 挂到 ``/uploads``）；文件名全 UUID，不保留原名，
   杜绝路径穿越（参考 ``attachments.py``）。
6. 返回 ``{url, width, height, mime, size}``，``url`` 是站内相对路径
   ``/uploads/news/...``（前端直接可用，换域名/换 CDN 不需要改库）。

不做的事：不改 ``file_security.validate_image_file`` 的行为（其它模块依赖它的
400 ``FILE_TOO_LARGE`` 语义）；新闻上传在调用它之前先做 413/415 归一化。
"""
from __future__ import annotations

import io
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

from .file_security import detect_file_mime_from_content, validate_image_file

logger = logging.getLogger(__name__)

#: 上传上限 8MB（02-frontend.md §5 客户端上限 8MB，§6.2 服务端一致）
NEWS_IMAGE_MAX_BYTES = 8 * 1024 * 1024

#: 允许的图片类型（SVG/GIF/BMP/TIFF 明确拒绝）
NEWS_IMAGE_ALLOWED_MIME = ("image/jpeg", "image/png", "image/webp")

#: 输出格式与质量
NEWS_IMAGE_OUTPUT_FORMAT = "WEBP"
NEWS_IMAGE_OUTPUT_MIME = "image/webp"
NEWS_IMAGE_QUALITY = 85
NEWS_IMAGE_MAX_DIMENSION = 1920

#: 解压炸弹防护（40MP）
Image.MAX_IMAGE_PIXELS = 40_000_000

#: 站内 URL 前缀（main.py 把 backend/uploads 挂到 /uploads）
NEWS_UPLOAD_URL_PREFIX = "/uploads/news"

#: backend/ 目录（main.py 的 app_root 同口径：Path(__file__).parent.parent）
_BACKEND_ROOT = Path(__file__).resolve().parents[2]
NEWS_UPLOAD_DIR = _BACKEND_ROOT / "uploads" / "news"


def _too_large() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        detail={
            "error_code": "IMAGE_TOO_LARGE",
            "message": f"图片超过 {NEWS_IMAGE_MAX_BYTES // (1024 * 1024)}MB 上限",
        },
    )


def _unsupported(message: str = "仅支持 JPEG / PNG / WebP 图片") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail={"error_code": "UNSUPPORTED_IMAGE_TYPE", "message": message},
    )


async def _read_upload(file: UploadFile) -> tuple[bytes, str]:
    """读取并校验上传图片（大小 → 魔数），返回 ``(bytes, mime)``。

    先做 413/415 归一化，再交给 ``file_security.validate_image_file`` 做扩展名
    与 Content-Type 的兜底校验（复用既有实现，不改它的错误语义）。
    """
    # 1) 大小（在读取内容前用 seek/tell 判断，避免把超大文件读进内存）
    try:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
    except Exception:  # pragma: no cover - 非标准 UploadFile
        size = 0
    if size > NEWS_IMAGE_MAX_BYTES:
        raise _too_large()

    # 2) 魔数（只读前 32KB 判断）
    head = await file.read(32 * 1024)
    await file.seek(0)
    detected = detect_file_mime_from_content(head)
    if detected not in NEWS_IMAGE_ALLOWED_MIME:
        raise _unsupported()

    # 3) 复用既有校验（扩展名/Content-Type 兜底；它自己的 400 语义保持不变）
    content, mime = await validate_image_file(file, max_size=NEWS_IMAGE_MAX_BYTES)
    if len(content) > NEWS_IMAGE_MAX_BYTES:
        raise _too_large()
    if mime not in NEWS_IMAGE_ALLOWED_MIME:
        raise _unsupported()
    return content, mime


def _reencode(content: bytes) -> tuple[bytes, int, int]:
    """Pillow 二次编码为 WebP（缩略 + 去 EXIF/ICC），返回 ``(webp, w, h)``。"""
    try:
        with Image.open(io.BytesIO(content)) as probe:
            probe.verify()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        logger.warning("[NewsImage] 图片校验失败: %s", exc)
        raise _unsupported("图片内容损坏或格式不受支持")

    try:
        with Image.open(io.BytesIO(content)) as image:
            image.load()
            # 统一转 RGB（丢弃 alpha 之外的元数据；WebP 支持 RGB，白底填充透明区）
            if image.mode in ("RGBA", "LA", "P"):
                rgba = image.convert("RGBA")
                canvas = Image.new("RGB", rgba.size, (255, 255, 255))
                canvas.paste(rgba, mask=rgba.split()[-1])
                converted = canvas
            else:
                converted = image.convert("RGB")
            converted.thumbnail((NEWS_IMAGE_MAX_DIMENSION, NEWS_IMAGE_MAX_DIMENSION))
            buffer = io.BytesIO()
            # 不传 exif/icc_profile → Pillow 不会写入，元数据被彻底剥离
            converted.save(buffer, format=NEWS_IMAGE_OUTPUT_FORMAT, quality=NEWS_IMAGE_QUALITY, method=6)
            return buffer.getvalue(), int(converted.width), int(converted.height)
    except Image.DecompressionBombError as exc:
        logger.warning("[NewsImage] 疑似解压炸弹: %s", exc)
        raise _unsupported("图片像素数超过安全上限")
    except Exception as exc:  # noqa: BLE001 - 编码失败一律 415（不放行原图）
        logger.warning("[NewsImage] 二次编码失败: %s", exc)
        raise _unsupported("图片二次编码失败")


def _target_path(now: datetime | None = None) -> tuple[Path, str]:
    """``uploads/news/{yyyy}/{mm}/{uuid}.webp`` → ``(绝对路径, 相对 URL)``。"""
    now = now or datetime.now(timezone.utc)
    relative = f"{now:%Y/%m}/{uuid.uuid4().hex}.webp"
    absolute = NEWS_UPLOAD_DIR / relative
    return absolute, f"{NEWS_UPLOAD_URL_PREFIX}/{relative}"


def save_news_image(content: bytes, width: int, height: int) -> dict[str, Any]:
    """落盘并返回 ``{url,width,height,mime,size}``（调用方已拿到 WebP bytes）。"""
    absolute, url = _target_path()
    try:
        absolute.parent.mkdir(parents=True, exist_ok=True)
        absolute.write_bytes(content)
    except OSError as exc:  # pragma: no cover - 磁盘异常
        logger.error("[NewsImage] 写入失败 %s: %s", absolute, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error_code": "IMAGE_STORE_FAILED", "message": "图片保存失败"},
        )
    return {
        "url": url,
        "width": width,
        "height": height,
        "mime": NEWS_IMAGE_OUTPUT_MIME,
        "size": len(content),
    }


async def process_news_image(file: UploadFile) -> dict[str, Any]:
    """A16 全流程：校验 → 二次编码 → 落盘 → 返回公开相对 URL 与尺寸。"""
    content, _mime = await _read_upload(file)
    webp, width, height = _reencode(content)
    return save_news_image(webp, width, height)


__all__ = [
    "NEWS_IMAGE_ALLOWED_MIME",
    "NEWS_IMAGE_MAX_BYTES",
    "NEWS_IMAGE_MAX_DIMENSION",
    "NEWS_IMAGE_OUTPUT_MIME",
    "NEWS_UPLOAD_DIR",
    "NEWS_UPLOAD_URL_PREFIX",
    "process_news_image",
    "save_news_image",
]
