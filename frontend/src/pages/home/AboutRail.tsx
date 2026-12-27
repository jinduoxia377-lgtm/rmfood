/**
 * AboutRail — /about-platform 章回轨（起 / 承 / 转 / 展 / 合）
 *
 * 判定与版式全部在 SubpageRail（两个子页共用）；这里只声明本页的五幕与键位。
 * 五幕必须与 AboutPlatformPage.tsx 的 Act 分组、以及页内幕容器的
 * id="hp-about-act-{name}" / data-act="{name}" 一一对应，改一处要改三处。
 */
import { useTranslation } from 'react-i18next';
import { SubpageRail } from './SubpageRail';

const ABOUT_ACTS = ['origin', 'trust', 'method', 'capability', 'audience'] as const;

export function AboutRail() {
  const { t } = useTranslation();
  return (
    <SubpageRail
      acts={ABOUT_ACTS}
      idPrefix="hp-about-act-"
      baseKey="pages.about.acts"
      navLabel={t('pages.about.acts.railLabel')}
    />
  );
}
