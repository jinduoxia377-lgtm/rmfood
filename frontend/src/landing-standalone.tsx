/**
 * 独立落地页入口 —— 仅用于 GitHub Pages（agnet.ltd）静态部署。
 *
 * 与应用主入口（main.tsx）隔离：
 *   - 不挂载 App 的受保护路由、登录守卫与全局 Provider；
 *   - 只提供 LandingPage 所需的最小上下文（i18n + BrowserRouter + 设计令牌样式）。
 *
 * 路由策略：
 *   - `/`、`/landing` 渲染落地页；
 *   - 其余路径（/login、/docs、/privacy 等）属于平台应用，重定向到 APP_URL，
 *     避免静态托管下出现 404 死链。
 *
 * APP_URL 默认 https://rmfood.agnet.ltd，可在构建时通过
 * `VITE_LANDING_APP_URL` 覆盖（见 scripts/build-landing-pages.mjs）。
 */
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import './i18n';
import './index.css';
import LandingPage from './pages/landing/LandingPage';

const APP_URL = (
  (import.meta.env.VITE_LANDING_APP_URL as string | undefined) ?? 'https://rmfood.agnet.ltd'
).replace(/\/+$/, '');

function RedirectToApp() {
  const location = useLocation();

  useEffect(() => {
    window.location.replace(`${APP_URL}${location.pathname}${location.search}${location.hash}`);
  }, [location]);

  return null;
}

const container = document.getElementById('root');

if (!container) {
  throw new Error('Landing root element #root not found');
}

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/landing" element={<LandingPage />} />
        <Route path="*" element={<RedirectToApp />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
