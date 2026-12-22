/**
 * 中文「莱茵新闻」模块翻译（pages.news.*）
 *
 * 覆盖公开侧：列表 / 详情 / 分类 / 标签 / 三态 / 分享 / SEO。
 * 后台（pages.news.admin.*）随下一轮后台编辑器一起补，不在此文件。
 *
 * key 结构对齐 docs/news/02-frontend.md §7.4（v1 先落公开侧必需项）。
 * ⚠️ 三语必须齐备：i18n:guard 只守 nav，pages.* 缺 key 会在 en/de 直接显示 key 名。
 */
export default {
  news: {
    meta: {
      siteName: '莱茵新闻',
      defaultDescription: '莱茵分子的官方信息源，记录公司进展、产品与技术发布、行业法规解读、科研合作与活动。',
      defaultKeywords: '莱茵分子,新闻,多肽,药食同源,法规,科研合作',
    },

    /* 分类名兜底（后端 news_categories 三语名未就绪时使用；键 = 后端 code） */
    categories: {
      all: '全部',
      company: '公司动态',
      product: '产品与技术',
      regulation: '行业与法规',
      research: '科研与合作',
      events: '活动与公告',
    },

    nav: {
      ariaNav: '新闻分类',
      rss: 'RSS',
    },

    /* 面包屑地标的可访问名（与 news.nav.ariaNav 区分，避免同名 landmark） */
    breadcrumb: '面包屑导航',

    /* ≥1024 桌面侧栏：分类 + 热门标签（移动端仍用横向 tabs） */
    sidebar: {
      ariaLabel: '新闻导航',
      categories: '分类',
      tags: '热门标签',
      count: '{{count}} 篇',
    },

    list: {
      eyebrow: '莱茵新闻 · NEWSROOM',
      title: '莱茵新闻',
      lead: '记录莱茵分子在食源肽、配方与合规上的公开进展。',
      latestTitle: '最新动态',
      searchPlaceholder: '搜索新闻…',
      searchLabel: '搜索新闻',
      clearSearch: '清除搜索',
      sortLabel: '排序',
      sortLatest: '最新发布',
      sortViews: '最多阅读',
      pinned: '置顶',
      pinnedTitle: '置顶',
      resultCount: '共 {{total}} 篇',
      emptyTitle: '暂无新闻',
      emptyDesc: '编辑部正在整理内容，稍后再来看看。',
      emptyFilteredTitle: '没有匹配的结果',
      emptyFilteredDesc: '试试更换关键词或清除筛选条件。',
      clearFilter: '清除筛选',
      errorTitle: '新闻加载失败',
      errorDesc: '服务暂时不可用，请稍后重试。',
      retry: '重试',
      prev: '上一页',
      next: '下一页',
      pageOf: '第 {{page}} / {{totalPages}} 页',
      paginationLabel: '新闻分页',
      readMore: '阅读全文',
      readingTime: '阅读约 {{minutes}} 分钟',
      views: '{{views}} 次阅读',
      loading: '正在加载新闻…',
      tagFilter: '标签：{{tag}}',
      categoryTitle: '{{category}}',
      categoryLead: '莱茵新闻 · {{category}} 栏目',
      tagTitle: '标签：{{tag}}',
      tagLead: '莱茵新闻 · 标签「{{tag}}」相关文章',
    },

    detail: {
      breadcrumbHome: '首页',
      breadcrumbNews: '莱茵新闻',
      tocTitle: '本文目录',
      relatedTitle: '相关阅读',
      tagsTitle: '标签',
      shareLabel: '分享',
      copyLink: '复制链接',
      copied: '链接已复制',
      copyFailed: '复制失败，请手动复制',
      shareEmail: '邮件分享',
      backToList: '返回新闻列表',
      readingTime: '阅读约 {{minutes}} 分钟',
      views: '{{views}} 次阅读',
      author: '作者',
      publishedAt: '发布于 {{date}}',
      updatedAt: '更新于 {{date}}',
      noTranslation: '该文章暂无本语言版本，以下为中文原文。',
      machineTranslated: '本文由机器翻译生成，并经人工校订。',
      archivedNotice: '本文已归档，内容不再更新。',
      coverAlt: '文章封面',
      notFoundTitle: '文章不存在',
      notFoundDesc: '该文章可能尚未发布或已被删除。',
      goneTitle: '该内容已下线',
      goneDesc: '这篇文章已从公开页面下线，如需查阅请联系编辑部。',
      errorTitle: '文章加载失败',
      errorDesc: '服务暂时不可用，请稍后重试。',
      retry: '重试',
      prevArticle: '上一篇',
      nextArticle: '下一篇',
      notFoundSeoTitle: '页面不存在',
      loading: '正在加载文章…',
      tocLabel: '本文目录',
      aiSummary: 'AI 摘要',
      keyTakeaways: '关键要点',
      faqTitle: '常见问题',
      faqAria: '常见问题',
      sourcesTitle: '来源与引用',
      sourcesAria: '来源与引用',
      machineSummary: '结构化摘要',
    },

    category: {
      breadcrumb: '分类',
      notFoundTitle: '分类不存在',
      notFoundDesc: '该分类可能已下线，请返回新闻列表。',
      errorTitle: '分类加载失败',
      errorDesc: '服务暂时不可用，请稍后重试。',
      retry: '重试',
    },

    tag: {
      breadcrumb: '标签',
      notFoundTitle: '标签不存在',
      notFoundDesc: '该标签下暂无文章，请返回新闻列表。',
      errorTitle: '标签加载失败',
      errorDesc: '服务暂时不可用，请稍后重试。',
      retry: '重试',
    },

    errors: {
      network: '网络连接失败，请检查网络后重试。',
      forbidden: '没有访问权限。',
      notFound: '内容不存在。',
      gone: '内容已下线。',
      unknown: '发生未知错误，请稍后重试。',
    },
  },
};
