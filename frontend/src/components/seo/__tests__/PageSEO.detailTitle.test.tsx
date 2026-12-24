/**
 * PageSEO 在详情页上不能改写 <title>。
 *
 * 背景：详情页标题由 TitleManager 统一成「名称 · 类型 · 站点名」（名称是数据到达后
 * 才登记的动态值）。PageSEO 若也写 document.title，就会变成「名称 · 站点名」，
 * 两套写法还会互相闪。这里锁住「详情页只出 head、不碰 title」这一契约。
 */
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/i18n';
import i18n from '@/i18n';
import PageSEO from '../PageSEO';
import { applyDocumentTitle, setDynamicTitle } from '@/utils/documentTitle';

const ORIGINAL_PATH = window.location.pathname;

function goTo(path: string) {
  window.history.pushState({}, '', path);
}

describe('PageSEO 与详情页标题', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN');
    document.head
      .querySelectorAll('link[rel="canonical"], meta[name="robots"], meta[name="description"]')
      .forEach((el) => el.remove());
  });

  afterEach(() => {
    goTo(ORIGINAL_PATH);
  });

  it('详情页：canonical 与 description 照常写入，但 title 保持 TitleManager 的写法', () => {
    goTo('/peptide-dictionary/LP-01');
    setDynamicTitle('/peptide-dictionary/LP-01', '乳源三肽');
    applyDocumentTitle('/peptide-dictionary/LP-01');
    const before = document.title;
    expect(before).toContain('乳源三肽');

    render(
      <PageSEO
        path="/peptide-dictionary/LP-01"
        title="乳源三肽"
        description="多肽摘要"
        localized
      />,
    );

    expect(document.title).toBe(before);
    expect(document.title).not.toBe('乳源三肽 · 莱茵分子');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://rmfood.cn/peptide-dictionary/LP-01',
    );
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      '多肽摘要',
    );

    setDynamicTitle('/peptide-dictionary/LP-01', null);
  });

  it('公开页：title 仍由 PageSEO 写成「页面名 · 站点名」', () => {
    goTo('/docs');
    render(<PageSEO path="/docs" description="帮助文档" />);
    expect(document.title).toBe('帮助文档 · 莱茵分子');
  });
});
