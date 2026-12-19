/**
 * CatalogDetailShell — 详情页骨架测试
 *
 * 被多肽与中药材两个详情页复用，改版面时最容易悄悄改坏其中一个。
 * 这里锁两种调用方式：
 *   1. 旧用法只传 sidebar（中药材页）：内容必须落在右栏 <aside> 里；
 *   2. 新用法传 facts / toc / related（多肽页）：DOM 顺序固定为
 *      facts → toc → sidebar → related，移动端靠 CSS order 重排，
 *      因此 DOM 顺序不能变，否则 display:contents 拆开后顺序会跟着乱。
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CatalogDetailShell from '../CatalogDetailShell';

function renderShell(props: Partial<Parameters<typeof CatalogDetailShell>[0]> = {}) {
  return render(
    <CatalogDetailShell
      breadcrumbLabel="面包屑"
      breadcrumb={<span>面包屑内容</span>}
      hero={<header className="catalog-hero"><h1>条目名</h1></header>}
      footer={<div>免责声明</div>}
      {...props}
    >
      <section>正文</section>
    </CatalogDetailShell>,
  );
}

describe('CatalogDetailShell', () => {
  it('只传 sidebar：内容落在右栏 aside，且不渲染 rail 之外的多余槽位', () => {
    const { container } = renderShell({ sidebar: <div>侧栏内容</div> });

    const aside = container.querySelector('.catalog-detail__aside');
    expect(aside).not.toBeNull();
    expect(aside).toHaveTextContent('侧栏内容');

    // 三个新槽位都没传，不应留下空壳节点
    expect(container.querySelector('.catalog-detail__facts')).toBeNull();
    expect(container.querySelector('.catalog-detail__toc')).toBeNull();
    expect(container.querySelector('.catalog-detail__related')).toBeNull();
  });

  it('不传任何侧栏内容时整条 rail 不渲染', () => {
    const { container } = renderShell();
    expect(container.querySelector('.catalog-detail__rail')).toBeNull();
    expect(container.querySelector('.catalog-detail__main')).toHaveTextContent('正文');
  });

  it('facts / toc / related 按固定顺序挂在 rail 内，正文与页脚位置不变', () => {
    const { container } = renderShell({
      facts: <div>关键事实</div>,
      toc: <div>本页目录</div>,
      related: <div>相似条目</div>,
    });

    const rail = container.querySelector('.catalog-detail__rail') as HTMLElement;
    expect(rail).not.toBeNull();

    const slots = [...rail.children].map((el) => el.className.split(' ')[0]);
    expect(slots).toEqual([
      'catalog-detail__facts',
      'catalog-detail__toc',
      'catalog-detail__related',
    ]);

    // 语义骨架：面包屑 → hero → 正文/右栏 → 页脚
    const detail = container.querySelector('.catalog-detail') as HTMLElement;
    const order = [...detail.children].map((el) => el.className.split(' ')[0]);
    expect(order).toEqual([
      'catalog-detail__breadcrumb',
      'catalog-hero',
      'catalog-detail__layout',
      'catalog-detail__footer',
    ]);
  });

  it('面包屑有可访问名称（i18n 注入，不写死英文）', () => {
    renderShell();
    expect(screen.getByRole('navigation', { name: '面包屑' })).toBeInTheDocument();
  });
});
