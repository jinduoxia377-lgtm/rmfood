"""RMFOOD 研究合作/数据协作询价（collaboration inquiry）模型

持久化企业首页"研究合作 / 数据合作"表单提交的**中性联系意向**，供商务/科研
团队后续分诊（triage）。

合规定位（重要）:
- 这是**研究合作联系登记**，不是消费者医疗诉求/不良反应上报通道。
- 表单仅收集联系方式 + 合作意向 + 一段自由文本；**不存储任何健康声明、疾病
  主诉或疗效诉求**。后端不做任何医学解读，也不触发任何健康相关自动化流程。
- `consent`（是否同意被联系）为 GDPR/隐私风格的必填同意位，只有显式同意
  （consent=True）的提交才允许入库。

业务流程:
1. 首页合作表单提交 → POST /api/v1/collaboration/inquiries
   → 插入 collaboration_inquiries（status=new）
2. 商务/科研团队后台分诊 → 标记 status=contacted / closed（后续管理端点）

幂等与防滥用（沿用 pre_register 的部分唯一索引 + 冷却模式）:
- 同一邮箱仅允许一条「待处理(new)」询价（部分唯一索引 on lower(email)），
  重复提交返回已有记录 → 幂等，不产生重复行；
- cooldown_until 提供提交级冷却（邮箱维度），冷却期内重复提交返回 409。
"""
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Index,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.utils import now_utc_mapped

from .base import Base


class CollaborationInquiryStatus:
    """询价分诊状态（字符串枚举，避免依赖 enums 模块额外改动）"""
    NEW = "new"
    CONTACTED = "contacted"
    CLOSED = "closed"


class CollaborationInquiry(Base):
    __tablename__ = "collaboration_inquiries"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    # ── 联系人信息 ──
    name: Mapped[str] = mapped_column(String(120), nullable=False, comment="联系人姓名")
    email: Mapped[str] = mapped_column(String(200), nullable=False, index=True, comment="工作邮箱（统一小写存储）")
    organization: Mapped[str | None] = mapped_column(String(200), comment="所属机构/公司（选填）")
    phone: Mapped[str | None] = mapped_column(String(40), comment="联系电话（选填）")
    # ── 询价内容 ──
    inquiry_type: Mapped[str] = mapped_column(
        String(32), nullable=False,
        comment="合作类型: research / partnership / data / other",
    )
    message: Mapped[str] = mapped_column(Text, nullable=False, comment="合作意向说明（中性文本，不含健康声明）")
    consent: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False,
        comment="用户是否同意被联系（隐私/GDPR 风格必填同意位）",
    )
    # ── 分诊状态机 ──
    status: Mapped[str] = mapped_column(
        String(20), default=CollaborationInquiryStatus.NEW, nullable=False, index=True
    )
    # ── 冷却与防滥用 ──
    cooldown_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    attempt_count: Mapped[int] = mapped_column(SmallInteger, default=0, nullable=False)
    # ── 审计 ──
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_utc_mapped, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped, nullable=False
    )

    __table_args__ = (
        Index("idx_collaboration_status_created", "status", "created_at"),
        # 同一邮箱仅允许一条待处理(new)询价，防重复提交（清洗历史数据见迁移脚本）
        Index(
            "uq_collaboration_active_email",
            text("lower(email)"),
            unique=True,
            postgresql_where=text("status = 'new'"),
        ),
        Index("idx_collaboration_email_status", "email", "status"),
    )

    def __repr__(self) -> str:
        return (
            f"<CollaborationInquiry(id={self.id}, email={self.email!r}, "
            f"inquiry_type={self.inquiry_type!r}, status={self.status})>"
        )
