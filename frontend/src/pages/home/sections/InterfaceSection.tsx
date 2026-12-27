/**
 * InterfaceSection — 首页「系统界面」图版组（3 格界面实拍）
 *
 * 为什么要有这一节：此前首页只有 1 张孤立的实拍（研发链路那一节），
 * 没有图版系列、没有索引编号、没有统一的框规 —— 读起来是「随手贴的一张截图」
 * 而不是设计过的图版体系。本节把界面实拍做成一组可整齐编号的图版。
 *
 * 三格的选题（2026-12 重拍）：「判断 → 数据 → 证据」
 *   01 智能助手   —— 平台替人做判断的地方（对话 + 配方生成计数）
 *   02 配方管理   —— 平台替人存数据的地方（列表 + 成分/版本/状态）
 *   03 案例库     —— 平台替人留证据的地方（分类筛选 + 案例卡片）
 * 三者共用同一套外壳（左侧导航 + 顶部工具条），所以这一行证明的是
 * 「同一套界面」，不是三张功能拼贴 —— 这正是本节标题的承诺。
 *
 * 为什么不再拍登录页：登录页没有导航栏，是三格里唯一「不是产品内部」的画面，
 * 放进来会让整行读成「一个门 + 两个系统」，而不是一个产品；且登录页不含任何数据，
 * 与「数据与判断都在同一处可查」这句标题无关。
 *
 * 拍法（可复现）：亮色主题、zh-CN、1440×867 CSS px @ DPR 2、侧栏展开、
 * 滚动条隐藏、动画冻结、scrollY=0。产物 768×462（2× 显示尺寸，346.67px 格宽
 * 有 10.8% 余量）；三张逐像素采样均为亮底，无深色应用外壳，故不需要任何裁切。
 *
 * 纪律：图注写明「示例数据，非实际业务指标」；文字仅描述界面的构成，不含功效暗示。
 * 图版一律 lazy / async / low priority（不在首屏）、方角、无投影、1px 描边。
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
// 阶段 3-5：节骨架收敛到 SectionShell（section / 容器 / head / eyebrow / h2 / lead）
import { SectionShell } from './SectionShell';
// Sprint 1：放大查看（dialog + 文字标注）。三格共用同一套键盘契约，
// 不另造焦点陷阱 —— 组件内已实现 Esc / Tab 循环 / 关闭回焦。
import { ProductPlateDialog } from './ProductPlateDialog';
// 2026-12 重拍：原三张为 login/settings/theme，其中前两张字节完全相同（同一张登录图），
// 于是 01 与 02 显示的是同一画面、03 的源图比例 2.12:1 又被 cover 裁掉 21.7% 宽度。
// 现在三张都是当前构建的实拍，比例 768×462（1525/918 的等比值，裁切量 0.05px）。
import aiShot from '@/assets/product-ai.webp';
import formulasShot from '@/assets/product-formulas.webp';
import casesShot from '@/assets/product-cases.webp';

const ITEMS = [
  { key: 'ai', shot: aiShot },
  { key: 'formulas', shot: formulasShot },
  { key: 'cases', shot: casesShot },
] as const;

export function InterfaceSection() {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const openItem = openIndex === null ? null : (ITEMS[openIndex] ?? null);

  return (
    <SectionShell
      prefix="hp-if"
      baseClass="hp-interface"
      sectionId="hp-interface"
      eyebrow={t('pages.home.interface.eyebrow')}
      title={t('pages.home.interface.title')}
      lead={t('pages.home.interface.lead')}
    >
      <div className="hp-if-grid">
        {ITEMS.map((it, i) => (
          <figure
            key={it.key}
            className={`hp-if-cell hp-reveal hp-reveal-delay-${(i % 3) + 1}`}
          >
            <figcaption className="hp-if-cap">
              <span className="hp-if-index" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="hp-if-name">{t(`pages.home.interface.items.${i}.name`)}</span>
            </figcaption>
            <img
              src={it.shot}
              alt={t(`pages.home.interface.items.${i}.alt`)}
              width={768}
              height={462}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
            />
            <p className="hp-if-desc">{t(`pages.home.interface.items.${i}.desc`)}</p>
            {/* 放大查看：抽屉里给大图 + 三条文字标注（左导航 / 顶栏 / 主体区）。
                只做一个控制点，不把图片本身也做成可点 —— 两个 tab 停靠点
                指向同一个抽屉，键盘用户要多按一次 Tab 才知道它们是同一件事。 */}
            <button
              type="button"
              id={`hp-if-zoom-${i}`}
              className="hp-if-zoom"
              aria-haspopup="dialog"
              onClick={() => setOpenIndex(i)}
            >
              {t('pages.home.interface.zoom')}
            </button>
          </figure>
        ))}
      </div>
      {openItem && (
        <ProductPlateDialog
          src={openItem.shot}
          name={t(`pages.home.interface.items.${openIndex}.name`)}
          alt={t(`pages.home.interface.items.${openIndex}.alt`)}
          body={t(`pages.home.interface.items.${openIndex}.body`)}
          index={openIndex ?? 0}
          triggerId={`hp-if-zoom-${openIndex}`}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </SectionShell>
  );
}
