/**
 * 404 页文案。
 *
 * 标题（浏览器标签页）不在这里 —— 它来自 titles.routes.notFound，
 * 由 TitleManager 统一写成「页面未找到 · 莱茵分子」。
 * 本文件只管页面正文：改造前这一页的正文是硬编码中文，英文界面下会出现
 * 「标签页是 Page not found、正文却是中文」的割裂。
 */
export default {
  notFound: {
    desc: '你访问的页面不存在或已被移除。请检查地址是否正确，或从下方快捷入口前往。',
    back: '返回上页',
    dashboard: '回到工作台',
    shortcutsLabel: '常用入口',
  },
}
