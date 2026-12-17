/**
 * 回归测试：站点根入口 `/` 的可达性
 *
 * 背景（2026-12 线上反馈）：未登录时 / 能看到企业官网首页，登录后访问 / 却被
 * 强制重定向到 /dashboard —— 同一 URL 对两种身份给出两种结果，登录用户再也
 * 回不到公开官网首页。根因是 RootRoute 内的 `<Navigate to="/dashboard" replace />`。
 *
 * 这里把 HomePage 换成哨兵组件，只断言路由决策本身，不渲染真实首页。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/pages/home/HomePage', () => ({
  default: () => <div data-testid="home-page" />,
}));

vi.mock('@/pages/auth/LoginPage', () => ({
  default: () => <div data-testid="login-page" />,
}));

import { useAuthStore } from '@/stores/auth';
import { RootRoute } from '@/App';

const renderRoot = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <RootRoute />
    </MemoryRouter>,
  );

describe('RootRoute（站点根入口 /）', () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: false, isLoading: false, user: null });
  });

  it('未登录访问 / 渲染企业官网首页', () => {
    renderRoot();
    expect(screen.getByTestId('home-page')).toBeInTheDocument();
  });

  it('已登录访问 / 仍渲染企业官网首页，不得重定向到 /dashboard', () => {
    useAuthStore.setState({ isAuthenticated: true, isLoading: false });
    renderRoot();
    // 旧实现在此返回 <Navigate to="/dashboard" replace />，home-page 不会出现。
    expect(screen.getByTestId('home-page')).toBeInTheDocument();
  });

  it('认证检查进行中（isLoading=true）不阻塞首页渲染', () => {
    useAuthStore.setState({ isAuthenticated: false, isLoading: true });
    renderRoot();
    expect(screen.getByTestId('home-page')).toBeInTheDocument();
  });
});
