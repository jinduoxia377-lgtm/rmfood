/*!
 * landing.js — 静态落地页登录态探测
 *
 * 背景：站点用「独立静态落地页」（路径4），nginx 的 location = / 对所有人返回
 * 静态 index.html。但原 React SPA 逻辑是「已登录访问 / → 跳 /dashboard」，
 * nginx 无法区分登录态（token 在 httpOnly Cookie，JS 读不到），故由此脚本补回。
 *
 * 设计要点：
 *  1. 异步探测：GET /api/auth/me，httpOnly Cookie 由浏览器自动携带。
 *     200 → 已登录 → location.replace('/dashboard')；非 200 / 异常 → 留在落地页。
 *  2. 对 AI 抓取器无害：抓取器不执行 JS，仍拿同一份静态 HTML 的完整内容（非 cloaking）。
 *  3. 对未登录用户无害：探测失败即留在落地页。
 *  4. 不阻塞渲染：defer 加载 + 异步 fetch，不拖累首屏。
 *
 * 注意：登录态 token 在 httpOnly Cookie（auth.ts:7「不再将 Token 持久化到
 * localStorage/sessionStorage」），故不能用 localStorage/sessionStorage 同步判断，
 * 必须走 /api/auth/me 网络探测。
 */
(function () {
  'use strict';

  // 已在本会话内确认过登录态则不再重复探测（sessionStorage 缓存，5 分钟 TTL 对齐后端约定）
  var CACHE_KEY = 'rmfood_static_landing_authcheck_v1';
  var CACHE_TTL_MS = 5 * 60 * 1000;

  function readCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed.ts === 'number' && Date.now() - parsed.ts < CACHE_TTL_MS) {
        return parsed.authed === true;
      }
    } catch (e) { /* sessionStorage 不可用（隐私模式）时静默降级 */ }
    return null;
  }

  function writeCache(authed) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ authed: authed, ts: Date.now() }));
    } catch (e) { /* 静默降级 */ }
  }

  function redirectToDashboard() {
    // 用 replace 避免在历史记录里残留落地页，符合 SPA RootRoute 的 replace 语义
    window.location.replace('/dashboard');
  }

  function probe() {
    var cached = readCache();
    if (cached === true) { redirectToDashboard(); return; }
    if (cached === false) { return; }

    // /api/auth/me：经 nginx location /api/ 代理到后端 :8000，httpOnly Cookie 自动携带
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/auth/me', true);
    // 同源请求默认携带 Cookie；显式声明以自文档化
    xhr.withCredentials = true;
    xhr.timeout = 4000; // 4s 超时，避免后端不可达时拖住落地页
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        // 200 = 已登录（后端 getMe 验证 Cookie 可用）
        writeCache(true);
        redirectToDashboard();
      } else {
        // 401/403/其它 = 未登录或后端不可达 → 留在落地页
        writeCache(false);
      }
    };
    try {
      xhr.send();
    } catch (e) {
      // 网络异常 → 留在落地页，不影响访客浏览
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', probe);
  } else {
    probe();
  }
})();
