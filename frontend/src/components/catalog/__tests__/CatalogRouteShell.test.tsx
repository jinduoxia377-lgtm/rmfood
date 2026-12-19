/**
 * CatalogRouteShell 测试
 *
 * 锁「同一 URL 双外壳」这条设计：未登录必须落到公开壳（这是本次需求的核心，
 * 一旦回归就会把访客弹去登录页），已登录仍留在应用壳，会话恢复中不闪外壳。
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CatalogRouteShell from '../CatalogRouteShell';

const authState = {
  isAuthenticated: false,
  isLoading: false,
  fetchUser: vi.fn(),
};

vi.mock('@/stores/auth', () => ({
  useAuthStore: (selector: (state: typeof authState) => unknown) => selector(authState),
}));

vi.mock('@/components/layout/MainLayout', () => ({
  default: () => <div>APP-SHELL</div>,
}));

vi.mock('@/pages/public/PublicLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>PUBLIC-SHELL{children}</div>,
}));

function renderShell() {
  return render(
    <MemoryRouter initialEntries={['/peptide-dictionary']}>
      <Routes>
        <Route path="/peptide-dictionary" element={<CatalogRouteShell />}>
          <Route index element={<div>CATALOG-PAGE</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('CatalogRouteShell', () => {
  beforeEach(() => {
    authState.isAuthenticated = false;
    authState.isLoading = false;
    authState.fetchUser = vi.fn();
  });

  it('未登录访客走公开壳，且页面正常渲染（不跳登录）', () => {
    renderShell();
    expect(screen.getByText(/PUBLIC-SHELL/)).toBeInTheDocument();
    expect(screen.getByText('CATALOG-PAGE')).toBeInTheDocument();
    expect(screen.queryByText('APP-SHELL')).not.toBeInTheDocument();
  });

  it('已登录用户走应用壳，页面仍渲染在侧边栏内', () => {
    authState.isAuthenticated = true;
    renderShell();
    expect(screen.getByText('APP-SHELL')).toBeInTheDocument();
    expect(screen.queryByText(/PUBLIC-SHELL/)).not.toBeInTheDocument();
  });

  it('会话恢复中只显示占位，不闪公开壳', () => {
    authState.isLoading = true;
    renderShell();
    expect(screen.queryByText(/PUBLIC-SHELL/)).not.toBeInTheDocument();
    expect(screen.queryByText('APP-SHELL')).not.toBeInTheDocument();
    expect(screen.queryByText('CATALOG-PAGE')).not.toBeInTheDocument();
  });
});
