import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import LocaleFallbackRedirect, { localeFallbackTarget } from '../LocaleFallbackRedirect';

// src/tests/setup.ts 把 useLocation 固定成 { pathname: '/' }，会盖掉 MemoryRouter。
// 本文件要测真实跳转，恢复真实实现。
vi.unmock('react-router-dom');

function Probe({ name }: { name: string }) {
  const location = useLocation();
  return (
    <div data-testid="landing">
      {name} {location.pathname}
      {location.search}
    </div>
  );
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/docs" element={<Probe name="docs" />} />
        <Route path="/faqs" element={<Probe name="faqs" />} />
        <Route path="/auth/reset-password" element={<Probe name="reset" />} />
        <Route path="/404" element={<Probe name="404" />} />
        <Route path="*" element={<LocaleFallbackRedirect />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('localeFallbackTarget', () => {
  it('带语言前缀的中文信息页 → 无前缀路径', () => {
    expect(localeFallbackTarget('/en/docs')).toBe('/docs');
    expect(localeFallbackTarget('/de/faqs')).toBe('/faqs');
    expect(localeFallbackTarget('/en/careers')).toBe('/careers');
  });

  it('认证流程同样回退', () => {
    expect(localeFallbackTarget('/en/login')).toBe('/login');
    expect(localeFallbackTarget('/de/auth/reset-password')).toBe('/auth/reset-password');
  });

  it('带前缀但页面不存在的路径不回退（交给 404）', () => {
    expect(localeFallbackTarget('/en/unknown-xyz')).toBeNull();
  });

  it('不带前缀的路径不回退', () => {
    expect(localeFallbackTarget('/totally-unknown')).toBeNull();
    expect(localeFallbackTarget('/')).toBeNull();
  });

  it('尾斜杠不影响判定', () => {
    expect(localeFallbackTarget('/en/docs/')).toBe('/docs');
  });

  it('有语言版本的页面不回退（/en/platform 本身就是英文页）', () => {
    expect(localeFallbackTarget('/en/platform')).toBeNull();
  });
});

describe('LocaleFallbackRedirect 组件', () => {
  it('跳转后落在中文页', () => {
    renderAt('/en/docs');
    expect(screen.getByTestId('landing')).toHaveTextContent('docs /docs');
  });

  it('认证流程的 query 不丢', () => {
    renderAt('/en/auth/reset-password?token=abc123');
    expect(screen.getByTestId('landing')).toHaveTextContent(
      'reset /auth/reset-password?token=abc123',
    );
  });

  it('未知路径落 404', () => {
    renderAt('/en/unknown-xyz');
    expect(screen.getByTestId('landing')).toHaveTextContent('404 /404');
  });
});
