"""食源活性多肽目录图片映射（/peptide-dictionary 页面图位的数据落点）。

背景
----
目录页与辞条页读 `frontend/src/knowledge/peptide-catalog.json` 的
`catalogItemImageUrl` / `catalogItemHeroImageUrl`；这两处只是文件路径，
采集来源、处理方式、哈希与许可备注没有地方可查。本表把「辞条 → 图片 → 来源」
落到数据库，供后台、审计与后续替换使用。

字段口径
--------
- ``catalog_item_code``：辞条编号（LP-01…LP-60），唯一，幂等键；
- ``image_1x1_path``：列表卡 1:1 图（站内相对路径，落 backend/uploads/products/peptides/）；
- ``image_4x3_path``：辞条页 hero 4:3 图（落 frontend/public/peptides/）；
- ``source_url`` / ``source_title``：采集页地址与页面标题，公开网络图为厂商自述，非独立检测；
- ``render_mode``：``white``（浅底软过渡裁切）/ ``key``（彩色底键出）；
- ``sha256_1x1``：页面 1:1 文件哈希，用于验收文件未被替换。
"""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base
from app.models.utils import now_utc_mapped


class PeptideCatalogImage(Base):
    """辞条图片映射：一条辞条一行。"""

    __tablename__ = "peptide_catalog_images"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    catalog_item_code: Mapped[str] = mapped_column(
        String(16), unique=True, index=True, nullable=False, comment="辞条编号 LP-01…LP-60"
    )
    catalog_item_name: Mapped[str] = mapped_column(String(120), nullable=False, comment="辞条中文名")
    category_id: Mapped[str] = mapped_column(String(32), nullable=False, comment="来源分类 milk/plant/animal/aquatic/other")
    stem: Mapped[str] = mapped_column(String(160), nullable=False, comment="图片文件基名（品名）")
    image_1x1_path: Mapped[str] = mapped_column(
        String(255), nullable=False, comment="1:1 页面图站内路径 /peptides/<品名>_1x1.webp"
    )
    image_4x3_path: Mapped[str] = mapped_column(
        String(255), nullable=False, comment="4:3 hero 图站内路径 /peptides/<品名>_4x3.webp"
    )
    source_url: Mapped[str | None] = mapped_column(Text, comment="采集页地址")
    source_title: Mapped[str | None] = mapped_column(Text, comment="采集页标题（厂商自述）")
    source_kind: Mapped[str] = mapped_column(
        String(24), nullable=False, default="web_product", comment="来源类型：vendor_product / web_product / representative"
    )
    render_mode: Mapped[str | None] = mapped_column(String(16), comment="渲染模式 white / key")
    sha256_1x1: Mapped[str | None] = mapped_column(String(64), comment="1:1 文件 SHA256")
    collected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_utc_mapped, nullable=False, comment="采集时间"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False
    )
