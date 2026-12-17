/**
 * InterfaceSection — 首页「系统界面」图版组（3 格界面实拍）
 *
 * 为什么要有这一节：此前首页只有 1 张孤立的实拍（研发链路那一节），
 * 没有图版系列、没有索引编号、没有统一的框规 —— 读起来是「随手贴的一张截图」
 * 而不是设计过的图版体系。本节把界面实拍做成一组可整齐编号的图版。
 *
 * 截图统一取**亮色主题**（用户要求）：login-light-mode / settings-page-fix /
 * theme-fix-success —— 三张逐像素采样均为亮底（96% / 96% / 94% 亮），
 * 且都**没有**深色应用外壳（通体白底），故不需要任何裁切。
 * 三张源尺寸：1525×918 / 1525×918 / 1920×905（第三张更宽，由 object-fit: cover
 * 统一到格子的 1525/918 比例，避免各格高矮不一）。
 *
 * 纪律：图注写明「示例数据，非实际业务指标」；文字仅描述界面的构成，不含功效暗示。
 * 图版一律 lazy / async / low priority（不在首屏）、方角、无投影、1px 描边。
 */
import { useTranslation } from 'react-i18next';
// 阶段 3-5：节骨架收敛到 SectionShell（section / 容器 / head / eyebrow / h2 / lead）
import { SectionShell } from './SectionShell';
// 阶段 1-8：改为 WebP 并降到 2× 显示尺寸。
// 原图 1525×918 / 1920×905，而实际显示只有 384×231 —— 也就是 4–5 倍超采样，
// 402 KB 的 PNG 里有约 90% 的像素永远不会被看到。现在 768 宽（DPR 2 刚好够）：
// 402 KB → 45 KB。宽高属性保持不变，避免首帧布局跳动。
import logingShot from '@/assets/product-login.webp';
import settingsShot from '@/assets/product-settings.webp';
import themeShot from '@/assets/product-theme.webp';

const ITEMS = [
  { key: 'loging', shot: logingShot },
  { key: 'settings', shot: settingsShot },
  { key: 'theme', shot: themeShot },
] as const;

export function InterfaceSection() {
  const { t } = useTranslation();

  return (
    <SectionShell
      prefix="hp-if"
      baseClass="hp-interface"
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
              width={1525}
              height={918}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
            />
            <p className="hp-if-desc">{t(`pages.home.interface.items.${i}.desc`)}</p>
          </figure>
        ))}
      </div>
    </SectionShell>
  );
}
