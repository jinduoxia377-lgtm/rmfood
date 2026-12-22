/**
 * NewsCover 单测
 *
 * 覆盖三个曾经真实出问题、且很容易静默回归的行为：
 *  1. 图挂了要静默降级（返回 null），不能出现破图占位；
 *  2. 失败状态必须按 src 区分——详情页切换文章时组件不重挂，
 *     用布尔值会把「上一篇挂了」带到下一篇，新文章封面永不显示；
 *  3. 偶发 502（后端重启/代理抖动）只重试一次，之后才判定坏图。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { NewsCover } from '@/pages/news/components/NewsCover';

const SRC_A = '/uploads/news/2026/12/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp';
const SRC_B = '/uploads/news/2026/12/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.webp';

function getImg(container: HTMLElement): HTMLImageElement | null {
  return container.querySelector('img');
}

describe('NewsCover', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('正常渲染 src / alt / loading', () => {
    const { container } = render(<NewsCover src={SRC_A} alt="封面说明" loading="eager" />);
    const img = getImg(container);
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(SRC_A);
    expect(img?.getAttribute('alt')).toBe('封面说明');
    expect(img?.getAttribute('loading')).toBe('eager');
  });

  it('无 src 时不渲染任何元素', () => {
    const { container } = render(<NewsCover src={null} alt="" />);
    expect(getImg(container)).toBeNull();
  });

  it('首次失败会重试一次，仍失败才降级为无图', () => {
    const { container } = render(<NewsCover src={SRC_A} alt="" />);

    // 第一次 error → 安排重试，此时 <img> 仍在
    act(() => {
      getImg(container)!.dispatchEvent(new Event('error'));
    });
    expect(getImg(container)).not.toBeNull();

    // 400ms 后重新挂载并发起第二次请求
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const retried = getImg(container);
    expect(retried).not.toBeNull();

    // 第二次 error → 判定坏图，静默移除
    act(() => {
      retried!.dispatchEvent(new Event('error'));
    });
    expect(getImg(container)).toBeNull();
  });

  it('换图后失败状态失效（详情页切换文章的场景）', () => {
    const { container, rerender } = render(<NewsCover src={SRC_A} alt="" />);

    // A 图彻底失败
    act(() => {
      getImg(container)!.dispatchEvent(new Event('error'));
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    act(() => {
      getImg(container)!.dispatchEvent(new Event('error'));
    });
    expect(getImg(container)).toBeNull();

    // 切到 B 图：必须重新显示，而不是沿用 A 的失败状态
    rerender(<NewsCover src={SRC_B} alt="" />);
    const img = getImg(container);
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(SRC_B);
  });
});
